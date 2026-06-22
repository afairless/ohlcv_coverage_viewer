import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { log, logTimer } from "../src/logger";

describe("log()", () => {
  let lines: string[];
  let logSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    lines = [];
    logSpy = vi.spyOn(console, "log").mockImplementation((msg) => {
      lines.push(msg);
    });
    warnSpy = vi.spyOn(console, "warn").mockImplementation((msg) => {
      lines.push(msg);
    });
    errorSpy = vi.spyOn(console, "error").mockImplementation((msg) => {
      lines.push(msg);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env["LOG_LEVEL"];
  });

  it("writes a formatted line to console.log for info level", () => {
    log("info", "startup", { source: "real", port: 3001 });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toBe("[info] startup source=real port=3001");
  });

  it("writes to console.warn for warn level", () => {
    log("warn", "request", { status: 400, path: "/test" });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toBe("[warn] request status=400 path=/test");
  });

  it("writes to console.error for error level", () => {
    log("error", "query", { err: "timeout" });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toBe('[error] query err=timeout');
  });

  it("accepts empty kv", () => {
    log("info", "test", {});
    expect(lines).toHaveLength(1);
    expect(lines[0]).toBe("[info] test ");
  });

  it("uses null for null values and empty string for undefined", () => {
    log("info", "test", { a: null, b: undefined });
    expect(lines[0]).toBe("[info] test a=null b=");
  });

  it("quotes values containing spaces", () => {
    log("info", "test", { msg: "file not found" });
    expect(lines[0]).toBe('[info] test msg="file not found"');
  });

  it("quotes values containing equals sign", () => {
    log("info", "test", { expr: "a=b" });
    expect(lines[0]).toBe('[info] test expr="a=b"');
  });

  it("respects LOG_LEVEL=warn (suppresses info and debug)", () => {
    process.env["LOG_LEVEL"] = "warn";
    log("info", "startup", {});
    log("warn", "request", { status: 400 });
    log("error", "query", { err: "fail" });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("[warn]");
    expect(lines[1]).toContain("[error]");
  });

  it("respects LOG_LEVEL=error (suppresses info, debug, warn)", () => {
    process.env["LOG_LEVEL"] = "error";
    log("info", "startup", {});
    log("warn", "request", {});
    log("error", "query", { err: "fail" });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("[error]");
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
});

describe("logTimer()", () => {
  let lines: string[];
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    lines = [];
    logSpy = vi.spyOn(console, "log").mockImplementation((msg) => {
      lines.push(msg);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env["LOG_LEVEL"];
  });

  it("logs a duration when the returned function is called", () => {
    const done = logTimer("info", "query", { label: "testQuery" });
    done({ rows: 42 });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(
      /^\[info\] query label=testQuery rows=42 duration=\d+ms$/,
    );
  });

  it("includes extra fields in the log line", () => {
    const done = logTimer("info", "query", { label: "test" });
    done({ rows: 10, file: "data.parquet" });
    expect(lines[0]).toMatch(/file=data\.parquet/);
    expect(lines[0]).toMatch(/label=test/);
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
