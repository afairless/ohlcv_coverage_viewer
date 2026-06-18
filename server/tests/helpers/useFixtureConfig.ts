import { mkdtempSync, writeFileSync, rmSync } from "fs";
import { resolve } from "path";
import { reloadConfig } from "../../src/config";
import { reloadStartupSource } from "../../src/startupSource";
import { clearCache } from "../../src/cache";

const FIXTURES_DIR = resolve(__dirname, "../fixtures");
const PROJECT_ROOT = resolve(__dirname, "../../..");

/**
 * Sets up an isolated config environment using the test fixtures.
 * Call in beforeAll/afterAll of test files that need the real fixture data.
 */
export function useFixtureConfig() {
	const tmpDir = mkdtempSync("/tmp/fixture-config-");
	const config = {
		ohlcvGapOutputDir: FIXTURES_DIR,
		demoDataDir: resolve(tmpDir, "no-demo"),
		categoriesParquet: resolve(
			PROJECT_ROOT,
			"demo-data/symbol_industry_df.parquet",
		),
		host: "127.0.0.1",
		port: 9999,
	};
	const configPath = resolve(tmpDir, "server.config.json");
	writeFileSync(configPath, JSON.stringify(config));
	process.env["CONFIG_PATH"] = configPath;
	reloadConfig();
	reloadStartupSource();
	clearCache();

	return {
		restore() {
			delete process.env["CONFIG_PATH"];
			reloadConfig();
			reloadStartupSource();
			clearCache();
			rmSync(tmpDir, { recursive: true, force: true });
		},
	};
}
