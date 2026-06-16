// Port of apply_sssc_correction (sssc_upstream.py:1272-1354).
// Applies SSSC correction to a [H][W][3] float image using a SystemResponse object.

import { median, clip } from "./LinAlg.js";

const eps = 1e-8;

// pivot + (value - pivot) * gain  (gain may be scalar or per-pixel array)
function _pivotScaleChannel(value, gain, pivot) {
  return pivot + (value - pivot) * gain;
}

/**
 * Apply SSSC correction to an image.
 * @param {number[][][]} image  - [H][W][3] nested array of floats (RGB)
 * @param {{ gains: number[], stage: number }} sr  - SystemResponse object
 * @returns {number[][][]} corrected image (new nested array, input not mutated)
 */
export function applyCorrection(image, sr) {
  const H = image.length;
  const W = image[0].length;

  // Flatten each channel for median computation (from original image)
  const allR = new Float64Array(H * W);
  const allB = new Float64Array(H * W);
  for (let y = 0; y < H; ++y) {
    for (let x = 0; x < W; ++x) {
      const idx = y * W + x;
      allR[idx] = image[y][x][0];
      allB[idx] = image[y][x][2];
    }
  }
  const pivotR = median(allR);
  const pivotB = median(allB);

  const gains = sr.gains;
  const k_R = gains[0];
  // const k_G = gains[1]; // unused in computation
  const k_B = gains[2];

  // Allocate output
  const out = Array.from({ length: H }, (_, y) =>
    Array.from({ length: W }, (_, x) => [
      image[y][x][0],
      image[y][x][1],
      image[y][x][2],
    ])
  );

  const useQuadratic = gains.length === 9;

  if (sr.stage <= 2) {
    if (sr.stage === 2 && useQuadratic) {
      // Quadratic branch
      const aR = gains[3], bR = gains[4], cR = gains[5];
      const aB = gains[6], bB = gains[7], cB = gains[8];

      for (let y = 0; y < H; ++y) {
        for (let x = 0; x < W; ++x) {
          const R = image[y][x][0];
          const G = image[y][x][1];
          const B = image[y][x][2];

          const RG = R / Math.max(G, eps);
          const BG = B / Math.max(G, eps);

          const mR = clip(aR * RG * RG + bR * RG + cR, 0.25, 4.0);
          const mB = clip(aB * BG * BG + bB * BG + cB, 0.25, 4.0);

          out[y][x][0] = clip(_pivotScaleChannel(R, mR / Math.max(RG, eps), pivotR), 0.0, 1.0);
          // Green unchanged
          out[y][x][2] = clip(_pivotScaleChannel(B, mB / Math.max(BG, eps), pivotB), 0.0, 1.0);
        }
      }
    } else {
      // Scalar branch
      const scaleR = clip(1.0 / Math.max(k_R, eps), 0.25, 4.0);
      const scaleB = clip(1.0 / Math.max(k_B, eps), 0.25, 4.0);

      for (let y = 0; y < H; ++y) {
        for (let x = 0; x < W; ++x) {
          const R = image[y][x][0];
          const B = image[y][x][2];
          out[y][x][0] = clip(_pivotScaleChannel(R, scaleR, pivotR), 0.0, 1.0);
          // Green unchanged
          out[y][x][2] = clip(_pivotScaleChannel(B, scaleB, pivotB), 0.0, 1.0);
        }
      }
    }
  } else {
    // Stage 3: same logic as stage 2
    if (useQuadratic) {
      // Quadratic branch
      const aR = gains[3], bR = gains[4], cR = gains[5];
      const aB = gains[6], bB = gains[7], cB = gains[8];

      for (let y = 0; y < H; ++y) {
        for (let x = 0; x < W; ++x) {
          const R = image[y][x][0];
          const G = image[y][x][1];
          const B = image[y][x][2];

          const RG = R / Math.max(G, eps);
          const BG = B / Math.max(G, eps);

          const mR = clip(aR * RG * RG + bR * RG + cR, 0.25, 4.0);
          const mB = clip(aB * BG * BG + bB * BG + cB, 0.25, 4.0);

          out[y][x][0] = clip(_pivotScaleChannel(R, mR / Math.max(RG, eps), pivotR), 0.0, 1.0);
          // Green unchanged
          out[y][x][2] = clip(_pivotScaleChannel(B, mB / Math.max(BG, eps), pivotB), 0.0, 1.0);
        }
      }
    } else {
      // Scalar branch
      const scaleR = clip(1.0 / Math.max(k_R, eps), 0.25, 4.0);
      const scaleB = clip(1.0 / Math.max(k_B, eps), 0.25, 4.0);

      for (let y = 0; y < H; ++y) {
        for (let x = 0; x < W; ++x) {
          const R = image[y][x][0];
          const B = image[y][x][2];
          out[y][x][0] = clip(_pivotScaleChannel(R, scaleR, pivotR), 0.0, 1.0);
          // Green unchanged
          out[y][x][2] = clip(_pivotScaleChannel(B, scaleB, pivotB), 0.0, 1.0);
        }
      }
    }
  }

  return out;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { applyCorrection };
}
