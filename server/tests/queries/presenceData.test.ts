import { describe, it, expect } from "vitest";
import { resolve } from "path";
import { queryPresenceData } from "../../src/queries/presenceData";

const FIXTURES = resolve(__dirname, "../fixtures");
const PRE_PRESENCE = `${FIXTURES}/tiny_24w_presence.parquet`;
const PRE_PRESENCE_WITH_ERROR = `${FIXTURES}/tiny_24w_presence_with_error.parquet`;
const POST_PRESENCE = `${FIXTURES}/offset_1d/ohlcv_present_by_date_df.parquet`;

describe("queryPresenceData – pre-only", () => {
	it("returns only the requested symbols", async () => {
		const rows = await queryPresenceData(
			{ pre: "24w", post: null },
			["spy", "qqq"],
			{ preFile: PRE_PRESENCE },
		);
		const syms = [...new Set(rows.map((r) => r.symbol))].sort();
		expect(syms).toEqual(["qqq", "spy"]);
	});

	it("rows are ordered by symbol then date", async () => {
		const rows = await queryPresenceData(
			{ pre: "24w", post: null },
			["spy", "qqq"],
			{ preFile: PRE_PRESENCE },
		);
		for (let i = 1; i < rows.length; i++) {
			const a = rows[i - 1];
			const b = rows[i];
			if (a.symbol === b.symbol) expect(a.date <= b.date).toBe(true);
			else expect(a.symbol < b.symbol).toBe(true);
		}
	});

	it("date is a YYYY-MM-DD string, not a Date", async () => {
		const rows = await queryPresenceData({ pre: "24w", post: null }, ["spy"], {
			preFile: PRE_PRESENCE,
		});
		expect(rows.length).toBeGreaterThan(0);
		expect(typeof rows[0].date).toBe("string");
		expect(rows[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
	});

	it("returns no rows for an unknown symbol", async () => {
		const rows = await queryPresenceData(
			{ pre: "24w", post: null },
			["__nonexistent__"],
			{ preFile: PRE_PRESENCE },
		);
		expect(rows).toEqual([]);
	});
});

describe("queryPresenceData – combined", () => {
	it("combined result has no duplicate symbol+date pairs", async () => {
		const rows = await queryPresenceData(
			{ pre: "24w", post: "1d" },
			["spy", "qqq"],
			{ preFile: PRE_PRESENCE, postFile: POST_PRESENCE },
		);
		const keys = rows.map((r) => `${r.symbol}|${r.date}`);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it("combined date range spans both windows", async () => {
		const preRows = await queryPresenceData(
			{ pre: "24w", post: null },
			["spy"],
			{ preFile: PRE_PRESENCE },
		);
		const combined = await queryPresenceData(
			{ pre: "24w", post: "1d" },
			["spy"],
			{ preFile: PRE_PRESENCE, postFile: POST_PRESENCE },
		);
		expect(combined.length).toBeGreaterThanOrEqual(preRows.length);
	});
});

describe("queryPresenceData – download_error", () => {
	it("single-file: download_error column present returns rows with field", async () => {
		const rows = await queryPresenceData({ pre: "24w", post: null }, ["spy"], {
			preFile: PRE_PRESENCE_WITH_ERROR,
		});
		expect(rows.length).toBeGreaterThan(0);
		for (const r of rows) {
			expect(typeof r.download_error).toBe("boolean");
		}
	});

	it("combined: download_error column present returns rows with field, no duplicates", async () => {
		const rows = await queryPresenceData(
			{ pre: "24w", post: "1d" },
			["spy", "qqq"],
			{ preFile: PRE_PRESENCE_WITH_ERROR, postFile: PRE_PRESENCE_WITH_ERROR },
		);
		expect(rows.length).toBeGreaterThan(0);
		for (const r of rows) {
			expect(typeof r.download_error).toBe("boolean");
		}
		const keys = rows.map((r) => `${r.symbol}|${r.date}`);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it("single-file: missing column (backwards compat) has no download_error field", async () => {
		const rows = await queryPresenceData({ pre: "24w", post: null }, ["spy"], {
			preFile: PRE_PRESENCE,
		});
		expect(rows.length).toBeGreaterThan(0);
		for (const r of rows) {
			expect(r.download_error).toBeUndefined();
		}
	});

	it("combined: missing column (backwards compat) has no download_error field", async () => {
		const rows = await queryPresenceData({ pre: "24w", post: "1d" }, ["spy"], {
			preFile: PRE_PRESENCE,
			postFile: POST_PRESENCE,
		});
		expect(rows.length).toBeGreaterThan(0);
		for (const r of rows) {
			expect(r.download_error).toBeUndefined();
		}
	});
});
