import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "fs";
import { resolve } from "path";
import { discoverWindows, clearWindowsCache } from "../src/windows";
import { reloadConfig } from "../src/config";

/**
 * Helper: create a temp directory with a server.config.json pointing at a
 * fixture subdirectory, then reload the config and windows cache.
 */
async function withWindowsFixture(
	fixtureDir: string,
	fn: () => Promise<void>,
) {
	const tmpDir = mkdtempSync("/tmp/windows-test-");
	const config = {
		ohlcvGapOutputDir: fixtureDir,
		categoriesParquet: resolve(__dirname, "fixtures/tiny_24w_summary.parquet"),
		host: "127.0.0.1",
		port: 9999,
	};
	const configPath = resolve(tmpDir, "server.config.json");
	writeFileSync(configPath, JSON.stringify(config));
	process.env["CONFIG_PATH"] = configPath;
	reloadConfig();
	clearWindowsCache();
	try {
		await fn();
	} finally {
		rmSync(tmpDir, { recursive: true, force: true });
		delete process.env["CONFIG_PATH"];
	}
}

/**
 * Create a temporary directory with the given offset subdirectories.
 * Directories are created without any files inside (discovery only checks
 * directory names, not file contents).
 */
function createOffsetDirs(baseDir: string, dirs: string[]) {
	for (const d of dirs) {
		mkdirSync(resolve(baseDir, d), { recursive: true });
	}
}

describe("discoverWindows", () => {
	afterEach(() => {
		delete process.env["CONFIG_PATH"];
		clearWindowsCache();
	});

	it("discovers pre-scan and post-scan offsets from existing fixture dirs", async () => {
		// Use the project's existing fixture directory with known offsets
		await withWindowsFixture(
			resolve(__dirname, "fixtures"),
			async () => {
				const { pre, post } = discoverWindows();
				expect(pre).toContain("1w");
				expect(post).toContain("1d");
			},
		);
	});

	it("returns empty arrays when the output directory has no offset_* dirs", async () => {
		const tmpDir = mkdtempSync("/tmp/windows-empty-");
		try {
			await withWindowsFixture(tmpDir, async () => {
				const { pre, post } = discoverWindows();
				expect(pre).toEqual([]);
				expect(post).toEqual([]);
			});
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("sorts offsets by numeric prefix, not lexicographically", async () => {
		const tmpDir = mkdtempSync("/tmp/windows-sort-");
		try {
			// Create dirs in unsorted order
			createOffsetDirs(tmpDir, [
				"offset_-12w",
				"offset_-1w",
				"offset_-24w",
				"offset_-2w",
				"offset_-4w",
			]);
			await withWindowsFixture(tmpDir, async () => {
				const { pre } = discoverWindows();
				expect(pre).toEqual(["1w", "2w", "4w", "12w", "24w"]);
			});
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("ignores non-offset directories like __pycache__ or .git", async () => {
		const tmpDir = mkdtempSync("/tmp/windows-ignore-");
		try {
			createOffsetDirs(tmpDir, [
				"offset_-2w",
				"offset_1d",
				"__pycache__",
				"logs",
				"some_random_dir",
			]);
			await withWindowsFixture(tmpDir, async () => {
				const { pre, post } = discoverWindows();
				expect(pre).toEqual(["2w"]);
				expect(post).toEqual(["1d"]);
			});
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("caches results and returns the same object on second call", async () => {
		const tmpDir = mkdtempSync("/tmp/windows-cache-");
		try {
			createOffsetDirs(tmpDir, ["offset_-24w"]);
			await withWindowsFixture(tmpDir, async () => {
				const result1 = discoverWindows();
				const result2 = discoverWindows();
				expect(result1).toBe(result2);
			});
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("clearWindowsCache resets the cache for a fresh scan", async () => {
		const tmpDir = mkdtempSync("/tmp/windows-clearcache-");
		try {
			// First scan with one offset
			createOffsetDirs(tmpDir, ["offset_-1w"]);
			await withWindowsFixture(tmpDir, async () => {
				const { pre } = discoverWindows();
				expect(pre).toEqual(["1w"]);

				// Add another offset to the directory
				mkdirSync(resolve(tmpDir, "offset_-2w"));

				// Without clearing cache, discoverWindows returns stale data
				const stale = discoverWindows();
				expect(stale.pre).toEqual(["1w"]);

				// After clearing cache, re-scan picks up the new dir
				clearWindowsCache();
				const fresh = discoverWindows();
				expect(fresh.pre).toEqual(["1w", "2w"]);
			});
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("handles directories named offset_ (no suffix) gracefully", async () => {
		const tmpDir = mkdtempSync("/tmp/windows-nosuffix-");
		try {
			createOffsetDirs(tmpDir, ["offset_", "offset_-"]);
			await withWindowsFixture(tmpDir, async () => {
				const { pre, post } = discoverWindows();
				// offset_ with no suffix has empty string as post offset
				// offset_- with no suffix has empty string as pre offset
				expect(pre).toEqual([""]);
				expect(post).toEqual([""]);
			});
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});
});