import { describe, it, expect, afterEach } from "vitest";
import path from "path";
import fs from "fs";
import os from "os";
import { execFileSync } from "child_process";

// ---------------------------------------------------------------------------
// Parent-directory dataset discovery helpers
// ---------------------------------------------------------------------------

function makeDatasetDir(parentDir: string, name: string, offsets: string[]): string {
	const dir = path.join(parentDir, name);
	for (const offset of offsets) {
		fs.mkdirSync(path.join(dir, offset), { recursive: true });
	}
	return dir;
}

/**
 * Creates a temp dir containing an (initially empty) parent dir plus a config
 * file whose `ohlcvGapOutputDir` points at that parent. Returns the paths.
 */
function createParentFixture(): {
	tmpDir: string;
	parentDir: string;
	configPath: string;
} {
	const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cfg-parent-"));
	const parentDir = path.join(tmpDir, "parent");
	fs.mkdirSync(parentDir, { recursive: true });
	const config = {
		ohlcvGapOutputDir: parentDir,
		categoriesParquet: "server/tests/fixtures/tiny_24w_summary.parquet",
		host: "127.0.0.1",
		port: 3001,
	};
	const configPath = path.join(tmpDir, "server.config.json");
	fs.writeFileSync(configPath, JSON.stringify(config));
	return { tmpDir, parentDir, configPath };
}

function writeConfig(entries: string | string[], tmpDir: string, demoDataDir?: string): string {
	const config = {
		ohlcvGapOutputDir: entries,
		demoDataDir,
		categoriesParquet: "server/tests/fixtures/tiny_24w_summary.parquet",
		host: "127.0.0.1",
		port: 3001,
	};
	const configPath = path.join(tmpDir, "server.config.json");
	fs.writeFileSync(configPath, JSON.stringify(config));
	return configPath;
}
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
			path.resolve(
				os.homedir(),
				".local",
				"share",
				"coverage-explorer",
				"logs",
			),
		);
	});

	it("returns config value when logDir is set in config", () => {
		const tempConfig = path.resolve(__dirname, "fixtures/_temp_logdir.json");
		try {
			fs.writeFileSync(
				tempConfig,
				JSON.stringify({
					ohlcvGapOutputDir: "server/tests/fixtures",
					categoriesParquet: "server/tests/fixtures/tiny_24w_summary.parquet",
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
			path.resolve(
				os.homedir(),
				".local",
				"share",
				"coverage-explorer",
				"logs",
			),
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
					ohlcvGapOutputDir: ["server/tests/fixtures", "demo-data"],
					categoriesParquet: "server/tests/fixtures/tiny_24w_summary.parquet",
					host: "127.0.0.1",
					port: 3001,
				}),
			);

			process.env["CONFIG_PATH"] = tempConfig;
			reloadConfig();

			const cfg = getServerConfig();
			expect(Array.isArray(cfg.ohlcvGapOutputDir)).toBe(true);
			expect(cfg.ohlcvGapOutputDir as string[]).toHaveLength(2);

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
					ohlcvGapOutputDir: ["server/tests/fixtures", "nonexistent_dir"],
					categoriesParquet: "server/tests/fixtures/tiny_24w_summary.parquet",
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
					ohlcvGapOutputDir: ["server/tests/fixtures", "server/tests/fixtures"],
					categoriesParquet: "server/tests/fixtures/tiny_24w_summary.parquet",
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
					ohlcvGapOutputDir: ["nonexistent/a", "nonexistent/b"],
					categoriesParquet: "server/tests/fixtures/tiny_24w_summary.parquet",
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
					ohlcvGapOutputDir: ["demo-data", "server/tests/fixtures"],
					categoriesParquet: "server/tests/fixtures/tiny_24w_summary.parquet",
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

describe("parent-directory dataset discovery", () => {
	afterEach(() => {
		delete process.env["CONFIG_PATH"];
		reloadConfig();
	});

	it("discovers immediate children sorted by name", () => {
		const { tmpDir, parentDir, configPath } = createParentFixture();
		try {
			makeDatasetDir(parentDir, "dataset_b", ["offset_-1w", "offset_2d"]);
			makeDatasetDir(parentDir, "dataset_a", ["offset_1d"]);

			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();

			const paths = getDatasetPaths();
			expect(paths).toHaveLength(2);
			expect(paths.map((p) => p.name)).toEqual(["dataset_a", "dataset_b"]);
			expect(paths[0].path).toBe(path.join(parentDir, "dataset_a"));
			expect(paths[1].path).toBe(path.join(parentDir, "dataset_b"));
		} finally {
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("filters out children without offset_* subdirs and stray files", () => {
		const { tmpDir, parentDir, configPath } = createParentFixture();
		try {
			makeDatasetDir(parentDir, "valid", ["offset_1d"]);
			makeDatasetDir(parentDir, "notes_archive", []); // dir without offsets
			// Deeper nesting (parent/group/scans_x/offset_*) must NOT be discovered.
			makeDatasetDir(parentDir, "group", []);
			makeDatasetDir(path.join(parentDir, "group"), "scans_x", ["offset_1d"]);
			// Stray files at parent level (including one named like an offset dir).
			fs.writeFileSync(path.join(parentDir, "stray.txt"), "not a dataset");
			fs.writeFileSync(path.join(parentDir, "offset_1d"), "a file, not a dir");

			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();

			const paths = getDatasetPaths();
			expect(paths).toHaveLength(1);
			expect(paths[0].name).toBe("valid");
		} finally {
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("skips an entry that resolves to a regular file", () => {
		const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cfg-file-"));
		try {
			const fileEntry = path.join(tmpDir, "not-a-dir");
			fs.writeFileSync(fileEntry, "file content");

			process.env["CONFIG_PATH"] = writeConfig(fileEntry, tmpDir);
			expect(() => reloadConfig()).not.toThrow();
			const paths = getDatasetPaths();
			expect(paths).toHaveLength(0);
		} finally {
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("unions parent children with explicit scan dirs and dedupes names", () => {
		const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cfg-mixed-"));
		try {
			const parentDir = path.join(tmpDir, "parent");
			const outDir = path.join(tmpDir, "other");
			fs.mkdirSync(parentDir, { recursive: true });
			fs.mkdirSync(outDir, { recursive: true });

			makeDatasetDir(parentDir, "from_parent", ["offset_1d"]);
			makeDatasetDir(parentDir, "dup_name", ["offset_1d"]);
			const dupOut = makeDatasetDir(outDir, "dup_name", ["offset_2d"]);
			makeDatasetDir(outDir, "explicit", ["offset_4w"]);

			process.env["CONFIG_PATH"] = writeConfig([parentDir, outDir], tmpDir);
			reloadConfig();

			const paths = getDatasetPaths();
			// expanded = [dup_name (parent, sorted first), from_parent (parent),
			//             dup_name (out), explicit (out)];
			// dedupe keeps the first occurrence of dup_name (from the parent).
			expect(paths.map((p) => p.name)).toEqual([
				"dup_name",
				"from_parent",
				"explicit",
			]);
			const dup = paths.find((p) => p.name === "dup_name");
			expect(dup).toBeDefined();
			if (dup) {
				expect(dup.path).toBe(path.join(parentDir, "dup_name"));
				expect(dup.path).not.toBe(dupOut);
			}
		} finally {
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("returns an empty dataset list for a missing parent", () => {
		const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cfg-missing-"));
		try {
			const missing = path.join(tmpDir, "no-such-parent");
			process.env["CONFIG_PATH"] = writeConfig(missing, tmpDir);
			reloadConfig();

			expect(getDatasetPaths()).toHaveLength(0);
		} finally {
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("returns an empty dataset list for an empty parent", () => {
		const { tmpDir, configPath } = createParentFixture();
		try {
			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();

			expect(getDatasetPaths()).toHaveLength(0);
		} finally {
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("treats an entry directly containing offset_* dirs as a single dataset", () => {
		const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cfg-scan-"));
		try {
			const scanRoot = makeDatasetDir(tmpDir, "scan_root", ["offset_-1w", "offset_1d"]);
			process.env["CONFIG_PATH"] = writeConfig(scanRoot, tmpDir);
			reloadConfig();

			const paths = getDatasetPaths();
			expect(paths).toHaveLength(1);
			expect(paths[0].name).toBe("scan_root");
		} finally {
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("prePath/postPath resolve against the first discovered child", () => {
		const { tmpDir, parentDir, configPath } = createParentFixture();
		try {
			makeDatasetDir(parentDir, "child_b", ["offset_-1w", "offset_1d"]);
			makeDatasetDir(parentDir, "child_a", ["offset_-24w", "offset_1d"]);

			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();

			// First discovered (sorted) dataset is child_a.
			expect(prePath("24w", "ohlcv_prop_days_present_df")).toBe(
				path.join(
					parentDir,
					"child_a",
					"offset_-24w",
					"ohlcv_prop_days_present_df.parquet",
				),
			);
			expect(postPath("1d", "ohlcv_present_by_date_df")).toBe(
				path.join(
					parentDir,
					"child_a",
					"offset_1d",
					"ohlcv_present_by_date_df.parquet",
				),
			);
		} finally {
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("returns the same ordering across reloadConfig", () => {
		const { tmpDir, parentDir, configPath } = createParentFixture();
		try {
			makeDatasetDir(parentDir, "zeta", ["offset_1d"]);
			makeDatasetDir(parentDir, "alpha", ["offset_1d"]);
			makeDatasetDir(parentDir, "mid", ["offset_1d"]);

			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();
			const first = getDatasetPaths().map((p) => p.name);

			reloadConfig();
			const second = getDatasetPaths().map((p) => p.name);

			expect(first).toEqual(["alpha", "mid", "zeta"]);
			expect(second).toEqual(first);
		} finally {
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	});
});

describe("generate-window-types pinning", () => {
	afterEach(() => {
		delete process.env["CONFIG_PATH"];
		reloadConfig();
	});

	const GENERATE_SCRIPT = path.resolve(
		__dirname,
		"../../scripts/generate-window-types.mjs",
	);

	function sortOffsets(a: string, b: string): number {
		const numA = parseInt(a.match(/^\d+/)?.[0] ?? "0", 10);
		const numB = parseInt(b.match(/^\d+/)?.[0] ?? "0", 10);
		if (numA !== numB) return numA - numB;
		return a.localeCompare(b);
	}

	/** Union of offset_* dirs across the config.ts-discovered datasets. */
	function offsetsFromDatasets(
		datasets: { name: string; path: string }[],
	): { pre: string[]; post: string[] } {
		const preSet = new Set<string>();
		const postSet = new Set<string>();
		for (const ds of datasets) {
			for (const entry of fs.readdirSync(ds.path, { withFileTypes: true })) {
				if (!entry.isDirectory()) continue;
				if (entry.name.startsWith("offset_-")) {
					preSet.add(entry.name.slice("offset_-".length));
				} else if (entry.name.startsWith("offset_")) {
					postSet.add(entry.name.slice("offset_".length));
				}
			}
		}
		return {
			pre: [...preSet].sort(sortOffsets),
			post: [...postSet].sort(sortOffsets),
		};
	}

	function parseOffsetsFromGenerated(content: string): {
		pre: string[];
		post: string[];
	} {
		const preMatch = content.match(/PRE_OFFSETS = (\[.*?\])/s);
		const postMatch = content.match(/POST_OFFSETS = (\[.*?\])/s);

		function isStringArray(value: unknown): value is string[] {
			return Array.isArray(value) && value.every((v) => typeof v === "string");
		}

		if (!preMatch || !postMatch) {
			throw new Error(
				"Could not parse PRE/POST_OFFSETS from generated windows file",
			);
		}
		const rawPre: unknown = JSON.parse(preMatch[1]);
		const rawPost: unknown = JSON.parse(postMatch[1]);
		if (!isStringArray(rawPre) || !isStringArray(rawPost)) {
			throw new Error(
				"Invalid PRE/POST_OFFSETS in generated windows file",
			);
		}
		return { pre: rawPre, post: rawPost };
	}

	it("pins the build script's parent expansion to config.ts discovery", () => {
		const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cfg-pin-"));
		const generatedPath = path.resolve(
			getConfigBaseDir(),
			"shared",
			"windows.generated.ts",
		);
		const backup = fs.readFileSync(generatedPath, "utf-8");
		try {
			const parentDir = path.join(tmpDir, "parent");
			fs.mkdirSync(parentDir, { recursive: true });
			// Each child has a unique offset signature, so any dataset-list drift
			// between the two expansions changes the emitted offset set.
			makeDatasetDir(parentDir, "apple", ["offset_-1w", "offset_1d"]);
			makeDatasetDir(parentDir, "banana", ["offset_-2w", "offset_2d"]);
			makeDatasetDir(parentDir, "cherry", ["offset_-4w", "offset_4w"]);

			// demoDataDir points at a nonexistent path so demo offsets stay out
			// of the comparison.
			process.env["CONFIG_PATH"] = writeConfig(
				parentDir,
				tmpDir,
				path.join(tmpDir, "no-demo"),
			);
			reloadConfig();

			// config.ts side: union of offsets across discovered datasets.
			const expected = offsetsFromDatasets(getDatasetPaths());

			// Build-script side: spawn the generator. Its findProjectRoot fixes
			// output to the real shared/windows.generated.ts regardless of
			// CONFIG_PATH, so back up + restore that file.
			execFileSync(process.execPath, [GENERATE_SCRIPT], {
				cwd: getConfigBaseDir(),
				stdio: "pipe",
			});

			const actual = parseOffsetsFromGenerated(
				fs.readFileSync(generatedPath, "utf-8"),
			);

			// Both sides must agree on the union AND the sort order.
			expect(actual).toEqual({ pre: ["1w", "2w", "4w"], post: ["1d", "2d", "4w"] });
			expect(actual).toEqual(expected);
		} finally {
			// Restore the tracked generated file and config state no matter what.
			fs.writeFileSync(generatedPath, backup, "utf-8");
			delete process.env["CONFIG_PATH"];
			reloadConfig();
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	});
});
