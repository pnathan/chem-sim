// Line chart of a quench simulation (src/model/quench.js): surface, mid-radius and centre temperature (C) against time (s).
// Dark style and device-pixel-ratio handling follow the cooling-curve chart in src/benchPage.js.
const BG = '#0b0f16', GRID = '#1f2633', TXT = '#8a94a6';
const CURVES = [['surface', '#ff8c50', 'surface'], ['mid', '#e6c35c', 'mid-radius'], ['center', '#6fb3ff', 'centre']];
const pickStep = (span, targets) => targets.find((s) => span / s <= 8) ?? targets[targets.length - 1];

export function drawQuenchChart(canvas, result) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = BG; ctx.fillRect(0, 0, w, h);
  const { t, surface, mid, center } = result;
  if (!t || t.length < 2) return;

  // x range: time until the centre first falls below 100 C, at least 5 s; y range: 0 to the start temperature
  const iC = center.findIndex((T) => T < 100);
  const tEnd = Math.max(5, iC < 0 ? t[t.length - 1] : t[iC]);
  const Tmax = Math.max(surface[0], 1);
  const pl = 50, pr = 12, pt = 10, pb = 30;
  const px = (s) => pl + (s / tEnd) * (w - pl - pr);
  const py = (T) => h - pb - (T / Tmax) * (h - pb - pt);

  ctx.strokeStyle = GRID; ctx.fillStyle = TXT; ctx.font = '11px system-ui,sans-serif';
  const stepT = Tmax >= 500 ? 100 : 50;
  for (let T = 0; T <= Tmax + 1e-9; T += stepT) {
    ctx.beginPath(); ctx.moveTo(pl, py(T)); ctx.lineTo(w - pr, py(T)); ctx.stroke();
    ctx.fillText(String(T), 8, py(T) + 4);
  }
  const stepS = pickStep(tEnd, [1, 2, 5, 10, 20, 50, 100, 200, 500]);
  ctx.textAlign = 'center';
  for (let s = 0; s <= tEnd + 1e-9; s += stepS) {
    ctx.beginPath(); ctx.moveTo(px(s), pt); ctx.lineTo(px(s), h - pb); ctx.stroke();
    ctx.fillText(String(Number(s.toFixed(2))), px(s), h - pb + 14);
  }
  ctx.textAlign = 'left';
  ctx.fillText('C', 8, pt + 10);
  ctx.fillText('time, s', w - pr - 44, h - 6);

  // curves, clipped to the x range
  const series = { surface, mid, center };
  ctx.lineWidth = 1.8;
  for (const [key, colour] of CURVES) {
    const arr = series[key];
    ctx.strokeStyle = colour; ctx.beginPath();
    let started = false;
    for (let i = 0; i < t.length && t[i] <= tEnd + 1e-9; i++) {
      if (started) ctx.lineTo(px(t[i]), py(arr[i])); else { ctx.moveTo(px(t[i]), py(arr[i])); started = true; }
    }
    ctx.stroke();
  }
  ctx.lineWidth = 1;

  // legend in the top-right corner of the plot area
  ctx.font = '12px system-ui,sans-serif';
  let lx = w - pr - 300;
  for (const [, colour, label] of CURVES) {
    ctx.strokeStyle = colour; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(lx, pt + 9); ctx.lineTo(lx + 18, pt + 9); ctx.stroke(); ctx.lineWidth = 1;
    ctx.fillStyle = colour; ctx.fillText(label, lx + 24, pt + 13);
    lx += 24 + ctx.measureText(label).width + 16;
  }
}
