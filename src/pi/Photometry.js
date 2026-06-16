// pi/Photometry.js — StarDetector positions + per-channel aperture photometry.
// PixInsight-coupled (StarDetector, Image.getSamples). Confirmed Phase-2.0b/2.0d.
// Needs apertureSum() from core/Aperture (global in the assembled bundle).

function detectStars(window, opts) {
  var S = new StarDetector;
  if (opts) {
    if (opts.sensitivity != null) S.sensitivity = opts.sensitivity;
    if (opts.peakResponse != null) S.peakResponse = opts.peakResponse;
    if (opts.upperLimit != null) S.upperLimit = opts.upperLimit;
    if (opts.structureLayers != null) S.structureLayers = opts.structureLayers;
  }
  var stars = S.stars(window.mainView.image);
  var out = [];
  for (var i = 0; i < stars.length; ++i)
    out.push({ x: stars[i].x, y: stars[i].y, flux: stars[i].flux, bkg: stars[i].bkg, size: stars[i].size });
  return out;
}

// Measure background-subtracted R/G/B flux for each star via circular aperture +
// annulus background, per channel. Returns one record per input star with ok flag.
function measureRGB(window, stars, opts) {
  var img = window.mainView.image, W = img.width, H = img.height;
  var apR = (opts && opts.apertureR != null) ? opts.apertureR : 5;
  var an0 = (opts && opts.annulusR0 != null) ? opts.annulusR0 : 8;
  var an1 = (opts && opts.annulusR1 != null) ? opts.annulusR1 : 12;
  var sat = (opts && opts.satLevel != null) ? opts.satLevel : 0.98;
  var half = Math.ceil(an1) + 1;
  var out = [];
  for (var i = 0; i < stars.length; ++i) {
    var sx = stars[i].x, sy = stars[i].y;
    var x0 = Math.floor(sx) - half, y0 = Math.floor(sy) - half;
    var x1 = Math.floor(sx) + half + 1, y1 = Math.floor(sy) + half + 1;
    if (x0 < 0 || y0 < 0 || x1 > W || y1 > H) { out.push({ x: sx, y: sy, ok: false }); continue; }
    var w = x1 - x0, h = y1 - y0, cx = sx - x0, cy = sy - y0;
    var rect = new Rect(x0, y0, x1, y1);
    var f = [0, 0, 0], allOk = true;
    for (var c = 0; c < 3; ++c) {
      var a = [];
      img.getSamples(a, rect, c);
      var res = apertureSum(a, w, h, cx, cy, apR, an0, an1, sat);
      f[c] = res.flux;
      if (!res.ok) allOk = false;
    }
    out.push({ x: sx, y: sy, R_meas: f[0], G_meas: f[1], B_meas: f[2], ok: allOk });
  }
  return out;
}

// Extract a (2·boxR+1)² ROI per channel around a star. Returns {a:[r,g,b], w,h,cx,cy} or null at edge.
function _extractROI(star, boxR, W, H, img) {
  var x0 = Math.floor(star.x) - boxR, y0 = Math.floor(star.y) - boxR;
  var x1 = Math.floor(star.x) + boxR + 1, y1 = Math.floor(star.y) + boxR + 1;
  if (x0 < 0 || y0 < 0 || x1 > W || y1 > H) return null;
  var a = [[], [], []];
  var rect = new Rect(x0, y0, x1, y1);
  for (var c = 0; c < 3; ++c) img.getSamples(a[c], rect, c);
  return { a: a, w: x1 - x0, h: y1 - y0, cx: star.x - x0, cy: star.y - y0 };
}

function _maxOf(arr) { var m = -Infinity; for (var i = 0; i < arr.length; ++i) if (arr[i] > m) m = arr[i]; return m; }
function _medOr(arr, dflt) { return arr.length ? median(arr) : dflt; }

// Fixed-kernel ("optimal") PSF photometry. Pass 1 estimates a per-channel Gaussian
// σ from bright, unsaturated stars; pass 2 fits [amplitude, background] to that σ
// per star/channel and integrates analytically (flux = 2π·A·σ²). Less noisy than a
// fixed aperture, and the per-channel σ handles channel FWHM differences.
function measureRGBPsf(window, stars, opts) {
  opts = opts || {};
  var img = window.mainView.image, W = img.width, H = img.height;
  var sat = opts.satLevel != null ? opts.satLevel : 0.98;
  var boxR = opts.boxR != null ? opts.boxR : 8;
  var rMax = opts.rMax != null ? opts.rMax : boxR;
  var sample = Math.min(stars.length, opts.sigmaSample != null ? opts.sigmaSample : 150);
  var status = opts.status || function () {};

  // Pass 1 — per-channel σ from the brightest unsaturated stars.
  var sig = [[], [], []];
  for (var i = 0; i < sample; ++i) {
    var roi = _extractROI(stars[i], boxR, W, H, img);
    if (!roi) continue;
    for (var c = 0; c < 3; ++c) {
      if (_maxOf(roi.a[c]) >= sat) continue;
      var bg = roiBackground(roi.a[c]);
      var s = gaussianSigmaMoments(roi.a[c], roi.w, roi.h, roi.cx, roi.cy, bg, rMax);
      if (isFinite(s) && s > 0.3 && s < boxR) sig[c].push(s);
    }
  }
  var sigmaC = [_medOr(sig[0], 1.5), _medOr(sig[1], 1.5), _medOr(sig[2], 1.5)];
  status("[SSSC] PSF photometry — σ(px) R/G/B = " +
         sigmaC[0].toFixed(2) + " / " + sigmaC[1].toFixed(2) + " / " + sigmaC[2].toFixed(2));

  // Pass 2 — fixed-kernel flux for every star.
  var out = [];
  for (var j = 0; j < stars.length; ++j) {
    var r = _extractROI(stars[j], boxR, W, H, img);
    if (!r) { out.push({ x: stars[j].x, y: stars[j].y, ok: false }); continue; }
    var f = [0, 0, 0], allOk = true;
    for (var cc = 0; cc < 3; ++cc) {
      var res = psfFluxFixed(r.a[cc], r.w, r.h, r.cx, r.cy, sigmaC[cc], sat, rMax);
      f[cc] = res.flux;
      if (!res.ok) allOk = false;
    }
    out.push({ x: stars[j].x, y: stars[j].y, R_meas: f[0], G_meas: f[1], B_meas: f[2], ok: allOk });
  }
  return out;
}

if (typeof module !== "undefined" && module.exports) module.exports = { detectStars, measureRGB, measureRGBPsf };
