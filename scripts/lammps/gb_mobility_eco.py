# Cu Sigma5 (310)[001] bicrystal, 5040 atoms, LAMMPS fix orient/eco synthetic driving force (Ulomek-Mohles; energy density u0 per atom in eV). Usage: python gb_mobility_eco.py <T K> <u0 eV> <ps>; needs Cu01.eam.alloy in the working directory. The mobility the script prints uses the wrong normalisation; use v = (|d chi/dt| / chi_sat) Ly/4 over the linear stretch before chi saturates, P = u0 / (a^3/4).
import sys, numpy as np
from lammps import lammps
T=float(sys.argv[1]); u0=float(sys.argv[2]); ps=float(sys.argv[3]); a=3.615*(1+1.75e-5*(T-300)) ; rep=int(sys.argv[4]) if len(sys.argv)>4 else 4
POT='Cu01.eam.alloy'
# Sigma5 (310)[001]: grain1 y=[3 1 0], grain 2 y=[3 -1 0]
Q1=np.array([[1,-3,0],[3,1,0],[0,0,1]],float);Q2=np.array([[1,3,0],[-3,1,0],[0,0,1]],float)
Q1=np.array([[-1,3,0],[-3,-1,0],[0,0,1]],float) # x,y,z crystal dirs
Q2=np.array([[1,3,0],[-3,1,0],[0,0,1]],float)
R1=Q1/np.linalg.norm(Q1,axis=1)[:,None];R2=Q2/np.linalg.norm(Q2,axis=1)[:,None]
assert np.linalg.det(R1)>0 and np.linalg.det(R2)>0
prim=np.array([[.5,.5,0],[0,.5,.5],[.5,0,.5]])*a
nm=f'ori_{T:.0f}_{u0}.txt'
np.savetxt(nm,np.vstack([prim@R1.T,prim@R2.T]))
s=np.sqrt(10)*a;Lx,Ly,Lz=rep//2*s,8*s,rep*2*a
l=lammps(cmdargs=['-log','none','-screen','none'])
def o(Q):return ' '.join(f'orient {c} '+' '.join(str(int(v)) for v in Q[i]) for i,c in enumerate('xyz'))
l.commands_string(f"""units metal
boundary p p p
region b block 0 {Lx} 0 {Ly} 0 {Lz} units box
create_box 1 b
region g1 block INF INF 0 {Ly/2-.01} INF INF units box
region g2 block INF INF {Ly/2-.01} {Ly-.01} INF INF units box
lattice fcc {a} {o(Q1)}
create_atoms 1 region g1
lattice fcc {a} {o(Q2)}
create_atoms 1 region g2
pair_style eam/alloy
pair_coeff * * {POT} Cu
delete_atoms overlap 1.6 all all
minimize 1e-8 1e-6 500 2000
velocity all create {2*T} 4321
timestep 0.002
fix n all npt temp {T} {T} 0.1 aniso 0 0 1
run 1500
fix e all orient/eco {u0 if u0 else 1e-9} 0.25 {a*1.1} {nm}
thermo 1000
""")
N=l.get_natoms();out=[]
for i in range(int(ps/2)):
    l.command('run 1000'); f=l.numpy.extract_fix('e',1,2); ch=f[:l.extract_global('nlocal'),0]
    out.append((2*(i+1),float(np.mean(ch)),l.get_thermo('ly'))); print(*[f'{q:.3f}' for q in out[-1]],flush=True)
o_=np.array(out);print(T,u0,'N',N,'Ly',round(o_[-1,2],1));print(' '.join(f'{x:.3f}' for x in o_[:,1]))
m=slice(0,None);y=-o_[:,1]*o_[:,2]/2/2 # each of 2 GBs, order param -1..1
v=np.polyfit(o_[:,0],o_[:,1]*o_[:,2]/4,1)[0]*100
P=u0/(a**3/4)*160.2;print('v m/s',round(v,2),'P GPa',round(P,3),'M m/s/GPa',round(v/P,1) if P else None)
