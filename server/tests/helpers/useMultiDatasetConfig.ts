import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "fs";
import { resolve } from "path";

export interface TempDataset {
	path: string;
	name: string;
}

/**
 * Create two temporary fixture directories with different window offsets
 * and return a server config JSON file path pointing to both.
 *
 * Dataset A has pre offsets ["1w", "2w", "4w"] and post offsets ["1d"].
 * Dataset B has pre offsets ["2w", "4w", "8w"] and post offsets ["2d"].
 */
export function setupMultiDataset(
	categoriesParquet: string,
): {
	ds1: TempDataset;
	ds2: TempDataset;
	configPath: string;
	tmpDir: string;
} {
	const tmpDir = mkdtempSync("/tmp/multids-");

	const ds1Path = resolve(tmpDir, "dataset_a");
	const ds2Path = resolve(tmpDir, "dataset_b");

	for (const pre of ["1w", "2w", "4w"]) {
		mkdirSync(resolve(ds1Path, `offset_-${pre}`), { recursive: true });
	}
	mkdirSync(resolve(ds1Path, "offset_1d"), { recursive: true });

	for (const pre of ["2w", "4w", "8w"]) {
		mkdirSync(resolve(ds2Path, `offset_-${pre}`), { recursive: true });
	}
	mkdirSync(resolve(ds2Path, "offset_2d"), { recursive: true });

	const config = {
		ohlcvGapOutputDir: [ds1Path, ds2Path],
		demoDataDir: resolve(tmpDir, "no-demo"),
		categoriesParquet,
		host: "127.0.0.1",
		port: 9999,
	};

	const configPath = resolve(tmpDir, "server.config.json");
	writeFileSync(configPath, JSON.stringify(config));

	return {
		ds1: { path: ds1Path, name: "dataset_a" },
		ds2: { path: ds2Path, name: "dataset_b" },
		configPath,
		tmpDir,
	};
}

export function teardownMultiDataset(tmpDir: string): void {
	rmSync(tmpDir, { recursive: true, force: true });
}