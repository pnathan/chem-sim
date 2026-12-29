// Shared palette and element table for the metal lab, plus its plain 2D charts.
// Charts take plain units: temperatures in C, time in s, fractions 0..1. No thermodynamics here.
import { ELEMENTS } from '../data/elements.js';

export const GROUPS = [
  { id: 'base', title: 'Base metals', syms: ['FE', 'CU', 'AL', 'NI', 'ZN', 'SN', 'PB', 'MG', 'TI', 'CO'] },
  { id: 'alloying', title: 'Alloying', syms: ['C', 'MN', 'CR', 'SI', 'MO', 'V', 'W', 'NB', 'ZR'] },
  { id: 'precious', title: 'Precious and low melting', syms: ['AG', 'BI', 'SB'] },
];

const COLOUR = {
  FE: '#8aa4c8', CU: '#c97a3c', AL: '#cfd8e3', NI: '#a7cc8f', ZN: '#9fb4cc', SN: '#dfe3ea', PB: '#7d8496',
  MG: '#b8e6a0', TI: '#b9b2c8', CO: '#4f86c6', C: '#5b5f6b', MN: '#c08fd6', CR: '#7fd6dc', SI: '#ecd58a',
  MO: '#8190f2', V: '#e0839f', W: '#70737e', NB: '#b9e06a', ZR: '#d6d9b8', AG: '#f2f5fa', BI: '#e7a6dc', SB: '#b8d6a6',
};

// Niobium is not in src/data/elements.js; its values are recalled standard values (IUPAC mass, CRC melting point).
const EXTRA = {
  NB: { name: 'Niobium', mass_u: 92.906, Tm_K: 2750, rtStructure: 'bcc' },
  C: { name: 'Carbon', mass_u: 12.011, Tm_K: 3900, rtStructure: 'graphite' },
};

// Element record for a symbol such as 'FE': name, mass (g/mol), melting point (K), structure.
export function elementRecord(sym) {
  if (EXTRA[sym]) return EXTRA[sym];
  const e = ELEMENTS[sym[0] + sym.slice(1).toLowerCase()];
  return { name: e.name, mass_u: e.mass_u, Tm_K: e.Tm_K, rtStructure: e.rtStructure };
}

export const LAB_ELEMENTS = {};
for (const g of GROUPS) for (const s of g.syms) {
  const r = elementRecord(s);
  LAB_ELEMENTS[s] = { sym: s, name: r.name, mass: r.mass_u, colour: COLOUR[s], group: g.id };
}
export const ELEMENT_COLOUR = Object.fromEntries(Object.entries(LAB_ELEMENTS).map(([s, e]) => [s, e.colour]));

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Colour of a phase by its solver name. Two liquids share the name LIQUID; k separates them.
// Boiling points at 1 atm, C (recalled values). The model keeps all metal in the crucible; the page says when a metal boils.
export const BOILING_C = { ZN: 907, MG: 1090, PB: 1749, BI: 1564, SB: 1587, MN: 2061, AG: 2162, CU: 2562, SN: 2602, AL: 2470 };

// A second copy of a phase gets a distinguishable shade of the same colour (lighter for odd copies, darker for even).
function shadeHex(hex, k) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const [r, g, b] = hexToRgb(hex);
  const t = k % 2 ? 255 : 0, f = k % 2 ? 0.4 : 0.35;
  const m = (c) => Math.round(c + (t - c) * f);
  return `#${[m(r), m(g), m(b)].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

// Colour of a phase by its name, its copy number k and its richest element (the second part of its key). Muted
// metallographic tones: light greys and tans for the matrix phases, one accent per second phase.
// The richest element of a phase, from its key (name|richest element[#copy]).
export function richOfKey(p) { return String(p?.key ?? '').split('|')[1]?.replace(/#.*$/, '') ?? ''; }

export function phaseColour(name = '', k = 0, rich = '') {
  const base = phaseColourBase(name, k, rich);
  return k && !String(name).toUpperCase().startsWith('LIQUID') ? shadeHex(base, k) : base;
}

// Element tint for a phase rich in an element with no phase colour of its own: the element colour, greyed.
function tint(el) {
  const hex = ELEMENT_TINT[el] ?? '#9aa0aa';
  return hex;
}
const ELEMENT_TINT = { CU: '#c98a4e', PB: '#8c93a2', SN: '#c3c8d0', ZN: '#a9b68c', AL: '#b9c9d8', NI: '#b3b59c', AG: '#d0d4da', SI: '#a9a79a', MG: '#b8c4a8', SB: '#8f8a9e', BI: '#a68fa3' };

function phaseColourBase(name = '', k = 0, rich = '') {
  const n = String(name).toUpperCase();
  if (n.startsWith('LIQUID')) return ['#d98a5a', '#e9b58e', '#b76a48'][k % 3];
  if (/RETAINED/.test(n)) return '#d8cfbb';
  if (/MARTENS|MART/.test(n)) return '#7a7468';
  if (/PEARL/.test(n)) return '#8f7a5a';
  if (/BAINIT/.test(n)) return '#86786a';
  if (/FERRIT/.test(n)) return '#e2d6b5';
  if (/GRAPH/.test(n)) return '#2e3238';
  if (/M7C3|M3C|M23|M6C|CARBIDE/.test(n)) return '#9b8fb0';
  if (/CEMENT|FE3C/.test(n)) return '#e4c46a';
  if (n.startsWith('FCC') || n.startsWith('BCC') || n.startsWith('HCP')) {
    if (!rich || rich === 'FE') return n.startsWith('FCC') ? '#cdd5de' : n.startsWith('BCC') ? '#e2d6b5' : '#b7a6cf';
    return tint(rich);
  }
  return tint(rich);
}

const BG = '#0b0f16', GRID = '#1f2633', TXT = '#8a94a6';

// Sizes the canvas backing store to its CSS box (device pixel ratio capped at 2). Returns the 2D context and CSS size.
export function fitCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(10, canvas.clientWidth), h = Math.max(10, canvas.clientHeight);
  const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
  if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function niceStep(span, targets) {
  return targets.find((s) => span / s <= 8) ?? targets[targets.length - 1];
}

function message(canvas, text) {
  const { ctx, w, h } = fitCanvas(canvas);
  ctx.fillStyle = BG; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = TXT; ctx.font = '13px system-ui,sans-serif';
  ctx.fillText(text, 12, h / 2);
}

// Temperature (C) against time (s), with the liquid fraction on the right axis and a strip of the main phase along the bottom.
// samples: [{ t, TC, liq, main }] ; liquidusC / solidusC: optional horizontal guide lines in C.
export function drawTimeChart(canvas, { samples = [], liquidusC = null, solidusC = null } = {}) {
  if (samples.length < 2) { message(canvas, 'Heat the crucible to see its curve.'); return; }
  const { ctx, w, h } = fitCanvas(canvas);
  ctx.fillStyle = BG; ctx.fillRect(0, 0, w, h);
  const pl = 46, pr = 40, pt = 10, pb = 30, strip = 7;
  const tEnd = Math.max(30, samples[samples.length - 1].t);
  let Tmax = 100;
  for (const s of samples) if (s.TC > Tmax) Tmax = s.TC;
  if (liquidusC) Tmax = Math.max(Tmax, liquidusC + 50);
  Tmax *= 1.05;
  const px = (t) => pl + (t / tEnd) * (w - pl - pr);
  const py = (T) => h - pb - (T / Tmax) * (h - pb - pt);

  ctx.strokeStyle = GRID; ctx.fillStyle = TXT; ctx.font = '11px system-ui,sans-serif';
  const stepT = Tmax >= 800 ? 200 : 100;
  for (let T = 0; T <= Tmax; T += stepT) {
    ctx.beginPath(); ctx.moveTo(pl, py(T)); ctx.lineTo(w - pr, py(T)); ctx.stroke();
    ctx.textAlign = 'right'; ctx.fillText(String(T), pl - 6, py(T) + 4);
  }
  for (const frac of [0, 0.5, 1]) {
    ctx.textAlign = 'left'; ctx.fillText(`${Math.round(frac * 100)}%`, w - pr + 6, py(frac * Tmax) + 4);
  }
  const stepS = niceStep(tEnd, [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]);
  ctx.textAlign = 'center';
  for (let t = 0; t <= tEnd + 1e-9; t += stepS) ctx.fillText(String(Number(t.toFixed(1))), px(t), h - pb + 14);
  ctx.textAlign = 'left';
  ctx.fillText('time, s', w - pr - 44, h - 6);

  ctx.setLineDash([4, 4]); ctx.strokeStyle = '#4a5568';
  for (const T of [liquidusC, solidusC]) {
    if (T == null) continue;
    ctx.beginPath(); ctx.moveTo(pl, py(T)); ctx.lineTo(w - pr, py(T)); ctx.stroke();
  }
  ctx.setLineDash([]);

  // phase strip: runs of the same main phase drawn as one band (a continuous strip, no gaps)
  let run = 0;
  for (let i = 1; i <= samples.length; i++) {
    if (i < samples.length && samples[i].main === samples[run].main) continue;
    const x0 = px(samples[run].t), x1 = px(samples[Math.min(i, samples.length - 1)].t);
    ctx.fillStyle = phaseColour(samples[run].main);
    ctx.fillRect(x0, h - pb - strip, Math.max(1, x1 - x0 + 0.5), strip);
    run = i;
  }
  // liquid fraction (dashed, right axis)
  ctx.strokeStyle = '#7fd0ff'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1.2; ctx.beginPath();
  samples.forEach((s, i) => { const y = h - pb - strip - 4 - s.liq * (h - pb - pt - strip - 8); if (i) ctx.lineTo(px(s.t), y); else ctx.moveTo(px(s.t), y); });
  ctx.stroke(); ctx.setLineDash([]);
  // temperature
  ctx.strokeStyle = '#ff8c50'; ctx.lineWidth = 1.8; ctx.beginPath();
  samples.forEach((s, i) => { if (i) ctx.lineTo(px(s.t), py(s.TC)); else ctx.moveTo(px(s.t), py(s.TC)); });
  ctx.stroke(); ctx.lineWidth = 1;
}

// Phases against temperature for one charge: stacked fractions from the path, with a cursor at the current temperature.
// Returns the legend: [{ key, name, label, colour }].
export function drawPhasesVsT(canvas, path, TC) {
  if (!path || !path.T || path.T.length < 2) { message(canvas, 'Working out this mixture...'); return []; }
  const { ctx, w, h } = fitCanvas(canvas);
  ctx.fillStyle = BG; ctx.fillRect(0, 0, w, h);
  const pl = 44, pr = 12, pt = 10, pb = 30;
  const Tc = path.T.map((T) => T - 273.15);
  const liqC = path.liquidus != null ? path.liquidus - 273.15 : Tc[Tc.length - 1];
  const x0 = 25, x1 = Math.min(Tc[Tc.length - 1], Math.max(TC + 80, liqC + 200, 900));
  const px = (T) => pl + ((T - x0) / (x1 - x0)) * (w - pl - pr);
  const py = (f) => h - pb - f * (h - pb - pt);

  // stable keys: a name, with #n for the n-th repeat of that name within one temperature
  const keys = [], info = {};
  const rows = path.phases.map((list) => {
    const seen = {};
    return list.map((p) => {
      const k = seen[p.name] = (seen[p.name] ?? -1) + 1;
      const key = k ? `${p.name}#${k}` : p.name;
      if (!info[key]) { keys.push(key); info[key] = { key, name: p.name, label: (p.label || p.name) + (k ? ' (second)' : ''), colour: phaseColour(p.name, k, richOfKey(p)) }; }
      return { key, frac: p.frac };
    });
  });

  ctx.strokeStyle = GRID; ctx.fillStyle = TXT; ctx.font = '11px system-ui,sans-serif';
  for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    ctx.beginPath(); ctx.moveTo(pl, py(f)); ctx.lineTo(w - pr, py(f)); ctx.stroke();
    ctx.textAlign = 'right'; ctx.fillText(`${Math.round(f * 100)}%`, pl - 6, py(f) + 4);
  }
  const stepC = (x1 - x0) >= 1000 ? 200 : 100;
  ctx.textAlign = 'center';
  for (let T = Math.ceil(x0 / stepC) * stepC; T <= x1; T += stepC) ctx.fillText(String(T), px(T), h - pb + 14);

  const idx = Tc.map((T, i) => i).filter((i) => Tc[i] >= x0 && Tc[i] <= x1);
  const cum = new Array(idx.length).fill(0);
  for (const key of keys) {
    const tops = idx.map((i, j) => {
      const r = rows[i] || [];
      const hit = r.find((e) => e.key === key);
      cum[j] += hit ? hit.frac : 0;
      return cum[j];
    });
    const bottoms = idx.map((i, j) => tops[j] - ((rows[i] || []).find((e) => e.key === key)?.frac ?? 0));
    ctx.fillStyle = info[key].colour; ctx.globalAlpha = 0.85; ctx.beginPath();
    idx.forEach((i, j) => { const x = px(Tc[i]), y = py(Math.min(1, tops[j])); if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    for (let j = idx.length - 1; j >= 0; j--) ctx.lineTo(px(Tc[idx[j]]), py(Math.min(1, bottoms[j])));
    ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
  }
  // cursor at the current temperature
  const cx = px(Math.min(x1, Math.max(x0, TC)));
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(cx, pt); ctx.lineTo(cx, h - pb); ctx.stroke(); ctx.lineWidth = 1;
  return keys.map((k) => info[k]);
}

// Quench result: surface, mid-radius and centre temperature (C) against time (s), at most 8 ticks per axis.
// r: { t, surface, mid, center } as returned by the charge quench (C and s).
export function drawQuenchCurves(canvas, r) {
  if (!r || !Array.isArray(r.t) || r.t.length < 2) { message(canvas, 'No cooling curves in this result.'); return; }
  const { ctx, w, h } = fitCanvas(canvas);
  ctx.fillStyle = BG; ctx.fillRect(0, 0, w, h);
  const pl = 52, pr = 14, pt = 26, pb = 30;
  const curves = [['surface', '#ff8c50', 'surface'], ['mid', '#e6c35c', 'mid-radius'], ['center', '#6fb3ff', 'centre']];
  const Tmax0 = Math.max(...r.surface);
  const iC = r.center.findIndex((T) => T < 100);
  const tEnd = Math.max(5, iC < 0 ? r.t[r.t.length - 1] : r.t[iC]);
  const Tmax = Math.max(100, Math.ceil(Tmax0 / 100) * 100);
  const stepT = niceStep(Tmax, [50, 100, 200, 250, 500, 1000]);
  const stepS = niceStep(tEnd, [1, 2, 5, 10, 20, 50, 100, 200, 500]);
  const px = (s) => pl + (s / tEnd) * (w - pl - pr);
  const py = (T) => h - pb - (T / Tmax) * (h - pb - pt);
  ctx.strokeStyle = GRID; ctx.fillStyle = TXT; ctx.font = '11px system-ui,sans-serif';
  ctx.textAlign = 'right';
  for (let T = 0; T <= Tmax + 1e-9; T += stepT) {
    ctx.beginPath(); ctx.moveTo(pl, py(T)); ctx.lineTo(w - pr, py(T)); ctx.stroke();
    ctx.fillText(String(T), pl - 6, py(T) + 4);
  }
  ctx.textAlign = 'center';
  for (let s = 0; s <= tEnd + 1e-9; s += stepS) ctx.fillText(String(Number(s.toFixed(1))), px(s), h - pb + 14);
  ctx.textAlign = 'left';
  ctx.fillText('time, s', w - pr - 50, h - 6);
  ctx.lineWidth = 1.8;
  const series = { surface: r.surface, mid: r.mid, center: r.center };
  for (const [key, colour] of curves) {
    const arr = series[key];
    if (!arr) continue;
    ctx.strokeStyle = colour; ctx.beginPath();
    let started = false;
    for (let i = 0; i < r.t.length && r.t[i] <= tEnd + 1e-9; i++) {
      if (started) ctx.lineTo(px(r.t[i]), py(arr[i])); else { ctx.moveTo(px(r.t[i]), py(arr[i])); started = true; }
    }
    ctx.stroke();
  }
  ctx.lineWidth = 1;
  ctx.font = '12px system-ui,sans-serif';
  let lx = pl + 150;
  for (const [, colour, label] of curves) {
    ctx.strokeStyle = colour; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(lx, 14); ctx.lineTo(lx + 18, 14); ctx.stroke(); ctx.lineWidth = 1;
    ctx.fillStyle = colour; ctx.fillText(label, lx + 24, 18);
    lx += 24 + ctx.measureText(label).width + 16;
  }
}
