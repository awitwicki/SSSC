const DEG2RAD = Math.PI / 180;

// Small-angle separation in arcsec between (ra1,dec1) and (ra2,dec2) in degrees.
export function angularSepArcsec(ra1, dec1, ra2, dec2) {
  const dDec = (dec2 - dec1) * 3600;
  const cosd = Math.cos(((dec1 + dec2) * 0.5) * DEG2RAD);
  const dRa = (ra2 - ra1) * 3600 * cosd;
  return Math.sqrt(dDec * dDec + dRa * dRa);
}

// Proper angular separation in DEGREES (haversine) — for field-scale distances
// (e.g. image center to corner) where the small-angle approximation breaks down.
export function angularSepDeg(ra1, dec1, ra2, dec2) {
  const d1 = dec1 * DEG2RAD, d2 = dec2 * DEG2RAD;
  const dDec = (dec2 - dec1) * DEG2RAD, dRa = (ra2 - ra1) * DEG2RAD;
  const a = Math.sin(dDec / 2) ** 2 + Math.cos(d1) * Math.cos(d2) * Math.sin(dRa / 2) ** 2;
  return (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))) / DEG2RAD;
}

// For each detected source, find the nearest catalog source within radiusArcsec.
// Returns [{ detected, catalog|null, sepArcsec }] aligned with `detected`.
// catalog entries must have numeric .ra/.dec (degrees). O(N*M) — fine for a field's
// few-hundred detections × cone results; add a dec-binned index later if needed.
export function matchByPosition(detected, catalog, radiusArcsec) {
  return detected.map((d) => {
    let best = null, bestSep = Infinity;
    for (let j = 0; j < catalog.length; ++j) {
      const sep = angularSepArcsec(d.ra, d.dec, catalog[j].ra, catalog[j].dec);
      if (sep < bestSep) { bestSep = sep; best = catalog[j]; }
    }
    return (best && bestSep <= radiusArcsec)
      ? { detected: d, catalog: best, sepArcsec: bestSep }
      : { detected: d, catalog: null, sepArcsec: bestSep };
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { angularSepArcsec, angularSepDeg, matchByPosition };
}
