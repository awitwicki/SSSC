import { arange } from "./LinAlg.js";

// The single canonical working wavelength grid: 3000–11000 Å inclusive at 1 Å (8001
// points), matching SASpro's _WL_GRID. Defined once so the concatenated PixInsight
// bundle has exactly one top-level WL_GRID (no duplicate-const conflict).
export const WL_GRID = arange(3000, 11000 + 1);

if (typeof module !== "undefined" && module.exports) { module.exports = { WL_GRID }; }
