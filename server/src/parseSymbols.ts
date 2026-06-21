/**
 * Symbol (ticker) parsing utilities for route handlers.
 *
 * Imported by coverage and presence routes instead of duplicating or
 * cross-importing from route files.
 */

const TICKER_RE = /^[a-z0-9.-]+$/;

/**
 * Parse a comma-separated symbol string into a validated array of tickers.
 * Returns null when the input is empty or no valid symbols remain.
 */
export function parseSymbols(raw: unknown): string[] | null {
	if (typeof raw !== "string" || !raw.trim()) return null;
	const candidates = raw
		.split(",")
		.map((s) => s.trim().toLowerCase())
		.filter(Boolean);
	const valid = candidates.filter((s) => TICKER_RE.test(s));
	return valid.length ? valid : null;
}

/**
 * Extract symbols from the request body, which may come as an array
 * or a comma-separated string. This is the POST-body variant used
 * when the symbol set is too large for a query-string parameter.
 */
export function bodySymbols(body: unknown): string[] | null {
	const raw = (body as { symbols?: unknown } | null | undefined)?.symbols;
	if (Array.isArray(raw)) return parseSymbols(raw.join(","));
	return parseSymbols(raw);
}