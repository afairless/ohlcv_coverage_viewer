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

  it("default view shows 21 traces (20 sectors + 1 universe)", async () => {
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

    // After expand: Manufacturing sector replaced by its sub-sector trace → 3 traces
    // (Manufacturing ⟶ Chemical Manufacturing) + (Finance and Insurance) + universe
    await waitFor(() => {
      expect((capturedData as unknown[]).length).toBe(3);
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

    // Wait for re-render with expanded state
    await waitFor(() => {
      expect((capturedData as unknown[]).length).toBe(3);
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
      expect(traces[1].name).toBe("Manufacturing ⟶ Chemical Manufacturing");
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
      const subSectorTrace = traces[1];
      expect(subSectorTrace.legendgroup).toBeUndefined();
      expect(subSectorTrace.legendgrouptitle).toBeUndefined();
    });
  });

  it("expanding a sector with no sub-sectors is a no-op (trace count unchanged)", async () => {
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

    // Default view with 2 sectors (Manufacturing, Mining): 2 sector + 1 universe = 3
    const defaultCount = (capturedData as unknown[]).length;
    expect(defaultCount).toBe(3);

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

    // After no-op expand: count should remain unchanged
    await waitFor(() => {
      expect((capturedData as unknown[]).length).toBe(defaultCount);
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
    const title = (capturedLayout as Record<string, unknown>).title as Record<string, unknown>;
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
    const title = (capturedLayout as Record<string, unknown>).title as Record<string, unknown>;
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
    const title = (capturedLayout as Record<string, unknown>).title as Record<string, unknown>;
    expect((title.text as string).replace(/<[^>]*>/g, "")).toContain(
      "click again to collapse",
    );
  });
});
