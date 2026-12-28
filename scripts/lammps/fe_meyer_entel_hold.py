# Meyer-Entel 1998 Fe (Fe_MeyerEntel1998.eam.gz, gunzip to FeME.eam first): holds a bcc or fcc 1024-atom crystal at a series of temperatures in NPT (LAMMPS) and reports PE, volume and CNA fractions. Usage: python fe_meyer_entel_hold.py bcc|fcc <ps per T> <T1,T2,...>
import sys, json
import numpy as np
from lammps import lammps
start, ps = sys.argv[1], float(sys.argv[2]); temps = [float(t) for t in sys.argv[3].split(',')]
l = lammps(cmdargs=['-log','none','-screen','none','-nocite'])
for c in ["units metal","boundary p p p","atom_style atomic", f"lattice {'bcc 2.866' if start=='bcc' else 'fcc 3.65'}","region box block 0 8 0 8 0 8","create_box 1 box","create_atoms 1 box","mass 1 55.845",
  "pair_style eam","pair_coeff 1 1 FeME.eam","neighbor 1.0 bin","timestep 0.002","compute cna all cna/atom 3.5","compute pe all pe/atom","thermo_style custom step temp pe vol press","thermo 1000000",
  f"velocity all create {temps[0]} 17 dist gaussian"]: l.command(c)
out = []
for i, T in enumerate(temps):
    l.command(f"fix 1 all npt temp {T} {T} 0.2 iso 0 0 2.0")
    l.command(f"run {int(ps/0.002)}"); 
    l.command("run 0")
    pat = np.array([int(v) for v in l.numpy.extract_compute("cna",1,1)]); n = len(pat)
    out.append([T, l.get_thermo('temp'), l.get_thermo('pe')/l.get_natoms(), l.get_thermo('vol')/l.get_natoms(), float((pat==1).sum()/n), float((pat==3).sum()/n), float((pat==2).sum()/n)])
    l.command("unfix 1")
print(json.dumps(out))
