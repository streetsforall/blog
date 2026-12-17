// Aggregates precinct_level_annual.json (LAPD division x year totals) into
// one stops/crashes change-since-2019 row per precinct, using the same
// "2019 -> 2022-24 avg" methodology as the reporting-district geojson.

export const loadPrecinctDeltas = () =>
  fetch("/data/enforcement/precinct_level_annual.json")
    .then((res) => res.json())
    .then((rows) => {
      const byArea = new Map();
      for (const row of rows) {
        if (!byArea.has(row.area_id)) byArea.set(row.area_id, {});
        byArea.get(row.area_id)[row.year] = row;
      }

      return Array.from(byArea.entries()).map(([area_id, years]) => {
        const y19 = years[2019];
        const avg = (key) => (years[2022][key] + years[2023][key] + years[2024][key]) / 3;

        return {
          area_id,
          area_name: y19.area_name,
          stops_2019: y19.stops,
          crashes_2019: y19.ksi_crashes,
          stops_delta: avg("stops") - y19.stops,
          crashes_delta: avg("ksi_crashes") - y19.ksi_crashes,
        };
      });
    });
