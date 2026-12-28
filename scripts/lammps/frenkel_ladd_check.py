# Gibbs-Helmholtz consistency: d(F/T)/dT at fixed V = -<E>/T^2, with F from Frenkel-Ladd and <E> = <U> + 3/2 N kT from plain NVT.
import sys, json
sys.argv = ['x']
exec(open('fl.py').read().split("if __name__")[0])
pot = ('eam/alloy', '* * CuMishin.eam.alloy Cu'); mass = 63.546; nc = 4; a = 3.615; K = 6.0
N = 4*nc**3; V = N*a**3/4
T1, T2 = 600.0, 800.0
res = {}
for T in (T1, T2):
    F, integ = free_energy('fcc', V, N, nc, pot, mass, T, K, nl=10, eq_ps=6, prod_ps=20); res[T] = F
    l = build('fcc', a, nc, pot, mass, False); l.command(f"velocity all create {T} 5 dist gaussian"); l.command("fix 1 all nve"); l.command(f"fix 2 all langevin {T} {T} 0.2 99 zero yes")
    l.command("run 5000"); es = []
    for i in range(30): l.command("run 1000"); es.append(l.get_thermo('pe')/N)
    res[('E', T)] = float(np.mean(es)) + 1.5*KB*T
    print(T, 'F/atom', F, 'E/atom', res[('E', T)], 'integrand', [round(x,2) for x in integ][:4], flush=True)
lhs = (res[T2]/T2 - res[T1]/T1)/(T2 - T1)
Em = 0.5*(res[('E', T1)]/T1**2 + res[('E', T2)]/T2**2)   # crude average
# better: integrate -E/T^2 with trapezoid on 1/T: d(F/T) = E d(1/T)
rhs = 0.5*(res[('E', T1)] + res[('E', T2)])*(1/T2 - 1/T1)
print('Delta(F/T) from FL', res[T2]/T2 - res[T1]/T1, ' from E d(1/T)', rhs, ' ratio', (res[T2]/T2 - res[T1]/T1)/rhs)
