import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { buildAllWindowConfigs, type SymbolSummaryRow } from "@shared/types";
import { useFilterStore } from "../../store/filterStore";
import { useAvailableWindows } from "../../hooks/useAvailableWindows";
import { symbolSummaryQueryKey } from "../../hooks/useSymbolSummary";
import { CoverageVsWindowLine } from "../plots/CoverageVsWindowLine";
import { CrossWindowHeatmap } from "../plots/CrossWindowHeatmap";

const DASH = "—";

function ComparisonTable() {
	const qc = useQueryClient();
	const selected = useFilterStore((s) => s.selectedSymbols);
	const dataset = useFilterStore((s) => s.selectedDataset);
	const { data: windows } = useAvailableWindows();

	if (!windows) return <div>Loading windows…</div>;
	if (!selected.length)
		return <div>Select symbols to populate the comparison table.</div>;

	const preConfigs = windows.preOffsets.map((pre) => ({ pre, post: null }));
	const summaries = preConfigs.map(
		(cfg) =>
			qc.getQueryData<SymbolSummaryRow[]>(
				symbolSummaryQueryKey(dataset, cfg.pre, null),
			) ?? [],
	);

	function cell(sym: string, idx: number): ReactNode {
		const s = summaries[idx].find((r) => r.symbol === sym);
		if (!s) return DASH;
		return (
			<>
				<div>{(s.coverage_rate * 100).toFixed(1)}%</div>
				<div style={{ fontSize: "0.75em", color: "#666" }}>
					{s.dates_present.toLocaleString()} / {s.total_dates.toLocaleString()}
				</div>
			</>
		);
	}

	return (
		<table
			style={{ borderCollapse: "collapse" }}
			data-testid="comparison-table"
		>
			<thead>
				<tr>
					<th style={{ textAlign: "left", padding: "0.25rem 0.5rem" }}>
						Symbol
					</th>
					{preConfigs.map((cfg) => (
						<th key={cfg.pre} style={{ padding: "0.25rem 0.5rem" }}>
							{cfg.pre}
						</th>
					))}
				</tr>
			</thead>
			<tbody>
				{selected.map((sym) => (
					<tr key={sym}>
						<td style={{ padding: "0.25rem 0.5rem" }}>{sym}</td>
						{preConfigs.map((_, i) => (
							<td
								key={i}
								style={{
									padding: "0.25rem 0.5rem",
									textAlign: "right",
									fontVariantNumeric: "tabular-nums",
								}}
							>
								{cell(sym, i)}
							</td>
						))}
					</tr>
				))}
			</tbody>
		</table>
	);
}

export function WindowTab() {
	return (
		<div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
			<CrossWindowHeatmap />
			<CoverageVsWindowLine />
			<ComparisonTable />
		</div>
	);
}
