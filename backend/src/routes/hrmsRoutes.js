
// backend/src/routes/hrmsRoutes.js

import express from 'express';
import crypto from 'node:crypto';

import { getDb } from '../db/connection.js';
import { authenticate, requireHR } from '../middleware/auth.js';

const router = express.Router();

// ============================================================
// CONFIGURATION
// ============================================================

const TEMPORARY = 'TEMPORARY_SUSPENSION';
const PERMANENT = 'PERMANENT_TERMINATION';

const ELIGIBLE_ROLES = [
  'EMPLOYEE',
  'HR',
  'HR_ADMIN'
];

const HR_ROLES = [
  'SUPER_ADMIN',
  'HR_ADMIN',
  'HR',
  'ADMIN',
  'MANAGER'
];

// ============================================================
// COMMON HELPERS
// ============================================================

function genId(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
}

function clean(value) {
  return typeof value === 'string'
    ? value.trim()
    : '';
}

function now() {
  return new Date().toISOString();
}

function today() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function isValidDate(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function handler(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (error) {
      if (error instanceof ApiError) {
        return res.status(error.status).json({
          success: false,
          error: error.message
        });
      }

      console.error('HRMS API Error:', error);

      return res.status(500).json({
        success: false,
        error: 'Unable to complete the requested operation.'
      });
    }
  };
}

// ============================================================
// EMPLOYEE ACCESS HELPERS
// ============================================================

async function findEmployee(employeeId) {
  const db = getDb();

  return db.get(
    `
    SELECT
      id,
      name,
      work_email,
      department,
      designation,
      role,
      is_active,
      created_at
    FROM employees
    WHERE id = ?
    `,
    employeeId
  );
}

const NO_APPROVED_REVERSAL = `
  NOT EXISTS (
    SELECT 1
    FROM employee_access_requests r
    WHERE r.action_id = a.id
      AND r.approval_status = 'APPROVED'
      AND (
        (
          a.action_type = 'TEMPORARY_SUSPENSION'
          AND r.request_type IN (
            'CANCELLATION',
            'EARLY_REINSTATEMENT'
          )
        )
        OR
        (
          a.action_type = 'PERMANENT_TERMINATION'
          AND r.request_type = 'TERMINATION_REVERSAL'
        )
      )
  )
`;

const ACTION_QUERY = `
  SELECT
    a.*,
    e.name AS employee_name,
    e.role AS employee_role,
    e.department,
    e.designation,

    CASE
      WHEN ${NO_APPROVED_REVERSAL}
      THEN 0
      ELSE 1
    END AS has_approved_reversal,

    CASE WHEN EXISTS (
      SELECT 1
      FROM employee_access_requests r
      WHERE r.action_id = a.id
        AND r.approval_status = 'PENDING'
    ) THEN 1 ELSE 0 END AS has_pending_request

  FROM employee_access_actions a
  JOIN employees e
    ON e.id = a.employee_id
`;

async function findAction(actionId) {
  const db = getDb();

  return db.get(
    `${ACTION_QUERY} WHERE a.id = ?`,
    actionId
  );
}

function getActionStatus(action, date = today()) {
  if (action.record_status !== 'CONFIRMED') {
    return action.record_status;
  }

  if (Number(action.has_approved_reversal) === 1) {
    return action.action_type === PERMANENT
      ? 'REVERSED'
      : 'CANCELLED';
  }

  if (action.start_date > date) {
    return 'SCHEDULED';
  }

  if (action.action_type === PERMANENT) {
    return 'TERMINATED';
  }

  if (action.end_date < date) {
    return 'EXPIRED';
  }

  return 'SUSPENDED';
}

function formatAction(action) {
  return {
    ...action,
    effective_status: getActionStatus(action),
    cancellation_pending:
      Number(action.has_pending_request) === 1
  };
}

// ============================================================
// EFFECTIVE EMPLOYEE ACCESS STATUS
// ============================================================

export async function getEmployeeAccessStatus(employeeId) {
  const db = getDb();

  const employee = await findEmployee(employeeId);

  if (!employee) {
    throw new ApiError(404, 'Employee ID not found.');
  }

  const records = await db.all(
    `
    ${ACTION_QUERY}
    WHERE a.employee_id = ?
    ORDER BY a.created_at DESC
    `,
    employeeId
  );

  const actions = records.map(formatAction);

  const termination = actions.find(
    (item) => item.effective_status === 'TERMINATED'
  );

  const suspension = actions.find(
    (item) => item.effective_status === 'SUSPENDED'
  );

  const scheduled = actions
    .filter(
      (item) => item.effective_status === 'SCHEDULED'
    )
    .sort(
      (a, b) => a.start_date.localeCompare(b.start_date)
    )[0];

  if (termination) {
    return {
      employeeId,
      employeeName: employee.name,
      role: employee.role,
      status: 'TERMINATED',
      canLogin: false,
      canCheckIn: false,
      canCheckOut: false,
      actionId: termination.id,
      effectiveDate: termination.start_date,
      cancellationPending:
        termination.cancellation_pending
    };
  }

  if (Number(employee.is_active) !== 1) {
    return {
      employeeId,
      employeeName: employee.name,
      role: employee.role,
      status: 'INACTIVE',
      canLogin: false,
      canCheckIn: false,
      canCheckOut: false
    };
  }

  if (suspension) {
    return {
      employeeId,
      employeeName: employee.name,
      role: employee.role,
      status: 'SUSPENDED',
      canLogin: true,
      canCheckIn: false,
      canCheckOut: false,
      actionId: suspension.id,
      startDate: suspension.start_date,
      endDate: suspension.end_date,
      cancellationPending:
        suspension.cancellation_pending
    };
  }

  return {
    employeeId,
    employeeName: employee.name,
    role: employee.role,
    status: 'ACTIVE',
    canLogin: true,
    canCheckIn: true,
    canCheckOut: true,

    scheduledAction: scheduled
      ? {
          id: scheduled.id,
          type: scheduled.action_type,
          startDate: scheduled.start_date,
          endDate: scheduled.end_date
        }
      : null
  };
}

// ============================================================
// EMPLOYEE ACCESS AUTHORIZATION
// ============================================================

async function getActor(req) {
  const employeeId = clean(req.user?.employee_id);

  if (!employeeId) {
    throw new ApiError(
      401,
      'Authenticated employee identity is missing.'
    );
  }

  const employee = await findEmployee(employeeId);

  if (!employee) {
    throw new ApiError(
      403,
      'Account could not be verified.'
    );
  }

  if (
    employee.role !== req.user.role ||
    Number(employee.is_active) !== 1
  ) {
    throw new ApiError(
      403,
      'Account is inactive or permissions have changed.'
    );
  }

  const access = await getEmployeeAccessStatus(
    employee.id
  );

  if (!access.canLogin) {
    throw new ApiError(
      403,
      'Account access has been revoked.'
    );
  }

  return {
    id: employee.id,
    role: employee.role,
    access
  };
}

async function requireSuperAdmin(req) {
  const actor = await getActor(req);

  if (
    actor.role !== 'SUPER_ADMIN' ||
    actor.access.status !== 'ACTIVE'
  ) {
    throw new ApiError(
      403,
      'Super Admin permission required.'
    );
  }

  return actor;
}

// ============================================================
// HEALTH CHECK
// GET /api/hrms/health
// ============================================================

router.get('/health', async (_req, res) => {
  const db = getDb();

  try {
    await db.ping();

    res.json({
      status: 'UP',
      service: 'hrms-dashboards-backend',
      database: {
        engine: db.isPostgres ? 'postgres' : 'sqlite',
        connected: true
      }
    });
  } catch (err) {
    res.status(500).json({
      status: 'DOWN',
      service: 'hrms-dashboards-backend',
      database: {
        engine: db.isPostgres ? 'postgres' : 'sqlite',
        connected: false,
        error: err.message
      }
    });
  }
});

// ============================================================
// OVERVIEW COUNTS
// ============================================================

router.get('/overview', authenticate, async (_req, res) => {
  const db = getDb();

  const [
    empRow,
    deptRow,
    leaveRow,
    holidayRow,
    annRow,
    stateRow
  ] = await Promise.all([
    db.get(
      'SELECT COUNT(*) as cnt FROM employees WHERE is_active = 1'
    ),
    db.get(
      'SELECT COUNT(*) as cnt FROM departments'
    ),
    db.get(
      "SELECT COUNT(*) as cnt FROM leave_requests WHERE status = 'Pending'"
    ),
    db.get(
      'SELECT COUNT(*) as cnt FROM holidays'
    ),
    db.get(
      'SELECT COUNT(*) as cnt FROM announcements'
    ),
    db.get(
      'SELECT COUNT(*) as cnt FROM dashboard_state'
    )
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

// ============================================================
// EMPLOYEES - EXISTING APIs
// ============================================================

router.get('/employees', authenticate, async (_req, res) => {
  const db = getDb();

  const rows = await db.all(`
    SELECT
      id,
      name,
      work_email,
      department,
      designation,
      role,
      is_active,
      created_at
    FROM employees
    ORDER BY name ASC
  `);

  res.json({
    count: rows.length,
    data: rows
  });
});

router.post(
  '/employees',
  authenticate,
  requireHR,
  async (req, res) => {
    const {
      id,
      name,
      workEmail,
      department,
      designation,
      role = 'EMPLOYEE'
    } = req.body;

    if (
      !name ||
      !workEmail ||
      !department ||
      !designation
    ) {
      return res.status(400).json({
        error:
          'name, workEmail, department, and designation are required.'
      });
    }

    const db = getDb();

    const empId = (
      id || `EMP-${crypto.randomInt(2000, 9999)}`
    ).trim();

    try {
      await db.run(
        `
        INSERT INTO employees (
          id,
          name,
          work_email,
          department,
          designation,
          role,
          is_active,
          face_enrolled
        )
        VALUES (?, ?, ?, ?, ?, ?, 1, 0)
        `,
        empId,
        name.trim(),
        workEmail.trim().toLowerCase(),
        department.trim(),
        designation.trim(),
        role
      );

      res.status(201).json({
        success: true,
        id: empId
      });
    } catch (err) {
      res.status(400).json({
        error: err.message
      });
    }
  }
);

// ============================================================
// NEW: VERIFY EMPLOYEE ID
// GET /api/hrms/employees/:id/access-profile
// ============================================================

router.get(
  '/employees/:id/access-profile',
  authenticate,
  handler(async (req, res) => {
    await requireSuperAdmin(req);

    const employee = await findEmployee(
      clean(req.params.id)
    );

    if (!employee) {
      throw new ApiError(
        404,
        'Employee ID not found.'
      );
    }

    if (!ELIGIBLE_ROLES.includes(employee.role)) {
      throw new ApiError(
        403,
        'Only Employee and HR accounts are eligible.'
      );
    }

    const access = await getEmployeeAccessStatus(
      employee.id
    );

    res.json({
      success: true,
      employee,
      access
    });
  })
);

// ============================================================
// NEW: EMPLOYEE ACCESS STATUS
// GET /api/hrms/employees/:id/access-status
// ============================================================

router.get(
  '/employees/:id/access-status',
  authenticate,
  handler(async (req, res) => {
    const employeeId = clean(req.params.id);

    if (req.user.employee_id !== employeeId) {
      await requireSuperAdmin(req);
    }

    const access = await getEmployeeAccessStatus(
      employeeId
    );

    res.json({
      success: true,
      data: access
    });
  })
);

// ============================================================
// NEW: CREATE SUSPENSION OR TERMINATION
// POST /api/hrms/suspensions
// ============================================================

router.post(
  '/suspensions',
  authenticate,
  handler(async (req, res) => {
    const actor = await requireSuperAdmin(req);

    const db = getDb();
    const body = req.body || {};

    const employeeId = clean(body.employeeId);
    const confirmEmployeeId = clean(
      body.confirmEmployeeId
    );

    const actionType = clean(body.actionType);
    const reason = clean(body.reason);
    const remarks = clean(body.remarks);
    const startDate = clean(body.startDate);
    const endDate = clean(body.endDate);

    if (!employeeId) {
      throw new ApiError(
        400,
        'Employee ID is required.'
      );
    }

    if (employeeId !== confirmEmployeeId) {
      throw new ApiError(
        400,
        'Employee ID confirmation does not match.'
      );
    }

    if (employeeId === actor.id) {
      throw new ApiError(
        403,
        'You cannot restrict your own account.'
      );
    }

    if (![TEMPORARY, PERMANENT].includes(actionType)) {
      throw new ApiError(
        400,
        'Invalid action type.'
      );
    }

    if (!reason || reason.length > 500) {
      throw new ApiError(
        400,
        'Enter a valid reason.'
      );
    }

    if (remarks.length > 2000) {
      throw new ApiError(
        400,
        'Remarks cannot exceed 2000 characters.'
      );
    }

    if (
      !isValidDate(startDate) ||
      startDate < today()
    ) {
      throw new ApiError(
        400,
        'Select today or a future start date.'
      );
    }

    if (
      actionType === TEMPORARY &&
      (
        !isValidDate(endDate) ||
        endDate < startDate
      )
    ) {
      throw new ApiError(
        400,
        'End date must be on or after start date.'
      );
    }

    if (actionType === PERMANENT && endDate) {
      throw new ApiError(
        400,
        'Permanent termination cannot have an end date.'
      );
    }

    const employee = await findEmployee(employeeId);

    if (!employee) {
      throw new ApiError(
        404,
        'Employee ID not found.'
      );
    }

    if (!ELIGIBLE_ROLES.includes(employee.role)) {
      throw new ApiError(
        403,
        'Only Employee and HR accounts are eligible.'
      );
    }

    if (Number(employee.is_active) !== 1) {
      throw new ApiError(
        409,
        'Employee account is already inactive.'
      );
    }

    const newEnd =
      actionType === PERMANENT
        ? '9999-12-31'
        : endDate;

    const id = genId('ACCESS');

    const result = await db.run(
      `
      INSERT INTO employee_access_actions (
        id,
        employee_id,
        action_type,
        reason,
        remarks,
        start_date,
        end_date,
        original_end_date,
        record_status,
        previous_active_status,
        created_by,
        created_by_role
      )

      SELECT
        ?,
        e.id,
        ?,
        ?,
        ?,
        ?,
        ?,
        ?,
        'CONFIRMED',
        e.is_active,
        ?,
        ?

      FROM employees e

      WHERE e.id = ?
        AND e.is_active = 1
        AND e.role IN ('EMPLOYEE', 'HR', 'HR_ADMIN')

        AND NOT EXISTS (
          SELECT 1
          FROM employee_access_actions a
          WHERE a.employee_id = e.id
            AND a.record_status = 'CONFIRMED'
            AND ${NO_APPROVED_REVERSAL}
            AND a.start_date <= ?
            AND COALESCE(
              a.end_date,
              '9999-12-31'
            ) >= ?
        )
      `,
      id,
      actionType,
      reason,
      remarks || null,
      startDate,
      actionType === TEMPORARY ? endDate : null,
      actionType === TEMPORARY ? endDate : null,
      actor.id,
      actor.role,
      employeeId,
      newEnd,
      startDate
    );

    if (Number(result.changes) !== 1) {
      throw new ApiError(
        409,
        'An overlapping restriction exists or the employee account has changed.'
      );
    }

    const action = await findAction(id);

    const access = await getEmployeeAccessStatus(
      employeeId
    );

    res.status(201).json({
      success: true,

      message: actionType === TEMPORARY
        ? 'Suspension recorded successfully.'
        : 'Termination recorded successfully.',

      data: formatAction(action),
      access
    });
  })
);

// ============================================================
// NEW: SUSPENSION AND TERMINATION RECORDS
// GET /api/hrms/suspensions
// ============================================================

router.get(
  '/suspensions',
  authenticate,
  handler(async (req, res) => {
    await requireSuperAdmin(req);

    const db = getDb();

    const employeeId = clean(req.query.employeeId);
    const status = clean(req.query.status);
    const role = clean(req.query.role);
    const search = clean(req.query.search).toLowerCase();

    let query = ACTION_QUERY;
    const conditions = [];
    const params = [];

    if (employeeId) {
      conditions.push('a.employee_id = ?');
      params.push(employeeId);
    }

    if (role && role !== 'ALL') {
      conditions.push('e.role = ?');
      params.push(role);
    }

    if (conditions.length) {
      query += ` WHERE ${conditions.join(' AND ')}`;
    }

    query += ' ORDER BY a.created_at DESC';

    let records = await db.all(
      query,
      ...params
    );

    records = records.map(formatAction);

    if (status && status !== 'ALL') {
      records = records.filter(
        (item) => item.effective_status === status
      );
    }

    if (search) {
      records = records.filter((item) =>
        [
          item.employee_id,
          item.employee_name,
          item.employee_role,
          item.department
        ]
          .join(' ')
          .toLowerCase()
          .includes(search)
      );
    }

    res.json({
      success: true,
      count: records.length,
      data: records
    });
  })
);

// ============================================================
// NEW: SUSPENSION MANAGEMENT STATISTICS
// GET /api/hrms/suspensions/summary
// ============================================================

router.get(
  '/suspensions/summary',
  authenticate,
  handler(async (req, res) => {
    await requireSuperAdmin(req);

    const db = getDb();

    const rows = await db.all(ACTION_QUERY);

    const records = rows.map(formatAction);

    const count = (status) =>
      records.filter(
        (item) => item.effective_status === status
      ).length;

    const pending = await db.get(`
      SELECT COUNT(*) AS cnt
      FROM employee_access_requests
      WHERE approval_status = 'PENDING'
    `);

    res.json({
      success: true,

      counts: {
        totalRecords: records.length,
        activeSuspensions: count('SUSPENDED'),
        scheduledActions: count('SCHEDULED'),
        terminatedUsers: count('TERMINATED'),
        expiredSuspensions: count('EXPIRED'),
        cancelledSuspensions: count('CANCELLED'),
        reinstatedUsers: count('REINSTATED'),
        reversedTerminations: count('REVERSED'),
        pendingApprovals: Number(pending?.cnt || 0)
      }
    });
  })
);

// ============================================================
// NEW: CANCELLATION AND REVERSAL REQUEST
// POST /api/hrms/suspensions/:id/requests
// ============================================================

router.post(
  '/suspensions/:id/requests',
  authenticate,
  handler(async (req, res) => {
    const actor = await getActor(req);

    const db = getDb();

    const action = await findAction(
      clean(req.params.id)
    );

    if (!action) {
      throw new ApiError(
        404,
        'Suspension record not found.'
      );
    }

    const isSuperAdmin =
      actor.role === 'SUPER_ADMIN' &&
      actor.access.status === 'ACTIVE';

    const isOwnRecord =
      action.employee_id === actor.id;

    if (!isSuperAdmin && !isOwnRecord) {
      throw new ApiError(
        403,
        'You cannot request changes to this account.'
      );
    }

    const status = getActionStatus(action);

    if (
      ![
        'SCHEDULED',
        'SUSPENDED',
        'TERMINATED'
      ].includes(status)
    ) {
      throw new ApiError(
        409,
        'This action is no longer eligible for cancellation.'
      );
    }

    const body = req.body || {};

    const reason = clean(body.reason);
    const remarks = clean(body.remarks);

    if (!reason || reason.length > 500) {
      throw new ApiError(
        400,
        'Cancellation reason is required.'
      );
    }

    if (remarks.length > 2000) {
      throw new ApiError(
        400,
        'Remarks cannot exceed 2000 characters.'
      );
    }

    const requestType =
      action.action_type === PERMANENT
        ? 'TERMINATION_REVERSAL'
        : 'CANCELLATION';

    const id = genId('REQ');

    const result = await db.run(
      `
      INSERT INTO employee_access_requests (
        id,
        action_id,
        request_type,
        reason,
        remarks,
        approval_status,
        requested_by,
        requested_by_role
      )
      VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?)
      ON CONFLICT DO NOTHING
      `,
      id,
      action.id,
      requestType,
      reason,
      remarks || null,
      actor.id,
      actor.role
    );

    if (Number(result.changes) !== 1) {
      throw new ApiError(
        409,
        'A cancellation request is already pending.'
      );
    }

    res.status(201).json({
      success: true,
      message: 'Cancellation request submitted successfully.',
      id,
      status: 'PENDING'
    });
  })
);

// ============================================================
// NEW: APPROVAL REQUESTS LIST
// GET /api/hrms/approval-requests
// ============================================================

router.get(
  '/approval-requests',
  authenticate,
  handler(async (req, res) => {
    await requireSuperAdmin(req);

    const db = getDb();

    const status = clean(req.query.status);

    let query = `
      SELECT
        r.*,
        a.employee_id,
        a.action_type,
        a.start_date,
        a.end_date,
        e.name AS employee_name,
        e.role AS employee_role,
        e.department

      FROM employee_access_requests r

      JOIN employee_access_actions a
        ON a.id = r.action_id

      JOIN employees e
        ON e.id = a.employee_id
    `;

    const params = [];

    if (status && status !== 'ALL') {
      query += ' WHERE r.approval_status = ?';
      params.push(status);
    }

    query += ' ORDER BY r.created_at DESC';

    const rows = await db.all(
      query,
      ...params
    );

    res.json({
      success: true,
      count: rows.length,
      data: rows
    });
  })
);

// ============================================================
// NEW: APPROVE OR REJECT CANCELLATION
// PATCH /api/hrms/approval-requests/:id
// ============================================================

router.patch(
  '/approval-requests/:id',
  authenticate,
  handler(async (req, res) => {
    const actor = await requireSuperAdmin(req);

    const db = getDb();

    const body = req.body || {};

    const decision = clean(body.decision);
    const reviewReason = clean(body.reviewReason);

    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      throw new ApiError(
        400,
        'Invalid approval decision.'
      );
    }

    if (
      !reviewReason ||
      reviewReason.length > 500
    ) {
      throw new ApiError(
        400,
        'Review reason is required.'
      );
    }

    const request = await db.get(
      `
      SELECT *
      FROM employee_access_requests
      WHERE id = ?
      `,
      clean(req.params.id)
    );

    if (!request) {
      throw new ApiError(
        404,
        'Approval request not found.'
      );
    }

    if (request.approval_status !== 'PENDING') {
      throw new ApiError(
        409,
        'Request has already been reviewed.'
      );
    }

    if (request.requested_by === actor.id) {
      throw new ApiError(
        403,
        'You cannot review your own request.'
      );
    }

    const action = await findAction(
      request.action_id
    );

    if (!action) {
      throw new ApiError(
        404,
        'Original suspension record not found.'
      );
    }

    const expectedType =
      action.action_type === PERMANENT
        ? 'TERMINATION_REVERSAL'
        : 'CANCELLATION';

    if (request.request_type !== expectedType) {
      throw new ApiError(
        400,
        'Unsupported request type.'
      );
    }

    if (
      decision === 'APPROVED' &&
      ![
        'SCHEDULED',
        'SUSPENDED',
        'TERMINATED'
      ].includes(getActionStatus(action))
    ) {
      throw new ApiError(
        409,
        'This restriction is no longer eligible for cancellation.'
      );
    }

    const timestamp = now();

    const result = await db.run(
      `
      UPDATE employee_access_requests

      SET
        approval_status = ?,
        reviewed_by = ?,
        reviewed_by_role = ?,
        review_reason = ?,
        reviewed_at = ?,
        updated_at = ?

      WHERE id = ?
        AND approval_status = 'PENDING'
        AND requested_by <> ?
      `,
      decision,
      actor.id,
      actor.role,
      reviewReason,
      timestamp,
      timestamp,
      request.id,
      actor.id
    );

    if (Number(result.changes) !== 1) {
      throw new ApiError(
        409,
        'The request has already been processed.'
      );
    }

    const access = await getEmployeeAccessStatus(
      action.employee_id
    );

    res.json({
      success: true,

      message: decision === 'APPROVED'
        ? 'Cancellation request approved.'
        : 'Cancellation request rejected.',

      requestId: request.id,
      approvalStatus: decision,
      access
    });
  })
);

// ============================================================
// NEW: WITHDRAW PENDING CANCELLATION REQUEST
// PATCH /api/hrms/approval-requests/:id/withdraw
// ============================================================

router.patch(
  '/approval-requests/:id/withdraw',
  authenticate,
  handler(async (req, res) => {
    const actor = await getActor(req);

    const db = getDb();

    const result = await db.run(
      `
      UPDATE employee_access_requests
      SET
        approval_status = 'WITHDRAWN',
        updated_at = ?
      WHERE id = ?
        AND requested_by = ?
        AND approval_status = 'PENDING'
      `,
      now(),
      clean(req.params.id),
      actor.id
    );

    if (Number(result.changes) !== 1) {
      throw new ApiError(
        409,
        'Pending request could not be withdrawn.'
      );
    }

    res.json({
      success: true,
      message: 'Request withdrawn successfully.'
    });
  })
);

// ============================================================
// DEPARTMENTS - EXISTING APIs
// ============================================================

router.get(
  '/departments',
  authenticate,
  async (_req, res) => {
    const db = getDb();

    const rows = await db.all(
      'SELECT * FROM departments ORDER BY name ASC'
    );

    res.json({
      count: rows.length,
      data: rows
    });
  }
);

router.post(
  '/departments',
  authenticate,
  requireHR,
  async (req, res) => {
    const {
      name,
      code,
      headName = null,
      description = null
    } = req.body;

    if (!name || !code) {
      return res.status(400).json({
        error: 'Department name and code are required.'
      });
    }

    const db = getDb();
    const id = genId('DEPT');

    try {
      await db.run(
        `
        INSERT INTO departments (
          id,
          name,
          code,
          head_name,
          description
        )
        VALUES (?, ?, ?, ?, ?)
        `,
        id,
        name.trim(),
        code.trim().toUpperCase(),
        headName,
        description
      );

      res.status(201).json({
        success: true,
        id
      });
    } catch (err) {
      res.status(400).json({
        error: err.message
      });
    }
  }
);

// ============================================================
// ATTENDANCE RECORDS
// ============================================================

router.get(
  '/attendance',
  authenticate,
  async (req, res) => {
    const db = getDb();

    const isHR = HR_ROLES.includes(
      req.user.role
    );

    const targetEmployeeId = isHR
      ? req.query.employeeId
      : req.user.employee_id;

    if (!isHR && !targetEmployeeId) {
      return res.status(403).json({
        error: 'Employee identity is required.'
      });
    }

    let query = `
      SELECT
        a.*,
        e.name AS employee_name,
        e.department

      FROM attendance_records a

      LEFT JOIN employees e
        ON a.employee_id = e.id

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

    query += `
      ORDER BY
        a.work_date DESC,
        a.created_at DESC
      LIMIT 200
    `;

    const rows = await db.all(
      query,
      ...params
    );

    res.json({
      count: rows.length,
      data: rows
    });
  }
);

// ============================================================
// UPDATED: ATTENDANCE WITH SUSPENSION VALIDATION
// ============================================================

router.post(
  '/attendance',
  authenticate,
  handler(async (req, res) => {
    const employeeId = clean(
      req.user.employee_id
    );

    if (!employeeId) {
      throw new ApiError(
        401,
        'Employee identity is required.'
      );
    }

    const {
      workDate,
      checkIn = null,
      checkOut = null,
      workMode = 'office',
      status = 'Present',
      notes = null
    } = req.body || {};

    const currentDate = today();
    const dateStr = workDate || currentDate;

    if (!isValidDate(dateStr)) {
      throw new ApiError(
        400,
        'Invalid attendance date.'
      );
    }

    // Validate current employee access.

    const access = await getEmployeeAccessStatus(
      employeeId
    );

    if (!access.canCheckIn || !access.canCheckOut) {
      return res.status(403).json({
        success: false,

        code: access.status === 'SUSPENDED'
          ? 'EMPLOYEE_SUSPENDED'
          : 'EMPLOYEE_ACCESS_RESTRICTED',

        error: access.status === 'SUSPENDED'
          ? 'Attendance access is disabled during suspension.'
          : 'Employee account is not eligible for attendance.',

        access
      });
    }

    const db = getDb();
    const id = genId('att');

    // Check both today's date and requested attendance date.
    // Prevent attendance submission for a suspended period.

    const result = await db.run(
      `
      INSERT INTO attendance_records (
        id,
        employee_id,
        work_date,
        check_in,
        check_out,
        work_mode,
        status,
        notes
      )

      SELECT
        ?,
        e.id,
        ?,
        ?,
        ?,
        ?,
        ?,
        ?

      FROM employees e

      WHERE e.id = ?
        AND e.is_active = 1

        AND NOT EXISTS (
          SELECT 1
          FROM employee_access_actions a

          WHERE a.employee_id = e.id
            AND a.record_status = 'CONFIRMED'
            AND ${NO_APPROVED_REVERSAL}

            AND (
              (
                a.start_date <= ?
                AND COALESCE(
                  a.end_date,
                  '9999-12-31'
                ) >= ?
              )
              OR
              (
                a.start_date <= ?
                AND COALESCE(
                  a.end_date,
                  '9999-12-31'
                ) >= ?
              )
            )
        )
      `,
      id,
      dateStr,
      checkIn,
      checkOut,
      workMode,
      status,
      notes,
      employeeId,
      currentDate,
      currentDate,
      dateStr,
      dateStr
    );

    if (Number(result.changes) !== 1) {
      return res.status(403).json({
        success: false,
        code: 'ATTENDANCE_RESTRICTED',
        error:
          'Attendance is restricted for this account or selected date.'
      });
    }

    res.status(201).json({
      success: true,
      id
    });
  })
);

// ============================================================
// LEAVE REQUESTS - EXISTING APIs
// ============================================================

router.get(
  '/leaves',
  authenticate,
  async (req, res) => {
    const db = getDb();

    const isHR = HR_ROLES.includes(
      req.user.role
    );

    const targetEmployeeId = isHR
      ? req.query.employeeId
      : req.user.employee_id;

    if (!isHR && !targetEmployeeId) {
      return res.status(403).json({
        error: 'Employee identity is required.'
      });
    }

    let query = `
      SELECT
        l.*,
        e.name AS employee_name,
        e.department

      FROM leave_requests l

      LEFT JOIN employees e
        ON l.employee_id = e.id

      WHERE 1=1
    `;

    const params = [];

    if (targetEmployeeId) {
      query += ' AND l.employee_id = ?';
      params.push(targetEmployeeId);
    }

    query += `
      ORDER BY l.created_at DESC
      LIMIT 200
    `;

    const rows = await db.all(
      query,
      ...params
    );

    res.json({
      count: rows.length,
      data: rows
    });
  }
);

router.post(
  '/leaves',
  authenticate,
  async (req, res) => {
    const {
      leaveType,
      startDate,
      endDate,
      days = 1,
      reason = ''
    } = req.body;

    if (!leaveType || !startDate || !endDate) {
      return res.status(400).json({
        error:
          'leaveType, startDate, and endDate are required.'
      });
    }

    const db = getDb();
    const id = genId('lv');

    await db.run(
      `
      INSERT INTO leave_requests (
        id,
        employee_id,
        leave_type,
        start_date,
        end_date,
        days,
        reason,
        status
      )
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

    res.status(201).json({
      success: true,
      id
    });
  }
);

router.patch(
  '/leaves/:id',
  authenticate,
  requireHR,
  async (req, res) => {
    const { status } = req.body;

    if (
      ![
        'Pending',
        'Approved',
        'Rejected'
      ].includes(status)
    ) {
      return res.status(400).json({
        error:
          'Invalid status. Must be Pending, Approved, or Rejected.'
      });
    }

    const db = getDb();

    const result = await db.run(
      `
      UPDATE leave_requests
      SET
        status = ?,
        reviewed_by = ?
      WHERE id = ?
      `,
      status,
      req.user.employee_id,
      req.params.id
    );

    if (Number(result.changes) === 0) {
      return res.status(404).json({
        error: 'Leave request not found.'
      });
    }

    res.json({
      success: true,
      id: req.params.id,
      status
    });
  }
);

// ============================================================
// ANNOUNCEMENTS - EXISTING APIs
// ============================================================

router.get(
  '/announcements',
  authenticate,
  async (_req, res) => {
    const db = getDb();

    const rows = await db.all(
      `
      SELECT *
      FROM announcements
      ORDER BY created_at DESC
      LIMIT 100
      `
    );

    res.json({
      count: rows.length,
      data: rows
    });
  }
);

router.post(
  '/announcements',
  authenticate,
  requireHR,
  async (req, res) => {
    const {
      title,
      message,
      audience = 'ALL',
      priority = 'normal'
    } = req.body;

    if (!title || !message) {
      return res.status(400).json({
        error: 'title and message are required.'
      });
    }

    const db = getDb();
    const id = genId('ann');

    await db.run(
      `
      INSERT INTO announcements (
        id,
        title,
        message,
        audience,
        priority,
        created_by
      )
      VALUES (?, ?, ?, ?, ?, ?)
      `,
      id,
      title.trim(),
      message.trim(),
      audience,
      priority,
      req.user.employee_id
    );

    res.status(201).json({
      success: true,
      id
    });
  }
);

// ============================================================
// HOLIDAYS - EXISTING APIs
// ============================================================

router.get(
  '/holidays',
  authenticate,
  async (_req, res) => {
    const db = getDb();

    const rows = await db.all(
      'SELECT * FROM holidays ORDER BY holiday_date ASC'
    );

    res.json({
      count: rows.length,
      data: rows
    });
  }
);

router.post(
  '/holidays',
  authenticate,
  requireHR,
  async (req, res) => {
    const {
      title,
      holidayDate,
      category = 'Public',
      location = 'All Locations'
    } = req.body;

    if (!title || !holidayDate) {
      return res.status(400).json({
        error: 'title and holidayDate are required.'
      });
    }

    const db = getDb();
    const id = genId('HOL');

    await db.run(
      `
      INSERT INTO holidays (
        id,
        title,
        holiday_date,
        category,
        location
      )
      VALUES (?, ?, ?, ?, ?)
      `,
      id,
      title.trim(),
      holidayDate,
      category,
      location
    );

    res.status(201).json({
      success: true,
      id
    });
  }
);

// ============================================================
// EXPORT ROUTER
// ============================================================

export default router;
