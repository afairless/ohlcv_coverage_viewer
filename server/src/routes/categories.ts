import { Router } from 'express';
import { cached } from '../cache';
import { queryCategories } from '../queries/categories';

export const categoriesRouter = Router();

categoriesRouter.get('/categories', async (_req, res, next) => {
  try {
    res.json(await cached('categories', () => queryCategories()));
  } catch (err) {
    next(err);
  }
});
