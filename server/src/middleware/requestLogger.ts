import type { Request, Response, NextFunction } from "express";
import { log } from "../logger";

export function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  // Skip health-check noise
  if (req.path === "/api/health") {
    next();
    return;
  }

  const start = Date.now();

  // Capture the response finish event — fires after headers are sent and
  // the status code is final.
  res.on("finish", () => {
    const elapsed = Date.now() - start;
    const kv: Record<string, unknown> = {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      duration: `${elapsed}ms`,
    };

    // Attach window config and dataset if present (set by parseConfigMiddleware)
    const windowConfig = (req as unknown as Record<string, unknown>).windowConfig as
      | { pre?: string; post?: string }
      | undefined;
    if (windowConfig) {
      kv.pre = windowConfig.pre ?? "null";
      kv.post = windowConfig.post ?? "null";
    }
    const dataset = (req as unknown as Record<string, unknown>).parsedDataset as
      | string
      | undefined;
    if (dataset) kv.dataset = dataset;

    // Attach symbol count for POST endpoints that carry symbol lists
    if (req.method === "POST" && typeof req.body === "object" && req.body) {
      const syms = (req.body as Record<string, unknown>).symbols;
      if (Array.isArray(syms)) kv.n_symbols = syms.length;
    }

    // Choose log level based on status code
    const level =
      res.statusCode >= 500 ? "error"
      : res.statusCode >= 400 ? "warn"
      : "info";

    log(level, "request", kv);
  });

  next();
}
