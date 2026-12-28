// Sn-Pb bench model. Tests are consistency and conservation checks, NOT validation (M1 needs measured cooling data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SNPB_MATERIAL as M, enthalpyFromT, temperatureFromEnthalpy, step, DEFAULTS_SNPB as P } from '../src/model/eutecticBench.js';

const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `expected ${a} ~ ${b} (tol ${tol})`);

test('round trip across composition and temperature (non-plateau)', () => {
  for (const x of [5, 40, 61.9, 80, 95]) {
    for (let T = 40; T <= 320; T += 10) {
      if (x === 61.9 && T === 183) continue;
      close(temperatureFromEnthalpy(M, enthalpyFromT(M, T, x), x), T, 1e-6);
    }
  }
});

test('eutectic composition melts on a plateau at 183 C spanning the latent heat', () => {
  const H1 = enthalpyFromT(M, 183, 61.9);
  close(temperatureFromEnthalpy(M, H1 + 10, 61.9), 183, 1e-9);
  close(temperatureFromEnthalpy(M, H1 + 30, 61.9), 183, 1e-9);
  assert.ok(temperatureFromEnthalpy(M, H1 + 60, 61.9) > 183);
});

test('energy conservation with no radiation: dH = eta P t / m', () => {
  const p = { ...P, emissivity: 0 };
  let s = { t: 0, H: enthalpyFromT(M, 25, 61.9), x: 61.9 };
  const H0 = s.H, Pk = 1;
  for (let i = 0; i < 4000; i++) s = step(M, s, Pk, 0.05, p);
  const expected = (p.coupling * Pk * 1000 * 200) / p.chargeMass_kg / 1000;
  close(s.H - H0, expected, 1e-6);
});

test('pure Pb and pure Sn melt at their own melting points', () => {
  close(temperatureFromEnthalpy(M, enthalpyFromT(M, 327.5, 0) + 1, 0), 327.5, 1e-3);
  close(temperatureFromEnthalpy(M, enthalpyFromT(M, 231.9, 100) + 1, 100), 231.9, 1e-3);
});

import { liquidFractionFromEnthalpy } from '../src/model/eutecticBench.js';
test('liquid fraction on the eutectic plateau follows enthalpy (linear across the latent heat)', () => {
  const H1 = enthalpyFromT(M, 183, 61.9);
  close(liquidFractionFromEnthalpy(M, H1, 61.9), 0, 1e-12);
  const L = 0.619 * M.latent_kJkg.Sn + 0.381 * M.latent_kJkg.Pb; // composition-weighted latent heat at 61.9 wt% Sn (~45.3)
  close(liquidFractionFromEnthalpy(M, H1 + L / 2, 61.9), 0.5, 1e-9);
  close(liquidFractionFromEnthalpy(M, H1 + L + 5, 61.9), 1, 1e-12);
});

// Measured latent heat check: Chang, Hon & Wang (2004), Materials Transactions 45, 606, states the
// Sn-37Pb eutectic melts at 183 C with a heat of fusion of 45.2 J/g. Band +/-2 J/g, declared here.
// Their table lists 104.2 J/g for the same alloy, which exceeds pure Sn (60.6 J/g); that entry is not used.
test('latent heat at 61.9 wt% Sn agrees with the measured DSC value (45.2 J/g, Chang 2004)', () => {
  const L = 0.619 * M.latent_kJkg.Sn + 0.381 * M.latent_kJkg.Pb;
  console.log(`  model latent ${L.toFixed(2)} J/g vs measured 45.2 J/g`);
  assert.ok(Math.abs(L - 45.2) <= 2, `latent ${L} outside 45.2 +/- 2 J/g`);
});

import { pureMaterial, PURE_SYMBOLS, ALSI_MATERIAL } from '../src/model/eutecticBench.js';
import { ELEMENTS } from '../src/data/elements.js';

test('every pure metal plateaus at its tabulated melting point and holds its latent heat', () => {
  for (const sym of PURE_SYMBOLS) {
    const m = pureMaterial(sym);
    const Tm = ELEMENTS[sym].Tm_K - 273.15;
    const H1 = enthalpyFromT(m, Tm, 0);
    const L = m.latent_kJkg[sym];
    assert.ok(L > 0, `${sym}: latent`);
    close(temperatureFromEnthalpy(m, H1 + 0.25 * L, 0), Tm, 1e-6);
    close(temperatureFromEnthalpy(m, H1 + 0.75 * L, 0), Tm, 1e-6);
    assert.ok(temperatureFromEnthalpy(m, H1 + 1.1 * L, 0) > Tm, `${sym}: rises after melting`);
  }
});

test('Al-Si eutectic composition melts on a plateau at 577 C', () => {
  const H1 = enthalpyFromT(ALSI_MATERIAL, 577, 12.6);
  close(temperatureFromEnthalpy(ALSI_MATERIAL, H1 + 10, 12.6), 577, 1e-9);
  assert.ok(temperatureFromEnthalpy(ALSI_MATERIAL, H1 + 5000, 12.6) > 577);
});

test('pure-metal round trip below and above melting', () => {
  for (const sym of PURE_SYMBOLS) {
    const m = pureMaterial(sym), Tm = ELEMENTS[sym].Tm_K - 273.15;
    for (const T of [100, 0.5 * Tm]) close(temperatureFromEnthalpy(m, enthalpyFromT(m, T, 0), 0), T, 1e-6);
    for (const dT of [50, 200]) close(temperatureFromEnthalpy(m, enthalpyFromT(m, Tm + dT, 0), 0), Tm + dT, 1e-6);
  }
});

// Source check: Cu and Al inputs equal the NIST-JANAF values read on 2026-12-25 (Cu-001, Al-001).
// Heat of fusion is H(liquid) - H(crystal) at the melting row: Cu 42.798 - 29.660; Al 28.693 - 17.982 kJ/mol.
test('Cu and Al thermal inputs match NIST-JANAF', () => {
  const cu = pureMaterial('Cu'), al = pureMaterial('Al');
  close(cu.cpSolid_kJkgK.Cu * 63.546, 24.442, 1e-6);
  close(cu.latent_kJkg.Cu * 63.546 / 1000, 42.798 - 29.660, 1e-6);
  close(cu.cpLiquid_kJkgK.Cu * 63.546, 32.844, 1e-6);
  close(al.cpSolid_kJkgK.Al * 26.982, 24.209, 1e-6);
  close(al.latent_kJkg.Al * 26.982 / 1000, 28.693 - 17.982, 1e-6);
  close(al.cpLiquid_kJkgK.Al * 26.982, 31.751, 1e-6);
});

// Source check: inputs equal NIST-JANAF values read on 2026-12-25 (Cp at 298.15 K, liquid Cp at the melting row,
// heat of fusion = H(liquid) - H(crystal) in kJ/mol). Sn is excluded (JANAF page not found).
test('Zn, Ni, Cr, Mn, Mo, V, Si thermal inputs match NIST-JANAF', () => {
  const rows = {
    Zn: { M: 65.38, cpS: 25.387, cpL: 31.380, dH: 18.147 - 10.825 },
    Ni: { M: 58.693, cpS: 25.987, cpL: 38.911, dH: 64.516 - 47.361 },
    Cr: { M: 51.996, cpS: 23.434, cpL: 39.330, dH: 88.558 - 68.056 },
    Mn: { M: 54.938, cpS: 26.299, cpL: 46.024, dH: 62.106 - 50.048 },
    Mo: { M: 95.95, cpS: 23.933, cpL: 37.656, dH: 125.867 - 89.885 },
    V: { M: 50.942, cpS: 24.896, cpL: 46.204, dH: 85.392 - 62.547 },
    Si: { M: 28.085, cpS: 20.000, cpL: 27.196, dH: 86.187 - 35.979 },
  };
  for (const [sym, r] of Object.entries(rows)) {
    const m = pureMaterial(sym);
    close(m.cpSolid_kJkgK[sym] * r.M, r.cpS, 1e-6);
    close(m.cpLiquid_kJkgK[sym] * r.M, r.cpL, 1e-6);
    close(m.latent_kJkg[sym] * r.M / 1000, r.dH, 1e-6);
  }
});

import { cuZnMaterial } from '../src/model/eutecticBench.js';
import { CUZN } from '../src/data/cuZnLiquidus.js';

// Cu-Zn liquidus/solidus digitised from the DoITPOMS diagram (+/-3 C). Consistency checks only.
test('Cu-Zn table: pure Cu end is the melting point; liquidus >= solidus and both fall with Zn', () => {
  assert.ok(Math.abs(CUZN.table[0][1] - 1084.6) < 1e-9);
  let prevL = Infinity, prevS = Infinity;
  for (const [x, L, S] of CUZN.table) {
    assert.ok(L >= S, `x=${x}`);
    assert.ok(L <= prevL && S <= prevS, `monotone at x=${x}`);
    prevL = L; prevS = S;
  }
});
test('Cu-Zn 70/30: melting window 915-945 C from the digitised diagram; plateau-free (a lens, not a point)', () => {
  const m = cuZnMaterial();
  const Hs = enthalpyFromT(m, 915, 30), Hl = enthalpyFromT(m, 945, 30);
  assert.ok(Hl > Hs);
  close(temperatureFromEnthalpy(m, (Hs + Hl) / 2, 30), 930, 1e-6);
  close(liquidFractionFromEnthalpy(m, Hs, 30), 0, 1e-12);
  close(liquidFractionFromEnthalpy(m, Hl, 30), 1, 1e-12);
});
test('Cu-Zn round trip', () => {
  const m = cuZnMaterial();
  for (const x of [5, 20, 30, 36]) for (const T of [200, 800, 1000, 1150]) close(temperatureFromEnthalpy(m, enthalpyFromT(m, T, x), x), T, 1e-6);
});

import { cuSnMaterial } from '../src/model/eutecticBench.js';
import { CUSN } from '../src/data/cuSnLiquidus.js';
import { SYSTEMS } from '../src/data/systems.js';

// The digitised Cu-Sn table ends at the (Cu) limit at the peritectic. CAUTION: the last row (14.3 wt% Sn, 796 C) was set from the
// NIST invariant table, so this endpoint check is circular. The independent evidence is the raw pixel read near that point
// (solidus 786 C at 85.7 mass % Cu and 797 C at 85 mass % Cu, liquidus 947 C), which brackets 796 C. Band +/-2 wt% Sn, +/-8 C.
test('digitised Cu-Sn solidus end matches the NIST invariant table (14.30 wt% Sn, 796.0 C)', () => {
  const inv = SYSTEMS.CuSn.invariants.find((i) => i.name === 'L + (Cu) -> beta');
  const last = CUSN.table[CUSN.table.length - 1];
  console.log(`  digitised end: ${last[0]} wt% Sn, solidus ${last[2]} C; NIST invariant: ${inv.x[0]} wt% Sn, ${inv.T} C`);
  assert.ok(Math.abs(last[0] - inv.x[0]) <= 2);
  assert.ok(Math.abs(last[2] - inv.T) <= 8);
});
test('Cu-Sn table: both curves fall with Sn, liquidus >= solidus; 88/12 melting window 819-976 C', () => {
  let pl = Infinity, ps = Infinity;
  for (const [x, L, S] of CUSN.table) { assert.ok(L >= S && L <= pl && S <= ps, `x=${x}`); pl = L; ps = S; }
  const m = cuSnMaterial();
  const Hs = enthalpyFromT(m, 819, 12), Hl = enthalpyFromT(m, 976, 12);
  assert.ok(Hl > Hs);
  close(liquidFractionFromEnthalpy(m, Hs, 12), 0, 1e-12);
  close(liquidFractionFromEnthalpy(m, Hl, 12), 1, 1e-12);
});

import { feCMaterial } from '../src/model/eutecticBench.js';
import { solidusT, liquidusT } from '../src/model/feC.js';

test('Fe-C on the generic bench follows the furnace model: round trip, window, plateau for pure Fe', () => {
  const m = feCMaterial();
  for (const x of [0.4, 2, 4.3]) for (const T of [100, 600, 1000]) close(temperatureFromEnthalpy(m, enthalpyFromT(m, T, x), x), T, 1e-6);
  // 0.4 wt% C: the liquid fraction (CALPHAD table) runs 0..1 across the table's own solidus..liquidus (about 1453..1506 C), monotonically
  const x = 0.4; let prev = -1;
  for (let T = 1400; T <= 1560; T += 5) { const f = liquidFractionFromEnthalpy(m, enthalpyFromT(m, T, x), x); assert.ok(f >= prev - 1e-9); prev = f; }
  close(liquidFractionFromEnthalpy(m, enthalpyFromT(m, 1400, x), x), 0, 1e-9);
  assert.ok(liquidFractionFromEnthalpy(m, enthalpyFromT(m, 1480, x), x) > 0.2 && liquidFractionFromEnthalpy(m, enthalpyFromT(m, 1480, x), x) < 0.8);
  close(liquidFractionFromEnthalpy(m, enthalpyFromT(m, 1560, x), x), 1, 1e-9);
});

// Measured reference: NIST SRM 741a certificate (read 2026-12-28): tin freezing-plateau temperature (231.928 +/- 0.00053) C on ITS-90.
test('bench tin melting point agrees with the NIST SRM 741a certified freezing plateau to 0.01 C', async () => {
  const { pureMaterial } = await import('../src/model/eutecticBench.js');
  assert.ok(Math.abs(pureMaterial('Sn').TmC - 231.928) < 0.01);
});

// Pure-metal solid enthalpy now comes from the NIST-JANAF tables (src/data/janafSolid.js). Before 2026-12-28 the bench used a constant solid heat capacity taken at 298 K, which underestimated the
// energy needed to reach the melting point by 12 % (Cu, Al) to 56 % (Mn) relative to the same tables. These tests check the implementation against the table (it is the data source, so they test
// the interpolation/inversion, not the data) and document the size of the old error.
test('pure metals: heating energy to 0.95 Tm matches the JANAF table within 1 % for all metals that have one, and exceeds the old constant-cp energy by 3-60 % (Pb 4 %, Mn 56 % at 0.95 Tm)', async () => {
  const { pureMaterial, enthalpyFromT, PURE_SYMBOLS } = await import('../src/model/eutecticBench.js');
  const { JANAF_SOLID } = await import('../src/data/janafSolid.js');
  const { ELEMENTS } = await import('../src/data/elements.js');
  let n = 0;
  for (const s of PURE_SYMBOLS) {
    const J = JANAF_SOLID[s]; if (!J) continue;
    const TK = 0.95 * J.Tm_janaf, m = pureMaterial(s), M = ELEMENTS[s].mass_u;
    let jan = null; for (let i = 0; i < J.H.length - 1; i++) if (TK >= J.H[i][0] && TK < J.H[i + 1][0]) jan = J.H[i][1] + ((J.H[i + 1][1] - J.H[i][1]) * (TK - J.H[i][0])) / (J.H[i + 1][0] - J.H[i][0]);
    const bench = (enthalpyFromT(m, TK - 273.15, 0) * M) / 1000, oldConst = (J.cpS298 * (TK - 298.15)) / 1000;
    assert.ok(Math.abs(bench / jan - 1) < 0.01, `${s}: bench ${bench} vs JANAF ${jan}`);
    assert.ok(jan / oldConst > 1.03 && jan / oldConst < 1.6, `${s}: JANAF / old constant-cp energy = ${(jan / oldConst).toFixed(2)}`);
    n++;
  }
  assert.ok(n >= 15, `${n} metals checked`);
});
test('bench offers the six added metals with JANAF thermochemistry (Mg Ti Co Zr Ta W)', async () => {
  const { PURE_SYMBOLS } = await import('../src/model/eutecticBench.js');
  for (const s of ['Mg', 'Ti', 'Co', 'Zr', 'Ta', 'W']) assert.ok(PURE_SYMBOLS.includes(s), s);
});
