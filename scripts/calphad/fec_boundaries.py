# Fe-C phase boundaries on heating, from the pycalphad test database cfe_broshe.tdb: for each carbon content find the temperatures where phases appear or vanish.
# Output: JSON {wt%C: {solidus, liquidus, a3_lo(alpha->alpha+gamma), a3_hi(alpha+gamma->gamma), acm(gamma+cementite->gamma), a1(start of any change from alpha+cementite)}} in C.
import sys, json; sys.path.insert(0, 'scripts/calphad')
from fec_invariants import *
def total(xC, T, excl): return sum(n for p, n in fractions(xC, T).items() if p not in excl)
def bisect(pred, lo, hi, tol=0.4):          # pred(lo) False, pred(hi) True
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        if pred(mid): hi = mid
        else: lo = mid
        if hi - lo < tol: break
    return 0.5 * (lo + hi) - 273.15
out = {}
for wt in [0.02, 0.1, 0.2, 0.4, 0.6, 0.76, 1.0, 1.4, 2.0, 2.5, 3.0, 3.5, 4.3, 5.0, 6.0]:
    xC = x_from_wt(wt); r = {}
    r['solidus'] = bisect(lambda T: fractions(xC, T).get('LIQUID', 0) > 1e-4, 900, 2000)
    r['liquidus'] = bisect(lambda T: total(xC, T, ['LIQUID']) < 1e-4, r['solidus'] + 273.15 - 1, 2100)
    if wt <= 1.0:   # ferrite -> austenite boundaries and cementite solvus, low temperature region
        r['bcc_gone'] = bisect(lambda T: fractions(xC, T).get('BCC_A2', 0) < 1e-4, 800, 1700)    # on heating: last bcc vanishes (A3 for hypoeutectoid; delta region ignored)
        r['fcc_first'] = bisect(lambda T: fractions(xC, T).get('FCC_A1', 0) > 1e-4, 500, 1500)    # on heating: first fcc appears (A1 for eutectoid and above)
    if wt >= 0.5:
        r['cementite_gone'] = bisect(lambda T: fractions(xC, T).get('CEMENTITE_D011', 0) < 1e-4, 600, 1700)   # Acm (hypereutectoid) or liquidus-side limit
    out[wt] = {k: round(v, 1) for k, v in r.items()}
    print(wt, out[wt], flush=True)
json.dump(out, open('scripts/calphad/fec_boundaries_' + ('metastable' if os.environ.get('METASTABLE') else 'stable') + '.json', 'w'), indent=1)
