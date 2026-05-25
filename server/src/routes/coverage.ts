import { Router } from 'express';
import { cached } from '../cache';
import { querySymbolSummary } from '../queries/symbolSummary';
import { queryYearMonthCoverage } from '../queries/yearMonthCoverage';
import { parseSymbols } from './presence';
import { WINDOWS, type WindowSize } from '@shared/types';

export const coverageRouter = Router();

coverageRouter.get('/symbol-summary', async (req, res, next) => {
  try {
    const { window } = req.query;
    if (!WINDOWS.includes(window as WindowSize)) {
      res.status(400).json({ error: 'invalid window' });
      return;
    }
    const data = await cached(`symbol-summary:${window}`, () =>
      querySymbolSummary(window as string),
    );
    res.json(data);
  } catch (err) {
    next(err);
  }
});

coverageRouter.get('/year-month-coverage', async (req, res, next) => {
  try {
    const { window } = req.query;
    if (!WINDOWS.includes(window as WindowSize)) {
      res.status(400).json({ error: 'invalid window' });
      return;
    }
    const data = await cached(`ym-coverage:${window}`, () =>
      queryYearMonthCoverage(window as string),
    );
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// Symbol-filtered variant. The symbol list can run to ~35 KB for the
// 7k-ticker universe, well past Node's default per-request header cap, so
// callers pass it in a JSON body instead of on the query string.
coverageRouter.post('/year-month-coverage', async (req, res, next) => {
  try {
    const window = req.query.window ?? (req.body as { window?: unknown }).window;
    if (!WINDOWS.includes(window as WindowSize)) {
      res.status(400).json({ error: 'invalid window' });
      return;
    }
    const raw = (req.body as { symbols?: unknown }).symbols;
    const symbols = Array.isArray(raw)
      ? parseSymbols(raw.join(','))
      : parseSymbols(raw);
    if (!symbols?.length) {
      res.status(400).json({ error: 'symbols required' });
      return;
    }
    // Per-symbol-set queries skip the response cache; TanStack Query on the
    // client memoizes by query key so repeat lookups are still cheap.
    res.json(await queryYearMonthCoverage(window as string, symbols));
  } catch (err) {
    next(err);
  }
});
