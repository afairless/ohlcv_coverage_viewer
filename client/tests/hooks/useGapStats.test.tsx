import type React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useGapStats } from "../../src/hooks/useGapStats";
import { useFilterStore } from "../../src/store/filterStore";

function wrapper({ children }: { children: React.ReactNode }) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
	useFilterStore.setState(useFilterStore.getInitialState());
	useFilterStore.getState().initializeWindows("24w", "1d");
});

describe("useGapStats", () => {
	it("returns mocked rows for the active window", async () => {
		const { result } = renderHook(() => useGapStats(), { wrapper });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(
			result.current.data?.find((r) => r.symbol === "spy")?.longest_gap,
		).toBe(3);
	});

	it("honors the configOverride argument", async () => {
		const { result } = renderHook(
			() => useGapStats({ pre: "1w", post: null }),
			{ wrapper },
		);
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data?.length).toBe(3);
	});

	it("is disabled when _datasetReady is false (dataset transition)", async () => {
		useFilterStore.setState({
			...useFilterStore.getInitialState(),
			_initialized: true,
			_datasetReady: false,
		});
		const { result } = renderHook(() => useGapStats(), { wrapper });
		expect(result.current.data).toBeUndefined();
		await new Promise((r) => setTimeout(r, 100));
		expect(result.current.data).toBeUndefined();
	});
});
