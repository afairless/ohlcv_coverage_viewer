import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../src/index";

describe("GET /api/symbol-summary", () => {
	it("returns 400 for an invalid pre value", async () => {
		const res = await request(app).get("/api/symbol-summary?pre=99w&post=null");
		expect(res.status).toBe(400);
		expect(res.body).toHaveProperty("error");
	});

	it("returns 400 when both pre and post are absent", async () => {
		const res = await request(app).get("/api/symbol-summary");
		expect(res.status).toBe(400);
	});

	it("returns 400 when both pre and post are null", async () => {
		const res = await request(app).get(
			"/api/symbol-summary?pre=null&post=null",
		);
		expect(res.status).toBe(400);
	});

	it("returns a valid SymbolSummaryRow array for pre-only", async () => {
		// Probe available windows to get a known-valid pre-offset
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		const res = await request(app).get(
			`/api/symbol-summary?pre=${pre}&post=null`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
		expect(res.body.length).toBeGreaterThan(0);

		for (const row of res.body) {
			expect(typeof row.symbol).toBe("string");
			expect(typeof row.coverage_rate).toBe("number");
			expect(row.coverage_rate).toBeGreaterThanOrEqual(0);
			expect(row.coverage_rate).toBeLessThanOrEqual(1);
			expect(typeof row.symbol_event_count).toBe("number");
		}
	});

	it("returns a valid array for post-only", async () => {
		// Probe available windows to get a known-valid post-offset
		const win = await request(app).get("/api/windows");
		const post = (win.body.postOffsets as string[]).at(-1);
		if (!post) return; // skip if no post-offsets available

		const res = await request(app).get(
			`/api/symbol-summary?pre=null&post=${post}`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
		expect(res.body.length).toBeGreaterThan(0);
	});

	it("returns a valid array for combined pre+post", async () => {
		// Probe available windows to get known-valid offsets
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1);
		const post = (win.body.postOffsets as string[]).at(-1);
		if (!pre || !post) return; // skip if not enough offsets

		const res = await request(app).get(
			`/api/symbol-summary?pre=${pre}&post=${post}`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
		expect(res.body.length).toBeGreaterThan(0);
	});

	it("returns identical data on a cache hit", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		const r1 = await request(app).get(
			`/api/symbol-summary?pre=${pre}&post=null`,
		);
		const r2 = await request(app).get(
			`/api/symbol-summary?pre=${pre}&post=null`,
		);
		expect(r1.body).toEqual(r2.body);
	});
});

describe("GET /api/year-month-coverage", () => {
	it("returns one row per YYYY-MM for pre-only", async () => {
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		const res = await request(app).get(
			`/api/year-month-coverage?pre=${pre}&post=null`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
		expect(res.body.length).toBeGreaterThan(0);

		for (const r of res.body) {
			expect(r.year_month).toMatch(/^\d{4}-\d{2}$/);
			expect(r.coverage_rate).toBeGreaterThanOrEqual(0);
			expect(r.coverage_rate).toBeLessThanOrEqual(1);
		}
	});

	it("returns 400 for invalid window config", async () => {
		const res = await request(app).get(
			"/api/year-month-coverage?pre=null&post=null",
		);
		expect(res.status).toBe(400);
	});
});

describe("POST /api/year-month-coverage", () => {
	it("returns 400 when window config is invalid", async () => {
		const res = await request(app)
			.post("/api/year-month-coverage?pre=99w&post=null")
			.send({ symbols: ["spy"] });
		expect(res.status).toBe(400);
	});

	it("returns 400 when symbols is missing", async () => {
		const res = await request(app)
			.post("/api/year-month-coverage?pre=24w&post=null")
			.send({});
		expect(res.status).toBe(400);
	});

	it("returns an aggregate restricted to the requested symbols", async () => {
		// Discover known-valid window and symbols
		const win = await request(app).get("/api/windows");
		const pre = (win.body.preOffsets as string[]).at(-1) ?? "24w";

		const all = await request(app).get(
			`/api/symbol-summary?pre=${pre}&post=null`,
		);
		const symbols = (all.body as { symbol: string }[]).map((r) => r.symbol);
		const selected = symbols.slice(0, Math.min(3, symbols.length));
		expect(selected.length).toBeGreaterThan(0);

		const res = await request(app)
			.post(`/api/year-month-coverage?pre=${pre}&post=null`)
			.send({ symbols: selected });
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
		expect(res.body.length).toBeGreaterThan(0);

		for (const r of res.body) {
			expect(r.year_month).toMatch(/^\d{4}-\d{2}$/);
			expect(r.coverage_rate).toBeGreaterThanOrEqual(0);
			expect(r.coverage_rate).toBeLessThanOrEqual(1);
		}
	});
});
