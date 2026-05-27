import { Router } from 'express';
import { cached } from '../cache';
import { queryGapStats } from '../queries/gapStats';
import { windowConfigKey } from '@shared/types';
import { parseWindowConfig } from './parseWindowConfig';

export const gapsRouter = Router();

gapsRouter.get('/gap-stats', async (req, res, next) => {
  try {
    const config = parseWindowConfig(req.query);
    if (!config) {
      res.status(400).json({ error: 'invalid window config' });
      return;
    }
    const data = await cached(`gap-stats:${windowConfigKey(config)}`, () =>
      queryGapStats(config),
    );
    res.json(data);
  } catch (err) {
    next(err);
  }
});
