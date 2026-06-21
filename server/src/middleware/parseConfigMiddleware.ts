import type { Request, Response, NextFunction } from "express";
import type { ParsedQs } from "qs";
import { parseDataset } from "../datasetUtils";
import { parseWindowConfig } from "../routes/parseWindowConfig";

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

/**
 * Express middleware that parses and validates the dataset and window config
 * from each request once, then attaches them to `req.parsedDataset` and
 * `req.windowConfig`.
 *
 * Applies to routes that need window-aware dataset resolution. The merge
 * handles both GET (query-only) and POST (query + JSON body) patterns:
 *
 * - GET:  `req.query` provides `pre`, `post`, and `dataset` params
 * - POST: `req.query` provides `dataset`; `req.body` provides `pre`, `post`
 *         (or they come from query params)
 */
export function parseConfigMiddleware(
	req: Request,
	res: Response,
	next: NextFunction,
): void {
	const dataset = parseDataset(req.query.dataset) ?? undefined;

	// Merge query params with body for POST handlers that pass pre/post
	// in the body alongside the large symbol list.
	const merged: ParsedQs = req.method === "POST"
		? { ...req.query, ...(req.body as object) }
		: req.query;

	const config = parseWindowConfig(merged, dataset);

	if (!config) {
		res.status(400).json({ error: "invalid window config" });
		return;
	}

	req.parsedDataset = dataset;
	req.windowConfig = config;
	next();
}