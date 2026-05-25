import express from 'express';

export const app = express();

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

if (require.main === module) {
  app.listen(3001, () => console.log('Coverage Explorer backend on :3001'));
}
