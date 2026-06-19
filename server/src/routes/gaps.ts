import { Router } from "express";
import { cached } from "../cache";
import { queryGapStats } from "../queries/gapStats";
import { windowConfigKey } from "@shared/types";
import { parseWindowConfig } from "./parseWindowConfig";
import { parseDataset } from "../datasetUtils";

export const gapsRouter = Router();

gapsRouter.get("/gap-stats", async (req, res, next) => {
	try {
		const dataset = parseDataset(req.query.dataset);
		const config = parseWindowConfig(req.query, dataset ?? undefined);
		if (!config) {
			res.status(400).json({ error: "invalid window config" });
			return;
		}
		const data = await cached(
			`gap-stats:${dataset ?? "default"}:${windowConfigKey(config)}`,
			() => queryGapStats(config, undefined, dataset ?? undefined),
		);
		res.json(data);
	} catch (err) {
		next(err);
	}
});
