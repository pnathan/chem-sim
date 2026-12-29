#!/usr/bin/env python3
"""Export the lab's thermodynamic data to src/data/calphad/thermo.json (contract: docs/ONE_LAB.md, section 1).

Usage:
    python scripts/calphad/export_thermo.py <tdb_dir> [--out PATH]

<tdb_dir> must contain mc_fe_v2062.tdb, mc_al_v2037.tdb, mc_ni_v2036.tdb and solder.tdb.
The MatCalc files are read directly (no pycalphad needed): this script has its own TDB parser so that
every parameter is known to come from exactly one database. Each parameter is kept from its "home" database:

  * unary parameters (one element, VA or C on the other sublattices): from the element's preferred database
    (solder for the solder elements, otherwise mc_fe, mc_al, mc_ni in that order); if that database has no
    such parameter for the phase, the next one that has it;
  * parameters with a set S of 2+ elements: kept only from database X when X is the home of EVERY pair in S.
    Home of a pair: (1) both in solder; (2) both in mc_al and (one is AL, MG or ZN, or the pair is CU-SI);
    (3) both in mc_fe; (4) both in mc_ni; (5) both in mc_al. Otherwise the pair is "estimated".
    A pair whose home has no LIQUID interaction for that pair is also "estimated".
  * estimated pairs: regular-solution L0 from scripts/calphad/miedema.py, interaction(a, b, phase), for the
    phases LIQUID, FCC_A1, BCC_A2, HCP_A3 (C pairs only in LIQUID). Skipped with a warning if miedema.py is absent.

Piecewise functions are expanded to coefficient lists on the basis 1, T, T*LN(T), T**n, with nested
FUNCTIONs resolved in the database the parameter came from. Values are rounded to 9 significant digits.
"""
import argparse
import itertools
import json
import math
import os
import re
import sys
from collections import Counter, OrderedDict

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
DEFAULT_OUT = os.path.join(REPO, 'src', 'data', 'calphad', 'thermo.json')

KEEP = ['FE', 'C', 'MN', 'CR', 'NI', 'SI', 'MO', 'V', 'W', 'CU', 'AL', 'ZN', 'SN', 'PB', 'AG', 'BI', 'SB',
        'TI', 'CO', 'MG', 'ZR', 'NB']
KEEP_SET = frozenset(KEEP)
SOLDER_EL = frozenset(['AG', 'BI', 'CU', 'PB', 'SB', 'SN'])
MCAL_TRIGGER = frozenset(['AL', 'MG', 'ZN'])
DB_ORDER = ['mc_fe', 'mc_al', 'mc_ni', 'solder']
DB_FILES = {'mc_fe': 'mc_fe_v2062.tdb', 'mc_al': 'mc_al_v2037.tdb', 'mc_ni': 'mc_ni_v2036.tdb',
            'solder': 'solder.tdb'}
DB_SUFFIX = {'mc_fe': 'FE', 'mc_al': 'AL', 'mc_ni': 'NI', 'solder': 'SOLDER'}
MCAL_RENAME = {'SI_DIAMOND_A4': 'DIAMOND_A4', 'CBCC_A12': 'ALPHA_MN', 'CUB_A13': 'BETA_MN'}
# Species removed from a phase's constituents (and its parameters). Diamond is the metastable carbon structure: with
# graphite suspended, carbon must not go into it below 572 C, so C is not a constituent of DIAMOND_A4 here.
DROP_SPECIES = {'DIAMOND_A4': frozenset(['C'])}

SOLUTION = ['LIQUID', 'FCC_A1', 'BCC_A2', 'HCP_A3']
SOLUTION_SITES = {'LIQUID': [1.0], 'FCC_A1': [1.0, 1.0], 'BCC_A2': [1.0, 3.0], 'HCP_A3': [1.0, 0.5]}
SOLUTION_MAG = {'FCC_A1': (0.28, -3.0), 'BCC_A2': (0.4, -1.0), 'HCP_A3': (0.28, -3.0)}
FALLBACK_OFFSET = 5000.0

# Phases removed after the screen for unphysical extrapolation (see LICENSE.md); reason is written to "excluded".
SCREEN_EXCLUDED = {
    'C15_LAVES': 'screen: stable at 5.9 % in steel up to 4000 K (unphysical extrapolation in the source data)',
    'LAVES_C15': 'screen: stable against liquid at 3500 K and 4000 K; Laves phase melts far below 3500 K (extrapolation)',
    'LAVES_C36': 'screen: stable against liquid at 3500 K and 4000 K; Laves phase melts far below 3500 K (extrapolation)',
    'AL3NI2': 'screen: stable against liquid at 3500 K and 4000 K; Al3Ni2 melts near 1680 K (extrapolation)',
}

EXCLUDE_NAMES = frozenset([
    'BCC_B2', 'GAMMA_PRIME', 'GAMMA_DP', 'DELTA', 'PDFE_L12', 'BCC_DISL', 'H_BCC', 'FCCAL', 'FCCMG', 'FCCSI',
    'ALMGZN_GP', 'AL_B_DP', 'ETA_P_ALMGZN', 'L12AL3ZR', 'MGSI_B_P', 'MG5SI6_B_DP', 'PRE_B_DP', 'TH_DP_GPB',
    'THETA_PRIME', 'U1_PHASE', 'U2_PHASE', 'AL3MG', 'FE24C10', 'EPS_CARB', 'ETA_CARB', 'KSI_FE5C2',
    'M23C6_WY', 'M6C_WY', 'MU_PHASE_I', 'ZR_O'])
EXCLUDE_PATTERNS = [re.compile(p) for p in (r'^CL_', r'^GP_', r'^B_PRIME_', r'_GAS$')]

LABELS = {'LIQUID': 'liquid', 'FCC_A1': 'fcc solid solution', 'BCC_A2': 'bcc solid solution',
          'HCP_A3': 'hcp solid solution', 'CEMENTITE': 'cementite (Fe3C)', 'CUZN_G': 'gamma brass',
          'THETA_AL2CU': 'Al2Cu', 'GRAPHITE': 'graphite', 'DIAMOND_A4': 'diamond structure'}

SOURCES = [
    {'id': 'mc_fe', 'title': 'MatCalc thermodynamic steel database mc_fe_v2.062 (Povoden-Karadeniz, Jacob; TU Wien)',
     'url': 'https://www.matcalc.at/index.php/databases/open-databases',
     'license': 'ODbL 1.0 (database), DbCL 1.0 (contents)'},
    {'id': 'mc_al', 'title': 'MatCalc aluminium database mc_al_v2.037 (Povoden-Karadeniz; TU Wien)',
     'url': 'https://www.matcalc.at/index.php/databases/open-databases',
     'license': 'ODbL 1.0 (database), DbCL 1.0 (contents)'},
    {'id': 'mc_ni', 'title': 'MatCalc nickel database mc_ni_v2.036 (Povoden-Karadeniz; TU Wien)',
     'url': 'https://www.matcalc.at/index.php/databases/open-databases',
     'license': 'ODbL 1.0 (database), DbCL 1.0 (contents)'},
    {'id': 'solder', 'title': 'solder.tdb, Kattner (NIST), last update 2017',
     'url': 'http://www.metallurgy.nist.gov/phase/solder/solder.tdb',
     'license': 'NIST distribution; the file carries no license text (see LICENSE.md)'},
    {'id': 'estimated', 'title': 'Miedema-model regular-solution estimates (scripts/calphad/miedema.py)',
     'url': '', 'license': 'Derived estimates (see LICENSE.md)'},
]

BIG_T = 1.0e5          # upper limit of the last piece of every expansion (extended)
JSON_LAST_T = 100000   # written as Tmax of the last segment
BASIS_SEED = ['1', 'T', 'TLNT']


# ----------------------------------------------------------------------------- TDB reading

def read_statements(path):
    """Split a TDB file into '!'-terminated statements; '$' starts a comment; whitespace is normalised."""
    raw = open(path, 'rb').read().decode('latin-1').replace('\r', '')
    text = '\n'.join(line.split('$')[0] for line in raw.split('\n'))
    out = []
    for s in text.split('!'):
        s = ' '.join(s.split())
        if s:
            out.append(s)
    return out


def parse_segments(body):
    """'273 expr1; 700 Y expr2; 6000 N' -> ([273, 700, 6000], [expr1, expr2]).  REF tags must be removed first."""
    chunks = body.split(';')
    los, exprs = [], []
    for i, ch in enumerate(chunks):
        ch = re.sub(r'^\s*(\d+\.\d+)\.\d+', r' \1', ch)   # malformed limit such as 6000.00.00 (as clean_mcfe.py)
        m = re.match(r'^\s*(\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+)\s*(?:([YyNn])(?=[\s\-+\d(]|$))?\s*(.*?)\s*$', ch)
        if not m and i == len(chunks) - 1:
            los.append(BIG_T)   # corrupted final limit (e.g. ',,N'): the last segment is extended anyway
            break
        if not m:
            raise ValueError('cannot parse TDB segment: %r' % ch[:80])
        los.append(float(m.group(1)))
        expr = m.group(3)
        if i < len(chunks) - 1:
            if not expr:
                raise ValueError('empty expression in segment: %r' % ch[:80])
            exprs.append(expr)
        # text after the last limit is a reference tag (e.g. 'REF_pov23' or '91Din'): ignored
    return los, exprs


class DB:
    def __init__(self, dbid):
        self.id = dbid
        self.elements = OrderedDict()   # sym -> {'ref', 'mass'}
        self.phases = OrderedDict()     # name -> {'char', 'nsub', 'ratios'}
        self.cons = OrderedDict()       # name -> [[species per sublattice]]
        self.partitioned = set()
        self.funcs = {}                 # name -> (los, exprs)
        self.fcache = {}
        self.typedef_name = {}          # phase -> (p, afm)
        self.typedef_char = {}          # char -> (p, afm)
        self.params = []
        self.skipped_types = Counter()
        self.malformed = []


def rename_phase(dbid, name):
    return MCAL_RENAME.get(name, name) if dbid == 'mc_al' else name


def load_db(dbid, path):
    db = DB(dbid)
    for s in read_statements(path):
        kw = s.split(None, 1)[0].upper()
        if kw.startswith('ELEM'):
            t = s.split()
            sym = t[1]
            if sym in ('VA', '/-'):
                continue
            db.elements[sym] = {'ref': t[2], 'mass': float(t[3])}
        elif kw.startswith('PHAS'):
            c = s.split('>')[0]
            m = re.match(r'^\S+\s+(\S+)\s+%(\S*)\s+(\d+)\s+(.*)$', c)
            if not m:
                raise ValueError('cannot parse PHASE: %r' % s[:100])
            name = rename_phase(dbid, m.group(1).split(':')[0])
            nsub = int(m.group(3))
            ratios = [float(x) for x in m.group(4).split()][:nsub]
            db.phases.setdefault(name, {'char': m.group(2), 'nsub': nsub, 'ratios': ratios})
        elif kw.startswith('CONST'):
            m = re.match(r'^\S+\s+(\S+)\s*(.*)$', s)
            name = rename_phase(dbid, m.group(1).split(':')[0])
            body = ''.join(m.group(2).split()).strip(':')
            subs = [[x.replace('%', '') for x in part.split(',') if x] for part in body.split(':')]
            db.cons.setdefault(name, subs)
        elif kw.startswith('FUN'):
            m = re.match(r'^\S+\s+(\S+)\s+(.*)$', s)
            body = re.split(r'\bREF(?![A-Z])', m.group(2))[0]
            try:
                fl, fe = parse_segments(body)
                for e in fe:
                    tokenize(e)
                db.funcs[m.group(1)] = (fl, fe)
            except ValueError as exc:
                db.malformed.append('%s (%s)' % (s[:90], exc))
        elif kw.startswith('PARA'):
            rest = s.split(None, 1)[1]
            m = re.match(r'^(\w+)\((.*?)\)\s*(.*)$', rest)
            ptype = m.group(1)
            if ptype not in ('G', 'L', 'TC', 'BMAGN'):
                db.skipped_types[ptype] += 1
                continue
            head, _, ordtxt = m.group(2).partition(';')
            if ',' not in head:
                # malformed in the source (e.g. G(G_PHASE;FE:CU:SI;0), a comma written as ';'): not guessed at
                db.malformed.append(s[:90])
                continue
            order = int(ordtxt.split()[0]) if ordtxt.split() else 0
            phase_raw, _, subtxt = head.partition(',')
            name = rename_phase(dbid, phase_raw.split(':')[0].strip())
            subl = [[x.strip().replace('%', '') for x in part.split(',') if x.strip()]
                    for part in subtxt.split(':')]
            body = re.split(r'\bREF(?![A-Z])', m.group(3))[0]
            try:
                los, exprs = parse_segments(body)
                for e in exprs:
                    tokenize(e)
            except ValueError as exc:
                db.malformed.append('%s (%s)' % (s[:90], exc))
                continue
            db.params.append({'type': 'BM' if ptype == 'BMAGN' else ptype, 'phase': name, 'subl': subl,
                              'order': order, 'los': los, 'exprs': exprs})
        elif kw.startswith('TYPE'):
            m = re.search(r'GES\s+A_P_D\s+(\S+)\s+MAGNETIC\s+(\S+)\s+(\S+)', s)
            if m and m.group(1) != '@':
                db.typedef_name[rename_phase(dbid, m.group(1))] = (float(m.group(2)), float(m.group(3)))
            m = re.match(r'^TYPE_DEF\w*\s+(\S)\s+GES\s+A_P_D\s+@\s+MAGNETIC\s+(\S+)\s+(\S+)', s)
            if m:
                db.typedef_char[m.group(1)] = (float(m.group(2)), float(m.group(3)))
        elif kw.startswith('ATTACH'):
            t = s.split()
            if len(t) >= 4 and t[3].upper() == 'ORDER_DISORDER':
                db.partitioned.add(rename_phase(dbid, t[1]))
    return db


# ----------------------------------------------------------------------------- piecewise algebra
# A piecewise function is a list of [hi, poly] ascending in hi; poly maps (a, b) -> coefficient for T**a * LN(T)**b.
# The piece for T is the first one with hi >= T (the last one beyond).

def _key(a):
    a = float(a)
    return int(a) if a.is_integer() else a


def pw_const(c):
    return [[BIG_T, {(0, 0): float(c)} if c else {}]]


def pw_T():
    return [[BIG_T, {(1, 0): 1.0}]]


def pick(P, h):
    for hi, poly in P:
        if hi >= h:
            return poly
    return P[-1][1]


def pw_simplify(out):
    res = []
    for h, poly in out:
        if res and res[-1][1] == poly:
            res[-1][0] = h
        else:
            res.append([h, poly])
    return res


def poly_add(p, q, sign=1.0):
    out = dict(p)
    for k, v in q.items():
        out[k] = out.get(k, 0.0) + sign * v
    return {k: v for k, v in out.items() if v != 0.0}


def poly_mul(p, q):
    out = {}
    for (a1, b1), c1 in p.items():
        for (a2, b2), c2 in q.items():
            if b1 + b2 > 1:
                raise ValueError('LN(T)**2 is not in the basis')
            k = (_key(a1 + a2), b1 + b2)
            out[k] = out.get(k, 0.0) + c1 * c2
    return {k: v for k, v in out.items() if v != 0.0}


def pw_combine(P, Q, f):
    his = sorted(set([h for h, _ in P] + [h for h, _ in Q]))
    return pw_simplify([[h, f(pick(P, h), pick(Q, h))] for h in his])


def pw_map(P, f):
    return pw_simplify([[h, f(poly)] for h, poly in P])


def poly_div(p, q):
    if not q or list(q.keys()) != [(0, 0)]:
        raise ValueError('division by a non-constant expression is not supported')
    c = q[(0, 0)]
    return {k: v / c for k, v in p.items()}


def poly_pow_const(p, n):
    if not p:
        return {}
    if len(p) != 1:
        raise ValueError('power of a sum is not supported')
    (a, b), c = list(p.items())[0]
    if b != 0:
        raise ValueError('power of T*LN(T) is not supported')
    return {(_key(a * n), 0): c ** n}


def poly_ln(p):
    if p != {(1, 0): 1.0}:
        raise ValueError('LN() is only supported for LN(T)')
    return {(0, 1): 1.0}


TOKEN = re.compile(r'\s*(?:(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?|([A-Za-z_][A-Za-z_0-9]*)#?|(\*\*|[-+*/()]))')


def tokenize(text):
    pos, toks = 0, []
    text = text.rstrip()
    while pos < len(text):
        m = TOKEN.match(text, pos)
        if not m or m.end() == pos:
            raise ValueError('cannot tokenize expression at %r' % text[pos:pos + 30])
        if m.group(1) is not None:
            toks.append(('num', float(m.group(1) + (m.group(2) or ''))))
        elif m.group(3) is not None:
            toks.append(('id', m.group(3)))
        else:
            toks.append(('op', m.group(4)))
        pos = m.end()
    return toks


class ExprParser:
    """Recursive-descent evaluation of a TDB expression into a piecewise function of T."""

    def __init__(self, text, resolve):
        self.t = tokenize(text)
        self.i = 0
        self.resolve = resolve

    def peek(self):
        return self.t[self.i] if self.i < len(self.t) else (None, None)

    def take(self):
        tok = self.peek()
        self.i += 1
        return tok

    def expect(self, val):
        if self.take() != ('op', val):
            raise ValueError('expected %r' % val)

    def parse(self):
        v = self.expr()
        if self.i != len(self.t):
            raise ValueError('trailing tokens in expression')
        return v

    def expr(self):
        v = self.term()
        while self.peek() in (('op', '+'), ('op', '-')):
            op = self.take()[1]
            r = self.term()
            v = pw_combine(v, r, (lambda p, q: poly_add(p, q)) if op == '+' else (lambda p, q: poly_add(p, q, -1.0)))
        return v

    def term(self):
        v = self.unary()
        while self.peek() in (('op', '*'), ('op', '/')):
            op = self.take()[1]
            r = self.unary()
            if op == '*':
                v = pw_combine(v, r, poly_mul)
            else:
                v = pw_combine(v, r, poly_div)
        return v

    def unary(self):
        if self.peek() == ('op', '-'):
            self.take()
            return pw_map(self.unary(), lambda p: {k: -c for k, c in p.items()})
        if self.peek() == ('op', '+'):
            self.take()
            return self.unary()
        return self.power()

    def power(self):
        base = self.atom()
        if self.peek() == ('op', '**'):
            self.take()
            ex = self.unary()
            vals = set()
            for _, poly in ex:
                if poly and list(poly.keys()) != [(0, 0)]:
                    raise ValueError('non-constant exponent')
                vals.add(poly.get((0, 0), 0.0))
            if len(vals) != 1:
                raise ValueError('piecewise exponent is not supported')
            n = vals.pop()
            return pw_map(base, lambda p: poly_pow_const(p, n))
        return base

    def atom(self):
        kind, val = self.take()
        if kind == 'num':
            return pw_const(val)
        if kind == 'op' and val == '(':
            v = self.expr()
            self.expect(')')
            return v
        if kind == 'id':
            if self.peek() == ('op', '('):
                self.take()
                arg = self.expr()
                self.expect(')')
                if val.upper() != 'LN':
                    raise ValueError('unsupported function %s()' % val)
                return pw_map(arg, poly_ln)
            if val.upper() == 'T':
                return pw_T()
            return self.resolve(val)
        raise ValueError('unexpected token %r' % (val,))


def expand(db, los, exprs, depth=0):
    """Piecewise function of a TDB parameter or FUNCTION body, in the function table of db."""
    if depth > 20:
        raise ValueError('function recursion too deep')

    def resolve(name):
        if name in db.funcs:
            if name not in db.fcache:
                db.fcache[name] = expand(db, *db.funcs[name], depth=depth + 1)
            return db.fcache[name]
        if name == 'UNDEF':
            return pw_const(1e-8)
        raise ValueError('undefined function %s in %s' % (name, db.id))

    out = []
    n = len(exprs)
    for i, e in enumerate(exprs):
        lo = los[i]
        hi = los[i + 1] if i < n - 1 else BIG_T
        P = ExprParser(e, resolve).parse()
        for h, poly in P:
            if lo < h < hi:
                out.append([h, poly])
        out.append([hi, pick(P, hi)])
    return pw_simplify(out)


def pw_eval(P, T):
    poly = pick(P, T)
    lt = math.log(T)
    return sum(c * T ** a * lt ** b for (a, b), c in poly.items())


def pw_add_const(P, c):
    return pw_simplify([[h, poly_add(poly, {(0, 0): c})] for h, poly in P])


# ----------------------------------------------------------------------------- value table

class ValueTable:
    def __init__(self):
        self.basis = list(BASIS_SEED)
        self.bindex = {b: i for i, b in enumerate(self.basis)}
        self.values = []
        self.pws = []
        self.vindex = {}

    @staticmethod
    def bname(a, b):
        def f(x):
            return str(int(x)) if float(x).is_integer() else repr(float(x))
        if b == 0:
            return '1' if a == 0 else ('T' if a == 1 else 'T^' + f(a))
        return 'LNT' if a == 0 else ('TLNT' if a == 1 else 'T^' + f(a) + 'LNT')

    def index(self, pw):
        segs = []
        for h, poly in pw:
            terms = []
            for (a, b), c in sorted(poly.items(), key=lambda kv: (kv[0][1], kv[0][0])):
                name = self.bname(a, b)
                if name not in self.bindex:
                    self.bindex[name] = len(self.basis)
                    self.basis.append(name)
                cq = float('%.9g' % c)
                if cq != 0.0:
                    terms.append([self.bindex[name], cq])
            hi = JSON_LAST_T if h >= BIG_T else (int(h) if float(h).is_integer() else h)
            segs.append([hi, terms])
        segs = [s for i, s in enumerate(segs) if i == len(segs) - 1 or s[1] != segs[i + 1][1]]
        key = json.dumps(segs, separators=(',', ':'))
        if key not in self.vindex:
            self.vindex[key] = len(self.values)
            self.values.append(segs)
            self.pws.append(pw)
        return self.vindex[key]


# ----------------------------------------------------------------------------- rules

def pref_order(el):
    if el in SOLDER_EL:
        return ['solder', 'mc_fe', 'mc_al', 'mc_ni']
    return ['mc_fe', 'mc_al', 'mc_ni', 'solder']


def pair_home(a, b, el_sets):
    pair = {a, b}
    if pair <= SOLDER_EL:
        return 'solder'
    if pair <= el_sets['mc_al'] and (pair & MCAL_TRIGGER or pair == {'CU', 'SI'}):
        return 'mc_al'
    if pair <= el_sets['mc_fe']:
        return 'mc_fe'
    if pair <= el_sets['mc_ni']:
        return 'mc_ni'
    if pair <= el_sets['mc_al']:
        return 'mc_al'
    return None


def is_excluded_name(name):
    return name in EXCLUDE_NAMES or any(p.search(name) for p in EXCLUDE_PATTERNS)


def load_miedema(warn):
    """Returns (interaction, elastic) from scripts/calphad/miedema.py, or (None, None)."""
    path = os.path.join(HERE, 'miedema.py')
    if not os.path.exists(path):
        warn('miedema.py not found: estimated pairs exported without L0 parameters')
        return None, None
    import importlib.util
    spec = importlib.util.spec_from_file_location('miedema', path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    if not hasattr(mod, 'interaction'):
        warn('miedema.py has no interaction(); estimated pairs exported without L0 parameters')
        return None, None
    if not hasattr(mod, 'elastic'):
        warn('miedema.py has no elastic(); copied LIQUID pairs cannot receive the size term')
    return mod.interaction, getattr(mod, 'elastic', None)

def missing_endmembers(cons, params):
    """Endmember combinations (one species per sublattice) with no G parameter in params."""
    have = set()
    for q in params:
        if q['k'] == 'G' and all(len(sub) == 1 for sub in q['c']):
            have.add(tuple(sub[0] for sub in q['c']))
    return [c for c in itertools.product(*cons) if c not in have]


SOLID3 = frozenset(['FCC_A1', 'BCC_A2', 'HCP_A3'])
COPY_TARGETS = ['FCC_A1', 'BCC_A2', 'HCP_A3', 'HCP_ZN', 'ALPHA_MN', 'BETA_MN', 'DIAMOND_A4', 'BCT_A5', 'RHOMBO_A7']
COPY_SOURCES = {'HCP_ZN': ['HCP_A3', 'FCC_A1', 'BCC_A2', 'LIQUID'],
                'BCC_A2': ['FCC_A1', 'HCP_A3', 'LIQUID'],
                'FCC_A1': ['HCP_A3', 'BCC_A2', 'LIQUID']}
DEFAULT_COPY_SOURCES = ['FCC_A1', 'HCP_A3', 'BCC_A2', 'LIQUID']
UNASSESSED_G = 15000.0      # J per mole of atoms in the formula
UNASSESSED_C = 40000.0      # extra J per mole of C atoms, solid (X):(C) endmembers


def copy_interactions(phases_out, vt, miedema_cache, stats, warn, pairs, elastic_fn):
    """Substitutional solid phases: a metal pair with no interaction in the phase is filled from the first source that
    has it, in this order:
      1. the database parameters of a solid source phase (COPY_SOURCES), marked "copied";
      2. for a non-estimated pair, the database parameters of LIQUID plus the order-0 elastic size term
         (miedema.elastic), marked "copied+size";
      3. for an estimated pair, Miedema L0 for FCC_A1 as it is, marked "copied".
    Copied pairs are listed in copiedPairs."""
    copied = OrderedDict()
    for T in COPY_TARGETS:
        if T not in phases_out:
            continue
        ent = phases_out[T]
        cons = ent['cons']
        metals = sorted(sp for sp in cons[0] if sp not in ('VA', 'C'))
        stated = set()
        for q in ent['params']:
            if q['k'] == 'L':
                stated.add(frozenset(x for sub in q['c'] for x in sub) - {'VA'})
        ok_subs = all('VA' in cons[k] for k in range(1, len(cons)))
        new = []
        srcs = [x for x in COPY_SOURCES.get(T, DEFAULT_COPY_SOURCES) if x in phases_out and x != T]
        solid_srcs = [x for x in srcs if x != 'LIQUID']

        def c_for(q):
            return [list(q['c'][0])] + [['VA'] for _ in range(len(cons) - 1)]

        for a, b in itertools.combinations(metals, 2):
            pair = frozenset((a, b))
            if pair in stated:
                continue
            if not ok_subs:
                warn('%s: pair %s-%s has no interaction and the sublattice layout cannot take a copy' % (T, a, b))
                continue

            def binaries(src):
                return [q for q in phases_out[src]['params'] if q['k'] in ('L', 'TC', 'BM')
                        and q['s'] not in ('estimated', 'copied', 'copied+size', 'unassessed', 'fallback')
                        and frozenset(x for sub in q['c'] for x in sub) - {'VA'} == pair]

            took = None
            for src in solid_srcs:
                cands = binaries(src)
                if cands:
                    took = ('copied', src, cands)
                    break
            if took is None and 'LIQUID' in phases_out and pairs.get('%s-%s' % (a, b)) != 'estimated':
                cands = binaries('LIQUID')
                if cands:
                    took = ('copied+size', 'LIQUID', cands)
            if took is not None:
                tag, src, cands = took
                has_o0 = False
                for q in cands:
                    if tag == 'copied+size' and q['k'] == 'L' and q['o'] == 0:
                        pw = vt.pws[q['v']] if elastic_fn is None else pw_add_const(vt.pws[q['v']],
                                                                                    elastic_fn(a, b))
                        new.append({'k': 'L', 'c': c_for(q), 'o': 0, 'v': vt.index(pw), 's': tag})
                        has_o0 = True
                    else:
                        new.append({'k': q['k'], 'c': c_for(q), 'o': q['o'], 'v': q['v'], 's': tag})
                if tag == 'copied+size' and not has_o0 and elastic_fn is not None:
                    new.append({'k': 'L', 'c': [[a, b]] + [['VA'] for _ in range(len(cons) - 1)], 'o': 0,
                                'v': vt.index(pw_const(elastic_fn(a, b))), 's': tag})
                if tag == 'copied+size' and elastic_fn is None:
                    warn('%s: %s-%s copied from LIQUID without the size term (miedema.elastic missing)' % (T, a, b))
            else:
                L0 = miedema_cache.get((a, b, 'FCC_A1'))
                if L0 is None:
                    warn('%s: pair %s-%s has no copy source and no Miedema value' % (T, a, b))
                    continue
                c = [[a, b]] + [['VA'] for _ in range(len(cons) - 1)]
                new.append({'k': 'L', 'c': c, 'o': 0, 'v': vt.index(pw_const(L0)), 's': 'copied'})
            copied.setdefault(T, []).append('%s-%s' % (a, b))
        seen = {(q['k'], json.dumps(q['c']), q['o']) for q in ent['params']}
        for q in new:
            key = (q['k'], json.dumps(q['c']), q['o'])
            if key in seen:
                continue
            seen.add(key)
            ent['params'].append(q)
            stats['copied interaction parameters'] += 1
    return copied


def pattern_for(phase, el):
    if phase == 'LIQUID':
        return [[el]]
    if el == 'C':
        return [['VA'], ['C']]
    return [[el], ['VA']]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('tdb_dir')
    ap.add_argument('--out', default=DEFAULT_OUT)
    args = ap.parse_args(argv)
    notes = []

    def warn(msg):
        notes.append(msg)
        print('WARNING:', msg, file=sys.stderr)

    dbs = OrderedDict()
    for dbid in DB_ORDER:
        dbs[dbid] = load_db(dbid, os.path.join(args.tdb_dir, DB_FILES[dbid]))
    el_sets = {d: set(dbs[d].elements) for d in dbs}
    print('loaded:', {d: (len(dbs[d].phases), len(dbs[d].params)) for d in dbs}, file=sys.stderr)

    # ---- elements: preferred source for mass and SER reference phase
    elements = OrderedDict()
    for el in KEEP:
        for d in pref_order(el):
            if el in dbs[d].elements:
                elements[el] = {'mass': dbs[d].elements[el]['mass'], 'ref': dbs[d].elements[el]['ref'],
                                'src': d}
                break
        if el not in elements:
            warn('element %s has no ELEMENT line in any database' % el)

    # ---- phases: naming (signature conflicts get a database suffix), exclusion
    members = OrderedDict()
    for dbid in DB_ORDER:
        for name, info in dbs[dbid].phases.items():
            members.setdefault(name, []).append((dbid, info))
    final_name = {}
    excluded = {}
    for name, mem in members.items():
        if is_excluded_name(name):
            excluded[name] = 'excluded by name'
            continue
        if any(name in dbs[d].partitioned for d, _ in mem):
            excluded[name] = 'partitioned (order-disorder)'
            continue
        sigs = OrderedDict()
        for d, info in mem:
            sigs.setdefault((info['nsub'], tuple(info['ratios'])), []).append(d)
        first = True
        for sig, dl in sigs.items():
            for d in dl:
                if name in SOLUTION or first:
                    final_name[(d, name)] = name
                else:
                    final_name[(d, name)] = name + '_' + DB_SUFFIX[dl[0]]
            first = False
        if len(sigs) > 1 and name not in SOLUTION:
            print('phase %s has %d site models; suffixed' % (name, len(sigs)), file=sys.stderr)

    # constituents of each final phase (union over members, filtered to KEEP and VA)
    phase_cons = OrderedDict()
    drop_phase_reason = {}
    final_members = OrderedDict()
    for (d, name), fn in final_name.items():
        final_members.setdefault(fn, []).append((d, name))
    for fn, mem in final_members.items():
        if fn in SOLUTION:
            continue
        nsub = dbs[mem[0][0]].phases[mem[0][1]]['nsub']
        union_orig = [[] for _ in range(nsub)]
        usable = 0
        for d, name in mem:
            cons = dbs[d].cons.get(name)
            if cons is None or len(cons) != nsub:
                warn('constituent statement missing or inconsistent for %s in %s' % (name, d))
                continue
            usable += 1
            for k in range(nsub):
                for sp in cons[k]:
                    if sp not in union_orig[k]:
                        union_orig[k].append(sp)
        dropped = DROP_SPECIES.get(fn, frozenset())
        filt = [[sp for sp in union_orig[k] if (sp in KEEP_SET and sp not in dropped) or sp == 'VA'] for k in range(nsub)]
        bad = None
        if usable == 0:
            bad = 'no usable CONSTITUENT statement'
        for k in range(nsub):
            nonva_orig = [sp for sp in union_orig[k] if sp != 'VA']
            nonva_kept = [sp for sp in filt[k] if sp != 'VA']
            if nonva_orig and not nonva_kept:
                bad = 'sublattice %d needs only dropped species' % k
        if bad:
            excluded[fn] = bad
        else:
            phase_cons[fn] = filt

    # ---- pair homes and estimated pairs
    pairs = OrderedDict()
    liquid_pairs = {d: set() for d in DB_ORDER}
    for d in DB_ORDER:
        for p in dbs[d].params:
            if p['phase'] == 'LIQUID' and p['type'] == 'L' and len(p['subl']) == 1:
                sp = set(p['subl'][0]) - {'VA'}
                if len(sp) == 2:
                    liquid_pairs[d].add(frozenset(sp))
    estimated_pairs = []
    for a, b in itertools.combinations(sorted(KEEP), 2):
        home = pair_home(a, b, el_sets)
        key = '%s-%s' % (a, b)
        if home is None or frozenset((a, b)) not in liquid_pairs[home]:
            pairs[key] = 'estimated'
            estimated_pairs.append((a, b))
        else:
            pairs[key] = home

    # ---- classify parameters
    unary_cands = {}    # (phase, el) -> [(db, param)]
    kept_nonunary = {}  # phase -> [(db, param, S)]
    stats = Counter()
    for d in DB_ORDER:
        db = dbs[d]
        for p in db.params:
            fn = final_name.get((d, p['phase']))
            if fn is None or fn in excluded:
                stats['param: phase excluded or absent'] += 1
                continue
            species = [sp for sub in p['subl'] for sp in sub]
            non_va = set(sp for sp in species if sp != 'VA')
            if not non_va:
                stats['param: VA only'] += 1
                continue
            if non_va & DROP_SPECIES.get(fn, frozenset()):
                stats['param: species dropped for this phase'] += 1
                continue
            if any(sp not in KEEP_SET for sp in non_va):
                stats['param: dropped species'] += 1
                continue
            if len(non_va) == 1:
                if any(len(sub) != 1 for sub in p['subl']):
                    stats['param: unary with mixed sublattice (skipped)'] += 1
                    continue
                el = next(iter(non_va))
                unary_cands.setdefault((fn, el), []).append((d, p))
                continue
            S = sorted(non_va)
            ok = True
            for a, b in itertools.combinations(S, 2):
                if pair_home(a, b, el_sets) != d or pairs['%s-%s' % (a, b)] == 'estimated':
                    ok = False
                    break
            if ok:
                kept_nonunary.setdefault(fn, []).append((d, p))
            else:
                stats['param: pair not homed in this database'] += 1

    # unary: one database per (phase, element): first in the element's preference order that has it
    chosen_unary = {}
    for (fn, el), cands in unary_cands.items():
        for d in pref_order(el):
            mine = [(dd, p) for dd, p in cands if dd == d]
            if mine:
                chosen_unary[(fn, el)] = (d, mine)
                break

    # ---- unary consistency table at 1000 K
    print('\nUnary Gibbs energies at 1000 K (J/mol per mole of atoms), solution phases, elements in >1 database')
    print('%-4s %-9s %s' % ('el', 'phase', 'per database: value (diff)'))
    unary_issues = []
    for el in KEEP:
        for P in SOLUTION:
            vals = {}
            for d, p in unary_cands.get((P, el), []):
                if p['type'] == 'G' and p['subl'] == pattern_for(P, el) and d not in vals:
                    pw = expand(dbs[d], p['los'], p['exprs'])
                    vals[d] = pw_eval(pw, 1000.0)
            if len(vals) > 1:
                diff = max(vals.values()) - min(vals.values())
                flag = '  <-- >50' if diff > 50 else ''
                print('%-4s %-9s %s (%.1f)%s' % (el, P, ', '.join('%s=%.1f' % kv for kv in vals.items()), diff, flag))
                if diff > 50:
                    unary_issues.append((el, P, dict(vals), diff))

    # ---- Miedema estimates, computed once for every estimated pair and solution phase
    miedema, miedema_elastic = load_miedema(warn)
    miedema_cache = {}
    if miedema is not None:
        for a, b in estimated_pairs:
            for P in SOLUTION:
                if ('C' in (a, b)) and P != 'LIQUID':
                    continue
                try:
                    miedema_cache[(a, b, P)] = float(miedema(a, b, P))
                except Exception as exc:  # the estimator may not cover this phase
                    warn('miedema.interaction(%s, %s, %s) failed: %s' % (a, b, P, exc))

    # ---- fallback unaries for solution phases
    fallback = []
    for P in SOLUTION:
        for el in KEEP:
            if (P, el) in chosen_unary:
                continue
            if P != 'LIQUID' and el == 'C':
                # interstitial C has no unary: (VA):(C) is not a valid endmember of the substitutional
                # sublattice; the (X):(C) endmembers are the DB's own (see the report)
                notes.append('no unary for C in %s: interstitial C has no VA-only endmember in this model' % P)
                continue
            ref = elements[el]['ref'] if el in elements else None
            ser = None
            for d in pref_order(el):
                for p in dbs[d].params:
                    if p['phase'] == ref and p['type'] == 'G' and {sp for sub in p['subl'] for sp in sub} - {'VA'} == {el}:
                        ser = (d, p)
                        break
                if ser:
                    break
            if ser is not None:
                d, p = ser
                ser_pw = expand(dbs[d], p['los'], p['exprs'])
                src_note = 'G(%s,%s) from %s' % (ref, el, d)
            else:
                # pure-element reference functions are GHSER<el>, doubled for one-letter symbols (GHSERCC, GHSERVV)
                cands = ['GHSER' + el, 'GHSER' + el * 2]
                gname, d = next(((g, dd) for dd in pref_order(el) for g in cands if g in dbs[dd].funcs), (None, None))
                if d is None:
                    warn('no SER reference for %s (%s) in any database' % (el, ref))
                    continue
                ser_pw = expand(dbs[d], *dbs[d].funcs[gname])
                src_note = 'function %s from %s (no unary %s,%s in any database)' % (gname, d, ref, el)
            pw = pw_add_const(ser_pw, FALLBACK_OFFSET)
            chosen_unary[(P, el)] = ('fallback', [('fallback', {'type': 'G', 'subl': pattern_for(P, el), 'order': 0,
                                                             'pw': pw})])
            fallback.append({'phase': P, 'element': el, 'ref': ref,
                             'note': 'G = SER(%s) + 5000 J/mol; SER = %s' % (el, src_note)})

    # ---- solution phase constituents
    metals = [e for e in KEEP if e != 'C']
    for P in SOLUTION:
        if P == 'LIQUID':
            phase_cons[P] = [list(KEEP)]
        else:
            phase_cons[P] = [list(metals), ['C', 'VA']]

    # ---- SER (pure-element reference, per mole of atoms) and unassessed endmembers
    ser_cache = {}

    def ser_pw_of(el):
        if el not in ser_cache:
            ref = elements[el]['ref']
            found = None
            for d in pref_order(el):
                for p in dbs[d].params:
                    if p['phase'] == ref and p['type'] == 'G' and {sp for sub in p['subl'] for sp in sub} - {'VA'} == {el}:
                        found = expand(dbs[d], p['los'], p['exprs'])
                        break
                if found is not None:
                    break
            if found is None:
                cands = ['GHSER' + el, 'GHSER' + el * 2]
                gname, d = next(((g, dd) for dd in pref_order(el) for g in cands if g in dbs[dd].funcs), (None, None))
                if d is None:
                    raise SystemExit('no SER reference for %s' % el)
                found = expand(dbs[d], *dbs[d].funcs[gname])
            ser_cache[el] = found
        return ser_cache[el]

    def unassessed_pw(phase, sites, combo):
        """G per formula unit = sum_s a_s G_SER(E_s) + 15000 J per mole of atoms (+ 40000 J per mole of C, solids)."""
        total, atoms, c_extra = None, 0.0, 0.0
        for sub_i, sp in enumerate(combo):
            if sp == 'VA':
                continue
            a = sites[sub_i]
            atoms += a
            if sp == 'C':
                c_extra += a
            term = pw_map(ser_pw_of(sp), lambda poly, a=a: {k: a * v for k, v in poly.items()})
            total = term if total is None else pw_combine(total, term, poly_add)
        extra = UNASSESSED_G * atoms + (UNASSESSED_C * c_extra if phase in SOLID3 else 0.0)
        return pw_add_const(total, extra)

    # ---- build phases
    vt = ValueTable()
    phases_out = OrderedDict()
    fallback_count = 0
    for fn in sorted(set(phase_cons) | set(SOLUTION)):
        if fn in excluded:
            continue
        mem = final_members.get(fn, [])
        if fn in SOLUTION:
            sites = SOLUTION_SITES[fn]
            cons = phase_cons[fn]
        else:
            if not mem:
                continue
            sites = dbs[mem[0][0]].phases[mem[0][1]]['ratios']
            cons = phase_cons[fn]
        # magnetic
        mag = None
        for d, name in mem:
            db = dbs[d]
            if name in db.typedef_name:
                afm, p_ = db.typedef_name[name]
                mag = {'p': p_, 'afm': afm}
                break
            ch = db.phases[name]['char']
            if ch in db.typedef_char:
                afm, p_ = db.typedef_char[ch]
                mag = {'p': p_, 'afm': afm}
                break
        if fn in SOLUTION_MAG and mag is not None:
            if (mag['p'], mag['afm']) != SOLUTION_MAG[fn]:
                warn('magnetic data of %s differ from the expected %s' % (fn, SOLUTION_MAG[fn]))
        params = []
        # non-unary
        for d, p in kept_nonunary.get(fn, []):
            pw = expand(dbs[d], p['los'], p['exprs'])
            params.append({'k': p['type'], 'c': p['subl'], 'o': p['order'], 'v': vt.index(pw), 's': d})
        # unary (chosen DB only)
        for (ph, el), (d, plist) in chosen_unary.items():
            if ph != fn:
                continue
            for dd, p in plist:
                if d == 'fallback':
                    pw = p['pw']
                    src = 'fallback'
                else:
                    pw = expand(dbs[dd], p['los'], p['exprs'])
                    src = dd
                params.append({'k': p['type'], 'c': p['subl'], 'o': p['order'], 'v': vt.index(pw), 's': src})
        if fn in SOLUTION:
            for a, b in estimated_pairs:
                L0 = miedema_cache.get((a, b, fn))
                if L0 is None:
                    continue
                c = [[a, b]] if fn == 'LIQUID' else [[a, b], ['VA']]
                params.append({'k': 'L', 'c': c, 'o': 0, 'v': vt.index(pw_const(L0)), 's': 'estimated'})
        # de-duplicate
        seen = set()
        uniq = []
        for q in sorted(params, key=lambda q: (['G', 'L', 'TC', 'BM'].index(q['k']), q['o'], json.dumps(q['c']))):
            key = (q['k'], json.dumps(q['c']), q['o'])
            if key in seen:
                stats['param: duplicate dropped'] += 1
                continue
            seen.add(key)
            uniq.append(q)
        if fn in SCREEN_EXCLUDED:
            excluded[fn] = SCREEN_EXCLUDED[fn]
            continue
        if fn not in SOLUTION and not any(q['k'] == 'G' for q in uniq):
            excluded[fn] = 'no G parameter kept: every endmember is unassessed in the kept data'
            continue
        # every endmember without a parameter gets an explicit unassessed one, so no corner is accidentally stable
        for combo in missing_endmembers(cons, uniq):
            pw = unassessed_pw(fn, sites, combo)
            uniq.append({'k': 'G', 'c': [[sp] for sp in combo], 'o': 0, 'v': vt.index(pw), 's': 'unassessed'})
            stats['unassessed endmember parameters'] += 1
        entry = {'label': LABELS.get(fn, fn), 'sites': sites, 'cons': cons, 'mag': mag, 'params': uniq}
        phases_out[fn] = entry
    copied = copy_interactions(phases_out, vt, miedema_cache, stats, warn, pairs, miedema_elastic)
    zero_idx = {i for i, segs in enumerate(vt.values) if all(not t for _, t in segs)}
    for fn, entry in phases_out.items():
        stats['explicit zero G endmembers from the source (kept)'] += sum(
            1 for q in entry['params'] if q['k'] == 'G' and q['s'] != 'unassessed' and q['v'] in zero_idx)
    # ---- Miedema estimates (computed once)
    return finish(args, notes, dbs, elements, phases_out, vt, pairs, fallback, unary_issues, stats, excluded,
                  estimated_pairs, final_name, kept_nonunary, chosen_unary, copied)


def finish(args, notes, dbs, elements, phases_out, vt, pairs, fallback, unary_issues, stats, excluded,
           estimated_pairs, final_name, kept_nonunary, chosen_unary, copied):
    out = OrderedDict()
    out['sources'] = SOURCES
    out['elements'] = OrderedDict((el, {'mass': v['mass'], 'ref': v['ref']}) for el, v in elements.items())
    out['basis'] = vt.basis
    out['values'] = vt.values
    out['phases'] = phases_out
    out['pairs'] = pairs
    out['fallbackUnary'] = fallback
    out['excluded'] = OrderedDict(sorted(excluded.items()))
    out['copiedPairs'] = OrderedDict((k, v) for k, v in copied.items() if v)
    text = json.dumps(out, separators=(',', ':'))
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, 'w') as fh:
        fh.write(text)
    nparam = sum(len(p['params']) for p in phases_out.values())
    print('\nwrote %s: %d bytes, %d phases, %d parameters, %d values' %
          (args.out, len(text.encode()), len(phases_out), nparam, len(vt.values)))
    print('estimated pairs (%d): %s' % (sum(1 for v in pairs.values() if v == 'estimated'),
                                       ', '.join(k for k, v in pairs.items() if v == 'estimated')))
    print('fallback unaries:', [(f['phase'], f['element']) for f in fallback])
    print('unary inconsistencies > 50 J/mol:', unary_issues)
    print('excluded phases:', len(excluded))
    for k, v in stats.items():
        print('  %s: %d' % (k, v))
    for d in dbs.values():
        if d.malformed:
            print('malformed statements dropped in %s: %s' % (d.id, d.malformed))
    for n in notes:
        print('NOTE:', n)
    return 0


if __name__ == '__main__':
    sys.exit(main())
