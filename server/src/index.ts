import express from 'express';
import { resolve } from 'path';
import { coverageRouter } from './routes/coverage';
import { gapsRouter } from './routes/gaps';
import { presenceRouter } from './routes/presence';
import { categoriesRouter } from './routes/categories';

export const app = express();

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api', coverageRouter);
app.use('/api', gapsRouter);
app.use('/api', presenceRouter);
app.use('/api', categoriesRouter);

app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    // eslint-disable-next-line no-console
    console.error(err);
    res.status(500).json({ error: err.message ?? 'internal server error' });
  },
);

if (process.env.NODE_ENV === 'production') {
  const distPath = resolve(__dirname, '../../client/dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => res.sendFile(resolve(distPath, 'index.html')));
}

if (require.main === module) {
  app.listen(3001, () => {
    // eslint-disable-next-line no-console
    console.log('Coverage Explorer backend on :3001');
  });
}
