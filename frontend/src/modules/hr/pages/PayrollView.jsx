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

  pdf.setFillColor(225, 29, 72);
  pdf.roundedRect(16, 15, 14, 14, 2, 2, "F");

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.setTextColor(255, 255, 255);

  pdf.text("TM", 23, 23.5, { align: "center" });

  drawText(COMPANY.name, 114, 19, 11, true, "center");

  drawText(
    COMPANY.singleLineAddress,
    114,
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
        6.1,
        false,
        label ? "left" : "right"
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

  if (!draft) {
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
      `Authorized Signatory (${COMPANY.signatory})`,
      165,
      y + 11,
      7,
      false,
      "center"
    );
  } else {
    drawText(
      "Draft payroll calculation - not a finalized payslip.",
      105,
      y + 5,
      8,
      true,
      "center"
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
                    <StatusBadge
                      label={
                        isLockedCycle
                          ? "Locked Payslips"
                          : "Draft Payslips"
                      }
                      tone={
                        isLockedCycle
                          ? "good"
                          : "warn"
                      }
                    />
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

                <div className="
                  flex items-center justify-between
                  gap-4 pb-4 border-b border-[#52616b]
                ">

                  <div className="flex items-center gap-3">

                    <div className="
                      w-12 h-12 bg-rose-600
                      rounded-lg text-white font-bold
                      flex items-center justify-center
                    ">
                      TM
                    </div>

                    <div>
                      <p className="text-rose-600 font-bold text-xl">
                        Technomold
                      </p>

                      <p className="
                        text-slate-900 font-bold
                        text-[10px] tracking-wide
                      ">
                        IT SOLUTIONS PVT LTD
                      </p>
                    </div>

                  </div>

                  <div className="text-right max-w-[360px]">
                    <p className="font-bold text-sm text-slate-900">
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

                        <td className="border border-[#52616b] p-2 text-[11px]">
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

                        <td className="border border-[#52616b] p-2 text-[11px]">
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

                {!previewPayslipData.draft ? (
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
                ) : (
                  <p className="
                    text-center text-xs text-slate-600
                    border-t border-slate-300 pt-3
                  ">
                    Draft calculation — not a finalized payslip.
                  </p>
                )}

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