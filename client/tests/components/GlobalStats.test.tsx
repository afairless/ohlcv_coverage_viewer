import type React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GlobalStats } from "../../src/components/layout/GlobalStats";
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

describe("GlobalStats", () => {
	it("shows a loading state before data arrives", () => {
		render(<GlobalStats />, { wrapper: Providers });
		expect(screen.getByTestId("global-stats")).toHaveTextContent(/loading/i);
	});

	it("renders mean coverage from mocked API", async () => {
		render(<GlobalStats />, { wrapper: Providers });
		// spy 0.98, qqq 0.98, nugt 0 → mean = 0.6533...
		await waitFor(() =>
			expect(screen.getByTestId("mean-coverage")).toHaveTextContent(/65\.3%/),
		);
	});

	it("renders days coverage rate from mocked API", async () => {
		render(<GlobalStats />, { wrapper: Providers });
		// spy 944/963 + qqq 944/963 + nugt 0/800 = 1888 / 2726 ≈ 0.6926
		await waitFor(() =>
			expect(screen.getByTestId("days-coverage-rate")).toHaveTextContent(
				"69.3%",
			),
		);
	});

	it("shows 0.0% coverage rate when all symbols are filtered out", async () => {
		useFilterStore.getState().setCoverageRange([1.5, 2.0]);
		render(<GlobalStats />, { wrapper: Providers });
		await waitFor(() =>
			expect(screen.getByTestId("days-coverage-rate")).toHaveTextContent(
				"0.0%",
			),
		);
	});

	it("updates pct-above-threshold-1 when the input changes", async () => {
		const user = userEvent.setup();
		render(<GlobalStats />, { wrapper: Providers });
		await waitFor(() => screen.getByTestId("gap-threshold-1"));
		const input = screen.getByTestId("gap-threshold-1") as HTMLInputElement;
		await user.clear(input);
		await user.type(input, "10");
		// Both spy and qqq have dates_present > 0 and aren't fully covered → in denominator (2).
		// longest_gap > 10: only nugt would qualify but its dates_present === 0
		// so it's excluded from gap denominator entirely.
		// Numerator: spy (3) and qqq (2) both < 10 → 0/2 = 0%.
		await waitFor(() =>
			expect(screen.getByTestId("pct-above-threshold-1")).toHaveTextContent(
				"0.0%",
			),
		);
	});
});
