// pi/ApplyToView.js — apply the solved SSSC correction to a view via PixelMath.
// Mirrors core/ApplyCorrection exactly (green = pivot, R/B pivot-scaled; clamps
// [0.25,4.0]; output truncated to [0,1]) but runs natively on the full image.
// PixInsight-coupled (PixelMath process).
//
// V8/1.9.4 NOTE: PixelMath *symbols* cannot take $T[k] as a statistics argument
// (`med($T[0])` → "Invalid image identifier '$T[0]'"), and symbols are evaluated
// once (not per-pixel) so per-pixel ratios can't live there either. So we compute
// the channel medians (pivots) natively, bake every scalar in as a numeric literal,
// and keep all per-pixel math in the channel expressions, where $T[k] is valid.

// Per-channel median (pivot). Uses the median(rect,c,c) overload when available,
// else selects the channel and calls the confirmed no-arg median(); 0 as last resort
// (pivot 0 → plain multiplicative scaling, still a valid calibration).
function _channelMedian(img, c) {
  var box = new Rect(0, 0, img.width, img.height);
  try {
    var m = img.median(box, c, c);
    if (typeof m === "number" && isFinite(m)) return m;
  } catch (e) {}
  var pushed = false;
  try { img.pushSelections(); pushed = true; } catch (e) {}
  try {
    try { img.resetSelections(); } catch (e) {}
    try { img.selectedRect = box; } catch (e) {}
    try { img.selectedChannel = c; } catch (e) {}
    var m2 = img.median();
    if (typeof m2 === "number" && isFinite(m2)) return m2;
  } catch (e) {} finally {
    if (pushed) { try { img.popSelections(); } catch (e) {} }
  }
  return 0.0;
}

function _num(v) { return Number(v).toFixed(10); }

function applySSSCToView(view, sr, opts) {
  opts = opts || {};
  var g = sr.gains;
  var img = view.image;

  var medR = _channelMedian(img, 0);
  var medB = _channelMedian(img, 2);
  var mR = _num(medR), mB = _num(medB);
  var EPS = "0.00000001"; // 1e-8 as a decimal literal (avoids sci-notation parse risk)

  var P = new PixelMath;
  P.useSingleExpression = false;
  P.symbols = "";                 // nothing here: $T[k] is illegal in symbols (1.9.4)
  P.createNewImage = (opts.createNewImage != null) ? opts.createNewImage : true;
  P.newImageId = opts.newImageId || (view.id + "_SSSC");
  P.rescale = false;
  P.truncate = true; P.truncateLower = 0; P.truncateUpper = 1;
  P.expression1 = "$T[1]";        // G channel unchanged (pivot)

  var isQuad = (sr.stage >= 2) && (g.length >= 9);
  if (!isQuad) {
    // Stage 1: scalar gains. scale = clip(1/k, 0.25, 4); pivot = channel median.
    var sR = Math.max(0.25, Math.min(4.0, 1.0 / Math.max(g[0], 1e-8)));
    var sB = Math.max(0.25, Math.min(4.0, 1.0 / Math.max(g[2], 1e-8)));
    P.expression  = mR + "+($T[0]-" + mR + ")*" + _num(sR);
    P.expression2 = mB + "+($T[2]-" + mB + ")*" + _num(sB);
  } else {
    // Stage 2/3: color-dependent quadratic on the R/G and B/G ratios. Everything is
    // baked in; RG/BG are inlined (cheap) since they're per-pixel, not symbols.
    var RG = "($T[0]/max($T[1]," + EPS + "))";
    var BG = "($T[2]/max($T[1]," + EPS + "))";
    var qR = "max(0.25,min(4.0," + _num(g[3]) + "*" + RG + "*" + RG + "+" + _num(g[4]) + "*" + RG + "+" + _num(g[5]) + "))";
    var qB = "max(0.25,min(4.0," + _num(g[6]) + "*" + BG + "*" + BG + "+" + _num(g[7]) + "*" + BG + "+" + _num(g[8]) + "))";
    P.expression  = mR + "+($T[0]-" + mR + ")*(" + qR + "/max(" + RG + "," + EPS + "))";
    P.expression2 = mB + "+($T[2]-" + mB + ")*(" + qB + "/max(" + BG + "," + EPS + "))";
  }
  P.executeOn(view);
  return P.createNewImage ? P.newImageId : view.id;
}

if (typeof module !== "undefined" && module.exports) { module.exports = { applySSSCToView }; }
