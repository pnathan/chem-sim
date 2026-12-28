# 1-D liquidus/solidus tables (wt% solute in Sn) for lead-free solder binaries from the NIST solder database, via pycalphad. Output: scripts/calphad/solder_tables.json
import sys, json
sys.path.insert(0, 'scripts/calphad')
from solder_check import *
GRID = {'AG': [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10], 'CU': [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1, 1.5, 2, 3],
        'BI': [0, 2, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 58, 62, 66, 70, 75, 80, 90], 'SB': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12]}
def job2(a):
    el, x = a
    if x == 0: return (el, x, 231.93, 231.93)
    r = job((f'{el}{x}', {el: x}, None, None))
    return (el, x, r[2], r[3])
if __name__ == '__main__':
    tasks = [(el, x) for el, xs in GRID.items() for x in xs]
    out = {el: [] for el in GRID}
    with Pool(4) as p:
        for el, x, sol, liq in p.imap(job2, tasks):
            out[el].append([x, liq, sol]); print(el, x, liq, sol, flush=True)
    for el in out: out[el].sort()
    json.dump(out, open('scripts/calphad/solder_tables.json', 'w'))
