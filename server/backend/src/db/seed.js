// backend/src/db/seed.js
import crypto from 'node:crypto';
import { getDb } from './connection.js';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, storedHash) {
  if (!password || typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, originalHash] = storedHash.split(':', 2);
  if (!salt || !originalHash) {
    return false;
  }
  const derivedHex = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
  const a = Buffer.from(derivedHex, 'hex');
  const b = Buffer.from(originalHash.trim(), 'hex');
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

async function ensureSeedAccount(db, acct) {
  const existingEmp = await db.get(
    'SELECT id FROM employees WHERE id = ? OR LOWER(work_email) = LOWER(?)',
    acct.id,
    acct.email
  );

  if (!existingEmp) {
    await db.run(
      `
      INSERT INTO employees (id, name, work_email, department, designation, role, is_active, face_enrolled)
      VALUES (?, ?, ?, ?, ?, ?, 1, 0)
    `,
      acct.id,
      acct.name,
      acct.email,
      acct.department,
      acct.designation,
      acct.role
    );
  }

  const empId = existingEmp ? existingEmp.id : acct.id;
  const existingUser = await db.get(
    'SELECT id FROM users WHERE employee_id = ? OR LOWER(email) = LOWER(?)',
    empId,
    acct.email
  );

  if (!existingUser) {
    await db.run(
      `
      INSERT INTO users (id, employee_id, email, password_hash, role, face_login_policy)
      VALUES (?, ?, ?, ?, ?, 'OPTIONAL')
    `,
      acct.userId,
      empId,
      acct.email,
      hashPassword(acct.password),
      acct.role
    );
  }
}

export async function seedDatabase() {
  const db = getDb();

  const existingBefore = Number((await db.get('SELECT COUNT(*) as cnt FROM employees'))?.cnt || 0);

  const seedAccounts = [
    {
      id: 'EMP-1187',
      userId: 'usr-1',
      name: 'Lokesh Kumar Duba',
      email: 'aarav.mehta@company.in',
      department: 'Engineering',
      designation: 'Frontend Developer',
      role: 'EMPLOYEE',
      password: 'Employee@123'
    },
    {
      id: 'MGR-1042',
      userId: 'usr-2',
      name: 'Priya Nair',
      email: 'priya.nair@company.in',
      department: 'Engineering',
      designation: 'Engineering Manager',
      role: 'MANAGER',
      password: 'Employee@123'
    },
    {
      id: 'HR-1001',
      userId: 'usr-3',
      name: 'Rohit Verma',
      email: 'hr.admin@company.in',
      department: 'Human Resources',
      designation: 'HR Operations Lead',
      role: 'HR_ADMIN',
      password: 'Admin@123'
    },
    {
      id: 'ADM-1001',
      userId: 'usr-adm-1',
      name: 'Organization Admin',
      email: 'admin@company.in',
      department: 'Administration',
      designation: 'Organization Administrator',
      role: 'ADMIN',
      password: 'Admin@123'
    },
    {
      id: 'IT-1001',
      userId: 'usr-it-1',
      name: 'IT Administrator',
      email: 'itadmin@company.in',
      department: 'IT Infrastructure',
      designation: 'IT Systems Lead',
      role: 'IT_ADMIN',
      password: 'ITAdmin@123'
    },
    {
      id: 'HR-1002',
      userId: 'usr-hr-2',
      name: 'HR Manager',
      email: 'hr@company.in',
      department: 'Human Resources',
      designation: 'HR Lead',
      role: 'HR',
      password: 'HR@123'
    },
    {
      id: 'HR-1003',
      userId: 'usr-hr-3',
      name: 'Pooja',
      email: 'poojamoldite@gmail.com',
      department: 'Human Resources',
      designation: 'HR',
      role: 'HR',
      password: 'pooja@123'
    },
    {
      id: 'MGR-1043',
      userId: 'usr-mgr-2',
      name: 'Department Manager',
      email: 'manager@company.in',
      department: 'Engineering',
      designation: 'Engineering Manager',
      role: 'MANAGER',
      password: 'Manager@123'
    },
    {
      id: 'TL-1001',
      userId: 'usr-tl-1',
      name: 'Team Lead',
      email: 'tl@company.in',
      department: 'Engineering',
      designation: 'Tech Lead',
      role: 'TEAM_LEAD',
      password: 'TL@123'
    },
    {
      id: 'EMP-1002',
      userId: 'usr-emp-2',
      name: 'Employee User',
      email: 'employee@company.in',
      department: 'Engineering',
      designation: 'Software Engineer',
      role: 'EMPLOYEE',
      password: 'Employee@123'
    }
  ];

  for (const acct of seedAccounts) {
    await ensureSeedAccount(db, acct);
  }

  if (existingBefore === 0) {
    console.log('✅ Seed data initialized successfully.');
  }
}
