# Pt solid-liquid coexistence with the Lee-Shim-Baskes 2003 MEAM (NIST entry 2003--Lee-B-J-Shim-J-H-Baskes-M-I--Pt; files Pt_library.meam = library.meam, Pt_Pt.meam = Pt.meam in the working directory). Usage: python pt_meam_coexistence.py Pt 3.92 1 195.084 2041 <T K> 60 fcc.
import sys, json
from lammps import lammps
el, a, ca, mass, Tm, T, ps = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6]), float(sys.argv[7])
struct = sys.argv[8] if len(sys.argv) > 8 else 'hcp'
N = (5, 5, 10)
Thot = 1.7 * Tm
def mk():
    l = lammps(cmdargs=['-log','none','-screen','none','-nocite'])
    lat = (f"lattice custom {a} a1 1 0 0 a2 0 {3**.5} 0 a3 0 0 {ca} basis 0 0 0 basis 0.5 0.5 0 basis 0.5 {5/6} 0.5 basis 0 {1/3} 0.5" if struct == 'hcp' else
           (f"lattice bcc {a}" if struct == 'bcc' else f"lattice fcc {a}"))
    for s in ["units metal","boundary p p p","atom_style atomic", lat, f"region box block 0 {N[0]} 0 {N[1]} 0 {N[2]}","create_box 1 box","create_atoms 1 box", f"mass 1 {mass}",
      "pair_style meam", "pair_coeff * * Pt_library.meam Pt Pt_Pt.meam Pt", "neighbor 1.5 bin","neigh_modify delay 0 every 2 check yes","timestep 0.002","thermo_style custom step temp pe vol press","thermo 1000000"]: l.command(s)
    return l
def avg(l, nsteps, fixcmd):
    l.command(fixcmd); pes=[]; vols=[]; d=0
    while d < nsteps:
        l.command("run 2000"); d += 2000; pes.append(l.get_thermo('pe')/l.get_natoms()); vols.append(l.get_thermo('vol')/l.get_natoms())
    return pes, vols
out = {'el': el, 'T': T, 'Tm_real': Tm}
l = mk(); l.command(f"velocity all create {T} 1234 dist gaussian")
pes, vols = avg(l, 20000, f"fix 1 all npt temp {T} {T} 0.2 aniso 0.0 0.0 2.0"); out['solid'] = [sum(pes[-5:])/5, sum(vols[-5:])/5]
l = mk(); l.command(f"velocity all create {Thot} 99 dist gaussian")
avg(l, 16000, f"fix 1 all npt temp {Thot} {Thot} 0.2 iso 0.0 0.0 2.0"); l.command("unfix 1")
pes, vols = avg(l, 24000, f"fix 2 all npt temp {T} {T} 0.2 iso 0.0 0.0 2.0"); out['liquid'] = [sum(pes[-5:])/5, sum(vols[-5:])/5]
l = mk(); zmid = 0.5 * l.get_thermo('lz')
l.command(f"region up block INF INF INF INF {zmid} INF units box"); l.command("group melt region up"); l.command("group keep subtract all melt")
l.command(f"velocity all create {T} 7 dist gaussian"); l.command("fix fz keep setforce 0 0 0"); l.command("velocity keep set 0 0 0")
l.command(f"fix h melt nvt temp {Thot} {Thot} 0.1")
for i in range(8): l.command("run 2000")
l.command("unfix h"); l.command("unfix fz"); l.command("velocity all zero linear")
l.command(f"fix 3 all npt temp {T} {T} 0.2 aniso 0.0 0.0 2.0")
series = []; steps = int(ps/0.002); d = 0
while d < steps:
    l.command("run 5000"); d += 5000; series.append([d*0.002, l.get_thermo('pe')/l.get_natoms(), l.get_thermo('vol')/l.get_natoms()])
out['coex'] = series; out['n'] = l.get_natoms()
print(json.dumps(out))
