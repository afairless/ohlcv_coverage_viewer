import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../src/index";

// Demo-compatible offsets — the generated PRE_OFFSETS includes "4w", "12w", "24w"
// and POST_OFFSETS includes "3d", "4w".
const PRE_24W = "24w";
const POST_4W = "4w";
const POST_3D = "3d";

// Demo symbols available in the demo-data parquet files
const DEMO_SYMBOLS = [
	"f1",
	"f2",
	"f3",
	"f4",
	"h1",
	"h2",
	"h3",
	"h4",
	"i1",
	"i2",
	"i3",
	"i4",
	"i5",
	"t1",
	"t2",
	"t3",
	"t4",
	"t5",
	"m1",
	"m2",
	"m3",
	"m4",
	"m5",
	"m6",
	"m7",
];

describe("GET /api/gap-stats", () => {
	it("returns 400 for an invalid pre value", async () => {
		const res = await request(app).get(
			`/api/gap-stats?pre=foo&post=${POST_3D}`,
		);
		expect(res.status).toBe(400);
	});

	it("returns 400 when both pre and post are null", async () => {
		const res = await request(app).get("/api/gap-stats?pre=null&post=null");
		expect(res.status).toBe(400);
	});

	it("returns an array of GapStatsRow entries for pre-only", async () => {
		const res = await request(app).get(
			`/api/gap-stats?pre=${PRE_24W}&post=null`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
		for (const r of res.body.slice(0, 50)) {
			expect(typeof r.symbol).toBe("string");
			expect(Number.isInteger(r.longest_gap)).toBe(true);
			expect(Number.isInteger(r.n_gaps)).toBe(true);
			expect(typeof r.mean_gap_length).toBe("number");
		}
	});

	it("returns an array for post-only", async () => {
		const res = await request(app).get(
			`/api/gap-stats?pre=null&post=${POST_4W}`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
	});

	it("returns an array for combined pre+post", async () => {
		const res = await request(app).get(
			`/api/gap-stats?pre=${PRE_24W}&post=${POST_4W}`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
	});
});

describe("GET /api/presence", () => {
	it("returns 400 when symbols is missing", async () => {
		const res = await request(app).get(
			`/api/presence?pre=${PRE_24W}&post=null`,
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
		const res = await request(app).get(
			`/api/presence?pre=${PRE_24W}&post=null&symbols=f1,m1`,
		);
		expect(res.status).toBe(200);
		const syms = [
			...new Set((res.body as { symbol: string }[]).map((r) => r.symbol)),
		].sort();
		expect(syms).toEqual(["f1", "m1"]);
	});

	it("rejects symbols with invalid characters", async () => {
		const res = await request(app).get(
			`/api/presence?pre=${PRE_24W}&post=null&symbols=f1';DROP TABLE`,
		);
		expect(res.status).toBe(400);
	});
});

describe("GET /api/scan-intervals", () => {
	it("returns data for all symbols when symbols is omitted", async () => {
		const res = await request(app).get(
			`/api/scan-intervals?pre=${PRE_24W}&post=null`,
		);
		expect(res.status).toBe(200);
		const syms = new Set(
			(res.body as { symbol: string }[]).map((r) => r.symbol),
		);
		// Demo data has 25 symbols
		expect(syms.size).toBe(DEMO_SYMBOLS.length);
	});

	it("restricts to selected symbols when provided", async () => {
		const res = await request(app).get(
			`/api/scan-intervals?pre=${PRE_24W}&post=null&symbols=f1`,
		);
		expect(res.status).toBe(200);
		const syms = new Set(
			(res.body as { symbol: string }[]).map((r) => r.symbol),
		);
		expect([...syms]).toEqual(["f1"]);
	});
});

describe("GET /api/outside-window", () => {
	it("returns 200 with rows when no symbols given", async () => {
		const res = await request(app).get(
			`/api/outside-window?pre=${PRE_24W}&post=null`,
		);
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
	});
});

describe("POST symbol-keyed endpoints", () => {
	it("POST /api/presence returns only the requested symbols", async () => {
		const res = await request(app)
			.post(`/api/presence?pre=${PRE_24W}&post=null`)
			.send({ symbols: ["f1", "m1"] });
		expect(res.status).toBe(200);
		const syms = [
			...new Set((res.body as { symbol: string }[]).map((r) => r.symbol)),
		].sort();
		expect(syms).toEqual(["f1", "m1"]);
	});

	it("POST /api/presence returns 400 when symbols is missing", async () => {
		const res = await request(app)
			.post(`/api/presence?pre=${PRE_24W}&post=null`)
			.send({});
		expect(res.status).toBe(400);
	});

	it("POST /api/scan-intervals filters to the requested symbols", async () => {
		const res = await request(app)
			.post(`/api/scan-intervals?pre=${PRE_24W}&post=null`)
			.send({ symbols: ["f1"] });
		expect(res.status).toBe(200);
		const syms = new Set(
			(res.body as { symbol: string }[]).map((r) => r.symbol),
		);
		expect([...syms]).toEqual(["f1"]);
	});

	it("POST /api/outside-window returns 200 for a valid symbol set", async () => {
		const res = await request(app)
			.post(`/api/outside-window?pre=${PRE_24W}&post=null`)
			.send({ symbols: ["f1", "m1"] });
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
	});
});
