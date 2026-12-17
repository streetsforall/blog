import { useRef, useEffect, useState } from "react";
import * as d3 from "d3";
import {
  bivariateColorWithBreaks,
  deltaTooltipHTML,
  STOPS_BREAKS,
  CRASHES_BREAKS,
  PRECINCT_STOPS_BREAKS,
  PRECINCT_CRASHES_BREAKS,
} from "./bivariateScale";
import { loadPrecinctDeltas } from "./precinctData";
import "./enforcement_map.css";

const TREND_COLOR = "#b22222";

const fmtInt = (v) => Math.round(v).toLocaleString();

const loadRdRows = () =>
  fetch("/data/enforcement/reporting_district_summary.geojson")
    .then((res) => res.json())
    .then((geojson) =>
      geojson.features
        .map((f) => f.properties)
        .filter((p) => p.stops_delta != null && p.crashes_delta != null)
    );

const GRANULARITIES = {
  rd: {
    stopsBreaks: STOPS_BREAKS,
    crashesBreaks: CRASHES_BREAKS,
    loadRows: loadRdRows,
    pointRadius: 3,
    subtitle: (d) => `RD ${d.reporting_district}`,
    caption: "Each point is one reporting district",
    // Trims the districts where stops fell the most, which otherwise stretch
    // the x-axis and dominate the regression.
    outlierField: "stops_delta",
  },
  precinct: {
    stopsBreaks: PRECINCT_STOPS_BREAKS,
    crashesBreaks: PRECINCT_CRASHES_BREAKS,
    loadRows: loadPrecinctDeltas,
    pointRadius: 5,
    subtitle: () => null,
    caption: "Each point is one LAPD precinct",
    outlierField: null,
  },
};

const linearRegression = (rows, xKey, yKey) => {
  const n = rows.length;
  const sumX = d3.sum(rows, (d) => d[xKey]);
  const sumY = d3.sum(rows, (d) => d[yKey]);
  const sumXY = d3.sum(rows, (d) => d[xKey] * d[yKey]);
  const sumXX = d3.sum(rows, (d) => d[xKey] * d[xKey]);
  const sumYY = d3.sum(rows, (d) => d[yKey] * d[yKey]);
  const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
  const intercept = (sumY - slope * sumX) / n;
  const r = (n * sumXY - sumX * sumY) / Math.sqrt((n * sumXX - sumX * sumX) * (n * sumYY - sumY * sumY));
  return { predict: (x) => intercept + slope * x, r, r2: r * r, n };
};

// 95% confidence interval for R², from the Fisher z-transform of r. If the
// interval for r spans 0, the lower bound for R² is 0.
const r2ConfidenceInterval = (r, n, z = 1.96) => {
  const se = 1 / Math.sqrt(n - 3);
  const lo = Math.tanh(Math.atanh(r) - z * se);
  const hi = Math.tanh(Math.atanh(r) + z * se);
  const r2Lo = lo < 0 && hi > 0 ? 0 : Math.min(lo * lo, hi * hi);
  return [r2Lo, Math.max(lo * lo, hi * hi)];
};

const BivariateScatter = ({ granularity = "rd" }) => {
  const mode = GRANULARITIES[granularity];
  const ref = useRef();
  const containerRef = useRef();
  const [rows, setRows] = useState(null);
  const [hideOutliers, setHideOutliers] = useState(false);

  useEffect(() => {
    setRows(null);
    mode.loadRows().then(setRows);
  }, [granularity]);

  useEffect(() => {
    if (!rows) return;

    const activeRows = hideOutliers && mode.outlierField
      ? (() => {
          // Bottom 0.5% = the handful of districts where stops fell the most.
          const threshold = d3.quantile(
            rows.map((d) => d[mode.outlierField]).sort(d3.ascending),
            0.005
          );
          return rows.filter((d) => d[mode.outlierField] >= threshold);
        })()
      : rows;

    const margin = { top: 20, right: 30, bottom: 55, left: 65 };
    const innerWidth = 700 - margin.left - margin.right;
    const innerHeight = 500 - margin.top - margin.bottom;

    d3.select(ref.current).selectAll("*").remove();
    d3.select(containerRef.current).selectAll(".scatter-tooltip").remove();

    const svg = d3
      .select(ref.current)
      .attr("width", "100%")
      .attr("height", "100%")
      .attr("viewBox", "0,0,700,500")
      .attr("preserveAspectRatio", "xMinYMin");

    const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

    const x = d3
      .scaleLinear()
      .domain(d3.extent(activeRows, (d) => d.stops_delta))
      .nice()
      .range([0, innerWidth]);

    const y = d3
      .scaleLinear()
      .domain(d3.extent(activeRows, (d) => d.crashes_delta))
      .nice()
      .range([innerHeight, 0]);

    g.append("g")
      .attr("transform", `translate(0,${innerHeight})`)
      .call(d3.axisBottom(x).tickFormat(fmtInt));

    g.append("g").call(d3.axisLeft(y).tickFormat(fmtInt));

    g.append("line")
      .attr("x1", x(0)).attr("x2", x(0))
      .attr("y1", 0).attr("y2", innerHeight)
      .attr("stroke", "#999").attr("stroke-width", 1);

    g.append("line")
      .attr("x1", 0).attr("x2", innerWidth)
      .attr("y1", y(0)).attr("y2", y(0))
      .attr("stroke", "#999").attr("stroke-width", 1);

    const tooltip = d3
      .select(containerRef.current)
      .append("div")
      .attr("class", "scatter-tooltip enforcement-tooltip")
      .style("position", "absolute")
      .style("pointer-events", "none")
      .style("display", "none");

    g.selectAll(".point")
      .data(activeRows)
      .join("circle")
      .attr("class", "point")
      .attr("cx", (d) => x(d.stops_delta))
      .attr("cy", (d) => y(d.crashes_delta))
      .attr("r", mode.pointRadius)
      .attr("fill", (d) => bivariateColorWithBreaks(d.stops_delta, d.crashes_delta, mode.stopsBreaks, mode.crashesBreaks))
      .attr("stroke", "#333")
      .attr("stroke-width", 0.5)
      .on("mouseenter", (event, d) => {
        const rect = containerRef.current.getBoundingClientRect();
        const tx = event.clientX - rect.left + 12;
        const ty = event.clientY - rect.top + 12;
        tooltip
          .style("display", "block")
          .style("left", `${tx}px`)
          .style("top", `${ty}px`)
          .html(deltaTooltipHTML(d, mode.subtitle(d)));
      })
      .on("mouseleave", () => tooltip.style("display", "none"));

    const { predict, r, r2, n } = linearRegression(activeRows, "stops_delta", "crashes_delta");
    const [r2Lo, r2Hi] = r2ConfidenceInterval(r, n);
    const [xMin, xMax] = x.domain();

    g.append("line")
      .attr("x1", x(xMin)).attr("x2", x(xMax))
      .attr("y1", y(predict(xMin))).attr("y2", y(predict(xMax)))
      .attr("stroke", TREND_COLOR)
      .attr("stroke-width", 2);

    g.append("text")
      .attr("x", innerWidth - 6)
      .attr("y", 14)
      .attr("text-anchor", "end")
      .attr("fill", TREND_COLOR)
      .style("font-size", "0.85rem")
      .text(`R² = ${r2.toFixed(4)}`);

    g.append("text")
      .attr("x", innerWidth - 6)
      .attr("y", 30)
      .attr("text-anchor", "end")
      .attr("fill", TREND_COLOR)
      .style("font-size", "0.75rem")
      .text(`95% CI: ${r2Lo.toFixed(4)} – ${r2Hi.toFixed(4)}`);

    g.append("text")
      .attr("x", innerWidth / 2)
      .attr("y", innerHeight + 42)
      .attr("text-anchor", "middle")
      .attr("fill", "#000")
      .text("Change in stops");

    g.append("text")
      .attr("transform", "rotate(-90)")
      .attr("x", -innerHeight / 2)
      .attr("y", -48)
      .attr("text-anchor", "middle")
      .attr("fill", "#000")
      .text("Change in crashes");
  }, [rows, hideOutliers]);

  return (
    <div>
      {mode.outlierField && (
        <div className="enforcement-map-controls">
          <label className="map-filter-toggle">
            <input
              type="checkbox"
              checked={hideOutliers}
              onChange={(e) => setHideOutliers(e.target.checked)}
            />
            Hide the districts where stops fell the most (bottom 0.5%)
          </label>
        </div>
      )}
      <div ref={containerRef} style={{ position: "relative" }}>
        <svg ref={ref} />
      </div>
      <p className="subtitle">
        {mode.caption}, plotted by how its stops and crashes each changed
        from 2019 to the 2022&ndash;24 average, colored the same way as the
        map above. The red line is the least-squares fit across all points;
        R&sup2; shows how much of the variation in crash change it explains
        (values near 0 mean essentially none). The 95% confidence interval
        beneath it is the margin of error on that value; a range that starts
        at 0 means the data can&rsquo;t rule out no relationship at all.
      </p>
    </div>
  );
};

export default BivariateScatter;
