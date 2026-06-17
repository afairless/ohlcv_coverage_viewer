import type React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import {
	RollingCoverage,
	buildNameToSectorMap,
} from "../../src/components/plots/RollingCoverage";
import { useFilterStore } from "../../src/store/filterStore";
import { server } from "../mswServer";
import type { ScanIntervalRow, SymbolCategory } from "@shared/types";
import type { LegendClickEvent } from "plotly.js";

// Override global react-plotly.js mock (from setup.ts) to capture props
let capturedData: unknown = null;
let capturedLayout: unknown = null;
let capturedOnLegendClick: ((e: Readonly<LegendClickEvent>) => boolean) | null =
	null;

vi.mock("react-plotly.js", () => ({
	default: (props: {
		data: unknown;
		layout: unknown;
		onLegendClick: unknown;
	}) => {
		capturedData = props.data;
		capturedLayout = props.layout;
		capturedOnLegendClick = props.onLegendClick as (
			e: Readonly<LegendClickEvent>,
		) => boolean;
		return <div data-testid="plotly-mock" />;
	},
}));

const categoriesFixture: SymbolCategory[] = [
	{
		symbol: "nugt",
		sector: "Manufacturing",
		sub_sector: "Chemical Manufacturing",
	},
	{
		symbol: "spy",
		sector: "Finance and Insurance",
		sub_sector: "Funds, Trusts, and Other Financial Vehicles",
	},
	{
		symbol: "qqq",
		sector: "Finance and Insurance",
		sub_sector: "Securities and Commodity Exchanges",
	},
];

const scanIntervalFixture: ScanIntervalRow[] = [
	{
		symbol: "spy",
		end_date: "2025-01-01",
		total_dates: 100,
		dates_present: 98,
		all_ohlcv_dates_present: false,
	},
	{
		symbol: "spy",
		end_date: "2025-02-01",
		total_dates: 100,
		dates_present: 50,
		all_ohlcv_dates_present: false,
	},
	{
		symbol: "qqq",
		end_date: "2025-01-01",
		total_dates: 100,
		dates_present: 90,
		all_ohlcv_dates_present: false,
	},
	{
		symbol: "nugt",
		end_date: "2025-01-01",
		total_dates: 100,
		dates_present: 10,
		all_ohlcv_dates_present: false,
	},
];

/** Fixture with a sector whose symbols all have empty sub_sector. */
const noSubSectorCategoriesFixture: SymbolCategory[] = [
	{
		symbol: "nugt",
		sector: "Manufacturing",
		sub_sector: "Chemical Manufacturing",
	},
	{
		symbol: "spy",
		sector: "Mining",
		sub_sector: "",
	},
	{
		symbol: "gld",
		sector: "Mining",
		sub_sector: "",
	},
];

function Wrapper({ children }: { children: React.ReactNode }) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
	useFilterStore.getState().resetAll();
	capturedData = null;
	capturedLayout = null;
	capturedOnLegendClick = null;
});

describe("buildNameToSectorMap", () => {
	it("maps sector names to themselves (identity)", () => {
		const map = buildNameToSectorMap([
			{ symbol: "spy", sector: "Finance", sub_sector: "ETFs" },
		]);
		expect(map.get("Finance")).toBe("Finance");
	});

	it("maps prefixed sub-sector names to parent sector", () => {
		const map = buildNameToSectorMap([
			{ symbol: "spy", sector: "Finance", sub_sector: "ETFs" },
		]);
		expect(map.get("Finance ⟶ ETFs")).toBe("Finance");
	});

	it("handles multiple sectors without cross-contamination", () => {
		const map = buildNameToSectorMap([
			{ symbol: "spy", sector: "Finance", sub_sector: "ETFs" },
			{ symbol: "nugt", sector: "Mining", sub_sector: "Gold" },
		]);
		expect(map.get("Finance")).toBe("Finance");
		expect(map.get("Finance ⟶ ETFs")).toBe("Finance");
		expect(map.get("Mining")).toBe("Mining");
		expect(map.get("Mining ⟶ Gold")).toBe("Mining");
		expect(map.size).toBe(4);
	});

	it("omits prefixed entry when sub_sector is empty", () => {
		const map = buildNameToSectorMap([
			{ symbol: "spy", sector: "Finance", sub_sector: "" },
		]);
		expect(map.get("Finance")).toBe("Finance");
		expect(map.has("Finance ⟶ ")).toBe(false);
		expect(map.size).toBe(1);
	});

	it("returns empty map for empty categories", () => {
		const map = buildNameToSectorMap([]);
		expect(map.size).toBe(0);
	});
});

describe("RollingCoverage", () => {
	it("renders loading state when data is undefined", () => {
		render(<RollingCoverage />, { wrapper: Wrapper });
		expect(screen.getByTestId("plot-j").textContent).toMatch(/Loading/i);
	});

	it("default view shows one trace per sector plus universe", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedData).not.toBeNull());
		const traces = capturedData as unknown[];
		// With our fixture there are 2 sectors (Finance and Insurance,
		// Manufacturing), so we expect 3 traces (2 sector + 1 universe).
		expect(traces.length).toBe(3);
	});

	it("last trace is the universe (black, width 3)", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedData).not.toBeNull());
		const traces = capturedData as unknown[];
		const lastTrace = traces[traces.length - 1] as Record<string, unknown>;
		expect(lastTrace.name).toBe("all symbols");
		const line = lastTrace.line as Record<string, unknown>;
		expect(line.color).toBe("black");
		expect(line.width).toBe(3);
	});

	it("first trace is a sector trace (not universe)", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedData).not.toBeNull());
		const traces = capturedData as unknown[];
		const firstTrace = traces[0] as Record<string, unknown>;
		expect(firstTrace.name).not.toBe("all symbols");
	});

	it("categories loading guard: onLegendClick returns false when categories are null", async () => {
		// Only return scan-interval data, let categories be loading (undefined)
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			// Override categories to return nothing so it stays loading
			http.get("/api/categories", () => new Promise(() => {})), // never resolves
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());
		const result = capturedOnLegendClick!({
			event: new MouseEvent("click") as unknown as MouseEvent,
			node: {} as Plotly.PlotlyHTMLElement,
			curveNumber: 0,
			expandedIndex: 0,
			data: [{ name: "Manufacturing" }] as Plotly.Data[],
			fullData: [],
			frames: [],
			layout: {} as Plotly.Layout,
			config: {} as Plotly.Config,
			fullLayout: {} as Plotly.Layout,
		});
		expect(result).toBe(false);
	});

	it("legend click on universe trace does nothing", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// The universe trace is the last one in the data array
		const dataArray = capturedData as unknown[];
		const universeIdx = dataArray.length - 1;

		const result = capturedOnLegendClick!({
			event: new MouseEvent("click") as unknown as MouseEvent,
			node: {} as Plotly.PlotlyHTMLElement,
			curveNumber: universeIdx,
			expandedIndex: 0,
			data: [{ name: "all symbols" }] as Plotly.Data[],
			fullData: [],
			frames: [],
			layout: {} as Plotly.Layout,
			config: {} as Plotly.Config,
			fullLayout: {} as Plotly.Layout,
		});
		expect(result).toBe(false);
	});

	it("layout has correct hovermode and height", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedLayout).not.toBeNull());
		const layout = capturedLayout as Record<string, unknown>;
		expect(layout.hovermode).toBe("closest");
		expect(layout.height).toBe(420);
	});

	it("sector traces have hovertemplate with fullData.name", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });

		await waitFor(() => expect(capturedData).not.toBeNull());
		const traces = capturedData as Array<Record<string, unknown>>;
		for (let i = 0; i < traces.length - 1; i++) {
			const t = traces[i];
			if (t.name !== "all symbols") {
				expect(t.hovertemplate).toContain("fullData.name");
			}
		}
	});

	it("universe trace has hovertemplate with fullData.name", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedData).not.toBeNull());
		const traces = capturedData as Array<Record<string, unknown>>;
		const universeTrace = traces[traces.length - 1];
		expect(universeTrace.hovertemplate).toContain("fullData.name");
	});

	it("legend click expands a sector (trace count increases)", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Default view: 2 sector traces + 1 universe = 3
		expect((capturedData as unknown[]).length).toBe(3);

		// Click on the first sector trace (Manufacturing)
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		// After expand: Manufacturing sub-sector + universe = 2 traces
		// Finance and Insurance is hidden (non-expanded sector)
		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(2);
		});
	});

	it("legend click collapses a sub-sector (trace count returns to default)", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Default view: 3 traces
		expect((capturedData as unknown[]).length).toBe(3);

		// Expand Manufacturing first
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		// Wait for re-render with expanded state (Manufacturing sub-sector + universe)
		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(2);
		});

		// Now click on the sub-sector trace (Manufacturing ⟶ Chemical Manufacturing)
		// to collapse it back
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing ⟶ Chemical Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		// After collapse: back to 2 sector traces + 1 universe = 3
		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(3);
		});
	});

	it("sub-sector traces have prefixed names", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Expand Manufacturing to see sub-sector trace names
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		await waitFor(() => {
			const traces = capturedData as Array<Record<string, unknown>>;
			expect(traces[0].name).toBe("Manufacturing ⟶ Chemical Manufacturing");
		});
	});

	it("sub-sector traces have no legendgroup or legendgrouptitle", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Expand Manufacturing to see sub-sector trace properties
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		await waitFor(() => {
			const traces = capturedData as Array<Record<string, unknown>>;
			const subSectorTrace = traces[0];
			expect(subSectorTrace.legendgroup).toBeUndefined();
			expect(subSectorTrace.legendgrouptitle).toBeUndefined();
		});
	});

	it("expanding a sector with no sub-sectors shows its aggregate (fallback), hides other sectors", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () =>
				HttpResponse.json(noSubSectorCategoriesFixture),
			),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Default view: 2 sectors + 1 universe = 3
		expect((capturedData as unknown[]).length).toBe(3);

		// Click on Mining (curveNumber 1) — Mining has no sub-sectors
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 1,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Mining" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		// After expand: Mining aggregate (fallback) + universe = 2 traces.
		// Manufacturing is hidden because expandedSectors.size > 0 and it's not expanded.
		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(2);
		});
	});

	it("subtitle shows loading message when categories are loading", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			// Categories never resolves — stays in loading state
			http.get("/api/categories", () => new Promise(() => {})),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedLayout).not.toBeNull());
		const title = (capturedLayout as Record<string, unknown>).title as Record<
			string,
			unknown
		>;
		expect((title.text as string).replace(/<[^>]*>/g, "")).toContain(
			"Loading categories",
		);
	});

	it("subtitle shows no-data message when categories are empty", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json([])),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedLayout).not.toBeNull());
		const title = (capturedLayout as Record<string, unknown>).title as Record<
			string,
			unknown
		>;
		expect((title.text as string).replace(/<[^>]*>/g, "")).toContain(
			"No sector data available",
		);
	});

	it("subtitle shows expand hint when sectors are present", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedLayout).not.toBeNull());
		const title = (capturedLayout as Record<string, unknown>).title as Record<
			string,
			unknown
		>;
		expect((title.text as string).replace(/<[^>]*>/g, "")).toContain(
			"click again to collapse",
		);
	});

	it("clicking one sector hides other sectors", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Default: 3 traces
		expect((capturedData as unknown[]).length).toBe(3);

		// Click Manufacturing
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		await waitFor(() => {
			const traces = capturedData as Array<Record<string, unknown>>;
			// Manufacturing sub-sector + universe = 2 traces
			expect(traces.length).toBe(2);
			// Finance and Insurance aggregate should NOT be present
			const names = traces.map((t) => t.name);
			expect(names).not.toContain("Finance and Insurance");
			expect(names).toContain("all symbols");
			expect(names).toContain("Manufacturing ⟶ Chemical Manufacturing");
		});
	});

	it("clicking two sectors shows sub-sectors for both", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Click Manufacturing
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(2);
		});

		// Now click Finance and Insurance
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		// 3 sub-sector traces + universe = 4
		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(4);
		});
	});

	it("clicking an active sector removes it", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Activate Manufacturing
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(2);
		});

		// Activate Finance and Insurance too
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [{ name: "Finance and Insurance" }] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(4);
		});

		// Click Manufacturing sub-sector to remove it
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing ⟶ Chemical Manufacturing" },
					{
						name: "Finance and Insurance ⟶ Funds, Trusts, and Other Financial Vehicles",
					},
					{
						name: "Finance and Insurance ⟶ Securities and Commodity Exchanges",
					},
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		// Only Finance sub-sectors + universe = 3
		await waitFor(() => {
			const traces = capturedData as Array<Record<string, unknown>>;
			expect(traces.length).toBe(3);
			const names = traces.map((t) => t.name);
			expect(names).not.toContain("Manufacturing ⟶ Chemical Manufacturing");
			expect(names).toContain(
				"Finance and Insurance ⟶ Funds, Trusts, and Other Financial Vehicles",
			);
			expect(names).toContain("all symbols");
		});
	});

	it("deselecting last sector returns to default view", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Default: 3 traces
		expect((capturedData as unknown[]).length).toBe(3);

		// Activate Manufacturing
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(2);
		});

		// Click Manufacturing sub-sector to collapse it back (deselect last sector)
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing ⟶ Chemical Manufacturing" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		// Back to default: 3 traces (all sector aggregates restored)
		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(3);
		});
	});

	it('"Show all sectors" button is visible when sectors are active', async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Initially button is hidden
		expect(
			screen.queryByRole("button", { name: /show all sectors/i }),
		).toBeNull();

		// Expand Manufacturing
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		// Button should now be visible
		await waitFor(() => {
			expect(
				screen.getByRole("button", { name: /show all sectors/i }),
			).toBeInTheDocument();
		});
	});

	it('"Show all sectors" button is hidden in default view', async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedLayout).not.toBeNull());

		expect(
			screen.queryByRole("button", { name: /show all sectors/i }),
		).toBeNull();
	});

	it('"Show all sectors" button is hidden during loading', async () => {
		// No scan data → loading state
		render(<RollingCoverage />, { wrapper: Wrapper });

		expect(
			screen.queryByRole("button", { name: /show all sectors/i }),
		).toBeNull();
	});

	it('"Show all sectors" button resets to default', async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Expand Manufacturing
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(2);
		});

		// Click the "Show all sectors" button
		await act(async () => {
			const btn = screen.getByRole("button", { name: /show all sectors/i });
			btn.click();
		});

		// All sector aggregates restored (3 traces)
		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(3);
		});
	});

	it('"Show all sectors" button hides after reset', async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Expand Manufacturing
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		await waitFor(() => {
			expect(
				screen.getByRole("button", { name: /show all sectors/i }),
			).toBeInTheDocument();
		});

		// Click the button
		await act(async () => {
			screen.getByRole("button", { name: /show all sectors/i }).click();
		});

		// Button should disappear
		await waitFor(() => {
			expect(
				screen.queryByRole("button", { name: /show all sectors/i }),
			).toBeNull();
		});
	});

	it("subtitle shows active sector names when sectors are expanded", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Expand Manufacturing
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		await waitFor(() => {
			const title = (capturedLayout as Record<string, unknown>).title as Record<
				string,
				unknown
			>;
			const text = (title.text as string).replace(/<[^>]*>/g, "");
			expect(text).toContain("Showing sub-sectors");
			expect(text).toContain("Manufacturing");
		});
	});

	it("subtitle reverts to default hint after 'Show all sectors' click", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Expand Manufacturing
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		await waitFor(() => {
			const title = (capturedLayout as Record<string, unknown>).title as Record<
				string,
				unknown
			>;
			expect((title.text as string).replace(/<[^>]*>/g, "")).toContain(
				"Showing sub-sectors",
			);
		});

		// Click "Show all sectors" button
		await act(async () => {
			screen.getByRole("button", { name: /show all sectors/i }).click();
		});

		await waitFor(() => {
			const title = (capturedLayout as Record<string, unknown>).title as Record<
				string,
				unknown
			>;
			expect((title.text as string).replace(/<[^>]*>/g, "")).toContain(
				"click again to collapse",
			);
		});
	});

	it("universe click still no-op when other sectors active", async () => {
		server.use(
			http.get("/api/scan-intervals", () =>
				HttpResponse.json(scanIntervalFixture),
			),
			http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
		);
		render(<RollingCoverage />, { wrapper: Wrapper });
		await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

		// Expand Manufacturing
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 0,
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing" },
					{ name: "Finance and Insurance" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(2);
		});

		// Click the universe trace (last curveNumber in current data)
		await act(async () => {
			capturedOnLegendClick!({
				event: new MouseEvent("click") as unknown as MouseEvent,
				node: {} as Plotly.PlotlyHTMLElement,
				curveNumber: 1, // universe is now index 1 (0 = sub-sector)
				expandedIndex: 0,
				data: [
					{ name: "Manufacturing ⟶ Chemical Manufacturing" },
					{ name: "all symbols" },
				] as Plotly.Data[],
				fullData: [],
				frames: [],
				layout: {} as Plotly.Layout,
				config: {} as Plotly.Config,
				fullLayout: {} as Plotly.Layout,
			});
		});

		// Trace count unchanged
		await waitFor(() => {
			expect((capturedData as unknown[]).length).toBe(2);
		});
	});
});
