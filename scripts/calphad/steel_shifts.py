# Critical temperatures of Fe-C-X steels (X = Mn, Cr, Ni, Si, Mo) on heating from the MatCalc open steel database, metastable Fe-Fe3C.
#   a1     : first austenite appears (lower critical temperature, Ae1)
#   a_end  : last ferrite/cementite disappears below 1450 K (Ae3 for hypoeutectoid steel, Acm for hypereutectoid)
#   solidus/liquidus : first liquid appears / last solid disappears
import sys, json, itertools
sys.path.insert(0, 'scripts/calphad')
from steel import *
from multiprocessing import Pool
def solids(wt, T, excl): return sum(n for p, n in fractions(wt, T).items() if p not in excl)
def job(args):
    C, X, x = args
    wt = {'C': C}
    if X: wt[X] = x
    try:
        r = {}
        r['a1'] = bisect(lambda T: fractions(wt, T).get('FCC_A1', 0) > 1e-4, 650, 1350)
        r['a_end'] = bisect(lambda T: solids(wt, T, ['FCC_A1', 'LIQUID']) < 1e-4, r['a1'] + 273.15 - 1, 1500)
        r['solidus'] = bisect(lambda T: fractions(wt, T).get('LIQUID', 0) > 1e-4, 1300, 1950)
        r['liquidus'] = bisect(lambda T: solids(wt, T, ['LIQUID']) < 1e-4, r['solidus'] + 273.15 - 1, 2050)
        return (C, X, x, {k: round(v, 1) for k, v in r.items()})
    except Exception as e:
        return (C, X, x, {'error': str(e)[:80]})
if __name__ == '__main__':
    CS = [0.02, 0.1, 0.2, 0.4, 0.6, 0.76, 1.0, 1.4]
    tasks = [(C, None, 0) for C in CS]
    tasks += [(C, X, x) for C in CS for X in ('MN', 'CR', 'NI', 'SI', 'MO') for x in (0.5, 1.0, 2.0, 3.0)]
    res = []
    with Pool(4) as p:
        for out in p.imap_unordered(job, tasks):
            res.append(out); print(out, flush=True)
    json.dump([{'C': C, 'X': X, 'wt': x, **r} for C, X, x, r in res], open('scripts/calphad/steel_grid.json', 'w'), indent=1)
