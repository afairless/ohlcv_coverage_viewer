import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../src/index";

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