import Plot from "../Plot";
import { useQueryClient } from "@tanstack/react-query";
import type { SymbolSummaryRow } from "@shared/types";
import { useFilterStore } from "../../store/filterStore";
import { useAvailableWindows } from "../../hooks/useAvailableWindows";
import { symbolSummaryQueryKey } from "../../hooks/useSymbolSummary";

/**
 * Convert an offset like "1w" to a numeric value in days for x-axis ordering.
 */
function offsetToNumericDays(offset: string): number {
	const match = offset.match(/^(\d+)([a-z]+)$/i);
	if (!match) return 0;
	const value = parseInt(match[1], 10);
	const unit = match[2].toLowerCase();
	if (unit === "w") return value * 7;
	if (unit === "d") return value;
	if (unit === "m") return value * 30;
	if (unit === "h") return value;
	return value;
}

export function CoverageVsWindowLine() {
	const qc = useQueryClient();
	const selected = useFilterStore((s) => s.selectedSymbols);
	const dataset = useFilterStore((s) => s.selectedDataset);
	const { data: windows } = useAvailableWindows();

	if (!windows) return <div>Loading windows…</div>;

	const preConfigs = windows.preOffsets.map((pre) => ({ pre, post: null }));

	const rowsByWindow = preConfigs.map(
		(cfg) =>
			qc.getQueryData<SymbolSummaryRow[]>(
				symbolSummaryQueryKey(dataset, cfg.pre, null),
			) ?? [],
	);

	const xValues = windows.preOffsets.map(offsetToNumericDays);

	const aggregate = {
		type: "scatter" as const,
		mode: "lines+markers" as const,
		name: "all symbols (mean)",
		x: xValues,
		y: rowsByWindow.map((rows) =>
			rows.length
				? rows.reduce((s, r) => s + r.coverage_rate, 0) / rows.length
				: 0,
		),
		line: { width: 3, color: "black" },
	};

	const perSymbol = selected.map((sym) => ({
		type: "scatter" as const,
		mode: "lines+markers" as const,
		name: sym,
		x: xValues,
		y: rowsByWindow.map((rows) => {
			const r = rows.find((x) => x.symbol === sym);
			return r?.coverage_rate ?? 0;
		}),
	}));

	return (
		<div data-testid="plot-m">
			<Plot
				data={[aggregate, ...perSymbol]}
				layout={{
					title: { text: "Plot M — Coverage vs window length" },
					height: 320,
					margin: { l: 50, r: 20, t: 40, b: 40 },
					xaxis: {
						title: { text: "Window (days)" },
						tickmode: "array",
						tickvals: xValues,
						ticktext: windows.preOffsets,
					},
					yaxis: {
						title: { text: "Coverage (proportion)" },
						range: [0, 1.05],
					},
				}}
				style={{ width: "100%" }}
			/>
		</div>
	);
}
