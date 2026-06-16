import { http, HttpResponse } from "msw";
import type {
  SymbolSummaryRow,
  GapStatsRow,
  SymbolCategory,
} from "@shared/types";

export const symbolSummaryFixture: SymbolSummaryRow[] = [
  {
    symbol: "spy",
    total_dates: 963,
    dates_present: 944,
    coverage_rate: 0.98,
    all_ohlcv_dates_present: false,
    scan_count: 278,
    scan_count_no_gaps: 261,
  },
  {
    symbol: "qqq",
    total_dates: 963,
    dates_present: 944,
    coverage_rate: 0.98,
    all_ohlcv_dates_present: false,
    scan_count: 278,
    scan_count_no_gaps: 270,
  },
  {
    symbol: "nugt",
    total_dates: 800,
    dates_present: 0,
    coverage_rate: 0,
    all_ohlcv_dates_present: false,
    scan_count: 316,
    scan_count_no_gaps: 0,
  },
];

export const gapStatsFixture: GapStatsRow[] = [
  { symbol: "spy", longest_gap: 3, n_gaps: 2, mean_gap_length: 1.5 },
  { symbol: "qqq", longest_gap: 2, n_gaps: 3, mean_gap_length: 1.2 },
  { symbol: "nugt", longest_gap: 800, n_gaps: 1, mean_gap_length: 800 },
];

export const categoriesFixture: SymbolCategory[] = [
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

const PRE_VALUES = ["1w", "2w", "4w", "12w", "24w"];
const POST_VALUES = ["1d", "2d", "3d", "1w", "2w"];

export const narrowWindowsFixture = {
  preOffsets: ["1w", "2w", "4w"],
  postOffsets: ["1d", "2d", "3d", "1w", "2w"],
  defaultPre: "4w",
  defaultPost: "1d",
};

export const windowsFixture = {
  preOffsets: ["1w", "2w", "4w", "12w", "24w"],
  postOffsets: ["1d", "2d", "3d", "1w", "2w"],
  defaultPre: "24w",
  defaultPost: "1d",
};

function validConfig(url: string): boolean {
  const p = new URL(url).searchParams;
  const pre = p.get("pre");
  const post = p.get("post");
  const validPre = pre && pre !== "null" && PRE_VALUES.includes(pre);
  const validPost = post && post !== "null" && POST_VALUES.includes(post);
  return !!(validPre || validPost);
}

export const handlers = [
  http.get("/api/windows", () => HttpResponse.json(windowsFixture)),
  http.get("/api/symbol-summary", ({ request }) => {
    if (!validConfig(request.url))
      return HttpResponse.json(
        { error: "invalid window config" },
        { status: 400 },
      );
    return HttpResponse.json(symbolSummaryFixture);
  }),
  http.get("/api/gap-stats", ({ request }) => {
    if (!validConfig(request.url))
      return HttpResponse.json(
        { error: "invalid window config" },
        { status: 400 },
      );
    return HttpResponse.json(gapStatsFixture);
  }),
  http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
  http.get("/api/presence", () => HttpResponse.json([])),
  http.post("/api/presence", () => HttpResponse.json([])),
  http.get("/api/scan-intervals", () => HttpResponse.json([])),
  http.post("/api/scan-intervals", () => HttpResponse.json([])),
  http.get("/api/outside-window", () => HttpResponse.json([])),
  http.post("/api/outside-window", () => HttpResponse.json([])),
  http.get("/api/year-month-coverage", () => HttpResponse.json([])),
  http.post("/api/year-month-coverage", () => HttpResponse.json([])),
];
