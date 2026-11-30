// backend/src/routes/stateRoutes.js
import express from 'express';
import { getDb } from '../db/connection.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

function inferDashboard(storeKey) {
  const k = String(storeKey || '').toLowerCase();
  if (k.startsWith('super') || k.startsWith('sa_') || k.includes('tenant') || k.includes('subscription') || k.includes('plan')) {
    return 'super-admin';
  }
  if (k.startsWith('it_') || k.includes('it_admin') || k.includes('asset') || k.includes('helpdesk')) {
    return 'it-admin';
  }
  if (k.startsWith('admin_') || k.includes('branding') || k.includes('workflow') || k.includes('department_hierarchy')) {
    return 'admin';
  }
  if (k.startsWith('hr_') || k.includes('payroll') || k.includes('onboarding') || k.includes('offboarding') || k.includes('lop')) {
    return 'hr';
  }
  if (k.startsWith('mgr_') || k.startsWith('manager_')) {
    return 'manager';
  }
  if (k.startsWith('tl_') || k.includes('team_lead') || k.includes('teamlead')) {
    return 'team-lead';
  }
  if (k.startsWith('emp_') || k.includes('employee_')) {
    return 'employee';
  }
  return 'shared';
}

async function upsertEntry(db, key, valueText, employeeId) {
  const updatedAt = new Date().toISOString();
  const dashboard = inferDashboard(key);
  await db.run(
    `
    INSERT INTO dashboard_state (store_key, dashboard, value_text, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (store_key) DO UPDATE SET
      dashboard = EXCLUDED.dashboard,
      value_text = EXCLUDED.value_text,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at
  `,
    key,
    dashboard,
    valueText,
    employeeId,
    updatedAt
  );
}

router.get('/', authenticate, async (_req, res) => {
  const db = getDb();
  const rows = await db.all('SELECT store_key, value_text FROM dashboard_state ORDER BY store_key ASC');
  const data = {};
  for (const row of rows) {
    data[row.store_key] = row.value_text;
  }
  res.json({ count: rows.length, database: db.isPostgres ? 'postgres' : 'sqlite', data });
});

router.post('/bulk', authenticate, async (req, res) => {
  const entries = req.body?.entries;
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
    return res.status(400).json({ error: 'entries object is required.' });
  }

  const db = getDb();
  const keys = Object.keys(entries);
  for (const key of keys) {
    if (!key) continue;
    const val = typeof entries[key] === 'string' ? entries[key] : JSON.stringify(entries[key]);
    await upsertEntry(db, key, val, req.user.employee_id);
  }

  res.json({ success: true, count: keys.length });
});

router.put('/:key', authenticate, async (req, res) => {
  const key = decodeURIComponent(req.params.key || '').trim();
  if (!key) {
    return res.status(400).json({ error: 'State key is required.' });
  }

  const rawVal = req.body?.value;
  if (rawVal === undefined || rawVal === null) {
    return res.status(400).json({ error: 'value is required.' });
  }

  const valueText = typeof rawVal === 'string' ? rawVal : JSON.stringify(rawVal);
  const db = getDb();
  await upsertEntry(db, key, valueText, req.user.employee_id);

  res.json({ success: true, key });
});

router.delete('/:key', authenticate, async (req, res) => {
  const key = decodeURIComponent(req.params.key || '').trim();
  if (!key) {
    return res.status(400).json({ error: 'State key is required.' });
  }

  const db = getDb();
  await db.run('DELETE FROM dashboard_state WHERE store_key = ?', key);
  res.json({ success: true, key });
});

export default router;
