# Liquidus of the pycalphad Fe-C database vs the 11 measured cast-iron freezing temperatures (Roeser & Wensel 1941, Table 6), corrected to equivalent Fe-C with the paper's Table 5 coefficients.
import sys; sys.path.insert(0, 'scripts/calphad')
from fec_invariants import *
ROWS = [('XI',1.96,.25,.14,.06,.85,1380),('X',2.00,.24,.15,.06,.84,1380),('XII',1.97,.27,.14,.06,1.50,1365),('VI',2.29,.35,.27,.04,1.24,1350),('III',3.08,.44,.35,.04,1.68,1250),('IV',3.10,.48,.35,.04,1.69,1250),
        ('XIV',2.89,.44,.66,.03,2.88,1195),('XIII',3.27,.52,.59,.03,2.87,1155),('IX',3.60,.58,.67,.03,2.86,1150),('VIII',3.63,.59,.68,.03,2.87,1150),('VII',3.76,.54,.46,.05,2.10,1150)]
def liquidus(wt):
    xC = x_from_wt(wt)
    def solid_present(T): return sum(n for p, n in fractions(xC, T).items() if p != 'LIQUID') > 1e-4
    lo, hi = 1100.0, 1900.0                       # K
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        if solid_present(mid): lo = mid
        else: hi = mid
        if hi - lo < 0.5: break
    return 0.5 * (lo + hi) - 273.15
tot = 0
for id_, C, Mn, P, S, Si, meas in ROWS:
    equiv = meas + 8 * Si + 5 * Mn + 30 * P + 25 * S
    m = liquidus(C); d = m - equiv; tot += abs(d)
    print(f'{id_:5s} C {C:4.2f}  equivalent Fe-C measured {equiv:6.0f}  CALPHAD {m:7.1f}  diff {d:+6.1f}', flush=True)
print(f'mean |diff| {tot / len(ROWS):.1f} C over {len(ROWS)} irons (bench linearised boundary: 26.5 C)')
