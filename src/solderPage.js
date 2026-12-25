// Sn-Pb bench page: drives the eutectic bench model and draws the cooling curve.
import { SNPB_MATERIAL, enthalpyFromT, temperatureFromEnthalpy, step, DEFAULTS_SNPB, liquidFractionFromEnthalpy } from './model/eutecticBench.js';
import { SYSTEMS } from './data/systems.js';
import { eutecticState } from './model/eutectic.js';

const $ = (id) => document.getElementById(id);
const sys = SYSTEMS.SnPb;
let x = Number($('x').value);
let state = { t: 0, H: enthalpyFromT(SNPB_MATERIAL, 25, x), x };
const hist = [];
const canvas = $('curve');

function reset() { x = Number($('x').value); state = { t: 0, H: enthalpyFromT(SNPB_MATERIAL, 25, x), x }; hist.length = 0; }

function draw() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0b0f16'; ctx.fillRect(0, 0, w, h);
  const T0 = 25, T1 = 350, pad = 46;
  const tMax = Math.max(60, state.t);
  const py = (T) => h - pad - (T - T0) / (T1 - T0) * (h - 2 * pad);
  const px = (t) => pad + (t / tMax) * (w - pad - 12);
  ctx.strokeStyle = '#1f2633'; ctx.fillStyle = '#8a94a6'; ctx.font = '11px system-ui,sans-serif';
  for (let T = 50; T <= 350; T += 50) { ctx.beginPath(); ctx.moveTo(pad, py(T)); ctx.lineTo(w - 12, py(T)); ctx.stroke(); ctx.fillText(String(T), 8, py(T) + 4); }
  // eutectic reference line
  ctx.strokeStyle = 'rgba(111,179,255,0.6)'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(pad, py(sys.eutectic.TE)); ctx.lineTo(w - 12, py(sys.eutectic.TE)); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#9fc7ff'; ctx.fillText(`${sys.eutectic.TE} C eutectic (NIST calc 182.2)`, pad + 6, py(sys.eutectic.TE) - 5);
  ctx.strokeStyle = '#ff8c50'; ctx.lineWidth = 1.8; ctx.beginPath();
  hist.forEach((s, i) => (i ? ctx.lineTo(px(s.t), py(s.T)) : ctx.moveTo(px(s.t), py(s.T))));
  ctx.stroke(); ctx.lineWidth = 1;
}

function frame(now) {
  const dt = Math.min(0.1, (now - (frame.last ?? now)) / 1000); frame.last = now;
  const sim = Number($('s').value) * dt, P = Number($('p').value);
  const n = Math.min(400, Math.ceil(sim / 0.05));
  for (let i = 0; i < n; i++) state = step(SNPB_MATERIAL, state, P, 0.05, DEFAULTS_SNPB);
  const T = temperatureFromEnthalpy(SNPB_MATERIAL, state.H, x);
  hist.push({ t: state.t, T }); if (hist.length > 6000) hist.shift();
  // Liquid from the enthalpy (correct on the latent plateau); the region label from the lever-rule model.
  const st = eutecticState(sys, x, T);
  const liq = liquidFractionFromEnthalpy(SNPB_MATERIAL, state.H, x);
  $('T').textContent = `${T.toFixed(1)} C`;
  // On the latent plateau the lever-rule region label is ambiguous; say what is happening.
  const onPlateau = liq > 0 && liq < 1;
  $('reg').textContent = onPlateau ? 'eutectic arrest: liquid + alpha + beta' : st.region;
  $('liq').textContent = `${(liq * 100).toFixed(1)} %`;
  $('t').textContent = `${Math.floor(state.t / 60)}:${String(Math.floor(state.t % 60)).padStart(2, '0')}`;
  draw();
  requestAnimationFrame(frame);
}

$('x').addEventListener('input', () => { $('xOut').textContent = `${Number($('x').value).toFixed(1)} wt% Sn`; });
$('p').addEventListener('input', () => { $('pOut').textContent = `${Number($('p').value).toFixed(2)} kW`; });
$('s').addEventListener('input', () => { $('sOut').textContent = `${$('s').value} s/s`; });
$('reset').addEventListener('click', reset);
$('xOut').textContent = `${Number($('x').value).toFixed(1)} wt% Sn`;
$('pOut').textContent = `${Number($('p').value).toFixed(2)} kW`;
$('sOut').textContent = `${$('s').value} s/s`;
requestAnimationFrame(frame);
