import React, { useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import "./enforcement_map.css";
import {
  BIVARIATE_COLORS,
  STOPS_BREAKS,
  CRASHES_BREAKS,
  PRECINCT_STOPS_BREAKS,
  PRECINCT_CRASHES_BREAKS,
  buildBivariateFillColorExpression,
  buildBivariateMatchExpression,
  deltaTooltipHTML,
} from "./bivariateScale";
import { loadPrecinctDeltas } from "./precinctData";

// Both granularities are drawn from the same reporting-district geometry
// (there's no separate precinct-boundary file) - the "precinct" mode just
// colors every district by its precinct's aggregate instead of its own.
const GRANULARITIES = {
  rd: {
    keyField: "reporting_district",
    stopsBreaks: STOPS_BREAKS,
    crashesBreaks: CRASHES_BREAKS,
    loadRows: null,
    subtitle: (p) => `RD ${p.reporting_district}`,
    caption: `Click a reporting district for its totals.`,
  },
  precinct: {
    keyField: "area_id",
    stopsBreaks: PRECINCT_STOPS_BREAKS,
    crashesBreaks: PRECINCT_CRASHES_BREAKS,
    loadRows: loadPrecinctDeltas,
    subtitle: () => null,
    caption: `Every reporting district in a precinct shares that precinct's
      totals. Hover anywhere within a precinct to outline it and see its
      citywide stop and KSI crash change since 2019.`,
  },
};

const popupHTML = (mode, d) => deltaTooltipHTML(d, mode.subtitle(d));

const BivariateMap = ({ granularity = "rd" }) => {
  const mode = GRANULARITIES[granularity];
  const mapRef = useRef();
  const containerRef = useRef();
  const lookupRef = useRef(null);
  const [loaded, setLoaded] = useState(false);
  const [lookupRows, setLookupRows] = useState(null);

  useEffect(() => {
    if (!mode.loadRows) return;
    setLookupRows(null);
    mode.loadRows().then(setLookupRows);
  }, [granularity]);

  useEffect(() => {
    lookupRef.current = mode.loadRows && lookupRows
      ? new Map(lookupRows.map((r) => [r[mode.keyField], r]))
      : null;
  }, [lookupRows, granularity]);

  useEffect(() => {
    mapboxgl.accessToken = import.meta.env.PUBLIC_MAPBOX_ACCESS_TOKEN;

    mapRef.current = new mapboxgl.Map({
      container: containerRef.current,
      style: "mapbox://styles/jawshv/ckrfuew3j1n8j17o1bppw1n5z",
      center: [-118.35, 34.02],
      zoom: 10,
    });

    mapRef.current.on("load", () => {
      mapRef.current.addSource("areas", {
        type: "geojson",
        data: "/data/enforcement/reporting_district_summary.geojson",
      });

      mapRef.current.addLayer({
        id: "areas-fill",
        type: "fill",
        source: "areas",
        paint: {
          "fill-color": "#cccccc",
          "fill-opacity": 0.75,
        },
      });

      mapRef.current.addLayer({
        id: "areas-line",
        type: "line",
        source: "areas",
        paint: {
          "line-color": "#000",
          "line-opacity": 0.15,
          "line-width": 0.5,
        },
      });

      // Outlines whichever key (a single district, or a whole precinct's
      // worth of districts) is currently hovered.
      mapRef.current.addLayer({
        id: "areas-highlight",
        type: "line",
        source: "areas",
        filter: ["==", ["get", mode.keyField], -1],
        paint: {
          "line-color": "#000",
          "line-opacity": 0.6,
          "line-width": 2,
        },
      });

      const hoverPopup = new mapboxgl.Popup({
        closeButton: false,
        closeOnClick: false,
      });

      mapRef.current.on("mousemove", "areas-fill", (e) => {
        const props = e.features[0].properties;
        const key = props[mode.keyField];
        const data = lookupRef.current ? lookupRef.current.get(key) : props;
        if (!data) return;

        mapRef.current.getCanvas().style.cursor = "pointer";
        mapRef.current.setFilter("areas-highlight", ["==", ["get", mode.keyField], key]);
        hoverPopup.setLngLat(e.lngLat).setHTML(popupHTML(mode, data)).addTo(mapRef.current);
      });

      mapRef.current.on("mouseleave", "areas-fill", () => {
        mapRef.current.getCanvas().style.cursor = "";
        mapRef.current.setFilter("areas-highlight", ["==", ["get", mode.keyField], -1]);
        hoverPopup.remove();
      });

      setLoaded(true);
    });

    return () => mapRef.current?.remove();
  }, [granularity]);

  useEffect(() => {
    if (!loaded) return;
    if (mode.loadRows && !lookupRows) return;

    const colorExpression = mode.loadRows
      ? buildBivariateMatchExpression("area_id", lookupRows, (r) => r.area_id, mode.stopsBreaks, mode.crashesBreaks)
      : buildBivariateFillColorExpression("stops_delta", mode.stopsBreaks, "crashes_delta", mode.crashesBreaks);

    mapRef.current.setPaintProperty("areas-fill", "fill-color", colorExpression);
  }, [loaded, lookupRows, granularity]);

  return (
    <div>
      <div className="enforcement-map-wrap">
        <div ref={containerRef} className="enforcement-map-container" />
        <div className="bivariate-legend">
          <div className="bivariate-legend-main">
            <div className="bivariate-legend-yaxis">
              <span className="bivariate-legend-arrow">&uarr;</span>
              <span className="bivariate-legend-vtext">Crashes</span>
            </div>
            <div className="bivariate-legend-grid">
              {[2, 1, 0].map((crashClass) => (
                <div className="bivariate-legend-row" key={crashClass}>
                  {[0, 1, 2].map((stopClass) => (
                    <div
                      key={stopClass}
                      className="bivariate-legend-cell"
                      style={{ backgroundColor: BIVARIATE_COLORS[stopClass][crashClass] }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="bivariate-legend-xlabel">Stops &rarr;</div>
        </div>
      </div>
      <p className="subtitle">
        Each district is colored by how its stops and crashes have each
        changed since 2019 &mdash; purple means both rose (or fell least),
        teal blue means crashes rose while stops fell, magenta/pink means
        stops rose while crashes fell, and light gray means both fell the
        most. {mode.caption}
      </p>
    </div>
  );
};

export default BivariateMap;
