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
    const { window, symbols } = req.query;
    if (!WINDOWS.includes(window as WindowSize)) {
      res.status(400).json({ error: 'invalid window' });
      return;
    }
    const syms = symbols !== undefined ? parseSymbols(symbols) : null;
    if (symbols !== undefined && !syms?.length) {
      res.status(400).json({ error: 'invalid symbols' });
      return;
    }
    if (syms) {
      // Per-symbol-set queries skip the response cache; TanStack Query on the
      // client memoizes by query key, so back-and-forth between two filter
      // states is still cheap.
      res.json(await queryYearMonthCoverage(window as string, syms));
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
