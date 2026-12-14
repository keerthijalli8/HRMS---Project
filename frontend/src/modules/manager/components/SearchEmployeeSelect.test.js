import { describe, expect, it } from 'vitest';
import { filterEmployeeOptions } from './SearchEmployeeSelect.jsx';

const employees = [
  {
    id: 'EMP-101',
    name: 'Taylor Engineer',
    department: 'Engineering',
    designation: 'Software Engineer',
  },
  {
    id: 'EMP-202',
    name: 'Jordan Developer',
    department: 'Quality Assurance',
    designation: 'QA Engineer',
  },
];

describe('employee assignee search', () => {
  it('matches employee names and IDs without changing the source records', () => {
    expect(filterEmployeeOptions(employees, 'jordan')).toEqual([employees[1]]);
    expect(filterEmployeeOptions(employees, 'EMP-101')).toEqual([employees[0]]);
  });

  it('also matches department and designation fields', () => {
    expect(filterEmployeeOptions(employees, 'quality')).toEqual([employees[1]]);
    expect(filterEmployeeOptions(employees, 'software engineer')).toEqual([employees[0]]);
  });
});
