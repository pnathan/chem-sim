# Solidus and liquidus of solder alloys from the NIST solder database (Kattner; solder.tdb, http://www.metallurgy.nist.gov/phase/solder/solder.tdb) with pycalphad, vs recalled measured melting ranges.
import sys, os, json, warnings
warnings.filterwarnings('ignore')
import numpy as np
from pycalphad import Database, equilibrium, variables as v
from multiprocessing import Pool
DB = Database(os.environ.get('SOLDER_TDB', '/tmp/claude-0/s/455374447881/scratchpad/tdb/solder.tdb'))
M = {'AG': 107.868, 'BI': 208.98, 'CU': 63.546, 'PB': 207.2, 'SB': 121.76, 'SN': 118.71}
def xmol(wt):
    w = dict(wt); w['SN'] = 100 - sum(w.values()); n = {k: x / M[k] for k, x in w.items()}; t = sum(n.values()); return {k: x / t for k, x in n.items() if k != 'SN'}, sorted(w)
def fr(wt, T):
    x, comps = xmol(wt)
    cond = {v.T: T, v.P: 101325, v.N: 1}; cond.update({v.X(k): val for k, val in x.items()})
    eq = equilibrium(DB, comps + ['VA'], sorted(DB.phases.keys()), cond, verbose=False)
    out = {}
    for p, n in zip(np.atleast_1d(eq.Phase.values.squeeze()), np.atleast_1d(eq.NP.values.squeeze())):
        if p and str(p) != '' and not np.isnan(n): out[str(p)] = out.get(str(p), 0) + float(n)
    return out
def bis(pred, lo, hi, tol=0.15):
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        if pred(mid): hi = mid
        else: lo = mid
        if hi - lo < tol: break
    return 0.5 * (lo + hi) - 273.15
def job(a):
    name, wt, ms, ml = a
    try:
        sol = bis(lambda T: fr(wt, T).get('LIQUID', 0) > 1e-4, 350, 800)
        liq = bis(lambda T: sum(n for p, n in fr(wt, T).items() if p != 'LIQUID') < 1e-4, sol + 273.15 - 0.5, 900)
        return (name, wt, round(sol, 1), round(liq, 1), ms, ml)
    except Exception as e:
        return (name, wt, None, None, ms, ml, str(e)[:80])
CASES = [  # name, wt% of solute(s) (balance Sn), measured solidus, measured liquidus (C); recalled datasheet/handbook values
    ('Sn-37Pb eutectic', {'PB': 37.0}, 183, 183), ('Sn-3.5Ag eutectic', {'AG': 3.5}, 221, 221), ('Sn-0.7Cu eutectic', {'CU': 0.7}, 227, 227), ('Sn-58Bi eutectic', {'BI': 58.0}, 139, 139),
    ('SAC305 (Sn-3Ag-0.5Cu)', {'AG': 3.0, 'CU': 0.5}, 217, 220), ('SAC405 (Sn-4Ag-0.5Cu)', {'AG': 4.0, 'CU': 0.5}, 217, 220), ('Sn-5Sb', {'SB': 5.0}, 232, 240),
    ('60Sn-40Pb', {'PB': 40.0}, 183, 191), ('37Sn-63Pb', {'PB': 63.0}, 183, 247),
]
if __name__ == '__main__':
    with Pool(4) as p:
        for r in p.imap(job, [(n, w, s, l) for n, w, s, l in CASES]): print(r, flush=True)
