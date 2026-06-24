import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import path from "path";
import fs from "fs";
import {
	initFileLogger,
	writeLogLine,
	closeFileLogger,
} from "../src/fileLogger";

describe("fileLogger", () => {
	let tmpDir: string;

	beforeEach(() => {
		tmpDir = fs.mkdtempSync(path.resolve(__dirname, "fixtures/_filelog-"));
	});

	afterEach(() => {
		closeFileLogger();
		// Clean up temp directory recursively
		if (fs.existsSync(tmpDir)) {
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it("initFileLogger creates the directory", () => {
		const nestedDir = path.join(tmpDir, "nested", "logs");
		const resolved = initFileLogger(nestedDir);
		expect(resolved).toBe(path.resolve(nestedDir));
		expect(fs.existsSync(nestedDir)).toBe(true);
	});

	it("writeLogLine writes to correct file with expected content", () => {
		initFileLogger(tmpDir);
		const today = new Date().toISOString().slice(0, 10);
		const filePath = path.join(tmpDir, `server-${today}.log`);

		writeLogLine("test message");
		closeFileLogger();

		const content = fs.readFileSync(filePath, "utf-8");
		expect(content).toContain("test message");
	});

	it("writeLogLine appends, not overwrites", () => {
		initFileLogger(tmpDir);
		const today = new Date().toISOString().slice(0, 10);
		const filePath = path.join(tmpDir, `server-${today}.log`);

		writeLogLine("line one");
		writeLogLine("line two");
		closeFileLogger();

		const content = fs.readFileSync(filePath, "utf-8");
		const lines = content.trim().split("\n");

		// First line should be the rotation header, next lines are the messages
		const msgLines = lines.filter(
			(l) => !l.includes("file-logger rotation"),
		);
		expect(msgLines).toHaveLength(2);
		expect(msgLines[0]).toContain("line one");
		expect(msgLines[1]).toContain("line two");
	});

	it("missing directory is created", () => {
		const deepDir = path.join(tmpDir, "a", "b", "c");
		expect(fs.existsSync(deepDir)).toBe(false);

		initFileLogger(deepDir);
		expect(fs.existsSync(deepDir)).toBe(true);
	});

	it("closeFileLogger is idempotent", () => {
		initFileLogger(tmpDir);
		writeLogLine("idempotent test");

		// First close
		closeFileLogger();
		// Second close should be no-op (no error)
		expect(() => closeFileLogger()).not.toThrow();
	});

	it("writeLogLine before init is a no-op with a warning", () => {
		const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

		// Call writeLogLine before initFileLogger
		writeLogLine("before init");

		expect(warnSpy).toHaveBeenCalled();
		const msg = warnSpy.mock.calls[0]?.[0] ?? "";
		expect(msg).toContain("write-before-init");

		warnSpy.mockRestore();
	});

	it("double initFileLogger reopens and writes go to the new directory", () => {
		const dirA = path.join(tmpDir, "a");
		const dirB = path.join(tmpDir, "b");
		const today = new Date().toISOString().slice(0, 10);

		// First init
		initFileLogger(dirA);
		writeLogLine("first stream");

		// Second init — should switch to new directory
		initFileLogger(dirB);
		writeLogLine("second stream");

		closeFileLogger();

		// First file should contain the first write
		const fileA = path.join(dirA, `server-${today}.log`);
		const contentA = fs.readFileSync(fileA, "utf-8");
		expect(contentA).toContain("first stream");
		expect(contentA).not.toContain("second stream");

		// Second file should contain the second write
		const fileB = path.join(dirB, `server-${today}.log`);
		const contentB = fs.readFileSync(fileB, "utf-8");
		expect(contentB).toContain("second stream");
		expect(contentB).not.toContain("first stream");
	});

	it("rotation header is written on new file creation", () => {
		initFileLogger(tmpDir);
		const today = new Date().toISOString().slice(0, 10);
		const filePath = path.join(tmpDir, `server-${today}.log`);

		writeLogLine("first message");
		closeFileLogger();

		const content = fs.readFileSync(filePath, "utf-8");
		const lines = content.trim().split("\n");

		// First line should be the rotation header
		const headerLines = lines.filter((l) =>
			l.includes("file-logger rotation"),
		);
		expect(headerLines.length).toBeGreaterThanOrEqual(1);
		expect(headerLines[0]).toContain(`new-file=server-${today}.log`);
	});

	it("write error is caught (read-only directory); console.warn called; no crash", () => {
		const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

		// Create a read-only directory
		const readOnlyDir = path.join(tmpDir, "readonly");
		fs.mkdirSync(readOnlyDir, { recursive: true });
		// Remove write permission
		fs.chmodSync(readOnlyDir, 0o444);

		initFileLogger(readOnlyDir);
		// This should trigger a write error (can't append to file in read-only dir)
		writeLogLine("should fail");

		// console.warn should have been called
		expect(warnSpy).toHaveBeenCalled();

		// Restore permissions so cleanup works
		fs.chmodSync(readOnlyDir, 0o755);
		warnSpy.mockRestore();
	});

	it("daily rotation creates a new file when date changes", () => {
		// Use fake timers to control dates
		vi.useFakeTimers();

		// Set to June 24, 2026
		const day1 = new Date(2026, 5, 24, 12, 0, 0);
		vi.setSystemTime(day1);

		initFileLogger(tmpDir);
		writeLogLine("day one log");

		// Advance to next day
		const day2 = new Date(2026, 5, 25, 0, 0, 1);
		vi.setSystemTime(day2);

		writeLogLine("day two log");
		closeFileLogger();

		vi.useRealTimers();

		const fileDay1 = path.join(tmpDir, "server-2026-06-24.log");
		const fileDay2 = path.join(tmpDir, "server-2026-06-25.log");

		// Verify both files exist
		expect(fs.existsSync(fileDay1)).toBe(true);
		expect(fs.existsSync(fileDay2)).toBe(true);

		// Content checks
		const content1 = fs.readFileSync(fileDay1, "utf-8");
		const content2 = fs.readFileSync(fileDay2, "utf-8");

		expect(content1).toContain("day one log");
		expect(content2).toContain("day two log");
	});
});