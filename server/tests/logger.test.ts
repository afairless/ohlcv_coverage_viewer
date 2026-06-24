import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import path from "path";
import fs from "fs";
import { log, logTimer } from "../src/logger";
import * as fileLogger from "../src/fileLogger";

// Regex matching ISO 8601 UTC timestamps without milliseconds
const TS_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z /;

// Strip the leading timestamp for simpler assertions on the content
function stripTs(s: string): string {
	return s.replace(TS_PATTERN, "");
}

let _logTmpDir: string;

function initLoggerTmpDir(): void {
	_logTmpDir = fs.mkdtempSync(path.resolve(__dirname, "fixtures/_logtest-"));
	fileLogger.initFileLogger(_logTmpDir);
}

function cleanupLoggerTmpDir(): void {
	fileLogger.closeFileLogger();
	if (_logTmpDir && fs.existsSync(_logTmpDir)) {
		try {
			fs.rmSync(_logTmpDir, { recursive: true, force: true });
		} catch {
			// ignore cleanup errors
		}
	}
}

describe("log()", () => {
	let lines: string[];

	beforeEach(() => {
		initLoggerTmpDir();
		lines = [];
		vi.spyOn(console, "log").mockImplementation((msg) => {
			lines.push(msg);
		});
		vi.spyOn(console, "warn").mockImplementation((msg) => {
			lines.push(msg);
		});
		vi.spyOn(console, "error").mockImplementation((msg) => {
			lines.push(msg);
		});
	});

	afterEach(() => {
		vi.restoreAllMocks();
		delete process.env["LOG_LEVEL"];
		delete process.env["LOG_FILE_LEVEL"];
		cleanupLoggerTmpDir();
	});

	it("writes a formatted line to console.log for info level", () => {
		log("info", "startup", { source: "real", port: 3001 });
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatch(TS_PATTERN);
		expect(stripTs(lines[0])).toBe("[info] startup source=real port=3001");
	});

	it("writes to console.warn for warn level", () => {
		log("warn", "request", { status: 400, path: "/test" });
		expect(lines).toHaveLength(1);
		expect(stripTs(lines[0])).toBe("[warn] request status=400 path=/test");
	});

	it("writes to console.error for error level", () => {
		log("error", "query", { err: "timeout" });
		expect(lines).toHaveLength(1);
		expect(stripTs(lines[0])).toBe("[error] query err=timeout");
	});

	it("accepts empty kv", () => {
		log("info", "test", {});
		expect(lines).toHaveLength(1);
		expect(stripTs(lines[0])).toBe("[info] test ");
	});

	it("uses null for null values and empty string for undefined", () => {
		log("info", "test", { a: null, b: undefined });
		expect(stripTs(lines[0])).toBe("[info] test a=null b=");
	});

	it("quotes values containing spaces", () => {
		log("info", "test", { msg: "file not found" });
		expect(stripTs(lines[0])).toBe('[info] test msg="file not found"');
	});

	it("quotes values containing equals sign", () => {
		log("info", "test", { expr: "a=b" });
		expect(stripTs(lines[0])).toBe('[info] test expr="a=b"');
	});

	it("respects LOG_LEVEL=warn (suppresses info and debug)", () => {
		process.env["LOG_LEVEL"] = "warn";
		log("info", "startup", {});
		log("warn", "request", { status: 400 });
		log("error", "query", { err: "fail" });
		expect(lines).toHaveLength(2);
		expect(stripTs(lines[0])).toContain("[warn]");
		expect(stripTs(lines[1])).toContain("[error]");
	});

	it("respects LOG_LEVEL=error (suppresses info, debug, warn)", () => {
		process.env["LOG_LEVEL"] = "error";
		log("info", "startup", {});
		log("warn", "request", {});
		log("error", "query", { err: "fail" });
		expect(lines).toHaveLength(1);
		expect(stripTs(lines[0])).toContain("[error]");
	});

	it("respects LOG_LEVEL=debug (shows everything)", () => {
		process.env["LOG_LEVEL"] = "debug";
		log("debug", "cache", { key: "test", event: "hit" });
		log("info", "startup", {});
		log("warn", "request", {});
		log("error", "query", {});
		expect(lines).toHaveLength(4);
	});

	it("defaults to debug when LOG_LEVEL is unset", () => {
		log("debug", "cache", { key: "x", event: "miss" });
		expect(lines).toHaveLength(1);
	});

	it("uses debug level for unrecognised LOG_LEVEL values", () => {
		process.env["LOG_LEVEL"] = "bogus";
		log("debug", "test", {});
		expect(lines).toHaveLength(1);
	});

	it("produces lines with a valid ISO timestamp prefix", () => {
		log("info", "test", {});
		expect(lines[0]).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z /);
	});

	describe("LOG_FILE_LEVEL", () => {
		let writeSpy: ReturnType<typeof vi.spyOn>;

		beforeEach(() => {
			writeSpy = vi.spyOn(fileLogger, "writeLogLine");
		});

		it("calls writeLogLine when LOG_FILE_LEVEL includes the level", () => {
			process.env["LOG_FILE_LEVEL"] = "info";
			log("info", "test", {});
			expect(writeSpy).toHaveBeenCalled();
		});

		it("does not call writeLogLine when LOG_FILE_LEVEL suppresses the level", () => {
			process.env["LOG_FILE_LEVEL"] = "error";
			log("info", "test", {});
			expect(writeSpy).not.toHaveBeenCalled();
		});

		it("defaults to debug when LOG_FILE_LEVEL is unset", () => {
			log("debug", "test", {});
			expect(writeSpy).toHaveBeenCalled();
		});

		it("passes the timestamped line to writeLogLine", () => {
			log("info", "test", { key: "val" });
			expect(writeSpy).toHaveBeenCalled();
			const line = writeSpy.mock.calls[0][0] as string;
			expect(line).toMatch(TS_PATTERN);
			expect(stripTs(line)).toBe("[info] test key=val");
		});
	});
});

describe("logTimer()", () => {
	let lines: string[];

	beforeEach(() => {
		initLoggerTmpDir();
		lines = [];
		vi.spyOn(console, "log").mockImplementation((msg) => {
			lines.push(msg);
		});
	});

	afterEach(() => {
		vi.restoreAllMocks();
		delete process.env["LOG_LEVEL"];
		delete process.env["LOG_FILE_LEVEL"];
		cleanupLoggerTmpDir();
	});

	it("logs a duration when the returned function is called", () => {
		const done = logTimer("info", "query", { label: "testQuery" });
		done({ rows: 42 });
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatch(TS_PATTERN);
		expect(stripTs(lines[0])).toMatch(
			/^\[info\] query label=testQuery rows=42 duration=\d+ms$/,
		);
	});

	it("includes extra fields in the log line", () => {
		const done = logTimer("info", "query", { label: "test" });
		done({ rows: 10, file: "data.parquet" });
		expect(stripTs(lines[0])).toMatch(/file=data\.parquet/);
		expect(stripTs(lines[0])).toMatch(/label=test/);
	});

	it("returns a no-op when LOG_LEVEL suppresses the level", () => {
		process.env["LOG_LEVEL"] = "error";
		const done = logTimer("info", "query", { label: "silent" });
		done({ rows: 0 });
		expect(lines).toHaveLength(0);
	});

	it("no-op returned by logTimer handles an empty extra arg", () => {
		process.env["LOG_LEVEL"] = "error";
		const done = logTimer("info", "query", { label: "silent" });
		done();
		expect(lines).toHaveLength(0);
	});
});
