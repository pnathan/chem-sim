# Fe-C equilibria from the pycalphad test database cfe_broshe.tdb (SGTE pure-element data with an Fe-C assessment), used read-only from the installed package.
# Finds transformation temperatures on heating at fixed carbon content by scanning temperature and bisecting where a phase fraction crosses 1e-4.
import sys, os, numpy as np, warnings
import pycalphad
warnings.filterwarnings('ignore')
from pycalphad import Database, equilibrium, variables as v
db = Database(os.path.join(os.path.dirname(pycalphad.__file__), 'tests', 'databases', 'cfe_broshe.tdb'))
# METASTABLE=1 excludes graphite: the usual Fe-Fe3C (white iron / steel) diagram. Without it the stable Fe-graphite equilibrium is computed (eutectic 1153, eutectoid 738 C).
PH = ['LIQUID', 'BCC_A2', 'FCC_A1', 'CEMENTITE_D011'] + ([] if os.environ.get('METASTABLE') else ['GRAPHITE'])
MC, MFE = 12.011, 55.845
def x_from_wt(wt): n = wt / MC; return n / (n + (100 - wt) / MFE)
def fractions(xC, T):
    eq = equilibrium(db, ['FE', 'C', 'VA'], PH, {v.X('C'): xC, v.T: T, v.P: 101325, v.N: 1}, verbose=False)
    out = {}
    ph = eq.Phase.values.squeeze(); npv = eq.NP.values.squeeze()
    for p, n in zip(np.atleast_1d(ph), np.atleast_1d(npv)):
        if p and p != '' and not np.isnan(n): out[str(p)] = out.get(str(p), 0) + float(n)
    return out
def has(xC, T, phase, eps=1e-4): return fractions(xC, T).get(phase, 0) > eps
def cross(xC, phase, lo, hi, want_present_at_hi, tol=0.5):
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        if has(xC, mid, phase) == want_present_at_hi: hi = mid
        else: lo = mid
        if hi - lo < tol: break
    return 0.5 * (lo + hi)
if __name__ == '__main__':
    print('wt%C   solidus(C)  liquidus(C)   [liquid appears / disappears-solid on heating]')
    for wt in [0.1, 0.4, 0.76, 1.5, 2.0, 3.0, 4.3]:
        xC = x_from_wt(wt)
        # liquid is absent at 900 C and present at 1700 C for all of these
        Ts = cross(xC, 'LIQUID', 900, 2000, True)                       # first liquid on heating = solidus
        # liquidus: temperature above which only liquid is stable = where the non-liquid phases vanish
        def solid_present(T): return sum(n for p, n in fractions(xC, T).items() if p != 'LIQUID') > 1e-4
        lo, hi = Ts, 2000
        for _ in range(40):
            mid = 0.5 * (lo + hi)
            if solid_present(mid): lo = mid
            else: hi = mid
            if hi - lo < 0.5: break
        print(f'{wt:5.2f}  {Ts - 273.15:8.1f}   {0.5 * (lo + hi) - 273.15:8.1f}', flush=True)
