// Local crystalline order from the Steinhardt q6 solid-bond criterion (ten Wolde, Ruiz-Montero & Frenkel 1996): two neighbours share a
// "solid bond" when their q6 vectors point the same way; an atom in a crystal (fcc, bcc or hcp alike) has mostly solid bonds, in a
// liquid almost none. Result per atom in [0,1].
const F = (n) => { let s = 1; for (let i = 2; i <= n; i++) s *= i; return s; };
const NORM = Array.from({ length: 7 }, (_, m) => Math.sqrt(F(6 - m) / F(6 + m)) * (m === 0 ? 1 : Math.SQRT2));

export function createOrder(n) {
  return { q: new Float64Array(n * 13), nb: new Int32Array(n), solid: new Int32Array(n), raw: new Float32Array(n), order: new Float32Array(n), tmp: new Float32Array(n), bonds: new Int32Array(64 * n), first: true };
}

// eng: FastEam after compute(); rn: neighbour radius (A); skip(i): atoms left out (carbon).
export function updateOrder(s, eng, rn, isMetal, ema = 0.4) {
  const n = eng.n, { q, nb, solid, raw, order, tmp } = s, rn2 = rn * rn;
  q.fill(0); nb.fill(0); solid.fill(0);
  const { idx, d: pd, np } = eng.pairs();
  let nbonds = 0; const bonds = s.bonds;
  for (let k = 0; k < np; k++) {
    const b = 8 * k, dx = pd[b + 2], dy = pd[b + 3], dz = pd[b + 4], r2 = dx * dx + dy * dy + dz * dz;
    if (r2 > rn2) continue;
    const i = idx[b], j = idx[b + 1];
    if (!isMetal[i] || !isMetal[j]) continue;
    const ir = 1 / Math.sqrt(r2), x = dx * ir, y = dy * ir, z = dz * ir, z2 = z * z;
    const Q = [
      (((231 * z2 - 315) * z2 + 105) * z2 - 5) / 16,
      (((1386 * z2 - 1260) * z2 + 210) * z) / 16,
      ((6930 * z2 - 3780) * z2 + 210) / 16,
      ((27720 * z2 - 7560) * z) / 16,
      (83160 * z2 - 7560) / 16,
      (166320 * z) / 16,
      166320 / 16,
    ];
    let re = 1, im = 0;
    const a = 13 * i, c = 13 * j;
    const v0 = NORM[0] * Q[0]; q[a] += v0; q[c] += v0;       // l even: same for the reversed bond
    for (let m = 1; m <= 6; m++) {
      const t = re * x - im * y; im = re * y + im * x; re = t;
      const u = NORM[m] * Q[m] * re, w = NORM[m] * Q[m] * im;
      q[a + 2 * m - 1] += u; q[a + 2 * m] += w; q[c + 2 * m - 1] += u; q[c + 2 * m] += w;
    }
    nb[i]++; nb[j]++;
    if (nbonds * 2 + 2 <= bonds.length) { bonds[2 * nbonds] = i; bonds[2 * nbonds + 1] = j; nbonds++; }
  }
  for (let i = 0; i < n; i++) {
    let l = 0; for (let m = 0; m < 13; m++) l += q[13 * i + m] ** 2;
    l = l > 0 ? 1 / Math.sqrt(l) : 0; for (let m = 0; m < 13; m++) q[13 * i + m] *= l;
  }
  for (let k = 0; k < nbonds; k++) {
    const i = bonds[2 * k], j = bonds[2 * k + 1];
    let d = 0; for (let m = 0; m < 13; m++) d += q[13 * i + m] * q[13 * j + m];
    if (d > 0.5) { solid[i]++; solid[j]++; }
  }
  for (let i = 0; i < n; i++) {
    const f = nb[i] > 0 ? solid[i] / nb[i] : 0;
    let t = (f - 0.25) / 0.4; t = t < 0 ? 0 : t > 1 ? 1 : t;
    raw[i] = t; tmp[i] = t;
  }
  // one pass of averaging over neighbours, then over time
  const cnt = s.nb;
  const acc = s.acc && s.acc.length === n ? s.acc : (s.acc = new Float32Array(n));
  acc.set(raw);
  for (let k = 0; k < nbonds; k++) { const i = bonds[2 * k], j = bonds[2 * k + 1]; acc[i] += raw[j]; acc[j] += raw[i]; }
  for (let i = 0; i < n; i++) {
    const v = acc[i] / (cnt[i] + 1);
    order[i] = s.first ? v : order[i] + ema * (v - order[i]);
  }
  s.first = false;
}

// Fraction of metal atoms in a crystalline environment.
export function orderedFraction(s, isMetal) {
  let a = 0, b = 0;
  for (let i = 0; i < s.order.length; i++) if (isMetal[i]) { b++; if (s.order[i] > 0.5) a++; }
  return b ? a / b : 0;
}
