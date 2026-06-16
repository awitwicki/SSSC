# SSSC for PixInsight

**Spectrophotometric Standard Star Calibration** — empirical color calibration for
one-shot-color (OSC) astrophotos, as a PixInsight 1.9.4 PJSR (V8) script.

Ported from [SetiAstroSuitePro](https://github.com/setiastro/setiastrosuitepro)'s SSSC
(Python/PyQt) to native PixInsight.

![SSSC color calibration on an OSC star field — the calibrated `_SSSC` result (left) next to the original master (right)](tg_image_4253902536.png)

*SSSC applied to an OSC star field: the calibrated `_SSSC` output (left) beside the original master (right).*

---

## What it does

SSSC color-calibrates a plate-solved linear RGB image by comparing the measured colors
of stars in the frame to their **true colors from Gaia DR3 XP spectra**. It detects
stars, measures per-channel flux, matches them to the local Gaia spectral catalog, and
solves for the per-channel correction that makes your stars' colors match the
spectrophotometric truth.

It runs a **three-stage solve**, picking the richest stage your data supports:

| Stage | Trigger | Model |
|------:|---------|-------|
| **1** | ≥ 5 calibrators | scalar per-channel gains `k_R, k_G, k_B` |
| **2** | ≥ 50 calibrators | color-dependent **quadratic** on the R/G and B/G ratios |
| **3** | ≥ 200 calibrators **and** B−V span ≥ 1.5 | full system response **R(λ)** via coordinate descent |

The correction applied to pixels is always the Stage-2 quadratic ratio model (faithful
to upstream); the Stage-3 R(λ) is solved as a **diagnostic** — your sensor's measured
spectral response (see *Show sensor QE*).

## Why SSSC and not SPCC?

PixInsight's SPCC is excellent, but it **trusts a catalog of sensor/filter QE curves**.
SSSC takes the opposite approach: it **derives your actual system response empirically
from the data**, using a single **generic OSC seed** — no per-sensor curves required.

That genericness is the point. SSSC is:

- **Sensor-agnostic** — one tool, any OSC camera/filter/optics, nothing to configure or
  keep up to date.
- **Robust to curve mismatch** — works correctly when your real system deviates from
  cataloged curves (filter aging, sample-to-sample QE variation, unusual light-pollution
  filters, uncharacterized optics) — exactly the cases SPCC can get wrong.

Trade-off, measured honestly on real data: against the same Gaia-XP ground truth, SPCC's
residual scatter (σ ≈ 0.06) is currently tighter than SSSC's (RMS ≈ 0.10), and the two
disagree on the red/blue tilt by ~30%. That gap is **model-limited** (the generic seed),
not from outliers or photometry noise — and closing it by loading real QE curves would
just turn SSSC into SPCC. So the generic seed stays. **Use SSSC as an independent,
zero-config calibrator and cross-check; use SPCC when you trust your cataloged curves.**

## Requirements

- **PixInsight 1.9.4** (the V8 JavaScript runtime; the script begins with `#engine v8`).
- A local **Gaia DR3/SP** database with XP spectra (the same `.xpsd` files SPCC uses),
  e.g. `gdr3sp-1.0.0-s-01.xpsd … -04.xpsd`. Used via PixInsight's `Gaia` process
  (`dataRelease = 4`); no internet needed.
- The target image must be a **plate-solved, linear, RGB (OSC)** frame, active in the workspace.

## Install & run

1. Copy `dist/SSSC.js` somewhere convenient.
2. In PixInsight: **Script → Execute Script File…** → pick `dist/SSSC.js`, or open it in
   the Script Editor and press **Run**. (`dist/SSSC.js` is self-contained — no `#include`s
   to wire up.)
3. The script begins with `#engine v8`, so 1.9.4 runs it on the V8 runtime automatically.

> `dist/SSSC.js` is a generated bundle. To rebuild it from `src/`, see *Development*.

## Using the dialog

| Control | What it does |
|---|---|
| **Gaia DR3/SP dir** | Folder holding the `gdr3sp-*.xpsd` files. Remembered between runs. |
| **Camera / rig (saved)** | Optional label; type a new one or pick a previous. Tags the QE plot/CSV and is remembered. |
| **Response detail (control points)** | Stage-3 R(λ) resolution (4–32, default 8). Higher = finer QE curve; too high can overfit. Stages 1/2 ignore it. |
| **Robust outlier rejection** | Iteratively sigma-clip calibrators against the fitted model and carry the clean set into Stage 3. |
| **PSF photometry** | Use fixed-kernel PSF (optimal) photometry instead of fixed-aperture sums. Off by default (aperture measured cleaner in testing; kept as an option). |
| **Fetch Stars** | Detect → measure → match to Gaia. Reports calibrator count and B−V span. |
| **Run SSSC + Apply** | Solve, print diagnostics, and create a calibrated `<id>_SSSC` image via PixelMath. |
| **Show sensor QE** | Plot the derived per-channel response R(λ) (Stage 3) — or the seed (Stages 1/2) — into an image window, and export a CSV. |

**Typical workflow:** open a plate-solved OSC linear RGB master → *Fetch Stars* →
*Run SSSC + Apply* → (optional) *Show sensor QE*.

![Show sensor QE output — the Stage-3 data-derived per-channel response R(λ) for an IMX571 OSC sensor](SSSC_SensorQE_imx571.jpg)

*"Show sensor QE" output: the Stage-3 data-derived per-channel response R(λ) for an IMX571 OSC field. Note this is the empirically solved response (a diagnostic), not the applied correction.*

### Reading the diagnostics

```
solve     : Stage 3 (full R(λ))
gains     : k_R=0.8629  k_G=1.0000  k_B=1.1252
quad R/B  : color-dependent quadratic coefficients (the applied correction)
white bal : implied per-channel scaling, normalised to G=1   (R:B = …)
vs SPCC   : compare R:B (= k_B/k_R) to SPCC's WB_R/WB_B  (normalisation-independent)
residual  : RMS overall + per stage (lower = tighter fit to Gaia colors)
calibrtrs : count + B−V span (+ a B−V histogram of color coverage)
```

The **`R:B`** line is the cleanest number to compare against SPCC's white-balance
factors — it cancels the green reference and any overall scale.

## How it works

```
detect stars (StarDetector)
   → per-channel photometry (aperture, or fixed-kernel PSF)
   → pixel → sky (image astrometric solution)
   → cone-search local Gaia DR3/SP for XP spectra
   → match by position
   → integrate each star's Gaia spectrum through the seed passbands
   → solve k_c / quadratic / R(λ)  (auto-staged)
   → apply via PixelMath  →  <id>_SSSC
```

The numeric model: `measured_c(i) = k_c · ∫ flux_i(λ) · T_seed_c(λ) · R(λ) dλ`, solved on
a 3000–11000 Å @ 1 Å grid. The OSC seed is three Gaussians (R≈620, G≈530, B≈460 nm).

## Project layout

```
src/core/    Pure numerics — no PixInsight. Node-tested (golden vectors vs a NumPy reference).
             LinAlg, Grid, SolveSystemResponse (3-stage), ApplyCorrection, GaiaTransform,
             StarMatch, Aperture, PsfFit, SeedCurves, SensorQE, Diagnostics, SessionCache, Sha256
src/pi/      PixInsight-coupled adapters. GaiaCatalog, Astrometry, Photometry, ApplyToView, QEView
src/engine/  SSSCEngine — orchestration (fetchStars + runSSSC), PI ops injected for testability
src/ui/      SSSCDialog — the Dialog (ES class; V8 requirement)
ops/         build-pi-bundle.mjs — concatenates src/ → dist/SSSC.js (+ #engine v8, #include headers)
dist/        SSSC.js (the deliverable) + SSSC-lib.js (library, #include'd by spike harnesses)
docs/        Design spec, implementation plans, and API/porting notes
reference/   Verbatim upstream Python + a pure-NumPy reference used to generate golden fixtures
```

The split is deliberate: everything testable without PixInsight lives in `src/core` and is
covered by Node tests; the PixInsight-coupled layers are thin adapters verified interactively.

## Development

```bash
npm test                     # run the Node test suite (pure-core golden + unit tests)
node ops/build-pi-bundle.mjs # rebuild dist/SSSC.js and dist/SSSC-lib.js from src/
```

PixInsight 1.9.4 / V8 notes baked into the build: scripts start with `#engine v8`; UI
subclasses must be ES classes (`class X extends Dialog`); PJSR constants aren't
auto-injected, so the bundle `#include`s `pjsr/TextAlign.jsh`, `pjsr/UndoFlag.jsh`,
`pjsr/DataType.jsh`.

## Differences from upstream SASpro

This is a faithful port of SSSC's **numeric algorithm** — the 3-stage solver
(`_solve_system_response`), `apply_sssc_correction`, and `make_session_id` were audited
against the upstream Python and match bit-for-bit (only sub-ULP float-ordering aside).
The deliberate departures, all in how the *expected* star colors are built:

- **Seed / system transmission.** Upstream integrates against the **real per-channel
  filter curves** the user selects (it is *not* sensor-agnostic and won't run without
  them). We instead use a single **generic three-Gaussian OSC seed** so the tool needs no
  per-sensor curves — see *Why SSSC and not SPCC?*. This is the main reason our gains and
  QE curve differ from upstream's (and from SPCC). Intentional, not a bug.
- **B−V color index.** Upstream computes a *synthetic* Johnson B−V from each XP spectrum
  (gaiaxpy). Gaia publishes no official Johnson-B relation (BP is too blue-limited), so we
  map Gaia BP−RP → B−V through the standard main-sequence color sequence (Pecaut & Mamajek
  2013) by clamped interpolation. Used only for **Stage-3 gating** and the histogram —
  never in the color solve.
- **Photometry / catalog / astrometry.** Platform adaptations, not algorithm changes:
  PixInsight `StarDetector` + aperture (or optional PSF) photometry instead of SEP; the
  PixInsight `Gaia` process instead of TAP/gaiaxpy; the image's astrometric solution
  instead of astropy WCS.
- **Upstream's 0.707 green half-power clip** (red-tail suppression on real OSC green
  curves) is omitted: it's moot on a symmetric Gaussian. Relevant only if a real-curve
  seed is ever added.
- **Minor:** `make_session_id` matches upstream for ASCII labels; non-ASCII labels would
  hash differently (Python escapes to `\uXXXX`). No practical impact (the per-rig cache
  isn't wired into the dialog).

## Status

Feature-complete and validated end-to-end on real OSC data (Stage 2 and Stage 3 solves),
cross-checked against SPCC. The generic-seed approach is an intentional design choice, not
a limitation to be "fixed" — see *Why SSSC and not SPCC?*.

## Credits

SSSC algorithm and original implementation: **SetiAstroSuitePro** by Seti Astro
(<https://github.com/setiastro/setiastrosuitepro>). This is an independent port to the
PixInsight platform. Uses ESA **Gaia DR3** spectrophotometry.
