// 2D Fe-C phase diagram on a canvas, with the current state point and its trail.
// Boundaries are drawn from the same linearized model as feC.js, so the plotted
// lines and the readout agree by construction.
import {
  liquidusT, solidusT, X_CEMENTITE, X_EUTECTOID, X_GAMMA_MAX, X_EUTECTIC_LIQ,
  X_ALPHA_MAX, T_EUTECTOID, T_EUTECTIC, T_A3_PURE, a3Temperature,
} from '../model/feC.js';

const XMIN = 0, XMAX = X_CEMENTITE, TMIN = 500, TMAX = 1600;
const PAD = { l: 52, r: 14, t: 14, b: 36 };

export function createPhaseDiagram(canvas) {
  const ctx = canvas.getContext('2d');
  const trail = [];
  let dpr = 1;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    draw(null);
  }

  const px = (x, w) => PAD.l + (x - XMIN) / (XMAX - XMIN) * (w - PAD.l - PAD.r);
  const py = (T, h) => PAD.t + (TMAX - T) / (TMAX - TMIN) * (h - PAD.t - PAD.b);

  function line(pts, color, width = 1.5, dash = null) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash || []);
    ctx.beginPath();
    pts.forEach(([x, T], i) => (i ? ctx.lineTo(x, T) : ctx.moveTo(x, T)));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function draw(state) {
    const W = canvas.width, H = canvas.height;
    const w = W / dpr, h = H / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b0f16';
    ctx.fillRect(0, 0, w, h);

    // Axes and grid
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = '#8a94a6';
    ctx.strokeStyle = '#1f2633';
    ctx.lineWidth = 1;
    for (let T = 600; T <= 1600; T += 200) {
      ctx.beginPath(); ctx.moveTo(PAD.l, py(T, h)); ctx.lineTo(w - PAD.r, py(T, h)); ctx.stroke();
      ctx.fillText(String(T), 6, py(T, h) + 4);
    }
    for (let x = 0; x <= XMAX + 1e-9; x += 1) {
      ctx.beginPath(); ctx.moveTo(px(x, w), PAD.t); ctx.lineTo(px(x, w), h - PAD.b); ctx.stroke();
      ctx.fillText(x.toFixed(0), px(x, w) - 3, h - PAD.b + 14);
    }
    ctx.fillText('wt% C', w / 2 - 14, h - 6);
    ctx.save(); ctx.translate(12, h / 2 + 20); ctx.rotate(-Math.PI / 2); ctx.fillText('T (°C)', 0, 0); ctx.restore();

    // Boundaries (linearized; see feC.js for what is simplified)
    const P = (x, T) => [px(x, w), py(T, h)];
    const liq = []; for (let x = 0; x <= XMAX; x += 0.05) liq.push(P(x, liquidusT(x)));
    line(liq, '#e0b25a', 2);
    const sol = []; for (let x = 0; x <= X_GAMMA_MAX; x += 0.05) sol.push(P(x, solidusT(x)));
    sol.push(P(X_EUTECTIC_LIQ, T_EUTECTIC));
    line(sol, '#c98d3a', 1.5);
    { const a3 = []; for (let xx = 0; xx <= X_EUTECTOID + 1e-9; xx += 0.01) a3.push(P(xx, a3Temperature(xx))); line(a3, '#6fb3ff', 1.5); } // A3 (Andrews form)
    line([P(X_EUTECTOID, T_EUTECTOID), P(X_GAMMA_MAX, T_EUTECTIC)], '#6fb3ff', 1.5); // Acm
    line([P(0, T_EUTECTOID), P(X_EUTECTOID, T_EUTECTOID)], '#9bd3a0', 1.5); // A1 (eutectoid)
    line([P(X_GAMMA_MAX, T_EUTECTIC), P(X_EUTECTIC_LIQ, T_EUTECTIC)], '#9bd3a0', 1.5); // eutectic
    line([P(0, 1394), P(0.09, 1394)], '#8a94a6', 1, [3, 3]); // delta/gamma (approx)
    line([P(X_ALPHA_MAX, T_EUTECTOID), P(0, T_A3_PURE)], '#6fb3ff', 1, [3, 3]); // alpha solvus

    // Region labels (positions are rough; they are labels, not boundaries)
    ctx.fillStyle = '#8a94a6';
    ctx.fillText('L', ...P(0.2, 1600));
    ctx.fillText('γ', ...P(0.3, 1100));
    ctx.fillText('α', ...P(0.02, 650));
    ctx.fillText('α + Fe3C', ...P(1.8, 650));
    ctx.fillText('γ + Fe3C', ...P(1.3, 900));

    // Trail and state point
    if (state) {
      const pt = P(state.x, state.TC);
      const last = trail[trail.length - 1];
      if (!last || Math.abs(last[0] - pt[0]) + Math.abs(last[1] - pt[1]) > 0.5) trail.push(pt);
      if (trail.length > 2000) trail.shift();
      line(trail, 'rgba(255,140,80,0.7)', 1.5);
      const [cx, cy] = pt;
      ctx.fillStyle = '#ff8c50';
      ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }

  function clearTrail() { trail.length = 0; }
  window.addEventListener('resize', resize);
  resize();
  return { draw, resize, clearTrail };
}
