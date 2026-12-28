# Needs LAMMPS (python module) and Sn.meam / library.meam from the NIST potentials repository entry 2018--Ko-W-S-Kim-D-H-Kwon-Y-J-Lee-M--Sn, in the working directory. Run: python sn_structures.py
import os, sys
from lammps import lammps
def run(struct, a, c=None, nrep=(3,3,3)):
    l = lammps(cmdargs=['-log','none','-screen','none'])
    cmds = ["units metal","boundary p p p","atom_style atomic"]
    if struct == 'beta':
        cmds += [f"lattice custom {a} a1 1 0 0 a2 0 1 0 a3 0 0 {c/a} basis 0 0 0 basis 0 0.5 0.25 basis 0.5 0.5 0.5 basis 0.5 0 0.75"]
    elif struct == 'diamond': cmds += [f"lattice diamond {a}"]
    elif struct == 'fcc': cmds += [f"lattice fcc {a}"]
    elif struct == 'bcc': cmds += [f"lattice bcc {a}"]
    cmds += [f"region box block 0 {nrep[0]} 0 {nrep[1]} 0 {nrep[2]}","create_box 1 box","create_atoms 1 box","mass 1 118.71",
             "pair_style meam","pair_coeff * * library.meam Sn Sn.meam Sn","neighbor 1.0 bin","thermo_style custom step pe lx ly lz press","thermo 1000"]
    cmds += ["fix 1 all box/relax aniso 0.0 vmax 0.001","min_style cg","minimize 1e-12 1e-12 5000 20000"]
    for c_ in cmds: l.command(c_)
    n = l.get_natoms(); pe = l.get_thermo('pe')/n
    lx,ly,lz = [l.get_thermo(k)/r for k,r in zip(('lx','ly','lz'), nrep)]
    return n, pe, lx, ly, lz
for name,args in [('beta-tin (expt a 5.83 c 3.18, Ec 3.14 eV)',('beta',5.83,3.18)),('diamond alpha-Sn (expt a 6.49, Ec 3.12)',('diamond',6.49)),('fcc',('fcc',4.9)),('bcc',('bcc',3.9))]:
    n,pe,lx,ly,lz = run(*args)
    print(f'{name:48s} E/atom {pe:8.4f} eV  a {lx:6.3f}  b {ly:6.3f}  c {lz:6.3f}  c/a {lz/lx:5.3f}  atoms {n}')
