// One name and one colour per phase, everywhere: the phase list, the phases-against-T chart and its legend, the
// temperature-time strip, the microscope and its legend, the quench products and the atoms caption (docs/ONE_LAB.md).
// Pure: no DOM. Every view calls styleOf (or the helpers below) on the same phase objects, so they cannot disagree.
//
// Identity (id), stable as temperature changes:
//   solutions (FCC_A1, BCC_A2, HCP_A3):  <structure>|<richest element>, e.g. FCC_A1|FE, FCC_A1|CU
//   liquids:                             LIQUID; LIQUID|<richest element> when the charge has two liquids (context.multiLiquid)
//   quench products:                     the product type, e.g. MARTENSITE, PEARLITE (a ferrite product shares the BCC_A2|FE id)
//   compounds:                           the thermo.json name, e.g. CEMENTITE, M23C6
//   a second copy of one identity in one list: the id gets #2, #3 ...
// The one exception: bcc iron above 1394 C is delta ferrite, a different id (BCC_A2|FE|delta). Iron is never bcc above
// that temperature except in the delta range, so the two never meet in one phase list.
import { ELEMENTS } from '../data/elements.js';
import { richestOf, phaseKeys } from '../thermo/path.js';

const DELTA_C = 1394;

const LATTICE = { FCC_A1: 'fcc', BCC_A2: 'bcc', HCP_A3: 'hcp' };

// Names of the compounds in src/data/calphad/thermo.json that can appear in the recipes (checked by running every recipe
// at 25, 500 and 900 C, see tests/phaseStyle.test.mjs). Other compounds get a formula from their name.
const COMPOUND_NAME = {
  CEMENTITE: 'cementite (Fe3C)',
  M23C6: 'chromium carbide (M23C6)',
  M7C3: 'chromium carbide (M7C3)',
  M3C2: 'chromium carbide (M3C2)',
  M6C: 'M6C carbide',
  M12C: 'M12C carbide',
  WC: 'tungsten carbide (WC)',
  V3C2: 'vanadium carbide (V3C2)',
  CR2VC2: 'chromium-vanadium carbide (Cr2VC2)',
  SIGMA: 'sigma phase',
  G_PHASE: 'G phase',
  LAVES_PHASE: 'Laves phase',
  LAVES: 'Laves phase',
  LAV_C14: 'Laves phase (C14)',
  MU_PHASE: 'mu phase',
  CHI_A12: 'chi phase (alpha-Mn)',
  R_PHASE: 'R phase',
  CUZN_G: 'gamma brass (Cu5Zn8)',
  CU3SN: 'Cu3Sn',
  CU6SN5_L: 'Cu6Sn5 (eta)',
  EPSILON: 'Ag3Sn (epsilon)',
  THETA_AL2CU: 'theta phase (Al2Cu)',
  S_PHASE: 'S phase (Al2CuMg)',
  MG2SI_B: 'Mg2Si',
  AL12MN: 'Al12Mn',
  AL6MN: 'Al6Mn',
  AL13CR2: 'Al13Cr2',
  AL2FE: 'Al2Fe',
  AL5FE2: 'Al5Fe2',
  AL18CR2MG3: 'Al18Cr2Mg3',
  MGALCUZN_T: 'T phase (Al-Mg-Cu-Zn)',
  LC14_ZN2MG: 'MgZn2 (Laves C14)',
  SBSN: 'SbSn',
  HCP_ZN: 'zinc (hcp)',
  GRAPHITE: 'graphite',
};

// Quench and product types. Keys are the product ids; the labels are what the page shows.
const PRODUCT_NAME = {
  MARTENSITE: 'martensite',
  TEMPERED_MARTENSITE: 'tempered martensite',
  BAINITE: 'bainite',
  PEARLITE: 'pearlite',
  RETAINED_AUSTENITE: 'retained austenite',
  GRAPHITE: 'graphite',
};

// Muted tints for the element that makes a solution (the richest element). Distinct on the dark UI.
const ELEMENT_MUTED = {
  FE: '#8ea6c4', CU: '#aa7446', AL: '#a7b6c4', NI: '#7fa86b', ZN: '#7b93a8', SN: '#c3c9d1', PB: '#6a7080', MG: '#9dbf8a',
  TI: '#9b93b5', CO: '#4f7bb0', MN: '#a77a9e', CR: '#5aaeb3', SI: '#c7af6c', MO: '#7079c4', V: '#b8677f', W: '#55585f',
  NB: '#9bbb58', ZR: '#b3b696', AG: '#d9dee5', BI: '#c58bbd', SB: '#8fb585', C: '#4a4f5a',
};

// Fixed colours for the ids that can appear. Muted, with the phases that share a charge kept apart (see the tests).
const FIXED = {
  'FCC_A1|FE': '#8ea6c4',          // austenite
  'BCC_A2|FE': '#e6dbb6',          // ferrite
  'BCC_A2|FE|delta': '#c9a878',    // delta ferrite
  CEMENTITE: '#d9a84e',
  MARTENSITE: '#b8ab94',
  TEMPERED_MARTENSITE: '#857a6b',
  BAINITE: '#4a5563',
  PEARLITE: '#9c6f45',
  RETAINED_AUSTENITE: '#e6eef3',
  GRAPHITE: '#2a2e35',
  LIQUID: '#e8955a',
  M23C6: '#c58fb3',
  M7C3: '#8f7fb0',
  M3C2: '#b5a0d6',
  M6C: '#7c6f9c',
  M12C: '#9a8ec0',
  WC: '#5f8fb8',
  V3C2: '#c9a0c0',
  CR2VC2: '#b98aa0',
  SIGMA: '#c98a7a',
  G_PHASE: '#9ec9e8',
  LAVES_PHASE: '#c7d98a',
  LAVES: '#c7d98a',
  LAV_C14: '#c7d98a',
  MU_PHASE: '#b0c77a',
  CHI_A12: '#a8b98a',
  R_PHASE: '#cfa3a3',
  CUZN_G: '#d9b38f',
  CU3SN: '#a9b7d6',
  CU6SN5_L: '#8fa2c9',
  EPSILON: '#b9d3a9',
  THETA_AL2CU: '#e0b070',
  S_PHASE: '#8fd1b0',
  MG2SI_B: '#7fc4c4',
  AL12MN: '#c58a6a',
  AL6MN: '#9d8ac0',
  AL13CR2: '#a9c97a',
  AL2FE: '#9a8f5e',
  AL5FE2: '#d89a9a',
  AL18CR2MG3: '#c2b59b',
  MGALCUZN_T: '#c08fb0',
  LC14_ZN2MG: '#b5d98a',
  SBSN: '#c9a6b9',
  HCP_ZN: '#7f9bab',
  BCT_A5: '#c7ccd4',
  RHOMBO_A7: '#e8b8d8',
  DIAMOND_A4: '#7f8a9a',
};

const LIQUID_BY_ELEMENT = { FE: '#e8955a', PB: '#8fb8d6', SN: '#c9b5e0', CU: '#e0b25a', AL: '#9fd3a3', ZN: '#d78fa6' };
const LIQUID_PALETTE = ['#e6c97a', '#9fd3a3', '#c9b5e0', '#8fb8d6', '#d78fa6'];

// Colours for ids with no entry: a fixed palette picked by a hash of the id (muted, varied).
const PALETTE = ['#b7a0c9', '#9fc09a', '#c4a392', '#8fb3b7', '#c8b98f', '#a9b5d0', '#c59fa6', '#a6c2a9', '#b1ad89', '#9aa8c4'];

const hexToRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbToHex = (rgb) => `#${rgb.map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, '0')).join('')}`;
export function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(A.map((c, i) => c + t * (B[i] - c)));
}
const hashOf = (s) => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0); };

// Element name as the page writes it ("copper", "iron"), from src/data/elements.js.
export function elementName(el) {
  const e = ELEMENTS[el[0] + el.slice(1).toLowerCase()];
  return e ? e.name.toLowerCase() : el.toLowerCase();
}

// Share of one element in a phase, by wt when given, otherwise by x.
function shareOf(p, el) {
  const comp = p?.w && Object.keys(p.w).length ? p.w : (p?.x ?? {});
  const tot = Object.values(comp).reduce((a, b) => a + b, 0);
  return tot > 0 ? (comp[el] ?? 0) / tot : 0;
}

const isLiquid = (p) => String(p?.name ?? '').startsWith('LIQUID');

// Product type of a quench product (or a product-like phase), or null for an equilibrium phase.
export function productOf(p) {
  const name = String(p?.name ?? '');
  const s = `${name} ${p?.label ?? ''}`.toUpperCase();
  if (/MARTENS/.test(s)) return /TEMPER/.test(s) ? 'TEMPERED_MARTENSITE' : 'MARTENSITE';
  if (/BAINIT/.test(s)) return 'BAINITE';
  if (/PEARL/.test(s)) return 'PEARLITE';
  if (/RETAINED/.test(s)) return 'RETAINED_AUSTENITE';
  if (name === 'GRAPHITE') return 'GRAPHITE';
  return null;
}

// Formula from a thermo.json name that has no entry above: AL8CR5_H -> "Al8Cr5 (H)".
function formulaOf(raw) {
  const [body, suffix] = String(raw).split('_');
  const tokens = body.match(/[A-Z][A-Z]?\d*/g) ?? [body];
  const f = tokens.map((t) => t.replace(/^([A-Z])([A-Z]?)/, (m, a, b) => a + b.toLowerCase())).join('');
  return suffix ? `${f} (${suffix})` : f;
}

// Identity, name and short name of a phase. ctx: { TC (C, the temperature of this phase), multiLiquid }.
function identify(p, ctx) {
  const name0 = String(p?.name ?? '');
  const name = name0 === 'FE3C' ? 'CEMENTITE' : name0;
  const prod = productOf(p);
  if (prod) return { base: prod, name: PRODUCT_NAME[prod] ?? prod.toLowerCase(), kind: 'product' };
  if (isLiquid(p)) {
    const rich = richestOf(p);
    if (ctx.multiLiquid && rich) return { base: `LIQUID|${rich}`, name: `${elementName(rich)}-rich liquid`, kind: 'liquid', rich };
    return { base: 'LIQUID', name: 'liquid', kind: 'liquid', rich };
  }
  const struct = name === 'BCC_FERRITE' ? 'BCC_A2' : name;
  if (LATTICE[struct]) {
    const rich = richestOf(p);
    const lat = LATTICE[struct];
    if (struct === 'FCC_A1' && rich === 'FE') return { base: 'FCC_A1|FE', name: 'austenite (fcc iron)', kind: 'solution', rich };
    if (struct === 'BCC_A2' && rich === 'FE') {
      if (ctx.TC != null && ctx.TC > DELTA_C) return { base: 'BCC_A2|FE|delta', name: 'delta ferrite (bcc iron)', kind: 'solution', rich };
      return { base: 'BCC_A2|FE', name: 'ferrite (bcc iron)', kind: 'solution', rich };
    }
    const base = `${struct}|${rich}`;
    if (shareOf(p, rich) >= 0.995) return { base, name: `${elementName(rich)} (${lat})`, kind: 'solution', rich };
    return { base, name: `${elementName(rich)}-rich ${lat}`, kind: 'solution', rich };
  }
  if (name === 'DIAMOND_A4') {
    const rich = richestOf(p);
    if (rich === 'SI') return { base: 'DIAMOND_A4', name: 'silicon (diamond cubic)', kind: 'compound' };
    return { base: 'DIAMOND_A4', name: 'diamond', kind: 'compound' };
  }
  if (name === 'BCT_A5') {
    const rich = richestOf(p);
    return { base: 'BCT_A5', name: rich === 'SN' ? 'beta tin (tetragonal)' : `${elementName(rich)}-rich tetragonal`, kind: 'solution' };
  }
  if (name === 'RHOMBO_A7') {
    const rich = richestOf(p);
    return { base: 'RHOMBO_A7', name: rich === 'BI' ? 'bismuth (rhombohedral)' : `${elementName(rich)}-rich rhombohedral`, kind: 'solution' };
  }
  if (COMPOUND_NAME[name]) return { base: name, name: COMPOUND_NAME[name], kind: 'compound' };
  return { base: name, name: String(p?.label || '') || formulaOf(name), kind: 'compound' };
}

// Colour of an id. Fixed where known, otherwise derived from the element (solutions, liquids) or from a hash.
export function colourOfId(id) {
  const copy = /#(\d+)$/.exec(id);
  const base = copy ? id.slice(0, copy.index) : id;
  let hex = FIXED[base];
  if (!hex) {
    if (base.startsWith('LIQUID|')) {
      // two liquids: distinct hues (orange for the iron-rich melt, blue for the lead-rich one, others from a palette)
      const el = base.split('|')[1];
      hex = LIQUID_BY_ELEMENT[el] ?? LIQUID_PALETTE[hashOf(el) % LIQUID_PALETTE.length];
    } else {
      const m = /^(FCC_A1|BCC_A2|HCP_A3)\|([A-Z]+)$/.exec(base);
      if (m) {
        const tint = ELEMENT_MUTED[m[2]] ?? PALETTE[hashOf(m[2]) % PALETTE.length];
        hex = m[1] === 'BCC_A2' ? mixHex(tint, '#ffffff', 0.24) : m[1] === 'HCP_A3' ? mixHex(tint, '#000000', 0.14) : tint;
      } else hex = PALETTE[hashOf(base) % PALETTE.length];
    }
  }
  return copy ? mixHex(hex, '#ffffff', 0.2) : hex;
}

// The style of one phase: { id, name, short, colour, kind }.
// phase: { name, label, frac, x, w, key? }. context: { TC?: C, multiLiquid?: bool } (see contextOf for the path-wide flag).
export function styleOf(phase, context = {}) {
  const ctx = { TC: context.TC ?? null, multiLiquid: !!context.multiLiquid };
  const id0 = identify(phase, ctx);
  const copy = /#(\d+)$/.exec(String(phase?.key ?? ''));
  const id = copy ? `${id0.base}#${copy[1]}` : id0.base;
  const name = copy ? `${id0.name} (${ordinal(Number(copy[1]))})` : id0.name;
  return { id, name, short: name.replace(/\s*\(.*\)$/, ''), colour: colourOfId(id), kind: id0.kind };
}
const ordinal = (n) => (n === 2 ? 'second' : n === 3 ? 'third' : `#${n}`);

// Path-wide context: whether any point of a path (list of phase lists) has two liquids. Pass the same context to every view
// so that a liquid has the same name at the same temperature everywhere.
export function contextOf(phaseLists = []) {
  for (const list of phaseLists) if ((list ?? []).filter(isLiquid).length > 1) return { multiLiquid: true };
  return { multiLiquid: false };
}

// The phases of one list as styles, with their keys (one entry per phase, same order as the list).
// Identical copies get #2 from phaseKeys, so the id of a repeated identity is kept apart.
export function stylesOfList(list, context = {}) {
  const keys = phaseKeys(list ?? []);
  return (list ?? []).map((p, i) => ({ ...styleOf({ ...p, key: keys[i] }, context), frac: p.frac ?? 0, phase: p }));
}

// Mass fraction of carbon in the phases of one list (approximate: mole fractions weighted by wt of each phase).
export function carbonWtOf(list = []) {
  let c = 0, tot = 0;
  for (const p of list) { const f = p.frac ?? 0; tot += f; c += f * ((p.w?.C ?? 0) / 100); }
  return tot > 0 ? (100 * c) / tot : 0;
}
