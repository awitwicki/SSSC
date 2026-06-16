// pi/GaiaCatalog.js — Gaia DR3/SP cone search → raw catalog rows incl. XP spectra.
// PixInsight-coupled (uses the global `Gaia` process). Confirmed Phase-0 API:
// docs/superpowers/notes/phase0-gaia-api.md.
//
// Module style: plain global function + CommonJS shim (NO `export`) so it is
// `#include`-friendly in the assembled PixInsight deliverable. Not Node-ESM-tested
// (it needs PixInsight); validated by spike/harness_gaiacatalog.js.

function queryGaiaField(opts) {
  // opts: { centerRA, centerDec, radiusDeg, magLow=0, magHigh=16, sourceLimit=100000,
  //         dbPaths: string[] (gdr3sp .xpsd files), dataRelease=4, normalizeSpectrum=false }
  var G = new Gaia;
  try { G.verbosity = 0; } catch (e) {}
  G.dataRelease = (opts.dataRelease != null) ? opts.dataRelease : 4;
  var rows = [];
  for (var i = 0; i < opts.dbPaths.length; ++i) rows.push([opts.dbPaths[i]]); // TABLE param: rows are arrays
  G.databaseFilePaths = rows;
  try { G.command = "search"; } catch (e) {}
  G.centerRA = opts.centerRA;
  G.centerDec = opts.centerDec;
  G.radius = opts.radiusDeg;
  G.magnitudeLow = (opts.magLow != null) ? opts.magLow : 0;
  G.magnitudeHigh = (opts.magHigh != null) ? opts.magHigh : 16;
  G.sourceLimit = (opts.sourceLimit != null) ? opts.sourceLimit : 100000;
  G.normalizeSpectrum = !!opts.normalizeSpectrum;
  G.generateTextOutput = false;
  G.generateBinaryOutput = true;
  G.executeGlobal();

  if (!G.databaseHasMeanSpectrumData)
    throw new Error("Configured Gaia database has no mean spectrum data (need DR3/SP, dataRelease=4).");

  var startNm = G.databaseSpectrumStart, stepNm = G.databaseSpectrumStep, count = G.databaseSpectrumCount;
  var src = G.sources, out = [];
  for (var j = 0; j < src.length; ++j) {
    var s = src[j]; // [ra,dec,plx,pmRA,pmDec,G,BP,RP,flags,flux[count]]
    out.push({ ra: s[0], dec: s[1], magG: s[5], magBP: s[6], magRP: s[7], flags: s[8], flux: s[9] });
  }
  return { sources: out, spectrumStartNm: startNm, spectrumStepNm: stepNm, spectrumCount: count };
}

if (typeof module !== "undefined" && module.exports) { module.exports = { queryGaiaField }; }
