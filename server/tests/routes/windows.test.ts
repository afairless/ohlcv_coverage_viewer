import { describe, it, expect, afterEach } from "vitest";
import request from "supertest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "fs";
import { resolve } from "path";
import { app } from "../../src/index";
import { reloadConfig } from "../../src/config";
import { reloadStartupSource } from "../../src/startupSource";
import { clearWindowsCache } from "../../src/windows";
import {
	setupParentConfig,
	setupFileEntryConfig,
	teardownParentConfig,
} from "../helpers/setupParentConfig";

async function withWindowsFixture(fixtureDir: string, fn: () => Promise<void>) {
	const tmpDir = mkdtempSync("/tmp/windows-route-");
	const config = {
		ohlcvGapOutputDir: fixtureDir,
		demoDataDir: resolve(tmpDir, "no-demo-here"),
		categoriesParquet: resolve(
			__dirname,
			"../fixtures/tiny_24w_summary.parquet",
		),
		host: "127.0.0.1",
		port: 9999,
	};
	const configPath = resolve(tmpDir, "server.config.json");
	writeFileSync(configPath, JSON.stringify(config));
	process.env["CONFIG_PATH"] = configPath;
	reloadConfig();
	reloadStartupSource();
	clearWindowsCache();
	try {
		await fn();
	} finally {
		rmSync(tmpDir, { recursive: true, force: true });
		delete process.env["CONFIG_PATH"];
	}
}

function createOffsetDirs(baseDir: string, dirs: string[]) {
	for (const d of dirs) {
		mkdirSync(resolve(baseDir, d), { recursive: true });
	}
}

describe("GET /api/windows", () => {
	afterEach(() => {
		delete process.env["CONFIG_PATH"];
		reloadConfig();
		reloadStartupSource();
		clearWindowsCache();
	});

	it("returns preOffsets and postOffsets from discovered windows", async () => {
		const tmpDir = mkdtempSync("/tmp/windows-route-test-");
		try {
			createOffsetDirs(tmpDir, [
				"offset_-1w",
				"offset_-2w",
				"offset_-4w",
				"offset_-12w",
				"offset_-24w",
				"offset_1d",
				"offset_2d",
				"offset_3d",
				"offset_1w",
				"offset_2w",
			]);
			await withWindowsFixture(tmpDir, async () => {
				const res = await request(app).get("/api/windows");
				expect(res.status).toBe(200);
				expect(res.body.preOffsets).toEqual(["1w", "2w", "4w", "12w", "24w"]);
				expect(res.body.postOffsets).toEqual(["1d", "2d", "3d", "1w", "2w"]);
				expect(res.body.defaultPre).toBe("24w");
				expect(res.body.defaultPost).toBe("1d");
			});
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("returns empty preOffsets for pre-only scenario", async () => {
		const tmpDir = mkdtempSync("/tmp/windows-route-pre-");
		try {
			createOffsetDirs(tmpDir, [
				"offset_-1w",
				"offset_-2w",
				"offset_-4w",
				"offset_-12w",
				"offset_-24w",
			]);
			await withWindowsFixture(tmpDir, async () => {
				const res = await request(app).get("/api/windows");
				expect(res.status).toBe(200);
				expect(res.body.preOffsets).toHaveLength(5);
				expect(res.body.postOffsets).toEqual([]);
				expect(res.body.defaultPre).toBe("24w");
				expect(res.body.defaultPost).toBeNull();
			});
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("returns empty postOffsets for post-only scenario", async () => {
		const tmpDir = mkdtempSync("/tmp/windows-route-post-");
		try {
			createOffsetDirs(tmpDir, ["offset_1d", "offset_2d", "offset_3d"]);
			await withWindowsFixture(tmpDir, async () => {
				const res = await request(app).get("/api/windows");
				expect(res.status).toBe(200);
				expect(res.body.preOffsets).toEqual([]);
				expect(res.body.postOffsets).toEqual(["1d", "2d", "3d"]);
				expect(res.body.defaultPre).toBeNull();
				expect(res.body.defaultPost).toBe("1d");
			});
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("returns empty arrays when no windows exist", async () => {
		const tmpDir = mkdtempSync("/tmp/windows-route-none-");
		try {
			await withWindowsFixture(tmpDir, async () => {
				const res = await request(app).get("/api/windows");
				expect(res.status).toBe(200);
				expect(res.body.preOffsets).toEqual([]);
				expect(res.body.postOffsets).toEqual([]);
				expect(res.body.defaultPre).toBeNull();
				expect(res.body.defaultPost).toBeNull();
			});
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("handles single pre offset with single post offset", async () => {
		const tmpDir = mkdtempSync("/tmp/windows-route-single-");
		try {
			createOffsetDirs(tmpDir, ["offset_-4w", "offset_1w"]);
			await withWindowsFixture(tmpDir, async () => {
				const res = await request(app).get("/api/windows");
				expect(res.status).toBe(200);
				expect(res.body.preOffsets).toEqual(["4w"]);
				expect(res.body.postOffsets).toEqual(["1w"]);
				expect(res.body.defaultPre).toBe("4w");
				expect(res.body.defaultPost).toBe("1w");
			});
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});
});

const categoriesParquet = resolve(
	__dirname,
	"../fixtures/tiny_24w_summary.parquet",
);

describe("GET /api/windows through parent config", () => {
	afterEach(() => {
		delete process.env["CONFIG_PATH"];
		reloadConfig();
		reloadStartupSource();
		clearWindowsCache();
	});

	it("uses the default (first) child's windows when no dataset is given", async () => {
		const { configPath, tmpDir } = setupParentConfig(categoriesParquet);
		try {
			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();
			reloadStartupSource();
			clearWindowsCache();

			const res = await request(app).get("/api/windows");
			expect(res.status).toBe(200);
			// No dataset param falls back to the active dir — the default,
			// alphabetically-first child (dataset_a), pinning the default flip
			// through a parent config.
			expect(res.body.preOffsets).toEqual(["1w", "2w", "4w"]);
			expect(res.body.postOffsets).toEqual(["1d"]);
		} finally {
			teardownParentConfig(tmpDir);
		}
	});

	it("scopes windows to a requested child dataset", async () => {
		const { configPath, tmpDir } = setupParentConfig(categoriesParquet);
		try {
			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();
			reloadStartupSource();
			clearWindowsCache();

			const res = await request(app)
				.get("/api/windows")
				.query({ dataset: "dataset_b" });
			expect(res.status).toBe(200);
			expect(res.body.preOffsets).toEqual(["2w", "4w", "8w"]);
			expect(res.body.postOffsets).toEqual(["2d"]);
		} finally {
			teardownParentConfig(tmpDir);
		}
	});

	it("returns empty windows for a file-entry config without crashing", async () => {
		const { configPath, tmpDir } = setupFileEntryConfig(categoriesParquet);
		try {
			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();
			reloadStartupSource();
			clearWindowsCache();

			const res = await request(app).get("/api/windows");
			expect(res.status).toBe(200);
			expect(res.body.preOffsets).toEqual([]);
			expect(res.body.postOffsets).toEqual([]);
			expect(res.body.defaultPre).toBeNull();
			expect(res.body.defaultPost).toBeNull();
		} finally {
			teardownParentConfig(tmpDir);
		}
	});
});
