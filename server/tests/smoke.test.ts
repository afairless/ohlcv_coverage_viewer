import { describe, it, expect, afterEach } from "vitest";
import request from "supertest";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "fs";
import { resolve } from "path";
import { app } from "../src/index";
import {
	initFileLogger,
	closeFileLogger,
	writeLogLine,
} from "../src/fileLogger";

describe("smoke: server boots", () => {
	it("responds 200 on /api/health", async () => {
		const res = await request(app).get("/api/health");
		expect(res.status).toBe(200);
		expect(res.body).toEqual({ status: "ok" });
	});
});

describe("file logger startup integration", () => {
	let tmpDir: string;

	afterEach(() => {
		closeFileLogger();
		if (tmpDir && existsSync(tmpDir)) {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("writes log lines to the expected file", () => {
		tmpDir = mkdtempSync("/tmp/smoke-flog-");
		initFileLogger(tmpDir);

		writeLogLine(
			"2026-06-24T12:00:00Z [info] startup host=localhost port=3001",
		);
		closeFileLogger();

		const today = new Date().toISOString().slice(0, 10);
		const logFile = resolve(tmpDir, `server-${today}.log`);
		expect(existsSync(logFile)).toBe(true);
		const content = readFileSync(logFile, "utf-8");
		expect(content).toContain("[info] startup host=localhost port=3001");
	});

	it("appends multiple lines", () => {
		tmpDir = mkdtempSync("/tmp/smoke-flog-");
		initFileLogger(tmpDir);

		writeLogLine("line one");
		writeLogLine("line two");
		closeFileLogger();

		const today = new Date().toISOString().slice(0, 10);
		const logFile = resolve(tmpDir, `server-${today}.log`);
		const content = readFileSync(logFile, "utf-8");
		const lines = content.trim().split("\n");
		// First line is the rotation header from initFileLogger
		expect(lines).toHaveLength(3);
		expect(lines[1]).toBe("line one");
		expect(lines[2]).toBe("line two");
	});

	it("creates the log directory if missing", () => {
		const nestedDir = mkdtempSync("/tmp/smoke-flog-") + "/nested/sub";
		tmpDir = nestedDir;
		initFileLogger(nestedDir);
		expect(existsSync(nestedDir)).toBe(true);
	});
});
