import express from "express";
import { resolve } from "path";
import rateLimit from "express-rate-limit";
import { coverageRouter } from "./routes/coverage";
import { gapsRouter } from "./routes/gaps";
import { presenceRouter } from "./routes/presence";
import { categoriesRouter } from "./routes/categories";
import { windowsRouter } from "./routes/windows";
import { datasetsRouter } from "./routes/datasets";
import {
	getServerConfig,
	getConfigBaseDir,
	getDatasetPaths,
	getLogDir,
} from "./config";
import { requestLogger } from "./middleware/requestLogger";
import { log } from "./logger";
import { initFileLogger, closeFileLogger } from "./fileLogger";

export const app = express();

app.use((_req, res, next) => {
	res.setHeader("X-Content-Type-Options", "nosniff");
	res.setHeader("X-Frame-Options", "DENY");
	res.setHeader("X-XSS-Protection", "1; mode=block");
	next();
});

app.use(
	"/api",
	rateLimit({
		windowMs: 15 * 60 * 1000,
		max: 1000,
		standardHeaders: true,
		legacyHeaders: false,
	}),
);

// Endpoints that accept a large symbol list (e.g. POST /api/year-month-coverage
// when the sidebar filter shrinks the universe) put it in the JSON body to
// avoid the per-URL header limit Node enforces by default.
app.use(express.json({ limit: "1mb" }));

app.use(requestLogger);

app.get("/api/health", (_req, res) => {
	res.json({ status: "ok" });
});

app.use("/api", coverageRouter);
app.use("/api", gapsRouter);
app.use("/api", presenceRouter);
app.use("/api", categoriesRouter);
app.use("/api", windowsRouter);
app.use("/api", datasetsRouter);

app.use(
	(
		err: Error,
		req: express.Request,
		res: express.Response,
		_next: express.NextFunction,
	) => {
		const kv: Record<string, unknown> = {
			method: req.method,
			path: req.path,
			err: err.message ?? String(err),
		};
		const windowConfig = (req as unknown as Record<string, unknown>)
			.windowConfig as { pre?: string; post?: string } | undefined;
		if (windowConfig) {
			kv.pre = windowConfig.pre ?? "null";
			kv.post = windowConfig.post ?? "null";
		}
		const dataset = (req as unknown as Record<string, unknown>).parsedDataset as
			| string
			| undefined;
		if (dataset) kv.dataset = dataset;

		log("error", "unhandled", kv);
		if (err.stack) console.error(err.stack);

		const msg =
			process.env.NODE_ENV === "production"
				? "internal server error"
				: (err.message ?? "internal server error");
		res.status(500).json({ error: msg });
	},
);

if (process.env.NODE_ENV === "production") {
	const cfg = getServerConfig();
	const distPath = resolve(
		getConfigBaseDir(),
		cfg.clientDistDir ?? "client/dist",
	);
	app.use(express.static(distPath));
	app.get("*", (_req, res) => res.sendFile(resolve(distPath, "index.html")));
}

if (require.main === module) {
	const cfg = getServerConfig();
	const logDir = initFileLogger(getLogDir());

	process.on("SIGTERM", () => {
		closeFileLogger();
		process.exit(0);
	});

	process.on("SIGINT", () => {
		closeFileLogger();
		process.exit(0);
	});

	app.listen(cfg.port, cfg.host, () => {
		log("info", "startup", { host: cfg.host, port: cfg.port, logDir });
		const datasets = getDatasetPaths();
		if (datasets.length > 0) {
			log("info", "startup", {
				n_datasets: datasets.length,
				names: datasets.map((d) => d.name).join(","),
			});
		}
	});
}
