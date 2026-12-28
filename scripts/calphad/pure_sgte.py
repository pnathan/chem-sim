# Enthalpy tables of pure elements from the SGTE unary data inside the NIST solder database (Dinsdale 1991 functions), via pycalphad.
# Output: H(T) - H(298.15 K) of the stable solid (J/mol) on a 100 K grid up to the melting point, the melting temperature, heat of fusion and liquid Cp at Tm.
import os, sys, json, warnings
warnings.filterwarnings('ignore')
import numpy as np
from pycalphad import Database, equilibrium, variables as v
DB = Database('/tmp/claude-0/s/455374447881/scratchpad/tdb/solder.tdb')
def H(el, T):
    eq = equilibrium(DB, [el, 'VA'], sorted(DB.phases.keys()), {v.T: T, v.P: 101325, v.N: 1}, output='HM', verbose=False)
    return float(eq.HM.values.squeeze()), [str(p) for p in np.atleast_1d(eq.Phase.values.squeeze()) if str(p)]
def liquid_present(el, T):
    eq = equilibrium(DB, [el, 'VA'], sorted(DB.phases.keys()), {v.T: T, v.P: 101325, v.N: 1}, verbose=False)
    return any(str(p) == 'LIQUID' for p in np.atleast_1d(eq.Phase.values.squeeze()))
res = {}
for el, guess in [('CU', 1357.8), ('PB', 600.6), ('SN', 505.1), ('AG', 1234.9), ('BI', 544.6), ('SB', 903.8)]:
    lo, hi = guess - 30, guess + 30
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        if liquid_present(el, mid): hi = mid
        else: lo = mid
        if hi - lo < 0.01: break
    Tm = 0.5 * (lo + hi)
    h0 = H(el, 298.15)[0]
    grid = [298.15] + [float(t) for t in range(300, int(Tm) , 100)] + [Tm - 0.02]
    Hs = [(T, round(H(el, T)[0] - h0, 1)) for T in grid]
    Hl = H(el, Tm + 0.02)[0] - h0; Hs_Tm = Hs[-1][1]
    cpl = (H(el, Tm + 20)[0] - H(el, Tm + 2)[0]) / 18
    res[el] = {'Tm_K': round(Tm, 2), 'dHfus_J_mol': round(Hl - Hs_Tm, 0), 'cpL_J_mol_K': round(cpl, 2), 'cp298': round((H(el, 308.15)[0] - H(el, 288.15)[0]) / 20, 2), 'H': Hs}
    print(el, {k: v_ for k, v_ in res[el].items() if k != 'H'}, flush=True)
json.dump(res, open('scripts/calphad/pure_sgte.json', 'w'))
