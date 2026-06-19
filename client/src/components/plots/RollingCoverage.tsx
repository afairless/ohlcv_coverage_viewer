import { useState, useCallback, useMemo } from "react";
import Plot from "../Plot";
import { useSymbolEvents } from "../../hooks/useSymbolEvents";
import { useCategories } from "../../hooks/useCategories";
import {
	rollingCoverageBySector,
	rollingCoverageBySubSectors,
	UNIVERSE_LABEL,
} from "../../utils/coverageByMonth";
import type { MonthlyCoverageGroup } from "../../utils/coverageByMonth";
import { SECTOR_COLORS, shadeOfColor } from "../../utils/sectorPalette";
import type { SymbolCategory } from "@shared/types";
import type { LegendClickEvent } from "plotly.js";

/** Separator between sector and sub-sector in prefixed trace names. */
const SUB_SECTOR_SEP = " ⟶ ";

/**
 * Build a Map from any trace name (sector or sub-sector prefix) to its
 * parent sector name. Used by the legend click handler to resolve which
 * sector to expand or collapse.
 *
 * - Bare sector names map to themselves (identity).
 * - Prefixed sub-sector names ("Sector ⟶ SubSector") map to the parent sector.
 */
export function buildNameToSectorMap(
	categories: SymbolCategory[],
): Map<string, string> {
	const map = new Map<string, string>();
	// Sector names → self (identity mapping for collapsed state)
	for (const { sector } of categories) {
		if (!map.has(sector)) map.set(sector, sector);
	}
	// Prefixed sub-sector names → parent sector
	for (const { sector, sub_sector } of categories) {
		if (sub_sector) {
			const name = `${sector}${SUB_SECTOR_SEP}${sub_sector}`;
			if (!map.has(name)) map.set(name, sector);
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
	const { data: symbolEventData } = useSymbolEvents();
	const { data: categories } = useCategories();
	const [expandedSectors, setExpandedSectors] = useState<Set<string>>(
		new Set(),
	);

	// Build name→sector lookup — safe to call even with empty / null categories
	const cats = categories ?? [];
	const nameToSector = useMemo(() => buildNameToSectorMap(cats), [cats]);

	// Compute sector groups once. Must be before early return (hooks rule).
	const allSectorGroups = useMemo(
		() =>
			symbolEventData ? rollingCoverageBySector(symbolEventData, cats) : [],
		[symbolEventData, cats],
	);

	// Build a lookup Map for O(1) sector access
	const sectorGroupMap = useMemo(() => {
		const m = new Map<string, MonthlyCoverageGroup>();
		for (const g of allSectorGroups) m.set(g.name, g);
		return m;
	}, [allSectorGroups]);

	// Pre-compute sub-sector groups per expanded sector (dedup, not cross-render cache)
	const subGroupCache = useMemo(() => {
		const cache = new Map<string, MonthlyCoverageGroup[]>();
		if (!symbolEventData) return cache;
		for (const sector of expandedSectors) {
			cache.set(
				sector,
				rollingCoverageBySubSectors(symbolEventData, cats, sector),
			);
		}
		return cache;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [symbolEventData, cats, [...expandedSectors].sort().join(",")]);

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

	if (!symbolEventData) {
		return <div data-testid="plot-j">Loading...</div>;
	}

	const sectorList = uniqueSectors(cats);
	const universeGroup = allSectorGroups[0];

	const sectorTraceCount = sectorList.length;

	// Build the traces array: sector/sub-sector traces first, universe last.
	const allTraces: Plotly.Data[] = [];

	const sectorIndexMap = new Map<string, number>();
	sectorList.forEach((s, i) => sectorIndexMap.set(s, i));

	for (const sector of sectorList) {
		const colorIndex = sectorIndexMap.get(sector) ?? 0;
		if (expandedSectors.has(sector)) {
			// Expanded: show sub-sector traces for this sector
			const subGroups = subGroupCache.get(sector) ?? [];
			if (subGroups.length === 0) {
				// No sub-sectors for this sector — fall back to showing
				// the sector aggregate trace (expand is a no-op)
				const sectorGroup = sectorGroupMap.get(sector);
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
			} else {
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
						name: `${sector}${SUB_SECTOR_SEP}${subGroups[i].name}`,
						x: subGroups[i].months,
						y: subGroups[i].coverage,
						line: { color: shade, width: 1.5 },
						marker: { symbol: "circle", size: 2 },
						opacity: 0.6,
						// Trace name already includes sector prefix, so hovertemplate
						// uses fullData.name which resolves to the full prefixed name.
						hovertemplate: `<b>%{fullData.name}</b><br>Coverage: %{y:.1%}<extra></extra>`,
					} as Plotly.Data);
				}
			}
		} else if (expandedSectors.size === 0) {
			// Default view: all sector aggregates visible
			const sectorGroup = sectorGroupMap.get(sector);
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

	const subtitleText =
		expandedSectors.size > 0
			? "Showing sub-sectors: " +
				[...expandedSectors].sort().slice(0, 3).join(", ") +
				(expandedSectors.size > 3 ? "…" : "")
			: categories === undefined
				? "Loading categories…"
				: sectorTraceCount === 0
					? "No sector data available"
					: "Click a sector in the legend to expand its sub-sectors; click again to collapse";

	return (
		<div
			data-testid="plot-j"
			style={{ display: "flex", flexDirection: "column" }}
		>
			{expandedSectors.size > 0 && (
				<button
					onClick={() => setExpandedSectors(new Set())}
					aria-label="Show all sectors"
					style={{
						marginBottom: 8,
						cursor: "pointer",
						font: "inherit",
						alignSelf: "flex-start",
					}}
				>
					Show all sectors
				</button>
			)}
			<Plot
				data={allTraces}
				layout={{
					title: {
						text:
							"Plot J — Monthly coverage: Sectors" +
							"<br><sub>" +
							subtitleText +
							"</sub>",
					},
					height: 420,
					margin: { l: 50, r: 20, t: 95, b: 40 },
					yaxis: { title: { text: "coverage rate" }, range: [0, 1.05] },
					hovermode: "closest",
				}}
				style={{ width: "100%" }}
				onLegendClick={onLegendClick}
			/>
		</div>
	);
}
