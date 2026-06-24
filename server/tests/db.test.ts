import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "fs";
import { resolve } from "path";
import {
	query,
	timedQuery,
	prePath,
	postPath,
	categoriesParquetPath,
} from "../src/db";
import { reloadConfig } from "../src/config";
import { reloadStartupSource } from "../src/startupSource";

const FIXTURE_CONFIG = resolve(__dirname, "fixtures/test-config.json");

describe("db helpers", () => {
	afterEach(() => {
		delete process.env["CONFIG_PATH"];
		reloadConfig();
		reloadStartupSource();
	});

	it("returns rows from an inline SELECT", async () => {
		const rows = await query<{ a: number; b: string }>(
			`SELECT 1::int AS a, 'x' AS b UNION ALL SELECT 2, 'y'`,
		);
		expect(rows).toEqual([
			{ a: 1, b: "x" },
			{ a: 2, b: "y" },
		]);
	});

	it("converts Date to YYYY-MM-DD string and BigInt to number", async () => {
		const rows = await query<{ d: string; n: number }>(
			`SELECT DATE '2024-02-29' AS d, 12345::bigint AS n`,
		);
		expect(rows[0].d).toBe("2024-02-29");
		expect(typeof rows[0].n).toBe("number");
		expect(rows[0].n).toBe(12345);
	});

	it("prePath with explicit baseDir resolves correctly", () => {
		const p = prePath("24w", "ohlcv_present_by_date_df", "/some/base");
		expect(p).toBe(
			resolve("/some/base", "offset_-24w/ohlcv_present_by_date_df.parquet"),
		);
	});

	it("postPath with explicit baseDir resolves correctly", () => {
		const p = postPath("1d", "ohlcv_present_by_date_df", "/some/base");
		expect(p).toBe(
			resolve("/some/base", "offset_1d/ohlcv_present_by_date_df.parquet"),
		);
	});

	it("prePath without baseDir falls back to config path", () => {
		delete process.env["CONFIG_PATH"];
		reloadConfig();
		reloadStartupSource();
		const p = prePath("24w", "ohlcv_present_by_date_df");
		expect(p).toContain("offset_-24w/ohlcv_present_by_date_df.parquet");
		expect(typeof p).toBe("string");
	});

	it("categoriesParquetPath returns a string", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();
		reloadStartupSource();
		const path = categoriesParquetPath();
		expect(typeof path).toBe("string");
	});

	it("categoriesParquetPath returns empty string for none source", () => {
		const tmpDir = mkdtempSync("/tmp/db-none-");
		try {
			const config = {
				ohlcvGapOutputDir: resolve(tmpDir, "empty"),
				demoDataDir: resolve(tmpDir, "no-demo"),
				categoriesParquet: resolve(tmpDir, "nonexistent.parquet"),
				host: "127.0.0.1",
				port: 9999,
			};
			const configPath = resolve(tmpDir, "server.config.json");
			writeFileSync(configPath, JSON.stringify(config));
			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();
			reloadStartupSource();

			const path = categoriesParquetPath();
			expect(path).toBe("");
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	describe("dataset-aware path helpers", () => {
		afterEach(() => {
			delete process.env["CONFIG_PATH"];
			reloadConfig();
			reloadStartupSource();
		});

		it("prePath with dataset resolves to the dataset's directory", () => {
			process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
			reloadConfig();
			reloadStartupSource();

			const p = prePath(
				"24w",
				"ohlcv_prop_days_present_df",
				undefined,
				"fixtures",
			);
			expect(p).toContain("offset_-24w/ohlcv_prop_days_present_df.parquet");
			expect(p).toContain("fixtures");
		});

		it("postPath with dataset resolves to the dataset's directory", () => {
			process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
			reloadConfig();
			reloadStartupSource();

			const p = postPath(
				"1d",
				"ohlcv_present_by_date_df",
				undefined,
				"fixtures",
			);
			expect(p).toContain("offset_1d/ohlcv_present_by_date_df.parquet");
			expect(p).toContain("fixtures");
		});

		it("prePath with dataset takes priority over activeDir", () => {
			process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
			reloadConfig();
			reloadStartupSource();

			const p = prePath(
				"24w",
				"ohlcv_prop_days_present_df",
				undefined,
				"fixtures",
			);
			expect(p).toContain("fixtures");
		});

		it("prePath with invalid dataset falls back to activeDir", () => {
			process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
			reloadConfig();
			reloadStartupSource();

			const p = prePath(
				"24w",
				"ohlcv_prop_days_present_df",
				undefined,
				"nonexistent",
			);
			// Should fall back to activeDir since invalid dataset
			expect(p).toContain("offset_-24w");
			expect(typeof p).toBe("string");
		});

		it("prePath with baseDir still takes priority over dataset", () => {
			const p = prePath("24w", "table", "/custom/base", "fixtures");
			expect(p).toBe(resolve("/custom/base", "offset_-24w/table.parquet"));
		});

		it("postPath with baseDir still takes priority over dataset", () => {
			const p = postPath("1d", "table", "/custom/base", "fixtures");
			expect(p).toBe(resolve("/custom/base", "offset_1d/table.parquet"));
		});
	});
});

describe("timedQuery()", () => {
	afterEach(() => {
		delete process.env["CONFIG_PATH"];
		delete process.env["LOG_LEVEL"];
		vi.restoreAllMocks();
		reloadConfig();
		reloadStartupSource();
	});

	it("returns the same data as query()", async () => {
		const rows = await timedQuery<{ a: number }>(
			`SELECT 42::int AS a`,
			"testSimple",
		);
		expect(rows).toEqual([{ a: 42 }]);
	});

	it("logs duration and row count at info level", async () => {
		const lines: string[] = [];
		vi.spyOn(console, "log").mockImplementation((msg) => {
			lines.push(msg);
		});

		await timedQuery<{ a: number }>(
			`SELECT 1::int AS a UNION ALL SELECT 2`,
			"testRows",
		);
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatch(
			/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z \[info\] query label=testRows rows=2 duration=\d+ms$/,
		);
	});

	it("logs error and re-throws on SQL failure", async () => {
		const lines: string[] = [];
		vi.spyOn(console, "log").mockImplementation((msg) => {
			lines.push(msg);
		});

		await expect(
			timedQuery(`SELECT bogus_column FROM nonexistent_table`, "badSql"),
		).rejects.toThrow();
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain("label=badSql");
		expect(lines[0]).toContain("rows=0");
		expect(lines[0]).toContain("err=");
	});

	it("suppresses log when LOG_LEVEL=error", async () => {
		process.env["LOG_LEVEL"] = "error";
		const lines: string[] = [];
		vi.spyOn(console, "log").mockImplementation((msg) => {
			lines.push(msg);
		});

		await timedQuery<{ a: number }>(`SELECT 1::int AS a`, "silent");
		expect(lines).toHaveLength(0);
	});
});
