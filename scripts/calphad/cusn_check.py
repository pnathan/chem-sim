# Cu-rich Cu-Sn liquidus/solidus from the NIST solder database (pycalphad) at the compositions of the digitised bench table.
import sys, json
sys.path.insert(0, 'scripts/calphad')
from solder_check import *
def fr_cu(wtSn, T):
    x = (wtSn / M['SN']) / (wtSn / M['SN'] + (100 - wtSn) / M['CU'])
    cond = {v.T: T, v.P: 101325, v.N: 1, v.X('SN'): x}
    eq = equilibrium(DB, ['CU', 'SN', 'VA'], sorted(DB.phases.keys()), cond, verbose=False)
    out = {}
    for p, n in zip(np.atleast_1d(eq.Phase.values.squeeze()), np.atleast_1d(eq.NP.values.squeeze())):
        if p and str(p) != '' and not np.isnan(n): out[str(p)] = out.get(str(p), 0) + float(n)
    return out
def job3(w):
    sol = bis(lambda T: fr_cu(w, T).get('LIQUID', 0) > 1e-4, 900, 1500)
    liq = bis(lambda T: sum(n for p, n in fr_cu(w, T).items() if p != 'LIQUID') < 1e-4, sol + 273.15 - 0.5, 1500)
    return (w, round(sol, 1), round(liq, 1))
if __name__ == '__main__':
    ws = [2, 4, 6, 8, 10, 12, 14]
    with Pool(4) as p: res = p.map(job3, ws)
    for r in res: print(r)
    json.dump(res, open('scripts/calphad/cusn_check.json', 'w'))
