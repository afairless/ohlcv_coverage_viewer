import { describe, it, expect, afterEach, vi } from "vitest";
import request from "supertest";
import { mkdtempSync, writeFileSync, rmSync } from "fs";
import { resolve } from "path";
import { app } from "../../src/index";
import { reloadConfig } from "../../src/config";
import { reloadStartupSource } from "../../src/startupSource";
import { clearWindowsCache } from "../../src/windows";

// Filter helper: returns lines that are log messages (not file-logger warnings)
function stripFileLoggerWarnings(lines: string[]): string[] {
	return lines.filter((l) => !l.includes("file-logger"));
}

describe("requestLogger middleware", () => {
	// Use a shared tmpDir + config across all tests.
	// Each test sets up its own spies after config is loaded.
	let tmpDir: string;

	function setUpConfig() {
		tmpDir = mkdtempSync("/tmp/reqlog-test-");
		const config = {
			ohlcvGapOutputDir: resolve(__dirname, "../fixtures/24w_pre_only"),
			categoriesParquet: resolve(
				__dirname,
				"../fixtures/tiny_24w_summary.parquet",
			),
			host: "127.0.0.1",
			port: 9999,
		};
		const configPath = resolve(tmpDir, "server.config.json");
		writeFileSync(configPath, JSON.stringify(config));
		process.env["CONFIG_PATH"] = configPath;
		reloadConfig();
		reloadStartupSource();
		clearWindowsCache();
	}

	afterEach(() => {
		vi.restoreAllMocks();
		delete process.env["CONFIG_PATH"];
		delete process.env["LOG_LEVEL"];
		reloadConfig();
		reloadStartupSource();
		clearWindowsCache();
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it("logs an info-level line on a successful request", async () => {
		setUpConfig();
		const logLines: string[] = [];
		const warnLines: string[] = [];
		const errorLines: string[] = [];
		vi.spyOn(console, "log").mockImplementation((msg) => {
			logLines.push(msg);
		});
		vi.spyOn(console, "warn").mockImplementation((msg) => {
			warnLines.push(msg);
		});
		vi.spyOn(console, "error").mockImplementation((msg) => {
			errorLines.push(msg);
		});

		const res = await request(app).get("/api/windows");
		expect(res.status).toBe(200);
		const allLines = stripFileLoggerWarnings([
			...logLines,
			...warnLines,
			...errorLines,
		]);
		expect(allLines).toHaveLength(1);
		expect(allLines[0]).toMatch(
			/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z \[info\] request method=GET path=\/windows status=200 duration=\d+ms$/,
		);
	});

	it("skips logging for the health check endpoint", async () => {
		setUpConfig();
		const logLines: string[] = [];
		const warnLines: string[] = [];
		const errorLines: string[] = [];
		vi.spyOn(console, "log").mockImplementation((msg) => {
			logLines.push(msg);
		});
		vi.spyOn(console, "warn").mockImplementation((msg) => {
			warnLines.push(msg);
		});
		vi.spyOn(console, "error").mockImplementation((msg) => {
			errorLines.push(msg);
		});

		const res = await request(app).get("/api/health");
		expect(res.status).toBe(200);
		const allLines = stripFileLoggerWarnings([
			...logLines,
			...warnLines,
			...errorLines,
		]);
		expect(allLines).toHaveLength(0);
	});

	it("logs a warn-level line on a 400 response", async () => {
		process.env["LOG_LEVEL"] = "info";
		setUpConfig();
		const logLines: string[] = [];
		const warnLines: string[] = [];
		const errorLines: string[] = [];
		vi.spyOn(console, "log").mockImplementation((msg) => {
			logLines.push(msg);
		});
		vi.spyOn(console, "warn").mockImplementation((msg) => {
			warnLines.push(msg);
		});
		vi.spyOn(console, "error").mockImplementation((msg) => {
			errorLines.push(msg);
		});

		const res = await request(app).get(
			"/api/symbol-summary?pre=bogus&post=null",
		);
		expect(res.status).toBe(400);
		const warnOnly = stripFileLoggerWarnings(warnLines);
		expect(warnOnly).toHaveLength(1);
		expect(warnOnly[0]).toContain("method=GET");
		expect(warnOnly[0]).toContain("path=/symbol-summary");
		expect(warnOnly[0]).toContain("status=400");
	});

	it("attaches window config to the log line when present", async () => {
		setUpConfig();
		const logLines: string[] = [];
		const warnLines: string[] = [];
		const errorLines: string[] = [];
		vi.spyOn(console, "log").mockImplementation((msg) => {
			logLines.push(msg);
		});
		vi.spyOn(console, "warn").mockImplementation((msg) => {
			warnLines.push(msg);
		});
		vi.spyOn(console, "error").mockImplementation((msg) => {
			errorLines.push(msg);
		});

		const res = await request(app).get("/api/symbol-summary?pre=24w&post=null");
		expect(res.status).toBe(200);
		const allLines = stripFileLoggerWarnings([
			...logLines,
			...warnLines,
			...errorLines,
		]);
		const reqLine = allLines.find((l) => l.includes("[info] request"));
		expect(reqLine).toBeDefined();
		expect(reqLine!).toContain("/symbol-summary");
		expect(reqLine!).toContain("pre=24w");
		expect(reqLine!).toContain("post=null");
	});

	it("suppresses request logging when LOG_LEVEL=error", async () => {
		process.env["LOG_LEVEL"] = "error";
		setUpConfig();
		const logLines: string[] = [];
		const warnLines: string[] = [];
		const errorLines: string[] = [];
		vi.spyOn(console, "log").mockImplementation((msg) => {
			logLines.push(msg);
		});
		vi.spyOn(console, "warn").mockImplementation((msg) => {
			warnLines.push(msg);
		});
		vi.spyOn(console, "error").mockImplementation((msg) => {
			errorLines.push(msg);
		});

		const res = await request(app).get("/api/windows");
		expect(res.status).toBe(200);
		const allLines = stripFileLoggerWarnings([
			...logLines,
			...warnLines,
			...errorLines,
		]);
		expect(allLines).toHaveLength(0);
	});
});
