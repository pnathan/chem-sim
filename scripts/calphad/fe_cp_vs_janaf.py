import os
import warnings; warnings.filterwarnings('ignore')
import numpy as np
from pycalphad import Database, equilibrium, variables as v
DB = Database('' + os.environ.get('MCFE', '/tmp/claude-0/s/455374447881/scratchpad/tdb/mc_fe_pyc.tdb') + '')
def hm(T, phases=('BCC_A2','FCC_A1','LIQUID')):
    eq = equilibrium(DB, ['FE','VA'], list(phases), {v.T: T, v.P: 101325, v.N: 1}, output='HM', verbose=False)
    return float(eq.HM.values.squeeze()), [str(p) for p in np.atleast_1d(eq.Phase.values.squeeze()) if str(p)]
H298 = hm(298.15)[0]
JANAF_CP = {298.15:25.094,300:25.140,400:27.386,500:29.702,600:32.049,700:34.602,800:37.949,900:43.095,1000:54.434,1100:46.401,1200:34.016}
print('T(K)   CALPHAD Cp   JANAF Cp   diff    (alpha/gamma stable phase from the database)')
for T, cj in JANAF_CP.items():
    h2, ph = hm(T + 5); h1, _ = hm(T - 5) if T > 298.15 else hm(T)
    cp = (h2 - h1) / (10 if T > 298.15 else 5)
    print(f'{T:6.1f} {cp:9.2f} {cj:9.2f} {100*(cp/cj-1):+6.1f} %  {ph}')
