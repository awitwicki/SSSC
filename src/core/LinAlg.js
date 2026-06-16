// Numpy-equivalent primitives for the SSSC core. No PixInsight, no numpy.

// Trapezoidal integral of y over x (np.trapz(y, x=x)). x ascending, same length as y.
export function trapz(y, x) {
  let s = 0.0;
  for (let i = 1; i < y.length; ++i) {
    s += (x[i] - x[i - 1]) * (y[i] + y[i - 1]) * 0.5;
  }
  return s;
}

// Scalar np.interp(xq, xp, fp) with numpy's default edge clamping.
export function interp(xq, xp, fp) {
  const n = xp.length;
  if (xq <= xp[0]) return fp[0];
  if (xq >= xp[n - 1]) return fp[n - 1];
  // binary search for the interval
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xp[mid] <= xq) lo = mid; else hi = mid;
  }
  const t = (xq - xp[lo]) / (xp[hi] - xp[lo]);
  return fp[lo] + t * (fp[hi] - fp[lo]);
}

// Solve a small linear system A x = b by Gaussian elimination (n<=3). A is n*n row-major.
function solveLinear(A, b, n) {
  const M = A.map((r) => r.slice());
  const y = b.slice();
  for (let col = 0; col < n; ++col) {
    let piv = col;
    for (let r = col + 1; r < n; ++r) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    [y[col], y[piv]] = [y[piv], y[col]];
    const d = M[col][col];
    for (let r = 0; r < n; ++r) {
      if (r === col) continue;
      const f = M[r][col] / d;
      for (let c = col; c < n; ++c) M[r][c] -= f * M[col][c];
      y[r] -= f * y[col];
    }
  }
  const x = new Array(n);
  for (let i = 0; i < n; ++i) x[i] = y[i] / M[i][i];
  return x;
}

// numpy.polyfit(x, y, 2) -> [a, b, c] for y ≈ a x^2 + b x + c (least squares via normal equations).
export function polyfit2(x, y) {
  let s0 = x.length, s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
  for (let i = 0; i < x.length; ++i) {
    const xi = x[i], yi = y[i], x2 = xi * xi;
    s1 += xi; s2 += x2; s3 += x2 * xi; s4 += x2 * x2;
    t0 += yi; t1 += yi * xi; t2 += yi * x2;
  }
  // unknowns ordered [c, b, a] then returned as [a,b,c]
  const A = [[s0, s1, s2], [s1, s2, s3], [s2, s3, s4]];
  const sol = solveLinear(A, [t0, t1, t2], 3); // [c, b, a]
  return [sol[2], sol[1], sol[0]];
}

// numpy.linalg.lstsq for design matrix [[x_i, 1]] -> [m, b].
export function lstsqAffine(x, y) {
  let sxx = 0, sx = 0, n = x.length, sxy = 0, sy = 0;
  for (let i = 0; i < n; ++i) { sxx += x[i] * x[i]; sx += x[i]; sxy += x[i] * y[i]; sy += y[i]; }
  const sol = solveLinear([[sxx, sx], [sx, n]], [sxy, sy], 2);
  return [sol[0], sol[1]];
}

export function median(a) {
  const s = Array.from(a).sort((p, q) => p - q);
  const n = s.length, m = n >> 1;
  return n % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]);
}

// median absolute deviation about `med` (caller multiplies by 1.4826 as numpy code does).
export function mad(a, med) {
  const dev = Array.from(a, (v) => Math.abs(v - med));
  return median(dev);
}

export function clip(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

export function linspace(a, b, n) {
  const out = new Float64Array(n);
  if (n === 1) { out[0] = a; return out; }
  const step = (b - a) / (n - 1);
  for (let i = 0; i < n; ++i) out[i] = a + step * i;
  out[n - 1] = b;
  return out;
}

// numpy.arange(start, stop) — half-open [start, stop), step 1.
export function arange(start, stop) {
  const n = Math.max(0, Math.ceil(stop - start));
  const out = new Float64Array(n);
  for (let i = 0; i < n; ++i) out[i] = start + i;
  return out;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { trapz, interp, polyfit2, lstsqAffine, median, mad, clip, linspace, arange };
}
