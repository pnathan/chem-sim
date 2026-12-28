# Usage: python frenkel_ladd.py <bcc|fcc> <mass amu> <T K> <cells per side> <start lattice const A> <spring K eV/A^2>; potential Meyer-Entel in FeME.eam (gunzip src/data/eam/Fe_MeyerEntel1998.eam.gz). Needs LAMMPS (python) with the MANYBODY and hybrid/scaled styles.
# Frenkel-Ladd free energy per atom (eV): H(lam) = (1-lam) U + lam U_E, U_E = sum 1/2 K |r - r0|^2 (r0 = ideal sites);  F(0) = F_E - int_0^1 <U_E - U> dlam,  F_E = -3 N kT ln( sqrt(2 pi kT / K) / Lambda ).
import sys, json, math
import numpy as np
from lammps import lammps
KB = 8.617333262e-5; HPL = 4.135667696e-15; AMU = 1.66053907e-27; EV = 1.602176634e-19
def build(struct, a, nc, pot, mass, hybrid):
    l = lammps(cmdargs=['-log','none','-screen','none','-nocite'])
    cmds = ["units metal","boundary p p p","atom_style atomic", f"lattice {struct} {a}", f"region box block 0 {nc} 0 {nc} 0 {nc}","create_box 1 box","create_atoms 1 box", f"mass 1 {mass}"]
    style, coeff = pot   # e.g. ('eam', '1 1 FeME.eam') or ('eam/alloy', '* * CuMishin.eam.alloy Cu')
    cmds += (["variable w equal 1.0", f"pair_style hybrid/scaled v_w {style}", "pair_coeff " + coeff.replace(coeff.split()[0] + ' ' + coeff.split()[1], coeff.split()[0] + ' ' + coeff.split()[1] + ' ' + style, 1)] if hybrid else [f"pair_style {style}", "pair_coeff " + coeff])
    cmds += ["neighbor 1.0 bin","timestep 0.002"]
    for c in cmds: l.command(c)
    return l
def mean_volume(struct, a0, nc, pot, mass, T, ps=24):
    l = build(struct, a0, nc, pot, mass, False); l.command(f"velocity all create {T} 11 dist gaussian"); l.command(f"fix 1 all npt temp {T} {T} 0.2 iso 0 0 2.0")
    l.command(f"run {int(ps/0.002/2)}"); vs = []
    for i in range(12): l.command(f"run {int(ps/0.002/24)}"); vs.append(l.get_thermo('vol'))
    return float(np.mean(vs)), l.get_natoms()
def free_energy(struct, V, N, nc, pot, mass, T, K, nl=12, eq_ps=8, prod_ps=24):
    a = (V/N*(4 if struct=='fcc' else 2))**(1/3)
    l = build(struct, a, nc, pot, mass, True)
    l.command(f"velocity all create {T} 23 dist gaussian"); l.command("fix 1 all nve"); l.command(f"fix 2 all langevin {T} {T} 0.2 4321 zero yes"); l.command("fix 3 all spring/self 0.000001")
    l.command("compute pp all pe"); 
    xs, ws = np.polynomial.legendre.leggauss(nl); lams = 0.5*(xs+1); wts = 0.5*ws; integrand = []
    for lam in lams:
        l.command(f"variable w equal {1-lam}"); l.command("unfix 3"); l.command(f"fix 3 all spring/self {lam*K}")
        l.command("thermo_style custom step pe f_3"); 
        l.command(f"run {int(eq_ps/0.002)}")
        us = []; 
        for i in range(24):
            l.command(f"run {int(prod_ps/0.002/24)}")
            Esp = l.get_thermo('f_3'); Eall = l.get_thermo('pe')
            # f_3 is the spring energy at spring constant lam*K; with fix_modify energy not set, thermo pe is the scaled pair energy
            U = Eall/(1-lam) if lam < 1 else float('nan'); UE = Esp/lam if lam > 0 else float('nan')
            us.append(UE - U)
        integrand.append(float(np.mean(us)))
    integ = float(np.dot(wts, integrand))
    m = mass*AMU; kT = KB*T*EV; Lam = HPL*EV/(2*math.pi*m*kT)**0.5 if False else (6.62607015e-34)/math.sqrt(2*math.pi*m*kT)
    FE = -3*N*KB*T*math.log(math.sqrt(2*math.pi*kT/(K*EV/1e-20))*1e10/(Lam*1e10)) if False else -3*N*KB*T*math.log(math.sqrt(2*math.pi*kT/(K*EV*1e20))/Lam)
    return (FE - integ)/N, integrand
if __name__ == '__main__':
    struct, mass, T, nc = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), int(sys.argv[4]); a0 = float(sys.argv[5]); K = float(sys.argv[6]); pot = ('eam', '1 1 FeME.eam')
    V, N = mean_volume(struct, a0, nc, pot, mass, T)
    F, integ = free_energy(struct, V, N, nc, pot, mass, T, K)
    print(json.dumps({'struct': struct, 'T': T, 'N': N, 'V_per_atom': V/N, 'F_per_atom_eV': F, 'integrand_per_lambda': integ}))
