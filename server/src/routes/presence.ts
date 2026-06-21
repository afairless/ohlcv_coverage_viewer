import { Router } from "express";
import { queryPresenceData } from "../queries/presenceData";
import { querySymbolEvents } from "../queries/symbolEvents";
import { queryOutsideWindow } from "../queries/outsideWindow";
import { parseConfigMiddleware } from "../middleware/parseConfigMiddleware";
import { parseSymbols, bodySymbols } from "../parseSymbols";

export const presenceRouter = Router();

presenceRouter.get("/presence", parseConfigMiddleware, async (req, res, next) => {
	try {
		const { parsedDataset: dataset, windowConfig: config } = req;
		const syms = parseSymbols(req.query.symbols);
		if (!syms?.length) {
			res.status(400).json({ error: "symbols required" });
			return;
		}
		res.json(
			await queryPresenceData(config!, syms, undefined, dataset),
		);
	} catch (err) {
		next(err);
	}
});

// Body-parameter variant — the symbol list can run past Node's default 16 KB
// header cap when a bin-click or lasso-select fans selectedSymbols out to
// hundreds or thousands of tickers, which Vite's dev proxy rejects with 431.
// The middleware handles the body merge for config parsing; symbols come from req.body.
presenceRouter.post("/presence", parseConfigMiddleware, async (req, res, next) => {
	try {
		const { parsedDataset: dataset, windowConfig: config } = req;
		const syms = bodySymbols(req.body);
		if (!syms?.length) {
			res.status(400).json({ error: "symbols required" });
			return;
		}
		res.json(
			await queryPresenceData(config!, syms, undefined, dataset),
		);
	} catch (err) {
		next(err);
	}
});

presenceRouter.get("/symbol-events", parseConfigMiddleware, async (req, res, next) => {
	try {
		const { parsedDataset: dataset, windowConfig: config } = req;
		const { symbols } = req.query;
		const syms = symbols !== undefined ? parseSymbols(symbols) : null;
		if (symbols !== undefined && !syms?.length) {
			res.status(400).json({ error: "invalid symbols" });
			return;
		}
		res.json(
			await querySymbolEvents(config!, syms, undefined, dataset),
		);
	} catch (err) {
		next(err);
	}
});

presenceRouter.post("/symbol-events", parseConfigMiddleware, async (req, res, next) => {
	try {
		const { parsedDataset: dataset, windowConfig: config } = req;
		const syms = bodySymbols(req.body);
		if (!syms?.length) {
			res.status(400).json({ error: "symbols required" });
			return;
		}
		res.json(
			await querySymbolEvents(config!, syms, undefined, dataset),
		);
	} catch (err) {
		next(err);
	}
});

presenceRouter.get("/outside-window", parseConfigMiddleware, async (req, res, next) => {
	try {
		const { parsedDataset: dataset, windowConfig: config } = req;
		const { symbols } = req.query;
		const syms = symbols !== undefined ? parseSymbols(symbols) : null;
		if (symbols !== undefined && !syms?.length) {
			res.status(400).json({ error: "invalid symbols" });
			return;
		}
		res.json(
			await queryOutsideWindow(config!, syms, undefined, dataset),
		);
	} catch (err) {
		next(err);
	}
});

presenceRouter.post("/outside-window", parseConfigMiddleware, async (req, res, next) => {
	try {
		const { parsedDataset: dataset, windowConfig: config } = req;
		const syms = bodySymbols(req.body);
		if (!syms?.length) {
			res.status(400).json({ error: "symbols required" });
			return;
		}
		res.json(
			await queryOutsideWindow(config!, syms, undefined, dataset),
		);
	} catch (err) {
		next(err);
	}
});
