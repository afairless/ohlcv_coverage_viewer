import { describe, it, expect, vi } from "vitest";
import { api } from "../../src/api/client";

describe("api client", () => {
	it("symbolSummary returns the mocked array", async () => {
		const rows = await api.symbolSummary({ pre: "24w", post: null });
		expect(rows).toHaveLength(3);
		expect(rows[0].symbol).toBe("spy");
	});

	it("symbolSummary throws on 400 for invalid config", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		await expect(api.symbolSummary({ pre: null, post: null })).rejects.toThrow(
			/API 400/,
		);
		expect(warn).toHaveBeenCalledOnce();
		expect(warn).toHaveBeenCalledWith(
			expect.stringContaining("API error: GET /api/symbol-summary"),
		);
		warn.mockRestore();
	});

	it("gapStats works", async () => {
		const rows = await api.gapStats({ pre: "24w", post: null });
		expect(rows.find((r) => r.symbol === "spy")!.longest_gap).toBe(3);
	});

	it("categories works", async () => {
		const rows = await api.categories();
		const spy = rows.find((r) => r.symbol === "spy")!;
		expect(spy.sector).toBe("Finance and Insurance");
		expect(spy.sub_sector).toBe("Funds, Trusts, and Other Financial Vehicles");
	});

	it("symbolEvents (no symbols) goes over GET", async () => {
		const rows = await api.symbolEvents({ pre: "24w", post: null });
		expect(rows).toEqual([]);
	});

	it("symbolEvents (with symbols) goes over POST", async () => {
		const rows = await api.symbolEvents({ pre: "24w", post: null }, [
			"spy",
			"qqq",
		]);
		expect(rows).toEqual([]);
	});

	it("presence always goes over POST", async () => {
		const rows = await api.presence({ pre: "24w", post: null }, ["spy"]);
		expect(rows).toEqual([]);
	});

	it("console.warn is called on API error via GET", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		await expect(api.symbolSummary({ pre: null, post: null })).rejects.toThrow();
		expect(warn).toHaveBeenCalledWith(
			expect.stringMatching(/API error: GET/),
		);
		warn.mockRestore();
	});

	it("console.warn is called on API error via POST", async () => {
		// Override the handler to return 500 for POST /api/presence
		const { server } = await import("../../tests/mswServer");
		const { http, HttpResponse } = await import("msw");
		server.use(
			http.post("/api/presence", () =>
				HttpResponse.json({ error: "server error" }, { status: 500 }),
			),
		);

		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		await expect(api.presence({ pre: "24w", post: null }, ["spy"])).rejects.toThrow();
		expect(warn).toHaveBeenCalledWith(
			expect.stringMatching(/API error: POST \/api\/presence/),
		);
		warn.mockRestore();
	});
});
