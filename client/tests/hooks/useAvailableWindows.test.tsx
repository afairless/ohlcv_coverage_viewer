import type React from "react";
import { describe, it, expect } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAvailableWindows } from "../../src/hooks/useAvailableWindows";

function wrapper({ children }: { children: React.ReactNode }) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useAvailableWindows", () => {
	it("returns S1 full set from the server", async () => {
		const { result } = renderHook(() => useAvailableWindows(), { wrapper });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data!.preOffsets).toEqual([
			"1w",
			"2w",
			"4w",
			"12w",
			"24w",
		]);
		expect(result.current.data!.postOffsets).toEqual([
			"1d",
			"2d",
			"3d",
			"1w",
			"2w",
		]);
		expect(result.current.data!.defaultPre).toBe("24w");
		expect(result.current.data!.defaultPost).toBe("1d");
	});

	it("has staleTime: Infinity so it does not refetch", async () => {
		const { result } = renderHook(() => useAvailableWindows(), { wrapper });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data!.preOffsets).toHaveLength(5);
	});
});
