import { describe, it, expect, afterEach } from "vitest";
import path from "path";
import fs from "fs";
import { reloadConfig } from "../src/config";
import { parseDataset } from "../src/datasetUtils";

const FIXTURE_CONFIG = path.resolve(__dirname, "fixtures/test-config.json");

describe("parseDataset", () => {
	afterEach(() => {
		delete process.env["CONFIG_PATH"];
		reloadConfig();
	});

	it("returns null for undefined input", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();
		expect(parseDataset(undefined)).toBeNull();
	});

	it("returns null for null input", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();
		expect(parseDataset(null)).toBeNull();
	});

	it("returns null for empty string", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();
		expect(parseDataset("")).toBeNull();
	});

	it("returns null for non-string input", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();
		expect(parseDataset(123)).toBeNull();
	});

	it("returns dataset name for a valid dataset", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();
		// The fixture config points to server/tests/fixtures which has base name "fixtures"
		expect(parseDataset("fixtures")).toBe("fixtures");
	});

	it("returns null for an invalid dataset name", () => {
		process.env["CONFIG_PATH"] = FIXTURE_CONFIG;
		reloadConfig();
		expect(parseDataset("nonexistent")).toBeNull();
	});
});
