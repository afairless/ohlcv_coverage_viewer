import { describe, it, expect } from "vitest";
import { symbolSummaryQueryKey } from "../useSymbolSummary";

describe("symbolSummaryQueryKey", () => {
	it("handles null dataset, null pre, null post", () => {
		const key = symbolSummaryQueryKey(null, null, null);
		expect(key).toEqual(["symbolSummary", "", "null", "null"]);
	});

	it("handles real values", () => {
		const key = symbolSummaryQueryKey("scans_2025", "24w", "1d");
		expect(key).toEqual(["symbolSummary", "scans_2025", "24w", "1d"]);
	});

	it("handles empty string dataset", () => {
		const key = symbolSummaryQueryKey("", "12w", null);
		expect(key).toEqual(["symbolSummary", "", "12w", "null"]);
	});
});