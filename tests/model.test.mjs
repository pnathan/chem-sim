// Model tests. Run with: npm test   (node >= 18, no dependencies)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { equilibrium, liquidusT, solidusT, classifyComposition, a3Composition } from '../src/model/feC.js';
import { enthalpyFromT, temperatureFromEnthalpy, step, initialState, DEFAULTS } from '../src/model/furnace.js';
import { unitCell, latticeBlock, nearestNeighbourDistance } from '../src/model/lattice.js';
import { ELEMENTS } from '../src/data/elements.js';

const close = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) <= tol, `expected ${a} ~ ${b} (tol ${tol})`);
const frac = (eq, name) => (eq.phases.find((p) => p.name.startsWith(name)) || { fraction: 0 }).fraction;

// ---- Fe-C equilibrium -------------------------------------------------------

test('pure iron regions', () => {
  assert.deepEqual(equilibrium(0, 25).phases, [{ name: 'alpha', fraction: 1 }]);
  assert.deepEqual(equilibrium(0, 900).phases.map((p) => p.name), ['alpha']);
  assert.equal(equilibrium(0, 1000).phases[0].name, 'gamma');
  assert.equal(equilibrium(0, 1450).phases[0].name, 'delta');
  assert.equal(equilibrium(0, 1600).phases[0].name, 'liquid');
  assert.equal(liquidusT(0), 1538);
});

test('eutectoid steel just below 727 C is pearlite: 88.9% ferrite / 11.1% Fe3C', () => {
  const eq = equilibrium(0.76, 726);
  close(frac(eq, 'alpha'), 0.889, 1e-3);
  close(frac(eq, 'Fe3C'), 0.111, 1e-3);
});

test('0.40 wt% C at 25 C: 94.3% alpha / 5.7% Fe3C (lever rule)', () => {
  const eq = equilibrium(0.4, 25);
  close(frac(eq, 'alpha'), (6.67 - 0.4) / (6.67 - 0.022), 1e-6);
  close(frac(eq, 'Fe3C'), (0.4 - 0.022) / (6.67 - 0.022), 1e-6);
});

test('0.40 wt% C: fully austenite above A3 (784 C), alpha + gamma lever rule below it', () => {
  assert.equal(equilibrium(0.4, 800).region, 'gamma (austenite)');
  const T = 760;
  const eq = equilibrium(0.4, T);
  assert.equal(eq.region, 'alpha + gamma');
  const xa = 0.022 * (912 - T) / (912 - 727);
  const xg = a3Composition(T);
  close(frac(eq, 'gamma'), (0.4 - xa) / (xg - xa), 1e-9);
});

test('3.0 wt% C at 1200 C: liquid + gamma lens lever rule', () => {
  const eq = equilibrium(3.0, 1200);
  const xl = 4.30 * (1538 - 1200) / (1538 - 1147);
  const xs = 2.14 * (1538 - 1200) / (1538 - 1147);
  close(frac(eq, 'gamma'), (xl - 3.0) / (xl - xs), 1e-9);
});

test('eutectic composition is liquid at its melting point', () => {
  assert.equal(equilibrium(4.30, 1147.5).phases[0].name, 'liquid');
});

test('fractions sum to 1 across a dense grid, with no NaN', () => {
  for (let x = 0; x <= 6.67; x += 0.05) {
    for (let T = 0; T <= 1700; T += 7) {
      const eq = equilibrium(x, T);
      let s = 0;
      for (const p of eq.phases) {
        assert.ok(Number.isFinite(p.fraction) && p.fraction >= -1e-12 && p.fraction <= 1 + 1e-12,
          `bad fraction at x=${x}, T=${T}: ${p.fraction}`);
        s += p.fraction;
      }
      close(s, 1, 1e-9);
    }
  }
});

test('composition classes', () => {
  assert.equal(classifyComposition(0.01), 'commercially pure iron');
  assert.equal(classifyComposition(0.76), 'eutectoid steel');
  assert.equal(classifyComposition(3.5), 'cast iron (hypoeutectic)');
  assert.equal(classifyComposition(5.0), 'cast iron (hypereutectic)');
  assert.ok(solidusT(0) === 1538 && solidusT(4) === 1147);
});

// ---- Enthalpy and furnace ---------------------------------------------------

test('enthalpy round-trip across composition and temperature', () => {
  for (const x of [0, 0.4, 0.76, 2, 4, 6]) {
    for (let T = 25; T <= 1800; T += 25) {
      if (x === 0 && T === 1538) continue; // plateau: T=1538 maps to the solid end
      const back = temperatureFromEnthalpy(enthalpyFromT(T, x), x);
      close(back, T, 1e-6);
    }
  }
});

// The furnace enthalpy now comes from the CALPHAD table (10 C grid), so melting of pure iron is a step inside one grid cell, not an exact plateau (the old physics model with the linear plateau is
// kept as enthalpyFromTPhysics for comparison). The step must carry the measured heat of fusion (13.8 kJ/mol = 247 kJ/kg, JANAF) and sit at the melting point.
import { enthalpyFromTPhysics, temperatureFromEnthalpyPhysics } from '../src/model/furnace.js';
test('pure iron melting in the CALPHAD enthalpy: a step of about 247 kJ/kg (JANAF 13.8 kJ/mol) within a few kelvin of 1538 C', () => {
  const Ha = enthalpyFromT(1530, 0), Hb = enthalpyFromT(1550, 0), sensible = 20 * 0.8;
  assert.ok(Math.abs(Hb - Ha - sensible - 247) < 12, `step ${Hb - Ha - sensible}`);
  for (const dH of [60, 120, 200]) { const T = temperatureFromEnthalpy(Ha + dH, 0); assert.ok(T > 1531 && T < 1547, `T ${T}`); }
});
test('the old physics-model plateau is still available for comparison', () => {
  const H1 = enthalpyFromTPhysics(1538, 0);
  close(temperatureFromEnthalpyPhysics(H1 + 100, 0), 1538, 1e-9); close(temperatureFromEnthalpyPhysics(H1 + 247, 0), 1538, 1e-9);
  assert.ok(temperatureFromEnthalpyPhysics(H1 + 260, 0) > 1538);
});

test('energy conservation with no radiation: dH = eta P t / m', () => {
  const p = { ...DEFAULTS, emissivity: 0 };
  let s = initialState(0.4, 25);
  const H0 = s.H;
  const P = 2; // kW electrode
  for (let i = 0; i < 10000; i++) s = step(s, P, 0.01, p);
  const expected = (p.coupling * P * 1000 * 100) / p.chargeMass_kg / 1000; // kJ/kg
  close(s.H - H0, expected, 1e-6);
});

test('heating under power reaches melting, then stays on plateau while melting', () => {
  let s = initialState(0, 25);
  let reachedPlateau = false;
  for (let i = 0; i < 200000 && s.t < 3000; i++) {
    s = step(s, 6, 0.05);
    const T = temperatureFromEnthalpy(s.H, 0);
    if (T >= 1537.9 && T <= 1538.1) { reachedPlateau = true; break; }
  }
  assert.ok(reachedPlateau, 'never reached the melting plateau');
});

// ---- Lattices ---------------------------------------------------------------

test('atoms per cell and coordination', () => {
  assert.equal(unitCell('bcc').atomsPerCell, 2);
  assert.equal(unitCell('fcc').atomsPerCell, 4);
  assert.equal(unitCell('diamond').atomsPerCell, 8);
  assert.equal(unitCell('bcc').coordinationNumber, 8);
  assert.equal(unitCell('fcc').coordinationNumber, 12);
  assert.equal(unitCell('fcc').octahedralSites.length, 4);
});

test('packing fractions', () => {
  close(unitCell('bcc').packingFraction, 0.6802, 1e-4);
  close(unitCell('fcc').packingFraction, 0.7405, 1e-4);
  close(unitCell('diamond').packingFraction, 0.3401, 1e-4);
});

test('nearest-neighbour distances match known Fe, Cu values', () => {
  close(nearestNeighbourDistance('bcc', ELEMENTS.Fe.a_pm), 248.2, 0.1); // alpha-Fe, ~248 pm
  close(nearestNeighbourDistance('fcc', ELEMENTS.Cu.a_pm), 255.6, 0.1); // Cu, ~255.6 pm
});

test('lattice block has n^3 cells of atoms, within the centred box', () => {
  const a = 286.65, n = 3;
  const { positions, count } = latticeBlock('bcc', a, n);
  assert.equal(count, n ** 3 * 2);
  for (let i = 0; i < positions.length; i++) {
    assert.ok(positions[i] >= -(n / 2) * a - 1e-3 && positions[i] <= (n / 2) * a, `coordinate ${positions[i]} outside box`);
  }
});

test('reference data sanity', () => {
  assert.equal(ELEMENTS.Fe.Tm_K, 1811);
  assert.equal(ELEMENTS.Fe.rtStructure, 'bcc');
  assert.equal(ELEMENTS.Ni.rtStructure, 'fcc');
});
