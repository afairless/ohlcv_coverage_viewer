import type React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { RollingCoverage } from "../../src/components/plots/RollingCoverage";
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

  it("sub-sector hover template contains sector and fullData.name", async () => {
    server.use(
      http.get("/api/scan-intervals", () =>
        HttpResponse.json(scanIntervalFixture),
      ),
      http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
    );
    render(<RollingCoverage />, { wrapper: Wrapper });

    await waitFor(() => expect(capturedData).not.toBeNull());
    const traces = capturedData as Array<Record<string, unknown>>;
    // Sector traces should have hovertemplate with fullData.name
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
});
