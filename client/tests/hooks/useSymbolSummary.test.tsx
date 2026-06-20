import type React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSymbolSummary } from "../../src/hooks/useSymbolSummary";
import { useFilterStore } from "../../src/store/filterStore";

function wrapper({ children }: { children: React.ReactNode }) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
	// Fresh store must be initialised with valid windows so the query fires.
	useFilterStore.setState(useFilterStore.getInitialState());
	useFilterStore.getState().initializeWindows("24w", "1d");
});

describe("useSymbolSummary", () => {
	it("is disabled when store is not initialised", async () => {
		useFilterStore.setState(useFilterStore.getInitialState());
		const { result } = renderHook(() => useSymbolSummary(), { wrapper });
		// Data stays undefined when _initialized is false
		expect(result.current.data).toBeUndefined();
		// The query may briefly show 'fetching' as the reactive dependency
		// resolves, but data should never become defined
		await new Promise((r) => setTimeout(r, 100));
		expect(result.current.data).toBeUndefined();
	});

	it("is disabled when _datasetReady is false (dataset transition)", async () => {
		useFilterStore.setState({
			...useFilterStore.getInitialState(),
			_initialized: true,
			_datasetReady: false,
		});
		const { result } = renderHook(() => useSymbolSummary(), { wrapper });
		expect(result.current.data).toBeUndefined();
		await new Promise((r) => setTimeout(r, 100));
		expect(result.current.data).toBeUndefined();
	});

	it("resolves to the mocked fixture after initialisation", async () => {
		const { result } = renderHook(() => useSymbolSummary(), { wrapper });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data?.[0].symbol).toBe("spy");
	});
});
