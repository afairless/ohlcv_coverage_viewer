import { describe, it, expect } from "vitest";
import request from "supertest";
import { mkdtempSync, writeFileSync, rmSync } from "fs";
import { resolve } from "path";
import { app } from "../../src/index";
import { reloadConfig } from "../../src/config";
import { reloadStartupSource } from "../../src/startupSource";
import { clearCache } from "../../src/cache";

const PROJECT_ROOT = resolve(__dirname, "../../..");

/**
 * Create a temp config pointing demoDataDir at the real demo-data directory
 * and ohlcvGapOutputDir at a non-existent path.
 */
function withDemoFixture(fn: () => Promise<void>) {
	const tmpDir = mkdtempSync("/tmp/autofallback-demo-");
	const config = {
		ohlcvGapOutputDir: resolve(tmpDir, "nonexistent"),
		demoDataDir: resolve(PROJECT_ROOT, "demo-data"),
		categoriesParquet: resolve(
			PROJECT_ROOT,
			"demo-data/symbol_industry_df.parquet",
		),
		host: "127.0.0.1",
		port: 9999,
	};
	const configPath = resolve(tmpDir, "server.config.json");
	writeFileSync(configPath, JSON.stringify(config));
	process.env["CONFIG_PATH"] = configPath;
	reloadConfig();
	reloadStartupSource();
	clearCache();
	return fn().finally(() => {
		delete process.env["CONFIG_PATH"];
		reloadConfig();
		reloadStartupSource();
		clearCache();
		rmSync(tmpDir, { recursive: true, force: true });
	});
}

/**
 * Create a temp config pointing both directories at non-existent paths.
 */
function withNoneFixture(fn: () => Promise<void>) {
	const tmpDir = mkdtempSync("/tmp/autofallback-none-");
	const config = {
		ohlcvGapOutputDir: resolve(tmpDir, "nonexistent"),
		demoDataDir: resolve(tmpDir, "nonexistent-demo"),
		categoriesParquet: resolve(tmpDir, "nonexistent.parquet"),
		host: "127.0.0.1",
		port: 9999,
	};
	const configPath = resolve(tmpDir, "server.config.json");
	writeFileSync(configPath, JSON.stringify(config));
	process.env["CONFIG_PATH"] = configPath;
	reloadConfig();
	reloadStartupSource();
	clearCache();
	return fn().finally(() => {
		delete process.env["CONFIG_PATH"];
		reloadConfig();
		reloadStartupSource();
		clearCache();
		rmSync(tmpDir, { recursive: true, force: true });
	});
}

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

describe("Auto-fallback with demo data", () => {
	describe("GET /api/health", () => {
		it("returns 200 regardless of data source", async () => {
			await withDemoFixture(async () => {
				const res = await request(app).get("/api/health");
				expect(res.status).toBe(200);
				expect(res.body).toEqual({ status: "ok" });
			});
		});
	});

	describe("GET /api/windows", () => {
		it("returns demo offsets when demo data is active", async () => {
			await withDemoFixture(async () => {
				const res = await request(app).get("/api/windows");
				expect(res.status).toBe(200);
				expect(res.body.preOffsets).toEqual(["4w", "12w", "24w"]);
				expect(res.body.postOffsets).toEqual(["3d", "4w"]);
				expect(res.body.defaultPre).toBe("24w");
				expect(res.body.defaultPost).toBe("3d");
			});
		});
	});

	describe("GET /api/categories", () => {
		it("returns demo symbols with DEMO exchange", async () => {
			await withDemoFixture(async () => {
				const res = await request(app).get("/api/categories");
				expect(res.status).toBe(200);
				expect(Array.isArray(res.body)).toBe(true);
				expect(res.body.length).toBe(DEMO_SYMBOLS.length);

				const symbols = res.body
					.map((r: { symbol: string }) => r.symbol)
					.sort();
				expect(symbols).toEqual([...DEMO_SYMBOLS].sort());

				const f1 = res.body.find((r: { symbol: string }) => r.symbol === "f1");
				expect(f1).toBeDefined();
				expect(f1.sector).toBe("Finance and Insurance");
				expect(f1.sub_sector).toBe(
					"Securities, Commodity Contracts, and Other Financial Investments and Related Activities",
				);
			});
		});
	});

	describe("GET /api/symbol-summary", () => {
		it("returns summary rows for demo symbols with pre=24w", async () => {
			await withDemoFixture(async () => {
				const res = await request(app).get(
					"/api/symbol-summary?pre=24w&post=null",
				);
				expect(res.status).toBe(200);
				expect(Array.isArray(res.body)).toBe(true);
				expect(res.body.length).toBe(DEMO_SYMBOLS.length);

				for (const row of res.body) {
					expect(typeof row.symbol).toBe("string");
					expect(typeof row.coverage_rate).toBe("number");
					expect(row.coverage_rate).toBeGreaterThanOrEqual(0);
					expect(row.coverage_rate).toBeLessThanOrEqual(1);
					expect(DEMO_SYMBOLS).toContain(row.symbol);
				}
			});
		});

		it("returns complete coverage (1.0) for f1", async () => {
			await withDemoFixture(async () => {
				const res = await request(app).get(
					"/api/symbol-summary?pre=24w&post=null",
				);
				const f1 = res.body.find((r: { symbol: string }) => r.symbol === "f1");
				expect(f1).toBeDefined();
				expect(f1.coverage_rate).toBe(1.0);
			});
		});
	});

	describe("GET /api/gap-stats", () => {
		it("returns gap stats for demo symbols", async () => {
			await withDemoFixture(async () => {
				const res = await request(app).get("/api/gap-stats?pre=24w&post=null");
				expect(res.status).toBe(200);
				expect(Array.isArray(res.body)).toBe(true);
				expect(res.body.length).toBeGreaterThan(0);
				expect(res.body.length).toBeLessThanOrEqual(DEMO_SYMBOLS.length);

				for (const row of res.body) {
					expect(typeof row.symbol).toBe("string");
					expect(DEMO_SYMBOLS).toContain(row.symbol);
					expect(Number.isInteger(row.longest_gap)).toBe(true);
					expect(row.longest_gap).toBeGreaterThanOrEqual(0);
				}
			});
		});
	});

	describe("GET /api/presence", () => {
		it("returns presence data for requested symbols", async () => {
			await withDemoFixture(async () => {
				const res = await request(app).get(
					"/api/presence?pre=24w&post=null&symbols=f1,i1,m1",
				);
				expect(res.status).toBe(200);
				expect(Array.isArray(res.body)).toBe(true);
				expect(res.body.length).toBeGreaterThan(0);

				const symbols = new Set(
					res.body.map((r: { symbol: string }) => r.symbol),
				);
				expect(symbols.has("f1")).toBe(true);
				expect(symbols.has("i1")).toBe(true);
				expect(symbols.has("m1")).toBe(true);
			});
		});
	});

	describe("GET /api/scan-intervals", () => {
		it("returns scan intervals for demo symbols", async () => {
			await withDemoFixture(async () => {
				const res = await request(app).get(
					"/api/scan-intervals?pre=24w&post=null",
				);
				expect(res.status).toBe(200);
				expect(Array.isArray(res.body)).toBe(true);
				expect(res.body.length).toBeGreaterThan(0);

				for (const row of res.body) {
					expect(typeof row.symbol).toBe("string");
					expect(DEMO_SYMBOLS).toContain(row.symbol);
				}
			});
		});
	});

	describe("GET /api/outside-window", () => {
		it("returns at least t1 or t5 outside-window rows", async () => {
			await withDemoFixture(async () => {
				const res = await request(app).get(
					"/api/outside-window?pre=24w&post=null",
				);
				expect(res.status).toBe(200);
				expect(Array.isArray(res.body)).toBe(true);
				// t1 and t5 should have outside-window dates
				const symbols = new Set(
					res.body.map((r: { symbol: string }) => r.symbol),
				);
				expect(symbols.has("t1") || symbols.has("t5")).toBe(true);
			});
		});
	});

	describe("POST /api/year-month-coverage", () => {
		it("returns coverage breakdown for demo symbols", async () => {
			await withDemoFixture(async () => {
				const res = await request(app)
					.post("/api/year-month-coverage?pre=24w&post=null")
					.send({ symbols: ["f1", "i2", "m1"] });
				expect(res.status).toBe(200);
				expect(Array.isArray(res.body)).toBe(true);
				expect(res.body.length).toBeGreaterThan(0);

				for (const row of res.body) {
					expect(typeof row.year_month).toBe("string");
					expect(row.year_month).toMatch(/^\d{4}-\d{2}$/);
					expect(typeof row.coverage_rate).toBe("number");
					expect(row.coverage_rate).toBeGreaterThanOrEqual(0);
					expect(row.coverage_rate).toBeLessThanOrEqual(1);
				}
			});
		});
	});
});

describe("No data state", () => {
	describe("GET /api/health", () => {
		it("returns 200 even with no data", async () => {
			await withNoneFixture(async () => {
				const res = await request(app).get("/api/health");
				expect(res.status).toBe(200);
				expect(res.body).toEqual({ status: "ok" });
			});
		});
	});

	describe("GET /api/windows", () => {
		it("returns empty arrays when no data source exists", async () => {
			await withNoneFixture(async () => {
				const res = await request(app).get("/api/windows");
				expect(res.status).toBe(200);
				expect(res.body.preOffsets).toEqual([]);
				expect(res.body.postOffsets).toEqual([]);
				expect(res.body.defaultPre).toBeNull();
				expect(res.body.defaultPost).toBeNull();
			});
		});
	});

	describe("GET /api/categories", () => {
		it("returns empty array when no data source exists", async () => {
			await withNoneFixture(async () => {
				const res = await request(app).get("/api/categories");
				expect(res.status).toBe(200);
				expect(res.body).toEqual([]);
			});
		});
	});

	describe("All data endpoints", () => {
		const endpoints = [
			["GET", "/api/symbol-summary?pre=24w&post=null"],
			["GET", "/api/gap-stats?pre=24w&post=null"],
			["GET", "/api/scan-intervals?pre=24w&post=null"],
			["GET", "/api/outside-window?pre=24w&post=null"],
			["GET", "/api/year-month-coverage?pre=24w&post=null"],
		] as const;

		for (const [method, url] of endpoints) {
			it(`${method} ${url.split("?")[0]} returns 400 when no data (no active dir)`, async () => {
				await withNoneFixture(async () => {
					const res = await request(app).get(url);
					// When no data source exists, parseWindowConfig cannot
					// validate window offsets and returns null → route returns 400
					expect(res.status).toBe(400);
				});
			});
		}
	});

	describe("POST /api/year-month-coverage", () => {
		it("returns 400 when no data (no active dir)", async () => {
			await withNoneFixture(async () => {
				const res = await request(app)
					.post("/api/year-month-coverage?pre=24w&post=null")
					.send({ symbols: ["f1"] });
				expect(res.status).toBe(400);
			});
		});
	});
});
