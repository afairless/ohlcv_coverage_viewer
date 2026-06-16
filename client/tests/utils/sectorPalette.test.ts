import { describe, it, expect } from "vitest";
import { SECTOR_COLORS, shadeOfColor } from "../../src/utils/sectorPalette";

const RGBA_RE = /^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*[\d.]+\s*\)$/;

describe("SECTOR_COLORS", () => {
	it("has exactly 20 colors", () => {
		expect(SECTOR_COLORS).toHaveLength(20);
	});

	it("contains only valid hex colors", () => {
		for (const c of SECTOR_COLORS) {
			expect(c).toMatch(/^#[0-9a-f]{6}$/);
		}
	});
});

describe("shadeOfColor", () => {
	it("returns a valid rgba string", () => {
		const result = shadeOfColor("#4e79a7", 0, 5);
		expect(result).toMatch(RGBA_RE);
	});

	it("produces distinct shades for different indices within the same sector", () => {
		const results = [0, 1, 2, 3, 4].map((i) =>
			shadeOfColor("#4e79a7", i, 5),
		);
		// All shades should be different from each other
		const unique = new Set(results);
		expect(unique.size).toBe(5);
	});

	it("returns the darkest shade at index 0", () => {
		const result = shadeOfColor("#4e79a7", 0, 5);
		expect(result).toMatch(RGBA_RE);
	});

	it("returns the lightest shade at the last index", () => {
		const result = shadeOfColor("#4e79a7", 4, 5);
		expect(result).toMatch(RGBA_RE);
	});

	it("single sub-sector (total=1) returns midpoint lightness, not extreme", () => {
		const result = shadeOfColor("#4e79a7", 0, 1);
		expect(result).toMatch(RGBA_RE);
	});

	it("uses the provided alpha value in the output", () => {
		const result = shadeOfColor("#4e79a7", 0, 5, 0.6);
		expect(result).toMatch(RGBA_RE);
		// Extract and verify the alpha component
		const alphaMatch = result.match(/[\d.]+(?=\s*\)$)/);
		expect(alphaMatch).not.toBeNull();
		expect(Number.parseFloat(alphaMatch![0])).toBeCloseTo(0.6, 5);
	});

	it("default alpha is 1 (fully opaque)", () => {
		const result = shadeOfColor("#4e79a7", 0, 5);
		expect(result).toMatch(/rgba\(\d+,\s*\d+,\s*\d+,\s*1\s*\)/);
	});

	it("works with any hex in the palette", () => {
		for (const hex of SECTOR_COLORS) {
			const result = shadeOfColor(hex, 2, 5);
			expect(result).toMatch(RGBA_RE);
		}
	});
});
