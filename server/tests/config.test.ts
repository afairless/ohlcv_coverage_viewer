import { describe, it, expect, afterEach } from "vitest";
import path from "path";
import fs from "fs";
import {
	reloadConfig,
	prePath,
	postPath,
	getServerConfig,
	getConfigBaseDir,
	getDemoDataDir,
} from "../src/config";
import { categoriesParquetPath } from "../src/db";

const FIXTURE_CONFIG = path.resolve(__dirname, "fixtures/test-config.json");

describe("config loader", () => {
	afterEach(() => {
		// Restore default config for subsequent tests
		delete process.env["CONFIG_PATH"];
		reloadConfig();
	});

	it("loads from fixture config via CONFIG_PATH env var", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();

		const cfg = getServerConfig();
		expect(cfg.host).toBe("127.0.0.1");
		expect(cfg.port).toBe(3001);
		expect(cfg.ohlcvGapOutputDir).toBe("server/tests/fixtures");
		expect(cfg.categoriesParquet).toBe(
			"server/tests/fixtures/tiny_24w_summary.parquet",
		);
		expect(cfg.clientDistDir).toBe("client/dist");
	});

	it("prePath produces an absolute path", () => {
		const p = prePath("1w", "ohlcv_prop_days_present_df");
		expect(path.isAbsolute(p)).toBe(true);
	});

	it("postPath produces an absolute path", () => {
		const p = postPath("1d", "ohlcv_present_by_date_df");
		expect(path.isAbsolute(p)).toBe(true);
	});

	it("categoriesParquetPath is a const string (not a function)", () => {
		expect(typeof categoriesParquetPath).toBe("string");
		expect(categoriesParquetPath).toContain("symbol_industry_df.parquet");
	});

	it("throws for nonexistent config path", () => {
		process.env["CONFIG_PATH"] = "/nonexistent/config.json";
		expect(() => reloadConfig()).toThrow();
	});

	it("throws descriptive error when required field is missing", () => {
		const tempConfig = path.resolve(
			__dirname,
			"fixtures/_temp_missing_field.json",
		);
		try {
			fs.writeFileSync(
				tempConfig,
				JSON.stringify({
					ohlcvGapOutputDir: "server/tests/fixtures",
					categoriesParquet: "server/tests/fixtures/tiny_24w_summary.parquet",
					// host intentionally omitted
					port: 3001,
				}),
			);

			process.env["CONFIG_PATH"] = tempConfig;
			expect(() => reloadConfig()).toThrow(/missing required key/);
		} finally {
			try {
				fs.unlinkSync(tempConfig);
			} catch {
				// ignore cleanup errors
			}
		}
	});

	it("prePath resolves paths relative to ohlcvGapOutputDir with offset_- prefix", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();

		const p = prePath("24w", "ohlcv_present_by_date_df");
		expect(p).toBe(
			path.resolve(
				getConfigBaseDir(),
				"server/tests/fixtures",
				"offset_-24w",
				"ohlcv_present_by_date_df.parquet",
			),
		);
	});

	it("postPath resolves paths relative to ohlcvGapOutputDir with offset_ prefix", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();

		const p = postPath("1d", "ohlcv_present_by_date_df");
		expect(p).toBe(
			path.resolve(
				getConfigBaseDir(),
				"server/tests/fixtures",
				"offset_1d",
				"ohlcv_present_by_date_df.parquet",
			),
		);
	});

	it("does not throw when an optional path key is missing from disk", () => {
		const tempConfig = path.resolve(
			__dirname,
			"fixtures/_temp_missing_path.json",
		);
		try {
			fs.writeFileSync(
				tempConfig,
				JSON.stringify({
					ohlcvGapOutputDir: "server/tests/fixtures/nonexistent",
					categoriesParquet:
						"server/tests/fixtures/nonexistent/symbol_industry_df.parquet",
					host: "127.0.0.1",
					port: 3001,
				}),
			);

			process.env["CONFIG_PATH"] = tempConfig;
			reloadConfig();
			// Should reach here without throwing
			const cfg = getServerConfig();
			expect(cfg.ohlcvGapOutputDir).toBe(
				"server/tests/fixtures/nonexistent",
			);
		} finally {
			try {
				fs.unlinkSync(tempConfig);
			} catch {
				// ignore cleanup errors
			}
		}
	});

	it("getDemoDataDir resolves to default demo-data directory when not set", () => {
		const demoDir = getDemoDataDir();
		expect(path.isAbsolute(demoDir)).toBe(true);
		expect(demoDir).toContain("demo-data");
	});

	it("getDemoDataDir resolves to configured value when set", () => {
		const tempConfig = path.resolve(
			__dirname,
			"fixtures/_temp_demo_dir.json",
		);
		try {
			fs.writeFileSync(
				tempConfig,
				JSON.stringify({
					ohlcvGapOutputDir: "server/tests/fixtures",
					categoriesParquet:
						"server/tests/fixtures/tiny_24w_summary.parquet",
					demoDataDir: "custom-demo",
					host: "127.0.0.1",
					port: 3001,
				}),
			);

			process.env["CONFIG_PATH"] = tempConfig;
			reloadConfig();
			const demoDir = getDemoDataDir();
			expect(demoDir).toContain("custom-demo");
		} finally {
			try {
				fs.unlinkSync(tempConfig);
			} catch {
				// ignore cleanup errors
			}
		}
	});

	it("getConfigBaseDir returns an absolute path", () => {
		const baseDir = getConfigBaseDir();
		expect(path.isAbsolute(baseDir)).toBe(true);
	});
});
