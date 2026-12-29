#!/usr/bin/env python3
"""Reference equilibria for the exported thermo.json, and a check of the JSON evaluator against pycalphad.

Usage:
    python scripts/calphad/reference_points.py [--json PATH] [--scratch DIR] [--out PATH] [--skip-equilibria]

1. Writes a TDB from thermo.json into --scratch, so pycalphad evaluates exactly the kept parameters.
2. Evaluates G of LIQUID and FCC_A1 at random compositions and temperatures with a small Python evaluator for the
   JSON and compares with pycalphad (must agree within 1 J/mol).
3. Runs pycalphad equilibrium (P = 101325 Pa, N = 1, GRAPHITE suspended) at each reference point and writes
   tests/fixtures/thermo_reference.json: a list of {name, n, T, wt, phases: [{name, frac, x}], GM}, with
   n and x as mole fractions and GM in J per mole of atoms. Points that fail are skipped and listed.
"""
import argparse
import json
import math
import os
import random
import sys
import tempfile
import warnings

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
DEFAULT_JSON = os.path.join(REPO, 'src', 'data', 'calphad', 'thermo.json')
DEFAULT_OUT = os.path.join(REPO, 'tests', 'fixtures', 'thermo_reference.json')
R = 8.31446261815324
P_PA = 101325.0
SUSPEND = ['GRAPHITE']
TYPE_CHARS = 'abcdefghijklmnopqrstuvwxyz'

# (name, {element: wt% or None for the balance element}, [T in K])
POINTS = [
    ('Fe-0.4C', {'FE': None, 'C': 0.4}, [900, 1100, 1300, 1700, 1750, 1850]),
    ('Fe-3.5C', {'FE': None, 'C': 3.5}, [1000, 1400, 1450, 1600]),
    ('Fe-0.4C-0.8Mn-1Cr-0.2Mo', {'FE': None, 'C': 0.4, 'MN': 0.8, 'CR': 1.0, 'MO': 0.2}, [950, 1050, 1300, 1760]),
    ('Fe-18Cr-8Ni', {'FE': None, 'CR': 18.0, 'NI': 8.0}, [1100, 1300, 1700, 1800]),
    ('Cu-30Zn', {'CU': None, 'ZN': 30.0}, [700, 1000, 1190, 1300]),
    ('Cu-10Sn', {'CU': None, 'SN': 10.0}, [700, 1100, 1200, 1350]),
    ('Al-4.5Cu', {'AL': None, 'CU': 4.5}, [600, 800, 850, 950]),
    ('Al-7Si-0.35Mg', {'AL': None, 'SI': 7.0, 'MG': 0.35}, [700, 850, 870, 900]),
    ('Sn-37Pb', {'SN': None, 'PB': 37.0}, [400, 455, 460, 520]),
    ('Sn-3Ag-0.5Cu', {'SN': None, 'AG': 3.0, 'CU': 0.5}, [400, 492, 500]),
    ('Ni-20Cr', {'NI': None, 'CR': 20.0}, [1200, 1700]),
    ('Fe-50Cu', {'FE': None, 'CU': 50.0}, [1300, 1600, 1800]),
    ('304 Fe-18Cr-8Ni-1Mn-0.05C', {'FE': None, 'CR': 18.0, 'NI': 8.0, 'MN': 1.0, 'C': 0.05}, [900, 1300, 1700]),
    ('Tool steel Fe-0.9C-1.2Mn-0.5Cr-0.5W', {'FE': None, 'C': 0.9, 'MN': 1.2, 'CR': 0.5, 'W': 0.5}, [950, 1100]),
    ('Fe-6Mo-5Cr-6W-2V-0.9C', {'FE': None, 'MO': 6.0, 'CR': 5.0, 'W': 6.0, 'V': 2.0, 'C': 0.9}, [1200, 1500]),
    ('Fe-20Pb', {'FE': None, 'PB': 20.0}, [1900]),
    ('Fe-20Ag', {'FE': None, 'AG': 20.0}, [1900]),
    ('Fe-40Cr', {'FE': None, 'CR': 40.0}, [900]),
    ('Ni-13Al', {'NI': None, 'AL': 13.0}, [1300]),
    ('Cu-5Pb', {'CU': None, 'PB': 5.0}, [900, 1300]),
    ('Al-10Zn-3Mg', {'AL': None, 'ZN': 10.0, 'MG': 3.0}, [500, 800]),
    ('Cu-50Pb', {'CU': None, 'PB': 50.0}, [1200, 1350]),
    ('Cu-3Zr', {'CU': None, 'ZR': 3.0}, [1100]),
    ('Sn-58Bi', {'SN': None, 'BI': 58.0}, [400, 420]),
    ('8-element steel Fe-0.2C-1Mn-0.5Si-12Cr-2Ni-1Mo-0.2V', {'FE': None, 'C': 0.2, 'MN': 1.0, 'SI': 0.5, 'CR': 12.0,
                                                           'NI': 2.0, 'MO': 1.0, 'V': 0.2}, [1200, 1600, 2000]),
]


# ----------------------------------------------------------------------------- TDB from thermo.json

def basis_pow(name):
    """(power of T, power of LN(T)) of a basis name."""
    if name == '1':
        return 0.0, 0
    if name == 'T':
        return 1.0, 0
    if name == 'TLNT':
        return 1.0, 1
    if name == 'LNT':
        return 0.0, 1
    body = name[2:]                       # 'T^n' or 'T^nLNT'
    lnt = body.endswith('LNT')
    return float(body[:-3] if lnt else body), 1 if lnt else 0


def basis_tdb(name):
    if name == '1':
        return ''
    if name == 'T':
        return '*T'
    if name == 'TLNT':
        return '*T*LN(T)'
    if name == 'LNT':
        return '*LN(T)'
    body = name[2:]
    lnt = body.endswith('LNT')
    power = body[:-3] if lnt else body
    return '*T**(%s)%s' % (power, '*LN(T)' if lnt else '')


def value_expr(basis, terms):
    if not terms:
        return '0'
    return ''.join('%+.12E%s' % (c, basis_tdb(basis[idx])) for idx, c in terms)


def value_segments(basis, segs):
    """TDB range expression '1 e0; hi0 Y e1; ...; last N' from [[hi, terms], ...]."""
    out = []
    for i, (hi, terms) in enumerate(segs):
        e = value_expr(basis, terms)
        out.append('1.0 ' + e if i == 0 else '%r Y %s' % (float(segs[i - 1][0]), e))
    out.append('%r N' % float(segs[-1][0]))
    return '; '.join(out)


def tdb_text(th):
    basis = th['basis']
    lines = ['$ TDB written by scripts/calphad/reference_points.py from thermo.json (derivative database)']
    for el, v in th['elements'].items():
        lines.append('ELEMENT %s %s %r 0 0 !' % (el, v['ref'], float(v['mass'])))
    lines.append('ELEMENT VA VACUUM 0 0 0 !')
    chars = iter(TYPE_CHARS)
    char_of = {}
    for name, ph in th['phases'].items():
        if ph.get('mag'):
            ch = next(chars)
            char_of[name] = ch
            lines.append('TYPE_DEFINITION %s GES AMEND_PHASE_DESCRIPTION %s MAGNETIC %r %r !' % (
                ch, name, float(ph['mag']['afm']), float(ph['mag']['p'])))
    for name, ph in th['phases'].items():
        lines.append('PHASE %s %%%s %d %s !' % (name, char_of.get(name, ''), len(ph['sites']),
                                                 ' '.join(repr(float(r)) for r in ph['sites'])))
        lines.append('CONSTITUENT %s :%s : !' % (name, ' : '.join(','.join(sub) for sub in ph['cons'])))
    ktype = {'G': 'G', 'L': 'L', 'TC': 'TC', 'BM': 'BMAGN'}
    for name, ph in th['phases'].items():
        for q in ph['params']:
            subs = ':'.join(','.join(sub) for sub in q['c'])
            lines.append('PARAMETER %s(%s,%s;%d) %s !' % (
                ktype[q['k']], name, subs, q['o'], value_segments(basis, th['values'][q['v']])))
    return '\n'.join(lines) + '\n'


# ----------------------------------------------------------------------------- JSON evaluator

class JsonModel:
    """Gibbs energy per mole of atoms of one phase from thermo.json, restricted to a species subset (as pycalphad)."""

    def __init__(self, th, phase, species):
        self.th = th
        self.ph = th['phases'][phase]
        self.basis = th['basis']
        self.sites = self.ph['sites']
        self.cons = [[s for s in sub if s in species] for sub in self.ph['cons']]
        self.params = [q for q in self.ph['params']
                       if all(s in species or s == 'VA' for sub in q['c'] for s in sub)]
        self.count = {}
        for q in self.params:
            key = json.dumps(q['c'])
            self.count[key] = self.count.get(key, 0) + 1

    def _val(self, idx, T):
        segs = self.th['values'][idx]
        val = 0.0
        for hi, terms in segs:
            if T <= hi:
                break
        for i, c in terms:
            a, b = basis_pow(self.basis[i])
            val += c * T ** a * math.log(T) ** b
        return val

    def G(self, T, y):
        """y[s][i]: site fraction of self.cons[s][i]. Returns J per mole of atoms."""
        g = 0.0
        beta_sum = tc_sum = 0.0
        for q in self.params:
            idx = [[self.cons[s].index(sp) if sp in self.cons[s] else -1 for sp in sub]
                   for s, sub in enumerate(q['c'])]
            if any(i < 0 for sub in idx for i in sub):
                continue
            if q['k'] == 'G':
                if all(len(sub) == 1 for sub in idx):
                    term = 1.0
                    for s, sub in enumerate(idx):
                        term *= y[s][sub[0]]
                    g += term * self._val(q['v'], T)
            elif q['k'] == 'L':
                g += self._interaction(q, idx, y, T)
            elif q['k'] == 'BM':
                beta_sum += self._interaction(q, idx, y, T)
            elif q['k'] == 'TC':
                tc_sum += self._interaction(q, idx, y, T)
        ideal = 0.0
        for s, sub in enumerate(self.cons):
            for i in range(len(sub)):
                if y[s][i] > 0:
                    ideal += self.sites[s] * y[s][i] * math.log(y[s][i])
        g += R * T * ideal
        norm = sum(self.sites[s] * sum(y[s][i] for i, sp in enumerate(sub) if sp != 'VA')
                   for s, sub in enumerate(self.cons))
        return (g + self._magnetic(T, beta_sum, tc_sum, norm)) / norm

    def _interaction(self, q, idx, y, T):
        """Redlich-Kister / Muggianu term as in pycalphad.Model.redlich_kister_sum."""
        multi = [sub for sub in idx if len(sub) > 1]
        term = 1.0
        for s, sub in enumerate(idx):
            for i in sub:
                term *= y[s][i]
        order = sum(len(sub) - 1 for sub in multi)
        o = q['o']
        val = self._val(q['v'], T)
        if order == 0:
            return term * val
        if o == 0 and order >= 3:
            return term * val                      # composition-independent in pycalphad too
        if order == 1:
            s = next(s for s, sub in enumerate(idx) if len(sub) > 1)
            sub = idx[s]
            return term * (y[s][sub[0]] - y[s][sub[1]]) ** o * val
        if order == 2 and len(multi) == 1 and o <= 2:
            s = next(s for s, sub in enumerate(idx) if len(sub) > 1)
            ys = [y[s][i] for i in idx[s]]
            tot = sum(ys)
            v = [yi + (1.0 - tot) / 3.0 for yi in ys]
            factor = v[o] if (o > 0 or self.count[json.dumps(q['c'])] > 1) else 1.0
            return term * factor * val
        raise NotImplementedError('interaction not evaluated here: %s order %d' % (q['c'], o))

    def _magnetic(self, T, beta_sum, tc_sum, norm):
        mag = self.ph.get('mag')
        if not mag:
            return 0.0
        p, afm = mag['p'], mag['afm']
        beta = beta_sum / (afm if beta_sum <= 0 else 1.0) / norm
        tc = tc_sum / (afm if tc_sum <= 0 else 1.0)
        A = 518.0 / 1125.0 + (11692.0 / 15975.0) * (1.0 / p - 1.0)
        tau_pos = T / (tc + 1e-9)
        tau_neg = T / (tc / afm + 1e-9)

        def sub(tau):
            return 1.0 - (1.0 / A) * ((79.0 / (140.0 * p)) * tau ** -1 + (474.0 / 497.0) * (1.0 / p - 1.0) *
                                      (tau ** 3 / 6.0 + tau ** 9 / 135.0 + tau ** 15 / 600.0))

        def sup(tau):
            return -(1.0 / A) * (tau ** -5 / 10.0 + tau ** -15 / 315.0 + tau ** -25 / 1500.0)

        if tc / afm > T:
            gfun = sub(tau_neg)
        elif tc > T:
            gfun = sub(tau_pos)
        elif tc > 0:
            gfun = sup(tau_pos)
        elif tc < 0:
            gfun = sup(tau_neg)
        else:
            gfun = 0.0
        return R * T * math.log(beta + 1.0) * gfun


# ----------------------------------------------------------------------------- pycalphad

def load_dbf(path):
    warnings.filterwarnings('ignore')
    from pycalphad import Database
    return Database(path)


def pycalphad_G(dbf, phase, species, T, y):
    """pycalphad molar Gibbs energy (per mole of atoms) of one phase at the given site fractions."""
    import pycalphad.variables as v
    from pycalphad import Model
    m = Model(dbf, species, phase)
    subs = {v.T: T, v.P: P_PA}
    for (s, sp), val in y.items():
        subs[v.SiteFraction(phase, s, sp)] = val
    expr = m.GM
    unresolved = [str(sym) for sym in expr.free_symbols if sym not in subs]
    value = float(expr.xreplace({sym: subs[sym] for sym in expr.free_symbols if sym in subs}).evalf())
    return value, unresolved


def random_checks(th, dbf, rng, count=5):
    specs = {
        'LIQUID': ['FE', 'CR', 'NI', 'C'],
        'FCC_A1': ['FE', 'CR', 'NI', 'C', 'VA'],
    }
    rows = []
    for phase, species in specs.items():
        model = JsonModel(th, phase, species)
        for _ in range(count):
            T = rng.uniform(900.0, 1900.0)
            metals = [s for s in species if s not in ('VA', 'C')]
            w = [rng.uniform(0.05, 1.0) for _ in metals]
            tot = sum(w)
            ym = [x / tot for x in w]
            if phase == 'LIQUID':
                c = rng.uniform(0.02, 0.2)
                site = {(0, sp): ym[i] * (1 - c) for i, sp in enumerate(metals)}
                site[(0, 'C')] = c
            else:
                c = rng.uniform(0.0, 0.2)
                site = {(0, sp): ym[i] * (1 - c) for i, sp in enumerate(metals)}
                site[(1, 'C')] = c
                site[(1, 'VA')] = 1.0 - c
            y = [[site.get((s, sp), 0.0) for sp in sub] for s, sub in enumerate(model.cons)]
            g_json = model.G(T, y)
            g_pc, unresolved = pycalphad_G(dbf, phase, species, T, site)
            rows.append({'phase': phase, 'T': round(T, 3), 'G_json': g_json, 'G_pycalphad': g_pc,
                         'diff': g_json - g_pc, 'unresolved': unresolved})
    return rows


def wt_to_mole(th, wt):
    dep = next(el for el, v in wt.items() if v is None)
    fr = {el: (100.0 - sum(v for v in wt.values() if v is not None)) if el == dep else v for el, v in wt.items()}
    moles = {el: fr[el] / th['elements'][el]['mass'] for el in wt}
    tot = sum(moles.values())
    return {el: moles[el] / tot for el in wt}, dep


def run_equilibrium(th, dbf, wt, T):
    import numpy as np
    import pycalphad.variables as v
    from pycalphad import equilibrium
    x, dep = wt_to_mole(th, wt)
    comps = list(wt.keys()) + ['VA']
    # a phase takes part if every sublattice has at least one species in this system (pycalphad drops the others)
    phases = [p for p, ph in dbf.phases.items()
              if p not in SUSPEND and all(any(s.name in comps for s in sub) for sub in ph.constituents)]
    conds = {v.P: P_PA, v.N: 1, v.T: T}
    for el in wt:
        if el != dep:
            conds[v.X(el)] = x[el]
    eq = equilibrium(dbf, comps, phases, conds, verbose=False)
    comp_names = [str(c) for c in eq.coords['component'].values]
    gm = float(np.squeeze(eq.GM.values))
    np_vals = np.squeeze(eq.NP.values).reshape(-1)
    names = np.squeeze(eq.Phase.values).reshape(-1)
    xs = np.squeeze(eq.X.values).reshape(len(names), -1)
    out = []
    for k, pn in enumerate(names):
        if not pn or not (np_vals[k] > 0):
            continue
        xd = {c: round(float(xs[k][j]), 8) for j, c in enumerate(comp_names) if c != 'VA'}
        out.append({'name': str(pn), 'frac': round(float(np_vals[k]), 8), 'x': xd})
    return gm, x, out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--json', default=DEFAULT_JSON)
    ap.add_argument('--scratch', default=os.path.join(tempfile.gettempdir(), 'chem-sim-calphad'))
    ap.add_argument('--out', default=DEFAULT_OUT)
    ap.add_argument('--skip-equilibria', action='store_true')
    args = ap.parse_args(argv)
    with open(args.json) as fh:
        th = json.load(fh)
    os.makedirs(args.scratch, exist_ok=True)
    tdb_path = os.path.join(args.scratch, 'thermo_export.tdb')
    text = tdb_text(th)
    with open(tdb_path, 'w') as fh:
        fh.write(text)
    print('wrote TDB %s (%d bytes)' % (tdb_path, len(text)))
    dbf = load_dbf(tdb_path)
    print('pycalphad loaded %d phases' % len(dbf.phases))

    rows = random_checks(th, dbf, random.Random(20260101))
    for r in rows:
        print('  %-7s T=%8.2f  G_json=%14.4f  G_pycalphad=%14.4f  diff=%+.6f  unresolved=%s' % (
            r['phase'], r['T'], r['G_json'], r['G_pycalphad'], r['diff'], r['unresolved']))
    worst = max(abs(r['diff']) for r in rows)
    print('max |JSON - pycalphad| = %.6g J/mol: %s' % (worst, 'PASS' if worst <= 1.0 else 'FAIL'))
    if args.skip_equilibria:
        return 0

    results, skipped = [], []
    for name, wt, temps in POINTS:
        for T in temps:
            try:
                gm, x, phases = run_equilibrium(th, dbf, wt, float(T))
                results.append({'name': name, 'n': {k: round(v, 8) for k, v in x.items()}, 'T': T,
                                'wt': {k: v for k, v in wt.items()}, 'phases': phases, 'GM': gm})
                print('%-24s %5d K  GM=%12.2f  %s' % (name, T, gm, ' + '.join(
                    '%s %.3f' % (p['name'], p['frac']) for p in phases)))
            except Exception as exc:  # reported, not hidden
                skipped.append((name, T, str(exc)[:200]))
                print('SKIPPED %s %d K: %s' % (name, T, str(exc)[:200]))
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, 'w') as fh:
        json.dump(results, fh, indent=1)
    print('wrote %s: %d points, %d skipped' % (args.out, len(results), len(skipped)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
