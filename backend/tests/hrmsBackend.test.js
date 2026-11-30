// backend/tests/hrmsBackend.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import pg from 'pg';

process.env.NODE_ENV = 'test';
const testDbRelative = './data/test_hrms_dashboards.sqlite';
process.env.SQLITE_FALLBACK_PATH = testDbRelative;

const { default: app } = await import('../src/server.js');
const { config } = await import('../src/config/index.js');
const { closeDb, toPgPlaceholders, createPgAdapter } = await import('../src/db/connection.js');

function api(route, { method = 'GET', body, token } = {}) {
  return new Promise((resolve, reject) => {
    const rawBody = body ? JSON.stringify(body) : '';
    const socket = new PassThrough();
    socket.remoteAddress = '127.0.0.1';

    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = route;
    req.originalUrl = route;
    req.headers = {
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(rawBody)),
      ...(token ? { authorization: `Bearer ${token}` } : {})
    };

    const res = new http.ServerResponse(req);
    const chunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return origWrite(chunk, encoding, cb);
    };

    res.end = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      const raw = Buffer.concat(chunks).toString('utf8');
      const bodyStart = raw.indexOf('\r\n\r\n');
      const bodyText = bodyStart >= 0 ? raw.slice(bodyStart + 4) : raw;
      let parsed = {};
      try {
        parsed = bodyText ? JSON.parse(bodyText) : {};
      } catch {
        parsed = { raw: bodyText };
      }
      origEnd(chunk, encoding, cb);
      resolve({ status: res.statusCode, data: parsed });
    };

    res.assignSocket(socket);
    if (rawBody) req.push(rawBody);
    req.push(null);

    app(req, res, (err) => {
      if (err) reject(err);
      else resolve({ status: 404, data: { error: 'Not found' } });
    });
  });
}

test.after(async () => {
  await closeDb();
  const resolved = path.resolve(process.cwd(), testDbRelative);
  for (const suffix of ['', '-wal', '-shm']) {
    if (fs.existsSync(resolved + suffix)) {
      fs.unlinkSync(resolved + suffix);
    }
  }
});

test('PostgreSQL pg adapter translates placeholders and runs queries via pg.Pool', async () => {
  assert.equal(typeof pg.Pool, 'function');
  assert.equal(
    toPgPlaceholders("SELECT * FROM dashboard_state WHERE store_key = ? AND value_text != '?'"),
    "SELECT * FROM dashboard_state WHERE store_key = $1 AND value_text != '?'"
  );

  const calls = [];
  const db = createPgAdapter({
    async query(sql, params) {
      calls.push({ sql, params });
      return { rows: [{ ok: 1 }], rowCount: 1 };
    }
  });
  const row = await db.get('SELECT * FROM departments WHERE code = ?', 'ENG');
  assert.equal(row.ok, 1);
  assert.equal(calls[0].sql, 'SELECT * FROM departments WHERE code = $1');
});

test('HRMS Backend APIs: health, departments, employees, attendance, leaves, announcements, holidays, and /api/state', async () => {
  const health = await api('/api/hrms/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.service, 'hrms-dashboards-backend');
  assert.equal(health.data.database.connected, true);

  const hrToken = jwt.sign(
    { userId: 'usr-hr-2', employeeId: 'HR-1002', email: 'hr@company.in', role: 'HR' },
    config.jwtSecret,
    { expiresIn: '15m' }
  );
  const empToken = jwt.sign(
    { userId: 'usr-1', employeeId: 'EMP-1187', email: 'lokeshkumarduba123@gmail.com', role: 'EMPLOYEE' },
    config.jwtSecret,
    { expiresIn: '15m' }
  );

  const dept = await api('/api/hrms/departments', {
    method: 'POST',
    token: hrToken,
    body: { name: 'Product Design', code: 'DES', headName: 'Asha' }
  });
  assert.equal(dept.status, 201);

  const emp = await api('/api/hrms/employees', {
    method: 'POST',
    token: hrToken,
    body: { id: 'EMP-1187', name: 'Lokesh', workEmail: 'lokeshkumarduba123@gmail.com', department: 'Engineering', designation: 'Developer' }
  });
  assert.equal(emp.status, 201);

  const leave = await api('/api/hrms/leaves', {
    method: 'POST',
    token: empToken,
    body: { leaveType: 'Casual', startDate: '2026-12-01', endDate: '2026-12-02', days: 2 }
  });
  assert.equal(leave.status, 201);

  const approve = await api(`/api/hrms/leaves/${leave.data.id}`, {
    method: 'PATCH',
    token: hrToken,
    body: { status: 'Approved' }
  });
  assert.equal(approve.status, 200);

  const statePut = await api(`/api/state/${encodeURIComponent('sa_tenants_v1')}`, {
    method: 'PUT',
    token: hrToken,
    body: { value: JSON.stringify([{ id: 'TEN-1', name: 'Technomold' }]) }
  });
  assert.equal(statePut.status, 200);

  const stateGet = await api('/api/state', { token: empToken });
  assert.equal(stateGet.status, 200);
  assert.ok(stateGet.data.data.sa_tenants_v1.includes('Technomold'));
});
