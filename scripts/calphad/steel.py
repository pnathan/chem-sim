# Steel equilibria from the MatCalc open steel database (cleaned copy made by clean_mcfe.py). Metastable Fe-Fe3C: graphite is not offered to the solver.
import os, sys, warnings, json
warnings.filterwarnings('ignore')
import numpy as np
from pycalphad import Database, equilibrium, variables as v
DB = Database(os.environ.get('MCFE', '/tmp/claude-0/s/455374447881/scratchpad/tdb/mc_fe_pyc.tdb'))
PHASES = ['LIQUID', 'BCC_A2', 'FCC_A1', 'CEMENTITE']
MASS = {'FE': 55.845, 'C': 12.011, 'MN': 54.938, 'CR': 51.996, 'NI': 58.693, 'SI': 28.086, 'MO': 95.95, 'V': 50.942, 'CU': 63.546, 'AL': 26.982}
def mole_fractions(wt):            # wt: {'C':wt%, 'MN':wt%, ...}; Fe is the balance
    w = dict(wt); w['FE'] = 100 - sum(w.values())
    n = {k: x / MASS[k] for k, x in w.items()}; tot = sum(n.values())
    return {k: x / tot for k, x in n.items() if k != 'FE'}
def fractions(wt, T, phases=PHASES):
    comps = ['FE'] + sorted(k for k in wt if wt[k] > 0) + ['VA']
    conds = {v.T: T, v.P: 101325, v.N: 1}
    for k, x in mole_fractions({k: x for k, x in wt.items() if x > 0}).items(): conds[v.X(k)] = x
    eq = equilibrium(DB, comps, phases, conds, verbose=False)
    out = {}
    for p, n in zip(np.atleast_1d(eq.Phase.values.squeeze()), np.atleast_1d(eq.NP.values.squeeze())):
        if p and str(p) != '' and not np.isnan(n): out[str(p)] = out.get(str(p), 0) + float(n)
    return out
def bisect(pred, lo, hi, tol=0.5):   # pred False at lo, True at hi; temperatures in K; returns C
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        if pred(mid): hi = mid
        else: lo = mid
        if hi - lo < tol: break
    return 0.5 * (lo + hi) - 273.15
