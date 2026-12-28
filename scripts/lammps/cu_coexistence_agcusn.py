# Copper solid-liquid coexistence with the Ko, Lee, Kim 2021 Ag-Cu-Sn MEAM (NIST entry 2021--Ko-W-S-Lee-J-S-Kim-D-H--Ag-Cu-Sn; library.meam + AgCuSn.meam in the working directory). Usage: python cu_coexistence_agcusn.py <T K> <ps>.
import sys, json
from lammps import lammps
T = float(sys.argv[1]); ps = float(sys.argv[2]); N = (5, 5, 10)
a = 3.6141
def mk():
    l = lammps(cmdargs=['-log','none','-screen','none','-nocite'])
    for s in ["units metal","boundary p p p","atom_style atomic",
      f"lattice fcc {a}",
      f"region box block 0 {N[0]} 0 {N[1]} 0 {N[2]}","create_box 1 box","create_atoms 1 box","mass 1 63.546",
      "pair_style meam","pair_coeff * * library.meam Ag Cu Sn AgCuSn.meam Cu","neighbor 1.5 bin","neigh_modify delay 0 every 2 check yes",
      "timestep 0.002","thermo_style custom step temp pe vol press","thermo 100000"]: l.command(s)
    return l
def avg(l, nsteps, fixcmd, every=100):
    l.command(fixcmd); l.command("fix av all ave/time 10 %d %d c_thermo_pe v_vpa mode scalar ave one" % (every//10, every)) if False else None
    pes = []; vols = []
    done = 0
    while done < nsteps:
        l.command("run 2000"); done += 2000
        pes.append(l.get_thermo('pe')/l.get_natoms()); vols.append(l.get_thermo('vol')/l.get_natoms())
    return pes, vols
out = {'T': T}
# pure solid
l = mk(); l.command(f"velocity all create {T} 1234 dist gaussian"); 
pes, vols = avg(l, 20000, f"fix 1 all npt temp {T} {T} 0.2 aniso 0.0 0.0 2.0")
out['solid'] = [sum(pes[-5:])/5, sum(vols[-5:])/5]
# pure liquid: melt hot then equilibrate at T
l = mk(); l.command("velocity all create 2200 99 dist gaussian")
avg(l, 16000, "fix 1 all npt temp 2200 2200 0.2 iso 0.0 0.0 2.0"); l.command("unfix 1")
pes, vols = avg(l, 24000, f"fix 2 all npt temp {T} {T} 0.2 iso 0.0 0.0 2.0")
out['liquid'] = [sum(pes[-5:])/5, sum(vols[-5:])/5]
# coexistence: crystal in z < zmid frozen at T, upper half melted
l = mk(); zmid = 0.5 * l.get_thermo('lz')
l.command(f"region up block INF INF INF INF {zmid} INF units box"); l.command("group melt region up"); l.command("group keep subtract all melt")
l.command(f"velocity all create {T} 7 dist gaussian")
l.command("fix fz keep setforce 0 0 0"); l.command("velocity keep set 0 0 0")
l.command("fix h melt nvt temp 2200 2200 0.1")      # melt the upper half
for i in range(8): l.command("run 2000")
l.command("unfix h"); l.command("unfix fz"); l.command("velocity all zero linear")
l.command(f"fix 3 all npt temp {T} {T} 0.2 aniso 0.0 0.0 2.0")
series = []; steps = int(ps / 0.002); done = 0
while done < steps:
    l.command("run 5000"); done += 5000; series.append([done*0.002, l.get_thermo('pe')/l.get_natoms(), l.get_thermo('vol')/l.get_natoms()])
out['coex'] = series; out['n'] = l.get_natoms()
print(json.dumps(out))
