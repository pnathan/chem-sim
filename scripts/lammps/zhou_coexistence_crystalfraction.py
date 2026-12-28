# Solid-liquid coexistence for a Zhou et al. 2004 EAM metal in LAMMPS, solid fraction from common-neighbour analysis. Usage: python zhou_coexistence_crystalfraction.py <El> <a A> <c/a> <mass> <Tm_real K> <T K> <ps> <hcp|fcc|bcc>. Zhou.eam.alloy = gunzipped src/data/eam/Zhou04_16metals.eam.alloy.gz.
import sys, json
from lammps import lammps
el, a, ca, mass, Tm, T, ps = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6]), float(sys.argv[7])
struct = sys.argv[8] if len(sys.argv) > 8 else 'hcp'
N = (6, 4, 10) if struct == 'hcp' else (6, 6, 12)
Thot = 1.7 * Tm
def mk():
    l = lammps(cmdargs=['-log','none','-screen','none','-nocite'])
    lat = (f"lattice custom {a} a1 1 0 0 a2 0 {3**.5} 0 a3 0 0 {ca} basis 0 0 0 basis 0.5 0.5 0 basis 0.5 {5/6} 0.5 basis 0 {1/3} 0.5" if struct == 'hcp' else
           (f"lattice bcc {a}" if struct == 'bcc' else f"lattice fcc {a}"))
    for s in ["units metal","boundary p p p","atom_style atomic", lat, f"region box block 0 {N[0]} 0 {N[1]} 0 {N[2]}","create_box 1 box","create_atoms 1 box", f"mass 1 {mass}",
      "pair_style eam/alloy", f"pair_coeff * * Zhou.eam.alloy {el}", "neighbor 1.5 bin","neigh_modify delay 0 every 2 check yes","timestep 0.002","thermo_style custom step temp pe vol press","thermo 1000000"]: l.command(s)
    return l
def avg(l, nsteps, fixcmd):
    l.command(fixcmd); pes=[]; vols=[]; d=0
    while d < nsteps:
        l.command("run 2000"); d += 2000; pes.append(l.get_thermo('pe')/l.get_natoms()); vols.append(l.get_thermo('vol')/l.get_natoms())
    return pes, vols
import numpy as np
cut = 1.207 * a * (1.0 if struct in ('hcp','bcc') else 2**-0.5)
def crys(l):
    l.command(f"compute cna all cna/atom {cut}"); l.command("run 0")
    pat = np.array([int(v) for v in l.numpy.extract_compute("cna",1,1)]); l.command("uncompute cna")
    return float(np.isin(pat,[1,2,3]).mean())
out = {'el': el, 'T': T, 'Tm_real': Tm}
l = mk(); l.command(f"velocity all create {T} 1234 dist gaussian"); l.command(f"fix 1 all npt temp {T} {T} 0.2 aniso 0.0 0.0 2.0")
l.command("run 10000"); fs = [crys(l)]
for i in range(3): l.command("run 2000"); fs.append(crys(l))
out['solid_detect'] = float(np.mean(fs))
l = mk(); zmid = 0.5 * l.get_thermo('lz')
l.command(f"region up block INF INF INF INF {zmid} INF units box"); l.command("group melt region up"); l.command("group keep subtract all melt")
l.command(f"velocity all create {T} 7 dist gaussian"); l.command("fix fz keep setforce 0 0 0"); l.command("velocity keep set 0 0 0")
l.command(f"fix h melt nvt temp {Thot} {Thot} 0.1")
for i in range(8): l.command("run 2000")
l.command("unfix h"); l.command("unfix fz"); l.command("velocity all zero linear")
l.command(f"fix 3 all npt temp {T} {T} 0.2 aniso 0.0 0.0 2.0")
series = [[0.0, crys(l)]]; steps = int(ps/0.002); d = 0
while d < steps:
    l.command("run 5000"); d += 5000; series.append([d*0.002, crys(l)])
out['coex'] = series; out['n'] = l.get_natoms()
print(json.dumps(out))
