# Testability Comparison: Browser-Only vs. Node.js Backend
**Date:** 2026-05-24  
**Context:** Architecture decision for Coverage Explorer — React + DuckDB + Plotly visualization tool

---

## Background

Two architectures were evaluated for the Coverage Explorer:

**Browser-only:** DuckDB WASM runs inside a Web Worker in the browser. Parquet files are served by Vite's dev server and read via HTTP range requests (`httpfs`). No separate backend process.

**Node.js backend:** Express server runs `@duckdb/node-api` (native compiled bindings). Frontend React app calls a REST API via `fetch`. Two processes in development (Vite dev server + Express).

The Node.js backend was selected. This document records the testability analysis that informed that decision.

---

## What Needs Testing

The app has four testable layers:

1. **SQL queries** — gaps-and-islands pattern, year-month aggregation, outside-window join, symbol filtering
2. **Data transforms** — client-side RLE (gap run computation for Plot H), Zustand store reducers, filter composition, Plotly figure builders
3. **React components and hooks** — rendering, filter-driven re-renders, chart prop construction
4. **Integration** — filter change → query → data → correct plot output

---

## The Core Problem with Browser-Only Testing

The SQL queries are the most important and non-trivial logic in the app. In the browser-only architecture they live inside DuckDB WASM, which has fundamental environment requirements that conflict with standard Node.js test tooling:

| Requirement | Vitest (Node.js mode) | jsdom | Playwright (Chromium) |
|---|:---:|:---:|:---:|
| WebAssembly | Yes | Partial | Yes |
| Web Worker | No | No | Yes |
| SharedArrayBuffer | Requires flags | No | Yes |
| HTTP range requests (httpfs) | No | No | Yes |

Vitest's default mode (Node.js) cannot run Web Workers or SharedArrayBuffer without experimental Node.js flags. DuckDB WASM's multi-threaded bundle fails or silently downgrades in this environment. **The only environment where DuckDB WASM behaves exactly as it does in production is a real browser.**

---

## Layer-by-Layer Comparison

### Layer 1: SQL Queries

**Browser-only options:**

*Option A — Mock DuckDB.* Stub `getDB()` to return canned data. The SQL is never executed. TypeScript type errors are caught but logic errors in SQL are not.

*Option B — DuckDB WASM Node.js bundle.* `@duckdb/duckdb-wasm` ships a separate Node.js CJS bundle. Use `registerFileBuffer` to load parquet test fixtures from disk without HTTP:
```typescript
import * as duckdb from '@duckdb/duckdb-wasm/dist/duckdb-node-cjs.cjs';
const parquetData = readFileSync('tests/fixtures/tiny_24w.parquet');
await db.registerFileBuffer('test.parquet', parquetData);
```
This actually executes real SQL, which is valuable. But: no Web Worker, no SharedArrayBuffer, no httpfs — the initialization path diverges from production. Bugs in the WASM init or httpfs layer are not caught.

*Option C — Playwright E2E.* Real browser, real DuckDB WASM, real HTTP requests to fixture parquets. Catches everything but requires a running Vite dev server, is slow (5–30 seconds per test), and failure messages are browser console logs rather than stack traces.

**Node.js backend:**

`@duckdb/node-api` is native compiled bindings. It runs in plain Vitest/Jest with zero special configuration:
```typescript
import { Database } from '@duckdb/node-api';
const db = await Database.create(':memory:');
const conn = await db.connect();
const rows = await conn.all(
  "SELECT * FROM read_parquet('./tests/fixtures/tiny_24w.parquet')"
);
```
Each query function is a testable unit. Tests run in milliseconds. CI requires no browser.

**Verdict: Node.js backend is decisively better.** Browser-only can be made workable with Option B, but the test environment diverges from production in ways that matter for an app whose core logic is SQL.

---

### Layer 2: Data Transforms (pure TypeScript)

Pure functions — `computeGapRuns`, filter composition, Zustand store reducers, Plotly figure builders — are testable identically in both architectures. Standard Vitest, no special setup.

**Verdict: Tie.**

---

### Layer 3: React Components

**Browser-only:** Components are coupled to DuckDB. `useSymbolSummary` calls `querySymbolSummary`, which calls `getDB()`. Testing `GlobalStats.tsx` requires either:
- Mocking the entire DuckDB layer (tests that React renders correctly but not that it receives real data)
- Running in Playwright (real behavior but slow and hard to isolate)

The DuckDB mock is non-trivial because TanStack Query wraps the call and has its own loading/error lifecycle.

**Node.js backend:** Components call `fetch('/api/coverage?window=24w')`. In tests this is intercepted by Mock Service Worker (msw):
```typescript
http.get('/api/gap-stats', () =>
  HttpResponse.json([
    { symbol: 'spy', window: '24w', longest_gap: 3, n_gaps: 2, mean_gap_length: 1.5 }
  ])
)
```
The mock is just JSON. Testing `GlobalStats.tsx` is 10 lines of React Testing Library. Components are completely decoupled from DuckDB.

**Verdict: Node.js backend wins.** The API boundary creates a genuine isolation seam for component tests.

---

### Layer 4: Integration

**Browser-only:** Playwright is the only option. Must start Vite, serve fixture parquets, navigate Chromium, interact, and assert Plotly output. When the gaps-and-islands SQL has a bug, the Playwright failure says "expected element to contain '5 days'" — tracing back to the SQL requires significant debugging effort.

**Node.js backend:** Two integration levels:
- **HTTP tests (supertest):** Call the Express API directly in Node.js, assert response JSON shape. Fast, runs without a browser. Failures point directly to the specific route.
- **E2E tests (Playwright):** Full stack. Now that SQL is covered by unit tests and routes by HTTP tests, Playwright failures indicate component or rendering bugs — a much narrower scope.

**Verdict: Node.js backend is better.** The HTTP integration test layer — entirely absent in browser-only — fills the gap between unit tests and E2E.

---

## Practical Test Structure Comparison

### Browser-only (realistic)

```
tests/
├── unit/
│   ├── transforms.test.ts      ← pure TS, fast, reliable
│   ├── filterStore.test.ts     ← Zustand, fast
│   └── plotBuilders.test.ts
├── db/
│   └── queries.test.ts         ← DuckDB WASM Node bundle + registerFileBuffer
│                               ← awkward setup, diverges from production path
├── components/
│   └── GlobalStats.test.tsx    ← RTL + mocked DuckDB — shallow
└── e2e/
    └── full-app.spec.ts        ← Playwright — required for real SQL coverage
```

**Gap:** The production DuckDB WASM init path (Web Worker + httpfs) is only covered by E2E tests. The distance between unit and E2E is wide. SQL logic errors surface only in slow, hard-to-debug Playwright failures.

### Node.js backend (realistic)

```
tests/
├── backend/
│   ├── fixtures/               ← small parquet files (< 1 MB each)
│   │   └── generate.ts         ← script to create test fixtures
│   ├── queries/
│   │   ├── symbolSummary.test.ts   ← real DuckDB native + fixtures, fast
│   │   ├── gapStats.test.ts        ← tests gaps-and-islands SQL directly
│   │   └── presenceData.test.ts
│   └── routes/
│       ├── coverage.test.ts        ← supertest HTTP integration tests
│       └── categories.test.ts
├── frontend/
│   ├── setup.ts                ← msw server setup
│   ├── handlers.ts             ← msw request handlers (fixture JSON)
│   ├── components/
│   │   ├── GlobalStats.test.tsx    ← RTL + msw — genuinely isolated
│   │   ├── PresenceTimeline.test.tsx
│   │   └── Sidebar.test.tsx
│   └── hooks/
│       └── useSymbolSummary.test.ts
└── e2e/
    └── app.spec.ts             ← Playwright — supplementary, not load-bearing
```

Coverage is contiguous. Unit → HTTP → E2E; each layer narrows what the next must verify.

---

## Summary Table

| Dimension | Browser-only | Node.js backend |
|---|:---:|:---:|
| SQL logic unit tests | Awkward (WASM Node bundle + divergent init) | Clean (native bindings, plain Node.js) |
| Component test isolation | Shallow (mock DuckDB) | Genuine (mock REST API via msw) |
| HTTP integration tests | Not applicable | Supertest — fast, targeted |
| E2E test necessity | Load-bearing (only real SQL coverage) | Supplementary |
| CI setup complexity | High (WASM, Workers, COOP headers) | Low (plain Node.js) |
| Test speed | Slow (Playwright for anything real) | Fast unit + medium HTTP + slow E2E |
| Failure attribution | Broad (which layer?) | Narrow (SQL / route / component) |
| Pure TS function tests | Identical | Identical |

---

## Decision

**The Node.js backend architecture was selected.** The primary driver was testability of SQL logic: the gaps-and-islands query and other non-trivial aggregations deserve reliable unit tests that execute real SQL against real parquet data, and the Node.js native DuckDB bindings make that straightforward. The secondary driver was component test isolation: the REST API boundary gives React components a clean, simple mock target (JSON responses) instead of a complex DuckDB WASM mock.

The additional cost — writing and maintaining the Express API layer (~300–400 lines) and running two processes in development — is accepted as worthwhile for a tool intended to be extended over time.
