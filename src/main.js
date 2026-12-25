// Wiring: model -> readouts, bench, atom inset, and phase diagram.
import { equilibrium, classifyComposition, liquidusT } from './model/feC.js';
import { initialState, step, temperatureFromEnthalpy, netPowerW, DEFAULTS } from './model/furnace.js';
import { wtPctToAtPctC } from './model/lattice.js';
import { createBench } from './render/bench.js';
import { createAtomsView } from './render/atomsView.js';
import { createPhaseDiagram } from './render/phaseDiagram.js';
import { createMicroView, grainCountFromRate } from './render/microView.js';

const SIM_DT = 0.05;          // s, explicit Euler step (thermal time constant ~30 s)
const MAX_STEPS_PER_FRAME = 600;

const $ = (id) => document.getElementById(id);
const el = {
  carbon: $('carbon'), xOut: $('xOut'), power: $('power'), powerOut: $('powerOut'),
  speed: $('speed'), speedOut: $('speedOut'), pause: $('pause'), reset: $('reset'),
  tC: $('tC'), time: $('time'), pnet: $('pnet'), liq: $('liq'), region: $('region'),
  cls: $('cls'), at: $('at'), hv: $('hv'), bar: $('bar'), phases: $('phases'),
  latticeNote: $('latticeNote'), benchView: $('benchView'), atoms: $('atoms'), pd: $('pd'),
};

const bench = createBench(el.benchView);
const atoms = createAtomsView(el.atoms);
const diagram = createPhaseDiagram(el.pd);
const micro = createMicroView(document.getElementById('micro'));
const hist = [];   // {t, TC} samples for the cooling-rate estimate

// Accept ?C=<wt% carbon> from the alloy lab so a catalogue entry loads into the bench.
const qC = new URLSearchParams(location.search).get('C');
if (qC !== null && !Number.isNaN(Number(qC))) el.carbon.value = String(Math.min(6.67, Math.max(0, Number(qC))));
let x = Number(el.carbon.value);
let state = initialState(x, 25);
let paused = false;

const PHASE_COLOURS = {
  liquid: '#ff8c50', gamma: '#6fb3ff', alpha: '#9bd3a0', delta: '#b38bff', Fe3C: '#e0c85a',
};
const LATTICE_OF = { liquid: 'liquid', gamma: 'fcc', alpha: 'bcc', delta: 'bcc', Fe3C: 'cementite' };
const LATTICE_TEXT = {
  bcc: 'α-Fe, body-centred cubic (2 atoms/cell). Carbon is nearly insoluble (≤0.022 wt%).',
  fcc: 'γ-Fe (austenite), face-centred cubic (4 atoms/cell). Dots are C on octahedral sites; occupancy = at% C per Fe site.',
  liquid: 'Liquid: no long-range order. Shown with random displacements; lattice spacing is schematic.',
  cementite: 'Fe3C (cementite) is orthorhombic (Pnma, 12 Fe + 4 C per cell). Not drawn.',
};

function reset() {
  x = Number(el.carbon.value);
  state = initialState(x, 25);
  diagram.clearTrail();
}

function fmtTime(s) {
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
}

function derive() {
  const TC = temperatureFromEnthalpy(state.H, x);
  const eq = equilibrium(x, TC);
  const liquid = eq.phases.find((p) => p.name === 'liquid')?.fraction ?? 0;
  const pnet = netPowerW(state, Number(el.power.value), DEFAULTS);
  return { TC, eq, liquid, pnet };
}

function renderReadout({ TC, eq, liquid, pnet }) {
  el.tC.textContent = `${TC.toFixed(1)} °C  (${(TC + 273.15).toFixed(1)} K)`;
  el.time.textContent = fmtTime(state.t);
  el.pnet.textContent = `${(pnet / 1000).toFixed(2)} kW`;
  el.liq.textContent = `${(liquid * 100).toFixed(1)} %`;
  el.region.textContent = eq.region;
  el.cls.textContent = classifyComposition(x);
  el.at.textContent = `${wtPctToAtPctC(x).toFixed(2)} %`;
  el.hv.textContent = hardnessEstimate(TC, eq);

  el.bar.innerHTML = '';
  el.phases.innerHTML = '';
  for (const p of eq.phases) {
    if (p.fraction <= 0) continue;
    const seg = document.createElement('span');
    seg.style.width = `${(p.fraction * 100).toFixed(2)}%`;
    seg.style.background = PHASE_COLOURS[p.name] ?? '#888';
    el.bar.appendChild(seg);
    const dt = document.createElement('dt');
    dt.textContent = p.name;
    const dd = document.createElement('dd');
    dd.textContent = `${(p.fraction * 100).toFixed(1)} %`;
    el.phases.append(dt, dd);
  }

  // Dominant phase sets the lattice shown in the inset.
  const dominant = eq.phases.reduce((a, b) => (b.fraction > a.fraction ? b : a));
  const kind = LATTICE_OF[dominant.name] ?? 'bcc';
  atoms.build(kind === 'cementite' ? 'cementite' : kind, x);
  el.latticeNote.textContent = LATTICE_TEXT[kind] ?? '';
}

function frame(now) {
  const dtReal = Math.min(0.1, (now - (frame.last ?? now)) / 1000);
  frame.last = now;
  if (!paused) {
    const n = Math.min(MAX_STEPS_PER_FRAME, Math.ceil(Number(el.speed.value) * dtReal / SIM_DT));
    for (let i = 0; i < n; i++) state = step(state, Number(el.power.value), SIM_DT);
  }
  const d = derive();
  renderReadout(d);
  hist.push({ t: state.t, TC: d.TC });
  if (hist.length > 4000) hist.shift();
  drawMicro(d);
  bench.update({ TC: d.TC, meltFrac: d.liquid, power_kW: Number(el.power.value) });
  diagram.draw({ x, TC: d.TC });
  bench.render();
  atoms.render(dtReal);
  requestAnimationFrame(frame);
}

// Hardness estimate by the rule of mixtures over the equilibrium phases.
// Phase hardness values are RECALLED LITERATURE ORDERS OF MAGNITUDE, not measured here
// and not yet checked against a source. The output is labelled as an estimate.
const HV = { ferrite: 90, pearlite: 230, austenite: 200 };
function hardnessEstimate(TC, eq) {
  if (eq.region.startsWith('Liquid')) return 'n/a (liquid)';
  if (TC >= 727) return `~${HV.austenite} (austenite, est.)`;
  const alpha = eq.phases.find((p) => p.name === 'alpha')?.fraction ?? 0;
  const fe3c = eq.phases.find((p) => p.name === 'Fe3C')?.fraction ?? 0;
  const hv = alpha * HV.ferrite + fe3c * 600 + (1 - alpha - fe3c) * HV.pearlite;
  return `~${Math.round(hv)} (rule of mixtures, unverified)`;
}

// Cooling rate over the last 10 simulated seconds, K/s (positive when cooling).
function coolingRate() {
  const now = hist[hist.length - 1];
  if (!now) return 0;
  for (let i = hist.length - 1; i >= 0; i--) {
    if (now.t - hist[i].t >= 10) return Math.max(0, (hist[i].TC - now.TC) / (now.t - hist[i].t));
  }
  return 0;
}

// Microstructure view driven by the bench state (see render/microView.js for what is and is not modelled).
function drawMicro({ TC, eq, liquid }) {
  const rate = coolingRate();
  if (liquid > 0.999) { micro.draw({ mode: 'liquid' }); return; }
  const hasGamma = eq.phases.some((p) => p.name === 'gamma');
  const grains = grainCountFromRate(rate);
  const label = `x = ${x.toFixed(2)} wt% C · ${TC.toFixed(0)} °C · cooling ${rate.toFixed(2)} K/s`;
  if (TC >= 727) {
    micro.draw({ mode: hasGamma ? 'austenite' : 'austenite', grains, seed: 7, label });
    return;
  }
  // Lever rule, hypoeutectoid: proeutectoid ferrite fraction = (0.76 - x) / (0.76 - 0.022).
  const ferriteFrac = x < 0.76 ? Math.min(1, Math.max(0, (0.76 - x) / (0.76 - 0.022))) : 0;
  const undercooling = Math.max(10, 727 - TC);
  const spacingPx = Math.min(12, 2 + 80 / undercooling * 4);   // lamellae spacing ~ 1/undercooling (illustrative)
  micro.draw({ mode: 'transformed', grains, ferriteFrac, spacingPx, seed: 7, label });
}

// Controls
el.carbon.addEventListener('input', () => { el.xOut.textContent = `${Number(el.carbon.value).toFixed(2)} wt% C`; });
el.power.addEventListener('input', () => { el.powerOut.textContent = `${Number(el.power.value).toFixed(1)} kW`; });
el.speed.addEventListener('input', () => { el.speedOut.textContent = `${el.speed.value} s/s`; });
el.reset.addEventListener('click', reset);
el.pause.addEventListener('click', () => {
  paused = !paused;
  el.pause.textContent = paused ? 'Resume' : 'Pause';
  el.pause.classList.toggle('on', paused);
});
document.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
  el.carbon.value = b.dataset.preset;
  el.xOut.textContent = `${Number(el.carbon.value).toFixed(2)} wt% C`;
  reset();
}));

el.xOut.textContent = `${x.toFixed(2)} wt% C`;
el.powerOut.textContent = `${Number(el.power.value).toFixed(1)} kW`;
el.speedOut.textContent = `${el.speed.value} s/s`;

// Expose for automated checks (read-only handle).
window.__chem = { get state() { return state; }, get x() { return x; }, derive, liquidusT };

requestAnimationFrame(frame);
