import { describe, it, expect } from "vitest";
import { mkdtempSync, mkdirSync, rmSync } from "fs";
import { resolve } from "path";
import { discoverWindows, clearWindowsCache } from "../src/windows";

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
	it("discovers pre-scan and post-scan offsets from existing fixture dirs", () => {
		const fixtureDir = resolve(__dirname, "fixtures");
		const { pre, post } = discoverWindows(fixtureDir);
		expect(pre).toContain("1w");
		expect(post).toContain("1d");
	});

	it("returns empty arrays when the output directory has no offset_* dirs", () => {
		const tmpDir = mkdtempSync("/tmp/windows-empty-");
		try {
			const { pre, post } = discoverWindows(tmpDir);
			expect(pre).toEqual([]);
			expect(post).toEqual([]);
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("returns empty arrays when baseDir does not exist", () => {
		const { pre, post } = discoverWindows("/nonexistent/path");
		expect(pre).toEqual([]);
		expect(post).toEqual([]);
	});

	it("sorts offsets by numeric prefix, not lexicographically", () => {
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
			const { pre } = discoverWindows(tmpDir);
			expect(pre).toEqual(["1w", "2w", "4w", "12w", "24w"]);
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("ignores non-offset directories like __pycache__ or .git", () => {
		const tmpDir = mkdtempSync("/tmp/windows-ignore-");
		try {
			createOffsetDirs(tmpDir, [
				"offset_-2w",
				"offset_1d",
				"__pycache__",
				"logs",
				"some_random_dir",
			]);
			const { pre, post } = discoverWindows(tmpDir);
			expect(pre).toEqual(["2w"]);
			expect(post).toEqual(["1d"]);
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("returns fresh results on every call (no caching)", () => {
		const tmpDir = mkdtempSync("/tmp/windows-nocache-");
		try {
			createOffsetDirs(tmpDir, ["offset_-24w"]);
			const result1 = discoverWindows(tmpDir);
			expect(result1.pre).toEqual(["24w"]);

			// Add a new offset directory
			mkdirSync(resolve(tmpDir, "offset_-12w"));

			// Without caching, the new directory is picked up on the next call
			const result2 = discoverWindows(tmpDir);
			expect(result2.pre).toEqual(["12w", "24w"]);
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("clearWindowsCache is a no-op (backward compat)", () => {
		// Should not throw
		clearWindowsCache();
		expect(true).toBe(true);
	});

	it("handles directories named offset_ (no suffix) gracefully", () => {
		const tmpDir = mkdtempSync("/tmp/windows-nosuffix-");
		try {
			createOffsetDirs(tmpDir, ["offset_", "offset_-"]);
			const { pre, post } = discoverWindows(tmpDir);
			// offset_ with no suffix has empty string as post offset
			// offset_- with no suffix has empty string as pre offset
			expect(pre).toEqual([""]);
			expect(post).toEqual([""]);
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});
});