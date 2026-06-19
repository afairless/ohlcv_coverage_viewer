import { Router } from "express";
import { discoverWindows } from "../windows";
import { getActiveDir } from "../startupSource";
import { parseDataset } from "../datasetUtils";
import { getDatasetDir } from "../config";

export const windowsRouter = Router();

windowsRouter.get("/windows", (req, res) => {
	const dataset = parseDataset(req.query.dataset);
	const dir = dataset ? getDatasetDir(dataset) : getActiveDir();
	const { pre, post } = dir
		? discoverWindows(dir)
		: { pre: [], post: [] };
	res.json({
		preOffsets: pre,
		postOffsets: post,
		// Default selection: widest pre-scan offset (largest numeric value).
		// If no pre-scan windows exist, use the first post-scan offset.
		defaultPre: pre.length > 0 ? pre[pre.length - 1] : null,
		defaultPost: post.length > 0 ? post[0] : null,
	});
});
