// Pearlite colony at true scale: alternating ferrite and cementite lamellae at the measured spacing
// S = 8.02 / dT micrometres (src/model/pearliteSpacing.js). Cementite thickness share from the lever rule.
// The field of view is chosen so about 10 lamellae fit, and the scale bar is drawn in micrometres.
import { spacingFromTemperature, cementiteFractionInPearlite } from '../model/pearliteSpacing.js';

export function createColonyView(canvas) {
  const ctx = canvas.getContext('2d');
  function draw(TC, tiltRad = 0.35) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b0f16'; ctx.fillRect(0, 0, w, h);
    const sp = spacingFromTemperature(TC);
    if (sp.S_um === null) {
      ctx.fillStyle = '#8a94a6'; ctx.font = '12px system-ui,sans-serif';
      ctx.fillText('No pearlite above the eutectoid (727 C).', 12, 22);
      return;
    }
    const side = Math.min(w, h) - 8;
    const fovUm = 10 * sp.S_um;            // about 10 lamellae across the field
    const pxPerUm = side / fovUm;
    const Spx = sp.S_um * pxPerUm;
    const fc = cementiteFractionInPearlite();
    ctx.save();
    ctx.beginPath(); ctx.rect(4, 4, side, side); ctx.clip();
    ctx.translate(4 + side / 2, 4 + side / 2); ctx.rotate(tiltRad);
    const n = Math.ceil((side * 1.5) / Spx);
    for (let i = -n; i <= n; i++) {
      const y0 = i * Spx;
      ctx.fillStyle = '#c9cbb8'; ctx.fillRect(-side * 1.5, y0, side * 3, Spx * (1 - fc));            // ferrite
      ctx.fillStyle = '#3a3a44'; ctx.fillRect(-side * 1.5, y0 + Spx * (1 - fc), side * 3, Spx * fc);  // cementite
    }
    ctx.restore();
    // scale bar: pick 1, 2 or 5 times a power of ten near a third of the field
    const target = fovUm / 3, pow = 10 ** Math.floor(Math.log10(target));
    const bar = [1, 2, 5].map((m) => m * pow).reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
    ctx.fillStyle = '#e6ebf5'; ctx.fillRect(12, side - 6, bar * pxPerUm, 3);
    ctx.font = '11px system-ui,sans-serif';
    ctx.fillText(`${bar >= 1 ? bar : bar.toPrecision(1)} µm`, 12, side - 12);
    const tag = `dT = ${sp.dT.toFixed(0)} K · S = ${(sp.S_um * 1000).toFixed(0)} nm${sp.extrapolated ? ' (outside measured range)' : ''}`;
    const tw = ctx.measureText(tag).width;
    ctx.fillStyle = 'rgba(6,8,12,0.75)'; ctx.fillRect(6, 4, tw + 12, 18);
    ctx.fillStyle = '#e6ebf5'; ctx.fillText(tag, 12, 17);
  }
  return { draw };
}
