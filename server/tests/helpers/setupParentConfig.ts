import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "fs";
import { resolve } from "path";

export interface ParentDataset {
	path: string;
	name: string;
}

/**
 * Create a temporary parent directory containing two dataset children with
 * different window offsets and return a server config JSON file path pointing
 * at the parent. The server's parent auto-discovery (expandDatasetEntry in
 * config.ts) discovers the children on reload.
 *
 * Dataset A has pre offsets ["1w", "2w", "4w"] and post offsets ["1d"].
 * Dataset B has pre offsets ["2w", "4w", "8w"] and post offsets ["2d"].
 */
export function setupParentConfig(categoriesParquet: string): {
	ds1: ParentDataset;
	ds2: ParentDataset;
	configPath: string;
	parentDir: string;
	tmpDir: string;
} {
	const tmpDir = mkdtempSync("/tmp/parentcfg-");
	const parentDir = resolve(tmpDir, "parent");
	mkdirSync(parentDir, { recursive: true });

	const ds1Path = resolve(parentDir, "dataset_a");
	const ds2Path = resolve(parentDir, "dataset_b");

	for (const pre of ["1w", "2w", "4w"]) {
		mkdirSync(resolve(ds1Path, `offset_-${pre}`), { recursive: true });
	}
	mkdirSync(resolve(ds1Path, "offset_1d"), { recursive: true });

	for (const pre of ["2w", "4w", "8w"]) {
		mkdirSync(resolve(ds2Path, `offset_-${pre}`), { recursive: true });
	}
	mkdirSync(resolve(ds2Path, "offset_2d"), { recursive: true });

	const config = {
		ohlcvGapOutputDir: parentDir,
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
		parentDir,
		tmpDir,
	};
}

/**
 * Create a config whose ohlcvGapOutputDir entry points at a regular file
 * (a config typo). The isDirectory guard in expandDatasetEntry must skip it
 * with a warning instead of crashing readdir with ENOTDIR, yielding zero
 * datasets.
 */
export function setupFileEntryConfig(categoriesParquet: string): {
	configPath: string;
	tmpDir: string;
} {
	const tmpDir = mkdtempSync("/tmp/parentcfg-file-");
	const filePath = resolve(tmpDir, "not-a-dir");
	writeFileSync(filePath, "i am a file, not a directory");

	const config = {
		ohlcvGapOutputDir: filePath,
		demoDataDir: resolve(tmpDir, "no-demo"),
		categoriesParquet,
		host: "127.0.0.1",
		port: 9999,
	};

	const configPath = resolve(tmpDir, "server.config.json");
	writeFileSync(configPath, JSON.stringify(config));

	return { configPath, tmpDir };
}

export function teardownParentConfig(tmpDir: string): void {
	rmSync(tmpDir, { recursive: true, force: true });
}