// backend/src/server.js
import express from 'express';
import cors from 'cors';
import config from './config/index.js';
import { closeDb } from './db/connection.js';
import { runMigrations } from './db/migrations.js';
import { seedDatabase } from './db/seed.js';
import hrmsRoutes from './routes/hrmsRoutes.js';
import stateRoutes from './routes/stateRoutes.js';

const app = express();

try {
  await runMigrations();
  await seedDatabase();
} catch (err) {
  console.error('HRMS Backend database initialization error:', err);
}

app.use(cors({ origin: config.corsOrigin === '*' ? '*' : config.corsOrigin }));
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

app.use('/api/hrms', hrmsRoutes);
app.use('/api/state', stateRoutes);

app.all('/api/*', (req, res) => {
  res.status(404).json({ error: `HRMS API endpoint '${req.originalUrl}' not found.` });
});

app.use((err, _req, res, _next) => {
  console.error('Unhandled HRMS backend error:', err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

if (process.env.NODE_ENV !== 'test') {
  app.listen(config.port, () => {
    console.log(`\n======================================================`);
    console.log(`🏢 HRMS DASHBOARDS BACKEND SERVER RUNNING!`);
    console.log(`API URL: http://localhost:${config.port}`);
    console.log(`Database Mode: ${config.databaseUrl ? 'PostgreSQL (pg)' : 'SQLite fallback (set DATABASE_URL in backend/.env)'}`);
    console.log(`======================================================\n`);
  });

  const shutdown = async () => {
    await closeDb();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

export default app;
