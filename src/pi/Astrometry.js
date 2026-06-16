// pi/Astrometry.js — read a view's astrometric solution; pixel↔sky; field cone.
// PixInsight-coupled (uses ImageWindow.imageToCelestial). Confirmed Phase-2.0c:
//   w.hasAstrometricSolution -> bool
//   w.imageToCelestial(x, y) -> Point{ x: RA_deg, y: Dec_deg }
// No standard WCS keywords are present (solution is an XISF property), so the native
// call is the only path — and it includes PixInsight's distortion model.
// Needs angularSepDeg() from core/StarMatch (global in the assembled bundle).

function astHasSolution(w) { return w.hasAstrometricSolution; }

function astPixelToSky(w, x, y) {
  var p = w.imageToCelestial(x, y);
  return { ra: p.x, dec: p.y };
}

function astPixelsToSky(w, xs, ys) {
  var out = [];
  for (var i = 0; i < xs.length; ++i) {
    var p = w.imageToCelestial(xs[i], ys[i]);
    out.push({ ra: p.x, dec: p.y });
  }
  return out;
}

// Cone covering the whole frame: center = image center; radius = max center→corner
// separation × 1.05 (matches SASpro fetch_stars).
function astFieldCone(w) {
  var img = w.mainView.image, W = img.width, H = img.height;
  var c = astPixelToSky(w, W / 2, H / 2);
  var corners = [[0, 0], [W, 0], [0, H], [W, H]];
  var maxSep = 0;
  for (var i = 0; i < corners.length; ++i) {
    var cc = astPixelToSky(w, corners[i][0], corners[i][1]);
    var s = angularSepDeg(c.ra, c.dec, cc.ra, cc.dec);
    if (s > maxSep) maxSep = s;
  }
  return { centerRA: c.ra, centerDec: c.dec, radiusDeg: maxSep * 1.05 };
}

if (typeof module !== "undefined" && module.exports)
  module.exports = { astHasSolution, astPixelToSky, astPixelsToSky, astFieldCone };
