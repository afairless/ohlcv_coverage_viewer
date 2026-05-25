import { Router } from 'express';
import { cached } from '../cache';
import { queryGapStats } from '../queries/gapStats';
import { WINDOWS, type WindowSize } from '@shared/types';

export const gapsRouter = Router();

gapsRouter.get('/gap-stats', async (req, res, next) => {
  try {
    const { window } = req.query;
    if (!WINDOWS.includes(window as WindowSize)) {
      res.status(400).json({ error: 'invalid window' });
      return;
    }
    const data = await cached(`gap-stats:${window}`, () =>
      queryGapStats(window as string),
    );
    res.json(data);
  } catch (err) {
    next(err);
  }
});
