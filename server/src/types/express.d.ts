// Express Request augmentation for dataset-aware config parsing middleware.
// The parseConfigMiddleware attaches parsedDataset and windowConfig to every
// request routed through coverage, gaps, and presence route groups.

declare global {
	namespace Express {
		interface Request {
			/** The validated dataset name, or undefined if none was specified. */
			parsedDataset?: string;
			/** The parsed and validated window config, or null if invalid. */
			windowConfig?: import("@shared/types").WindowConfig | null;
		}
	}
}

export {};