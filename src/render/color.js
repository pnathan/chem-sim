// Colour helpers for temperature glow. Blackbody RGB uses the widely used
// curve-fit approximation by Tanner Helland (2012); it is an approximation of
// Planck emission in the visible band, not a colorimetric standard [R9].

export function blackbodyRGB(TK) {
  const t = Math.min(40000, Math.max(1000, TK)) / 100;
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  const c = (v) => Math.min(255, Math.max(0, v)) / 255;
  return [c(r), c(g), c(b)];
}

// Ore/cold metal colour blended toward incandescent colour.
// Below about 600 C the charge looks dark; above about 1000 C it glows.
export function chargeColor(TC, out = [0, 0, 0]) {
  const ore = [0.22, 0.2, 0.19];
  const s = smoothstep(600, 1000, TC);
  const [r, g, b] = blackbodyRGB(TC + 273.15);
  // Boost brightness at high temperature so the bench reads clearly.
  const boost = 0.6 + 0.4 * smoothstep(1200, 1700, TC);
  out[0] = (ore[0] + (r * boost - ore[0]) * s);
  out[1] = (ore[1] + (g * boost - ore[1]) * s);
  out[2] = (ore[2] + (b * boost - ore[2]) * s);
  return out;
}

export function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
