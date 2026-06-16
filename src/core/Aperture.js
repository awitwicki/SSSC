// Aperture photometry on a rectangular ROI sample array (row-major, length w*h).
// Star centered at ROI-local (cx, cy). Circular aperture radius apR; background from
// the median of the annulus [anR0, anR1]; flux = sum(aperture) - bkg*nAperture.
// Pure (no PixInsight) → Node-testable. Reused by pi/Photometry per channel.
export function apertureSum(samples, w, h, cx, cy, apR, anR0, anR1, satLevel) {
  let apSum = 0, apN = 0, saturated = false;
  const ann = [];
  const apR2 = apR * apR, an0 = anR0 * anR0, an1 = anR1 * anR1;
  for (let y = 0; y < h; ++y) {
    for (let x = 0; x < w; ++x) {
      const dx = x - cx, dy = y - cy, r2 = dx * dx + dy * dy;
      const v = samples[y * w + x];
      if (r2 <= apR2) { apSum += v; ++apN; if (v >= satLevel) saturated = true; }
      else if (r2 >= an0 && r2 <= an1) ann.push(v);
    }
  }
  let bkg = 0;
  if (ann.length) {
    ann.sort((a, b) => a - b);
    const m = ann.length >> 1;
    bkg = (ann.length % 2) ? ann[m] : 0.5 * (ann[m - 1] + ann[m]);
  }
  const flux = apSum - bkg * apN;
  const ok = (apN > 0) && (ann.length >= 8) && !saturated && Number.isFinite(flux) && flux > 0;
  return { flux, nAperture: apN, bkg, saturated, ok };
}

if (typeof module !== "undefined" && module.exports) { module.exports = { apertureSum }; }
