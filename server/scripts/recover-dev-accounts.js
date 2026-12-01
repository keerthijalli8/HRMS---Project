import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../backend/src/config/index.js';
import { closeDb, getDb } from '../backend/src/db/connection.js';
import {
  developmentAccountPasswords,
  hashPassword,
  verifyPassword
} from '../backend/src/db/seed.js';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const expectedDatabasePath = path.resolve(serverRoot, 'backend', 'data', 'hrms_face.sqlite');

const accounts = [
  {
    email: 'itadmin@company.in',
    employeeId: 'IT-1001',
    role: 'IT_ADMIN',
    password: developmentAccountPasswords.itAdmin
  },
  {
    email: 'tl@company.in',
    role: 'TEAM_LEAD',
    password: developmentAccountPasswords.teamLead
  }
];

function assertDevelopmentDatabase() {
  if (config.nodeEnv !== 'development') {
    throw new Error('Recovery is allowed only when NODE_ENV=development.');
  }
  if (config.dbType !== 'sqlite' || config.dbPath !== expectedDatabasePath) {
    throw new Error(`Recovery is restricted to the development SQLite database: ${expectedDatabasePath}`);
  }
}

async function findExistingAccount(db, account) {
  const employees = await db.all(
    'SELECT id, work_email, role FROM employees WHERE LOWER(work_email) = LOWER(?)',
    account.email
  );
  const users = await db.all(
    'SELECT id, employee_id, email, password_hash, role FROM users WHERE LOWER(email) = LOWER(?)',
    account.email
  );

  if (employees.length !== 1 || users.length !== 1) {
    throw new Error(`Expected exactly one existing employee and user record for ${account.email}.`);
  }

  const [employee] = employees;
  const [user] = users;
  if (
    user.employee_id !== employee.id ||
    (account.employeeId && employee.id !== account.employeeId) ||
    user.role !== account.role ||
    employee.role !== account.role
  ) {
    throw new Error(`Existing employee/user identity or role does not match ${account.email}; no records were changed.`);
  }

  return user;
}

async function recoverAccounts() {
  assertDevelopmentDatabase();
  const db = getDb();
  if (db.isPostgres) {
    throw new Error('Recovery is restricted to SQLite; PostgreSQL databases are not modified.');
  }

  await db.exec('BEGIN IMMEDIATE');
  try {
    const records = [];
    for (const account of accounts) {
      records.push({ account, user: await findExistingAccount(db, account) });
    }

    const changedEmails = [];
    for (const { account, user } of records) {
      if (verifyPassword(account.password, user.password_hash)) {
        continue;
      }

      const result = await db.run(
        'UPDATE users SET password_hash = ? WHERE id = ? AND employee_id = ? AND LOWER(email) = LOWER(?) AND role = ?',
        hashPassword(account.password),
        user.id,
        user.employee_id,
        account.email,
        account.role
      );
      if (result.changes !== 1) {
        throw new Error(`Could not safely update the existing account for ${account.email}.`);
      }
      changedEmails.push(account.email);
    }

    await db.exec('COMMIT');
    for (const { account } of records) {
      const action = changedEmails.includes(account.email) ? 'recovered' : 'already using the development password';
      console.log(`${account.email}: ${action}.`);
    }
  } catch (error) {
    await db.exec('ROLLBACK');
    throw error;
  }
}

try {
  await recoverAccounts();
} catch (error) {
  console.error(`Development account recovery failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await closeDb();
}
