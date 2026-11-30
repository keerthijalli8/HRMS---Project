// backend/src/db/migrations.js
import { getDb } from './connection.js';

export async function runMigrations() {
  const db = getDb();
  const isPg = db.isPostgres;
  const nowDefault = isPg
    ? "to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')"
    : "(datetime('now'))";
  const floatType = isPg ? 'DOUBLE PRECISION' : 'REAL';

  await db.exec(`
    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      work_email TEXT UNIQUE NOT NULL,
      department TEXT NOT NULL,
      designation TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'EMPLOYEE',
      is_active INTEGER NOT NULL DEFAULT 1,
      face_enrolled INTEGER NOT NULL DEFAULT 0,
      enrollment_status TEXT NOT NULL DEFAULT 'NONE',
      profile_thumbnail_path TEXT,
      created_at TEXT NOT NULL DEFAULT ${nowDefault}
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      code TEXT UNIQUE NOT NULL,
      head_name TEXT,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT ${nowDefault}
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      work_date TEXT NOT NULL,
      check_in TEXT,
      check_out TEXT,
      work_mode TEXT NOT NULL DEFAULT 'office',
      status TEXT NOT NULL DEFAULT 'Present',
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT ${nowDefault}
    );

    CREATE TABLE IF NOT EXISTS leave_requests (
      id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      leave_type TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      days ${floatType} NOT NULL DEFAULT 1,
      reason TEXT,
      status TEXT NOT NULL DEFAULT 'Pending',
      reviewed_by TEXT,
      created_at TEXT NOT NULL DEFAULT ${nowDefault}
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      audience TEXT NOT NULL DEFAULT 'ALL',
      priority TEXT NOT NULL DEFAULT 'normal',
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT ${nowDefault}
    );

    CREATE TABLE IF NOT EXISTS holidays (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      holiday_date TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Public',
      location TEXT NOT NULL DEFAULT 'All Locations',
      created_at TEXT NOT NULL DEFAULT ${nowDefault}
    );

    CREATE TABLE IF NOT EXISTS payroll_runs (
      id TEXT PRIMARY KEY,
      pay_period TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      employee_count INTEGER NOT NULL DEFAULT 0,
      total_gross ${floatType} NOT NULL DEFAULT 0,
      total_deductions ${floatType} NOT NULL DEFAULT 0,
      total_net ${floatType} NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${nowDefault}
    );

    CREATE TABLE IF NOT EXISTS dashboard_state (
      store_key TEXT PRIMARY KEY,
      dashboard TEXT NOT NULL DEFAULT 'shared',
      value_text TEXT NOT NULL,
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT ${nowDefault}
    );

    CREATE INDEX IF NOT EXISTS idx_attendance_emp_date ON attendance_records(employee_id, work_date);
    CREATE INDEX IF NOT EXISTS idx_leave_emp_status ON leave_requests(employee_id, status);
    CREATE INDEX IF NOT EXISTS idx_dashboard_state_dash ON dashboard_state(dashboard);
  `);

  console.log(`✅ HRMS Backend migrations ready (${isPg ? 'PostgreSQL' : 'SQLite fallback'}).`);
}
