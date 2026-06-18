import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../src/index";

describe("GET /api/gap-stats", () => {
	it("returns 400 for an invalid pre value", async () => {
		const res = await request(app).get("/api/gap-stats?pre=foo&post=null");
		expect(res.status).toBe(400);
	});

	it("returns 400 when both pre and post are null", async () => {
		const res = await request(app).get("/api/gap-stats?pre=null&post=null");
		expect(res.status).toBe(400);
	});

	it("returns an array of GapStatsRow entries for pre-only", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		const res = await request(app).get(
			`/api/gap-stats?pre=${pre}&post=null`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
		expect(res.body.length).toBeGreaterThan(0);

		for (const r of res.body.slice(0, 50)) {
			expect(typeof r.symbol).toBe("string");
			expect(Number.isInteger(r.longest_gap)).toBe(true);
			expect(Number.isInteger(r.n_gaps)).toBe(true);
			expect(typeof r.mean_gap_length).toBe("number");
		}
	});

	it("returns an array for post-only", async () => {
		const win = await request(app).get("/api/windows");
		const post = (win.body.postOffsets as string[]).at(-1);
		if (!post) return; // skip if no post-offsets available

		const res = await request(app).get(
			`/api/gap-stats?pre=null&post=${post}`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
		expect(res.body.length).toBeGreaterThan(0);
	});

	it("returns an array for combined pre+post", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1);
		const post = (win.body.postOffsets as string[]).at(-1);
		if (!pre || !post) return; // skip if not enough offsets

		const res = await request(app).get(
			`/api/gap-stats?pre=${pre}&post=${post}`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
		expect(res.body.length).toBeGreaterThan(0);
	});
});

describe("GET /api/presence", () => {
	it("returns 400 when symbols is missing", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		const res = await request(app).get(
			`/api/presence?pre=${pre}&post=null`,
		);
		expect(res.status).toBe(400);
	});

	it("returns 400 when window config is invalid", async () => {
		const res = await request(app).get(
			"/api/presence?pre=null&post=null&symbols=f1",
		);
		expect(res.status).toBe(400);
	});

	it("returns only the requested symbols", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		// Discover known symbols from the unfiltered symbol-summary
		const all = await request(app).get(
			`/api/symbol-summary?pre=${pre}&post=null`,
		);
		const symbols = (all.body as { symbol: string }[]).map(
			(r) => r.symbol,
		);
		expect(symbols.length).toBeGreaterThanOrEqual(2);

		const [sym1, sym2] = [symbols[0], symbols[1]];

		const res = await request(app).get(
			`/api/presence?pre=${pre}&post=null&symbols=${sym1},${sym2}`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);

		const returnedSyms = new Set(
			(res.body as { symbol: string }[]).map((r) => r.symbol),
		);
		expect(returnedSyms.has(sym1)).toBe(true);
		expect(returnedSyms.has(sym2)).toBe(true);
		for (const s of returnedSyms) {
			expect([sym1, sym2]).toContain(s);
		}
	});

	it("rejects symbols with invalid characters", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		const res = await request(app).get(
			`/api/presence?pre=${pre}&post=null&symbols=f1';DROP TABLE`,
		);
		expect(res.status).toBe(400);
	});
});

describe("GET /api/scan-intervals", () => {
	it("returns data for all symbols when symbols is omitted", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		const res = await request(app).get(
			`/api/scan-intervals?pre=${pre}&post=null`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
		expect(res.body.length).toBeGreaterThan(0);

		for (const row of res.body) {
			expect(typeof row.symbol).toBe("string");
		}
	});

	it("restricts to selected symbols when provided", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		// Discover a known symbol from the unfiltered symbol-summary
		const all = await request(app).get(
			`/api/symbol-summary?pre=${pre}&post=null`,
		);
		const symbols = (all.body as { symbol: string }[]).map(
			(r) => r.symbol,
		);
		expect(symbols.length).toBeGreaterThanOrEqual(1);

		const sym1 = symbols[0];

		const res = await request(app).get(
			`/api/scan-intervals?pre=${pre}&post=null&symbols=${sym1}`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);

		const returnedSyms = new Set(
			(res.body as { symbol: string }[]).map((r) => r.symbol),
		);
		expect(returnedSyms.has(sym1)).toBe(true);
		expect(returnedSyms.size).toBe(1);
	});
});

describe("GET /api/outside-window", () => {
	it("returns 200 with rows when no symbols given", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		const res = await request(app).get(
			`/api/outside-window?pre=${pre}&post=null`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
	});
});

describe("POST symbol-keyed endpoints", () => {
	it("POST /api/presence returns only the requested symbols", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		// Discover known symbols from the unfiltered symbol-summary
		const all = await request(app).get(
			`/api/symbol-summary?pre=${pre}&post=null`,
		);
		const symbols = (all.body as { symbol: string }[]).map(
			(r) => r.symbol,
		);
		expect(symbols.length).toBeGreaterThanOrEqual(2);

		const [sym1, sym2] = [symbols[0], symbols[1]];

		const res = await request(app)
			.post(`/api/presence?pre=${pre}&post=null`)
			.send({ symbols: [sym1, sym2] });
		expect(res.status).toBe(200);

		const returnedSyms = new Set(
			(res.body as { symbol: string }[]).map((r) => r.symbol),
		);
		expect(returnedSyms.has(sym1)).toBe(true);
		expect(returnedSyms.has(sym2)).toBe(true);
		for (const s of returnedSyms) {
			expect([sym1, sym2]).toContain(s);
		}
	});

	it("POST /api/presence returns 400 when symbols is missing", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		const res = await request(app)
			.post(`/api/presence?pre=${pre}&post=null`)
			.send({});
		expect(res.status).toBe(400);
	});

	it("POST /api/scan-intervals filters to the requested symbols", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		const all = await request(app).get(
			`/api/symbol-summary?pre=${pre}&post=null`,
		);
		const symbols = (all.body as { symbol: string }[]).map(
			(r) => r.symbol,
		);
		expect(symbols.length).toBeGreaterThanOrEqual(1);

		const sym1 = symbols[0];

		const res = await request(app)
			.post(`/api/scan-intervals?pre=${pre}&post=null`)
			.send({ symbols: [sym1] });
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);

		const returnedSyms = new Set(
			(res.body as { symbol: string }[]).map((r) => r.symbol),
		);
		expect(returnedSyms.has(sym1)).toBe(true);
		expect(returnedSyms.size).toBe(1);
	});

	it("POST /api/outside-window returns 200 for a valid symbol set", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		const all = await request(app).get(
			`/api/symbol-summary?pre=${pre}&post=null`,
		);
		const symbols = (all.body as { symbol: string }[]).map(
			(r) => r.symbol,
		);
		expect(symbols.length).toBeGreaterThanOrEqual(1);

		const sym1 = symbols[0];

		const res = await request(app)
			.post(`/api/outside-window?pre=${pre}&post=null`)
			.send({ symbols: [sym1] });
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
	});
});