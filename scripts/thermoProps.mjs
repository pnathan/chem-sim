// Thermophysical properties of a single-element EAM metal from molecular dynamics (NPT, Berendsen), for comparison with measured/evaluated data:
//   thermal expansion (lattice constant vs T), heat capacity Cp = dH/dT (H = E_pot + E_kin at zero pressure), heat of fusion and volume change on melting at the model's own melting point.
// Usage: node scripts/thermoProps.mjs <table path (.gz ok)> <Symbol> <model Tm in K> [dt-ps equilibrate] [ps average]
import fs from 'node:fs'; import zlib from 'node:zlib';
import { EamMD, parseSetfl, parseFuncfl } from '../src/model/eamMD.js';
import { INTERNAL_TIME_FS } from '../src/model/morseMD.js';
const [path, sym, TmArg, eqArg, avArg] = process.argv.slice(2);
const Tm = Number(TmArg), eqPs = Number(eqArg || 6), avPs = Number(avArg || 6);
const raw = fs.readFileSync(path), txt = (path.endsWith('.gz') ? zlib.gunzipSync(raw) : raw).toString('utf8');
const table = /\.eam(\.gz)?$/.test(path) ? parseFuncfl(txt) : parseSetfl(txt);
const E = table.elements.find((e) => e.symbol === sym) || table.elements[0];
const cells = Math.ceil((2.05 * table.cutoff) / E.a0), md = new EamMD({ table, element: E.symbol, cells, a: E.a0 * 1.005, T: 300, seed: 5 });
const dt = 0.2, psPerStep = (dt * INTERNAL_TIME_FS) / 1000, EV_J_MOL = 96485.33;
const nAt = md.n, perAtomVolume = () => (md.Lx * md.Ly * md.Lz) / nAt;
function run(T) {
  const opts = { Ttarget: T, tauT: 20, Ptarget: 0, tauP: 100 };
  for (let i = 0; i < Math.round(eqPs / psPerStep); i++) md.step(dt, opts);
  let h = 0, a = 0, v = 0, n = 0;
  for (let i = 0; i < Math.round(avPs / psPerStep); i++) { md.step(dt, opts); if (i % 20 === 0) { h += (md.pe + md.kineticEnergy()) / nAt; v += perAtomVolume(); a += md.Lx / cells; n++; } }
  return { T, H: h / n, V: v / n, a: a / n };
}
const solidT = [300, 0.3, 0.5, 0.7, 0.9].map((f, i) => (i === 0 ? 300 : f * Tm));
const solid = solidT.map((T) => { const r = run(T); console.log(`solid ${T.toFixed(0)} K  a ${r.a.toFixed(4)}  H ${r.H.toFixed(4)} eV/atom`, flush); return r; });
function flush() {}
// solid at the melting point
const sTm = run(Tm); console.log(`solid ${Tm} K  a ${sTm.a.toFixed(4)}  H ${sTm.H.toFixed(4)}`);
// liquid: melt at 2.6 Tm, cool back to Tm in steps
for (let i = 0; i < Math.round(8 / psPerStep); i++) md.step(dt, { Ttarget: 2.6 * Tm, tauT: 10, Ptarget: 0, tauP: 100 });
for (const f of [2.0, 1.6, 1.3, 1.1]) for (let i = 0; i < Math.round(3 / psPerStep); i++) md.step(dt, { Ttarget: f * Tm, tauT: 10, Ptarget: 0, tauP: 100 });
const lTm = run(Tm); console.log(`liquid ${Tm} K  V ${lTm.V.toFixed(3)} A^3/atom  H ${lTm.H.toFixed(4)}  msd ${md.msd().toFixed(1)}`);
// results
const mean = (arr) => arr.reduce((p, c) => p + c, 0) / arr.length;
const aRatio = solid[solid.length - 1].a / solid[0].a;
const dLoL = aRatio - 1, alpha = dLoL / (solid[solid.length - 1].T - 300);
const cp = []; for (let i = 1; i < solid.length - 1; i++) cp.push(((solid[i + 1].H - solid[i - 1].H) / (solid[i + 1].T - solid[i - 1].T)) * EV_J_MOL);
const dHfus = (lTm.H - sTm.H) * EV_J_MOL / 1000, dV = lTm.V / sTm.V - 1;
console.log(JSON.stringify({ symbol: sym, cells, atoms: nAt, Tm, linear_expansion_300_to_0p9Tm: +dLoL.toFixed(4), mean_alpha_per_K: +alpha.toExponential(3), Cp_J_mol_K_mid: cp.map((c) => +c.toFixed(1)), Cp_at_Tm_est: +(((solid[4].H - solid[3].H) / (solid[4].T - solid[3].T)) * EV_J_MOL).toFixed(1), dHfus_kJ_mol: +dHfus.toFixed(2), dV_over_Vs_percent: +(100 * dV).toFixed(2) }));
