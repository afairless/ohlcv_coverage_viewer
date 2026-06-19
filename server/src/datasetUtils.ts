import { getDatasetPaths } from "./config";

/**
 * Validates and normalizes a dataset query parameter.
 * Returns the validated dataset name, or null (meaning "use default/first").
 */
export function parseDataset(q: unknown): string | null {
	if (typeof q !== "string" || !q) return null;
	const known = getDatasetPaths().map((d) => d.name);
	return known.includes(q) ? q : null;
}