// backend/src/config/index.js
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

const databaseUrl = (process.env.DATABASE_URL || '').trim();
const dbSsl =
  process.env.DB_SSL === 'true' ||
  /sslmode=(require|verify-full|verify-ca)/i.test(databaseUrl);

export const config = {
  rootDir,
  port: parseInt(process.env.PORT || '5006', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  jwtSecret: process.env.JWT_SECRET || 'hrms_super_secure_jwt_secret_token_2026_key',
  databaseUrl,
  dbSsl,
  sqliteFallbackPath: path.resolve(
    rootDir,
    process.env.SQLITE_FALLBACK_PATH || './data/hrms_dashboards.sqlite'
  )
};

if (!config.databaseUrl && !fs.existsSync(path.dirname(config.sqliteFallbackPath))) {
  fs.mkdirSync(path.dirname(config.sqliteFallbackPath), { recursive: true });
}

export default config;
