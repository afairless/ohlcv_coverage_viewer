import { describe, it, expect, afterEach } from "vitest";
import request from "supertest";
import { resolve } from "path";
import { app } from "../../src/index";
import { reloadConfig } from "../../src/config";
import { reloadStartupSource } from "../../src/startupSource";
import {
	setupParentConfig,
	setupFileEntryConfig,
	teardownParentConfig,
} from "../helpers/setupParentConfig";

describe("GET /api/datasets", () => {
	it("returns datasets array and a default", async () => {
		const res = await request(app).get("/api/datasets");
		expect(res.status).toBe(200);
		expect(res.body).toHaveProperty("datasets");
		expect(res.body).toHaveProperty("default");
		expect(Array.isArray(res.body.datasets)).toBe(true);
	});

	it("returns datasets sorted alphabetically", async () => {
		const res = await request(app).get("/api/datasets");
		const names = res.body.datasets as string[];
		// Verify sorted (ascending)
		for (let i = 1; i < names.length; i++) {
			expect(names[i - 1].localeCompare(names[i])).toBeLessThanOrEqual(0);
		}
	});

	it("default is the first dataset name when datasets exist", async () => {
		const res = await request(app).get("/api/datasets");
		if (res.body.datasets.length > 0) {
			expect(res.body.default).toBe(res.body.datasets[0]);
		} else {
			expect(res.body.default).toBeNull();
		}
	});

	it("response values are strings", async () => {
		const res = await request(app).get("/api/datasets");
		for (const name of res.body.datasets) {
			expect(typeof name).toBe("string");
		}
		if (res.body.default !== null) {
			expect(typeof res.body.default).toBe("string");
		}
	});
});

const categoriesParquet = resolve(
	__dirname,
	"../fixtures/tiny_24w_summary.parquet",
);

describe("GET /api/datasets through parent config", () => {
	afterEach(() => {
		delete process.env["CONFIG_PATH"];
		reloadConfig();
		reloadStartupSource();
	});

	it("discovers parent children sorted and defaults to the first", async () => {
		const { configPath, ds1, ds2, tmpDir } =
			setupParentConfig(categoriesParquet);
		try {
			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();
			reloadStartupSource();

			const res = await request(app).get("/api/datasets");
			expect(res.status).toBe(200);
			expect(res.body.datasets).toEqual(["dataset_a", "dataset_b"]);
			expect(res.body.default).toBe(ds1.name);
			expect(res.body.default).not.toBe(ds2.name);
		} finally {
			teardownParentConfig(tmpDir);
		}
	});

	it("does not crash when an entry resolves to a regular file", async () => {
		const { configPath, tmpDir } = setupFileEntryConfig(categoriesParquet);
		try {
			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();
			reloadStartupSource();

			const res = await request(app).get("/api/datasets");
			expect(res.status).toBe(200);
			expect(res.body.datasets).toEqual([]);
			expect(res.body.default).toBeNull();
		} finally {
			teardownParentConfig(tmpDir);
		}
	});
});