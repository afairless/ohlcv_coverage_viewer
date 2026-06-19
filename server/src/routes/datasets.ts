import { Router } from "express";
import { getDatasetPaths } from "../config";

export const datasetsRouter = Router();

datasetsRouter.get("/datasets", (_req, res) => {
	const datasets = getDatasetPaths();
	const names = datasets.map((d) => d.name).sort();
	res.json({
		datasets: names,
		default: names[0] ?? null,
	});
});