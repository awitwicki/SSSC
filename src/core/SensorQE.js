// core/SensorQE.js — turn a solved SystemResponse into a displayable per-channel
// sensor QE curve. Pure logic (no PixInsight): the PI layer renders/exports it.
//
// At Stage 3 the solver fills sr.channel_response = { R, G, B } over sr.wl_ang
// (the data-derived response). At Stage 1/2 that is null, so we fall back to the
// seed curves (the *assumed* response) and flag derived=false.

// Nearest-sample lookup on the uniform Ångström grid wl_ang.
function sampleAt(arr, wlAng, nm, scale) {
  const a0 = wlAng[0];
  const da = (wlAng.length > 1) ? (wlAng[1] - wlAng[0]) : 1;
  let idx = Math.round((nm * 10 - a0) / da); // nm → Å (×10) → index
  if (idx < 0 || idx >= arr.length) return 0;
  return arr[idx] * scale;
}

/**
 * Sample the per-channel sensor QE onto a regular nm grid for plotting/export.
 * @param {{stage:number, wl_ang:number[], channel_response:?{R:number[],G:number[],B:number[]}}} sr
 * @param {{T_sys_R:number[], T_sys_G:number[], T_sys_B:number[]}} seed
 * @param {{loNm?:number, hiNm?:number, stepNm?:number}} [opts]
 * @returns {{wl_nm:number[], R:number[], G:number[], B:number[], stage:number, derived:boolean}}
 */
export function sampleSensorQE(sr, seed, opts) {
  opts = opts || {};
  const loNm = opts.loNm != null ? opts.loNm : 350;
  const hiNm = opts.hiNm != null ? opts.hiNm : 720;
  const stepNm = opts.stepNm != null ? opts.stepNm : 5;
  const wlAng = sr.wl_ang;

  let src, derived;
  if (sr.channel_response && sr.channel_response.R) {
    src = sr.channel_response; derived = true;       // Stage 3: data-derived R(λ)
  } else {
    src = { R: seed.T_sys_R, G: seed.T_sys_G, B: seed.T_sys_B }; derived = false; // seed
  }

  // Normalise to a common peak so the three curves share one [0,1] axis.
  let peak = 0;
  ["R", "G", "B"].forEach((c) => {
    const a = src[c];
    for (let i = 0; i < a.length; ++i) if (a[i] > peak) peak = a[i];
  });
  const scale = peak > 1e-12 ? 1 / peak : 1;

  const wl_nm = [], R = [], G = [], B = [];
  for (let nm = loNm; nm <= hiNm + 1e-9; nm += stepNm) {
    wl_nm.push(nm);
    R.push(sampleAt(src.R, wlAng, nm, scale));
    G.push(sampleAt(src.G, wlAng, nm, scale));
    B.push(sampleAt(src.B, wlAng, nm, scale));
  }
  return { wl_nm, R, G, B, stage: sr.stage, derived };
}

// CSV text: header + one row per wavelength.
export function qeToCsv(qe) {
  const lines = ["wavelength_nm,R,G,B"];
  for (let i = 0; i < qe.wl_nm.length; ++i) {
    lines.push(qe.wl_nm[i].toFixed(1) + "," +
               qe.R[i].toFixed(6) + "," + qe.G[i].toFixed(6) + "," + qe.B[i].toFixed(6));
  }
  return lines.join("\n");
}

if (typeof module !== "undefined" && module.exports) { module.exports = { sampleSensorQE, qeToCsv }; }
