import { Router } from 'express';
import { queryPresenceData } from '../queries/presenceData';
import { queryScanIntervals } from '../queries/scanIntervals';
import { queryOutsideWindow } from '../queries/outsideWindow';
import { WINDOWS, type WindowSize } from '@shared/types';

const TICKER_RE = /^[a-z0-9.\-]+$/;

export function parseSymbols(raw: unknown): string[] | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const candidates = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const valid = candidates.filter((s) => TICKER_RE.test(s));
  return valid.length ? valid : null;
}

export const presenceRouter = Router();

function bodySymbols(body: unknown): string[] | null {
  const raw = (body as { symbols?: unknown } | null | undefined)?.symbols;
  if (Array.isArray(raw)) return parseSymbols(raw.join(','));
  return parseSymbols(raw);
}

presenceRouter.get('/presence', async (req, res, next) => {
  try {
    const { window, symbols } = req.query;
    if (!WINDOWS.includes(window as WindowSize)) {
      res.status(400).json({ error: 'invalid window' });
      return;
    }
    const syms = parseSymbols(symbols);
    if (!syms?.length) {
      res.status(400).json({ error: 'symbols required' });
      return;
    }
    res.json(await queryPresenceData(window as string, syms));
  } catch (err) {
    next(err);
  }
});

// Body-parameter variant — the symbol list can run past Node's default 16 KB
// header cap when a bin-click or lasso-select fans selectedSymbols out to
// hundreds or thousands of tickers, which Vite's dev proxy rejects with 431.
presenceRouter.post('/presence', async (req, res, next) => {
  try {
    const window = req.query.window ?? (req.body as { window?: unknown }).window;
    if (!WINDOWS.includes(window as WindowSize)) {
      res.status(400).json({ error: 'invalid window' });
      return;
    }
    const syms = bodySymbols(req.body);
    if (!syms?.length) {
      res.status(400).json({ error: 'symbols required' });
      return;
    }
    res.json(await queryPresenceData(window as string, syms));
  } catch (err) {
    next(err);
  }
});

presenceRouter.get('/scan-intervals', async (req, res, next) => {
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
    res.json(await queryScanIntervals(window as string, syms));
  } catch (err) {
    next(err);
  }
});

presenceRouter.post('/scan-intervals', async (req, res, next) => {
  try {
    const window = req.query.window ?? (req.body as { window?: unknown }).window;
    if (!WINDOWS.includes(window as WindowSize)) {
      res.status(400).json({ error: 'invalid window' });
      return;
    }
    const syms = bodySymbols(req.body);
    if (!syms?.length) {
      res.status(400).json({ error: 'symbols required' });
      return;
    }
    res.json(await queryScanIntervals(window as string, syms));
  } catch (err) {
    next(err);
  }
});

presenceRouter.get('/outside-window', async (req, res, next) => {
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
    res.json(await queryOutsideWindow(window as string, syms));
  } catch (err) {
    next(err);
  }
});

presenceRouter.post('/outside-window', async (req, res, next) => {
  try {
    const window = req.query.window ?? (req.body as { window?: unknown }).window;
    if (!WINDOWS.includes(window as WindowSize)) {
      res.status(400).json({ error: 'invalid window' });
      return;
    }
    const syms = bodySymbols(req.body);
    if (!syms?.length) {
      res.status(400).json({ error: 'symbols required' });
      return;
    }
    res.json(await queryOutsideWindow(window as string, syms));
  } catch (err) {
    next(err);
  }
});
