import { useState, useCallback } from "react";
import Plot from "../Plot";
import { useScanIntervals } from "../../hooks/useScanIntervals";
import { useCategories } from "../../hooks/useCategories";
import {
  rollingCoverageBySector,
  rollingCoverageBySubSectors,
  UNIVERSE_LABEL,
} from "../../utils/coverageByMonth";
import { SECTOR_COLORS, shadeOfColor } from "../../utils/sectorPalette";
import type { SymbolCategory } from "@shared/types";
import type { LegendClickEvent } from "plotly.js";

/**
 * Build a Map from any trace name (sector or sub-sector) to its parent
 * sector name. Used by the legend click handler to resolve which sector
 * to expand or collapse.
 */
function buildNameToSectorMap(
  categories: SymbolCategory[],
): Map<string, string> {
  const map = new Map<string, string>();
  // Sector names (self-mapping)
  for (const { sector } of categories) {
    if (!map.has(sector)) {
      map.set(sector, sector);
    }
  }
  // Sub-sector names → parent sector
  for (const { sector, sub_sector } of categories) {
    if (sub_sector && !map.has(sub_sector)) {
      map.set(sub_sector, sector);
    }
  }
  return map;
}

/** Get the set of unique sectors from categories, preserving insertion order. */
function uniqueSectors(categories: SymbolCategory[]): string[] {
  const seen = new Set<string>();
  const sectors: string[] = [];
  for (const { sector } of categories) {
    if (!seen.has(sector)) {
      seen.add(sector);
      sectors.push(sector);
    }
  }
  return sectors.sort();
}

export function RollingCoverage() {
  const { data: scanData } = useScanIntervals();
  const { data: categories } = useCategories();
  const [expandedSectors, setExpandedSectors] = useState<Set<string>>(
    new Set(),
  );

  // Build name→sector lookup — safe to call even with empty / null categories
  const cats = categories ?? [];
  const nameToSector = buildNameToSectorMap(cats);

  const onLegendClick = useCallback(
    (e: Readonly<LegendClickEvent>): boolean => {
      // Guard: if categories haven't loaded yet, ignore clicks
      if (!categories) return false;

      // Use e.data[e.curveNumber] to get the clicked trace
      const trace = e.data[e.curveNumber];
      if (!trace || trace.name === UNIVERSE_LABEL) return false;

      const clickedName = trace.name as string;
      const sector = nameToSector.get(clickedName);
      if (!sector) return false;

      setExpandedSectors((prev) => {
        const next = new Set(prev);
        if (next.has(sector)) {
          next.delete(sector); // Collapse
        } else {
          next.add(sector); // Expand
        }
        return next;
      });

      return false; // Prevent Plotly's default visibility toggle
    },
    [categories, nameToSector],
  );

  if (!scanData) {
    return <div data-testid="plot-j">Loading...</div>;
  }

  const sectorList = uniqueSectors(cats);
  const sectorTraceCount = sectorList.length;
  const universeGroup = rollingCoverageBySector(scanData, cats)[0];

  // Build the traces array: sector/sub-sector traces first, universe last.
  const allTraces: Plotly.Data[] = [];

  const sectorIndexMap = new Map<string, number>();
  sectorList.forEach((s, i) => sectorIndexMap.set(s, i));

  for (const sector of sectorList) {
    const colorIndex = sectorIndexMap.get(sector) ?? 0;
    if (expandedSectors.has(sector)) {
      // Expanded: show sub-sector traces for this sector
      const subGroups = rollingCoverageBySubSectors(scanData, cats, sector);
      for (let i = 0; i < subGroups.length; i++) {
        const shade = shadeOfColor(
          SECTOR_COLORS[colorIndex],
          i,
          subGroups.length,
          0.6,
        );
        allTraces.push({
          type: "scatter",
          mode: "lines+markers",
          name: subGroups[i].name,
          legendgroup: sector,
          legendgrouptitle: { text: sector },
          showlegend: true,
          x: subGroups[i].months,
          y: subGroups[i].coverage,
          line: { color: shade, width: 1.5 },
          marker: { symbol: "circle", size: 2 },
          opacity: 0.6,
          hovertemplate: `<b>${sector}</b> → <b>%{fullData.name}</b><br>Coverage: %{y:.1%}<extra></extra>`,
        } as Plotly.Data);
      }
    } else {
      // Collapsed: show sector aggregate trace
      const sectorGroup = rollingCoverageBySector(scanData, cats).find(
        (g) => g.name === sector,
      );
      if (sectorGroup) {
        allTraces.push({
          type: "scatter",
          mode: "lines+markers",
          name: sector,
          x: sectorGroup.months,
          y: sectorGroup.coverage,
          line: { color: SECTOR_COLORS[colorIndex], width: 2 },
          marker: { symbol: "circle", size: 3 },
          opacity: 0.65,
          hovertemplate: `<b>%{fullData.name}</b><br>Coverage: %{y:.1%}<extra></extra>`,
        } as Plotly.Data);
      }
    }
  }

  // Universe trace last (highest z-order)
  allTraces.push({
    type: "scatter",
    mode: "lines+markers",
    name: UNIVERSE_LABEL,
    x: universeGroup.months,
    y: universeGroup.coverage,
    line: { color: "black", width: 3 },
    marker: { symbol: "circle", size: 3 },
    opacity: 0.85,
    hovertemplate: `%{y:.2%}<extra>%{fullData.name}</extra>`,
  } as Plotly.Data);

  const loadingText =
    sectorTraceCount === 0
      ? "Click a sector in the legend to expand its sub-sectors"
      : `Click a sector in the legend to expand its sub-sectors; click again to collapse`;

  return (
    <div data-testid="plot-j">
      <Plot
        data={allTraces}
        layout={{
          title: {
            text:
              "Plot J — Monthly coverage: Sectors" +
              "<br><sub>" +
              loadingText +
              "</sub>",
          },
          height: 420,
          margin: { l: 50, r: 20, t: 70, b: 40 },
          yaxis: { title: { text: "coverage rate" }, range: [0, 1.05] },
          hovermode: "closest",
        }}
        style={{ width: "100%" }}
        onLegendClick={onLegendClick}
      />
    </div>
  );
}
