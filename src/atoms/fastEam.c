// Hot loops of fastEam.js (Verlet list build and the two EAM passes), compiled to WebAssembly. Rebuild fastEamWasm.js with:
//   node src/atoms/buildWasm.mjs
// All arrays live in the imported linear memory; JS passes their byte offsets. No allocation, no libc.
#define NT __builtin_wasm_trunc_saturate_s_i32_f64

// Verlet list (half: j > i), with the periodic image shift of each entry coded as (sx+1)*9+(sy+1)*3+(sz+1).
// Every box edge must be >= cutoff + skin. Returns the number of entries, or -1 if cap is too small.
__attribute__((export_name("build")))
int build(int n, double rl, const double *x, const double *L, int *head, int *nj, unsigned char *ns, int cap, int *cell, int *next) {
  const double Lx = L[0], Ly = L[1], Lz = L[2], rl2 = rl * rl;
  int cx = NT(Lx / rl), cy = NT(Ly / rl);
  if (cx < 3) cx = 1;
  if (cy < 3) cy = 1;
  if (cx > 64) cx = 64;
  if (cy > 64) cy = 64;
  for (int c = 0; c < cx * cy; c++) cell[c] = -1;
  int *ci = next + n, *cj = next + 2 * n;
  for (int i = 0; i < n; i++) {
    int a = NT(x[3 * i] / Lx * cx), b = NT(x[3 * i + 1] / Ly * cy);
    if (a >= cx) a = cx - 1;
    if (b >= cy) b = cy - 1;
    ci[i] = a; cj[i] = b; next[i] = cell[a * cy + b]; cell[a * cy + b] = i;
  }
  int nnz = 0;
  const int thinX = Lx < 2 * rl, thinY = Ly < 2 * rl, thinZ = Lz < 2 * rl;
  for (int i = 0; i < n; i++) {
    head[i] = nnz;
    if (nnz + 4 * n > cap) return -1;
    const double xi = x[3 * i], yi = x[3 * i + 1], zi = x[3 * i + 2];
    for (int ax = cx > 1 ? -1 : 0; ax <= (cx > 1 ? 1 : 0); ax++)
      for (int ay = cy > 1 ? -1 : 0; ay <= (cy > 1 ? 1 : 0); ay++)
        for (int j = cell[((ci[i] + ax + cx) % cx) * cy + ((cj[i] + ay + cy) % cy)]; j != -1; j = next[j]) {
          if (j <= i) continue;
          const double dx = xi - x[3 * j], dy = yi - x[3 * j + 1], dz = zi - x[3 * j + 2];
          const int mx = dx > Lx / 2 ? 1 : dx < -Lx / 2 ? -1 : 0, my = dy > Ly / 2 ? 1 : dy < -Ly / 2 ? -1 : 0, mz = dz > Lz / 2 ? 1 : dz < -Lz / 2 ? -1 : 0;
          for (int p = 0; p < (thinX ? 2 : 1); p++) {
            const int sx = p == 0 ? mx : mx != 0 ? 0 : dx > 0 ? 1 : -1;
            const double ex = dx - sx * Lx;
            for (int q = 0; q < (thinY ? 2 : 1); q++) {
              const int sy = q == 0 ? my : my != 0 ? 0 : dy > 0 ? 1 : -1;
              const double ey = dy - sy * Ly;
              for (int r = 0; r < (thinZ ? 2 : 1); r++) {
                const int sz = r == 0 ? mz : mz != 0 ? 0 : dz > 0 ? 1 : -1;
                const double ez = dz - sz * Lz;
                if (ex * ex + ey * ey + ez * ez < rl2) { nj[nnz] = j; ns[nnz] = (unsigned char)((sx + 1) * 9 + (sy + 1) * 3 + (sz + 1)); nnz++; }
              }
            }
          }
        }
  }
  head[n] = nnz;
  return nnz;
}

typedef struct { int i, j; float dx, dy, dz, fij, fji, dphi; } Pair;

// Energy and forces. tb: K*K blocks of W nodes of {f, f'/r, phi, phi'/r}; emb: K blocks of ne {F, dF/drho * h}.
// Returns the potential energy; writes forces, the diagonal virial and the number of pairs inside the cutoff.
__attribute__((export_name("compute")))
double compute(int n, int K, int W, double rc2, double r2min, double invStep, const double *x, const unsigned char *T, const double *L,
               const int *head, const int *nj, const unsigned char *ns, const double *tb, const double *emb, const int *ne, const double *eh,
               double *rho, double *Fp, double *f, Pair *pd, double *vir, int *npOut) {
  const double Lx = L[0], Ly = L[1], Lz = L[2];
  for (int i = 0; i < n; i++) { rho[i] = 0; f[3 * i] = 0; f[3 * i + 1] = 0; f[3 * i + 2] = 0; }
  double pe = 0;
  int np = 0;
  for (int i = 0; i < n; i++) {
    const double xi = x[3 * i], yi = x[3 * i + 1], zi = x[3 * i + 2];
    const int ti = T[i];
    double rhoi = 0;
    for (int e = head[i], end = head[i + 1]; e < end; e++) {
      const int j = nj[e], s = ns[e];
      const double dx = xi - x[3 * j] - (s / 9 - 1) * Lx, dy = yi - x[3 * j + 1] - ((s / 3) % 3 - 1) * Ly, dz = zi - x[3 * j + 2] - (s % 3 - 1) * Lz;
      const double r2 = dx * dx + dy * dy + dz * dz;
      if (r2 >= rc2) continue;
      double u = (r2 - r2min) * invStep;
      if (u < 0) u = 0;
      const int m = NT(u), tj = T[j];
      const double w = u - m;
      const double *a = tb + ((ti * K + tj) * W + m) * 4, *b = tb + ((tj * K + ti) * W + m) * 4;
      rhoi += a[0] + w * (a[4] - a[0]);
      rho[j] += b[0] + w * (b[4] - b[0]);
      pe += a[2] + w * (a[6] - a[2]);
      Pair *p = pd + np++;
      p->i = i; p->j = j; p->dx = (float)dx; p->dy = (float)dy; p->dz = (float)dz;
      p->fij = (float)(a[1] + w * (a[5] - a[1]));
      p->fji = (float)(b[1] + w * (b[5] - b[1]));
      p->dphi = (float)(a[3] + w * (a[7] - a[3]));
    }
    rho[i] += rhoi;
  }
  int off = 0;
  for (int i = 0; i < n; i++) {
    const int t = T[i];
    int base = 0;
    for (int k = 0; k < t; k++) base += ne[k];
    const double *E = emb + 2 * base;
    const int len = ne[t];
    const double h = eh[t];
    double s = rho[i] / h;
    if (s < 0) s = 0;
    if (s >= len - 1) { const double slope = E[2 * (len - 1) + 1] / h; pe += E[2 * (len - 1)] + slope * (rho[i] - (len - 1) * h); Fp[i] = slope; continue; }
    const int a = NT(s);
    const double q = s - a, q2 = q * q, q3 = q2 * q, y0 = E[2 * a], m0 = E[2 * a + 1], y1 = E[2 * a + 2], m1 = E[2 * a + 3];
    pe += (2 * q3 - 3 * q2 + 1) * y0 + (q3 - 2 * q2 + q) * m0 + (-2 * q3 + 3 * q2) * y1 + (q3 - q2) * m1;
    Fp[i] = ((6 * q2 - 6 * q) * y0 + (3 * q2 - 4 * q + 1) * m0 + (-6 * q2 + 6 * q) * y1 + (3 * q2 - 2 * q) * m1) / h;
  }
  (void)off;
  double wx = 0, wy = 0, wz = 0;
  for (int k = 0; k < np; k++) {
    const Pair *p = pd + k;
    const int i = p->i, j = p->j;
    const double dx = p->dx, dy = p->dy, dz = p->dz;
    const double fr = -(p->dphi + Fp[i] * p->fij + Fp[j] * p->fji);
    const double fx = fr * dx, fy = fr * dy, fz = fr * dz;
    f[3 * i] += fx; f[3 * i + 1] += fy; f[3 * i + 2] += fz;
    f[3 * j] -= fx; f[3 * j + 1] -= fy; f[3 * j + 2] -= fz;
    wx += fx * dx; wy += fy * dy; wz += fz * dz;
  }
  vir[0] = wx; vir[1] = wy; vir[2] = wz;
  *npOut = np;
  return pe;
}
