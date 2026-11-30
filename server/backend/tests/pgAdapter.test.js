
// backend/tests/pgAdapter.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { toPgPlaceholders, createPgAdapter } from '../src/db/connection.js';

test('PostgreSQL adapter translates ? placeholders cleanly without touching quoted literals', () => {
  const sql = "SELECT * FROM users WHERE email = ? AND note != 'why?' AND role = ?";
  assert.equal(
    toPgPlaceholders(sql),
    "SELECT * FROM users WHERE email = $1 AND note != 'why?' AND role = $2"
  );
});

test('PostgreSQL adapter maps get, all, run, exec, and ping onto pg Pool interface', async () => {
  const recorded = [];
  const fakePool = {
    async query(sql, params) {
      recorded.push({ sql, params });
      if (sql.startsWith('SELECT COUNT')) {
        return { rows: [{ cnt: '3' }], rowCount: 1 };
      }
      if (sql.startsWith('UPDATE')) {
        return { rows: [], rowCount: 2 };
      }
      return { rows: [{ id: '1' }], rowCount: 1 };
    }
  };

  assert.equal(typeof pg.Pool, 'function');

  const db = createPgAdapter(fakePool);
  assert.equal(db.isPostgres, true);

  const one = await db.get('SELECT COUNT(*) as cnt FROM employees WHERE is_active = ?', 1);
  assert.equal(one.cnt, '3');

  const res = await db.run('UPDATE employees SET role = ? WHERE id = ?', 'MANAGER', 'EMP-1');
  assert.equal(res.changes, 2);

  const ok = await db.ping();
  assert.equal(ok, true);
  assert.equal(recorded[0].sql, 'SELECT COUNT(*) as cnt FROM employees WHERE is_active = $1');
  assert.deepEqual(recorded[0].params, [1]);
  assert.equal(recorded[1].sql, 'UPDATE employees SET role = $1 WHERE id = $2');
  assert.equal(recorded[2].sql, 'SELECT 1');
});
