// pi/QEView.js — render the per-channel sensor QE curve into a PixInsight image
// window (and optionally export a CSV). PixInsight-coupled (Bitmap/Graphics/ImageWindow).
// Input `qe` is the pure result of core.sampleSensorQE.

function _safeId(s) { return String(s || "").replace(/[^A-Za-z0-9_]/g, "_"); }

// Write the QE as CSV to the system temp dir. Returns the path, or null on failure.
function exportQECsv(qe, label) {
  try {
    var dir = File.systemTempDirectory;
    var path = dir + "/SSSC_sensor_QE" + (label ? "_" + _safeId(label) : "") + ".csv";
    File.writeTextFile(path, qeToCsv(qe));
    return path;
  } catch (e) { return null; }
}

// Render qe to a new ImageWindow. Returns the new view id (or null on failure).
function showSensorQE(qe, opts) {
  opts = opts || {};
  var label = opts.label || "";
  var W = opts.width || 760, H = opts.height || 440;
  var ml = 60, mr = 18, mt = 38, mb = 44;
  var pw = W - ml - mr, ph = H - mt - mb;

  var C_R = 0xFFFF4D4D, C_G = 0xFF35CC57, C_B = 0xFF4D8FFF;
  var C_AXIS = 0xFF8A8A90, C_GRID = 0xFF2A2A30, C_TXT = 0xFFCFCFD4;

  var nm0 = qe.wl_nm[0], nm1 = qe.wl_nm[qe.wl_nm.length - 1];
  function X(nm) { return ml + ((nm - nm0) / Math.max(nm1 - nm0, 1e-9)) * pw; }
  function Y(v) { return mt + ph - Math.max(0, Math.min(1, v)) * ph; }

  var bmp = new Bitmap(W, H);
  bmp.fill(0xFF101014);
  var g = new Graphics(bmp);
  try {
    g.antialiasing = true;

    // grid lines (50 nm / 0.25)
    g.pen = new Pen(C_GRID, 1);
    for (var ng = Math.ceil(nm0 / 50) * 50; ng <= nm1; ng += 50) g.drawLine(X(ng), mt, X(ng), mt + ph);
    for (var vg = 0; vg <= 1.0001; vg += 0.25) g.drawLine(ml, Y(vg), ml + pw, Y(vg));

    // axes
    g.pen = new Pen(C_AXIS, 1);
    g.drawLine(ml, mt, ml, mt + ph);
    g.drawLine(ml, mt + ph, ml + pw, mt + ph);

    // curves (B, G, R order so warm colours sit on top). Light moving-average to
    // round the piecewise-linear control-point kinks, drawn as one antialiased
    // polyline (much smoother than per-segment lines); fall back to segments.
    function smooth(arr, win) {
      var n = arr.length, out = new Array(n), h = Math.floor(win / 2);
      for (var i = 0; i < n; ++i) {
        var s = 0, c = 0;
        for (var j = -h; j <= h; ++j) { var k = i + j; if (k >= 0 && k < n) { s += arr[k]; c++; } }
        out[i] = s / c;
      }
      return out;
    }
    function curve(arr, color) {
      var a = smooth(arr, 3);   // light: round single-sample jaggies, keep nCtrl detail
      g.pen = new Pen(color, 3);
      try {
        var pts = [];
        for (var i = 0; i < a.length; ++i) pts.push(new Point(X(qe.wl_nm[i]), Y(a[i])));
        g.drawPolyline(pts);
      } catch (e) {
        for (var m = 1; m < a.length; ++m) g.drawLine(X(qe.wl_nm[m - 1]), Y(a[m - 1]), X(qe.wl_nm[m]), Y(a[m]));
      }
    }
    curve(qe.B, C_B); curve(qe.G, C_G); curve(qe.R, C_R);

    // labels (non-essential → tolerate API gaps)
    try {
      g.pen = new Pen(C_TXT, 1);
      g.font = new Font("Helvetica", 11);
      var title = qe.derived
        ? ("SSSC sensor QE — Stage " + qe.stage + " (data-derived R(λ))")
        : ("SSSC seed response — Stage " + qe.stage + " (run a Stage-3 field for a derived curve)");
      if (label) title += "   ·   " + label;
      g.drawText(ml, mt - 14, title);

      g.font = new Font("Helvetica", 9);
      for (var nt = Math.ceil(nm0 / 50) * 50; nt <= nm1; nt += 50) g.drawText(X(nt) - 9, mt + ph + 16, nt.toFixed(0) + "nm");
      for (var yt = 0; yt <= 1.0001; yt += 0.25) g.drawText(ml - 34, Y(yt) + 4, yt.toFixed(2));

      g.pen = new Pen(C_R, 1); g.drawText(ml + pw - 78, mt + 14, "R");
      g.pen = new Pen(C_G, 1); g.drawText(ml + pw - 56, mt + 14, "G");
      g.pen = new Pen(C_B, 1); g.drawText(ml + pw - 34, mt + 14, "B");
    } catch (eTxt) {}
  } finally {
    g.end();
  }

  try {
    var id = "SSSC_SensorQE" + (label ? "_" + _safeId(label) : "");
    var win = new ImageWindow(W, H, 3, 8, false, true, id);
    win.mainView.beginProcess(UndoFlag_NoSwapFile);
    win.mainView.image.blend(bmp);
    win.mainView.endProcess();
    win.show();
    try { win.zoomToFit(); } catch (eZ) {}
    return win.mainView.id;
  } catch (eWin) {
    throw new Error("QE plot render failed: " + (eWin.message || eWin));
  }
}

if (typeof module !== "undefined" && module.exports) { module.exports = { showSensorQE, exportQECsv }; }
