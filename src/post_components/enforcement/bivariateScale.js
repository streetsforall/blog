// Shared bivariate classification for stops-change vs. crashes-change,
// used by both the choropleth map and the scatter plot so their coloring
// always stays in sync.

export const STOPS_BREAKS = [-100, 100];
export const CRASHES_BREAKS = [-1, 1];

// Precinct-level values are citywide totals (much larger magnitude than a
// single reporting district), so they need their own tertile breakpoints,
// computed from the 21 LAPD precincts' 2019 -> 2022-24 avg deltas.
export const PRECINCT_STOPS_BREAKS = [-10065, -4743];
export const PRECINCT_CRASHES_BREAKS = [9.3, 23.3];

// Classic Joshua Stevens pink/blue bivariate palette.
// BIVARIATE_COLORS[stopsClass][crashesClass], each class 0 (low) - 2 (high).
export const BIVARIATE_COLORS = [
  ["#d0d4d4", "#ace4e4", "#5ac8c8"],
  ["#dfb0d6", "#a5add3", "#5698b9"],
  ["#be64ac", "#8c62aa", "#3b4994"],
];

export const classify = (value, breaks) => {
  if (value == null) return 0;
  if (value < breaks[0]) return 0;
  if (value < breaks[1]) return 1;
  return 2;
};

export const bivariateColorWithBreaks = (stopsDelta, crashesDelta, stopsBreaks, crashesBreaks) => {
  const stopsClass = classify(stopsDelta, stopsBreaks);
  const crashesClass = classify(crashesDelta, crashesBreaks);
  return BIVARIATE_COLORS[stopsClass][crashesClass];
};

export const bivariateColor = (stopsDelta, crashesDelta) =>
  bivariateColorWithBreaks(stopsDelta, crashesDelta, STOPS_BREAKS, CRASHES_BREAKS);

const fmtDelta = (v, decimals) =>
  v == null ? "n/a" : `${v >= 0 ? "+" : ""}${v.toFixed(decimals)}`;

// Shared tooltip/popup markup for both the map and the scatter plot, so
// hovering either one shows the same label wording and number formatting.
export const deltaTooltipHTML = (d, subtitle) => `
  <b>${d.area_name}${subtitle ? ` &mdash; ${subtitle}` : ""}</b><br/>
  <span>Avg. Stop Change:</span> ${fmtDelta(d.stops_delta, 0)}<br/>
  <span>Avg. Crash Change:</span> ${fmtDelta(d.crashes_delta, 1)}<br/>
`;

const classExpression = (field, breaks) => [
  "step",
  ["coalesce", ["get", field], 0],
  0,
  breaks[0],
  1,
  breaks[1],
  2,
];

// Builds a mapbox fill-color expression that reads stops/crashes deltas
// directly off each feature's own properties (used when the map's source
// geometry already carries the values to color by, e.g. reporting districts).
export const buildBivariateFillColorExpression = (stopsField, stopsBreaks, crashesField, crashesBreaks) => [
  "match",
  [
    "+",
    ["*", classExpression(stopsField, stopsBreaks), 3],
    classExpression(crashesField, crashesBreaks),
  ],
  ...BIVARIATE_COLORS.flat().flatMap((color, i) => [i, color]),
  "#cccccc",
];

// Builds a mapbox fill-color expression that maps a feature's key property
// (e.g. area_id) to a precomputed color, used when the values to color by
// come from a separately-loaded, coarser-grained dataset.
export const buildBivariateMatchExpression = (keyField, rows, keyOf, stopsBreaks, crashesBreaks) => [
  "match",
  ["get", keyField],
  ...rows.flatMap((r) => [
    keyOf(r),
    bivariateColorWithBreaks(r.stops_delta, r.crashes_delta, stopsBreaks, crashesBreaks),
  ]),
  "#cccccc",
];
