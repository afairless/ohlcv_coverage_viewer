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
