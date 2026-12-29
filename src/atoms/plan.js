// What the atoms view should show for a given bench state. Pure: no engine, no DOM.
import { chooseModel, normalise, BAD_MELTING } from './potentials.js';

export const NAMES = { FE: 'iron', C: 'carbon', CU: 'copper', ZN: 'zinc', AL: 'aluminium', MG: 'magnesium', PB: 'lead', SN: 'tin', AG: 'silver', AU: 'gold', NI: 'nickel', PD: 'palladium', PT: 'platinum', MO: 'molybdenum', TA: 'tantalum', W: 'tungsten', CO: 'cobalt', TI: 'titanium', ZR: 'zirconium', MN: 'manganese', CR: 'chromium', SI: 'silicon', V: 'vanadium', NB: 'niobium', BI: 'bismuth', SB: 'antimony' };
export const sym = (el) => el[0] + el.slice(1).toLowerCase();

const SIMPLE = /^(FCC|BCC|HCP|BCT|DIAMOND|RHOMBO|MARTENSITE|TEMPERED_MARTENSITE|PEARLITE|BAINITE|LIQUID)/i;
const MATRIX = /^(FCC|BCC|MARTENSITE|TEMPERED_MARTENSITE|PEARLITE|BAINITE)/i;   // phases and quench products that are an iron matrix
const isLiquid = (p) => /^LIQUID/i.test(p.name);
const structureOf = (name) => (/^(BCC|MARTENSITE|TEMPERED|PEARLITE|BAINITE)/i.test(name) ? 'bcc' : /^HCP/i.test(name) ? 'hcp' : /^FCC/i.test(name) ? 'fcc' : null);
// element's own room structure, for seeds when the cell has no solid phase yet
const HOME = { FE: 'bcc', MO: 'bcc', TA: 'bcc', W: 'bcc', MG: 'hcp', CO: 'hcp', TI: 'hcp', ZR: 'hcp' };

function mixComposition(list) {
  const x = {};
  let tot = 0;
  for (const p of list) { const n = normalise(p.x); for (const [el, v] of Object.entries(n)) x[el] = (x[el] ?? 0) + v * (p.frac ?? 0); tot += p.frac ?? 0; }
  for (const el of Object.keys(x)) x[el] /= tot || 1;
  return x;
}
const top = (x) => Object.entries(x).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'FE';
const biggest = (list) => list.slice().sort((a, b) => (b.frac ?? 0) - (a.frac ?? 0))[0] ?? null;

export function plan(state) {
  const phases = (state?.phases ?? []).filter((p) => (p.frac ?? 0) > 1e-4);
  if (!phases.length) return { kind: 'empty' };
  const picked = state.selected != null ? (state.phases[state.selected] ?? null) : null;
  const liquids = phases.filter(isLiquid), solids = phases.filter((p) => !isLiquid(p));
  let lf = Math.min(1, Math.max(0, state.liquidFrac ?? 0));
  const all = mixComposition(phases);
  const ironSteel = (all.FE ?? 0) > 0.5 && (all.C ?? 0) > 0.0004;
  const ironBase = (all.FE ?? 0) > 0.8;

  let view, list, stateName;
  if (picked && (picked.frac ?? 0) > 1e-4) {
    list = [picked]; view = picked; stateName = isLiquid(picked) ? 'liquid' : 'solid';
  } else if (lf >= 0.995 && liquids.length) {
    list = liquids; view = biggest(liquids); stateName = liquids.length > 1 ? 'demix' : 'liquid';
  } else if (lf > 0.005 && solids.length) {
    list = phases; view = biggest(solids); stateName = 'mix';
  } else {
    list = [biggest(solids.length ? solids : phases)]; view = list[0]; stateName = 'solid';
  }

  // iron and steel: the matrix is shown with all the carbon of the charge, wherever the solver put it
  let steel = null;
  const pickedMatrix = picked && MATRIX.test(picked.name) && (normalise(picked.x).FE ?? 0) > 0.8;
  if (stateName === 'solid' && ironBase && (!picked || pickedMatrix)) {
    const irons = solids.filter((p) => MATRIX.test(p.name) && (normalise(p.x).FE ?? 0) > 0.5);
    // a quenched bar is a mixture; where it holds a fair share of martensite that is what hardening and tempering are about,
    // and the view stays on it (tempering moves mass to the bainite entry, which must not steal the view)
    const hard = state.frozen ? biggest(irons.filter((p) => /MARTENSITE/i.test(p.name) && (p.frac ?? 0) >= 0.1)) : null;
    const matrix = picked ?? hard ?? biggest(irons);
    if (matrix) {
      view = matrix; list = [matrix];
      const temper = Math.min(1, Math.max(0, state.temper?.fraction ?? 0));
      const mixed = /^(PEARLITE|BAINITE)/i.test(matrix.name);   // ferrite and carbide together
      let family = /^FCC/i.test(matrix.name) ? 'austenite' : 'ferrite';
      if (!mixed && (/MARTENSITE/i.test(matrix.name) || (state.frozen && temper > 0.02))) family = 'martensite';
      const total = all.C ?? 0, dissolved = normalise(matrix.x).C ?? 0;
      const carbide = family === 'martensite' ? temper : mixed ? 1 : total > 0 ? Math.max(0, Math.min(1, 1 - (dissolved * (matrix.frac ?? 1)) / total)) : 0;
      const share = family === 'martensite' && matrix.frac < 0.95 ? matrix.frac : null;
      steel = { family, carbon: ironSteel ? total : 0, carbide, temper, stage: state.temper?.stage ?? '', share };
    }
  }

  if (!picked && !SIMPLE.test(view.name)) return noModel(view, 'compound');
  if (picked && !SIMPLE.test(picked.name)) return noModel(picked, 'compound');

  let comp = list.length === 1 && !steel ? normalise(view.x) : mixComposition(list);
  if (stateName === 'mix') comp = all;
  if (steel) { comp = { ...normalise(view.x) }; delete comp.C; const s = Object.values(comp).reduce((a, b) => a + b, 0) || 1; for (const k of Object.keys(comp)) comp[k] *= (1 - steel.carbon) / s; if (steel.carbon > 0) comp.C = steel.carbon; }

  let structure = structureOf(view.name) ?? (steel ? 'fcc' : null);
  if (stateName === 'liquid' || stateName === 'demix') structure = structureOf(solids[0]?.name ?? '') ?? HOME[top(comp)] ?? 'fcc';
  if (steel?.family === 'martensite') structure = 'bcc';
  if (!structure) structure = HOME[top(comp)] ?? 'fcc';
  const ironCell = (comp.FE ?? 0) > 0.8;

  // checked against the potentials: the alloy table lets iron mix with lead or silver, which real iron does not
  for (const other of ['PB', 'AG']) if ((comp.FE ?? 0) > 0.05 && (comp[other] ?? 0) > 0.05) {
    return { kind: 'unsupported', headline: `No trustworthy atom model for iron with ${NAMES[other]} yet`, detail: `Real iron and ${NAMES[other]} separate into two layers. The only published potential here lets them mix, so no motion is shown for the two together. Click one phase in the list to see it on its own.`, omitted: [] };
  }

  const choice = chooseModel(comp, structure);
  if (!choice.supported) return noModel(view, 'elements', choice, comp);

  const notes = [];
  for (const el of Object.keys(choice.comp)) if (choice.model === 'zhou' && BAD_MELTING[el] && choice.comp[el] > 0.2) notes.push(BAD_MELTING[el]);
  const liqK = state.liquidusK > 0 ? state.liquidusK : null;
  return {
    kind: 'cell', model: choice.model, comp: choice.comp, omitted: choice.omitted, structure, ironCell, state: stateName,
    solidTarget: 1 - lf, TK: state.TK ?? 300, liquidusK: liqK, solidusK: state.solidusK ?? null, steel, name: view.name, label: view.label || view.name, notes,
  };
}

function noModel(view, why, choice = null, comp = null) {
  const main = comp ? top(comp) : null;
  const missing = choice?.omitted?.[0]?.el;
  const who = why === 'compound' ? `${view.label || view.name} (a compound)` : `${NAMES[missing ?? main] ?? missing ?? main} alloys`;
  const xs = normalise(view.x);
  const listTxt = Object.entries(xs).sort((a, b) => b[1] - a[1]).filter(([, v]) => v > 0.001).map(([el, v]) => `${(100 * v).toFixed(1)} % ${sym(el)}`).join(', ');
  return {
    kind: 'unsupported', headline: `No atom model for ${who} yet`,
    detail: `The phase list says this is ${view.label || view.name}: ${listTxt} (atomic). There is no published potential here that describes it, so no motion is shown.`,
    omitted: (choice?.omitted ?? []).map((o) => o.el),
  };
}
