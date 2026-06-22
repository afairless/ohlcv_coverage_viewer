import type {
	WindowConfig,
	SymbolSummaryRow,
	GapStatsRow,
	PresenceRow,
	SymbolEventRow,
	OutsideWindowRow,
	YearMonthCoverageRow,
	SymbolCategory,
	DatasetsResponse,
} from "@shared/types";
import { windowConfigKey } from "@shared/types";

async function get<T>(path: string): Promise<T> {
	const res = await fetch(path);
	if (!res.ok) {
		console.warn(`API error: GET ${path} → ${res.status} ${res.statusText}`);
		throw new Error(`API ${res.status}: ${path}`);
	}
	return res.json() as Promise<T>;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
	const res = await fetch(path, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});
	if (!res.ok) {
		const bodySize = JSON.stringify(body).length;
		console.warn(
			`API error: POST ${path} → ${res.status} ${res.statusText} (body=${bodySize}b)`,
		);
		throw new Error(`API ${res.status}: POST ${path}`);
	}
	return res.json() as Promise<T>;
}

function datasetParam(d?: string | null): string {
	return d ? `&dataset=${encodeURIComponent(d)}` : "";
}

export const api = {
	datasets: () => get<DatasetsResponse>("/api/datasets"),

	symbolSummary: (cfg: WindowConfig, dataset?: string | null) =>
		get<SymbolSummaryRow[]>(
			`/api/symbol-summary?${windowConfigKey(cfg)}${datasetParam(dataset)}`,
		),

	gapStats: (cfg: WindowConfig, dataset?: string | null) =>
		get<GapStatsRow[]>(
			`/api/gap-stats?${windowConfigKey(cfg)}${datasetParam(dataset)}`,
		),

	yearMonthCoverage: (cfg: WindowConfig, symbols?: string[], dataset?: string | null) =>
		symbols
			? postJson<YearMonthCoverageRow[]>(
					`/api/year-month-coverage?${windowConfigKey(cfg)}${datasetParam(dataset)}`,
					{ symbols },
				)
			: get<YearMonthCoverageRow[]>(
					`/api/year-month-coverage?${windowConfigKey(cfg)}${datasetParam(dataset)}`,
				),

	// Symbol-keyed endpoints always go over POST. Plot A bin-clicks and Plot I
	// lasso selections can put thousands of tickers into selectedSymbols, which
	// would overrun the URL header limit Vite's dev proxy enforces.
	presence: (cfg: WindowConfig, symbols: string[], dataset?: string | null) =>
		postJson<PresenceRow[]>(
			`/api/presence?${windowConfigKey(cfg)}${datasetParam(dataset)}`,
			{ symbols },
		),

	symbolEvents: (cfg: WindowConfig, symbols?: string[], dataset?: string | null) =>
		symbols
			? postJson<SymbolEventRow[]>(
					`/api/symbol-events?${windowConfigKey(cfg)}${datasetParam(dataset)}`,
					{ symbols },
				)
			: get<SymbolEventRow[]>(
					`/api/symbol-events?${windowConfigKey(cfg)}${datasetParam(dataset)}`,
				),

	outsideWindow: (cfg: WindowConfig, symbols?: string[], dataset?: string | null) =>
		symbols
			? postJson<OutsideWindowRow[]>(
					`/api/outside-window?${windowConfigKey(cfg)}${datasetParam(dataset)}`,
					{ symbols },
				)
			: get<OutsideWindowRow[]>(
					`/api/outside-window?${windowConfigKey(cfg)}${datasetParam(dataset)}`,
				),

	categories: () => get<SymbolCategory[]>("/api/categories"),
};
