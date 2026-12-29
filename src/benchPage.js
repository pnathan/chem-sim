// Generic metal bench page: pure metals, Sn-Pb and Al-Si from src/model/eutecticBench.js.
import {
  SNPB_MATERIAL, ALSI_MATERIAL, pureMaterial, PURE_SYMBOLS, cuZnMaterial, cuSnMaterial, feCMaterial, solderMaterial,
  enthalpyFromT, temperatureFromEnthalpy, step, DEFAULTS_SNPB, liquidFractionFromEnthalpy,
} from './model/eutecticBench.js';
import { SYSTEMS } from './data/systems.js';
import { ELEMENTS } from './data/elements.js';
import { createAtomsView } from './render/atomsView.js';
import { createBench } from './render/bench.js';
import { createMdView } from './render/mdView.js';
import { createMartensiteView, MARTENSITE_MAX_WT } from './render/martensiteView.js';
import { quenchReport, TTT_EUTECTOID } from './model/tttMeasured.js';
import { QUENCHANTS, QUENCH_RUN_S, simulateQuench, effectiveH } from './model/quench.js';
import { kvPath, diameter50, a255DI } from './model/hardenability.js';
import { drawQuenchChart } from './render/quenchChart.js';
import { MD_REGISTRY, MD_SYMBOLS, MD_NOT_OFFERED } from './data/mdRegistry.js';
import { createPottsView } from './render/pottsView.js';
import { gbActivation } from './data/selfDiffusion.js';
import { latticeAt } from './model/materialState.js';
import { alloyMapping } from './model/alloyDiagram.js';
import { criticalTemperatures } from './model/steelCalphad.js';
import { solidusT, liquidusT } from './model/feC.js';

const $ = (id) => document.getElementById(id);
const MATERIALS = {};
for (const s of PURE_SYMBOLS) MATERIALS[s] = { mat: pureMaterial(s), x0: 0, alloy: false };
MATERIALS['Sn-Pb'] = { mat: SNPB_MATERIAL, x0: 61.9, alloy: true, unit: 'wt% Sn' };
MATERIALS['Al-Si'] = { mat: ALSI_MATERIAL, x0: 12.6, alloy: true, unit: 'wt% Si', xMax: 30 };
MATERIALS['Cu-Zn'] = { mat: cuZnMaterial(), x0: 30, alloy: true, unit: 'wt% Zn', xMax: 37 };
MATERIALS['Fe-C'] = { mat: feCMaterial(), x0: 0.4, alloy: true, unit: 'wt% C', xMax: 6.67 };
MATERIALS['Cu-Sn'] = { mat: cuSnMaterial(), x0: 10, alloy: true, unit: 'wt% Sn', xMax: 14.3 };
// Lead-free solders (tin-rich side) from the NIST solder database: x is wt% of the second element.
MATERIALS['Sn-Ag'] = { mat: solderMaterial('Ag'), x0: 3.5, alloy: true, unit: 'wt% Ag', xMax: 10 };
MATERIALS['Sn-Cu'] = { mat: solderMaterial('Cu'), x0: 0.7, alloy: true, unit: 'wt% Cu', xMax: 3 };
MATERIALS['Sn-Bi'] = { mat: solderMaterial('Bi'), x0: 58, alloy: true, unit: 'wt% Bi', xMax: 90 };
MATERIALS['Sn-Sb'] = { mat: solderMaterial('Sb'), x0: 5, alloy: true, unit: 'wt% Sb', xMax: 12 };

const sel = $('mat');
for (const k of Object.keys(MATERIALS)) {
  const o = document.createElement('option'); o.value = k; o.textContent = MATERIALS[k].alloy ? k : `${k}  (${MATERIALS[k].mat.name})`; sel.appendChild(o);
}
sel.value = 'Sn-Pb';

let cur, x, state; const hist = []; const canvas = $('curve');
const atoms = createAtomsView($('atoms'));
const micro = createPottsView($('micro'));
const bench3d = createBench($('macro'));
// Live molecular dynamics per metal: potentials and measured melting errors are in src/data/mdRegistry.js.
let mdView = null, martView = null;
requestAnimationFrame(() => bench3d.resize());  // the container is laid out after module load

// Structure shown for the charge: the element's own lattice (cubic only), or the matrix element for alloys.
const CUBIC = { bcc: 'bcc', fcc: 'fcc', diamond: 'diamond' };
function drawnStructure(c, xx, TC) {
  if (c.mat.kind === 'feC') {
    const lat = latticeAt(xx, amap.toDiagram(TC));
    if (lat === 'bcc') return { sym: 'Fe (alpha/delta)', structure: 'bcc', a: ELEMENTS.Fe.a_pm, drawable: true };
    if (lat === 'fcc') return { sym: 'Fe (gamma)', structure: 'fcc', a: 364.7, drawable: true };
    if (lat === 'liquid') return { sym: 'Fe', structure: 'fcc', a: 364.7, drawable: true };  // spacing for the hard-sphere liquid
    return { sym: lat === 'cementite' ? 'Fe3C' : 'Fe', structure: null, a: 0, drawable: false };
  }
  const sym = c.mat.kind === 'pure' ? c.mat.element : c.mat.kind === 'tabulated' ? c.mat.A : (xx <= SYSTEMS[c.mat.system].eutectic.xE ? SYSTEMS[c.mat.system].A : SYSTEMS[c.mat.system].B);
  const el = ELEMENTS[sym];
  const st = CUBIC[el.rtStructure] ?? null;
  return { sym, structure: st, a: el.a_pm, drawable: !!st && !!el.a_pm };
}
function coolingRate() {
  const now = hist[hist.length - 1];
  if (!now) return 0;
  for (let i = hist.length - 1; i >= 0; i--) if (now.t - hist[i].t >= 10) return Math.max(0, (hist[i].T - now.T) / (now.t - hist[i].t));
  return 0;
}

// Liquid-state upper temperature for the plot, and a power range that can reach it.
function topC(m, xx) {
  if (m.kind === 'pure') return m.TmC + 150;
  if (m.kind === 'tabulated') return m.table[0][1] + 100;
  if (m.kind === 'feC') return 1700;
  const sys = SYSTEMS[m.system];
  return Math.max(sys.eutectic.TmA, sys.eutectic.TmB) + 100;
}
function powerMax(m, xx) {
  // Electrode power that balances radiation at the plot ceiling, with margin, rounded to 0.05 kW.
  const T = topC(m, xx) + 273.15, p = DEFAULTS_SNPB;
  const rad = p.emissivity * 5.670374419e-8 * p.area_m2 * (T ** 4 - p.wallT_K ** 4);
  return Math.max(0.1, Math.ceil((rad / p.coupling / 1000) * 1.6 * 20) / 20);
}

function interpRow(mat, xx, col) {
  const r = mat.table;
  if (xx <= r[0][0]) return r[0][col];
  for (let i = 1; i < r.length; i++) if (xx <= r[i][0]) { const f = (xx - r[i - 1][0]) / (r[i][0] - r[i - 1][0]); return r[i - 1][col] + f * (r[i][col] - r[i - 1][col]); }
  return r[r.length - 1][col];
}

function load() {
  cur = MATERIALS[sel.value];
  $('xrow').style.display = cur.alloy ? 'block' : 'none';
  if (cur.alloy) { $('x').max = cur.xMax ?? 100; $('x').value = cur.x0; $('xOut').textContent = `${Number($('x').value).toFixed(1)} ${cur.unit}`; }
  x = cur.alloy ? Number($('x').value) : 0;
  updateAlloy();
  const pm = powerMax(cur.mat, x);
  $('p').max = pm; $('p').step = pm > 2 ? 0.05 : 0.01; $("p").value = Math.min(pm * 0.75, pm);
  $('pOut').textContent = `${Number($('p').value).toFixed(2)} kW`;
  // Material properties readout (density from the element table; thermal values from the bench model).
  const rows = [];
  const mat = cur.mat;
  if (mat.kind === 'pure') {
    const el = ELEMENTS[mat.element];
    rows.push(['Density (298 K)', `${el.density_kgm3} kg/m3`], ['Melting point', `${mat.TmC.toFixed(1)} C`],
      ['Cp solid', `${(mat.cpSolid_kJkgK[mat.element] * 1000).toFixed(0)} J/(kg K)`],
      ['Latent heat', `${mat.latent_kJkg[mat.element].toFixed(0)} kJ/kg`], ['Structure', el.rtStructure]);
  } else if (mat.kind === 'feC') {
    rows.push(['Liquidus', `${(liquidusT(x) + amap.shift.dTL).toFixed(0)} C`], ['Solidus', `${(solidusT(x) + amap.shift.dTs).toFixed(0)} C`], ['Components', 'Fe - C'], ['Full model', '<a href="./index.html?C=' + x + '" style="color:#7fb8ff">furnace page</a>']);
  } else if (mat.kind === 'tabulated') {
    rows.push(['Liquidus', `${interpRow(mat, x, 1).toFixed(0)} C`], ['Solidus', `${interpRow(mat, x, 2).toFixed(0)} C`], ['Components', `${mat.A} - ${mat.B}`]);
  } else {
    const e = SYSTEMS[mat.system].eutectic;
    rows.push(['Eutectic', `${e.TE} C at ${e.xE} wt% ${SYSTEMS[mat.system].B}`], ['Components', `${SYSTEMS[mat.system].A} - ${SYSTEMS[mat.system].B}`]);
  }
  $('props').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  $('status').textContent = `Inputs: ${cur.mat.status}.${cur.mat.kind === 'eutectic' ? ' Eutectic matches NIST/Princeton invariants; cooling shape not validated.' : ''}`;
  reset();
}
// Alloy elements (Fe-C only): CALPHAD shifts of the melting window (src/model/alloyDiagram.js), applied when the charge is reset.
let amap = alloyMapping(0, {});
const alloyNow = () => ({ Mn: Number($('bmn').value), Cr: Number($('bcr').value), Ni: Number($('bni').value), Si: Number($('bsi').value), Mo: Number($('bmo').value) });
function updateAlloy() {
  const isFeC = cur.mat.kind === 'feC';
  $('alloyrow').style.display = isFeC ? 'block' : 'none';
  amap = isFeC ? alloyMapping(x, alloyNow()) : alloyMapping(0, {});
  if (isFeC) cur.mat.shift = amap.shift;
  $('bAlloyNote').textContent = isFeC ? (amap.note || 'Alloy elements shift the melting window and the critical temperatures (CALPHAD, open steel database); press Reset charge to apply. The phase panels still show the Fe-C diagram.') : '';
}
for (const id of ['bmn', 'bcr', 'bni', 'bsi', 'bmo']) $(id).addEventListener('input', () => { $(id + 'Out').textContent = Number($(id).value).toFixed(2); });
function reset() {
  x = cur.alloy ? Number($('x').value) : 0;
  updateAlloy();
  state = { t: 0, H: enthalpyFromT(cur.mat, 25, x), x }; hist.length = 0;
}

function draw() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0b0f16'; ctx.fillRect(0, 0, w, h);
  const T0 = 0, T1 = topC(cur.mat, x), pad = 50;
  const tMax = Math.max(60, state.t);
  const py = (T) => h - pad - (T - T0) / (T1 - T0) * (h - 2 * pad);
  const px = (t) => pad + (t / tMax) * (w - pad - 12);
  ctx.strokeStyle = '#1f2633'; ctx.fillStyle = '#8a94a6'; ctx.font = '11px system-ui,sans-serif';
  const stepT = T1 > 1500 ? 500 : T1 > 700 ? 200 : 100;
  for (let T = 0; T <= T1; T += stepT) { ctx.beginPath(); ctx.moveTo(pad, py(T)); ctx.lineTo(w - 12, py(T)); ctx.stroke(); ctx.fillText(String(T), 8, py(T) + 4); }
  // reference line at the melting point or eutectic
  const refs = cur.mat.kind === 'pure' ? [[cur.mat.TmC, 'melting point']]
    : cur.mat.kind === 'tabulated' ? [[interpRow(cur.mat, x, 1), 'liquidus'], [interpRow(cur.mat, x, 2), 'solidus']]
    : cur.mat.kind === 'feC' ? [[liquidusT(x) + amap.shift.dTL, 'liquidus'], [solidusT(x) + amap.shift.dTs, 'solidus']]
    : [[SYSTEMS[cur.mat.system].eutectic.TE, 'eutectic']];
  for (const [ref, lab] of refs) {
    ctx.strokeStyle = 'rgba(111,179,255,0.6)'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(pad, py(ref)); ctx.lineTo(w - 12, py(ref)); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#9fc7ff'; ctx.fillText(`${ref.toFixed(1)} C ${lab}`, pad + 6, py(ref) - 5);
  }
  ctx.strokeStyle = '#ff8c50'; ctx.lineWidth = 1.8; ctx.beginPath();
  hist.forEach((s, i) => (i ? ctx.lineTo(px(s.t), py(s.T)) : ctx.moveTo(px(s.t), py(s.T)))); ctx.stroke(); ctx.lineWidth = 1;
}

function frame(now) {
  const dt = Math.min(0.1, (now - (frame.last ?? now)) / 1000); frame.last = now;
  const sim = Number($('s').value) * dt, P = Number($('p').value);
  const n = Math.min(400, Math.ceil(sim / 0.05));
  for (let i = 0; i < n; i++) state = step(cur.mat, state, P, 0.05, DEFAULTS_SNPB);
  const T = temperatureFromEnthalpy(cur.mat, state.H, x);
  hist.push({ t: state.t, T }); if (hist.length > 6000) hist.shift();
  const liq = liquidFractionFromEnthalpy(cur.mat, state.H, x);
  $('T').textContent = `${T.toFixed(1)} C`;
  $('liq').textContent = `${(liq * 100).toFixed(1)} %`;
  $('reg').textContent = liq <= 0 ? 'solid' : liq >= 1 ? 'liquid' : 'melting / solidifying';
  $('t').textContent = `${Math.floor(state.t / 60)}:${String(Math.floor(state.t % 60)).padStart(2, '0')}`;
  draw();
  const ds = drawnStructure(cur, x, T);
  const isLiquid = liq >= 0.5;
  if (ds.drawable) {
    atoms.buildGeneric({ structure: ds.structure, a: ds.a, liquid: isLiquid });
    $('atomNote').textContent = isLiquid
      ? `Liquid ${ds.sym}: hard-sphere configuration, qualitative. ${cur.mat.kind === 'eutectic' ? 'Alloy shown as its matrix element only.' : ''}`
      : `${ds.sym}: ${ds.structure}, a = ${ds.a} pm. ${cur.mat.kind === 'eutectic' ? 'Alloy shown as its matrix element only (schematic).' : ''}`;
  } else {
    atoms.buildGeneric({ structure: null, a: 0, liquid: false });
    $('atomNote').textContent = `${ds.sym}: ${ELEMENTS[ds.sym].rtStructure}; this structure is not drawn here.`;
  }
  atoms.render(dt);
  const isFeC = sel.value === 'Fe-C';
  $('martwrap').style.display = isFeC ? 'block' : 'none';
  $('kinwrap').style.display = isFeC ? 'block' : 'none';
  $('quenchwrap').style.display = isFeC ? 'block' : 'none';
  if (isFeC) {
    const near = Math.abs(x - 0.85) <= 0.1;
    if (!near) $('kinNote').textContent = `No measured transformation-kinetics data for ${x.toFixed(2)} wt% C in this simulator: the only measured anchors are for 0.85 wt% C steel (NBS Circular 495). Set the composition to 0.85 to see them applied.`;
    else {
      const q = quenchReport(hist.map((h) => ({ t: h.t, TC: h.T })));
      const head = `Measured anchors for ${TTT_EUTECTOID.steel} (${TTT_EUTECTOID.source}): empirical interpolation, valid 566-704 C, one composition. `;
      $('kinNote').textContent = head + (q.state === 'not-cooled' ? 'Heat above 727 C (austenite) and then cool to see the outcome.'
        : q.state === 'pearlite' ? `Along this cooling curve pearlite starts at ${q.TC.toFixed(0)} C, ${q.t.toFixed(0)} s after leaving 727 C (additivity rule on the measured start times).`
        : q.state === 'martensite' ? `Cooling passed the nose without pearlite starting: at ${q.nowC.toFixed(0)} C about ${(100 * q.fraction).toFixed(0)} % martensite (Koistinen-Marburger form, rate constant derived from the circular's statement that nearly all austenite is transformed by 79 C; assumption 95 %).`
        : `Austenite, no pearlite yet (additivity progress ${(100 * q.progress).toFixed(0)} %) at ${q.nowC.toFixed(0)} C.`);
    }
  }
  if (isFeC) {
    if (!martView) martView = createMartensiteView($('mart'));
    const mi = martView.setComposition(x);
    martView.render(now);
    if (mi) $('martNote').textContent = `${mi.nC} carbon atoms in 128 Fe (${mi.wtPct.toFixed(2)} wt%, ${mi.atPct.toFixed(1)} at%), all on one octahedral sublattice, atoms and cell relaxed with the Hepburn-Ackland Fe-C potential: c/a = ${mi.ca.toFixed(4)} (Kurdjumov-Kaminsky: ${mi.kurdjumov.toFixed(4)}). Single arrangement (scatter about 0.003). Carbon above ${MARTENSITE_MAX_WT} wt% is not represented here; austenite is not in this model. Iron grey, carbon amber. Change the composition, then press Reset charge.`;
  }
  // Fe-C bench: the iron matrix is simulated; carbon is not in this atomic model yet. The structure follows the CALPHAD phase diagram: above the end of the ferrite+austenite field (and below the solidus) the atoms start as fcc (austenite).
  let mdSym = sel.value === 'Fe-C' ? 'Fe' : sel.value;
  if (sel.value === 'Fe-C' && liq < 0.02) { const ct = criticalTemperatures({ C: Math.min(x, 2.1) }); if (ct.inRange && T >= ct.aEnd) mdSym = 'Fe-gamma'; }
  const isMd = MD_SYMBOLS.includes(mdSym);
  $('mdwrap').style.display = isMd ? 'block' : 'none';
  if (isMd) {
    const reg = MD_REGISTRY[mdSym], ratio = reg.ratio;
    if (!mdView) mdView = createMdView($('md'), { symbol: mdSym, ratio });
    else if (mdView.symbol !== mdSym) mdView.load(mdSym, ratio);
    mdView.setBenchTemperatureK(T + 273.15);
    mdView.update(); mdView.render();
    const st = mdView.state();
    const info = reg.qualitative ? `${reg.label}. QUALITATIVE: in this potential the bcc-fcc free-energy crossing is near 550 K instead of 1185 K (Frenkel-Ladd, MILESTONES.md), it never melts below 3000 K, and carbon is not included. It shows the fcc lattice only.` : `${reg.label}. Model melting point ${reg.TmModel[0]}-${reg.TmModel[1]} K vs ${reg.TmReal.toFixed(0)} K measured (${reg.errPct >= 0 ? '+' : ''}${reg.errPct.toFixed(0)} %${reg.flag ? ', OUTSIDE the +/-10 % target' : ''}).`;
    $('mdNote').textContent = st.loading ? `Loading the interatomic-potential table (3 MB, first use)... ${info}`
      : `${info} The bench temperature is mapped to the thermostat by x ${ratio.toFixed(2)} so the slab melts where the bench melts (display mapping, not a prediction): thermostat ${st.Ttarget.toFixed(0)} K (bench ${(T + 273.15).toFixed(0)} K), measured ${st.T.toFixed(0)} K. Slab ${st.liquid ? 'liquid (atoms have diffused)' : 'solid'}; mean-squared displacement ${st.msd.toFixed(1)} A^2. Blue: near its lattice site; orange: far from it.${sel.value === 'Fe-C' ? ' Pure iron (bcc, non-magnetic EAM): carbon, the ferrite-austenite change and the Fe-C liquidus are not in this model.' : ''}`;
  }
  bench3d.update({ TC: T, meltFrac: liq, power_kW: P / Math.max(0.1, Number($('p').max)) * 8 });
  bench3d.render();
  const solidusC = cur.mat.kind === 'pure' ? cur.mat.TmC : cur.mat.kind === 'tabulated' ? interpRow(cur.mat, x, 2) : cur.mat.kind === 'feC' ? solidusT(x) + amap.shift.dTs : SYSTEMS[cur.mat.system].eutectic.TE;
  const gb = gbActivation(cur.mat.kind === 'pure' ? cur.mat.element : cur.mat.kind === 'feC' ? 'Fe' : cur.mat.A);
  micro.update({ simSeconds: sim, TK: T + 273.15, TrefK: solidusC + 273.15, liquid: liq > 0.02, QgbEV: gb.Q_eV });
  micro.draw();
  const ms = micro.stats();
  $('microNote').textContent = `Potts model, 2D: ${ms.grains} grains, mean area ${ms.meanArea.toFixed(1)} sites (1 site = 10 um), ${ms.mcs} Monte Carlo steps since solidification. Grain growth rate: boundary mobility of an ideal pure Cu sigma-5 boundary computed from atoms (2e-7 m4/J/s at 1000 K) times the drag slider (impurities and solutes slow real boundaries by orders of magnitude; the default 3e-6 is an assumption), thermally activated with Q = ${gb.source}. Other metals reuse the copper value. Slower cooling gives coarser grains.`;
  requestAnimationFrame(frame);
}

// Quench panel (Fe-C only): quenchant list, diameter readout, and the simulation on the Quench button.
for (const [k, q] of Object.entries(QUENCHANTS)) { const o = document.createElement('option'); o.value = k; o.textContent = q.label; $('qMedium').appendChild(o); }
$('qMedium').value = 'water';
$('qDia').addEventListener('input', () => { $('qDiaOut').textContent = `${$('qDia').value} mm`; });
// first sample time at which the series is at or below T (null if never)
const firstTimeAtOrBelow = (t, arr, T) => { const i = arr.findIndex((v) => v <= T); return i < 0 ? null : t[i]; };
const timeOrNot = (s, tEnd) => (s == null ? `not within ${tEnd.toFixed(0)} s` : `${s.toFixed(1)} s`);
function quenchSummary(result, key, dia, T0, xx) {
  const { t, surface, center } = result;
  const Q = QUENCHANTS[key];
  const parts = [`Quenchant: ${Q.label}. Bar diameter ${dia} mm, start ${T0} C, ${xx.toFixed(2)} wt% C.`];
  parts.push(`Time to cool below 300 C: surface ${timeOrNot(firstTimeAtOrBelow(t, surface, 300), t[t.length - 1])}, centre ${timeOrNot(firstTimeAtOrBelow(t, center, 300), t[t.length - 1])}.`);
  const t700 = firstTimeAtOrBelow(t, center, 700), t400 = firstTimeAtOrBelow(t, center, 400);
  parts.push(t700 == null || t400 == null || t400 <= t700
    ? `Centre mean cooling rate 700 to 400 C: not reached within ${t[t.length - 1].toFixed(0)} s.`
    : `Centre mean cooling rate 700 to 400 C: ${(300 / (t400 - t700)).toFixed(1)} K/s.`);
  parts.push(`Grossmann severity H = ${effectiveH(key).grossmannH_per_inch.toFixed(2)} per inch.`);
  // Kinetics: Kirkaldy-Venugopalan rate law for ferrite / pearlite / bainite along the plotted curve, plus Koistinen-Marburger martensite below Ms (src/model/hardenability.js).
  // A plain-carbon steel with 0.75 wt% Mn and 0.25 wt% Si, ASTM grain size 7, is ASSUMED (the page has no alloy sliders for the quench).
  const comp = { C: Math.min(xx, 1.0), Mn: 0.75, Si: 0.25, Ni: 0, Cr: 0, Mo: 0 };
  if (xx >= 0.1 && xx <= 1.0) {
    for (const [name, arr] of [['surface', surface], ['centre', center]]) {
      const k = kvPath(t.map((tt, i) => ({ t: tt, TC: arr[i] })), comp);
      parts.push(`Kinetics, ${name}: ${(100 * k.martensite).toFixed(0)} % martensite, ${(100 * k.pearlite).toFixed(0)} % pearlite, ${(100 * k.bainite).toFixed(0)} % bainite, ${(100 * k.ferrite).toFixed(0)} % ferrite, ${(100 * k.retained).toFixed(0)} % retained austenite.`);
    }
    const Qb = QUENCHANTS[key];
    parts.push(`In this bath a bar of this steel is half martensite at the centre up to about ${diameter50(comp, (Ts) => Qb.h(Ts, Qb.TmediumC), { Tbath: Qb.TmediumC }).toFixed(0)} mm (50 % martensite criterion, latent heat and phase-dependent conductivity included; the plotted curve below omits the transformation heat); ideal quench ${diameter50(comp, () => 6e4).toFixed(0)} mm, ASTM A255 factor method ${a255DI(comp).toFixed(0)} mm.`);
  } else {
    parts.push('No kinetics for this carbon content (valid 0.1-1.0 wt% C); cooling curves only.');
  }
  parts.push('Heat-transfer coefficients are typical literature curves scaled to textbook Grossmann severities, not a measurement of your bath. Our measured water h(T) (Hasan et al. 2011, read off a plot) is about 40 % higher at 600 C than this curve. Kinetics constants are recalled, validated only against the ASTM A255 hardenability formula (within about 20 % for 1045-1080 steels); borderline cases are uncertain and skin and core can swap order.');
  return parts.join(' ');
}
$('qGo').addEventListener('click', () => {
  const dia = Number($('qDia').value), key = $('qMedium').value;
  let T0 = Number($('qT0').value); if (!Number.isFinite(T0)) T0 = 850;
  T0 = Math.min(1100, Math.max(300, T0));
  const xx = x;
  const tEnd = QUENCH_RUN_S[key] ?? 120, result = simulateQuench({ radius_m: dia / 2000, quenchant: key, T0C: T0, x: xx, tEndS: tEnd, sampleS: tEnd / 480 });
  drawQuenchChart($('qChart'), result);
  $('qNote').textContent = quenchSummary(result, key, dia, T0, xx);
});

$('drag').addEventListener('input', () => { const d = 10 ** Number($('drag').value); micro.setDrag(d); $('dragOut').textContent = d.toExponential(0); });
sel.addEventListener('change', load);
// Deep link: bench.html#quench selects the Fe-C bench (the quench panel appears only for steel) and scrolls to the panel.
function openQuench() { if (sel.value !== 'Fe-C') { sel.value = 'Fe-C'; load(); } requestAnimationFrame(() => { const w = $('quenchwrap'); w.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); }
if (location.hash === '#quench') setTimeout(openQuench, 0);
$('quenchLink').addEventListener('click', () => { setTimeout(openQuench, 0); });
$('x').addEventListener('input', () => { $('xOut').textContent = `${Number($('x').value).toFixed(1)} ${cur.unit}`; });
$('p').addEventListener('input', () => { $('pOut').textContent = `${Number($('p').value).toFixed(2)} kW`; });
$('s').addEventListener('input', () => { $('sOut').textContent = `${$('s').value} s/s`; });
$('reset').addEventListener('click', reset);
$('sOut').textContent = `${$('s').value} s/s`;
load();
requestAnimationFrame(frame);
