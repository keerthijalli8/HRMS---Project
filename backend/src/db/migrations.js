
 // backend/src/db/migrations.js

import { getDb } from './connection.js';

export async function runMigrations() {
  const db = getDb();

  const isPg = db.isPostgres;

  const nowDefault = isPg
    ? "to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')"
    : "(datetime('now'))";

  const floatType = isPg
    ? 'DOUBLE PRECISION'
    : 'REAL';

  await db.exec(`

    -- ========================================================
    -- EXISTING EMPLOYEES TABLE
    -- ========================================================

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

    -- ========================================================
    -- DEPARTMENTS
    -- ========================================================

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      code TEXT UNIQUE NOT NULL,
      head_name TEXT,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT ${nowDefault}
    );

    -- ========================================================
    -- ATTENDANCE RECORDS
    -- ========================================================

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

    -- ========================================================
    -- LEAVE REQUESTS
    -- ========================================================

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

    -- ========================================================
    -- ANNOUNCEMENTS
    -- ========================================================

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      audience TEXT NOT NULL DEFAULT 'ALL',
      priority TEXT NOT NULL DEFAULT 'normal',
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT ${nowDefault}
    );

    -- ========================================================
    -- HOLIDAYS
    -- ========================================================

    CREATE TABLE IF NOT EXISTS holidays (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      holiday_date TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Public',
      location TEXT NOT NULL DEFAULT 'All Locations',
      created_at TEXT NOT NULL DEFAULT ${nowDefault}
    );

    -- ========================================================
    -- PAYROLL RUNS
    -- ========================================================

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

    -- ========================================================
    -- DASHBOARD STATE
    -- ========================================================

    CREATE TABLE IF NOT EXISTS dashboard_state (
      store_key TEXT PRIMARY KEY,
      dashboard TEXT NOT NULL DEFAULT 'shared',
      value_text TEXT NOT NULL,
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT ${nowDefault}
    );

    -- ========================================================
    -- NEW: EMPLOYEE SUSPENSION AND TERMINATION
    -- ========================================================

    CREATE TABLE IF NOT EXISTS employee_access_actions (
      id TEXT PRIMARY KEY,

      employee_id TEXT NOT NULL,

      action_type TEXT NOT NULL
        CHECK (
          action_type IN (
            'TEMPORARY_SUSPENSION',
            'PERMANENT_TERMINATION'
          )
        ),

      reason TEXT NOT NULL
        CHECK (length(trim(reason)) > 0),

      remarks TEXT,

      start_date TEXT NOT NULL,

      end_date TEXT,

      original_end_date TEXT,

      record_status TEXT NOT NULL DEFAULT 'CONFIRMED'
        CHECK (
          record_status IN (
            'CONFIRMED',
            'CANCELLED',
            'REINSTATED',
            'REVERSED'
          )
        ),

      previous_active_status INTEGER NOT NULL DEFAULT 1,

      created_by TEXT NOT NULL,

      created_by_role TEXT NOT NULL,

      updated_by TEXT,

      updated_at TEXT NOT NULL DEFAULT ${nowDefault},

      created_at TEXT NOT NULL DEFAULT ${nowDefault},

      FOREIGN KEY (employee_id)
        REFERENCES employees(id)
        ON DELETE RESTRICT,

      CHECK (
        (
          action_type = 'TEMPORARY_SUSPENSION'
          AND end_date IS NOT NULL
          AND end_date >= start_date
        )
        OR
        (
          action_type = 'PERMANENT_TERMINATION'
          AND end_date IS NULL
        )
      )
    );

    -- ========================================================
    -- NEW: CANCELLATION AND APPROVAL REQUESTS
    -- ========================================================

    CREATE TABLE IF NOT EXISTS employee_access_requests (
      id TEXT PRIMARY KEY,

      action_id TEXT NOT NULL,

      request_type TEXT NOT NULL
        CHECK (
          request_type IN (
            'CANCELLATION',
            'EARLY_REINSTATEMENT',
            'EXTENSION',
            'TERMINATION_REVERSAL',
            'APPEAL'
          )
        ),

      reason TEXT NOT NULL
        CHECK (length(trim(reason)) > 0),

      remarks TEXT,

      requested_end_date TEXT,

      approval_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (
          approval_status IN (
            'PENDING',
            'APPROVED',
            'REJECTED',
            'WITHDRAWN'
          )
        ),

      requested_by TEXT NOT NULL,

      requested_by_role TEXT NOT NULL,

      reviewed_by TEXT,

      reviewed_by_role TEXT,

      review_reason TEXT,

      reviewed_at TEXT,

      created_at TEXT NOT NULL DEFAULT ${nowDefault},

      updated_at TEXT NOT NULL DEFAULT ${nowDefault},

      FOREIGN KEY (action_id)
        REFERENCES employee_access_actions(id)
        ON DELETE RESTRICT,

      CHECK (
        request_type <> 'EXTENSION'
        OR requested_end_date IS NOT NULL
      ),

      CHECK (
        approval_status NOT IN ('APPROVED', 'REJECTED')
        OR (
          reviewed_by IS NOT NULL
          AND reviewed_by <> requested_by
          AND reviewed_at IS NOT NULL
          AND review_reason IS NOT NULL
          AND length(trim(review_reason)) > 0
        )
      )
    );

    -- ========================================================
    -- EXISTING DATABASE INDEXES
    -- ========================================================

    CREATE INDEX IF NOT EXISTS idx_attendance_emp_date
      ON attendance_records(employee_id, work_date);

    CREATE INDEX IF NOT EXISTS idx_leave_emp_status
      ON leave_requests(employee_id, status);

    CREATE INDEX IF NOT EXISTS idx_dashboard_state_dash
      ON dashboard_state(dashboard);

    -- ========================================================
    -- NEW DATABASE INDEXES
    -- ========================================================

    CREATE INDEX IF NOT EXISTS idx_access_actions_employee
      ON employee_access_actions(employee_id);

    CREATE INDEX IF NOT EXISTS idx_access_actions_status
      ON employee_access_actions(record_status);

    CREATE INDEX IF NOT EXISTS idx_access_actions_dates
      ON employee_access_actions(
        employee_id,
        start_date,
        end_date
      );

    CREATE INDEX IF NOT EXISTS idx_access_actions_type
      ON employee_access_actions(action_type);

    CREATE INDEX IF NOT EXISTS idx_access_requests_action
      ON employee_access_requests(action_id);

    CREATE INDEX IF NOT EXISTS idx_access_requests_status
      ON employee_access_requests(approval_status);

    CREATE INDEX IF NOT EXISTS idx_access_requests_creator
      ON employee_access_requests(requested_by);

    -- Prevent duplicate pending requests for the same action.

    CREATE UNIQUE INDEX IF NOT EXISTS idx_access_pending_request
      ON employee_access_requests(action_id, request_type)
      WHERE approval_status = 'PENDING';

  `);

  console.log(
    `HRMS Backend migrations ready (${
      isPg ? 'PostgreSQL' : 'SQLite fallback'
    }).`
  );

  console.log(
    'Employee Suspension and Termination tables ready.'
  );

  console.log(
    'Cancellation and Approval Request tables ready.'
  );
}
