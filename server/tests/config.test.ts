import { describe, it, expect, afterEach } from "vitest";
import path from "path";
import fs from "fs";
import os from "os";
import {
	reloadConfig,
	prePath,
	postPath,
	getServerConfig,
	getConfigBaseDir,
	getDemoDataDir,
	getDatasetPaths,
	getDatasetDir,
	getLogDir,
} from "../src/config";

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
			expect(cfg.ohlcvGapOutputDir).toBe("server/tests/fixtures/nonexistent");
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
		const tempConfig = path.resolve(__dirname, "fixtures/_temp_demo_dir.json");
		try {
			fs.writeFileSync(
				tempConfig,
				JSON.stringify({
					ohlcvGapOutputDir: "server/tests/fixtures",
					categoriesParquet: "server/tests/fixtures/tiny_24w_summary.parquet",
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

describe("getLogDir", () => {
	afterEach(() => {
		delete process.env["CONFIG_PATH"];
		delete process.env["XDG_DATA_HOME"];
		reloadConfig();
	});

	it("returns XDG default when XDG_DATA_HOME is set", () => {
		process.env["XDG_DATA_HOME"] = "/custom/xdg";
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();

		const dir = getLogDir();
		expect(dir).toBe("/custom/xdg/coverage-explorer/logs");
	});

	it("returns ~/.local/share/coverage-explorer/logs when no XDG_DATA_HOME", () => {
		delete process.env["XDG_DATA_HOME"];
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();

		const dir = getLogDir();
		expect(dir).toBe(
path.resolve(os.homedir(), ".local", "share", "coverage-explorer", "logs"),
		);
	});

	it("returns config value when logDir is set in config", () => {
		const tempConfig = path.resolve(
__dirname,
"fixtures/_temp_logdir.json",
		);
		try {
fs.writeFileSync(
tempConfig,
JSON.stringify({
ohlcvGapOutputDir: "server/tests/fixtures",
categoriesParquet:
"server/tests/fixtures/tiny_24w_summary.parquet",
logDir: "/custom/log/path",
host: "127.0.0.1",
port: 3001,
}),
);

process.env["CONFIG_PATH"] = tempConfig;
reloadConfig();

const dir = getLogDir();
expect(dir).toBe("/custom/log/path");
		} finally {
try {
fs.unlinkSync(tempConfig);
} catch {
// ignore cleanup errors
}
		}
	});

	it("returns a path without error like other accessors", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		delete process.env["XDG_DATA_HOME"];
		reloadConfig();

		const dir = getLogDir();
		expect(dir).toBe(
		path.resolve(os.homedir(), ".local", "share", "coverage-explorer", "logs"),
		);
	});
});

describe("multi-dataset config", () => {
	afterEach(() => {
		delete process.env["CONFIG_PATH"];
		reloadConfig();
	});

	it("accepts array of directory paths", () => {
		const tempConfig = path.resolve(
			__dirname,
			"fixtures/_temp_multi_dataset.json",
		);
		try {
			fs.writeFileSync(
				tempConfig,
				JSON.stringify({
					ohlcvGapOutputDir: [
						"server/tests/fixtures",
						"demo-data",
					],
					categoriesParquet:
						"server/tests/fixtures/tiny_24w_summary.parquet",
					host: "127.0.0.1",
					port: 3001,
				}),
			);

			process.env["CONFIG_PATH"] = tempConfig;
			reloadConfig();

			const cfg = getServerConfig();
			expect(Array.isArray(cfg.ohlcvGapOutputDir)).toBe(true);
			expect((cfg.ohlcvGapOutputDir as string[])).toHaveLength(2);

			const paths = getDatasetPaths();
			expect(paths).toHaveLength(2);
			expect(paths[0].name).toBe("fixtures");
			expect(paths[1].name).toBe("demo-data");
		} finally {
			try {
				fs.unlinkSync(tempConfig);
			} catch {
				// ignore cleanup errors
			}
		}
	});

	it("filters out missing directories with warning", () => {
		const tempConfig = path.resolve(
			__dirname,
			"fixtures/_temp_missing_multi.json",
		);
		try {
			fs.writeFileSync(
				tempConfig,
				JSON.stringify({
					ohlcvGapOutputDir: [
						"server/tests/fixtures",
						"nonexistent_dir",
					],
					categoriesParquet:
						"server/tests/fixtures/tiny_24w_summary.parquet",
					host: "127.0.0.1",
					port: 3001,
				}),
			);

			process.env["CONFIG_PATH"] = tempConfig;
			reloadConfig();

			const paths = getDatasetPaths();
			expect(paths).toHaveLength(1);
			expect(paths[0].name).toBe("fixtures");
		} finally {
			try {
				fs.unlinkSync(tempConfig);
			} catch {
				// ignore cleanup errors
			}
		}
	});

	it("skips duplicate base names with warning", () => {
		const tempConfig = path.resolve(
			__dirname,
			"fixtures/_temp_duplicate_multi.json",
		);
		try {
			fs.writeFileSync(
				tempConfig,
				JSON.stringify({
					ohlcvGapOutputDir: [
						"server/tests/fixtures",
						"server/tests/fixtures",
					],
					categoriesParquet:
						"server/tests/fixtures/tiny_24w_summary.parquet",
					host: "127.0.0.1",
					port: 3001,
				}),
			);

			process.env["CONFIG_PATH"] = tempConfig;
			reloadConfig();

			const paths = getDatasetPaths();
			expect(paths).toHaveLength(1);
			expect(paths[0].name).toBe("fixtures");
		} finally {
			try {
				fs.unlinkSync(tempConfig);
			} catch {
				// ignore cleanup errors
			}
		}
	});

	it("getDatasetDir returns correct path for valid name", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();

		const dir = getDatasetDir("fixtures");
		expect(dir).toBeTruthy();
		expect(path.isAbsolute(dir!)).toBe(true);
		expect(dir).toContain("fixtures");
	});

	it("getDatasetDir returns null for invalid name", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();

		const dir = getDatasetDir("nonexistent");
		expect(dir).toBeNull();
	});

	it("returns empty dataset list when all directories missing", () => {
		const tempConfig = path.resolve(
			__dirname,
			"fixtures/_temp_all_missing.json",
		);
		try {
			fs.writeFileSync(
				tempConfig,
				JSON.stringify({
					ohlcvGapOutputDir: [
						"nonexistent/a",
						"nonexistent/b",
					],
					categoriesParquet:
						"server/tests/fixtures/tiny_24w_summary.parquet",
					host: "127.0.0.1",
					port: 3001,
				}),
			);

			process.env["CONFIG_PATH"] = tempConfig;
			reloadConfig();

			const paths = getDatasetPaths();
			expect(paths).toHaveLength(0);
		} finally {
			try {
				fs.unlinkSync(tempConfig);
			} catch {
				// ignore cleanup errors
			}
		}
	});

	it("prePath resolves against the first dataset directory with array config", () => {
		const tempConfig = path.resolve(
			__dirname,
			"fixtures/_temp_multi_path_pre.json",
		);
		try {
			fs.writeFileSync(
				tempConfig,
				JSON.stringify({
					ohlcvGapOutputDir: [
						"demo-data",
						"server/tests/fixtures",
					],
					categoriesParquet:
						"server/tests/fixtures/tiny_24w_summary.parquet",
					host: "127.0.0.1",
					port: 3001,
				}),
			);

			process.env["CONFIG_PATH"] = tempConfig;
			reloadConfig();

			const p = prePath("24w", "ohlcv_prop_days_present_df");
			// Should resolve against the first dataset (demo-data)
			expect(p).toContain("demo-data");
			expect(p).toContain("offset_-24w");
		} finally {
			try {
				fs.unlinkSync(tempConfig);
			} catch {
				// ignore cleanup errors
			}
		}
	});

	it("backward compatible: single string still works as single dataset", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();

		const paths = getDatasetPaths();
		expect(paths).toHaveLength(1);
		expect(paths[0].name).toBe("fixtures");
	});
});
