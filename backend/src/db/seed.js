// backend/src/db/seed.js
import { getDb } from './connection.js';

export async function seedDatabase() {
  const db = getDb();

  const deptCount = Number((await db.get('SELECT COUNT(*) as cnt FROM departments'))?.cnt || 0);
  if (deptCount === 0) {
    await db.run(
      'INSERT INTO departments (id, name, code, head_name, description) VALUES (?, ?, ?, ?, ?)',
      'DEPT-ENG',
      'Engineering',
      'ENG',
      'Priya Nair',
      'Product & Platform Engineering'
    );
    await db.run(
      'INSERT INTO departments (id, name, code, head_name, description) VALUES (?, ?, ?, ?, ?)',
      'DEPT-HR',
      'Human Resources',
      'HR',
      'Rohit Verma',
      'People Operations & Compliance'
    );
  }

  const holidayCount = Number((await db.get('SELECT COUNT(*) as cnt FROM holidays'))?.cnt || 0);
  if (holidayCount === 0) {
    await db.run(
      'INSERT INTO holidays (id, title, holiday_date, category, location) VALUES (?, ?, ?, ?, ?)',
      'HOL-2026-01',
      'Republic Day',
      '2026-01-26',
      'National',
      'All Locations'
    );
  }
}
