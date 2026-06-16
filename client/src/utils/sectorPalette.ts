/**
 * 20-color qualitative palette (Tableau-20-inspired) for sector-level traces.
 *
 * These colors provide reasonable distinction for most common color vision
 * deficiencies. Use `shadeOfColor()` to generate sub-sector shades within
 * a sector's hue family.
 */
export const SECTOR_COLORS: string[] = [
	"#4e79a7",
	"#59a14f",
	"#f28e2b",
	"#e15759",
	"#b07aa1",
	"#76b7b2",
	"#ff9da7",
	"#9c755f",
	"#bab0ac",
	"#edc948",
	"#af7aa1",
	"#86b7d9",
	"#f08e2b",
	"#c75a5a",
	"#9e755f",
	"#babbac",
	"#edc938",
	"#4979a7",
	"#59a13f",
	"#e25749",
];

/** Parse a hex colour string into its R, G, B components (0–255 each). */
function hexToRgb(hex: string): [number, number, number] {
	const h = hex.replace("#", "");
	const num = Number.parseInt(h, 16);
	return [(num >> 16) & 0xff, (num >> 8) & 0xff, num & 0xff];
}

/** Convert an sRGB component to linear light for luminance calculations. */
function srgbToLinear(c: number): number {
	const s = c / 255;
	return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** Compute relative luminance of an sRGB colour (per WCAG). */
function relativeLuminance(rgb: [number, number, number]): number {
	return (
		0.2126 * srgbToLinear(rgb[0]) +
		0.7152 * srgbToLinear(rgb[1]) +
		0.0722 * srgbToLinear(rgb[2])
	);
}

/**
 * Generate a shade of a base colour by varying lightness.
 *
 * Converts the hex colour to HSL, then interpolates lightness between ~35%
 * (darkest, index=0) and ~80% (lightest, index=total-1). Lighter shades are
 * slightly desaturated to avoid pastel washout.
 *
 * @param hex - Base hex colour (e.g. "#4e79a7").
 * @param index - Zero-based index of this sub-sector within its sector.
 * @param total - Total number of sub-sectors in the sector.
 * @param alpha - Opacity value in [0, 1]; embedded in the returned rgba string.
 * @returns An `rgba(r, g, b, alpha)` CSS colour string.
 *
 * **Edge case — single sub-sector:** When `total === 1`, the shade matches the
 * base colour at ~55% lightness (midpoint, not the extreme dark end).
 */
export function shadeOfColor(
	hex: string,
	index: number,
	total: number,
	alpha: number = 1,
): string {
	const [r, g, b] = hexToRgb(hex);

	// Convert sRGB to normalised [0, 1] for the hue formula
	const rN = r / 255;
	const gN = g / 255;
	const bN = b / 255;

	const cMax = Math.max(rN, gN, bN);
	const cMin = Math.min(rN, gN, bN);
	const delta = cMax - cMin;

	// Hue (0–360)
	let hue = 0;
	if (delta > 0) {
		if (cMax === rN) {
			hue = 60 * (((gN - bN) / delta) % 6);
		} else if (cMax === gN) {
			hue = 60 * ((bN - rN) / delta + 2);
		} else {
			hue = 60 * ((rN - gN) / delta + 4);
		}
	}
	if (hue < 0) hue += 360;

	// Lightness (0–100%)
	const lightness = ((cMax + cMin) / 2) * 100;

	// Saturation (0–100%)
	const saturation =
		delta === 0
			? 0
			: (delta / (1 - Math.abs((2 * (cMax + cMin)) / 2 - 1))) * 100;

	// Interpolate lightness between ~35% and ~80%
	const minLightness = 35;
	const maxLightness = 80;
	const t = total > 1 ? index / (total - 1) : 0.5; // single sub-sector → midpoint
	const newLightness = minLightness + t * (maxLightness - minLightness);

	// Desaturate lighter shades slightly to avoid pastel washout
	// At minLightness → keep saturation; at maxLightness → reduce by 20%
	const desaturateFactor = 1 - t * 0.2;
	const newSaturation = saturation * desaturateFactor;

	// Convert HSL back to RGB
	const sNorm = newSaturation / 100;
	const lNorm = newLightness / 100;
	const a = sNorm * Math.min(lNorm, 1 - lNorm);
	const f = (n: number) => {
		const k = (n + hue / 30) % 12;
		return lNorm - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
	};

	const newR = Math.round(f(0) * 255);
	const newG = Math.round(f(8) * 255);
	const newB = Math.round(f(4) * 255);

	return `rgba(${newR}, ${newG}, ${newB}, ${alpha})`;
}

/**
 * Get a readable (light or dark) text colour to overlay on a given background hex.
 *
 * Uses WCAG relative luminance to decide: dark text on light backgrounds,
 * light text on dark backgrounds.
 */
export function textColorForBackground(hex: string): string {
	const rgb = hexToRgb(hex);
	const lum = relativeLuminance(rgb);
	return lum > 0.5 ? "#111" : "#eee";
}
