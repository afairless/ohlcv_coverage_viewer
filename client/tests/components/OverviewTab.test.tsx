import type React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../mswServer";
import { OverviewTab } from "../../src/components/tabs/OverviewTab";
import { useFilterStore } from "../../src/store/filterStore";

function Providers({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  useFilterStore.setState(useFilterStore.getInitialState());
  useFilterStore.getState().initializeWindows("24w", "1d");
});

describe("OverviewTab", () => {
  it("shows loading state before data arrives", () => {
    render(<OverviewTab />, { wrapper: Providers });
    expect(screen.getByText("Loading overview...")).toBeInTheDocument();
  });

  it("shows error message when symbol-summary API fails", async () => {
    server.use(
      http.get("/api/symbol-summary", () =>
        HttpResponse.json({ error: "invalid window config" }, { status: 400 }),
      ),
    );
    render(<OverviewTab />, { wrapper: Providers });
    await waitFor(() =>
      expect(
        screen.getByText(
          "Failed to load symbol data. Check the window selection.",
        ),
      ).toBeInTheDocument(),
    );
  });

  it("shows error message when gap-stats API fails", async () => {
    server.use(
      http.get("/api/gap-stats", () =>
        HttpResponse.json({ error: "invalid window config" }, { status: 400 }),
      ),
    );
    render(<OverviewTab />, { wrapper: Providers });
    await waitFor(() =>
      expect(
        screen.getByText(
          "Failed to load symbol data. Check the window selection.",
        ),
      ).toBeInTheDocument(),
    );
  });

  it("renders plots when data loads successfully", async () => {
    render(<OverviewTab />, { wrapper: Providers });
    // Wait for the component to get past the loading and error states
    await waitFor(() =>
      expect(screen.queryByText("Loading overview...")).not.toBeInTheDocument(),
    );
    // GlobalStats renders after data loads
    await waitFor(() =>
      expect(screen.getByTestId("global-stats")).toBeInTheDocument(),
    );
  });
});
