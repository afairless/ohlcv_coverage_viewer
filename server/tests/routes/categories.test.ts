import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { app } from "../../src/index";
import { useFixtureConfig } from "../helpers/useFixtureConfig";

let fixture: { restore: () => void };

beforeAll(() => {
	fixture = useFixtureConfig();
});

afterAll(() => {
	fixture.restore();
});

describe("GET /api/categories", () => {
	it("returns an array of {symbol, sector, sub_sector} rows with lowercase symbols", async () => {
		const res = await request(app).get("/api/categories");
		expect(res.status).toBe(200);
		expect(Array.isArray(res.body)).toBe(true);
		expect(res.body.length).toBeGreaterThan(0);
		for (const row of res.body) {
			expect(typeof row.symbol).toBe("string");
			expect(row.symbol).toBe(row.symbol.toLowerCase());
			expect(typeof row.sector).toBe("string");
			expect(typeof row.sub_sector).toBe("string");
		}
	});

	it("includes f1 with Finance and Insurance sector", async () => {
		const res = await request(app).get("/api/categories");
		const f1 = (
			res.body as { symbol: string; sector: string; sub_sector: string }[]
		).find((r) => r.symbol === "f1");
		expect(f1).toBeDefined();
		expect(f1!.sector).toBe("Finance and Insurance");
	});
});
