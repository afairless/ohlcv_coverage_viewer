import type React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../mswServer";
import { useInitializeWindows } from "../../src/hooks/useInitializeWindows";
import { useFilterStore } from "../../src/store/filterStore";
import { windowsFixture } from "../handlers";

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  useFilterStore.setState(useFilterStore.getInitialState());
});

describe("useInitializeWindows", () => {
  it("sets pre/post from windows API response", async () => {
    renderHook(() => useInitializeWindows(), { wrapper });
    await waitFor(() =>
      expect(useFilterStore.getState()._initialized).toBe(true),
    );
    expect(useFilterStore.getState().pre).toBe(windowsFixture.defaultPre);
    expect(useFilterStore.getState().post).toBe(windowsFixture.defaultPost);
  });

  it("stays uninitialized when windows API has not resolved yet", () => {
    // Override handler to never respond — simulate loading
    server.use(
      http.get("/api/windows", () => new Promise(() => {})), // never resolves
    );
    renderHook(() => useInitializeWindows(), { wrapper });
    expect(useFilterStore.getState()._initialized).toBe(false);
    expect(useFilterStore.getState().pre).toBeNull();
    expect(useFilterStore.getState().post).toBeNull();
  });

  it("stays uninitialized when both offset lists are empty", async () => {
    server.use(
      http.get("/api/windows", () =>
        HttpResponse.json({
          preOffsets: [],
          postOffsets: [],
          defaultPre: null,
          defaultPost: null,
        }),
      ),
    );
    renderHook(() => useInitializeWindows(), { wrapper });
    // Let any effects settle
    await new Promise((r) => setTimeout(r, 100));
    expect(useFilterStore.getState()._initialized).toBe(false);
    expect(useFilterStore.getState().pre).toBeNull();
    expect(useFilterStore.getState().post).toBeNull();
  });
});
