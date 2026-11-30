// backend/src/routes/hrmsRoutes.js
import express from 'express';
import crypto from 'node:crypto';
import { getDb } from '../db/connection.js';
import { authenticate, requireHR } from '../middleware/auth.js';

const router = express.Router();

function genId(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
}

/**
 * Health check for HRMS backend + PostgreSQL connectivity
 * GET /api/hrms/health
 */
router.get('/health', async (_req, res) => {
  const db = getDb();
  try {
    await db.ping();
    res.json({
      status: 'UP',
      service: 'hrms-dashboards-backend',
      database: { engine: db.isPostgres ? 'postgres' : 'sqlite', connected: true }
    });
  } catch (err) {
    res.status(500).json({
      status: 'DOWN',
      service: 'hrms-dashboards-backend',
      database: { engine: db.isPostgres ? 'postgres' : 'sqlite', connected: false, error: err.message }
    });
  }
});

/**
 * Overview counts
 * GET /api/hrms/overview
 */
router.get('/overview', authenticate, async (_req, res) => {
  const db = getDb();
  const [empRow, deptRow, leaveRow, holidayRow, annRow, stateRow] = await Promise.all([
    db.get('SELECT COUNT(*) as cnt FROM employees WHERE is_active = 1'),
    db.get('SELECT COUNT(*) as cnt FROM departments'),
    db.get("SELECT COUNT(*) as cnt FROM leave_requests WHERE status = 'Pending'"),
    db.get('SELECT COUNT(*) as cnt FROM holidays'),
    db.get('SELECT COUNT(*) as cnt FROM announcements'),
    db.get('SELECT COUNT(*) as cnt FROM dashboard_state')
  ]);

  res.json({
    database: db.isPostgres ? 'postgres' : 'sqlite',
    counts: {
      employees: Number(empRow?.cnt || 0),
      departments: Number(deptRow?.cnt || 0),
      pendingLeaves: Number(leaveRow?.cnt || 0),
      holidays: Number(holidayRow?.cnt || 0),
      announcements: Number(annRow?.cnt || 0),
      persistedKeys: Number(stateRow?.cnt || 0)
    }
  });
});

/**
 * Employees
 */
router.get('/employees', authenticate, async (_req, res) => {
  const db = getDb();
  const rows = await db.all(`
    SELECT id, name, work_email, department, designation, role, is_active, created_at
    FROM employees
    ORDER BY name ASC
  `);
  res.json({ count: rows.length, data: rows });
});

router.post('/employees', authenticate, requireHR, async (req, res) => {
  const { id, name, workEmail, department, designation, role = 'EMPLOYEE' } = req.body;
  if (!name || !workEmail || !department || !designation) {
    return res.status(400).json({ error: 'name, workEmail, department, and designation are required.' });
  }

  const db = getDb();
  const empId = (id || `EMP-${crypto.randomInt(2000, 9999)}`).trim();

  try {
    await db.run(
      `
      INSERT INTO employees (id, name, work_email, department, designation, role, is_active, face_enrolled)
      VALUES (?, ?, ?, ?, ?, ?, 1, 0)
    `,
      empId,
      name.trim(),
      workEmail.trim().toLowerCase(),
      department.trim(),
      designation.trim(),
      role
    );
    res.status(201).json({ success: true, id: empId });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Departments
 */
router.get('/departments', authenticate, async (_req, res) => {
  const db = getDb();
  const rows = await db.all('SELECT * FROM departments ORDER BY name ASC');
  res.json({ count: rows.length, data: rows });
});

router.post('/departments', authenticate, requireHR, async (req, res) => {
  const { name, code, headName = null, description = null } = req.body;
  if (!name || !code) {
    return res.status(400).json({ error: 'Department name and code are required.' });
  }

  const db = getDb();
  const id = genId('DEPT');
  try {
    await db.run(
      'INSERT INTO departments (id, name, code, head_name, description) VALUES (?, ?, ?, ?, ?)',
      id,
      name.trim(),
      code.trim().toUpperCase(),
      headName,
      description
    );
    res.status(201).json({ success: true, id });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Attendance Records
 */
router.get('/attendance', authenticate, async (req, res) => {
  const db = getDb();
  const isHR = ['SUPER_ADMIN', 'HR_ADMIN', 'HR', 'ADMIN', 'MANAGER'].includes(req.user.role);
  const targetEmployeeId = isHR ? req.query.employeeId : req.user.employee_id;

  let query = `
    SELECT a.*, e.name as employee_name, e.department
    FROM attendance_records a
    LEFT JOIN employees e ON a.employee_id = e.id
    WHERE 1=1
  `;
  const params = [];

  if (targetEmployeeId) {
    query += ' AND a.employee_id = ?';
    params.push(targetEmployeeId);
  }
  if (req.query.workDate) {
    query += ' AND a.work_date = ?';
    params.push(req.query.workDate);
  }

  query += ' ORDER BY a.work_date DESC, a.created_at DESC LIMIT 200';
  const rows = await db.all(query, ...params);
  res.json({ count: rows.length, data: rows });
});

router.post('/attendance', authenticate, async (req, res) => {
  const { workDate, checkIn = null, checkOut = null, workMode = 'office', status = 'Present', notes = null } = req.body;
  const dateStr = workDate || new Date().toISOString().slice(0, 10);
  const db = getDb();
  const id = genId('att');

  await db.run(
    `
    INSERT INTO attendance_records (id, employee_id, work_date, check_in, check_out, work_mode, status, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `,
    id,
    req.user.employee_id,
    dateStr,
    checkIn,
    checkOut,
    workMode,
    status,
    notes
  );

  res.status(201).json({ success: true, id });
});

/**
 * Leave Requests
 */
router.get('/leaves', authenticate, async (req, res) => {
  const db = getDb();
  const isHR = ['SUPER_ADMIN', 'HR_ADMIN', 'HR', 'ADMIN', 'MANAGER'].includes(req.user.role);
  const targetEmployeeId = isHR ? req.query.employeeId : req.user.employee_id;

  let query = `
    SELECT l.*, e.name as employee_name, e.department
    FROM leave_requests l
    LEFT JOIN employees e ON l.employee_id = e.id
    WHERE 1=1
  `;
  const params = [];

  if (targetEmployeeId) {
    query += ' AND l.employee_id = ?';
    params.push(targetEmployeeId);
  }

  query += ' ORDER BY l.created_at DESC LIMIT 200';
  const rows = await db.all(query, ...params);
  res.json({ count: rows.length, data: rows });
});

router.post('/leaves', authenticate, async (req, res) => {
  const { leaveType, startDate, endDate, days = 1, reason = '' } = req.body;
  if (!leaveType || !startDate || !endDate) {
    return res.status(400).json({ error: 'leaveType, startDate, and endDate are required.' });
  }

  const db = getDb();
  const id = genId('lv');
  await db.run(
    `
    INSERT INTO leave_requests (id, employee_id, leave_type, start_date, end_date, days, reason, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending')
  `,
    id,
    req.user.employee_id,
    leaveType,
    startDate,
    endDate,
    Number(days),
    reason
  );

  res.status(201).json({ success: true, id });
});

router.patch('/leaves/:id', authenticate, requireHR, async (req, res) => {
  const { status } = req.body;
  if (!['Pending', 'Approved', 'Rejected'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status. Must be Pending, Approved, or Rejected.' });
  }

  const db = getDb();
  const result = await db.run(
    'UPDATE leave_requests SET status = ?, reviewed_by = ? WHERE id = ?',
    status,
    req.user.employee_id,
    req.params.id
  );
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Leave request not found.' });
  }
  res.json({ success: true, id: req.params.id, status });
});

/**
 * Announcements & Holidays
 */
router.get('/announcements', authenticate, async (_req, res) => {
  const db = getDb();
  const rows = await db.all('SELECT * FROM announcements ORDER BY created_at DESC LIMIT 100');
  res.json({ count: rows.length, data: rows });
});

router.post('/announcements', authenticate, requireHR, async (req, res) => {
  const { title, message, audience = 'ALL', priority = 'normal' } = req.body;
  if (!title || !message) {
    return res.status(400).json({ error: 'title and message are required.' });
  }
  const db = getDb();
  const id = genId('ann');
  await db.run(
    'INSERT INTO announcements (id, title, message, audience, priority, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    id,
    title.trim(),
    message.trim(),
    audience,
    priority,
    req.user.employee_id
  );
  res.status(201).json({ success: true, id });
});

router.get('/holidays', authenticate, async (_req, res) => {
  const db = getDb();
  const rows = await db.all('SELECT * FROM holidays ORDER BY holiday_date ASC');
  res.json({ count: rows.length, data: rows });
});

router.post('/holidays', authenticate, requireHR, async (req, res) => {
  const { title, holidayDate, category = 'Public', location = 'All Locations' } = req.body;
  if (!title || !holidayDate) {
    return res.status(400).json({ error: 'title and holidayDate are required.' });
  }
  const db = getDb();
  const id = genId('HOL');
  await db.run(
    'INSERT INTO holidays (id, title, holiday_date, category, location) VALUES (?, ?, ?, ?, ?)',
    id,
    title.trim(),
    holidayDate,
    category,
    location
  );
  res.status(201).json({ success: true, id });
});

export default router;
