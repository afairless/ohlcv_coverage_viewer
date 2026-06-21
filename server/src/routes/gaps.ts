import { Router } from "express";
import { cached } from "../cache";
import { queryGapStats } from "../queries/gapStats";
import { windowConfigKey } from "@shared/types";
import { parseConfigMiddleware } from "../middleware/parseConfigMiddleware";

export const gapsRouter = Router();

gapsRouter.get("/gap-stats", parseConfigMiddleware, async (req, res, next) => {
	try {
		const { parsedDataset: dataset, windowConfig: config } = req;
		const data = await cached(
			`gap-stats:${dataset ?? "default"}:${windowConfigKey(config!)}`,
			() => queryGapStats(config!, undefined, dataset),
		);
		res.json(data);
	} catch (err) {
		next(err);
	}
});
