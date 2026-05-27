import { Router } from 'express';
import { cached } from '../cache';
import { querySymbolSummary } from '../queries/symbolSummary';
import { queryYearMonthCoverage } from '../queries/yearMonthCoverage';
import { parseSymbols } from './presence';
import { windowConfigKey } from '@shared/types';
import { parseWindowConfig } from './parseWindowConfig';

export const coverageRouter = Router();

coverageRouter.get('/symbol-summary', async (req, res, next) => {
  try {
    const config = parseWindowConfig(req.query);
    if (!config) {
      res.status(400).json({ error: 'invalid window config' });
      return;
    }
    const data = await cached(`symbol-summary:${windowConfigKey(config)}`, () =>
      querySymbolSummary(config),
    );
    res.json(data);
  } catch (err) {
    next(err);
  }
});

coverageRouter.get('/year-month-coverage', async (req, res, next) => {
  try {
    const config = parseWindowConfig(req.query);
    if (!config) {
      res.status(400).json({ error: 'invalid window config' });
      return;
    }
    const data = await cached(`ym-coverage:${windowConfigKey(config)}`, () =>
      queryYearMonthCoverage(config),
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
    const config = parseWindowConfig({ ...req.query, ...(req.body as object) });
    if (!config) {
      res.status(400).json({ error: 'invalid window config' });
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
    res.json(await queryYearMonthCoverage(config, symbols));
  } catch (err) {
    next(err);
  }
});
