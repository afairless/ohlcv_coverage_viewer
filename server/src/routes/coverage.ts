import { Router } from "express";
import { cached } from "../cache";
import { querySymbolSummary } from "../queries/symbolSummary";
import { queryYearMonthCoverage } from "../queries/yearMonthCoverage";
import { parseSymbols } from "../parseSymbols";
import { windowConfigKey } from "@shared/types";
import { parseConfigMiddleware } from "../middleware/parseConfigMiddleware";

export const coverageRouter = Router();

coverageRouter.get("/symbol-summary", parseConfigMiddleware, async (req, res, next) => {
	try {
		const { parsedDataset: dataset, windowConfig: config } = req;
		// Safe: parseConfigMiddleware validates and sets windowConfig before routes run
		const data = await cached(
			`symbol-summary:${dataset ?? "default"}:${windowConfigKey(config!)}`,
			() => querySymbolSummary(config!, undefined, dataset),
		);
		res.json(data);
	} catch (err) {
		next(err);
	}
});

coverageRouter.get("/year-month-coverage", parseConfigMiddleware, async (req, res, next) => {
	try {
		const { parsedDataset: dataset, windowConfig: config } = req;
		const data = await cached(
			`ym-coverage:${dataset ?? "default"}:${windowConfigKey(config!)}`,
			() => queryYearMonthCoverage(config!, null, undefined, dataset),
		);
		res.json(data);
	} catch (err) {
		next(err);
	}
});

// Symbol-filtered variant. The symbol list can run to ~35 KB for the
// 7k-ticker universe, well past Node's default per-request header cap, so
// callers pass it in a JSON body instead of on the query string.
// The middleware handles the body merge for config parsing; the handler
// still reads symbols from req.body.
coverageRouter.post("/year-month-coverage", parseConfigMiddleware, async (req, res, next) => {
	try {
		const { parsedDataset: dataset, windowConfig: config } = req;
		const raw = (req.body as { symbols?: unknown }).symbols;
		const symbols = Array.isArray(raw)
			? parseSymbols(raw.join(","))
			: parseSymbols(raw);
		if (!symbols?.length) {
			res.status(400).json({ error: "symbols required" });
			return;
		}
		// Per-symbol-set queries skip the response cache; TanStack Query on the
		// client memoizes by query key so repeat lookups are still cheap.
		res.json(
			await queryYearMonthCoverage(config!, symbols, undefined, dataset),
		);
	} catch (err) {
		next(err);
	}
});
