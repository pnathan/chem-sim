// Which published EAM potential drives the live view for a given composition and lattice, what it leaves out, and where its
// melting point sits. Elements upper case (FE, CU). All tables are in src/data/eam/.
import { parseSetfl, parseFuncfl } from '../model/eamMD.js';

const ZHOU_ELEMENTS = ['CU', 'AG', 'AU', 'NI', 'PD', 'PT', 'AL', 'PB', 'FE', 'MO', 'TA', 'W', 'MG', 'CO', 'TI', 'ZR'];

export const MODELS = {
  'cu-mishin': { file: 'Cu01.eam.alloy', gz: false, parse: (t) => parseSetfl(t), elements: ['CU'], label: 'Cu: Mishin et al. 2001 EAM' },
  'al-mendelev': { file: 'Al_Mendelev2008.eam.fs.gz', gz: true, parse: (t) => parseSetfl(t, { fs: true }), elements: ['AL'], label: 'Al: Mendelev et al. 2008 EAM' },
  'fe-mendelev': { file: 'Fe_Mendelev2003_5.eam.fs.gz', gz: true, parse: (t) => parseSetfl(t, { fs: true }), elements: ['FE'], label: 'Fe (bcc): Mendelev et al. 2003 EAM' },
  'fe-meyerentel': { file: 'Fe_MeyerEntel1998.eam.gz', gz: true, parse: (t) => parseFuncfl(t), elements: ['FE'], label: 'Fe (fcc): Meyer-Entel 1998 EAM' },
  'fec-hepburn': { file: 'FeC_HepburnAckland2008.eam.fs.gz', gz: true, parse: (t) => parseSetfl(t, { fs: true }), elements: ['FE', 'C'], label: 'Fe-C: Hepburn-Ackland 2008 EAM' },
  'cuzn-clement': { file: 'CuZn_Clement2022.eam.alloy.gz', gz: true, parse: (t) => parseSetfl(t), elements: ['CU', 'ZN'], label: 'Cu-Zn: Clement-Auger 2022 EAM' },
  'mg-sun': { file: 'Mg_Sun2006.eam.fs.gz', gz: true, parse: (t) => parseSetfl(t, { fs: true }), elements: ['MG'], label: 'Mg: Sun-Mendelev 2006 EAM' },
  zhou: { file: 'Zhou04_16metals.eam.alloy.gz', gz: true, parse: (t) => parseSetfl(t), elements: ZHOU_ELEMENTS, label: 'Zhou et al. 2004 16-metal alloy EAM' },
};

// Melting points of the models (K). Measured in coexistence runs where MILESTONES.md has them; others are estimates.
const ZHOU_TM = { CU: 1290, AG: 1110, AU: 1110, NI: 1495, PD: 1645, PT: 1600, AL: 600, PB: 660, FE: 2000, MO: 3600, TA: 3290, W: 4600, MG: 900, CO: 1700, TI: 1630, ZR: 1790 };
export const BAD_MELTING = {
  PT: 'platinum melts about 25 % low in this model', AL: 'aluminium in the alloy table melts about 35 % low',
  MO: 'molybdenum melts at least 25 % high in this model', W: 'tungsten melts at least 25 % high in this model',
  TI: 'titanium melts about 16 % low in this model', ZR: 'zirconium melts about 16 % low in this model',
};
const PURE_TM = { 'cu-mishin': 1330, 'al-mendelev': 935, 'fe-mendelev': 1950, 'fe-meyerentel': 1900, 'mg-sun': 920 };

export function modelTm(model, comp) {
  if (PURE_TM[model]) return PURE_TM[model];
  if (model === 'fec-hepburn') return 2300 - 3000 * Math.min(0.15, comp.C ?? 0);   // estimate; only used to set the thermostat
  if (model === 'cuzn-clement') return 1340 - 800 * (comp.ZN ?? 0);
  let s = 0, t = 0;
  for (const [el, x] of Object.entries(comp)) if (ZHOU_TM[el]) { s += x * ZHOU_TM[el]; t += x; }
  return t > 0 ? s / t : 1300;
}

export const OMIT_LIMIT = 0.15;   // above this the phase is not simulated

export function normalise(x = {}) {
  const tot = Object.values(x).reduce((a, b) => a + Math.max(0, b), 0) || 1;
  const out = {};
  for (const [el, v] of Object.entries(x)) if (v > 0) out[el.toUpperCase()] = v / tot;
  return out;
}

// -> { model, comp (modelled elements, renormalised), omitted: [{el, frac}], omittedFrac, supported }
export function chooseModel(x, structure) {
  const c = normalise(x);
  const covers = (name) => {
    const set = MODELS[name].elements;
    let got = {};
    for (const [el, v] of Object.entries(c)) {
      if (!set.includes(el)) continue;
      if (name === 'fec-hepburn' && el === 'C' && (c.FE ?? 0) < 0.5) continue;
      if (name === 'cuzn-clement' && el === 'ZN' && (c.CU ?? 0) < 0.35) continue;
      got[el] = v;
    }
    const sum = Object.values(got).reduce((a, b) => a + b, 0);
    return { got, sum };
  };
  const iron = (c.FE ?? 0) > 0.5, carbon = iron && (c.C ?? 0) > 0.0004;
  const order = [];
  if (carbon) order.push('fec-hepburn');
  order.push('cu-mishin', 'al-mendelev', structure === 'fcc' ? 'fe-meyerentel' : 'fe-mendelev', 'mg-sun', 'cuzn-clement', 'zhou');
  let best = null;
  for (const name of order) {
    const r = covers(name);
    if (r.sum > 0 && (!best || r.sum > best.sum + 1e-9)) best = { name, ...r };
  }
  if (carbon) { const r = covers('fec-hepburn'); if (best && r.sum > best.sum - 0.12) best = { name: 'fec-hepburn', ...r }; }
  const omitted = Object.entries(c).filter(([el]) => !best || !(el in best.got)).map(([el, frac]) => ({ el, frac })).sort((a, b) => b.frac - a.frac);
  const omittedFrac = omitted.reduce((a, o) => a + o.frac, 0);
  const comp = best ? Object.fromEntries(Object.entries(best.got).map(([el, v]) => [el, v / best.sum])) : {};
  return { model: best?.name ?? null, comp, omitted, omittedFrac, supported: !!best && omittedFrac <= OMIT_LIMIT + 1e-9 };
}

const cache = new Map();
// read(file, gz) -> Promise<string>
export function loadTable(model, read) {
  if (!cache.has(model)) { const m = MODELS[model]; cache.set(model, read(m.file, m.gz).then(m.parse)); }
  return cache.get(model);
}

export const fetchReader = async (file, gz) => {
  const r = await fetch(new URL(`../data/eam/${file}`, import.meta.url));
  if (!r.ok) throw new Error(`cannot load ${file}: ${r.status}`);
  if (!gz) return r.text();
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
};

export const tableIndex = (table, el) => table.elements.findIndex((e) => e.symbol.toUpperCase() === el);
