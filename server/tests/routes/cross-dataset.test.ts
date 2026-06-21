import { describe, it, expect, afterEach } from "vitest";
import request from "supertest";
import { resolve } from "path";
import { app } from "../../src/index";
import { reloadConfig } from "../../src/config";
import { reloadStartupSource } from "../../src/startupSource";
import { clearCache } from "../../src/cache";
import {
	setupMultiDataset,
	teardownMultiDataset,
} from "../helpers/useMultiDatasetConfig";

const categoriesParquet = resolve(
	__dirname,
	"../fixtures/tiny_24w_summary.parquet",
);

describe("cross-dataset requests", () => {
	afterEach(() => {
		delete process.env["CONFIG_PATH"];
		reloadConfig();
		reloadStartupSource();
		clearCache();
	});

	it("validates offsets against the requested dataset, not the first", async () => {
		const { ds1, ds2, configPath, tmpDir } =
			setupMultiDataset(categoriesParquet);

		try {
			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();
			reloadStartupSource();
			clearCache();

			// Dataset A has ["1w", "2w", "4w"] pre offsets
			// Dataset B has ["2w", "4w", "8w"] pre offsets — different!

			// Request dataset B with B's own valid offset "8w" — should succeed
			const res1 = await request(app)
				.get("/api/symbol-summary")
				.query({ pre: "8w", post: "null", dataset: ds2.name });
			expect(res1.status).toBe(200);

			// Request dataset B with A-only offset "1w" — should return 400
			const res2 = await request(app)
				.get("/api/symbol-summary")
				.query({ pre: "1w", post: "null", dataset: ds2.name });
			expect(res2.status).toBe(400);
		} finally {
			teardownMultiDataset(tmpDir);
		}
	});

	it("accepts any valid pre offset for the requested dataset", async () => {
		const { ds2, configPath, tmpDir } = setupMultiDataset(categoriesParquet);

		try {
			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();
			reloadStartupSource();
			clearCache();

			// All of dataset B's valid pre offsets should succeed
			for (const pre of ["2w", "4w", "8w"]) {
				const res = await request(app)
					.get("/api/symbol-summary")
					.query({ pre, post: "null", dataset: ds2.name });
				expect(res.status).toBe(200);
			}
		} finally {
			teardownMultiDataset(tmpDir);
		}
	});

	it("rejects offsets invalid for the requested dataset", async () => {
		const { ds2, configPath, tmpDir } = setupMultiDataset(categoriesParquet);

		try {
			process.env["CONFIG_PATH"] = configPath;
			reloadConfig();
			reloadStartupSource();
			clearCache();

			// Offsets that only exist in dataset A should fail for dataset B
			for (const pre of ["1w"]) {
				const res = await request(app)
					.get("/api/symbol-summary")
					.query({ pre, post: "null", dataset: ds2.name });
				expect(res.status).toBe(400);
			}
		} finally {
			teardownMultiDataset(tmpDir);
		}
	});
});