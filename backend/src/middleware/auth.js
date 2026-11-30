
// backend/src/middleware/auth.js

import jwt from 'jsonwebtoken';
import config from '../config/index.js';
import { getDb } from '../db/connection.js';

// ============================================================
// CONFIGURATION
// ============================================================

const HR_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'HR_ADMIN',
  'HR',
  'MANAGER'
];

// ============================================================
// CURRENT DATE - INDIA TIMEZONE
// ============================================================

function getCurrentDate() {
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

// ============================================================
// EMPLOYEE ACCOUNT ACCESS VALIDATION
// ============================================================

async function getAccountAccess(employeeId) {
  const db = getDb();

  const employee = await db.get(
    `
    SELECT
      id,
      name,
      work_email,
      role,
      is_active
    FROM employees
    WHERE id = ?
    `,
    employeeId
  );

  if (!employee) {
    return {
      status: 'NOT_FOUND',
      canLogin: false,
      canCheckIn: false,
      canCheckOut: false
    };
  }

  const currentDate = getCurrentDate();

  const restriction = await db.get(
    `
    SELECT
      a.id,
      a.action_type,
      a.start_date,
      a.end_date

    FROM employee_access_actions a

    WHERE a.employee_id = ?

      AND a.record_status = 'CONFIRMED'

      AND a.start_date <= ?

      AND (
        a.end_date IS NULL
        OR a.end_date >= ?
      )

      AND NOT EXISTS (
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

    ORDER BY
      CASE
        WHEN a.action_type = 'PERMANENT_TERMINATION'
        THEN 0
        ELSE 1
      END,
      a.start_date DESC,
      a.created_at DESC

    LIMIT 1
    `,
    employeeId,
    currentDate,
    currentDate
  );

  // Permanent termination takes priority.

  if (
    restriction?.action_type ===
    'PERMANENT_TERMINATION'
  ) {
    return {
      employee,

      status: 'TERMINATED',

      canLogin: false,
      canCheckIn: false,
      canCheckOut: false,

      actionId: restriction.id,

      effectiveDate: restriction.start_date
    };
  }

  // Existing inactive account validation.

  if (Number(employee.is_active) !== 1) {
    return {
      employee,

      status: 'INACTIVE',

      canLogin: false,
      canCheckIn: false,
      canCheckOut: false
    };
  }

  // Temporary suspension.
  // Dashboard access is retained.
  // Attendance access is restricted.

  if (
    restriction?.action_type ===
    'TEMPORARY_SUSPENSION'
  ) {
    return {
      employee,

      status: 'SUSPENDED',

      canLogin: true,
      canCheckIn: false,
      canCheckOut: false,

      actionId: restriction.id,

      startDate: restriction.start_date,
      endDate: restriction.end_date
    };
  }

  // Active employee.
  // Expired or approved cancelled restrictions
  // do not block access.

  return {
    employee,

    status: 'ACTIVE',

    canLogin: true,
    canCheckIn: true,
    canCheckOut: true
  };
}

// ============================================================
// AUTHENTICATION MIDDLEWARE
// ============================================================

export async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (
    !authHeader ||
    !authHeader.startsWith('Bearer ')
  ) {
    return res.status(401).json({
      success: false,

      error:
        'Authentication required. Missing Bearer token.'
    });
  }

  const token = authHeader.split(' ')[1];

  let decoded;

  // Verify existing JWT token.

  try {
    decoded = jwt.verify(
      token,
      config.jwtSecret
    );
  } catch {
    return res.status(401).json({
      success: false,

      error:
        'Invalid or expired session token.'
    });
  }

  const employeeId = decoded?.employeeId;

  if (
    typeof employeeId !== 'string' ||
    !employeeId.trim()
  ) {
    return res.status(401).json({
      success: false,

      error:
        'Employee identity is missing from the session.'
    });
  }

  try {
    const access = await getAccountAccess(
      employeeId
    );

    // Employee account does not exist.

    if (access.status === 'NOT_FOUND') {
      return res.status(403).json({
        success: false,

        code: 'EMPLOYEE_NOT_FOUND',

        error:
          'Employee account could not be verified.'
      });
    }

    // Permanent termination restriction.

    if (access.status === 'TERMINATED') {
      return res.status(403).json({
        success: false,

        code: 'ACCOUNT_TERMINATED',

        error:
          'Your account access has been permanently revoked.',

        status: access.status,

        effectiveDate: access.effectiveDate,

        canLogin: false,
        canCheckIn: false,
        canCheckOut: false
      });
    }

    // Inactive account restriction.

    if (!access.canLogin) {
      return res.status(403).json({
        success: false,

        code: 'ACCOUNT_INACTIVE',

        error:
          'Your account is inactive. Contact the administration.'
      });
    }

    // Prevent outdated JWT roles from granting access.

    const tokenRole = decoded.role || 'EMPLOYEE';

    if (tokenRole !== access.employee.role) {
      return res.status(403).json({
        success: false,

        code: 'ROLE_CHANGED',

        error:
          'Your account permissions have changed. Please sign in again.'
      });
    }

    // Preserve existing authenticated user structure.

    req.user = {
      id: decoded.userId,

      employee_id: access.employee.id,

      email: access.employee.work_email,

      role: access.employee.role,

      accountStatus: access.status,

      canLogin: access.canLogin,

      canCheckIn: access.canCheckIn,

      canCheckOut: access.canCheckOut,

      suspension:
        access.status === 'SUSPENDED'
          ? {
              actionId: access.actionId,

              startDate: access.startDate,

              endDate: access.endDate
            }
          : null
    };

    return next();

  } catch (error) {
    console.error(
      'Account access validation failed:',
      error
    );

    // Fail safely when the database cannot be checked.

    return res.status(503).json({
      success: false,

      code: 'ACCESS_VALIDATION_FAILED',

      error:
        'Unable to verify account access. Please try again.'
    });
  }
}

// ============================================================
// HR / ADMIN PERMISSION MIDDLEWARE
// ============================================================

export function requireHR(req, res, next) {
  if (
    !req.user ||
    !HR_ROLES.includes(req.user.role)
  ) {
    return res.status(403).json({
      success: false,

      error:
        'Access denied. HR/Admin permissions required.'
    });
  }

  // Suspended HR accounts must not perform
  // privileged HR/Admin operations.

  if (req.user.accountStatus !== 'ACTIVE') {
    return res.status(403).json({
      success: false,

      code: 'ACCOUNT_RESTRICTED',

      error:
        'Administrative access is restricted for this account.'
    });
  }

  return next();
}
