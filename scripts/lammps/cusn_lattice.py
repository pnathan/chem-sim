# Lattice parameter of a random Cu-Sn fcc solid solution at 300 K in the Ko 2021 Ag-Cu-Sn MEAM. Usage: python cusn_lattice.py <Sn atom fraction>. Short runs (8 ps, 500 atoms): a is good to about +/-0.005 A.
import sys, json
import numpy as np
from lammps import lammps
res = []
x = float(sys.argv[1])
for _ in [0]:
    l = lammps(cmdargs=['-log','none','-screen','none','-nocite'])
    for c in ["units metal","boundary p p p","atom_style atomic","lattice fcc 3.62","region box block 0 5 0 5 0 5","create_box 2 box","create_atoms 1 box","mass 1 63.546","mass 2 118.71",
              "pair_style meam","pair_coeff * * library.meam Ag Cu Sn AgCuSn.meam Cu Sn","neighbor 1.0 bin","timestep 0.002"]: l.command(c)
    if x > 0: l.command(f"set type 1 type/fraction 2 {x} 4711")
    l.command("minimize 1e-10 1e-10 2000 10000")
    l.command("velocity all create 300 7 dist gaussian"); l.command("fix 1 all npt temp 300 300 0.2 iso 0 0 2.0")
    l.command("run 4000"); vs = []
    for i in range(8): l.command("run 500"); vs.append(l.get_thermo('vol'))
    n = l.get_natoms(); a = (np.mean(vs)/n*4)**(1/3); res.append((x, a)); print(f'x_Sn {100*x:5.1f} at%  N {n}  a(300 K) {a:.4f}', flush=True)
print(json.dumps(res))
