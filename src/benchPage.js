// Generic metal bench page: pure metals, Sn-Pb and Al-Si from src/model/eutecticBench.js.
import {
  SNPB_MATERIAL, ALSI_MATERIAL, pureMaterial, PURE_SYMBOLS,
  enthalpyFromT, temperatureFromEnthalpy, step, DEFAULTS_SNPB, liquidFractionFromEnthalpy,
} from './model/eutecticBench.js';
import { SYSTEMS } from './data/systems.js';

const $ = (id) => document.getElementById(id);
const MATERIALS = {};
for (const s of PURE_SYMBOLS) MATERIALS[s] = { mat: pureMaterial(s), x0: 0, alloy: false };
MATERIALS['Sn-Pb'] = { mat: SNPB_MATERIAL, x0: 61.9, alloy: true, unit: 'wt% Sn' };
MATERIALS['Al-Si'] = { mat: ALSI_MATERIAL, x0: 12.6, alloy: true, unit: 'wt% Si', xMax: 30 };

const sel = $('mat');
for (const k of Object.keys(MATERIALS)) {
  const o = document.createElement('option'); o.value = k; o.textContent = MATERIALS[k].alloy ? k : `${k}  (${MATERIALS[k].mat.name})`; sel.appendChild(o);
}
sel.value = 'Sn-Pb';

let cur, x, state; const hist = []; const canvas = $('curve');

// Liquid-state upper temperature for the plot, and a power range that can reach it.
function topC(m, xx) {
  if (m.kind === 'pure') return m.TmC + 150;
  const sys = SYSTEMS[m.system];
  return Math.max(sys.eutectic.TmA, sys.eutectic.TmB) + 100;
}
function powerMax(m, xx) {
  // Electrode power that balances radiation at the plot ceiling, with margin, rounded to 0.05 kW.
  const T = topC(m, xx) + 273.15, p = DEFAULTS_SNPB;
  const rad = p.emissivity * 5.670374419e-8 * p.area_m2 * (T ** 4 - p.wallT_K ** 4);
  return Math.max(0.1, Math.ceil((rad / p.coupling / 1000) * 1.6 * 20) / 20);
}

function load() {
  cur = MATERIALS[sel.value];
  const sys = cur.mat.kind === 'eutectic' ? SYSTEMS[cur.mat.system] : null;
  $('xrow').style.display = cur.alloy ? 'block' : 'none';
  if (cur.alloy) { $('x').max = cur.xMax ?? 100; $('x').value = cur.x0; $('xOut').textContent = `${Number($('x').value).toFixed(1)} ${cur.unit}`; }
  x = cur.alloy ? Number($('x').value) : 0;
  const pm = powerMax(cur.mat, x);
  $('p').max = pm; $('p').step = pm > 2 ? 0.05 : 0.01; $('p').value = Math.min(pm * 0.4, pm);
  $('pOut').textContent = `${Number($('p').value).toFixed(2)} kW`;
  $('status').textContent = `Inputs: ${cur.mat.status}.${cur.mat.kind === 'eutectic' ? ' Eutectic matches NIST/Princeton invariants; cooling shape not validated.' : ''}`;
  reset();
}
function reset() {
  x = cur.alloy ? Number($('x').value) : 0;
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
  const ref = cur.mat.kind === 'pure' ? cur.mat.TmC : SYSTEMS[cur.mat.system].eutectic.TE;
  ctx.strokeStyle = 'rgba(111,179,255,0.6)'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(pad, py(ref)); ctx.lineTo(w - 12, py(ref)); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#9fc7ff'; ctx.fillText(`${ref.toFixed(1)} C ${cur.mat.kind === 'pure' ? 'melting point' : 'eutectic'}`, pad + 6, py(ref) - 5);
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
  requestAnimationFrame(frame);
}

sel.addEventListener('change', load);
$('x').addEventListener('input', () => { $('xOut').textContent = `${Number($('x').value).toFixed(1)} ${cur.unit}`; });
$('p').addEventListener('input', () => { $('pOut').textContent = `${Number($('p').value).toFixed(2)} kW`; });
$('s').addEventListener('input', () => { $('sOut').textContent = `${$('s').value} s/s`; });
$('reset').addEventListener('click', reset);
$('sOut').textContent = `${$('s').value} s/s`;
load();
requestAnimationFrame(frame);
