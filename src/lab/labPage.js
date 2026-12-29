// The one page of the metal lab: one crucible, one bench. Pour metals in, heat, hold, cool or quench.
// Every view reads the same charge (src/lab/charge.js). Phases come from the thermo worker (src/thermo/worker.js), asked for a new
// path whenever the composition changes. No view computes its own thermodynamics.
// ?mock=1 runs the page on the stand-ins in mockLab.js (no worker, no charge module).
import { ELEMENTS } from '../data/elements.js';
import { LAB_ELEMENTS, GROUPS, ELEMENT_COLOUR, drawTimeChart, drawPhasesVsT, drawQuenchCurves, BOILING_C } from './labCharts.js';
import { styleOf, stylesOfList, contextOf } from './phaseStyle.js';
import { hrcFromHv } from './hardness.js';
import { COUPLING, EMISSIVITY, TEMPER_SPEED_NOTE } from './charge.js';
import { createBenchScene } from './benchScene.js';
import { createLiveAtoms } from '../atoms/liveAtoms.js';
import { createMicroscope } from './microPhases.js';
import { massOf } from './quenchCharge.js';
import { createMockPathProvider, createMockCharge, MOCK_RECIPES, MOCK_PAIRS } from './mockLab.js';

const MOCK = new URLSearchParams(location.search).get('mock') === '1';
const T_ROOM = 298.15;          // K: pours arrive at room temperature; every path starts here
const DEBOUNCE_MS = 150;
const BATHS = [['water', 'water'], ['brine', 'brine'], ['oil', 'slow oil'], ['oilFast', 'fast oil'], ['airFan', 'fan'], ['airStill', 'still air']];

const HOW = {
  temp: ['Temperature', 'The enthalpy of the whole charge is read along the equilibrium path: at each point of the path, a CALPHAD equilibrium of this exact mixture gives its phases. Power adds enthalpy, heat loss removes it. Temperature is the value at which the path has the charge enthalpy.'],
  state: ['Solid or liquid', 'Taken from the liquid fraction of the equilibrium at the current temperature (lever rule on the path). Two liquids mean the mixture has split into two melts.'],
  phases: ['Phases', 'Each phase, its fraction and its composition come from a CALPHAD equilibrium (Gibbs energy minimised for this charge at this temperature). Compositions are in wt% from the same calculation. A phase has the same name and colour in the list, the charts and the microscope: the structure with its richest element (copper-rich fcc, austenite (fcc iron)), or the product name after a quench. After a quench the list shows the quenched products instead, each with the composition of the parent phase. Click a phase to show its atoms.'],
  pairs: ['Element pairs', 'A pair marked assessed has a CALPHAD assessment in the thermo database, with its source named there. A pair marked estimated has no assessment: its behaviour is a rough estimate (Miedema model) or unknown. Treat estimated pairs as guesses. A pair with no entry at all is also treated as unknown.'],
  micro: ['Microscope', 'An etched-section picture drawn from the phase list: grains of the matrix, second phases on the grain boundaries, in lamellar colonies, as particles or as graphite flakes, each covering an area equal to its fraction. Martensite is drawn as packets of laths between prior austenite grains, with retained austenite between the laths; bainite as darker sheaves; tempered martensite with carbide dots that grow as the temper goes on. Liquid is a smooth region with no grains. The magnification and the scale bar are a label: grain size is not computed.'],
  atoms: ['Atoms', 'A molecular dynamics simulation of a thin periodic slab (about a thousand atoms, a few layers deep), with published embedded-atom potentials. The view makes the atoms follow the bench: the thermostat is mapped so that the model melts where the bench does; heat is added or removed to hold the solid fraction; a nucleus is started for you when freezing; the quench shear of iron is driven along the Bain path; carbon dissolving from or gathering into carbide is drawn as greatly accelerated hops (not simulated), with the iron then relaxed around it; the carbide crystal structure is not modelled. It runs in picoseconds, not furnace time. Elements with no potential are left out and named; above 15 atom percent nothing is shown.'],
  hardness: ['Hardness', 'Vickers hardness of the structure, from src/lab/hardness.js: Maynier-type equations for as-quenched martensite, bainite and ferrite-pearlite (cooling rate at 700 C from the charge history), and a tempering law for tempered martensite (Hollomon-Jaffe, anchored to handbook values for two steels, 1 h holds). Rockwell C is converted with the usual approximate table. It is an estimate for plain carbon and low-alloy steels, outside their range it is marked as an estimate, and it is not a measurement.'],
  temper: ['Tempering', 'Tempering of the quenched structure is modelled in the charge: carbon leaves the martensite, retained austenite decomposes and cementite forms, each by a Hollomon-Jaffe kinetic law, as the charge temperature history goes on. Holding at a temperature for an hour takes about an hour of simulated time (the speed slider sets how fast that runs). The stage names what is happening now.'],
  ttime: ['Temperature against time', 'Temperature from the enthalpy balance of this charge. The liquid fraction is the equilibrium liquid fraction at each temperature. The strip under the curve is the main phase at that time.'],
  phasesT: ['Phases against temperature', 'The phase fractions of this charge at each temperature, from the same equilibrium path that drives the bench. The white line is the current temperature.'],
  quench: ['Quench result', 'Radial heat conduction in a cast bar of the chosen diameter, with the surface heat transfer of the bath (bath curves are typical values, not a measurement). Liquid freezes along the path (segregation ignored). Iron-rich austenite uses Kirkaldy-Venugopalan kinetics and martensite, and its validity limits (C up to 1.0 wt%, alloy total up to 5 wt%) are reported. Any other solid keeps the phases it has at the start: retained, an assumption, not a kinetic result. After a quench the charge is at the bath temperature and holds the quenched products (area-weighted over surface, mid-radius and centre). The structure is kept until the charge heats above the temperature where austenite forms again (the log names it). Reheating then follows the equilibrium path. Adding metal also drops the structure. Tempering of the kept structure is modelled (see Tempering in the readout).'],
};

const $ = (id) => document.getElementById(id);
const titleCase = (sym) => sym[0] + sym.slice(1).toLowerCase();
const nameOf = (sym) => LAB_ELEMENTS[sym]?.name ?? titleCase(sym);
const colourOf = (sym) => ELEMENT_COLOUR[sym] ?? '#8aa4c8';
const densityOf = (sym) => (ELEMENTS[titleCase(sym)]?.density_kgm3 ?? 7000) / 1000;   // g/cm3
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function interp(xs, ys, x) {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
  return ys[lo] + ((ys[hi] - ys[lo]) * (x - xs[lo])) / (xs[hi] - xs[lo]);
}

// Thermo worker provider. A new request supersedes the running one at once: the worker stops it at its next yield, and
// the old request resolves to null. A request may pass onPartial(path): the worker reports usable paths before the
// final one (path.refined says whether solidus and liquidus are sharp). Pure-element paths are not computed here.
function createWorkerProvider() {
  const worker = new Worker(new URL('../thermo/worker.js', import.meta.url), { type: 'module' });
  let current = null, seq = 0;
  worker.onmessage = (e) => {
    const { id, path, error, partial } = e.data || {};
    if (!current || id !== current.id) return;
    if (path === undefined && error === undefined) return;   // progress message
    const job = current;
    if (error) { current = null; job.reject(new Error(error)); return; }
    if (partial) { job.onPartial?.(path); return; }
    current = null;
    job.resolve(path);
  };
  worker.onerror = () => {
    const job = current;
    current = null;
    if (job) job.reject(new Error('the thermo worker stopped'));
  };
  function request(n, t1, suspend, onPartial = null) {
    if (current) current.resolve(null);   // superseded
    return new Promise((resolve, reject) => {
      const job = { id: ++seq, resolve, reject, onPartial };
      current = job;
      worker.postMessage({ id: job.id, n, T1: t1, suspend });
    });
  }
  // Metal is poured at 298.15 K, so a pour needs only the enthalpy of each pure element at that temperature.
  // That is precomputed (src/data/calphad/elementH298.json, scripts/calphad/element_h298.mjs): no path is computed for it.
  let h298 = {};
  return {
    request: (n, t1, suspend = ['GRAPHITE'], onPartial = null) => request(n, t1, suspend, onPartial),
    setElementH(table) { h298 = table || {}; },
    ensureElement() { return Promise.resolve(); },
    // J per gram of the element; pours are at 298.15 K, the only temperature the lab uses for them
    elementEnthalpy(el) { return h298[el] ?? 0; },
    dispose() { worker.terminate(); },
  };
}

function normaliseRecipes(list) {
  const arr = Array.isArray(list) ? list : Object.values(list || {});
  const out = [];
  arr.forEach((r, i) => {
    let comp = r.wt ?? r.composition ?? r.wtPct ?? r.comp ?? r.elements ?? {};
    if (Array.isArray(comp)) comp = Object.fromEntries(comp.map((c) => [c.el ?? c.element, c.wt ?? c.wtPct ?? c.value]));
    const wt = {};
    let ok = true;
    for (const [el, v] of Object.entries(comp)) {
      const sym = el.toUpperCase();
      if (!(v > 0)) continue;
      try { massOf(sym); } catch { ok = false; }
      wt[sym] = v;
    }
    if (ok && Object.keys(wt).length) out.push({ id: r.id ?? String(i), name: r.name ?? r.label ?? `Recipe ${i + 1}`, wt });
  });
  return out;
}

// Phases keep the identity the charge gave them (name|richest element); k is the copy number of the structure.
function normalisePct(obj) {
  const out = {};
  let sum = 0;
  for (const [el, v] of Object.entries(obj || {})) if (v > 0) { out[el] = v; sum += v; }
  for (const el of Object.keys(out)) out[el] = sum > 0 ? (out[el] / sum) * 100 : 0;
  return out;
}

function init() {
  const app = {
    charge: null, provider: null, recipes: [], pairs: {}, sources: [], describe: null, heated: false, graphite: false, boiled: new Set(),
    path: null, pathReq: 0, pathTimer: null, pathError: null, busy: false, notice: '', noticeUntil: 0,
    amount: 10, mode: 'power', holdTarget: 1000, holdI: 0, lastPowerW: 0,
    events: [], chargeLogSeen: 0, samples: [], lastSampleT: -1e9,
    selectedKey: null, pickedKey: null, everHeated: false, zone: 'surface', wasFrozen: false, lastTC: 25,
    sigs: {}, lastUi: 0, lastCharts: 0, lastMicro: '', lastPtKey: '', context: { multiLiquid: false },
    bench: null, atoms: null, micro: null, ro: null,
  };

  // ---------- shelf ----------
  const amountFor = (sym) => (sym === 'C' ? 1 : app.amount);
  function buildShelf() {
    const tiles = $('tiles');
    for (const g of GROUPS) {
      const h = document.createElement('h3');
      h.textContent = g.title;
      tiles.appendChild(h);
      const box = document.createElement('div');
      box.className = 'tiles';
      for (const sym of g.syms) {
        const e = LAB_ELEMENTS[sym];
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tile';
        b.dataset.sym = sym;
        b.style.setProperty('--c', e.colour);
        b.innerHTML = `<b>${titleCase(sym)}</b><small>${e.name}</small><i></i>`;
        b.addEventListener('click', () => pourEl(sym, amountFor(sym)));
        box.appendChild(b);
      }
      tiles.appendChild(box);
    }
    refreshTileLabels();
  }
  function refreshTileLabels() {
    for (const b of document.querySelectorAll('.tile')) {
      const sym = b.dataset.sym;
      b.title = `${nameOf(sym)}: pour ${amountFor(sym)} g`;
      b.querySelector('small').textContent = sym === 'C' ? `${nameOf(sym)}, 1 g` : nameOf(sym);
    }
  }
  function buildBaths() {
    for (const [k, label] of BATHS) {
      const o = document.createElement('option');
      o.value = k; o.textContent = label;
      $('bath').appendChild(o);
    }
  }

  // ---------- crucible contents ----------
  const grams = () => (app.charge ? app.charge.grams : {});
  const present = () => Object.entries(grams()).filter(([, g]) => g > 0.0001);
  const totalGrams = () => Object.values(grams()).reduce((a, g) => a + (g > 0 ? g : 0), 0);
  // moles per element for the path request: exactly the charge's own grams, so that the charge accepts the path
  function molesNow() {
    const n = {};
    for (const [el, g] of Object.entries(grams())) if (g > 0) n[el] = g / massOf(el);
    return n;
  }

  function renderContents() {
    const list = $('contents');
    const items = present().sort((a, b) => b[1] - a[1]);
    const total = items.reduce((a, [, g]) => a + g, 0);
    const sig = items.map(([el, g]) => `${el}:${g.toFixed(2)}`).join('|');
    if (sig === app.sigs.contents) return;
    app.sigs.contents = sig;
    list.textContent = '';
    for (const [el, g] of items) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="sw" style="background:${colourOf(el)}"></span><b>${titleCase(el)}</b>`
        + `<input type="number" min="0" step="0.1" value="${g.toFixed(1)}" aria-label="${escapeHtml(nameOf(el))} grams"> g`
        + `<span class="wt">${((g / total) * 100).toFixed(1)} wt%</span>`
        + `<button type="button" class="x" title="Remove">x</button>`;
      li.querySelector('input').addEventListener('change', (e) => setAmount(el, Math.max(0, Number(e.target.value) || 0)));
      li.querySelector('.x').addEventListener('click', () => setAmount(el, 0));
      list.appendChild(li);
    }
    $('contentsNote').textContent = items.length ? '' : 'Nothing in the crucible.';
    for (const b of document.querySelectorAll('.tile')) {
      const g = grams()[b.dataset.sym] ?? 0;
      b.querySelector('i').textContent = g > 0.0001 ? `${g.toFixed(g < 10 ? 1 : 0)} g` : '';
    }
  }

  function notify(text) {
    app.notice = text;
    app.noticeUntil = performance.now() + 6000;
  }

  // ---------- pours and the path ----------
  async function pourEl(el, g) {
    if (!app.charge || !(g > 0)) return;
    try {
      app.charge.pour(el, g, { TK: T_ROOM, liquid: false });
    } catch (e) { notify(`Pour not done: ${e.message}`); return; }
    app.bench.pour(el, g);
    app.heated = true;
    app.sigs.contents = '';
    schedulePath();
  }

  // set the grams of one element: more is a pour at room temperature, less takes metal out of the melt
  async function setAmount(el, want) {
    const have = grams()[el] ?? 0;
    const w = Math.round(want * 100) / 100;
    if (Math.abs(w - have) < 1e-9) return;
    if (w > have) { await pourEl(el, Math.round((w - have) * 100) / 100); return; }
    try {
      app.charge.setGrams(el, w);
      schedulePath();
    } catch (e) { notify(e.message); }
    app.sigs.contents = '';
  }

  async function addRecipe(recipe, mass) {
    const total = Object.values(recipe.wt).reduce((a, b) => a + b, 0);
    addEvent(`Added recipe ${recipe.name}, ${mass} g.`);
    for (const [el, w] of Object.entries(recipe.wt)) {
      const g = Math.round(((mass * w) / total) * 100) / 100;
      if (g > 0) await pourEl(el, g);
    }
  }

  function emptyCrucible() {
    if (!app.charge) return;
    app.charge.reset();
    app.path = null; app.pathError = null; app.pathPartial = false; app.quenchWanted = false;
    app.samples = []; app.lastSampleT = -1e9;
    app.holdI = 0;
    app.everHeated = false;
    app.bench.reset();
    app.wasFrozen = false;
    app.heated = false;
    app.boiled = new Set();
    app.sigs = {};
    addEvent('Crucible emptied.');
    app.busy = false;
  }

  function schedulePath() {
    app.busy = true;
    app.pathPartial = false;
    app.quenchWanted = false;
    clearTimeout(app.pathTimer);
    app.pathTimer = setTimeout(requestPath, DEBOUNCE_MS);
  }

  // A quench needs the sharp path: solidus and liquidus refined, or the final path. A quench asked for earlier waits.
  const quenchReady = () => !!app.path && (!app.pathPartial || !!app.path.refined) && !app.charge?.state().pending;

  async function requestPath() {
    const id = ++app.pathReq;
    const n = molesNow();
    if (!Object.keys(n).length) { app.busy = false; return; }
    // Each path (partial or final) for this composition goes to the charge; H is kept, so T follows H without a jump.
    const apply = (path, partial) => {
      if (id !== app.pathReq || !path) return;
      try {
        // the worker does not echo the composition; the charge checks it, so the page attaches the one it asked for
        app.charge.setPath(path.n ? path : { ...path, n });
      } catch (e) {
        app.pathError = String(e.message || e);
        return;
      }
      app.path = path; app.pathError = null; app.pathPartial = partial;
      app.context = contextOf(path.phases || []);
      app.pathView = path;
      app.sigs.phases = '';
      if (app.quenchWanted && quenchReady()) { app.quenchWanted = false; doQuench(); }
    };
    try {
      const final = await app.provider.request(n, undefined, app.graphite ? [] : ['GRAPHITE'], (p) => apply(p, true));
      if (final) apply(final, false);
    } catch (e) {
      if (id === app.pathReq && !String(e.message).includes('superseded')) app.pathError = String(e.message || e);
    }
    if (id === app.pathReq) app.busy = false;
  }

  // ---------- events ----------
  function addEvent(text) {
    const t = app.charge ? app.charge.state().t ?? 0 : 0;
    app.events.unshift({ t, text });
    if (app.events.length > 120) app.events.length = 120;
    app.sigs.log = '';
  }
  function syncChargeLog() {
    const log = app.charge?.log;
    if (!Array.isArray(log)) return;
    if (log.length < app.chargeLogSeen) app.chargeLogSeen = 0;
    for (let i = app.chargeLogSeen; i < log.length; i++) {
      const item = log[i];
      const text = typeof item === 'string' ? item : (item.text ?? item.msg ?? '');
      if (text) app.events.unshift({ t: item.t ?? 0, text });
    }
    app.chargeLogSeen = log.length;
    if (app.events.length > 120) app.events.length = 120;
  }
  function renderLog() {
    const sig = app.events.length + ':' + (app.events[0]?.text ?? '');
    if (sig === app.sigs.log) return;
    app.sigs.log = sig;
    const ol = $('log');
    ol.textContent = '';
    for (const ev of app.events.slice(0, 80)) {
      const li = document.createElement('li');
      const time = document.createElement('time');
      time.textContent = fmtTime(ev.t);
      li.appendChild(time);
      li.appendChild(document.createTextNode(ev.text));
      ol.appendChild(li);
    }
  }
  function fmtTime(s) {
    const m = Math.floor(s / 60), r = Math.floor(s % 60);
    return `${m}:${String(r).padStart(2, '0')}`;
  }

  // ---------- heating ----------
  function heatCapacityEstimate() {
    return Math.max(20, totalGrams() * 0.5);   // J/K, rough: 0.5 J/(g K)
  }
  function powerFor(TC, h) {
    if (app.mode === 'power') return Number($('power').value) * 1000;
    // feed-forward: the radiation loss at the target (the charge's own formula), divided by the coupling, plus a
    // proportional term. No integral term, so no windup; at the target the loss is balanced exactly.
    const SIGMA = 5.670374419e-8;
    const mKg = totalGrams() / 1000;
    const area = 0.01 * (mKg / 0.5) ** (2 / 3);
    const TKt = app.holdTarget + 273.15;
    const lossAtTarget = EMISSIVITY * SIGMA * area * (TKt ** 4 - 298.15 ** 4);
    const kp = heatCapacityEstimate() / 30;
    const err = app.holdTarget - TC;
    return clamp((lossAtTarget + kp * err) / COUPLING, 0, 8000);
  }

  function advance(dtReal) {
    const st = app.charge.state();
    app.lastTC = st.T - 273.15;
    if (totalGrams() <= 0 || st.pending) { app.lastPowerW = 0; return; }
    let simDt = dtReal * Number($('speed').value);
    let p = 0;
    while (simDt > 1e-9) {
      const h = Math.min(simDt, 0.25);
      p = powerFor(app.lastTC, h);
      app.charge.step(h, { powerW: p });
      app.lastTC = app.charge.state().T - 273.15;
      simDt -= h;
    }
    app.lastPowerW = p;
    if (p > 0) { app.heated = true; app.everHeated = true; }
  }

  // ---------- phase readout ----------
  // The phase list: one entry per phase, named and coloured by src/lab/phaseStyle.js (the same as the charts and the microscope).
  function listNow(phases, TC) {
    const styles = stylesOfList(phases, { ...app.context, TC });
    const lines = phaseLines(phases);
    return styles.map((s, i) => ({ ...lines[i], key: s.id, name: s.phase.name, label: s.name, short: s.short, colour: s.colour, k: 0 }));
  }
  function phaseLines(list) {
    return list.map((p) => {
      const wt = normalisePct(p.w ?? {});
      const label = p.display ?? p.label;
      const top = Object.entries(wt).sort((a, b) => b[1] - a[1]).slice(0, 4);
      return { ...p, label, wt, comp: top.map(([el, v]) => `${titleCase(el)} ${v.toFixed(v < 10 ? 1 : 0)}`).join(', ') };
    });
  }
  function mainKey(list) {
    let best = null;
    for (const p of list) if (!best || p.frac > best.frac) best = p;
    return best ? best.key : null;
  }

  function renderPhases(list) {
    const sig = list.map((p) => `${p.key}:${p.frac.toFixed(3)}:${p.comp}`).join('|') + '|' + app.selectedKey;
    if (sig === app.sigs.phases) return;
    app.sigs.phases = sig;
    const ul = $('phases');
    ul.textContent = '';
    const shown = list.filter((p) => p.frac >= 0.005);
    if (!shown.length) { ul.innerHTML = '<li class="note">Nothing melted or solid yet.</li>'; return; }
    const top = shown.slice(0, 6);
    for (const p of top) {
      const li = document.createElement('li');
      li.className = 'phase' + (p.key === app.selectedKey ? ' sel' : '');
      const colour = p.colour;
      li.innerHTML = `<div class="row"><span><span class="sw" style="background:${colour}"></span> <b>${escapeHtml(p.label || p.name)}</b></span><span>${pct(p.frac)}</span></div>`
        + `<div class="bar"><i style="width:${(p.frac * 100).toFixed(2)}%;background:${colour}"></i></div>`
        + `<div class="comp">${escapeHtml(p.comp || 'composition not given')} wt%</div>`;
      li.addEventListener('click', () => { app.pickedKey = p.key; app.selectedKey = p.key; app.sigs.phases = ''; });
      ul.appendChild(li);
    }
    // everything not listed above is one line, so the listed fractions always add up to 100 %
    const restFrac = list.filter((p) => !top.includes(p)).reduce((a, p) => a + p.frac, 0);
    if (restFrac > 0.0005) {
      const li = document.createElement('li');
      li.className = 'note';
      li.textContent = `other phases ${pct(restFrac)}`;
      ul.appendChild(li);
    }
  }

  // Pairs: one line naming the estimated pairs; the details open on click.
  function renderPairs() {
    const els = present().map(([el]) => el).sort();
    const rows = [];
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
      const a = els[i], b = els[j];
      const v = app.pairs[`${a}-${b}`] ?? app.pairs[`${b}-${a}`];
      const label = `${titleCase(a)}-${titleCase(b)}`;
      if (v === undefined) rows.push({ label, est: true, text: 'no entry in the database: estimated' });
      else if (v === 'estimated') rows.push({ label, est: true, text: 'no assessed data: estimated' });
      else {
        const src = app.sources.find((x) => x.id === v);
        rows.push({ label, est: false, text: `assessed (${src ? src.title : v})` });
      }
    }
    const sig = rows.map((r) => `${r.label}:${r.est}`).join('|');
    if (sig === app.sigs.pairs) return;
    app.sigs.pairs = sig;
    const ul = $('pairs');
    ul.textContent = '';
    if (!rows.length) { ul.innerHTML = '<li class="note">Add two or more metals to see their pairs.</li>'; return; }
    const est = rows.filter((r) => r.est);
    const li = document.createElement('li');
    if (!est.length) {
      li.className = 'pair';
      li.textContent = `All ${rows.length} pairs have an assessment.`;
      ul.appendChild(li);
      return;
    }
    const carbon = est.some((r) => /(^|-)C(-|$)/.test(r.label));
    const det = document.createElement('details');
    det.className = 'pairs-det';
    det.innerHTML = `<summary class="pair est">${est.length} of ${rows.length} pairs are estimated: ${est.map((r) => r.label).join(', ')}</summary>`
      + `<ul class="plain pair-list">${rows.map((r) => `<li class="${r.est ? 'pair est' : 'pair'}"><b>${escapeHtml(r.label)}</b>: ${escapeHtml(r.text)}</li>`).join('')}</ul>`
      + `<p class="note">${carbon ? 'Pairs with carbon are the least reliable. ' : ''}Estimates cannot predict compounds, so a phase that needs one (such as a carbide) will not appear from an estimated pair.</p>`;
    li.appendChild(det);
    ul.appendChild(li);
  }

  // A pure metal or a eutectic melts at one temperature, so the phases at T jump from solid to liquid. The enthalpy says how
  // far through that step the charge is: the atoms view uses it to show solid and liquid side by side.
  function meltingPlateau() {
    const path = app.path, h = app.charge?.H;
    if (!path?.H || h == null) return null;
    let i = 0;
    while (i < path.H.length - 2 && path.H[i + 1] <= h) i++;
    if (path.T[i + 1] - path.T[i] > 1.5) return null;
    const liquidIn = (list) => list.reduce((a, p) => a + (/^LIQUID/i.test(p.name) ? p.frac : 0), 0);
    const u = Math.min(1, Math.max(0, (h - path.H[i]) / (path.H[i + 1] - path.H[i])));
    const a = liquidIn(path.phases[i]), b = liquidIn(path.phases[i + 1]);
    if (b - a < 0.05) return null;
    const part = (list, w) => list.filter((p) => p.frac > 1e-6).map((p) => ({ name: p.name, label: p.label, frac: p.frac * w, x: p.x }));
    return { liquidFrac: a + u * (b - a), phases: [...part(path.phases[i], 1 - u), ...part(path.phases[i + 1], u)] };
  }

  function readout(now) {
    const st = app.charge.state();
    const TC = st.T - 273.15;
    const frozen = st.frozen;
    const liquidFrac = st.liquidFrac ?? 0;
    const list = listNow(st.phases || [], TC);
    const empty = totalGrams() <= 0;
    const stateWord = liquidFrac < 0.005 ? 'solid' : liquidFrac > 0.995 ? 'liquid' : 'part melted';

    $('tOut').textContent = empty ? '-' : `${TC.toFixed(0)} C (${st.T.toFixed(0)} K)`;
    $('stateOut').textContent = empty ? '-' : frozen ? `Quenched in ${BATHS.find(([k]) => k === frozen.bathKey)?.[1] ?? frozen.bathKey ?? ''}`
      : liquidFrac < 0.005 ? 'Solid' : liquidFrac > 0.995 ? 'Liquid' : `Part melted, ${pct(liquidFrac, 0)} liquid`;
    $('timeOut').textContent = fmtTime(st.t ?? 0);
    $('pwrOut').textContent = `${(app.lastPowerW / 1000).toFixed(1)} kW${app.mode === 'hold' ? ` (holding ${app.holdTarget} C)` : ''}`;
    $('massOut').textContent = `${totalGrams().toFixed(0)} g`;
    $('powerOut').textContent = `${Number($('power').value).toFixed(1)} kW`;

    // hardness and tempering, when the charge gives them (fields may be absent)
    const hv = st.hardness;
    $('hardRow').hidden = empty || !hv || hv.HV == null;
    if (!$('hardRow').hidden) {
      const hrc = hv.HRC ?? hrcFromHv(hv.HV);
      $('hardOut').textContent = `${hv.valid === false ? 'estimate: ' : ''}about ${Math.round(hv.HV)} HV${hrc != null ? ` (${Math.round(hrc)} HRC)` : ''}`;
    }
    const tp = st.temper;
    // the furnace clock: a quenched steel is tempered on the charge history, so say how fast that runs
    $('speedNote').hidden = empty || !(frozen && tp);
    $('speedNote').textContent = TEMPER_SPEED_NOTE;
    $('temperRow').hidden = empty || !tp || !tp.stage;
    if (!$('temperRow').hidden) $('temperOut').textContent = String(tp.stage);

    // status line: one plain sentence about what is in the crucible
    let text;
    if (empty) text = 'Pour something in.';
    else if (app.describe) text = app.describe(st);
    else text = `${present().map(([el, g]) => `${g.toFixed(g < 10 ? 1 : 0)} g ${nameOf(el)}`).join(', ')}.`;
    if (!empty && !frozen) text += ` ${TC.toFixed(0)} C, ${stateWord}.`;
    if (frozen) {
      const atBath = Math.abs(st.T - frozen.bathK) < 5;
      text += atBath ? ` Quenched: the charge is at the bath temperature (${TC.toFixed(0)} C) and holds the quenched structure.`
        : frozen.steel && TC >= 100 ? ` Quenched steel, being tempered at ${TC.toFixed(0)} C.`
        : ` Quenched structure, now at ${TC.toFixed(0)} C.`;
    }
    if (!empty && !frozen && app.mode === 'power' && Number($('power').value) === 0 && !app.everHeated) {
      text += ' The metal is cold. Turn up the power, or set a temperature and press Hold.';
    }
    if (app.pathPartial) text += ' Sharpening...';
    else if (app.busy) text += ' Working out this mixture...';
    if (app.pathError) text += ` Phases unavailable: ${app.pathError}`;
    if (app.notice && now < app.noticeUntil) text += ` ${app.notice}`;
    const status = $('status');
    status.textContent = text;
    status.classList.toggle('hint', empty);
    $('benchHint').classList.toggle('gone', !empty);

    $('quench').disabled = !(TC > 100 && !frozen && !empty);

    // boiling: the model keeps all metal in the crucible; the page says so once per element
    const boiling = present().filter(([el]) => BOILING_C[el] !== undefined && TC >= BOILING_C[el]).map(([el]) => el);
    for (const el of boiling) {
      if (app.boiled.has(el)) continue;
      app.boiled.add(el);
      addEvent(`${nameOf(el).toLowerCase()} boils at ${BOILING_C[el]} C: in a real furnace it would leave as vapour; this model keeps it`);
    }
    const notice = $('boilNotice');
    notice.hidden = boiling.length === 0;
    notice.textContent = boiling.map((el) => `${nameOf(el).toLowerCase()} boils at ${BOILING_C[el]} C: in a real furnace it would leave as vapour; this model keeps it`).join(' ');

    // the phase in view is the largest one, unless the user clicked a phase that still exists
    const mk = mainKey(list);
    app.selectedKey = list.some((p) => p.key === app.pickedKey) ? app.pickedKey : mk;
    renderPhases(list);
    renderPairs();
    syncChargeLog();
    renderLog();
    renderContents();
    renderCompBar();

    // atoms: the live simulation follows the bench; a clicked phase is shown on its own
    const picked = list.findIndex((p) => p.key === app.pickedKey);
    const plateau = frozen || st.pending ? null : meltingPlateau();
    // after a quench the atoms show the same zone of the bar as the microscope (surface or centre), unless a phase is clicked
    const zone = picked < 0 ? frozen?.zones?.[app.zone] ?? null : null;
    app.atoms.update({
      TK: st.T, liquidFrac: plateau?.liquidFrac ?? st.liquidFrac ?? 0, solidusK: app.path?.solidus ?? null, liquidusK: app.path?.liquidus ?? null,
      phases: plateau?.phases ?? zone ?? (st.phases || []).map((p, i) => ({ name: p.name, label: list[i]?.label ?? p.label, frac: p.frac, x: p.x })),
      selected: picked < 0 || plateau || zone ? null : picked, frozen, temper: st.temper ?? null,
    });

    // microscope
    const zoneList = frozen?.zones?.[app.zone];
    const micPhases = frozen && zoneList ? zoneList : (st.phases || []);
    const temperNow = st.temper && st.temper.fraction > 0 ? st.temper : null;
    const micKey = JSON.stringify([micPhases.map((p) => [p.name, Math.round(p.frac * 50)]), !!frozen, frozen ? app.zone : '', temperNow ? Math.round(temperNow.fraction * 100) : -1, app.context.multiLiquid]);
    if (micKey !== app.lastMicro) {
      app.lastMicro = micKey;
      const { legend, caption } = app.micro.draw({ phases: micPhases, quenched: !!frozen, temper: temperNow, context: app.context });
      $('microLegend').innerHTML = legend.filter((e) => e.frac >= 0.005).map((e) => `<span><i class="sw" style="background:${e.colour}"></i>${escapeHtml(e.name)} ${pct(e.frac, 0)}</span>`).join('');
      $('microCaption').textContent = caption + (frozen ? ` (${app.zone === 'center' ? 'centre' : app.zone})` : '');
    }
    $('zoneRow').hidden = !frozen;

    // charts, about six times a second
    if (now - app.lastCharts > 160) {
      app.lastCharts = now;
      drawCharts(TC);
    }

    $('quenchPanel').hidden = !frozen;
    if (frozen) renderQuench(frozen);
  }

  function drawCharts(TC) {
    const liqC = app.path?.liquidus != null ? app.path.liquidus - 273.15 : null;
    const solC = app.path?.solidus != null ? app.path.solidus - 273.15 : null;
    drawTimeChart($('tt'), { samples: app.samples, liquidusC: liqC, solidusC: solC });
    const legend = drawPhasesVsT($('pt'), app.pathView ?? null, TC, app.context);
    const ptKey = legend.map((l) => `${l.id}|${l.name}`).join('|');
    if (ptKey !== app.lastPtKey) {
      app.lastPtKey = ptKey;
      $('ptLegend').innerHTML = legend.map((l) => `<span><i class="sw" style="background:${l.colour}"></i>${escapeHtml(l.name)}</span>`).join('');
    }
  }

  let quenchShownKey = '';
  function renderQuench(frozen) {
    const key = `${frozen.bathKey}|${frozen.diameter_mm}|${frozen.t?.length}`;
    if (key === quenchShownKey) return;
    quenchShownKey = key;
    // the cooling curves from the quench are in kelvin: the page shows C everywhere
    const toC = (a) => (Array.isArray(a) ? a.map((T) => T - 273.15) : a);
    drawQuenchCurves($('qChart'), { ...frozen, surface: toC(frozen.surface), mid: toC(frozen.mid), center: toC(frozen.center) });
    const lines = (frozen.positions ?? []).map((p) => {
      const prod = (p.products ?? []).filter((q) => (q.frac ?? 0) >= 0.005);
      const shown = prod.slice(0, 6).map((q) => `${styleOf(q, app.context).name} ${pct(q.frac ?? 0, 1)}`);
      if (prod.length > 6) shown.push(`and ${prod.length - 6} more`);
      return `${p.name} (${Number(p.r).toFixed(1)} mm from the axis): ${shown.join(', ') || 'none'}`;
    });
    $('qProducts').innerHTML = lines.map((t) => `<li>${escapeHtml(t)}</li>`).join('') || '<li>No product list.</li>';
    const warn = [...(frozen.warnings ?? [])];
    if (frozen.hardnessNote) warn.push(frozen.hardnessNote);
    $('qWarn').innerHTML = warn.map((t) => `<li class="warn">${escapeHtml(t)}</li>`).join('');
  }

  function doQuench() {
    if (!app.charge) return;
    if (!quenchReady()) {
      // the path is still being sharpened: the quench runs when it is
      app.quenchWanted = true;
      notify('Quench waits until the phase path is sharp.');
      return;
    }
    const bath = $('bath').value, diameter_mm = Number($('dia').value);
    app.mode = 'power'; $('power').value = '0';
    try {
      app.charge.quench({ bath, diameter_mm });
      app.heated = false;
    } catch (e) { notify(`Quench refused: ${e.message}`); }
  }

  // ---------- frame loop ----------
  let last = performance.now();
  function frame(now) {
    const dtReal = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (app.charge) {
      advance(dtReal);
      const st = app.charge.state();
      const fz = st.frozen;
      const justQuenched = !!fz && !app.wasFrozen;
      if (fz && !app.wasFrozen) {
        const bathKey = fz.bathKey ?? $('bath').value;
        app.bench.quench({ TC0: app.lastTC, diameterMm: fz.diameter_mm ?? Number($('dia').value), bathKey: bathKey.startsWith('air') ? 'air' : bathKey });
        app.wasFrozen = true;
        app.sigs.contents = '';
      } else if (!fz && app.wasFrozen) {
        app.wasFrozen = false;
        addEvent('The bar is back in the crucible: the structure is no longer kept.');
      }
      const TC = st.T - 273.15;
      const t = st.t ?? 0;
      // the curve runs on through a quench and tempering; the quench itself takes no furnace time, so it gets its own point
      if (totalGrams() > 0 && (t - app.lastSampleT >= 0.5 || justQuenched)) {
        app.lastSampleT = t;
        const list = listNow(st.phases || [], TC);
        const main = mainKey(list) ?? '';
        app.samples.push({ t, TC, liq: st.liquidFrac ?? 0, main });
        if (app.samples.length > 4000) app.samples = app.samples.filter((_, i) => i % 2 === 0);
      }
      const liquids = (st.phases || []).filter((p) => /^LIQUID/i.test(p.name))
        .map((p) => ({ key: p.key ?? p.name, label: p.display || p.label || 'liquid', density: densityOfPhase(p), frac: p.frac, w: p.w, x: p.x }));
      app.bench.update({
        TC, liquidFrac: st.liquidFrac ?? 0, liquids, elements: elementsNow(), amount: totalGrams(),
        power_kW: app.lastPowerW / 1000, dt: dtReal, barParked: !!fz && !app.heated, frozen: fz,
      });
      placeLayerLabels();
      if (now - app.lastUi > 120) {
        app.lastUi = now;
        readout(now);
      }
    }
    app.bench.render();
    app.atoms.render();
    requestAnimationFrame(frame);
  }

  const densityOfPhase = (p) => {
    const w = normalisePct(p.w ?? {});
    const inv = Object.entries(w).reduce((a, [el, v]) => a + v / 100 / densityOf(el), 0);
    return inv > 0 ? 1 / inv : 1;
  };

  // composition by mass as one bar under the controls
  function renderCompBar() {
    const items = present().sort((a, b) => b[1] - a[1]);
    const total = items.reduce((a, [, g]) => a + g, 0);
    const sig = items.map(([el, g]) => `${el}${g.toFixed(1)}`).join('|');
    if (sig === app.sigs.comp) return;
    app.sigs.comp = sig;
    const bar = $('compBar');
    bar.textContent = '';
    if (!total) { bar.innerHTML = '<span style="color:#8a94a6;background:none;padding:0 8px">Composition appears here.</span>'; return; }
    for (const [el, g] of items) {
      const sp = document.createElement('span');
      sp.style.flex = `${g / total} 0 0`;
      sp.style.background = colourOf(el);
      sp.title = `${nameOf(el)} ${((g / total) * 100).toFixed(1)} wt%`;
      sp.textContent = g / total > 0.06 ? `${titleCase(el)} ${((g / total) * 100).toFixed(0)}%` : '';
      bar.appendChild(sp);
    }
  }

  // element fractions by mass, for the lumps in the crucible
  function elementsNow() {
    const items = present();
    const total = items.reduce((a, [, g]) => a + g, 0) || 1;
    return items.map(([el, g]) => ({ el, colour: colourOf(el), frac: g / total })).sort((a, b) => b.frac - a.frac);
  }

  // the two liquid layers are labelled on the bench
  function placeLayerLabels() {
    const lp = app.bench.layerLabelPositions();
    for (let i = 0; i < 2; i++) {
      const el = $('lbl' + i);
      const p = lp.find((q) => q.i === i);
      el.hidden = !p;
      if (p) { el.textContent = p.text; el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`; }
    }
  }

  // ---------- controls ----------
  function bindControls() {
    for (const b of document.querySelectorAll('.amount button')) {
      b.addEventListener('click', () => {
        app.amount = Number(b.dataset.g);
        for (const o of document.querySelectorAll('.amount button')) o.classList.toggle('on', o === b);
        refreshTileLabels();
      });
    }
    $('power').addEventListener('input', () => { app.mode = 'power'; $('powerOut').textContent = `${Number($('power').value).toFixed(1)} kW`; });
    $('off').addEventListener('click', () => { app.mode = 'power'; $('power').value = '0'; addEvent('Electrode off.'); });
    $('hold').addEventListener('click', () => {
      app.holdTarget = clamp(Number($('holdT').value) || 1000, 25, 3000);
      app.mode = 'hold'; app.holdI = 0;
      addEvent(`Holding at ${app.holdTarget} C.`);
    });
    $('speed').addEventListener('input', () => { $('speedOut').textContent = `${$('speed').value}x`; });
    $('dia').addEventListener('input', () => { $('diaOut').textContent = `${$('dia').value} mm`; });
    $('quench').addEventListener('click', doQuench);
    $('graphite').addEventListener('change', () => { app.graphite = $('graphite').checked; app.sigs.phases = ''; schedulePath(); });
    $('empty').addEventListener('click', emptyCrucible);
    $('recipeAdd').addEventListener('click', () => {
      const recipe = app.recipes[Number($('recipeSel').value)];
      const mass = clamp(Number($('recipeMass').value) || 200, 1, 100000);
      if (recipe) addRecipe(recipe, mass);
    });
    for (const b of document.querySelectorAll('[data-zone]')) {
      b.addEventListener('click', () => {
        app.zone = b.dataset.zone;
        for (const o of document.querySelectorAll('[data-zone]')) o.classList.toggle('on', o === b);
        app.lastMicro = '';
      });
    }
    document.addEventListener('click', (e) => {
      const b = e.target.closest('button.how');
      if (!b) return;
      const h = HOW[b.dataset.how];
      if (!h) return;
      $('howTitle').textContent = h[0];
      $('howBody').textContent = h[1];
      $('how').showModal();
    });
    $('speedOut').textContent = `${$('speed').value}x`;
    $('diaOut').textContent = `${$('dia').value} mm`;
    $('holdT').addEventListener('change', () => { app.holdTarget = clamp(Number($('holdT').value) || 1000, 25, 3000); });
  }

  function setError(e) {
    $('status').textContent = `Error: ${e && e.message ? e.message : e}`;
    $('status').classList.remove('hint');
    console.error(e);
  }

  // ---------- load ----------
  async function loadReal() {
    const mod = await import('./charge.js');
    app.provider = createWorkerProvider();
    app.charge = mod.createCharge({ elementEnthalpy: (el, TK) => app.provider.elementEnthalpy(el, TK) });
    try {
      const hr = await fetch(new URL('../data/calphad/elementH298.json', import.meta.url));
      if (!hr.ok) throw new Error(`HTTP ${hr.status}`);
      app.provider.setElementH((await hr.json()).values);
    } catch (e) {
      notify('Element enthalpies not loaded: pours are at zero enthalpy.');
    }
    app.describe = mod.describe;
    try {
      const rm = await import('./recipes.js');
      app.recipes = normaliseRecipes(rm.RECIPES ?? rm.recipes ?? rm.default ?? []);
    } catch (e) {
      $('recipeNote').textContent = 'Recipes are not available yet.';
    }
    try {
      const res = await fetch(new URL('../data/calphad/thermo.json', import.meta.url));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      app.pairs = json.pairs || {};
      app.sources = json.sources || [];
    } catch (e) {
      $('contentsNote').textContent = 'Pair data not loaded: pairs are shown as unknown.';
    }
  }

  function loadMock() {
    $('mockBadge').hidden = false;
    app.provider = createMockPathProvider();
    app.charge = createMockCharge();
    app.describe = () => app.charge.describe();
    app.recipes = normaliseRecipes(MOCK_RECIPES);
    app.pairs = MOCK_PAIRS.pairs;
    app.sources = MOCK_PAIRS.sources;
  }

  async function start() {
    buildShelf(); buildBaths(); bindControls();
    app.bench = createBenchScene($('bench'));
    app.atoms = createLiveAtoms($('atoms'));
    app.micro = createMicroscope($('micro'));
    try {
      if (MOCK) loadMock(); else await loadReal();
    } catch (e) {
      setError(new Error(`the charge module is not in place yet (${e.message}). Open this page with ?mock=1 to try the layout.`));
      return;
    }
    const sel = $('recipeSel');
    sel.innerHTML = app.recipes.map((r, i) => `<option value="${i}">${escapeHtml(r.name)}</option>`).join('');
    if (!app.recipes.length) { sel.disabled = true; $('recipeAdd').disabled = true; }
    app.ro = new ResizeObserver(() => { app.lastCharts = 0; app.lastMicro = ''; app.bench.resize(); app.atoms.resize(); });
    for (const id of ['tt', 'pt', 'micro']) app.ro.observe($(id));
    $('status').textContent = 'Pour something in.';
    requestAnimationFrame(frame);
    window.addEventListener('pagehide', () => {
      app.bench.dispose(); app.atoms.dispose(); app.ro?.disconnect(); app.provider?.dispose?.();
    });
  }

  start().catch(setError);
}

init();
