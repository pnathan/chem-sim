# Equilibrium enthalpy H(T, wt% C) of Fe-C (metastable Fe-Fe3C) from the MatCalc open steel database (mc_fe, cleaned copy) with pycalphad: liquid, bcc (ferrite and delta), fcc (austenite), cementite.
# Output kJ/kg relative to 25 C at the same composition, on a 10 C grid from 25 to 1700 C. Includes the Curie anomaly, the ferrite-austenite and eutectoid transformation heats and melting.
import sys, os, json, warnings
warnings.filterwarnings('ignore')
import numpy as np
from pycalphad import Database, equilibrium, variables as v
from multiprocessing import Pool
DB = Database(os.environ.get('MCFE', '/tmp/claude-0/s/455374447881/scratchpad/tdb/mc_fe_pyc.tdb'))
MC, MFE = 12.011, 55.845
XS = [0.0, 0.02, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.76, 0.85, 1.0, 1.2, 1.4, 1.7, 2.0, 2.3, 2.6, 3.0, 3.5, 4.0, 4.3, 4.6, 5.0, 5.5, 6.0, 6.5, 6.67]
GAMMA = bool(os.environ.get('GAMMA'))   # GAMMA=1: only austenite is offered to the solver (retained, undercooled austenite as in a quench; no transformation heat), up to 1100 C
TS = list(range(25, 1101, 10)) if GAMMA else list(range(25, 1701, 10))
PHASES = ['FCC_A1'] if GAMMA else ['LIQUID', 'BCC_A2', 'FCC_A1', 'CEMENTITE']
def run(wt):
    xC = (wt / MC) / (wt / MC + (100 - wt) / MFE)
    comps = ['FE', 'C', 'VA'] if wt > 0 else ['FE', 'VA']
    cond = {v.P: 101325, v.N: 1}
    if wt > 0: cond[v.X('C')] = xC
    Mavg = (1 - xC) * MFE + xC * MC if wt > 0 else MFE
    out, liq = [], []
    for TC in TS:
        c = dict(cond); c[v.T] = TC + 273.15 if TC != 25 else 298.15
        eq = equilibrium(DB, comps, PHASES, c, output='HM', verbose=False)
        out.append(float(eq.HM.values.squeeze()) / Mavg)    # J/mol / (g/mol) = kJ/kg
        lf = 0.0
        for ph, n in zip(np.atleast_1d(eq.Phase.values.squeeze()), np.atleast_1d(eq.NP.values.squeeze())):
            if str(ph) == 'LIQUID' and not np.isnan(n): lf += float(n)
        liq.append(lf)   # mole fraction of liquid (approximately the mass fraction)
    h0 = out[0]
    return wt, [round(h - h0, 2) for h in out], [round(l, 4) for l in liq]
if __name__ == '__main__':
    res, resl = {}, {}
    with Pool(4) as p:
        for wt, row, lrow in p.imap_unordered(run, XS): res[wt] = row; resl[wt] = lrow; print('done', wt, row[-1], flush=True)
    json.dump({'xs': XS, 'Ts': TS, 'H': [res[x] for x in XS], 'liq': [resl[x] for x in XS]}, open('scripts/calphad/' + ('fec_gamma_enthalpy.json' if GAMMA else 'fec_enthalpy.json'), 'w'))
