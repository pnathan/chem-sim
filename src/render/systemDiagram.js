// Draws a binary system from src/data/systems.js on a canvas.
// Solid lines: liquidus/solidus where given. Dashed horizontal lines: invariant
// reactions, spanning the phase compositions of each reaction. An optional
// marker shows an alloy at (x, T). Nothing is drawn beyond what the data gives.
const PAD = { l: 58, r: 16, t: 14, b: 40 };

export function drawSystem(canvas, sys, marker = null) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0b0f16';
  ctx.fillRect(0, 0, w, h);

  const [x0, x1] = sys.xRange, [T0, T1] = sys.Trange;
  const px = (x) => PAD.l + (x - x0) / (x1 - x0) * (w - PAD.l - PAD.r);
  const py = (T) => PAD.t + (T1 - T) / (T1 - T0) * (h - PAD.t - PAD.b);

  // Grid and axes
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = '#8a94a6';
  ctx.strokeStyle = '#1f2633';
  const tStep = (T1 - T0) > 800 ? 200 : 50;
  for (let T = Math.ceil(T0 / tStep) * tStep; T <= T1; T += tStep) {
    ctx.beginPath(); ctx.moveTo(PAD.l, py(T)); ctx.lineTo(w - PAD.r, py(T)); ctx.stroke();
    ctx.fillText(String(T), 6, py(T) + 4);
  }
  const xStep = (x1 - x0) > 50 ? 10 : (x1 - x0) > 10 ? 2 : 0.5;
  for (let x = x0; x <= x1 + 1e-9; x += xStep) {
    ctx.beginPath(); ctx.moveTo(px(x), PAD.t); ctx.lineTo(px(x), h - PAD.b); ctx.stroke();
    ctx.fillText(String(+x.toFixed(2)), px(x) - 6, h - PAD.b + 14);
  }
  ctx.fillText(`${sys.unit}  (${sys.A} at left, ${sys.B} at right)`, PAD.l, h - 8);
  ctx.save(); ctx.translate(12, h / 2 + 30); ctx.rotate(-Math.PI / 2); ctx.fillText('T (°C)', 0, 0); ctx.restore();

  const polyline = (pts, color, dashed = false) => {
    ctx.strokeStyle = color; ctx.lineWidth = 1.6;
    ctx.setLineDash(dashed ? [4, 4] : []);
    ctx.beginPath();
    pts.forEach(([x, T], i) => (i ? ctx.lineTo(px(x), py(T)) : ctx.moveTo(px(x), py(T))));
    ctx.stroke(); ctx.setLineDash([]);
  };
  if (sys.liquidus) polyline(sys.liquidus.pts, '#e0b25a');
  if (sys.solidus) polyline(sys.solidus.pts, '#c98d3a');
  if (sys.solidusB) polyline(sys.solidusB.pts, '#c98d3a');

  // Invariants: horizontal line across the phase compositions, with dots at each.
  for (const inv of sys.invariants) {
    const xs = inv.x;
    ctx.strokeStyle = '#6fb3ff'; ctx.lineWidth = 1.2; ctx.setLineDash([5, 3]);
    if (xs.length > 1) {
      ctx.beginPath(); ctx.moveTo(px(Math.min(...xs)), py(inv.T)); ctx.lineTo(px(Math.max(...xs)), py(inv.T)); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = '#6fb3ff';
    for (const x of xs) { ctx.beginPath(); ctx.arc(px(x), py(inv.T), 2.6, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#9fc7ff';
    ctx.fillText(`${inv.T.toFixed(1)} °C ${inv.name}`, px(xs[0]) + 4, py(inv.T) - 4);
  }

  // Alloy marker
  if (marker) {
    const mx = px(marker.x), my = py(marker.T);
    ctx.strokeStyle = 'rgba(255,140,80,0.6)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(mx, PAD.t); ctx.lineTo(mx, h - PAD.b); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#ff8c50';
    ctx.beginPath(); ctx.arc(mx, my, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; ctx.stroke();
  }
}
