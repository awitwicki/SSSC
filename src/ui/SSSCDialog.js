// ui/SSSCDialog.js — the SSSC dialog. PixInsight-coupled (Dialog + controls).
// V8 NOTE: PixInsight 1.9.4 exposes Dialog as an ES class, so subclasses MUST use
// `class … extends Dialog { constructor(){ super(); … } }` — the legacy
// `this.__base__ = Dialog; this.__base__()` pattern throws "cannot be invoked without 'new'".

// Persisted settings (survive across script runs via PI's Settings store; each run
// is a fresh PJSR process, so in-memory state is gone). DataType_String needs
// #include <pjsr/DataType.jsh> (V8 doesn't auto-inject PJSR constants).
function _sssGet(key, dflt) {
  try { var v = Settings.read(key, DataType_String); return (v == null || v === "") ? dflt : v; }
  catch (e) { return dflt; }
}
function _sssPut(key, val) {
  try { Settings.write(key, DataType_String, String(val)); } catch (e) {}
}
function _sssRigList() {
  var s = _sssGet("SSSC/rigList", "");
  return s ? s.split("\n").filter(function (x) { return x.length > 0; }) : [];
}
function _sssAddRig(name) {
  name = (name || "").trim(); if (!name) return;
  var list = _sssRigList();
  if (list.indexOf(name) < 0) { list.push(name); _sssPut("SSSC/rigList", list.join("\n")); }
  _sssPut("SSSC/lastRig", name);
}

class SSSCDialog extends Dialog {
  constructor() {
    super();
    var self = this;
    this.fetched = null;

    this.windowTitle = "SSSC — Spectrophotometric Standard Star Calibration";

    this.dbLabel = new Label(this); this.dbLabel.text = "Gaia DR3/SP dir:"; this.dbLabel.textAlignment = TextAlign_Right | TextAlign_VertCenter;
    // Default empty (no personal path baked in); remembered after first use via Settings.
    this.dbEdit = new Edit(this); this.dbEdit.text = _sssGet("SSSC/dbDir", "");
    this.dbEdit.toolTip = "Folder containing the Gaia DR3/SP database files (gdr3sp-*.xpsd).";

    this.camLabel = new Label(this); this.camLabel.text = "Camera / rig (saved):"; this.camLabel.textAlignment = TextAlign_Right | TextAlign_VertCenter;
    // Editable ComboBox: type a new rig name or pick a previously-used one. Names
    // persist across runs (see _sssAddRig); the last-used one is pre-selected.
    this.camCombo = new ComboBox(this);
    this.camCombo.editEnabled = true;
    var _rigs = _sssRigList();
    for (var _ri = 0; _ri < _rigs.length; ++_ri) this.camCombo.addItem(_rigs[_ri]);
    try { this.camCombo.editText = _sssGet("SSSC/lastRig", ""); } catch (e) {}

    // Response detail = number of Stage-3 control points for the solved R(λ).
    // More points → finer QE curve, but (no smoothness regularizer yet) higher
    // values can overfit/oscillate when color leverage is weak. 8 = SASpro default.
    this.ctrlLabel = new Label(this); this.ctrlLabel.text = "Response detail (control points):"; this.ctrlLabel.textAlignment = TextAlign_Right | TextAlign_VertCenter;
    this.ctrlSpin = new SpinBox(this);
    this.ctrlSpin.minValue = 4; this.ctrlSpin.maxValue = 32;
    this.ctrlSpin.value = parseInt(_sssGet("SSSC/nCtrl", "8"), 10) || 8;
    this.ctrlSpin.toolTip = "Control points per channel for the Stage-3 R(λ) solve. " +
      "Higher = finer QE detail; too high (vs. star count / B−V span) can overfit. Stage 1/2 ignore this.";

    this.robustCheck = new CheckBox(this);
    this.robustCheck.text = "Robust outlier rejection";
    this.robustCheck.checked = _sssGet("SSSC/robust", "1") === "1";
    this.robustCheck.toolTip = "Iteratively sigma-clip calibrators against the fitted model and " +
      "carry the cleaned set into the Stage-3 R(λ) solve. Tightens the fit and the QE curve.";

    this.psfCheck = new CheckBox(this);
    this.psfCheck.text = "PSF photometry";
    this.psfCheck.checked = _sssGet("SSSC/psf", "0") === "1"; // default off: aperture measured better in testing
    this.psfCheck.toolTip = "Fixed-kernel PSF (optimal) photometry instead of fixed-aperture sums. " +
      "Less noisy; fits a per-channel Gaussian σ. Aim: lower residual scatter (toward/under SPCC's ~0.06).";

    this.statusBox = new TextBox(this);
    this.statusBox.readOnly = true;
    this.statusBox.setScaledMinSize(480, 200);

    this.fetchBtn = new PushButton(this);
    this.fetchBtn.text = "Fetch Stars";
    this.fetchBtn.onClick = function () { self.doFetch(); };

    this.runBtn = new PushButton(this);
    this.runBtn.text = "Run SSSC + Apply";
    this.runBtn.onClick = function () { self.doRun(); };

    this.qeBtn = new PushButton(this);
    this.qeBtn.text = "Show sensor QE";
    this.qeBtn.enabled = false;     // enabled after a solve
    this.qeBtn.onClick = function () { self.doShowQE(); };

    this.closeBtn = new PushButton(this);
    this.closeBtn.text = "Close";
    this.closeBtn.onClick = function () { self.cancel(); };

    var dbRow = new HorizontalSizer; dbRow.spacing = 6; dbRow.add(this.dbLabel); dbRow.add(this.dbEdit, 100);
    var camRow = new HorizontalSizer; camRow.spacing = 6; camRow.add(this.camLabel); camRow.add(this.camCombo, 100);
    var detRow = new HorizontalSizer; detRow.spacing = 6; detRow.add(this.ctrlLabel); detRow.add(this.ctrlSpin); detRow.addSpacing(16); detRow.add(this.robustCheck); detRow.addSpacing(16); detRow.add(this.psfCheck); detRow.addStretch();
    var btnRow = new HorizontalSizer; btnRow.spacing = 6; btnRow.add(this.fetchBtn); btnRow.add(this.runBtn); btnRow.add(this.qeBtn); btnRow.addStretch(); btnRow.add(this.closeBtn);

    this.sizer = new VerticalSizer;
    this.sizer.margin = 8; this.sizer.spacing = 6;
    this.sizer.add(dbRow);
    this.sizer.add(camRow);
    this.sizer.add(detRow);
    this.sizer.add(this.statusBox, 100);
    this.sizer.add(btnRow);

    this.log = function (m) {
      this.statusBox.text += m + "\n";
      // 1.9.4 deprecates the global processEvents() in favour of CoreApplication's.
      try { CoreApplication.processEvents(); }
      catch (e) { try { processEvents(); } catch (e2) {} }
    };

    this.buildPI = function () {
      return {
        hasSolution: function (w) { return astHasSolution(w); },
        fieldCone: function (w) { return astFieldCone(w); },
        detectStars: function (w, o) { var a = detectStars(w, o); a.sort(function (p, q) { return q.flux - p.flux; }); return a.slice(0, 1500); },
        measureRGB: function (w, s, o) {
          if (self.psfCheck.checked)
            return measureRGBPsf(w, s, { satLevel: (o && o.satLevel != null) ? o.satLevel : 0.98, status: function (m) { self.log(m); } });
          return measureRGB(w, s, o);
        },
        pixelsToSky: function (w, xs, ys) { return astPixelsToSky(w, xs, ys); },
        queryGaiaField: function (o) { return queryGaiaField(o); },
        status: function (m) { self.log(m); }
      };
    };

    this.dbPaths = function () {
      var d = this.dbEdit.text.trim();
      if (d.length && d.charAt(d.length - 1) !== "/") d += "/";
      var out = [];
      var ns = ["01", "02", "03", "04"];
      for (var i = 0; i < ns.length; ++i) out.push(d + "gdr3sp-1.0.0-s-" + ns[i] + ".xpsd");
      return out;
    };

    // Current rig text (editable ComboBox), trimmed.
    this.rigLabel = function () {
      var t = "";
      try { t = this.camCombo.editText; } catch (e) {}
      if (!t) { try { t = this.camCombo.currentText; } catch (e) {} }
      return (t || "").trim();
    };

    // Persist a rig name and reflect it in the live dropdown immediately.
    this.rememberRig = function (label) {
      label = (label || "").trim(); if (!label) return;
      _sssAddRig(label);
      var found = false;
      try { for (var i = 0; i < this.camCombo.numberOfItems; ++i) if (this.camCombo.itemText(i) === label) { found = true; break; } } catch (e) {}
      if (!found) { try { this.camCombo.addItem(label); } catch (e) {} }
    };

    this.doFetch = function () {
      try {
        var w = ImageWindow.activeWindow;
        if (w.isNull) { this.log("! No active image."); return; }
        if (w.mainView.image.numberOfChannels < 3) { this.log("! Active image is not RGB."); return; }
        if (!w.hasAstrometricSolution) { this.log("! Active image is not plate-solved."); return; }
        _sssPut("SSSC/dbDir", this.dbEdit.text.trim());   // remember the Gaia dir
        _sssPut("SSSC/psf", this.psfCheck.checked ? "1" : "0");
        this.log("Fetching stars…");
        this.fetched = fetchStars(this.buildPI(), w, {
          dbPaths: this.dbPaths(), magLow: 0, magHigh: 15, matchRadiusArcsec: 3.0,
          photometry: { apertureR: 5, annulusR0: 8, annulusR1: 12, satLevel: 0.98 }
        });
        this.log("Matched " + this.fetched.nMatched + " calibrators · B-V span " + this.fetched.bvSpan.toFixed(2) + ".");
      } catch (e) { this.log("! Fetch failed: " + (e.message || e)); }
    };

    this.doRun = function () {
      try {
        if (!this.fetched || !this.fetched.stars.length) { this.log("! Fetch stars first."); return; }
        var label = this.rigLabel();
        this.rememberRig(label);     // save rig name + add to dropdown
        var nCtrl = this.ctrlSpin.value;
        var robust = this.robustCheck.checked;
        _sssPut("SSSC/nCtrl", String(nCtrl));
        _sssPut("SSSC/robust", robust ? "1" : "0");
        this.log("Solving system response… (control points: " + nCtrl + ", robust: " + (robust ? "on" : "off") + ")");
        var out = runSSSC(this.fetched.stars, { sessionId: label || "default", nCtrl: nCtrl, robust: robust, statusCb: function (m) { self.log(m); } });
        var sr = out.sr;
        this.lastSr = sr;            // keep the solve for the QE view
        this.lastSeed = out.seed;
        this.qeBtn.enabled = true;
        this.log("Stage " + sr.stage + "  k_R=" + sr.gains[0].toFixed(4) + "  k_B=" + sr.gains[2].toFixed(4) + "  RMS=" + sr.residual_rms.toFixed(4));
        this.log(formatDiagnostics(this.fetched.stars, sr));
        this.log("Applying correction…");
        var w = ImageWindow.activeWindow;
        var newId = applySSSCToView(w.mainView, sr, { createNewImage: true });
        this.log("Done → calibrated image: " + newId);
      } catch (e) { this.log("! Run failed: " + (e.message || e)); }
    };

    this.doShowQE = function () {
      try {
        if (!this.lastSr) { this.log("! Run a solve first."); return; }
        var qe = sampleSensorQE(this.lastSr, this.lastSeed, {});
        if (!this.lastSr.channel_response)
          this.log("Note: Stage " + this.lastSr.stage + " has no data-derived R(λ) — showing the seed (assumed) " +
                   "response. A Stage-3 field (≥200 stars, B−V span ≥1.5) yields a curve solved from your data.");
        var label = this.rigLabel();
        var csv = exportQECsv(qe, label);
        if (csv) this.log("QE CSV written: " + csv);
        var id = showSensorQE(qe, { label: label });
        this.log("Sensor QE plotted → " + id);
      } catch (e) { this.log("! Show QE failed: " + (e.message || e)); }
    };
  }
}

function ssscDialogMain() {
  var d = new SSSCDialog();
  d.execute();
}

if (typeof module !== "undefined" && module.exports) { module.exports = { SSSCDialog: SSSCDialog, ssscDialogMain: ssscDialogMain }; }
