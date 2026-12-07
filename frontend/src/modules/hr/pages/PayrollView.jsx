import React, {
  useState,
  useEffect,
  useMemo,
  useCallback
} from "react";

import { jsPDF } from "jspdf";
import { apiClient, getStoredToken } from "../../../api/index.js";
import { Icon } from "../components/Icon.jsx";
import { RevealedBenefitsPanel } from "../components/RevealedBenefitsPanel.jsx";
import { employeeData } from "../data/mockData.js";
import { formatCurrency } from "../utils/format.js";

import {
  getSavedBenefitsSelection,
  subscribeBenefits,
  calculatePayrollForEmployee
} from "../services/benefitsService.js";

import {
  getActiveBonusEmployeesCountForCycle,
  subscribeBonuses
} from "../services/bonusService.js";

import {
  POLICY,
  computeStructure,
  computeMonthlyPayroll,
  lpaToCTC
} from "../utils/payrollCalc.js";


// ============================================================
// CONFIGURATION & CYCLE STATUSES
// ============================================================

const STORAGE_KEY = "nexora_matrix_salary_structures_v3";
const ONBOARDING_SALARY_KEY = "nexora_onboarding_salaries_v2";
const SNAPSHOT_KEY = "nexora_payroll_run_snapshots_v1";
const BONUS_STORAGE_KEY = "nexora_custom_employee_bonuses_v1";
const CYCLE_STATUS_KEY = "nexora_payroll_cycle_statuses_v1";

const DEFAULT_CYCLE = "November 2026";

const CYCLE_STATUSES = {
  DRAFT: "Draft",
  CALCULATED: "Calculated",
  LOCKED: "Locked",
  PAID: "Paid"
};

const COMPANY = {
  id: "COMP-001",
  name: "Technomold IT Solutions Pvt Ltd",
  singleLineAddress:
    "Plot No. 24, Hitech City Road, Madhapur, Hyderabad, Telangana - 500081",
  phone: "+91 90000 00000",
  email: "hr@technomold.com",
  signatory: "R. Vinay"
};

// September 2026 Payroll Snapshot with 3 LOP Members
const SEPTEMBER_2026_DUMMY_SNAPSHOT = {
  "EMP-1042": {
    id: "EMP-1042",
    name: "Aarav Sharma",
    email: "aarav.sharma@technomold.com",
    role: "Senior Software Engineer",
    department: "Engineering",
    location: "Hyderabad",
    grade: "L2",
    experience: 3,
    annualCTC: 650000,
    monthlyCTC: 54167,
    basic: 27083,
    hra: 13542,
    conveyance: 1600,
    specialAllowance: 11942,
    grossMonthly: 54167,
    grossSalary: 54167,
    lopDays: 2,
    lopDeduction: 3611,
    pfDeduction: 1800,
    ptDeduction: 200,
    tdsDeduction: 2240,
    deductions: 7851,
    netPayable: 46316,
    bonusAmount: 0,
    bonusReason: "",
    bankName: "HDFC Bank",
    bankAccount: "XXXX1234",
    pan: "ABCDE1234F",
    pfNumber: "TS/HYD/12345",
    uan: "100987654321",
    doj: "2024-01-15",
    dob: "2000-05-12",
    gender: "Male"
  },
  "EMP-2001": {
    id: "EMP-2001",
    name: "Rohan Verma",
    email: "rohan.verma@technomold.com",
    role: "Software Engineer",
    department: "Engineering",
    location: "Hyderabad",
    grade: "L2",
    experience: 4,
    annualCTC: 780000,
    monthlyCTC: 65000,
    basic: 32500,
    hra: 16250,
    conveyance: 1600,
    specialAllowance: 14650,
    grossMonthly: 65000,
    grossSalary: 65000,
    lopDays: 3,
    lopDeduction: 6500,
    pfDeduction: 1800,
    ptDeduction: 200,
    tdsDeduction: 3450,
    deductions: 11950,
    netPayable: 53050,
    bonusAmount: 0,
    bonusReason: "",
    bankName: "ICICI Bank",
    bankAccount: "XXXX5678",
    pan: "FGHIJ5678K",
    pfNumber: "TS/HYD/67890",
    uan: "100123456789",
    doj: "2023-06-10",
    dob: "1999-11-20",
    gender: "Male"
  },
  "EMP-1002": {
    id: "EMP-1002",
    name: "Meera Reddy",
    email: "meera.reddy@technomold.com",
    role: "UI/UX Designer",
    department: "Product & Design",
    location: "Hyderabad",
    grade: "L2",
    experience: 3,
    annualCTC: 850000,
    monthlyCTC: 70833,
    basic: 35417,
    hra: 17708,
    conveyance: 1600,
    specialAllowance: 16108,
    grossMonthly: 70833,
    grossSalary: 70833,
    lopDays: 1,
    lopDeduction: 2361,
    pfDeduction: 1800,
    ptDeduction: 200,
    tdsDeduction: 4120,
    deductions: 8481,
    netPayable: 62352,
    bonusAmount: 0,
    bonusReason: "",
    bankName: "Axis Bank",
    bankAccount: "XXXX9012",
    pan: "KLMNO9012P",
    pfNumber: "TS/HYD/11223",
    uan: "100456789123",
    doj: "2023-03-01",
    dob: "2001-02-15",
    gender: "Female"
  },
  "EMP-1003": {
    id: "EMP-1003",
    name: "Vikram Malhotra",
    email: "vikram.malhotra@technomold.com",
    role: "Frontend Developer",
    department: "Product & Design",
    location: "Hyderabad",
    grade: "L2",
    experience: 2,
    annualCTC: 720000,
    monthlyCTC: 60000,
    basic: 30000,
    hra: 15000,
    conveyance: 1600,
    specialAllowance: 13400,
    grossMonthly: 60000,
    grossSalary: 60000,
    lopDays: 0,
    lopDeduction: 0,
    pfDeduction: 1800,
    ptDeduction: 200,
    tdsDeduction: 2900,
    deductions: 4900,
    netPayable: 55100,
    bonusAmount: 0,
    bonusReason: "",
    bankName: "State Bank of India",
    bankAccount: "XXXX3456",
    pan: "PQRST3456U",
    pfNumber: "TS/HYD/44556",
    uan: "100789123456",
    doj: "2023-09-12",
    dob: "2000-08-30",
    gender: "Male"
  },
  "EMP-1088": {
    id: "EMP-1088",
    name: "Pooja Patel",
    email: "pooja.patel@technomold.com",
    role: "HR Manager",
    department: "HR & Operations",
    location: "Hyderabad",
    grade: "L1",
    experience: 2,
    annualCTC: 550000,
    monthlyCTC: 45833,
    basic: 22917,
    hra: 11458,
    conveyance: 1600,
    specialAllowance: 9858,
    grossMonthly: 45833,
    grossSalary: 45833,
    lopDays: 0,
    lopDeduction: 0,
    pfDeduction: 1800,
    ptDeduction: 150,
    tdsDeduction: 1650,
    deductions: 3600,
    netPayable: 42233,
    bonusAmount: 0,
    bonusReason: "",
    bankName: "Kotak Mahindra Bank",
    bankAccount: "XXXX7890",
    pan: "UVWXY7890Z",
    pfNumber: "TS/HYD/77889",
    uan: "100321654987",
    doj: "2024-02-01",
    dob: "2002-01-10",
    gender: "Female"
  }
};

const OTHER_EMPLOYEES_DUMMY_CTC = {
  "aarav sharma": { annualCTC: 650000, grade: "L2" },
  "meera reddy": { annualCTC: 850000, grade: "L2" },
  "rohan varma": { annualCTC: 780000, grade: "L2" },
  "vikram malhotra": { annualCTC: 720000, grade: "L2" },
  "devansh mehta": { annualCTC: 520000, grade: "L1" },
  "sneha nair": { annualCTC: 550000, grade: "L1" },
  "anita desai": { annualCTC: 480000, grade: "L1" }
};

const LOCATIONS = [
  "Hyderabad",
  "Bengaluru",
  "Mumbai",
  "Pune",
  "Chennai",
  "Delhi",
  "Other"
];

const ROLES = [
  "Software Engineer",
  "Senior Software Engineer",
  "Frontend Developer",
  "UI/UX Designer",
  "BDA",
  "BDE",
  "Telecaller"
];

const DEPARTMENTS = [
  "Engineering",
  "Product & Design",
  "HR & Operations"
];

const MONTHS = [
  "January", "February", "March",
  "April", "May", "June",
  "July", "August", "September",
  "October", "November", "December"
];


// ============================================================
// THEME-AWARE CLASSES
// ============================================================

const CARD =
  "bg-surface border border-line rounded-2xl shadow-sm min-w-0";

const INPUT =
  "w-full min-h-[40px] bg-surface2 border border-line rounded-xl px-3 py-2 text-sm text-ink placeholder:text-muted focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/10 transition disabled:opacity-60";

const PRIMARY =
  "inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-on-accent text-xs font-bold border border-transparent shadow-sm hover:brightness-105 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";

const SECONDARY =
  "inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-surface2 border border-line text-ink text-xs font-semibold hover:border-accent/60 hover:text-accent transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";

const TABLE_HEAD =
  "bg-surface2 text-muted uppercase text-[10px] font-bold tracking-wide border-y border-line";

const TH =
  "px-4 py-3.5 whitespace-nowrap";

const TD =
  "px-4 py-3.5";

const ROW =
  "hover:bg-surface2/60 transition-colors";


// ============================================================
// GENERAL UTILITIES
// ============================================================

const num = (value) =>
  typeof value === "number"
    ? Number.isFinite(value) ? value : 0
    : Number(String(value ?? 0).replace(/[₹,\s]/g, "")) || 0;

const money = (value, decimals = 2) =>
  `₹${num(value).toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })}`;

const pdfMoney = (value) =>
  `Rs. ${num(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

const clean = (value, fallback = "Not Provided") =>
  value == null || String(value).trim() === ""
    ? fallback
    : String(value);

const normalize = (value) =>
  String(value ?? "").trim().toLowerCase();

const initials = (name) =>
  String(name || "Employee")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();

function readStorage(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) ?? fallback : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error("Payroll storage error:", error);
  }
}

function uniqueOptions(values) {
  return [...new Set(
    values.filter(Boolean).map(String)
  )].sort();
}

function cycleSortValue(cycle) {
  const [month, year] = String(cycle).split(" ");
  return Number(year) * 12 + MONTHS.indexOf(month);
}

function cycleCode(cycle) {
  const [month, year] = String(cycle).split(" ");
  const monthNumber = MONTHS.indexOf(month) + 1;

  return `${String(monthNumber).padStart(2, "0")}${String(year).slice(-2)}`;
}

function employeeMatches(row, query) {
  const q = normalize(query);

  if (!q) return true;

  return [
    row.id,
    row.name,
    row.email,
    row.grade,
    row.role,
    row.department,
    row.dept,
    row.location
  ].some((value) => normalize(value).includes(q));
}

function payrollTotals(rows) {
  return rows.reduce(
    (total, row) => ({
      gross: total.gross + num(row.grossSalary),
      net: total.net + num(row.netPayable),
      deductions: total.deductions + num(row.deductions),
      tds: total.tds + num(row.tdsDeduction),
      bonuses: total.bonuses + num(row.bonusAmount)
    }),
    {
      gross: 0,
      net: 0,
      deductions: 0,
      tds: 0,
      bonuses: 0
    }
  );
}


// ============================================================
// NUMBER TO INDIAN WORDS
// ============================================================

const ONES = [
  "", "One", "Two", "Three", "Four",
  "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen",
  "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen"
];

const TENS = [
  "", "", "Twenty", "Thirty", "Forty",
  "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"
];

function wordsBelowThousand(value) {
  let n = Math.floor(value);
  const parts = [];

  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }

  if (n >= 20) {
    const tens = TENS[Math.floor(n / 10)];
    const ones = ONES[n % 10];

    parts.push(ones ? `${tens} ${ones}` : tens);
  } else if (n > 0) {
    parts.push(ONES[n]);
  }

  return parts.join(" ");
}

function numberToIndianWords(value) {
  let n = Math.floor(Math.abs(value));

  if (!n) return "Zero";

  const result = [];

  for (const [divisor, label] of [
    [10000000, "Crore"],
    [100000, "Lakh"],
    [1000, "Thousand"]
  ]) {
    if (n >= divisor) {
      const count = Math.floor(n / divisor);

      result.push(
        `${numberToIndianWords(count)} ${label}`
      );

      n %= divisor;
    }
  }

  if (n > 0) result.push(wordsBelowThousand(n));

  return result.join(" ");
}

function amountInWords(value) {
  const totalPaise = Math.round(
    Math.max(0, num(value)) * 100
  );

  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;

  return (
    `Rupees ${numberToIndianWords(rupees)}` +
    (paise
      ? ` and ${numberToIndianWords(paise)} Paise`
      : "") +
    " Only"
  );
}


// ============================================================
// PAYSLIP DATA
// ============================================================

function getPayslipRows(calc) {
  return [
    {
      earning: "BASIC SALARY",
      amount: calc.basic,
      deduction: "EMPLOYEE EPF",
      deductionAmount: calc.pfDeduction
    },
    {
      earning: "HOUSE RENT ALLOWANCE",
      amount: calc.hra,
      deduction: "PROFESSIONAL TAX",
      deductionAmount: calc.ptDeduction
    },
    {
      earning: "CONVEYANCE & SPECIAL",
      amount:
        num(calc.conveyance) +
        num(calc.specialAllowance),
      deduction: "TDS",
      deductionAmount: calc.tdsDeduction
    },
    {
      earning: "BONUS",
      amount: calc.bonusAmount || 0,
      deduction: "LEAVE DEDUCTION (LOP)",
      deductionAmount: calc.lopDeduction
    },
    {
      earning: "OTHER ALLOWANCE",
      amount: 0,
      deduction: "",
      deductionAmount: null
    }
  ];
}

function getDetailRows(c) {
  return [
    ["Employee ID", c.id, "Date of Joining", c.joiningDate || c.doj],
    ["Employee Name", c.name, "Date of Birth", c.dob],
    ["Designation", c.role, "Gender", c.gender],
    ["Department", c.department, "Grade", c.grade],
    ["Bank Name", c.bankName, "Location", c.location],
    [
      "Bank Account",
      c.bankAccount
        ? `XXXX${String(c.bankAccount).slice(-4)}`
        : null,
      "PAN",
      c.pan
    ],
    ["PF Number", c.pfNumber, "UAN", c.uan],
    [
      "ESI Number",
      c.esiNumber || "Not Applicable",
      "Payment Mode",
      "Bank Transfer"
    ]
  ];
}


// ============================================================
// PAYSLIP PDF DOWNLOAD
// ============================================================

function downloadPayslipPDF(
  calc,
  cycle = DEFAULT_CYCLE,
  draft = false
) {
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4"
  });

  const left = 12;
  const right = 198;
  const width = right - left;

  const drawText = (
    text,
    x,
    y,
    size = 8,
    bold = false,
    align = "left"
  ) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(25, 35, 45);

    pdf.text(String(text), x, y, { align });
  };

  const line = (x1, y1, x2, y2) => {
    pdf.setDrawColor(70, 80, 90);
    pdf.setLineWidth(0.25);
    pdf.line(x1, y1, x2, y2);
  };

  pdf.setDrawColor(65, 75, 85);
  pdf.setLineWidth(0.45);
  pdf.rect(left, 10, width, 269);

  pdf.addImage("data:image/png;base64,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", "PNG", 16, 15.82, 42, 9.36);

  drawText(COMPANY.name, (left + right) / 2, 19, 11, true, "center");

  drawText(
    COMPANY.singleLineAddress,
    (left + right) / 2,
    24,
    6.8,
    false,
    "center"
  );

  line(left, 31, right, 31);

  drawText(
    `${draft ? "DRAFT " : ""}EMPLOYEE PAYSLIP - ${cycle.toUpperCase()}`,
    105,
    37,
    10,
    true,
    "center"
  );

  line(left, 41, right, 41);

  const employeeRows = getDetailRows(calc);
  const colX = [12, 44, 105, 137, 198];

  let y = 41;
  const rowHeight = 8;

  employeeRows.forEach((row) => {
    line(left, y + rowHeight, right, y + rowHeight);

    for (let i = 1; i < colX.length - 1; i++) {
      line(colX[i], y, colX[i], y + rowHeight);
    }

    drawText(row[0], colX[0] + 2, y + 5.2, 7, true);
    drawText(clean(row[1]), colX[1] + 2, y + 5.2, 7);

    drawText(row[2], colX[2] + 2, y + 5.2, 7, true);
    drawText(clean(row[3]), colX[3] + 2, y + 5.2, 7);

    y += rowHeight;
  });

  const std = POLICY.lopDivisor;
  const lop = num(calc.lopDays);

  pdf.setFillColor(231, 241, 243);
  pdf.rect(left, y, width, 9, "F");

  drawText(
    `Standard Days: ${std}     Payable Days: ${std - lop}     LOP Days: ${lop}     Arrear Days: 0`,
    105,
    y + 5.8,
    8,
    true,
    "center"
  );

  y += 9;

  line(left, y, right, y);

  const x = [12, 61, 85, 109, 126, 150, 178, 198];

  pdf.setFillColor(220, 236, 238);
  pdf.rect(left, y, width, 11, "F");

  const headers = [
    "EARNINGS",
    "MONTHLY",
    "CURRENT",
    "ARREAR",
    "TOTAL",
    "DEDUCTIONS",
    "TOTAL"
  ];

  headers.forEach((header, i) => {
    drawText(
      header,
      (x[i] + x[i + 1]) / 2,
      y + 6.8,
      6.5,
      true,
      "center"
    );
  });

  for (let i = 1; i < x.length - 1; i++) {
    line(x[i], y, x[i], y + 11);
  }

  y += 11;

  line(left, y, right, y);

  getPayslipRows(calc).forEach((row) => {
    const values = [
      row.earning,
      pdfMoney(row.amount),
      pdfMoney(row.amount),
      pdfMoney(0),
      pdfMoney(row.amount),
      row.deduction || "-",
      row.deductionAmount === null
        ? "-"
        : pdfMoney(row.deductionAmount)
    ];

    values.forEach((value, i) => {
      const label = i === 0 || i === 5;

      drawText(
        value,
        label ? x[i] + 1.5 : x[i + 1] - 1.5,
        y + 6.2,
        6.1, label, label ? "left" : "right"
      );
    });

    for (let i = 1; i < x.length - 1; i++) {
      line(x[i], y, x[i], y + 10);
    }

    y += 10;
    line(left, y, right, y);
  });

  pdf.setFillColor(232, 242, 241);
  pdf.rect(left, y, width, 11, "F");

  const totals = [
    "GROSS EARNINGS",
    pdfMoney(calc.grossSalary),
    pdfMoney(calc.grossSalary),
    pdfMoney(0),
    pdfMoney(calc.grossSalary),
    "TOTAL DEDUCTIONS",
    pdfMoney(calc.deductions)
  ];

  totals.forEach((value, i) => {
    const label = i === 0 || i === 5;

    drawText(
      value,
      label ? x[i] + 1.5 : x[i + 1] - 1.5,
      y + 6.8,
      6,
      true,
      label ? "left" : "right"
    );
  });

  for (let i = 1; i < x.length - 1; i++) {
    line(x[i], y, x[i], y + 11);
  }

  y += 11;

  line(left, y, right, y);

  pdf.setFillColor(218, 239, 232);
  pdf.rect(left, y, width, 12, "F");

  drawText("NET PAY", 18, y + 7.8, 10, true);

  drawText(
    pdfMoney(calc.netPayable),
    192,
    y + 7.8,
    10,
    true,
    "right"
  );

  y += 12;

  line(left, y, right, y);

  drawText("AMOUNT IN WORDS:", 17, y + 6, 8, true);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.5);

  pdf.text(
    amountInWords(calc.netPayable),
    17,
    y + 11,
    { maxWidth: 175 }
  );

  y += 16;

  {
    pdf.setFont("courier", "italic");
    pdf.setFontSize(16);
    pdf.setTextColor(15, 23, 42);

    pdf.text(
      COMPANY.signatory,
      165,
      y + 2,
      { align: "center" }
    );

    line(140, y + 7, 190, y + 7);

    drawText(
      "Authorized Signatory",
      165, y + 12, 8, true, "center"
    );

    drawText(
      COMPANY.name,
      165, y + 17, 7, false, "center"
    );

    
  }


  const safeId = String(calc.id || "Employee")
    .replace(/[^a-zA-Z0-9_-]/g, "_");

  pdf.save(
    `${draft ? "Draft_" : ""}Payslip_${safeId}_${cycle.replace(/\s+/g, "_")}.pdf`
  );
}


// ============================================================
// PAYROLL CSV DOWNLOAD
// ============================================================

function downloadPayrollCSV(rows, cycle) {
  const escapeCell = (value) => {
    let text = String(value ?? "");

    if (/^[=+\-@\t\r]/.test(text)) {
      text = `'${text}`;
    }

    return `"${text.replace(/"/g, '""')}"`;
  };

  const headers = [
    "Employee ID",
    "Employee Name",
    "Department",
    "Grade",
    "Basic",
    "Bonus",
    "Gross Salary",
    "Deductions",
    "Net Payable",
    "Payroll Cycle"
  ];

  const records = rows.map((row) => [
    row.id,
    row.name,
    row.department,
    row.grade,
    num(row.basic),
    num(row.bonusAmount),
    num(row.grossSalary),
    num(row.deductions),
    num(row.netPayable),
    cycle
  ]);

  const csv = [headers, ...records]
    .map((row) => row.map(escapeCell).join(","))
    .join("\r\n");

  const blob = new Blob(
    ["\uFEFF", csv],
    { type: "text/csv;charset=utf-8;" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `Payroll_${cycle.replace(/\s+/g, "_")}.csv`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


// ============================================================
// SALARY CALCULATIONS — EXISTING POLICY
// ============================================================

function locationParams(location = "") {
  const l = String(location).toLowerCase();

  if (
    l.includes("bengaluru") ||
    l.includes("bangalore") ||
    l.includes("mumbai")
  ) {
    return {
      multiplier: 1.12,
      hraPercent: 0.5
    };
  }

  if (
    l.includes("hyderabad") ||
    l.includes("pune") ||
    l.includes("chennai") ||
    l.includes("delhi")
  ) {
    return {
      multiplier: 1,
      hraPercent: 0.5
    };
  }

  return {
    multiplier: 0.92,
    hraPercent: 0.4
  };
}

function calculateMatrixStructure({
  role = "Software Engineer",
  department = "Engineering",
  location = "Hyderabad",
  experience = 0
}) {
  const exp = Math.max(0, Number(experience) || 0);

  let grade = "L1";
  let baseAnnual = 450000;

  const roleLower = String(role).toLowerCase();
  const deptLower = String(department).toLowerCase();

  if (
    roleLower.includes("bda") ||
    roleLower.includes("bde")
  ) {
    if (exp === 0) {
      grade = "L1";
      baseAnnual = 380000;
    } else if (exp <= 2) {
      grade = "L2";
      baseAnnual = 550000;
    } else if (exp <= 5) {
      grade = "L3";
      baseAnnual = 820000;
    } else {
      grade = "L4";
      baseAnnual = 1200000;
    }
  } else if (roleLower.includes("telecaller")) {
    if (exp === 0) {
      grade = "L1";
      baseAnnual = 280000;
    } else if (exp <= 2) {
      grade = "L2";
      baseAnnual = 380000;
    } else if (exp <= 5) {
      grade = "L3";
      baseAnnual = 500000;
    } else {
      grade = "L4";
      baseAnnual = 700000;
    }
  } else if (
    deptLower.includes("engineering") ||
    roleLower.includes("developer") ||
    roleLower.includes("engineer")
  ) {
    if (exp === 0) {
      grade = "L1";
      baseAnnual = 450000;
    } else if (exp <= 2) {
      grade = "L2";
      baseAnnual = 650000;
    } else if (exp <= 5) {
      grade = "L3";
      baseAnnual = 1050000;
    } else {
      grade = "L4";
      baseAnnual = 1600000;
    }
  } else if (
    deptLower.includes("product") ||
    deptLower.includes("design")
  ) {
    if (exp === 0) {
      grade = "L1";
      baseAnnual = 420000;
    } else if (exp <= 2) {
      grade = "L2";
      baseAnnual = 600000;
    } else if (exp <= 5) {
      grade = "L3";
      baseAnnual = 950000;
    } else {
      grade = "L4";
      baseAnnual = 1450000;
    }
  } else {
    if (exp === 0) {
      grade = "L1";
      baseAnnual = 360000;
    } else if (exp <= 2) {
      grade = "L2";
      baseAnnual = 500000;
    } else if (exp <= 5) {
      grade = "L3";
      baseAnnual = 780000;
    } else {
      grade = "L4";
      baseAnnual = 1150000;
    }
  }

  const { multiplier, hraPercent } =
    locationParams(location);

  const annualCTC =
    Math.round((baseAnnual * multiplier) / 1000) * 1000;

  return {
    grade,
    ...computeStructure(annualCTC, {
      hraPercentOfBasic: hraPercent
    })
  };
}

function buildStructure(form) {
  const matrix = calculateMatrixStructure(form);

  if (form.manualLpa) {
    const { hraPercent } =
      locationParams(form.location);

    return {
      grade: matrix.grade,

      ...computeStructure(lpaToCTC(form.lpa), {
        hraPercentOfBasic: hraPercent
      })
    };
  }

  return {
    ...matrix,
    lpa: String(matrix.annualCTC / 100000)
  };
}

function newForm() {
  const base = {
    name: "",
    email: "",
    role: "Software Engineer",
    department: "Engineering",
    location: "Hyderabad",
    experience: 0,
    pfApplicable: true,
    ptApplicable: true,
    isConfirmed: false,
    manualLpa: false,
    lpa: ""
  };

  return {
    ...base,
    ...buildStructure(base)
  };
}


// ============================================================
// REUSABLE UI COMPONENTS
// ============================================================

function MetricCard({
  label,
  value,
  description,
  icon,
  tone = "accent",
  onClick,
  selected = false
}) {
  const tones = {
    accent: "bg-accent/10 text-accent border-accent/20",
    good: "bg-good/10 text-good border-good/20",
    warn: "bg-warn/10 text-warn border-warn/20",
    bad: "bg-bad/10 text-bad border-bad/20"
  };

  const Element = onClick ? "button" : "div";

  return (
    <Element
      {...(onClick
        ? {
            type: "button",
            onClick,
            "aria-pressed": selected
          }
        : {})}
      className={`
        ${CARD}
        p-4 text-left w-full
        transition-all
        ${selected ? "ring-1 ring-accent border-accent" : ""}
        ${onClick
          ? "cursor-pointer hover:border-accent/60"
          : ""}
      `}
    >
      <div className="flex items-start gap-3.5">

        <div className={`
          w-11 h-11 rounded-xl border shrink-0
          flex items-center justify-center
          ${tones[tone] || tones.accent}
        `}>
          <Icon name={icon} className="w-5 h-5" />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-muted">
            {label}
          </p>

          <div className="
            font-display font-bold text-xl
            xl:text-2xl text-ink mt-1.5
            break-words
          ">
            {value}
          </div>

          <p className="text-[11px] text-muted mt-1">
            {description}
          </p>
        </div>

      </div>
    </Element>
  );
}

function StatusBadge({ label, tone = "neutral", icon }) {
  const styles = {
    good: "bg-good/10 text-good border-good/30",
    warn: "bg-warn/10 text-warn border-warn/30",
    bad: "bg-bad/10 text-bad border-bad/30",
    accent: "bg-accent/10 text-accent border-accent/30",
    neutral: "bg-surface2 text-muted border-line"
  };

  return (
    <span className={`
      inline-flex items-center gap-1.5
      px-2.5 py-1 rounded-full border
      whitespace-nowrap text-[10px] font-semibold
      ${styles[tone] || styles.neutral}
    `}>
      {icon && (
        <Icon name={icon} className="w-3 h-3" />
      )}

      {label}
    </span>
  );
}

function EmployeeCell({ employee, showEmail = true }) {
  return (
    <div className="flex items-center gap-3 min-w-[170px]">

      <div className="
        w-9 h-9 rounded-full
        bg-accent/10 border border-accent/20
        text-accent font-bold text-xs
        flex items-center justify-center shrink-0
      ">
        {initials(employee.name)}
      </div>

      <div className="min-w-0">
        <p className="text-sm text-ink font-semibold">
          {employee.name || "Unnamed Employee"}
        </p>

        <p className="text-[11px] text-muted mt-0.5">
          {showEmail
            ? employee.email || employee.id
            : employee.id}
        </p>
      </div>

    </div>
  );
}

function SearchField({ value, onChange, placeholder }) {
  return (
    <div className="relative min-w-0 flex-1">
      <Icon
        name="search"
        className="
          absolute left-3 top-1/2
          -translate-y-1/2
          text-muted w-4 h-4 pointer-events-none
        "
      />

      <input
        type="search"
        value={value}
        onChange={(event) =>
          onChange(event.target.value)
        }
        placeholder={placeholder}
        className={`${INPUT} pl-9`}
      />
    </div>
  );
}

function FilterSelect({
  value,
  onChange,
  options,
  label,
  allLabel
}) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      {label && (
        <span className="text-[10px] font-semibold text-muted">
          {label}
        </span>
      )}

      <select
        value={value}
        onChange={(event) =>
          onChange(event.target.value)
        }
        aria-label={label || allLabel}
        className={`${INPUT} cursor-pointer`}
      >
        {allLabel && (
          <option value="">{allLabel}</option>
        )}

        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function PanelHeader({
  title,
  description,
  icon,
  actions
}) {
  return (
    <div className="
      px-5 py-4 border-b border-line
      flex flex-col lg:flex-row
      lg:items-center justify-between gap-3
    ">

      <div className="flex items-center gap-3 min-w-0">

        <div className="
          w-10 h-10 rounded-xl shrink-0
          bg-accent/10 border border-accent/20
          text-accent flex items-center justify-center
        ">
          <Icon name={icon} className="w-5 h-5" />
        </div>

        <div className="min-w-0">
          <h2 className="
            font-display font-bold
            text-base text-ink
          ">
            {title}
          </h2>

          <p className="text-xs text-muted mt-1">
            {description}
          </p>
        </div>

      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2">
          {actions}
        </div>
      )}

    </div>
  );
}

function EmptyTable({ colSpan, message }) {
  return (
    <tr>
      <td colSpan={colSpan} className="py-14 px-4 text-center">

        <div className="flex flex-col items-center gap-3">

          <div className="
            w-12 h-12 rounded-2xl
            bg-surface2 border border-line
            flex items-center justify-center
            text-muted
          ">
            <Icon name="file-text" className="w-6 h-6" />
          </div>

          <p className="text-sm font-semibold text-ink">
            No records found
          </p>

          <p className="text-xs text-muted max-w-sm">
            {message}
          </p>

        </div>

      </td>
    </tr>
  );
}

function usePagination(rows, resetKey = "") {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setPage(1);
  }, [resetKey, pageSize]);

  const pageCount = Math.max(
    1,
    Math.ceil(rows.length / pageSize)
  );

  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * pageSize;

  return {
    page: currentPage,
    pageSize,
    pageCount,
    setPage,
    setPageSize,
    total: rows.length,
    start,
    end: Math.min(start + pageSize, rows.length),
    rows: rows.slice(start, start + pageSize)
  };
}

function Pagination({ pagination }) {
  const {
    page,
    pageSize,
    pageCount,
    setPage,
    setPageSize,
    total,
    start,
    end
  } = pagination;

  const pageNumbers = Array.from(
    { length: pageCount },
    (_, i) => i + 1
  ).filter((number) =>
    number === 1 ||
    number === pageCount ||
    Math.abs(number - page) <= 1
  );

  return (
    <div className="
      flex flex-col sm:flex-row sm:items-center
      justify-between gap-3
      px-5 py-3.5 border-t border-line
    ">

      <p className="text-xs text-muted">
        Showing{" "}
        <span className="font-semibold text-ink">
          {total ? start + 1 : 0}–{end}
        </span>{" "}
        of{" "}
        <span className="font-semibold text-ink">
          {total}
        </span>{" "}
        records
      </p>

      <div className="flex flex-wrap items-center gap-2">

        <span className="text-xs text-muted">
          Rows per page:
        </span>

        <select
          value={pageSize}
          onChange={(e) =>
            setPageSize(Number(e.target.value))
          }
          className="
            bg-surface2 border border-line
            rounded-lg px-2.5 py-1.5
            text-xs text-ink cursor-pointer
          "
          aria-label="Rows per page"
        >
          {[5, 10, 20, 50].map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={page === 1}
          onClick={() => setPage(1)}
          className={SECONDARY}
          aria-label="First page"
        >
          «
        </button>

        <button
          type="button"
          disabled={page === 1}
          onClick={() =>
            setPage(Math.max(1, page - 1))
          }
          className={SECONDARY}
          aria-label="Previous page"
        >
          ‹
        </button>

        {pageNumbers.map((number, index) => (
          <React.Fragment key={number}>

            {index > 0 &&
              number - pageNumbers[index - 1] > 1 && (
                <span className="text-muted text-xs">…</span>
              )}

            <button
              type="button"
              onClick={() => setPage(number)}
              aria-current={page === number ? "page" : undefined}
              className={`
                min-w-[32px] h-8 rounded-lg
                text-xs font-bold border transition
                ${
                  page === number
                    ? "bg-accent text-on-accent border-accent"
                    : "bg-surface2 text-ink border-line hover:border-accent"
                }
              `}
            >
              {number}
            </button>

          </React.Fragment>
        ))}

        <button
          type="button"
          disabled={page === pageCount}
          onClick={() =>
            setPage(Math.min(pageCount, page + 1))
          }
          className={SECONDARY}
          aria-label="Next page"
        >
          ›
        </button>

        <button
          type="button"
          disabled={page === pageCount}
          onClick={() => setPage(pageCount)}
          className={SECONDARY}
          aria-label="Last page"
        >
          »
        </button>

      </div>

    </div>
  );
}

function Modal({
  title,
  subtitle,
  onClose,
  children,
  wide = false
}) {
  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKey);

    return () =>
      window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div className="
      fixed inset-0 z-[9999]
      bg-black/50
      flex items-center justify-center p-4
    ">

      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`
          bg-surface text-ink
          border border-line rounded-2xl
          shadow-2xl w-full
          max-h-[92vh] overflow-y-auto
          ${wide ? "max-w-[1120px]" : "max-w-2xl"}
        `}
      >

        <div className="
          sticky top-0 z-10 bg-surface
          px-5 py-4 border-b border-line
          flex items-center justify-between gap-3
        ">

          <div className="min-w-0">
            <h2 className="font-display font-bold text-base text-ink">
              {title}
            </h2>

            {subtitle && (
              <p className="text-xs text-muted mt-1">
                {subtitle}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className={`
              ${SECONDARY}
              w-9 h-9 px-0 shrink-0
            `}
          >
            <Icon name="x" className="w-4 h-4" />
          </button>

        </div>

        {children}

      </section>

    </div>
  );
}


// ============================================================
// MAIN PAYROLL MODULE
// ============================================================

export const PayrollView = ({
  currentUser,
  salaryUnlocked,
  setSalaryUnlocked,
  onTriggerToast
}) => {
  const companyId = currentUser?.companyId || "NEX-IND";

  const [activePayrollTab, setActivePayrollTab] =
    useState("structures");

  const [selectedCycle, setSelectedCycle] =
    useState(DEFAULT_CYCLE);

  const [payslipSubTab, setPayslipSubTab] =
    useState("employee");

  const [previewPayslipData, setPreviewPayslipData] =
    useState(null);

  const [generatePayslipOpen, setGeneratePayslipOpen] = useState(false);
  const [generateEmployeeId, setGenerateEmployeeId] = useState("");

  // Salary structure filters

  const [structureSearch, setStructureSearch] =
    useState("");

  const [gradeFilter, setGradeFilter] =
    useState("");

  const [departmentFilter, setDepartmentFilter] =
    useState("");

  const [locationFilter, setLocationFilter] =
    useState("");

  const [structureStatus, setStructureStatus] =
    useState("");

  // Payroll run filters

  const [runSearch, setRunSearch] =
    useState("");

  const [runDepartment, setRunDepartment] =
    useState("");

  const [historyStatus, setHistoryStatus] =
    useState("");

  // Payslip filters

  const [payslipSearch, setPayslipSearch] =
    useState("");

  const [payslipDepartment, setPayslipDepartment] =
    useState("");

  // Benefits and bonus subscriptions

  const [activeSelection, setActiveSelection] =
    useState(() =>
      getSavedBenefitsSelection(companyId)
    );

  const [
    activeBonusEmployeeCount,
    setActiveBonusEmployeeCount
  ] = useState(() =>
    getActiveBonusEmployeesCountForCycle(DEFAULT_CYCLE)
  );

  // Existing storage & Lifecycle statuses (seeded with September 2026 dummy data)

  const [runSnapshots, setRunSnapshots] =
    useState(() => {
      const saved = readStorage(SNAPSHOT_KEY, {});
      if (!saved["September 2026"]) {
        return {
          ...saved,
          "September 2026": SEPTEMBER_2026_DUMMY_SNAPSHOT
        };
      }
      return saved;
    });

  const [cycleStatuses, setCycleStatuses] =
    useState(() => readStorage(CYCLE_STATUS_KEY, {}));

  useEffect(() => {
    const token = getStoredToken();
    if (!token || token.startsWith("hrms-test-only:")) return;
    let active = true;
    Promise.all([
      apiClient.get("/v1/payroll/runs").catch(() => null),
      apiClient.get("/v1/payroll/payslips").catch(() => null),
    ]).then(([runsRes, slipsRes]) => {
      if (!active) return;
      const runs = Array.isArray(runsRes?.data) ? runsRes.data : [];
      const slips = Array.isArray(slipsRes?.data) ? slipsRes.data : [];
      if (runs.length) {
        setCycleStatuses((prev) => {
          const next = { ...prev };
          for (const r of runs) {
            if (r.payPeriod && r.status && !next[r.payPeriod]) {
              next[r.payPeriod] = r.status;
            }
          }
          return next;
        });
      }
      if (slips.length) {
        setRunSnapshots((prev) => {
          const next = { ...prev };
          for (const s of slips) {
            if (s.payPeriod && s.employeeId) {
              if (!next[s.payPeriod]) next[s.payPeriod] = {};
              next[s.payPeriod][s.employeeId] = {
                ...(next[s.payPeriod][s.employeeId] || {}),
                ...(s.breakdown || {}),
                id: s.employeeId,
                name: s.employeeName || s.employeeId,
                grossSalary: s.grossSalary,
                totalDeductions: s.totalDeductions,
                netSalary: s.netSalary,
                status: s.status || "Paid",
              };
            }
          }
          return next;
        });
      }
    });
    return () => { active = false; };
  }, []);

  const [employeeMatrices, setEmployeeMatrices] =
    useState(() => readStorage(STORAGE_KEY, {}));

  const [onboardingStructures, setOnboardingStructures] =
    useState(() => {
      const saved = readStorage(ONBOARDING_SALARY_KEY, []);

      return Array.isArray(saved) ? saved : [];
    });

  const [customBonuses, setCustomBonuses] =
    useState(() => readStorage(BONUS_STORAGE_KEY, {}));

  // Modal states

  const [bonusModalEmp, setBonusModalEmp] =
    useState(null);

  const [bonusForm, setBonusForm] =
    useState({
      amount: "",
      reason: ""
    });

  const [
    isStructureModalOpen,
    setIsStructureModalOpen
  ] = useState(false);

  const [editingTargetId, setEditingTargetId] =
    useState(null);

  const [structureForm, setStructureForm] =
    useState(newForm);

  const [
    isConfirmStructureModalOpen,
    setIsConfirmStructureModalOpen
  ] = useState(false);

  const [
    lockConfirmation,
    setLockConfirmation
  ] = useState(false);


// ============================================================
// STORAGE SYNCHRONIZATION
// ============================================================

  useEffect(() => {
    writeStorage(STORAGE_KEY, employeeMatrices);
  }, [employeeMatrices]);

  useEffect(() => {
    writeStorage(
      ONBOARDING_SALARY_KEY,
      onboardingStructures
    );
  }, [onboardingStructures]);

  useEffect(() => {
    writeStorage(SNAPSHOT_KEY, runSnapshots);
  }, [runSnapshots]);

  useEffect(() => {
    writeStorage(CYCLE_STATUS_KEY, cycleStatuses);
  }, [cycleStatuses]);

  useEffect(() => {
    writeStorage(BONUS_STORAGE_KEY, customBonuses);
  }, [customBonuses]);

  useEffect(() => {
    setActiveSelection(
      getSavedBenefitsSelection(companyId)
    );

    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      apiClient
        .get("/v1/benefits?companyId=" + encodeURIComponent(companyId))
        .then((res) => {
          if (Array.isArray(res?.activeKeys) && res.activeKeys.length) {
            setActiveSelection(Array.from(new Set(["basic_salary", ...res.activeKeys])));
          }
        })
        .catch(() => {});
    }

    const unsubscribe = subscribeBenefits(
      (newSelection) => {
        setActiveSelection([...newSelection]);
      }
    );

    return unsubscribe;
  }, [companyId]);

  useEffect(() => {
    const refresh = () =>
      setActiveBonusEmployeeCount(
        getActiveBonusEmployeesCountForCycle(selectedCycle)
      );

    refresh();

    return subscribeBonuses(refresh);
  }, [selectedCycle]);

  useEffect(() => {
    if (!salaryUnlocked) {
      setPreviewPayslipData(null);
      setGeneratePayslipOpen(false);
      setGenerateEmployeeId("");
    }
  }, [salaryUnlocked]);


// ============================================================
// PAYROLL CYCLES AND EMPLOYEE LIST
// ============================================================

  const availableCycles = useMemo(() => {
    return [...new Set([
      "November 2026",
      "October 2026",
      "September 2026",
      ...Object.keys(runSnapshots)
    ])].sort(
      (a, b) => cycleSortValue(b) - cycleSortValue(a)
    );
  }, [runSnapshots]);

  const currentCycleStatus =
    cycleStatuses[selectedCycle] ||
    (runSnapshots[selectedCycle] && selectedCycle !== "September 2026"
      ? CYCLE_STATUSES.LOCKED
      : CYCLE_STATUSES.DRAFT);

  const isLockedCycle =
    currentCycleStatus === CYCLE_STATUSES.LOCKED ||
    currentCycleStatus === CYCLE_STATUSES.PAID;

  const mask = (value) =>
    salaryUnlocked
      ? formatCurrency(num(value))
      : "₹ ••••••";

  const allEmployeesList = useMemo(() => {
    const existingEmails = new Set(
      employeeData
        .map((employee) => normalize(employee.email))
        .filter(Boolean)
    );

    const newEmployees = onboardingStructures
      .filter(
        (item) =>
          !existingEmails.has(normalize(item.email))
      )
      .map((item) => ({
        id: item.empId || `ONB-${item.id}`,
        name: item.name,
        email: item.email,
        dept: item.department,
        role: item.role,
        location: item.location,
        experience: item.experience,
        isOnboarding: true,
        isConfirmed: item.isConfirmed
      }));

    return [...newEmployees, ...employeeData];
  }, [onboardingStructures]);


// ============================================================
// EXISTING PAYROLL COMPUTATION
// ============================================================

  const getComputedPayroll = useCallback((emp) => {
    const baseCalc =
      calculatePayrollForEmployee(emp, activeSelection);

    const emailKey = normalize(emp.email);
    const nameKey = normalize(emp.name);

    const saved =
      employeeMatrices[emp.id] ||
      (
        emailKey &&
        onboardingStructures.find(
          (item) => normalize(item.email) === emailKey
        )
      );

    const isExcluded =
      nameKey === "lokesh" ||
      nameKey.includes("vinay");

    const dummyPreset = !isExcluded
      ? (
          OTHER_EMPLOYEES_DUMMY_CTC[nameKey] ||
          {
            annualCTC: 500000,
            grade: "L1"
          }
        )
      : null;

    const dummyComputed = dummyPreset
      ? {
          grade: dummyPreset.grade,

          ...computeStructure(dummyPreset.annualCTC, {
            hraPercentOfBasic: 0.5
          }),

          isConfirmed: false
        }
      : null;

    const profile = saved || {
      name: emp.name,

      email:
        emp.email ||
        `${String(emp.id).toLowerCase()}@technomold.com`,

      role: emp.role || "Software Engineer",

      department:
        emp.dept ||
        emp.department ||
        "Engineering",

      location: emp.location || "Hyderabad",
      experience: emp.experience ?? 0,
      pfApplicable: true,
      ptApplicable: true,
      isConfirmed: false,

      ...(
        dummyComputed ||
        calculateMatrixStructure({
          role: emp.role || "Software Engineer",
          department:
            emp.dept ||
            emp.department ||
            "Engineering",
          location: emp.location || "Hyderabad",
          experience: emp.experience ?? 0
        })
      )
    };

    const derived = computeStructure(
      Number(profile.annualCTC) || 0
    );

    const structure = {
      ...derived,
      basic: num(profile.basic),
      hra: num(profile.hra),
      conveyance: num(profile.conveyance),
      specialAllowance: num(profile.specialAllowance)
    };

    structure.grossMonthly =
      structure.basic +
      structure.hra +
      structure.conveyance +
      structure.specialAllowance;

    const extraBonusObject =
      customBonuses[selectedCycle]?.[emp.id];

    const extraBonus =
      num(extraBonusObject?.amount);

    const bonusAmount =
      num(baseCalc.bonusAmount) + extraBonus;

    const bonusReason =
      extraBonusObject?.reason ||
      baseCalc.bonusReason ||
      "";

    // LOP calculation with proper fallback
    const lopDays =
      num(emp.lopDays || baseCalc.lopDays || 0);

    const pay = computeMonthlyPayroll(structure, {
      lopDays,
      bonus: bonusAmount,
      pfApplicable: profile.pfApplicable ?? true,
      ptApplicable: profile.ptApplicable ?? true,
      pfOnActual: profile.pfOnActual ?? false
    });

    return {
      ...emp,
      ...baseCalc,
      ...profile,
      ...structure,
      ...pay,

      id: emp.id,
      bonusAmount,
      bonusReason,
      lopDays,

      allowances:
        pay.grossSalary - structure.basic,

      isOnboarding: Boolean(
        emp.isOnboarding ||
        (
          emailKey &&
          onboardingStructures.find(
            (item) =>
              normalize(item.email) === emailKey
          )
        )
      )
    };
  }, [
    activeSelection,
    employeeMatrices,
    onboardingStructures,
    activeBonusEmployeeCount,
    customBonuses,
    selectedCycle
  ]);


// ============================================================
// STRUCTURES, PAYROLL AND SUMMARY DATA
// ============================================================

  const structureRows = useMemo(() => {
    return allEmployeesList.map(
      getComputedPayroll
    );
  }, [allEmployeesList, getComputedPayroll]);

  const lockedCount = structureRows.filter(
    (row) => row.isConfirmed
  ).length;

  const pendingCount =
    structureRows.length - lockedCount;

  const payrollRows = useMemo(() => {
    if (runSnapshots[selectedCycle]) {
      return Object.values(
        runSnapshots[selectedCycle] || {}
      );
    }

    return structureRows;
  }, [
    runSnapshots,
    selectedCycle,
    structureRows
  ]);

  const generateEmployee = payrollRows.find(
    (row) => String(row.id) === generateEmployeeId
  );

  const totals = useMemo(
    () => payrollTotals(payrollRows),
    [payrollRows]
  );

  const completedRunCount =
    Object.values(cycleStatuses).filter(
      (s) => s === CYCLE_STATUSES.LOCKED || s === CYCLE_STATUSES.PAID
    ).length;

  const runHistory = useMemo(() => {
    return availableCycles.map((cycle) => {
      const snapshot = runSnapshots[cycle];
      const status =
        cycleStatuses[cycle] ||
        (snapshot && cycle !== "September 2026"
          ? CYCLE_STATUSES.LOCKED
          : CYCLE_STATUSES.DRAFT);

      const rows = snapshot
        ? Object.values(snapshot)
        : cycle === selectedCycle
          ? structureRows
          : [];

      return {
        cycle,
        id: `PR-${cycleCode(cycle)}`,
        status,
        employees:
          snapshot || cycle === selectedCycle
            ? rows.length
            : null,
        totals: payrollTotals(rows),
        completed: status === CYCLE_STATUSES.LOCKED || status === CYCLE_STATUSES.PAID,
        hasTotals:
          Boolean(snapshot) ||
          cycle === selectedCycle
      };
    });
  }, [
    availableCycles,
    runSnapshots,
    cycleStatuses,
    selectedCycle,
    structureRows
  ]);

  const filteredHistory = runHistory.filter((row) => {
    if (historyStatus === "completed") {
      return row.completed;
    }

    if (historyStatus === "pending") {
      return !row.completed;
    }

    return true;
  });


// ============================================================
// FILTER OPTIONS
// ============================================================

  const gradeOptions = useMemo(
    () => uniqueOptions(
      structureRows.map((row) => row.grade)
    ),
    [structureRows]
  );

  const departmentOptions = useMemo(
    () => uniqueOptions(
      structureRows.map((row) => row.department)
    ),
    [structureRows]
  );

  const locationOptions = useMemo(
    () => uniqueOptions(
      structureRows.map((row) => row.location)
    ),
    [structureRows]
  );

  const payrollDepartmentOptions = useMemo(
    () => uniqueOptions(
      payrollRows.map((row) => row.department)
    ),
    [payrollRows]
  );


// ============================================================
// FILTERED EMPLOYEE RECORDS
// ============================================================

  const filteredStructures = useMemo(() => {
    return structureRows.filter((row) => {
      return (
        employeeMatches(row, structureSearch) &&

        (
          !gradeFilter ||
          row.grade === gradeFilter
        ) &&

        (
          !departmentFilter ||
          row.department === departmentFilter
        ) &&

        (
          !locationFilter ||
          row.location === locationFilter
        ) &&

        (
          !structureStatus ||
          (
            structureStatus === "locked"
              ? row.isConfirmed
              : !row.isConfirmed
          )
        )
      );
    });
  }, [
    structureRows,
    structureSearch,
    gradeFilter,
    departmentFilter,
    locationFilter,
    structureStatus
  ]);

  const filteredRunRows = useMemo(() => {
    return payrollRows.filter((row) =>
      employeeMatches(row, runSearch) &&
      (
        !runDepartment ||
        row.department === runDepartment
      )
    );
  }, [payrollRows, runSearch, runDepartment]);

  const filteredPayslipRows = useMemo(() => {
    return payrollRows.filter((row) =>
      employeeMatches(row, payslipSearch) &&
      (
        !payslipDepartment ||
        row.department === payslipDepartment
      )
    );
  }, [
    payrollRows,
    payslipSearch,
    payslipDepartment
  ]);


// ============================================================
// MY PAYSLIPS — LOGGED-IN EMPLOYEE ONLY
// ============================================================

  const myPayslips = useMemo(() => {
    const userId = normalize(
      currentUser?.employeeId ||
      currentUser?.employee_id ||
      currentUser?.id
    );

    const userEmail = normalize(
      currentUser?.email ||
      currentUser?.officialEmail
    );

    if (!userId && !userEmail) return [];

    return Object.entries(runSnapshots)
      .sort(
        ([cycleA], [cycleB]) =>
          cycleSortValue(cycleB) -
          cycleSortValue(cycleA)
      )
      .flatMap(([cycle, snapshot]) => {
        const entries = Object.entries(snapshot || {});

        const match = entries.find(([id, record]) => {
          const recordId = normalize(
            record.employeeId ||
            record.employee_id ||
            record.id ||
            id
          );

          const recordEmail =
            normalize(record.email);

          if (userId && recordId === userId) {
            return (
              !userEmail ||
              !recordEmail ||
              recordEmail === userEmail
            );
          }

          return Boolean(
            userEmail &&
            recordEmail === userEmail
          );
        });

        if (!match) return [];

        return [{
          id: `PS-${match[0]}-${cycleCode(cycle)}`,
          cycle,
          calc: match[1]
        }];
      });
  }, [runSnapshots, currentUser]);


// ============================================================
// PAGINATION
// ============================================================

  const structurePagination = usePagination(
    filteredStructures,
    [
      structureSearch,
      gradeFilter,
      departmentFilter,
      locationFilter,
      structureStatus
    ].join("|")
  );

  const runPagination = usePagination(
    filteredRunRows,
    [
      selectedCycle,
      runSearch,
      runDepartment
    ].join("|")
  );

  const payslipPagination = usePagination(
    filteredPayslipRows,
    [
      selectedCycle,
      payslipSearch,
      payslipDepartment
    ].join("|")
  );

  const myPayslipPagination =
    usePagination(myPayslips);


// ============================================================
// ACTION HANDLERS
// ============================================================

  const resetStructureFilters = () => {
    setStructureSearch("");
    setGradeFilter("");
    setDepartmentFilter("");
    setLocationFilter("");
    setStructureStatus("");
  };

  const requireSalaryAccess = () => {
    if (!salaryUnlocked) {
      onTriggerToast?.(
        "Please unlock salaries to access confidential salary details."
      );

      return false;
    }

    return true;
  };

  const toggleSalaryVisibility = () => {
    const next = !salaryUnlocked;

    setSalaryUnlocked?.(next);

    onTriggerToast?.(
      next
        ? "Salary visibility enabled."
        : "Confidential salary fields hidden."
    );
  };

  const openBonusModal = (employee) => {
    if (!requireSalaryAccess()) return;

    if (isLockedCycle) {
      onTriggerToast?.(
        "This payroll cycle is locked. Bonuses cannot be modified."
      );

      return;
    }

    const existing =
      customBonuses[selectedCycle]?.[employee.id];

    setBonusModalEmp(employee);

    setBonusForm({
      amount: existing
        ? String(existing.amount)
        : "",

      reason: existing?.reason || ""
    });
  };

  const handleSaveBonus = (event) => {
    event.preventDefault();

    if (
      !bonusModalEmp ||
      !requireSalaryAccess() ||
      isLockedCycle
    ) return;

    const amount = Number(bonusForm.amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      onTriggerToast?.(
        "Please enter a valid bonus amount."
      );

      return;
    }

    if (!bonusForm.reason.trim()) {
      onTriggerToast?.(
        "Please enter the bonus reason."
      );

      return;
    }

    setCustomBonuses((previous) => ({
      ...previous,

      [selectedCycle]: {
        ...(previous[selectedCycle] || {}),

        [bonusModalEmp.id]: {
          amount,
          reason: bonusForm.reason.trim()
        }
      }
    }));

    onTriggerToast?.(
      `Bonus saved for ${bonusModalEmp.name}.`
    );

    setBonusModalEmp(null);

    setBonusForm({
      amount: "",
      reason: ""
    });
  };

  const openCreateStructureModal = () => {
    if (!requireSalaryAccess()) return;

    setEditingTargetId(null);
    setStructureForm(newForm());
    setIsStructureModalOpen(true);
  };

  const openEditStructureModal = (employee) => {
    if (!requireSalaryAccess()) return;

    const current = employee;

    setEditingTargetId(employee.id);

    setStructureForm({
      name: employee.name,
      email: current.email || "",
      role: current.role,
      department: current.department,
      location: current.location,
      experience: current.experience,
      grade: current.grade,

      annualCTC: current.annualCTC,
      monthlyCTC: current.monthlyCTC,

      basic: current.basic,
      hra: current.hra,
      conveyance: current.conveyance,
      specialAllowance: current.specialAllowance,

      grossMonthly: current.grossMonthly,
      employerPF: current.employerPF,
      gratuity: current.gratuity,
      insurance: current.insurance,

      lpa: String(current.annualCTC / 100000),

      manualLpa: true,

      pfApplicable:
        current.pfApplicable ?? true,

      ptApplicable:
        current.ptApplicable ?? true,

      pfOnActual:
        current.pfOnActual ?? false,

      isConfirmed:
        current.isConfirmed ?? false
    });

    setIsStructureModalOpen(true);
  };

  const handleFormFieldChange = (field, value) => {
    setStructureForm((previous) => {
      if (previous.isConfirmed) return previous;

      const updated = {
        ...previous,
        [field]: value
      };

      if ([
        "role",
        "department",
        "location",
        "experience"
      ].includes(field)) {
        return {
          ...updated,
          ...buildStructure(updated)
        };
      }

      return updated;
    });
  };

  const handleLpaChange = (value) => {
    setStructureForm((previous) => {
      if (previous.isConfirmed) return previous;

      const updated = {
        ...previous,
        lpa: value,
        manualLpa: true
      };

      return {
        ...updated,
        ...buildStructure(updated)
      };
    });
  };

  const handleSaveDraftStructure = (event) => {
    event.preventDefault();
    if (structureForm.isConfirmed || !requireSalaryAccess()) return;

    if (!structureForm.name.trim()) {
      onTriggerToast?.("Employee name is required.");
      return;
    }

    const recordId = editingTargetId || `ONB-${Date.now()}`;
    const payload = {
      ...structureForm,
      id: recordId,
      empId: recordId,
      name: structureForm.name.trim(),
      email: structureForm.email.trim(),
      isConfirmed: false,
      onboardingStatus: "Salary Structure Draft"
    };

    setEmployeeMatrices((prev) => ({ ...prev, [recordId]: payload }));
    onTriggerToast?.(`Salary structure draft saved for ${structureForm.name}.`);
    setIsStructureModalOpen(false);
  };

  const handleOpenConfirmDialog = (event) => {
    event.preventDefault();
    if (!requireSalaryAccess()) return;
    if (!structureForm.name.trim()) {
      onTriggerToast?.("Employee name is required.");
      return;
    }
    if (!(structureForm.annualCTC > 0)) {
      onTriggerToast?.("Enter a valid package before confirming.");
      return;
    }
    setIsStructureModalOpen(false);
    setIsConfirmStructureModalOpen(true);
  };

  const handleFinalConfirmStructure = () => {
    const recordId = editingTargetId || `ONB-${Date.now()}`;
    const payload = {
      ...structureForm,
      id: recordId,
      empId: recordId,
      name: structureForm.name.trim(),
      email: structureForm.email.trim(),
      isConfirmed: true,
      assignedAt: new Date().toISOString(),
      onboardingStatus: "Salary Structure Confirmed & Locked"
    };

    setEmployeeMatrices((prev) => ({ ...prev, [recordId]: payload }));
    setOnboardingStructures((prev) => [
      payload,
      ...prev.filter(
        (item) =>
          item.empId !== recordId &&
          normalize(item.email) !== normalize(structureForm.email)
      )
    ]);

    onTriggerToast?.(`Salary structure confirmed and locked for ${structureForm.name}.`);
    setIsConfirmStructureModalOpen(false);
  };

  // Lock Payroll Workflow
  const handleLockPayroll = async () => {
    if (!requireSalaryAccess() || !payrollRows.length) return;

    const snapshot = {};
    payrollRows.forEach((employee) => {
      snapshot[employee.id] = { ...employee };
    });

    setRunSnapshots((prev) => ({
      ...prev,
      [selectedCycle]: snapshot
    }));
    setCycleStatuses((prev) => ({
      ...prev,
      [selectedCycle]: CYCLE_STATUSES.LOCKED
    }));
    setLockConfirmation(false);

    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        const totalGross = payrollRows.reduce((s, r) => s + Number(r.grossSalary || 0), 0);
        const totalDed = payrollRows.reduce((s, r) => s + Number(r.totalDeductions || 0), 0);
        const totalNet = payrollRows.reduce((s, r) => s + Number(r.netSalary || 0), 0);
        const runRes = await apiClient.post("/v1/payroll/runs", {
          payPeriod: selectedCycle,
          status: CYCLE_STATUSES.LOCKED,
          employeeCount: payrollRows.length,
          totalGross,
          totalDeductions: totalDed,
          totalNet,
        });
        const runId = runRes?.id || null;
        await Promise.all(
          payrollRows.slice(0, 50).map((emp) =>
            apiClient.post("/v1/payroll/payslips", {
              payrollRunId: runId,
              employeeId: emp.id,
              employeeName: emp.name,
              payPeriod: selectedCycle,
              grossSalary: Number(emp.grossSalary || 0),
              totalDeductions: Number(emp.totalDeductions || 0),
              netSalary: Number(emp.netSalary || 0),
              status: CYCLE_STATUSES.LOCKED,
              breakdown: {
                basic: emp.basic,
                hra: emp.hra,
                allowances: emp.allowances,
                pf: emp.pf,
                pt: emp.pt,
                tds: emp.tds,
              },
            }).catch(() => {})
          )
        );
      } catch (err) {
        console.warn("Payroll run persistence warning:", err);
      }
    }

    onTriggerToast?.(`Payroll for ${selectedCycle} locked successfully.`);
  };

  const handleViewPayslip = (
    calc,
    cycle = selectedCycle,
    draft = !isLockedCycle
  ) => {
    if (!requireSalaryAccess()) return;

    setPreviewPayslipData({
      calc,
      cycle,
      draft
    });
  };

  const handleDownloadPayslip = (
    calc,
    cycle = selectedCycle,
    draft = !isLockedCycle
  ) => {
    if (!requireSalaryAccess()) return;

    try {
      downloadPayslipPDF(calc, cycle, draft);

      onTriggerToast?.(
        "Payslip downloaded successfully."
      );
    } catch (error) {
      console.error(error);

      onTriggerToast?.(
        "Unable to download the payslip."
      );
    }
  };

  const handleExportPayroll = (cycle = selectedCycle) => {
    if (!requireSalaryAccess()) return;

    const snapshot = runSnapshots[cycle];

    if (!snapshot) {
      onTriggerToast?.(
        "Lock this payroll cycle before exporting."
      );

      return;
    }

    downloadPayrollCSV(
      Object.values(snapshot),
      cycle
    );

    onTriggerToast?.(
      "Payroll report downloaded."
    );
  };

  const selectCycle = (cycle) => {
    setSelectedCycle(cycle);
    setRunDepartment("");
    setPayslipDepartment("");
    setLockConfirmation(false);
    setPreviewPayslipData(null);
    setBonusModalEmp(null);
  };


// ============================================================
// DISPLAY HELPERS
// ============================================================

  const tabs = [
    {
      id: "structures",
      label: "Salary Structures",
      icon: "layers"
    },
    {
      id: "runs",
      label: "Payroll Runs",
      icon: "play-circle"
    },
    {
      id: "payslips",
      label: "Payslips",
      icon: "file-text"
    }
  ];

  const f = structureForm;

  const breakupRows = [
    ["Basic", f.basic],
    ["HRA", f.hra],
    ["Conveyance", f.conveyance],
    ["Special Allowance", f.specialAllowance],
    ["Gross Monthly Salary", f.grossMonthly, true],
    ["Employer PF", f.employerPF],
    ["Gratuity Provision", f.gratuity],
    ["Insurance", f.insurance],
    ["Monthly CTC", f.monthlyCTC, true]
  ];

  const personalName =
    currentUser?.name ||
    currentUser?.fullName ||
    [
      currentUser?.firstName,
      currentUser?.lastName
    ].filter(Boolean).join(" ") ||
    "HR Employee";


// ============================================================
// MAIN UI
// ============================================================

  return (
    <div className="
      w-full min-w-0
      flex flex-col gap-4
      font-sans text-ink
    ">

      {/* ======================================================
          PAYROLL NAVIGATION
      ====================================================== */}

      <div className="
        flex flex-col xl:flex-row
        xl:items-center justify-between gap-3
      ">

        <div className="
          flex flex-wrap items-center gap-1
          bg-surface border border-line
          rounded-xl p-1 shadow-sm w-fit
        ">

          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() =>
                setActivePayrollTab(tab.id)
              }
              aria-pressed={activePayrollTab === tab.id}
              className={`
                flex items-center gap-2
                px-4 py-2.5 rounded-lg
                text-xs font-semibold
                cursor-pointer transition
                ${
                  activePayrollTab === tab.id
                    ? "bg-accent text-on-accent shadow-sm"
                    : "text-muted hover:bg-surface2 hover:text-ink"
                }
              `}
            >
              <Icon
                name={tab.icon}
                className="w-4 h-4"
              />

              {tab.label}
            </button>
          ))}

        </div>

        <div className="flex flex-wrap items-center gap-2">

          {activePayrollTab === "structures" && (
            <button
              type="button"
              onClick={openCreateStructureModal}
              className={PRIMARY}
            >
              <Icon name="plus" className="w-4 h-4" />
              Create Salary Structure
            </button>
          )}

          {activePayrollTab === "runs" && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isLockedCycle || !payrollRows.length}
                onClick={() => {
                  if (requireSalaryAccess()) {
                    setLockConfirmation(true);
                  }
                }}
                className={PRIMARY}
              >
                <Icon
                  name={isLockedCycle ? "check-circle" : "lock"}
                  className="w-4 h-4"
                />

                {isLockedCycle ? "Payroll Locked" : "Lock Payroll"}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={toggleSalaryVisibility}
            className={`
              ${SECONDARY}
              ${salaryUnlocked
                ? "text-accent border-accent/40"
                : ""}
            `}
          >
            <Icon
              name={salaryUnlocked ? "lock" : "eye"}
              className="w-4 h-4"
            />

            {salaryUnlocked
              ? "Hide Salaries"
              : "Unlock Salaries"}
          </button>

        </div>

      </div>

      {salaryUnlocked && (
        <RevealedBenefitsPanel
          currentUser={currentUser}
        />
      )}


      {/* ======================================================
          TAB 1 — SALARY STRUCTURES
      ====================================================== */}

      {activePayrollTab === "structures" && (
        <div className="flex flex-col gap-4">

          {/* KPI CARDS */}

          <div className="
            grid grid-cols-1 sm:grid-cols-2
            xl:grid-cols-4 gap-3
          ">

            <MetricCard
              label="Total Employees"
              value={allEmployeesList.length}
              description="Employee salary records"
              icon="users"
              onClick={resetStructureFilters}
            />

            <MetricCard
              label="Salary Structures"
              value={structureRows.length}
              description="Calculated salary packages"
              icon="layers"
              onClick={resetStructureFilters}
            />

            <MetricCard
              label="Pending Confirmation"
              value={pendingCount}
              description="Awaiting salary confirmation"
              icon="clock"
              tone="warn"
              selected={structureStatus === "pending"}
              onClick={() =>
                setStructureStatus((previous) =>
                  previous === "pending"
                    ? ""
                    : "pending"
                )
              }
            />

            <MetricCard
              label="Confirmed & Locked"
              value={lockedCount}
              description="Approved salary structures"
              icon="lock"
              tone="good"
              selected={structureStatus === "locked"}
              onClick={() =>
                setStructureStatus((previous) =>
                  previous === "locked"
                    ? ""
                    : "locked"
                )
              }
            />

          </div>

          {/* EMPLOYEE SALARY STRUCTURES */}

          <section className={`${CARD} overflow-hidden`}>

            <PanelHeader
              title="Onboarding & Employee Salary Structures"
              description="Manage employee salary packages, confirm structures and maintain salary confidentiality."
              icon="layers"
              actions={
                <StatusBadge
                  label={
                    salaryUnlocked
                      ? "Salary Visible"
                      : "Salary Hidden"
                  }
                  tone={
                    salaryUnlocked
                      ? "accent"
                      : "neutral"
                  }
                  icon={salaryUnlocked ? "eye" : "lock"}
                />
              }
            />

            {/* FILTERS */}

            <div className="
              p-4 border-b border-line
              flex flex-col 2xl:flex-row
              items-end gap-3
            ">

              <div className="w-full 2xl:flex-1">
                <SearchField
                  value={structureSearch}
                  onChange={setStructureSearch}
                  placeholder="Search employee name, ID or email..."
                />
              </div>

              <div className="
                grid grid-cols-2 sm:grid-cols-4
                gap-2 w-full 2xl:w-auto
              ">

                <FilterSelect
                  label="Grade"
                  value={gradeFilter}
                  onChange={setGradeFilter}
                  options={gradeOptions}
                  allLabel="All Grades"
                />

                <FilterSelect
                  label="Department"
                  value={departmentFilter}
                  onChange={setDepartmentFilter}
                  options={departmentOptions}
                  allLabel="All Departments"
                />

                <FilterSelect
                  label="Location"
                  value={locationFilter}
                  onChange={setLocationFilter}
                  options={locationOptions}
                  allLabel="All Locations"
                />

                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-muted">
                    Status
                  </span>

                  <select
                    value={structureStatus}
                    onChange={(event) =>
                      setStructureStatus(event.target.value)
                    }
                    className={INPUT}
                  >
                    <option value="">All Status</option>
                    <option value="pending">Pending</option>
                    <option value="locked">Confirmed & Locked</option>
                  </select>
                </label>

              </div>

              <button
                type="button"
                onClick={resetStructureFilters}
                className={SECONDARY}
              >
                Reset
              </button>

            </div>

            {/* EMPLOYEE TABLE */}

            <div className="overflow-x-auto">

              <table className="
                w-full min-w-[1050px]
                text-left text-xs
              ">

                <thead className={TABLE_HEAD}>
                  <tr>
                    <th className={TH}>Employee & Email</th>
                    <th className={TH}>Grade</th>
                    <th className={TH}>Role & Department</th>
                    <th className={TH}>Experience & Location</th>

                    <th className={`${TH} text-right`}>
                      Annual CTC
                    </th>

                    <th className={TH}>Status / Lock</th>

                    <th className={`${TH} text-right`}>
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-line/60">

                  {!structurePagination.rows.length && (
                    <EmptyTable
                      colSpan={7}
                      message="No salary structures match your selected filters."
                    />
                  )}

                  {structurePagination.rows.map((row) => (
                    <tr key={row.id} className={ROW}>

                      <td className={TD}>
                        <EmployeeCell employee={row} />
                      </td>

                      <td className={TD}>
                        <StatusBadge
                          label={row.grade || "—"}
                          tone="accent"
                        />
                      </td>

                      <td className={TD}>
                        <p className="font-semibold text-ink">
                          {row.role}
                        </p>

                        <p className="text-[11px] text-muted mt-1">
                          {row.department}
                        </p>
                      </td>

                      <td className={TD}>
                        <p className="text-ink font-medium">
                          {row.experience ?? 0} yrs experience
                        </p>

                        <div className="
                          flex items-center gap-1
                          text-[11px] text-muted mt-1
                        ">
                          <Icon
                            name="map-pin"
                            className="w-3 h-3"
                          />

                          {row.location}
                        </div>
                      </td>

                      <td className={`
                        ${TD}
                        text-right text-accent
                        font-num font-bold whitespace-nowrap
                      `}>
                        {mask(row.annualCTC)}
                      </td>

                      <td className={TD}>
                        <StatusBadge
                          label={
                            row.isConfirmed
                              ? "Confirmed & Locked"
                              : "Pending Confirmation"
                          }
                          tone={
                            row.isConfirmed
                              ? "good"
                              : "warn"
                          }
                          icon={
                            row.isConfirmed
                              ? "lock"
                              : "clock"
                          }
                        />
                      </td>

                      <td className={TD}>
                        <div className="
                          flex items-center justify-end
                          gap-2 whitespace-nowrap
                        ">

                          {row.isConfirmed && (
                            <button
                              type="button"
                              disabled={isLockedCycle}
                              onClick={() =>
                                openBonusModal(row)
                              }
                              className={SECONDARY}
                              title={`Bonus for ${selectedCycle}`}
                            >
                              <Icon
                                name="plus"
                                className="w-3.5 h-3.5"
                              />

                              Bonus
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              openEditStructureModal(row)
                            }
                            className={SECONDARY}
                          >
                            <Icon
                              name={
                                row.isConfirmed
                                  ? "eye"
                                  : "lock"
                              }
                              className="w-3.5 h-3.5"
                            />

                            {row.isConfirmed
                              ? "View Details"
                              : "Confirm & Lock"}
                          </button>

                        </div>
                      </td>

                    </tr>
                  ))}

                </tbody>

              </table>

            </div>

            <Pagination
              pagination={structurePagination}
            />

          </section>

          <div className="
            flex flex-wrap items-center gap-2
            text-xs text-muted
          ">
            <Icon
              name="lock"
              className="w-3.5 h-3.5 text-accent"
            />

            Confirmed salary structures are locked.
            Bonuses apply to the selected payroll cycle:
            <strong className="text-ink">
              {selectedCycle}
            </strong>
          </div>

        </div>
      )}


      {/* ======================================================
          TAB 2 — PAYROLL RUNS
      ====================================================== */}

      {activePayrollTab === "runs" && (
        <div className="flex flex-col gap-4">

          {/* PAYROLL KPIs */}

          <div className="
            grid grid-cols-1 sm:grid-cols-2
            xl:grid-cols-4 gap-3
          ">

            <MetricCard
              label="Monthly Gross Payroll"
              value={mask(totals.gross)}
              description={selectedCycle}
              icon="dollar-sign"
            />

            <MetricCard
              label="Net Bank Transfer"
              value={mask(totals.net)}
              description="Net payable after deductions"
              icon="credit-card"
              tone="good"
            />

            <MetricCard
              label="Total Deductions"
              value={mask(totals.deductions)}
              description="PF, PT, TDS and LOP"
              icon="file-text"
              tone="warn"
            />

            <MetricCard
              label="Completed Runs"
              value={completedRunCount}
              description="Finalized payroll snapshots"
              icon="check-circle"
              tone="good"
            />

          </div>

          {/* PAYROLL RUN HISTORY */}

          <section className={`${CARD} overflow-hidden`}>

            <PanelHeader
              title="Payroll Runs"
              description="Review monthly payroll cycles and finalized payroll records."
              icon="calendar"
              actions={
                <select
                  value={historyStatus}
                  onChange={(event) =>
                    setHistoryStatus(event.target.value)
                  }
                  className={INPUT}
                  aria-label="Payroll history status"
                >
                  <option value="">All Runs</option>
                  <option value="completed">Completed</option>
                  <option value="pending">Pending</option>
                </select>
              }
            />

            <div className="overflow-x-auto">

              <table className="
                w-full min-w-[900px]
                text-left text-xs
              ">

                <thead className={TABLE_HEAD}>
                  <tr>
                    <th className={TH}>Run ID</th>
                    <th className={TH}>Pay Period</th>
                    <th className={TH}>Employees</th>

                    <th className={`${TH} text-right`}>
                      Gross Pay
                    </th>

                    <th className={`${TH} text-right`}>
                      Deductions
                    </th>

                    <th className={`${TH} text-right`}>
                      Net Pay
                    </th>

                    <th className={TH}>Status</th>

                    <th className={`${TH} text-right`}>
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-line/60">

                  {!filteredHistory.length && (
                    <EmptyTable
                      colSpan={8}
                      message="No payroll cycles match this status."
                    />
                  )}

                  {filteredHistory.map((run) => (
                    <tr
                      key={run.cycle}
                      className={`
                        ${ROW}
                        ${
                          selectedCycle === run.cycle
                            ? "bg-accent/5"
                            : ""
                        }
                      `}
                    >

                      <td className={`${TD} font-mono font-semibold text-accent`}>
                        {run.id}
                      </td>

                      <td className={TD}>
                        <div className="flex items-center gap-2">
                          <Icon
                            name="calendar"
                            className="w-4 h-4 text-muted"
                          />

                          <span className="font-semibold text-ink">
                            {run.cycle}
                          </span>
                        </div>
                      </td>

                      <td className={`${TD} text-ink`}>
                        {run.employees ?? "—"}
                      </td>

                      <td className={`${TD} text-right font-num`}>
                        {run.hasTotals
                          ? mask(run.totals.gross)
                          : "—"}
                      </td>

                      <td className={`${TD} text-right text-bad font-num`}>
                        {run.hasTotals
                          ? mask(run.totals.deductions)
                          : "—"}
                      </td>

                      <td className={`${TD} text-right font-bold text-good font-num`}>
                        {run.hasTotals
                          ? mask(run.totals.net)
                          : "—"}
                      </td>

                      <td className={TD}>
                        <StatusBadge
                          label={run.status}
                          tone={
                            run.completed
                              ? "good"
                              : "warn"
                          }
                          icon={
                            run.completed
                              ? "check"
                              : "clock"
                          }
                        />
                      </td>

                      <td className={TD}>

                        <div className="
                          flex justify-end items-center gap-2
                        ">

                          <button
                            type="button"
                            onClick={() =>
                              selectCycle(run.cycle)
                            }
                            className={SECONDARY}
                          >
                            <Icon
                              name="eye"
                              className="w-3.5 h-3.5"
                            />

                            View
                          </button>

                          {run.completed && (
                            <button
                              type="button"
                              onClick={() =>
                                handleExportPayroll(run.cycle)
                              }
                              className={SECONDARY}
                            >
                              <Icon
                                name="download"
                                className="w-3.5 h-3.5"
                              />

                              Export
                            </button>
                          )}

                        </div>

                      </td>

                    </tr>
                  ))}

                </tbody>

              </table>

            </div>

          </section>

          {/* SELECTED CYCLE SUMMARY */}

          <section className={`${CARD} p-5`}>

            <div className="
              flex flex-col lg:flex-row
              lg:items-center justify-between gap-4
            ">

              <div>

                <div className="flex flex-wrap items-center gap-2">

                  <h2 className="
                    font-display font-bold
                    text-base text-ink
                  ">
                    Payroll Run — {selectedCycle}
                  </h2>

                  <StatusBadge
                    label={currentCycleStatus}
                    tone={isLockedCycle ? "good" : "warn"}
                  />

                </div>

                <p className="text-xs text-muted mt-2">
                  {isLockedCycle
                    ? "Saved payroll snapshot (Read-Only). Later salary changes will not affect this cycle."
                    : "Review employee salary calculations and lock this payroll cycle."}
                </p>

              </div>

              <div className="flex flex-wrap items-end gap-2">

                <FilterSelect
                  label="Payroll Cycle"
                  value={selectedCycle}
                  onChange={selectCycle}
                  options={availableCycles}
                />

                <button
                  type="button"
                  disabled={isLockedCycle || !payrollRows.length}
                  onClick={() => {
                    if (requireSalaryAccess()) {
                      setLockConfirmation(true);
                    }
                  }}
                  className={PRIMARY}
                >
                  <Icon
                    name={isLockedCycle ? "check" : "lock"}
                    className="w-4 h-4"
                  />

                  {isLockedCycle ? "Payroll Locked" : "Lock Payroll"}
                </button>

              </div>

            </div>

            <div className="
              grid grid-cols-2 lg:grid-cols-4
              gap-3 mt-5 pt-4 border-t border-line
            ">

              {[
                ["Employees", payrollRows.length],
                ["Total Bonus", mask(totals.bonuses)],
                ["Statutory TDS", mask(totals.tds)],
                ["Net Payable", mask(totals.net)]
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="
                    bg-surface2 rounded-xl
                    border border-line p-3
                  "
                >
                  <p className="text-xs text-muted">
                    {label}
                  </p>

                  <p className="
                    text-base font-bold text-ink
                    font-num mt-2 break-words
                  ">
                    {value}
                  </p>
                </div>
              ))}

            </div>

          </section>

          {/* EMPLOYEE PAYROLL BREAKDOWN */}

          <section className={`${CARD} overflow-hidden`}>

            <PanelHeader
              title="Employee Payroll Breakdown"
              description="Review gross earnings, bonuses, statutory deductions and net payable."
              icon="users"
              actions={
                <button
                  type="button"
                  disabled={!isLockedCycle}
                  onClick={() =>
                    handleExportPayroll()
                  }
                  className={SECONDARY}
                >
                  <Icon
                    name="download"
                    className="w-4 h-4"
                  />

                  Export CSV
                </button>
              }
            />

            <div className="
              flex flex-col md:flex-row
              md:items-end gap-3
              p-4 border-b border-line
            ">

              <SearchField
                value={runSearch}
                onChange={setRunSearch}
                placeholder="Search employee name, ID or department..."
              />

              <div className="w-full md:w-56">
                <FilterSelect
                  label="Department"
                  value={runDepartment}
                  onChange={setRunDepartment}
                  options={payrollDepartmentOptions}
                  allLabel="All Departments"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setRunSearch("");
                  setRunDepartment("");
                }}
                className={SECONDARY}
              >
                Reset
              </button>

            </div>

            <div className="overflow-x-auto">

              <table className="
                w-full min-w-[1100px]
                text-left text-xs
              ">

                <thead className={TABLE_HEAD}>
                  <tr>
                    <th className={TH}>Employee</th>
                    <th className={TH}>Grade / Department</th>

                    <th className={`${TH} text-right`}>
                      Basic
                    </th>

                    <th className={`${TH} text-right`}>
                      Bonus
                    </th>

                    <th className={`${TH} text-right`}>
                      Gross
                    </th>

                    <th className={`${TH} text-right`}>
                      Deductions (Inc. LOP)
                    </th>

                    <th className={`${TH} text-right`}>
                      Net Payable
                    </th>

                    <th className={TH}>Status</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-line/60">

                  {!runPagination.rows.length && (
                    <EmptyTable
                      colSpan={8}
                      message="No employee payroll records match your filters."
                    />
                  )}

                  {runPagination.rows.map((row) => (
                    <tr key={row.id} className={ROW}>

                      <td className={TD}>

                        <EmployeeCell
                          employee={row}
                          showEmail={false}
                        />

                        {row.bonusReason && salaryUnlocked && (
                          <p className="
                            text-[10px] text-good
                            mt-1 pl-12
                          ">
                            Bonus: {row.bonusReason}
                          </p>
                        )}

                        {row.lopDays > 0 && salaryUnlocked && (
                          <p className="
                            text-[10px] text-bad
                            mt-1 pl-12
                          ">
                            LOP: {row.lopDays} day(s) (-{mask(row.lopDeduction)})
                          </p>
                        )}

                      </td>

                      <td className={TD}>

                        <StatusBadge
                          label={row.grade || "—"}
                          tone="accent"
                        />

                        <p className="text-[11px] text-muted mt-1.5">
                          {row.department}
                        </p>

                      </td>

                      <td className={`${TD} text-right font-num text-ink`}>
                        {mask(row.basic)}
                      </td>

                      <td className={`${TD} text-right font-num text-accent`}>
                        {mask(row.bonusAmount)}
                      </td>

                      <td className={`${TD} text-right font-num font-semibold`}>
                        {mask(row.grossSalary)}
                      </td>

                      <td className={`${TD} text-right font-num text-bad`}>
                        {mask(row.deductions)}
                      </td>

                      <td className={`${TD} text-right font-num font-bold text-good`}>
                        {mask(row.netPayable)}
                      </td>

                      <td className={TD}>
                        <StatusBadge
                          label={isLockedCycle ? "Locked" : currentCycleStatus}
                          tone={
                            isLockedCycle
                              ? "good"
                              : "warn"
                          }
                          icon={
                            isLockedCycle
                              ? "check"
                              : "clock"
                          }
                        />
                      </td>

                    </tr>
                  ))}

                </tbody>

              </table>

            </div>

            <Pagination pagination={runPagination} />

          </section>

        </div>
      )}


      {/* ======================================================
          TAB 3 — PAYSLIPS
      ====================================================== */}

      {activePayrollTab === "payslips" && (
        <div className="flex flex-col gap-4">

          {/* PAYSLIP SUB NAVIGATION */}

          <div className="
            flex flex-col sm:flex-row
            sm:items-center justify-between gap-3
          ">

            <div className="
              flex flex-wrap gap-1
              bg-surface border border-line
              rounded-xl p-1 shadow-sm w-fit
            ">

              {[
                {
                  id: "employee",
                  label: "Employee Payslips",
                  icon: "users"
                },
                {
                  id: "my",
                  label: "My Payslips",
                  icon: "file-text"
                }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() =>
                    setPayslipSubTab(tab.id)
                  }
                  aria-pressed={payslipSubTab === tab.id}
                  className={`
                    flex items-center gap-2
                    px-4 py-2 rounded-lg
                    text-xs font-semibold transition
                    ${
                      payslipSubTab === tab.id
                        ? "bg-accent text-on-accent shadow-sm"
                        : "text-muted hover:text-ink hover:bg-surface2"
                    }
                  `}
                >
                  <Icon
                    name={tab.icon}
                    className="w-4 h-4"
                  />

                  {tab.label}

                </button>
              ))}

            </div>

            {payslipSubTab === "employee" && (
              <FilterSelect
                label="Salary Cycle"
                value={selectedCycle}
                onChange={selectCycle}
                options={availableCycles}
              />
            )}

          </div>


          {/* EMPLOYEE PAYSLIPS */}

          {payslipSubTab === "employee" && (
            <>

              <div className="
                grid grid-cols-1 sm:grid-cols-2
                xl:grid-cols-4 gap-3
              ">

                <MetricCard
                  label="Total Payslips"
                  value={payrollRows.length}
                  description={selectedCycle}
                  icon="file-text"
                />

                <MetricCard
                  label="Finalized Payslips"
                  value={
                    isLockedCycle
                      ? payrollRows.length
                      : 0
                  }
                  description="Locked payroll records"
                  icon="check-circle"
                  tone="good"
                />

                <MetricCard
                  label="Draft Payslips"
                  value={
                    isLockedCycle
                      ? 0
                      : payrollRows.length
                  }
                  description="Awaiting payroll locking"
                  icon="clock"
                  tone="warn"
                />

                <MetricCard
                  label="Total Net Payable"
                  value={mask(totals.net)}
                  description="Selected payroll month"
                  icon="credit-card"
                  tone="good"
                />

              </div>

              <section className={`${CARD} overflow-hidden`}>

                <PanelHeader
                  title={`Employee Payslips — ${selectedCycle}`}
                  description="Preview employee salary statements and download payslip documents."
                  icon="file-text"
                  actions={
                    <>
                      <button
                        type="button"
                        className={PRIMARY}
                        disabled={!payrollRows.length}
                        onClick={() => {
                          if (!requireSalaryAccess()) return;
                          setGenerateEmployeeId("");
                          setGeneratePayslipOpen(true);
                        }}
                      >
                        <Icon name="plus" className="w-4 h-4" />
                        Generate New Payslip
                      </button>
                      <StatusBadge
                        label={
                          isLockedCycle
                            ? "Locked Payslips"
                            : "Draft Payslips"
                        }
                        tone={isLockedCycle ? "good" : "warn"}
                      />
                    </>
                  }
                />

                <div className="
                  p-4 border-b border-line
                  flex flex-col md:flex-row
                  md:items-end gap-3
                ">

                  <SearchField
                    value={payslipSearch}
                    onChange={setPayslipSearch}
                    placeholder="Search employee name, ID or email..."
                  />

                  <div className="w-full md:w-56">
                    <FilterSelect
                      label="Department"
                      value={payslipDepartment}
                      onChange={setPayslipDepartment}
                      options={payrollDepartmentOptions}
                      allLabel="All Departments"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setPayslipSearch("");
                      setPayslipDepartment("");
                    }}
                    className={SECONDARY}
                  >
                    Reset
                  </button>

                </div>

                <div className="overflow-x-auto">

                  <table className="
                    w-full min-w-[1100px]
                    text-left text-xs
                  ">

                    <thead className={TABLE_HEAD}>
                      <tr>
                        <th className={TH}>Employee</th>
                        <th className={TH}>Payslip ID</th>
                        <th className={TH}>Department</th>

                        <th className={`${TH} text-right`}>
                          Gross Pay
                        </th>

                        <th className={`${TH} text-right`}>
                          Deductions
                        </th>

                        <th className={`${TH} text-right`}>
                          Net Pay
                        </th>

                        <th className={TH}>Status</th>

                        <th className={`${TH} text-right`}>
                          Actions
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-line/60">

                      {!payslipPagination.rows.length && (
                        <EmptyTable
                          colSpan={8}
                          message="No payslips match your selected filters."
                        />
                      )}

                      {payslipPagination.rows.map((row) => (
                        <tr key={row.id} className={ROW}>

                          <td className={TD}>
                            <EmployeeCell
                              employee={row}
                              showEmail={false}
                            />
                          </td>

                          <td className={`
                            ${TD}
                            text-accent font-mono
                            font-semibold
                          `}>
                            PS-{row.id}-{cycleCode(selectedCycle)}
                          </td>

                          <td className={TD}>
                            <p className="text-ink font-medium">
                              {row.department}
                            </p>

                            <p className="text-[11px] text-muted mt-1">
                              {row.role}
                            </p>
                          </td>

                          <td className={`${TD} text-right font-num`}>
                            {mask(row.grossSalary)}
                          </td>

                          <td className={`${TD} text-right font-num text-bad`}>
                            {mask(row.deductions)}
                          </td>

                          <td className={`${TD} text-right font-num font-bold text-good`}>
                            {mask(row.netPayable)}
                          </td>

                          <td className={TD}>
                            <StatusBadge
                              label={
                                isLockedCycle
                                  ? "Locked"
                                  : "Draft"
                              }
                              tone={
                                isLockedCycle
                                  ? "good"
                                  : "warn"
                              }
                              icon={
                                isLockedCycle
                                  ? "check"
                                  : "clock"
                              }
                            />
                          </td>

                          <td className={TD}>
                            <div className="
                              flex justify-end items-center gap-2
                            ">

                              <button
                                type="button"
                                onClick={() =>
                                  handleViewPayslip(
                                    row,
                                    selectedCycle
                                  )
                                }
                                className={SECONDARY}
                              >
                                <Icon
                                  name="eye"
                                  className="w-3.5 h-3.5"
                                />

                                View
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  handleDownloadPayslip(
                                    row,
                                    selectedCycle
                                  )
                                }
                                className={SECONDARY}
                              >
                                <Icon
                                  name="download"
                                  className="w-3.5 h-3.5"
                                />

                                Download
                              </button>

                            </div>
                          </td>

                        </tr>
                      ))}

                    </tbody>

                  </table>

                </div>

                <Pagination pagination={payslipPagination} />

              </section>

            </>
          )}


          {/* PERSONAL PAYSLIPS */}

          {payslipSubTab === "my" && (
            <>

              <section className={`${CARD} p-5`}>

                <div className="
                  flex flex-col sm:flex-row
                  sm:items-center gap-4
                ">

                  <div className="
                    w-16 h-16 rounded-full
                    bg-accent/10 border border-accent/30
                    flex items-center justify-center
                    text-accent font-bold text-xl shrink-0
                  ">
                    {initials(personalName)}
                  </div>

                  <div className="flex-1 min-w-0">

                    <h2 className="
                      font-display font-bold
                      text-xl text-ink
                    ">
                      {personalName}
                    </h2>

                    <p className="text-sm text-muted mt-1">
                      {currentUser?.designation ||
                        currentUser?.role ||
                        "Human Resources"}
                      {" • "}
                      {currentUser?.department ||
                        currentUser?.dept ||
                        "Human Resources"}
                    </p>

                    <div className="mt-2">
                      <StatusBadge
                        label={
                          currentUser?.employeeId ||
                          currentUser?.employee_id ||
                          currentUser?.id ||
                          "Employee"
                        }
                        tone="accent"
                      />
                    </div>

                  </div>

                  <div className="
                    bg-surface2 border border-line
                    rounded-xl p-4 min-w-[155px]
                  ">

                    <p className="text-xs text-muted">
                      Available Payslips
                    </p>

                    <p className="
                      font-display text-2xl
                      font-bold text-accent mt-1
                    ">
                      {myPayslips.length}
                    </p>

                  </div>

                </div>

              </section>

              <div className="
                grid grid-cols-1 sm:grid-cols-3 gap-3
              ">

                <MetricCard
                  label="Available Payslips"
                  value={myPayslips.length}
                  description="Your saved payroll records"
                  icon="file-text"
                />

                <MetricCard
                  label="Latest Salary Cycle"
                  value={myPayslips[0]?.cycle || "—"}
                  description="Most recent locked cycle"
                  icon="calendar"
                />

                <MetricCard
                  label="Latest Net Salary"
                  value={
                    myPayslips.length
                      ? mask(myPayslips[0].calc.netPayable)
                      : "—"
                  }
                  description="Your latest payroll amount"
                  icon="credit-card"
                  tone="good"
                />

              </div>

              <section className={`${CARD} overflow-hidden`}>

                <PanelHeader
                  title="My Payslips"
                  description="View and download your finalized monthly salary statements."
                  icon="file-text"
                />

                <div className="overflow-x-auto">

                  <table className="
                    w-full min-w-[750px]
                    text-left text-xs
                  ">

                    <thead className={TABLE_HEAD}>
                      <tr>
                        <th className={TH}>Payslip ID</th>
                        <th className={TH}>Salary Cycle</th>
                        <th className={TH}>Payment Mode</th>

                        <th className={`${TH} text-right`}>
                          Net Salary
                        </th>

                        <th className={TH}>Status</th>

                        <th className={`${TH} text-right`}>
                          Actions
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-line/60">

                      {!myPayslipPagination.rows.length && (
                        <EmptyTable
                          colSpan={6}
                          message="No locked payroll records are available for your employee ID or registered email."
                        />
                      )}

                      {myPayslipPagination.rows.map((item) => (
                        <tr key={item.id} className={ROW}>

                          <td className={`
                            ${TD}
                            font-mono font-semibold
                            text-accent
                          `}>
                            {item.id}
                          </td>

                          <td className={TD}>
                            <div className="
                              flex items-center gap-2
                              font-semibold text-ink
                            ">
                              <Icon
                                name="calendar"
                                className="w-4 h-4 text-muted"
                              />

                              {item.cycle}
                            </div>
                          </td>

                          <td className={`${TD} text-muted`}>
                            Bank Transfer
                          </td>

                          <td className={`
                            ${TD}
                            text-right font-num
                            font-bold text-good
                          `}>
                            {mask(item.calc.netPayable)}
                          </td>

                          <td className={TD}>
                            <StatusBadge
                              label="Locked"
                              tone="good"
                              icon="check"
                            />
                          </td>

                          <td className={TD}>
                            <div className="
                              flex items-center justify-end gap-2
                            ">

                              <button
                                type="button"
                                onClick={() =>
                                  handleViewPayslip(
                                    item.calc,
                                    item.cycle,
                                    false
                                  )
                                }
                                className={SECONDARY}
                              >
                                <Icon
                                  name="eye"
                                  className="w-3.5 h-3.5"
                                />

                                View
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  handleDownloadPayslip(
                                    item.calc,
                                    item.cycle,
                                    false
                                  )
                                }
                                className={SECONDARY}
                              >
                                <Icon
                                  name="download"
                                  className="w-3.5 h-3.5"
                                />

                                Download
                              </button>

                            </div>
                          </td>

                        </tr>
                      ))}

                    </tbody>

                  </table>

                </div>

                <Pagination
                  pagination={myPayslipPagination}
                />

              </section>

            </>
          )}

        </div>
      )}


      {/* ======================================================
          BONUS MODAL
      ====================================================== */}

      {bonusModalEmp && salaryUnlocked && (
        <Modal
          title="Add Employee Bonus"
          subtitle={`${bonusModalEmp.name} • ${selectedCycle}`}
          onClose={() => setBonusModalEmp(null)}
        >

          <form
            onSubmit={handleSaveBonus}
            className="p-5 space-y-5"
          >

            <div>

              <label className="
                block text-xs font-semibold
                text-muted mb-2
              ">
                Bonus Amount (₹) *
              </label>

              <input
                type="number"
                min="1"
                step="1"
                required
                placeholder="Enter bonus amount"
                value={bonusForm.amount}
                onChange={(event) =>
                  setBonusForm((previous) => ({
                    ...previous,
                    amount: event.target.value
                  }))
                }
                className={INPUT}
              />

            </div>

            <div>

              <label className="
                block text-xs font-semibold
                text-muted mb-2
              ">
                Reason for Bonus *
              </label>

              <textarea
                rows={4}
                required
                value={bonusForm.reason}
                placeholder="Enter reason for the employee bonus"
                onChange={(event) =>
                  setBonusForm((previous) => ({
                    ...previous,
                    reason: event.target.value
                  }))
                }
                className={INPUT}
              />

            </div>

            <div className="
              flex justify-end gap-2
              pt-4 border-t border-line
            ">

              <button
                type="button"
                onClick={() => setBonusModalEmp(null)}
                className={SECONDARY}
              >
                Cancel
              </button>

              <button
                type="submit"
                className={PRIMARY}
              >
                <Icon
                  name="check"
                  className="w-4 h-4"
                />

                Save Bonus
              </button>

            </div>

          </form>

        </Modal>
      )}


      {/* ======================================================
          SALARY STRUCTURE CONFIRMATION SUMMARY DIALOG
      ====================================================== */}

      {isConfirmStructureModalOpen && salaryUnlocked && (
        <Modal
          title="Confirm & Lock Salary Structure"
          subtitle="Review employee compensation details before confirming."
          onClose={() => setIsConfirmStructureModalOpen(false)}
        >
          <div className="p-5 space-y-4">
            <div className="bg-surface2 border border-line rounded-xl p-4 space-y-2 text-xs">
              <p><strong className="text-ink">Employee Name:</strong> {structureForm.name}</p>
              <p><strong className="text-ink">Email:</strong> {structureForm.email}</p>
              <p><strong className="text-ink">Role / Department:</strong> {structureForm.role} ({structureForm.department})</p>
              <p><strong className="text-ink">Grade:</strong> {structureForm.grade} | <strong className="text-ink">Location:</strong> {structureForm.location}</p>
              <p><strong className="text-ink">Annual CTC:</strong> {formatCurrency(structureForm.annualCTC || 0)}</p>
              <p><strong className="text-ink">Monthly CTC:</strong> {formatCurrency(structureForm.monthlyCTC || 0)}</p>
            </div>

            <p className="text-xs text-muted">
              Once confirmed, this salary structure will switch to read-only mode. Future modifications will require creating a revision.
            </p>

            <div className="flex justify-end gap-2 pt-4 border-t border-line">
              <button
                type="button"
                onClick={() => setIsConfirmStructureModalOpen(false)}
                className={SECONDARY}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleFinalConfirmStructure}
                className={PRIMARY}
              >
                <Icon name="lock" className="w-4 h-4" />
                Confirm & Lock Structure
              </button>
            </div>
          </div>
        </Modal>
      )}


      {/* ======================================================
          PAYROLL LOCK CONFIRMATION DIALOG
      ====================================================== */}

      {lockConfirmation && salaryUnlocked && (
        <Modal
          title="Lock Payroll Cycle"
          subtitle={selectedCycle}
          onClose={() => setLockConfirmation(false)}
        >

          <div className="p-5 space-y-4">

            <div className="
              bg-warn/10 border border-warn/30
              rounded-xl p-4 text-sm text-ink
            ">
              Locking payroll creates a frozen read-only snapshot for <strong className="text-ink">{selectedCycle}</strong>. Normal editing, calculations, and normal bonus changes will be disabled.
            </div>

            <div className="grid grid-cols-2 gap-3">

              {[
                ["Payroll Month", selectedCycle],
                ["Employee Count", payrollRows.length],
                ["Gross Total", mask(totals.gross)],
                ["Deductions Total", mask(totals.deductions)],
                ["Net Payable", mask(totals.net)]
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="
                    bg-surface2 border border-line
                    rounded-xl p-4
                  "
                >
                  <p className="text-xs text-muted">
                    {label}
                  </p>

                  <p className="font-bold text-ink mt-2">
                    {value}
                  </p>
                </div>
              ))}

            </div>

            <p className="text-xs text-muted">
              This action freezes the payroll cycle. It does not display a bank-transfer or payment-success message.
            </p>

            <div className="
              flex justify-end gap-2
              pt-4 border-t border-line
            ">

              <button
                type="button"
                onClick={() =>
                  setLockConfirmation(false)
                }
                className={SECONDARY}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleLockPayroll}
                className={PRIMARY}
              >
                <Icon
                  name="lock"
                  className="w-4 h-4"
                />

                Lock this payroll cycle
              </button>

            </div>

          </div>

        </Modal>
      )}


      {/* ======================================================
          PAYSLIP PREVIEW
      ====================================================== */}

      {generatePayslipOpen && salaryUnlocked && (
        <Modal
          title="Generate New Payslip"
          subtitle={selectedCycle}
          onClose={() => setGeneratePayslipOpen(false)}
        >
          <form
            className="p-5 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!generateEmployee || !requireSalaryAccess()) return;
              setGeneratePayslipOpen(false);
              handleViewPayslip(
                generateEmployee,
                selectedCycle,
                !isLockedCycle
              );
            }}
          >
            <label className="block text-sm font-semibold text-ink">
              Select Employee
              <select
                className={`${INPUT} mt-2`}
                required
                value={generateEmployeeId}
                onChange={(event) =>
                  setGenerateEmployeeId(event.target.value)
                }
              >
                <option value="">Select employee</option>
                {payrollRows.map((row) => (
                  <option key={row.id} value={String(row.id)}>
                    {row.name} — {row.id}
                  </option>
                ))}
              </select>
            </label>

            {generateEmployee && (
              <div className={`${CARD} p-4 space-y-2 text-sm`}>
                <p>Department: {generateEmployee.department || "—"}</p>
                <p>Gross Salary: {money(generateEmployee.grossSalary)}</p>
                <p>Total Deductions: {money(generateEmployee.deductions)}</p>
                <p className="font-bold">
                  Net Payable: {money(generateEmployee.netPayable)}
                </p>
              </div>
            )}

            <p className="text-xs text-muted">
              Generate a payslip using the existing salary cycle and
              company payslip template. No new payroll record is created.
            </p>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                className={SECONDARY}
                onClick={() => setGeneratePayslipOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={PRIMARY}
                disabled={!generateEmployee}
              >
                Generate &amp; Preview Payslip
              </button>
            </div>
          </form>
        </Modal>
      )}

      {previewPayslipData && salaryUnlocked && (
        <Modal
          wide
          title="Payslip Preview"
          subtitle={`${previewPayslipData.calc.name} • ${previewPayslipData.cycle}`}
          onClose={() => setPreviewPayslipData(null)}
        >

          <div className="p-4 md:p-5 space-y-4">

            <div className="
              flex flex-col md:flex-row
              md:items-center justify-between gap-3
            ">

              <StatusBadge
                label={
                  previewPayslipData.draft
                    ? "Draft Payslip"
                    : "Finalized Payslip"
                }
                tone={
                  previewPayslipData.draft
                    ? "warn"
                    : "good"
                }
              />

              <button
                type="button"
                onClick={() =>
                  handleDownloadPayslip(
                    previewPayslipData.calc,
                    previewPayslipData.cycle,
                    previewPayslipData.draft
                  )
                }
                className={PRIMARY}
              >
                <Icon
                  name="download"
                  className="w-4 h-4"
                />

                Download PDF
              </button>

            </div>

            <div className="
              grid grid-cols-1 sm:grid-cols-3 gap-3
            ">

              <MetricCard
                label="Gross Earnings"
                value={money(previewPayslipData.calc.grossSalary)}
                description="Total salary earnings"
                icon="dollar-sign"
              />

              <MetricCard
                label="Total Deductions"
                value={money(previewPayslipData.calc.deductions)}
                description="Salary deductions"
                icon="file-text"
                tone="warn"
              />

              <MetricCard
                label="Net Payable"
                value={money(previewPayslipData.calc.netPayable)}
                description="Final calculated amount"
                icon="credit-card"
                tone="good"
              />

            </div>

            {/* PRINTABLE DOCUMENT — FIXED WHITE PAPER */}

            <div className="overflow-x-auto">

              <div className="
                min-w-[720px]
                bg-white text-[#172b35]
                border border-[#52616b]
                rounded-lg p-5
              ">

                <div className="grid grid-cols-[25%_50%_25%] items-center min-h-[80px] pb-4 border-b border-[#52616b]">

  <div className="flex items-center justify-start pr-3">
    <img
      src="data:image/png;base64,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"
      alt="Technomold IT Solutions Pvt Ltd"
      className="w-full max-w-[180px] h-auto max-h-[65px] object-contain"
    />
  </div>

  <div className="text-center px-3">
    <p className="font-bold text-base text-slate-900">
      {COMPANY.name}
    </p>

    <p className="text-[11px] text-slate-600 mt-1">
      {COMPANY.singleLineAddress}
    </p>
  </div>

</div>

                <div className="
                  text-center font-bold text-sm
                  bg-[#edf5f5] border border-[#52616b]
                  rounded-md p-3 my-4
                ">
                  {previewPayslipData.draft ? "DRAFT " : ""}
                  EMPLOYEE PAYSLIP —{" "}
                  {previewPayslipData.cycle.toUpperCase()}
                </div>

                <table
                  className="w-full border-collapse mb-4"
                  style={{ tableLayout: "fixed" }}
                >

                  <tbody>

                    {getDetailRows(
                      previewPayslipData.calc
                    ).map((row, index) => (
                      <tr key={index}>

                        <td className="
                          border border-[#52616b]
                          p-2 text-[11px] font-bold
                          bg-[#f4f7f8] w-[19%]
                        ">
                          {row[0]}
                        </td>

                        <td className="
                          border border-[#52616b]
                          p-2 text-[11px] break-words w-[31%]
                        ">
                          {clean(row[1])}
                        </td>

                        <td className="
                          border border-[#52616b]
                          p-2 text-[11px] font-bold
                          bg-[#f4f7f8] w-[19%]
                        ">
                          {row[2]}
                        </td>

                        <td className="
                          border border-[#52616b]
                          p-2 text-[11px] break-words w-[31%]
                        ">
                          {clean(row[3])}
                        </td>

                      </tr>
                    ))}

                  </tbody>

                </table>

                <div className="
                  grid grid-cols-3 gap-2
                  text-center text-[11px] font-semibold
                  bg-[#e7f1f3] border border-[#52616b]
                  p-3 mb-4
                ">

                  <span>
                    Standard Days: {POLICY.lopDivisor}
                  </span>

                  <span>
                    Payable Days:{" "}
                    {POLICY.lopDivisor -
                      num(previewPayslipData.calc.lopDays)}
                  </span>

                  <span>
                    LOP Days:{" "}
                    {num(previewPayslipData.calc.lopDays)}
                  </span>

                </div>

                <table className="
                  w-full border-collapse mb-4
                ">

                  <thead>

                    <tr className="bg-[#e0eff0]">

                      {[
                        "EARNINGS",
                        "MONTHLY RATE",
                        "CURRENT MONTH",
                        "ARREAR",
                        "TOTAL",
                        "DEDUCTIONS",
                        "TOTAL"
                      ].map((header, index) => (
                        <th
                          key={index}
                          className="
                            border border-[#52616b]
                            p-2 text-[10px]
                            font-bold text-center
                          "
                        >
                          {header}
                        </th>
                      ))}

                    </tr>

                  </thead>

                  <tbody>

                    {getPayslipRows(
                      previewPayslipData.calc
                    ).map((row, index) => (
                      <tr key={index}>

                        <td className="border border-[#52616b] p-2 text-[11px] font-bold">
                          {row.earning}
                        </td>

                        {[
                          row.amount,
                          row.amount,
                          0,
                          row.amount
                        ].map((amount, i) => (
                          <td
                            key={i}
                            className="
                              border border-[#52616b]
                              p-2 text-[11px]
                              text-right font-mono
                            "
                          >
                            {money(amount)}
                          </td>
                        ))}

                        <td className="border border-[#52616b] p-2 text-[11px] font-bold">
                          {row.deduction || "—"}
                        </td>

                        <td className="
                          border border-[#52616b]
                          p-2 text-[11px]
                          text-right font-mono
                        ">
                          {row.deductionAmount !== null
                            ? money(row.deductionAmount)
                            : "—"}
                        </td>

                      </tr>
                    ))}

                    <tr className="bg-[#e0efea] font-bold">

                      <td className="border border-[#52616b] p-2 text-[11px]">
                        GROSS EARNINGS
                      </td>

                      {[
                        previewPayslipData.calc.grossSalary,
                        previewPayslipData.calc.grossSalary,
                        0,
                        previewPayslipData.calc.grossSalary
                      ].map((amount, i) => (
                        <td
                          key={i}
                          className="
                            border border-[#52616b]
                            p-2 text-[11px]
                            text-right font-mono
                          "
                        >
                          {money(amount)}
                        </td>
                      ))}

                      <td className="border border-[#52616b] p-2 text-[11px]">
                        TOTAL DEDUCTIONS
                      </td>

                      <td className="
                        border border-[#52616b]
                        p-2 text-[11px]
                        text-right font-mono
                      ">
                        {money(
                          previewPayslipData.calc.deductions
                        )}
                      </td>

                    </tr>

                  </tbody>

                </table>

                <div className="
                  flex justify-between items-center
                  bg-[#dff1e9]
                  border border-[#52616b]
                  rounded-md p-4 mb-4
                ">

                  <strong className="text-base">
                    NET PAY
                  </strong>

                  <strong className="
                    text-xl text-[#126b49] font-mono
                  ">
                    {money(previewPayslipData.calc.netPayable)}
                  </strong>

                </div>

                <div className="
                  border border-[#52616b]
                  rounded-md p-3 mb-5
                ">

                  <p className="text-[11px] font-bold">
                    AMOUNT IN WORDS
                  </p>

                  <p className="text-xs font-semibold mt-1">
                    {amountInWords(
                      previewPayslipData.calc.netPayable
                    )}
                  </p>

                </div>

                <div className="
                    flex justify-end pt-4
                    border-t border-dashed border-[#52616b]
                  ">

                    <div className="text-center">

                      <p className="
                        font-serif italic
                        font-bold text-2xl text-slate-900
                      ">
                        {COMPANY.signatory}
                      </p>

                      <div className="
                        w-44 border-b border-[#52616b]
                        my-2
                      " />

                      <p className="text-[11px] font-semibold">
                        Authorized Signatory
                      </p>

                      <p className="text-[10px] text-slate-500 mt-1">
                        {COMPANY.name}
                      </p>

                    </div>

                  </div>

              </div>

            </div>

            <div className="
              flex justify-end gap-2
              pt-3 border-t border-line
            ">

              <button
                type="button"
                onClick={() =>
                  setPreviewPayslipData(null)
                }
                className={SECONDARY}
              >
                Close
              </button>

              <button
                type="button"
                onClick={() =>
                  handleDownloadPayslip(
                    previewPayslipData.calc,
                    previewPayslipData.cycle,
                    previewPayslipData.draft
                  )
                }
                className={PRIMARY}
              >
                <Icon
                  name="download"
                  className="w-4 h-4"
                />

                Download PDF
              </button>

            </div>

          </div>

        </Modal>
      )}


      {/* ======================================================
          CREATE / CONFIRM SALARY STRUCTURE
      ====================================================== */}

      {isStructureModalOpen && salaryUnlocked && (
        <Modal
          title={
            f.isConfirmed
              ? "Confirmed Salary Structure"
              : editingTargetId
                ? "Edit Salary Structure"
                : "Create Salary Structure"
          }
          subtitle={
            f.isConfirmed
              ? "This salary structure is locked and read-only."
              : "Configure employee compensation details and save as draft or confirm."
          }
          onClose={() => setIsStructureModalOpen(false)}
        >

          <form
            onSubmit={(e) => e.preventDefault()}
            className="p-5 space-y-5"
          >

            <div className="flex items-center justify-between">

              <h3 className="text-sm font-bold text-ink">
                Employee Information
              </h3>

              <StatusBadge
                label={`Grade ${f.grade}`}
                tone="accent"
              />

            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

              <label className="block">

                <span className="
                  block text-xs font-semibold
                  text-muted mb-2
                ">
                  Full Name *
                </span>

                <input
                  type="text"
                  required
                  disabled={f.isConfirmed}
                  value={f.name}
                  onChange={(event) =>
                    handleFormFieldChange(
                      "name",
                      event.target.value
                    )
                  }
                  className={INPUT}
                />

              </label>

              <label className="block">

                <span className="
                  block text-xs font-semibold
                  text-muted mb-2
                ">
                  Email *
                </span>

                <input
                  type="email"
                  required
                  disabled={f.isConfirmed}
                  value={f.email}
                  onChange={(event) =>
                    handleFormFieldChange(
                      "email",
                      event.target.value
                    )
                  }
                  className={INPUT}
                />

              </label>

              <label className="block">

                <span className="
                  block text-xs font-semibold
                  text-muted mb-2
                ">
                  Role *
                </span>

                <select
                  disabled={f.isConfirmed}
                  value={f.role}
                  onChange={(event) =>
                    handleFormFieldChange(
                      "role",
                      event.target.value
                    )
                  }
                  className={INPUT}
                >

                  {[...new Set([...ROLES, f.role])]
                    .filter(Boolean)
                    .map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}

                </select>

              </label>

              <label className="block">

                <span className="
                  block text-xs font-semibold
                  text-muted mb-2
                ">
                  Department *
                </span>

                <select
                  disabled={f.isConfirmed}
                  value={f.department}
                  onChange={(event) =>
                    handleFormFieldChange(
                      "department",
                      event.target.value
                    )
                  }
                  className={INPUT}
                >

                  {[...new Set([
                    ...DEPARTMENTS,
                    f.department
                  ])].filter(Boolean).map((department) => (
                    <option
                      key={department}
                      value={department}
                    >
                      {department}
                    </option>
                  ))}

                </select>

              </label>

            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

              <label>

                <span className="
                  block text-xs font-semibold
                  text-muted mb-2
                ">
                  Work Location
                </span>

                <select
                  disabled={f.isConfirmed}
                  value={f.location}
                  onChange={(event) =>
                    handleFormFieldChange(
                      "location",
                      event.target.value
                    )
                  }
                  className={INPUT}
                >

                  {[...new Set([
                    ...LOCATIONS,
                    f.location
                  ])].filter(Boolean).map((location) => (
                    <option
                      key={location}
                      value={location}
                    >
                      {location}
                    </option>
                  ))}

                </select>

              </label>

              <label>

                <span className="
                  block text-xs font-semibold
                  text-muted mb-2
                ">
                  Experience (Years)
                </span>

                <input
                  type="number"
                  min="0"
                  step="1"
                  disabled={f.isConfirmed}
                  value={f.experience}
                  onChange={(event) =>
                    handleFormFieldChange(
                      "experience",
                      event.target.value
                    )
                  }
                  className={INPUT}
                />

              </label>

              <label>

                <span className="
                  block text-xs font-semibold
                  text-muted mb-2
                ">
                  Annual Package (LPA) *
                </span>

                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  required
                  disabled={f.isConfirmed}
                  value={f.lpa}
                  onChange={(event) =>
                    handleLpaChange(event.target.value)
                  }
                  className={INPUT}
                />

              </label>

            </div>

            <div className="
              bg-surface2 border border-line
              rounded-xl p-4
              flex flex-wrap items-center gap-5
            ">

              <label className="
                flex items-center gap-2
                text-xs text-ink cursor-pointer
              ">

                <input
                  type="checkbox"
                  disabled={f.isConfirmed}
                  checked={f.pfApplicable}
                  onChange={(event) =>
                    handleFormFieldChange(
                      "pfApplicable",
                      event.target.checked
                    )
                  }
                />

                PF Applicable

              </label>

              <label className="
                flex items-center gap-2
                text-xs text-ink cursor-pointer
              ">

                <input
                  type="checkbox"
                  disabled={f.isConfirmed}
                  checked={f.ptApplicable}
                  onChange={(event) =>
                    handleFormFieldChange(
                      "ptApplicable",
                      event.target.checked
                    )
                  }
                />

                Professional Tax Applicable

              </label>

            </div>

            <div className="grid grid-cols-2 gap-3">

              <div className="
                bg-accent/10 border border-accent/20
                rounded-xl p-4
              ">

                <p className="text-xs text-muted">
                  Annual CTC
                </p>

                <p className="
                  font-display font-bold
                  text-xl text-accent mt-2
                ">
                  {formatCurrency(f.annualCTC || 0)}
                </p>

              </div>

              <div className="
                bg-surface2 border border-line
                rounded-xl p-4
              ">

                <p className="text-xs text-muted">
                  Monthly CTC
                </p>

                <p className="
                  font-display font-bold
                  text-xl text-ink mt-2
                ">
                  {formatCurrency(f.monthlyCTC || 0)}
                </p>

              </div>

            </div>

            <div className="
              rounded-xl border border-line overflow-hidden
            ">

              <div className="
                px-4 py-3 bg-surface2
                border-b border-line
                font-semibold text-sm text-ink
              ">
                Salary Component Breakdown
              </div>

              <table className="w-full text-xs">

                <thead className={TABLE_HEAD}>
                  <tr>
                    <th className={`${TH} text-left`}>
                      Component
                    </th>

                    <th className={`${TH} text-right`}>
                      Monthly
                    </th>

                    <th className={`${TH} text-right`}>
                      Annual
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-line/60">

                  {breakupRows.map(([label, value, strong]) => (
                    <tr
                      key={label}
                      className={
                        strong
                          ? "bg-surface2 font-bold text-ink"
                          : "text-ink"
                      }
                    >

                      <td className="px-4 py-2.5">
                        {label}
                      </td>

                      <td className="
                        px-4 py-2.5 text-right font-num
                      ">
                        {formatCurrency(value || 0)}
                      </td>

                      <td className="
                        px-4 py-2.5 text-right font-num
                      ">
                        {formatCurrency((value || 0) * 12)}
                      </td>

                    </tr>
                  ))}

                </tbody>

              </table>

            </div>

            <div className="
              flex items-center justify-end gap-2
              border-t border-line pt-4
            ">

              <button
                type="button"
                onClick={() => setIsStructureModalOpen(false)}
                className={SECONDARY}
              >
                Close
              </button>

              {!f.isConfirmed && (
                <>
                  <button
                    type="button"
                    onClick={handleSaveDraftStructure}
                    className={SECONDARY}
                  >
                    Save Draft
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenConfirmDialog}
                    className={PRIMARY}
                  >
                    <Icon
                      name="lock"
                      className="w-4 h-4"
                    />

                    Confirm & Lock
                  </button>
                </>
              )}

            </div>

          </form>

        </Modal>
      )}

    </div>
  );
};

export default PayrollView;