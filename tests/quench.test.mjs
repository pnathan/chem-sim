// Quench model: conduction solver checked against analytic solutions; quenchant severities against textbook Grossmann values (recalled, not re-verified);
// the heat-transfer-coefficient curves of the liquid quenchants are typical shapes scaled to those severities, so the severity test is a consistency check, not a validation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateQuench, effectiveH, QUENCHANTS } from '../src/model/quench.js';
import { quenchReport } from '../src/model/tttMeasured.js';

// Bessel functions by series
const J0 = (x) => { let s = 0, t = 1; for (let k = 0; k < 40; k++) { s += t; t *= -(x * x) / (4 * (k + 1) * (k + 1)); } return s; };
const J1 = (x) => { let s = 0, t = x / 2; for (let k = 0; k < 40; k++) { s += t; t *= -(x * x) / (4 * (k + 1) * (k + 2)); } return s; };
const CONST = (k, c) => ({ k: () => k, rho: 7800, H: (T) => c * T, T: (H) => H / c });   // c in kJ/(kg K)

test('infinite cylinder with constant properties and Bi = 1: centre temperature matches the one-term analytic solution at Fo = 0.3 within 1 %', () => {
  const k = 40, c = 0.5, R = 0.02, Bi = 1, h = (Bi * k) / R, alpha = k / (7800 * c * 1000);
  let lo = 0.1, hi = 2.4; for (let i = 0; i < 60; i++) { const m = 0.5 * (lo + hi); (m * J1(m) - Bi * J0(m) < 0 ? (lo = m) : (hi = m)); }
  const lam = 0.5 * (lo + hi), C1 = (2 * J1(lam)) / (lam * (J0(lam) ** 2 + J1(lam) ** 2));
  const dtS = 0.002, tEnd = Math.round((0.3 * R * R) / alpha / dtS) * dtS;   // a whole number of steps, sampled once at the end
  const r = simulateQuench({ radius_m: R, T0C: 1000, TmediumC: 0, props: CONST(k, c), hOverride: () => h, tEndS: tEnd, sampleS: tEnd, dtS, nodes: 40 });
  assert.ok(Math.abs(r.t[r.t.length - 1] - tEnd) < 1e-9, 'sampled at the end time');
  const theta = r.center[r.center.length - 1] / 1000, exact = C1 * Math.exp(-lam * lam * 0.3);
  console.log(`  lambda1 ${lam.toFixed(4)} C1 ${C1.toFixed(4)}: FD centre ${theta.toFixed(5)} vs analytic ${exact.toFixed(5)}`);
  assert.ok(Math.abs(theta / exact - 1) < 0.01, `${theta} vs ${exact}`);
});
test('small Biot number: temperature follows the lumped-capacitance exponential within 0.5 %', () => {
  const k = 400, c = 0.4, R = 0.01, h = 100, rhoC = 7800 * c * 1000, tau = (rhoC * R) / (2 * h);
  const r = simulateQuench({ radius_m: R, T0C: 800, TmediumC: 20, props: CONST(k, c), hOverride: () => h, tEndS: tau, sampleS: tau, dtS: 0.002, nodes: 10 });   // dt below dr^2 / (2 alpha) for stability
  const exact = 20 + 780 * Math.exp(-1);
  assert.ok(Math.abs(r.surface[r.surface.length - 1] / exact - 1) < 0.005, `${r.surface[r.surface.length - 1]} vs ${exact}`);
});
test('Grossmann severity of each quenchant falls inside its textbook band', () => {
  for (const [key, q] of Object.entries(QUENCHANTS)) {
    const H = effectiveH(key).grossmannH_per_inch;
    assert.ok(H >= q.textbookH[0] && H <= q.textbookH[1], `${key}: ${H.toFixed(2)} not in ${q.textbookH}`);
  }
});
test('severity ordering and gradients: brine > water > oil > fan air > still air; centre lags the surface; bigger bars lag more', () => {
  const t300 = (key, d) => { const r = simulateQuench({ radius_m: d / 2000, quenchant: key, tEndS: 1500, sampleS: 0.5 }); const i = r.center.findIndex((T) => T < 300); return i < 0 ? Infinity : r.t[i]; };
  const t = ['brine', 'water', 'oil', 'airFan', 'airStill'].map((k) => t300(k, 25));
  console.log(`  time for the centre of a 25 mm bar to reach 300 C (s): brine ${t[0]}, water ${t[1]}, oil ${t[2]}, fan ${t[3]}, still air ${t[4]}`);
  for (let i = 0; i < 4; i++) assert.ok(t[i] < t[i + 1], `order at ${i}`);
  const w = simulateQuench({ radius_m: 0.0125, quenchant: 'water', tEndS: 20, sampleS: 1 });
  assert.ok(w.center[6] > w.surface[6] + 50, 'core hotter than skin at 6 s');
  assert.ok(t300('water', 50) > t300('water', 25) && t300('water', 25) > t300('water', 10));
});
test('eutectoid steel: thin bars go martensitic everywhere (brine 6 mm, water 12 mm); still air gives pearlite everywhere; in a 25 mm bar in water the core is never more martensitic than the skin', () => {
  const rep = (d, key) => { const r = simulateQuench({ radius_m: d / 2000, quenchant: key, T0C: 850, x: 0.85, tEndS: key.startsWith('air') ? 3000 : 120, sampleS: 0.1 });
    assert.ok(r.center.every(Number.isFinite) && r.surface.every(Number.isFinite), 'no NaN (explicit scheme stable)');
    const hist = (arr) => r.t.map((t, i) => ({ t, TC: arr[i] })); return { skin: quenchReport(hist(r.surface)), core: quenchReport(hist(r.center)) }; };
  const thin = rep(6, 'brine'); assert.equal(thin.skin.state, 'martensite'); assert.equal(thin.core.state, 'martensite');
  const w12 = rep(12, 'water'); assert.equal(w12.skin.state, 'martensite'); assert.equal(w12.core.state, 'martensite');
  const bar = rep(25, 'water'); console.log(`  25 mm in water (borderline in this model): skin ${JSON.stringify(bar.skin)}, core ${JSON.stringify(bar.core)}`);
  const frac = (o) => (o.state === 'martensite' ? o.fraction : 0); assert.ok(frac(bar.core) <= frac(bar.skin));
  const air = rep(25, 'airStill'); assert.equal(air.skin.state, 'pearlite'); assert.equal(air.core.state, 'pearlite');
});

test('microstructure outcome does not depend on how finely the cooling history is sampled; the core never transforms to pearlite later than the skin', () => {
  const outcome = (key, d, sampleS) => { const r = simulateQuench({ radius_m: d / 2000, quenchant: key, T0C: 850, x: 0.85, tEndS: 150, sampleS });
    const hist = (arr) => r.t.map((t, i) => ({ t, TC: arr[i] })); return { skin: quenchReport(hist(r.surface)), core: quenchReport(hist(r.center)) }; };
  for (const [key, d] of [['water', 25], ['water', 16], ['oil', 12], ['oil', 25]]) {
    const coarse = outcome(key, d, 1), fine = outcome(key, d, 0.05);
    for (const part of ['skin', 'core']) assert.equal(coarse[part].state, fine[part].state, `${key} ${d} mm ${part}`);
    const tStart = (o) => (o.state === 'pearlite' ? o.t : Infinity);
    assert.ok(tStart(fine.core) <= tStart(fine.skin) + 1e-9, `${key} ${d} mm: core starts pearlite no later than skin`);
  }
});

// MEASURED: standard cooling-curve test (ASTM D6200 / ISO 9950 type), MacKenzie, Thermal Processing, Jan 2017, Table 3: 12.5 mm Inconel 600 probe from 850 C into oil at 60 C, no agitation.
// "Control" oil and the min-max over five used-oil samples: max rate 94.6 (86.0-103.2) C/s at 596 (571-622) C; rate at 300 C 5.9 (4.4-7.4) C/s; time to 600 C 6.8 (5.4-8.2) s; to 400 C 10.5 (8.4-12.6) s; to 200 C 45.7 (35.6-55.8) s.
// Inconel 600 properties are recalled datasheet-type values: k from 14.8 (20 C) to 27.5 (800 C) W/mK, c = 444 + 0.22 (T - 20) J/kgK, rho 8470 kg/m3, so this is approximate.
function probeTest(quenchant) {
  const kTab = [[20, 14.8], [200, 17.4], [400, 20.6], [600, 24.0], [800, 27.5], [1000, 31]];
  const lerp = (tab, T) => { if (T <= tab[0][0]) return tab[0][1]; for (let i = 0; i < tab.length - 1; i++) if (T <= tab[i + 1][0]) return tab[i][1] + ((tab[i + 1][1] - tab[i][1]) * (T - tab[i][0])) / (tab[i + 1][0] - tab[i][0]); return tab[tab.length - 1][1]; };
  const A = 0.444, B = 0.00011, props = { k: (T) => lerp(kTab, T), rho: 8470, H: (T) => A * (T - 20) + B * (T - 20) ** 2, T: (H) => 20 + (-A + Math.sqrt(A * A + 4 * B * H)) / (2 * B) };
  const r = simulateQuench({ radius_m: 0.00625, quenchant, T0C: 850, props, tEndS: 90, sampleS: 0.1, nodes: 20 }), c = r.center, t = r.t;
  let maxR = 0, iMax = 0; for (let i = 5; i < c.length - 5; i++) { const rate = (c[i - 5] - c[i + 5]) / (t[i + 5] - t[i - 5]); if (rate > maxR) { maxR = rate; iMax = i; } }
  const i3 = c.findIndex((T) => T < 300), tTo = (T) => t[c.findIndex((v) => v <= T)];
  return { maxR, TmaxR: c[iMax], rate300: (c[i3 - 5] - c[i3 + 5]) / (t[i3 + 5] - t[i3 - 5]), t600: tTo(600), t400: tTo(400), t200: tTo(200) };
}
test('CALIBRATION regression: the fast oil curve reproduces the measured probe test inside the measured ranges (maximum-rate temperature allowed 15 C above the range)', () => {
  const p = probeTest('oilFast');
  console.log(`  fast oil probe: max ${p.maxR.toFixed(1)} C/s at ${p.TmaxR.toFixed(0)} C; 300 C rate ${p.rate300.toFixed(1)}; t600 ${p.t600.toFixed(1)}, t400 ${p.t400.toFixed(1)}, t200 ${p.t200.toFixed(1)} s`);
  assert.ok(p.maxR >= 86 && p.maxR <= 103.2); assert.ok(p.TmaxR >= 571 && p.TmaxR <= 622 + 15); assert.ok(p.rate300 >= 4.4 && p.rate300 <= 7.4);
  assert.ok(p.t600 >= 5.4 && p.t600 <= 8.2 && p.t400 >= 8.4 && p.t400 <= 12.6 && p.t200 >= 35.6 && p.t200 <= 55.8);
});
test('HELD-OUT, qualitative: the generic slow oil gives a maximum probe cooling rate below 60 C/s (the source classes slow oils as below 60, medium 60-90, fast above 90 C/s), and is slower than the fast oil at 600 and 400 C', () => {
  const slow = probeTest('oil'), fast = probeTest('oilFast');
  console.log(`  slow oil probe: max ${slow.maxR.toFixed(1)} C/s`);
  assert.ok(slow.maxR < 60); assert.ok(slow.t600 > fast.t600 && slow.t400 > fast.t400);
});
