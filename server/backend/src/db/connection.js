// backend/src/db/connection.js
import pg from 'pg';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import config from '../config/index.js';

const { Pool } = pg;

let poolInstance = null;
let sqliteInstance = null;
let adapterInstance = null;

export function toPgPlaceholders(sql) {
  let out = '';
  let idx = 0;
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }

  return out;
}

function shouldUsePostgres() {
  const isTest = process.env.NODE_ENV === 'test';
  if (isTest) {
    if (process.env.USE_PG_IN_TEST === 'true') {
      throw new Error('Refusing to use PostgreSQL from a Node test. Use a dedicated SQLite test database.');
    }
    if (!process.env.DB_PATH) {
      throw new Error('Refusing to run Node tests without an explicit isolated DB_PATH.');
    }
    const testPath = path.resolve(config.dbPath).toLowerCase();
    const safeName = path.basename(testPath);
    if (!/(^|[-_.])(test|tests|spec|tmp)([-_.]|\d|$)/i.test(safeName)) {
      throw new Error(`Refusing to use a protected-looking Node test database path: ${testPath}`);
    }
  }

  const isIsolatedSqliteTest = isTest && process.env.DB_PATH && process.env.USE_PG_IN_TEST !== 'true';

  if (isIsolatedSqliteTest) {
    return false;
  }

  if (config.databaseUrl) {
    return true;
  }

  if (config.dbType === 'postgres') {
    throw new Error('DB_TYPE=postgres is configured, but DATABASE_URL is missing in server/.env');
  }

  return false;
}

export function createPgAdapter(pool) {
  return {
    isPostgres: true,
    async get(sql, ...params) {
      const result = await pool.query(toPgPlaceholders(sql), params);
      return result.rows[0];
    },
    async all(sql, ...params) {
      const result = await pool.query(toPgPlaceholders(sql), params);
      return result.rows;
    },
    async run(sql, ...params) {
      const result = await pool.query(toPgPlaceholders(sql), params);
      return { changes: result.rowCount ?? 0, rows: result.rows };
    },
    async exec(sql) {
      await pool.query(sql);
    },
    async ping() {
      await pool.query('SELECT 1');
      return true;
    }
  };
}

function createSqliteAdapter(sqliteDb) {
  return {
    isPostgres: false,
    async get(sql, ...params) {
      return sqliteDb.prepare(sql).get(...params);
    },
    async all(sql, ...params) {
      return sqliteDb.prepare(sql).all(...params);
    },
    async run(sql, ...params) {
      const result = sqliteDb.prepare(sql).run(...params);
      return { changes: result.changes ?? 0, rows: [] };
    },
    async exec(sql) {
      sqliteDb.exec(sql);
    },
    async ping() {
      sqliteDb.prepare('SELECT 1').get();
      return true;
    }
  };
}

export function getDb() {
  if (adapterInstance) {
    return adapterInstance;
  }

  if (shouldUsePostgres()) {
    poolInstance = new Pool({
      connectionString: config.databaseUrl,
      ssl: config.dbSsl ? { rejectUnauthorized: false } : false,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    });
    poolInstance.on('error', (err) => {
      console.error('Unexpected PostgreSQL pool error:', err);
    });
    adapterInstance = createPgAdapter(poolInstance);
  } else {
    fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
    sqliteInstance = new DatabaseSync(config.dbPath);
    sqliteInstance.exec('PRAGMA journal_mode = WAL;');
    sqliteInstance.exec('PRAGMA foreign_keys = ON;');
    adapterInstance = createSqliteAdapter(sqliteInstance);
  }

  return adapterInstance;
}

export async function closeDb() {
  adapterInstance = null;

  if (poolInstance) {
    const pool = poolInstance;
    poolInstance = null;
    await pool.end();
  }

  if (sqliteInstance) {
    const sqliteDb = sqliteInstance;
    sqliteInstance = null;
    sqliteDb.close();
  }
}

export default { getDb, closeDb };
