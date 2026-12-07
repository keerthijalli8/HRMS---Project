
import React, { useEffect, useMemo, useState } from "react";
import { jsPDF } from "jspdf";
import { apiClient, getStoredToken } from "../../../api/index.js";
import { subscribeLiveSync } from "../../../services/liveSync.js";
import { TECHNOMOLD_LOGO_BASE64 } from "../assets/logoBase64.js";

import {
  EMPLOYEES,
  getDepartmentOptions,
  resolveEmployeeIdentity,
  sameDepartment,
} from "../data.js";

import {
  Card,
  Table,
  Who,
  Pill,
  Icon,
  Pagination,
} from "../components/ui.jsx";

// ============================================================
// CONFIGURATION
// ============================================================

const MONTH = "November 2026";
const PAYROLL_DAYS = 30;
const PAGE_SIZE = 5;

const COLORS = {
  bg: "var(--bg)",
  panel: "var(--surface)",
  surface: "var(--surface2)",
  border: "var(--line)",
  text: "var(--ink)",
  muted: "var(--muted)",
  accent: "var(--accent)",
  good: "var(--good)",
  warn: "var(--warn)",
};

const num = (value) => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }
  return Number(String(value ?? 0).replace(/[₹,\s]/g, "")) || 0;
};

const round2 = (value) =>
  Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const money = (value, decimals = 2) =>
  `₹${num(value).toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;

const compactMoney = (value) => {
  const amount = num(value);
  const abs = Math.abs(amount);

  if (abs >= 10000000) {
    return `₹${(amount / 10000000).toFixed(2)}Cr`;
  }
  if (abs >= 100000) {
    return `₹${(amount / 100000).toFixed(2)}L`;
  }
  if (abs >= 1000) {
    return `₹${(amount / 1000).toFixed(2)}K`;
  }
  return money(amount, 0);
};

const pdfMoney = (value) =>
  `Rs. ${num(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const clean = (value, fallback = "Demo - Not Provided") =>
  value === null ||
  value === undefined ||
  String(value).trim() === ""
    ? fallback
    : String(value);

// ============================================================
// COMPANY DETAILS
// ============================================================

const COMPANY = {
  id: "COMP-001",
  name: "Technomold IT Solutions Pvt Ltd",
  address: "Plot No. 24, Hitech City Road, Madhapur, Hyderabad, Telangana - 500081",
  addressLine1: "Plot No. 24, Hitech City Road,",
  addressLine2: "Madhapur, Hyderabad,",
  addressLine3: "Telangana - 500081",
  cin: "U72200TG2020PTC145892",
  phone: "+91 90000 00000",
  email: "hr@technomoldit.com",
  signatory: "R. Vinay",
  logoText: "T",
};

const BRANCHES = {
  Hyderabad: {
    city: "Hyderabad",
    address:
      "Plot No. 24, Hitech City Road, Madhapur, Hyderabad, Telangana - 500081",
  },
  Bengaluru: {
    city: "Bengaluru",
    address:
      "Building 12, Outer Ring Road, Bengaluru, Karnataka - 560103",
  },
  Pune: {
    city: "Pune",
    address:
      "Office 301, Hinjawadi Phase 1, Pune, Maharashtra - 411057",
  },
  Mumbai: {
    city: "Mumbai",
    address:
      "Office 502, Andheri East, Mumbai, Maharashtra - 400093",
  },
  Chennai: {
    city: "Chennai",
    address:
      "Office 204, OMR Road, Chennai, Tamil Nadu - 600096",
  },
};

// ============================================================
// EMPLOYEE PAYROLL DATA
// ============================================================

const INITIAL_EMPLOYEE_PAYROLL = [
  {
    id: "EMP-1187",
    name: "Lokesh Kumar",
    role: "Frontend Developer",
    designation: "Frontend Developer",
    department: "Engineering",
    gross: 85000,
    basic: 34000,
    hra: 17000,
    csa: 28900,
    other: 5100,
    bonus: 0,
    epf: 4080,
    pt: 200,
    tds: 5300,
    leavesTaken: 0,
    leaveDeduction: 0,
    status: "Disbursed",
    location: "Hyderabad",
    doj: "03/01/2023",
    dob: "15/08/1998",
    gender: "Male",
    grade: "L3",
    bankName: "HDFC Bank",
    bankAccount: "501004892011",
    pan: "ABCDE4421K",
    pfNumber: "AP/HYD/0048920/000/1187",
    uan: "101248920118",
    annualCTC: 1020000,
  },
];

const INITIAL_STRUCTURES = [
  {
    id: "L3",
    designation: "Frontend Developer (Grade L3)",
    ctc: 1020000,
    gross: 85000,
    basicRate: 40,
    hraRate: 50,
    csaRate: 34,
    bonus: 0,
    epfRate: 12,
    pt: 200,
    tds: 5300,
  },
];

const INITIAL_PAYROLL_HISTORY = [
  { id: 'PAY-2026-10', month: 'October 2026', period: '01 Oct 2026 – 31 Oct 2026', paidDate: '31 Oct 2026', gross: 85000, deductions: 9580, net: 75420, status: 'Paid', ref: 'DEMO-HDFC-98112' },
  { id: 'PAY-2026-09', month: 'September 2026', period: '01 Sep 2026 – 30 Sep 2026', paidDate: '30 Sep 2026', gross: 85000, deductions: 9580, net: 75420, status: 'Paid', ref: 'DEMO-HDFC-97451' },
  { id: 'PAY-2026-08', month: 'August 2026', period: '01 Aug 2026 – 31 Aug 2026', paidDate: '31 Aug 2026', gross: 85000, deductions: 9580, net: 75420, status: 'Paid', ref: 'DEMO-HDFC-96890' },
  { id: 'PAY-2026-07', month: 'July 2026', period: '01 Jul 2026 – 31 Jul 2026', paidDate: '31 Jul 2026', gross: 85000, deductions: 9580, net: 75420, status: 'Paid', ref: 'DEMO-HDFC-96120' },
  { id: 'PAY-2026-06', month: 'June 2026', period: '01 Jun 2026 – 30 Jun 2026', paidDate: '30 Jun 2026', gross: 85000, deductions: 9580, net: 75420, status: 'Paid', ref: 'DEMO-HDFC-95431' },
  { id: 'PAY-2026-05', month: 'May 2026', period: '01 May 2026 – 31 May 2026', paidDate: '31 May 2026', gross: 85000, deductions: 9580, net: 75420, status: 'Paid', ref: 'DEMO-HDFC-94881' },
  { id: 'PAY-2026-04', month: 'April 2026', period: '01 Apr 2026 – 30 Apr 2026', paidDate: '30 Apr 2026', gross: 85000, deductions: 9580, net: 75420, status: 'Paid', ref: 'DEMO-HDFC-94110' },
  { id: 'PAY-2026-03', month: 'March 2026', period: '01 Mar 2026 – 31 Mar 2026', paidDate: '31 Mar 2026', gross: 80000, deductions: 8800, net: 71200, status: 'Paid', ref: 'DEMO-HDFC-93502' },
  { id: 'PAY-2026-02', month: 'February 2026', period: '01 Feb 2026 – 28 Feb 2026', paidDate: '28 Feb 2026', gross: 80000, deductions: 8800, net: 71200, status: 'Paid', ref: 'DEMO-HDFC-92890' },
  { id: 'PAY-2026-01', month: 'January 2026', period: '01 Jan 2026 – 31 Jan 2026', paidDate: '31 Jan 2026', gross: 80000, deductions: 8800, net: 71200, status: 'Paid', ref: 'DEMO-HDFC-92140' }
];

// ============================================================
// SALARY CALCULATIONS
// ============================================================

function calculateStructure(structure) {
  const gross = num(structure.gross);
  const basicRate = num(structure.basicRate ?? 50);
  const hraRate = num(structure.hraRate ?? 35);
  const csaRate = num(structure.csaRate ?? 25);
  const epfRate = num(structure.epfRate ?? 12);

  const basic = round2((gross * basicRate) / 100);
  const hra = round2((basic * hraRate) / 100);
  const csa = round2((gross * csaRate) / 100);
  const bonus = num(structure.bonus);
  const other = round2(gross - basic - hra - csa - bonus);
  const epf = round2((basic * epfRate) / 100);
  const pt = num(structure.pt ?? 200);
  const tds = num(structure.tds);
  const leaveDeduction = num(structure.leaveDeduction);

  const totalDeductions = round2(
    epf + pt + tds + leaveDeduction
  );

  return {
    gross,
    basic,
    hra,
    csa,
    bonus,
    other,
    epf,
    pt,
    tds,
    leaveDeduction,
    totalDeductions,
    net: round2(gross - totalDeductions),
  };
}

function normalizePayroll(employee) {
  const gross = num(employee.gross);
  const basic = num(employee.basic) || round2(gross * 0.5);
  const hra = num(employee.hra) || round2(basic * 0.35);
  const csa = round2(gross * 0.25);
  const bonus = num(employee.bonus);

  const other = round2(
    Math.max(0, gross - basic - hra - csa)
  );

  const regularEarnings = round2(
    basic + hra + csa + other
  );

  const totalEarnings = round2(regularEarnings + bonus);

  const epf = num(employee.epf);
  const pt = num(employee.pt);
  const tds = num(employee.tds);
  const leaveDeduction = num(employee.leaveDeduction);

  const totalDeductions = round2(
    epf + pt + tds + leaveDeduction
  );

  const suffix = String(employee.id)
    .replace(/\D/g, "")
    .slice(-4)
    .padStart(4, "0");

  return {
    ...employee,
    company: COMPANY,
    branch: BRANCHES[employee.location] || BRANCHES.Hyderabad,
    gross,
    basic,
    hra,
    csa,
    bonus,
    other,
    regularEarnings,
    totalEarnings,
    epf,
    pt,
    tds,
    leaveDeduction,
    totalDeductions,
    net: round2(totalEarnings - totalDeductions),
    gender: employee.gender || "Male",
    bankAccount: employee.bankAccount || "501004892011",
    pan: employee.pan || "ABCDE4421K",
    pfNumber: employee.pfNumber || "AP/HYD/0048920/000/1187",
    uan: employee.uan || "101248920118",
    esiNumber: employee.esiNumber || "Not Applicable",
    paymentMode: employee.paymentMode || "Bank Transfer",
    standardDays: employee.standardDays || PAYROLL_DAYS,
    lopDays: num(employee.leavesTaken || 0),
    payableDays:
      employee.payableDays ??
      Math.max(0, PAYROLL_DAYS - num(employee.leavesTaken || 0)),
    arrearDays: employee.arrearDays || 0,
    lopReversalDays: employee.lopReversalDays || 0,
  };
}

function gradePayslip(structure) {
  const result = calculateStructure(structure);

  return {
    id: `GRADE-${structure.id}`,
    name: `Sample Employee - Grade ${structure.id}`,
    role: structure.designation,
    department: "Salary Structure",
    grade: structure.id,
    location: "Hyderabad",
    doj: "01/01/2024",
    dob: "01/01/1998",
    gender: "M",
    bankName: "HDFC Bank",
    gross: result.gross,
    basic: result.basic,
    hra: result.hra,
    csa: result.csa,
    bonus: result.bonus,
    epf: result.epf,
    pt: result.pt,
    tds: result.tds,
    leaveDeduction: 0,
    leavesTaken: 0,
    status: "Sample",
    sample: true,
  };
}

// ============================================================
// AMOUNT IN WORDS
// ============================================================

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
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

  if (n === 0) return "Zero";

  const units = [
    [10000000, "Crore"],
    [100000, "Lakh"],
    [1000, "Thousand"],
  ];

  const result = [];

  for (const [divisor, label] of units) {
    if (n >= divisor) {
      const count = Math.floor(n / divisor);
      result.push(`${wordsBelowThousand(count)} ${label}`);
      n %= divisor;
    }
  }

  if (n > 0) {
    result.push(wordsBelowThousand(n));
  }

  return result.join(" ");
}

function amountInWords(value) {
  const amount = round2(Math.max(0, num(value)));
  const rupees = Math.floor(amount);
  const paise = Math.round((amount - rupees) * 100);

  let result = `Rupees ${numberToIndianWords(rupees)}`;

  if (paise > 0) {
    result += ` and ${numberToIndianWords(paise)} Paise`;
  }

  return `${result} Only`;
}

function getPayslipRows(employee) {
  return [
    {
      earning: "BASIC SALARY",
      amount: employee.basic,
      deduction: "EMPLOYEE EPF",
      deductionAmount: employee.epf,
    },
    {
      earning: "HOUSE RENT ALLOWANCE",
      amount: employee.hra,
      deduction: "PROFESSIONAL TAX",
      deductionAmount: employee.pt,
    },
    {
      earning: "CONVEYANCE & SPECIAL",
      amount: employee.csa,
      deduction: "TDS",
      deductionAmount: employee.tds,
    },
    {
      earning: "BONUS",
      amount: employee.bonus,
      deduction: "LEAVE DEDUCTION LOP",
      deductionAmount: employee.leaveDeduction,
    },
    {
      earning: "OTHER ALLOWANCE",
      amount: employee.other,
      deduction: "-",
      deductionAmount: null,
    },
  ];
}

// ============================================================
// REUSABLE STYLES
// ============================================================

const panelStyle = {
  background: COLORS.panel,
  border: "var(--card-border, 1px solid var(--line))",
  boxShadow: "var(--card-shadow)",
  backdropFilter: "var(--blur)",
  WebkitBackdropFilter: "var(--blur)",
  borderRadius: "var(--radius, 16px)",
  padding: 20,
  minWidth: 0,
};

const responsiveGrid = (minimum = 290) => ({
  display: "grid",
  gridTemplateColumns:
    `repeat(auto-fit, minmax(min(100%, ${minimum}px), 1fr))`,
  gap: 16,
  width: "100%",
  minWidth: 0,
});

function SingleRowGrid({ children, minCardWidth = 145 }) {
  return (
    <div
      style={{
        gridColumn: "1 / -1",
        width: "100%",
        minWidth: 0,
        overflowX: "auto",
        overflowY: "hidden",
        paddingBottom: 5,
      }}
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            `repeat(6, minmax(${minCardWidth}px, 1fr))`,
          gap: 10,
          minWidth: `calc(${minCardWidth * 6}px + 50px)`,
          width: "100%",
        }}
      >
        {children}
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  fullValue,
  description,
  accent = COLORS.accent,
  onClick,
  active = false,
}) {
  return (
    <button
      type="button"
      className={`payroll-metric-card${active ? " is-active" : ""}`}
      onClick={onClick}
      aria-pressed={active}
      title={`${label}: ${fullValue || value}`}
      style={{
        minWidth: 0,
        height: 108,
        padding: "11px 11px",
        borderRadius: 12,
        border: `1px solid ${COLORS.border}`,
        background: "var(--surface)",
        backdropFilter: "var(--blur)",
        WebkitBackdropFilter: "var(--blur)",
        boxShadow: active ? `0 0 0 1px ${accent}40, var(--card-shadow)` : "var(--card-shadow)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 4,
        overflow: "hidden",
        textAlign: "left",
        color: COLORS.text,
        cursor: "pointer",
        transition: "border-color 160ms ease, transform 160ms ease, box-shadow 160ms ease",
        borderColor: active ? accent : COLORS.border,
      }}
    >
      <div
        style={{
          fontSize: 9.5,
          color: COLORS.muted,
          fontWeight: 700,
          lineHeight: 1.3,
          minHeight: 22,
          textTransform: "uppercase",
          letterSpacing: 0.25,
        }}
      >
        {label}
      </div>

      <div
        style={{
          fontSize: "clamp(15px, 1.35vw, 19px)",
          fontWeight: 800,
          color: accent,
          lineHeight: 1.15,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
          fontVariantNumeric: "tabular-nums",
          letterSpacing: "-0.5px",
        }}
      >
        {value}
      </div>

      <div
        style={{
          fontSize: 10,
          color: COLORS.muted,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {description}
      </div>
    </button>
  );
}

function SummaryCard({
  label,
  value,
  fullValue,
  accent = COLORS.text,
  onClick,
  isActive = false,
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isActive}
      className={`payroll-summary-card${isActive ? " is-active" : ""}`}
      title={`${label}: ${fullValue || value}`}
      style={{
        background: COLORS.surface,
        border: isActive ? `1px solid ${COLORS.accent}` : `1px solid ${COLORS.border}`,
        borderRadius: 12,
        padding: "14px 12px",
        minWidth: 0,
        height: 98,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        overflow: "hidden",
        textAlign: "left",
        font: "inherit",
        color: COLORS.text,
        cursor: "pointer",
        transition: "border-color 160ms ease, transform 160ms ease, box-shadow 160ms ease",
      }}
    >
      <div
        style={{
          fontSize: 12,
          color: COLORS.muted,
          fontWeight: 500,
          lineHeight: 1.3,
        }}
      >
        {label}
      </div>

      <strong
        style={{
          fontSize: "clamp(18px, 1.6vw, 24px)",
          fontWeight: 700,
          color: accent,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {value}
      </strong>
    </button>
  );
}

function SectionHeading({ title, subtitle, action }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 16,
        marginBottom: 22,
      }}
    >
      <div>
        <h2
          style={{
            fontSize: 20,
            fontWeight: 600,
            color: COLORS.text,
            margin: 0,
          }}
        >
          {title}
        </h2>

        {subtitle && (
          <p
            style={{
              fontSize: 12,
              color: COLORS.muted,
              marginTop: 7,
            }}
          >
            {subtitle}
          </p>
        )}
      </div>

      {action}
    </div>
  );
}

// ============================================================
// MODAL
// ============================================================

function Dialog({ title, children, onClose }) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(0,0,0,0.78)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 8,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          background: "var(--card-bg, var(--drawer-bg))",
          color: COLORS.text,
          border: `1px solid ${COLORS.border}`,
          backdropFilter: "var(--blur)",
          WebkitBackdropFilter: "var(--blur)",
          borderRadius: 16,
          width: "100%",
          maxWidth: 1120,
          maxHeight: "94dvh",
          overflowY: "auto",
          overscrollBehavior: "contain",
          padding: 16,
        }}
      >
        <div className="flex items-center justify-between gap-3 mb-5">
          <h2 className="text-lg font-bold min-w-0 truncate">{title}</h2>

          <button
            type="button"
            className="btn2 shrink-0 min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-0 inline-flex items-center justify-center"
            onClick={onClose}
            aria-label="Close modal"
          >
            <Icon k="close" />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}

function CompanyLogo() {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "flex-start",
      }}
    >
      <img
        src={TECHNOMOLD_LOGO_BASE64}
        alt="Technomold IT Solutions Pvt Ltd"
        style={{
          height: 46,
          width: "auto",
          maxWidth: 230,
          objectFit: "contain",
          display: "block",
        }}
      />
    </div>
  );
}

// ============================================================
// PDF PAYSLIP (OFFICIAL TECHNOMOLD PAYSLIP TEMPLATE)
// ============================================================

const cleanSlip = (value) => clean(value, "Not Provided");

function downloadPayslip(rawEmployee) {
  const employee = normalizePayroll(rawEmployee);
  const monthUpper = (employee.month || MONTH).toUpperCase();

  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const left = 12;
  const right = 198;
  const width = right - left; // 186mm
  const top = 14;
  const bottom = 198;
  const docHeight = bottom - top; // 184mm matching official layout

  const drawText = (
    text,
    x,
    y,
    size = 8,
    fontStyle = "normal",
    align = "left",
    color = [26, 26, 26],
    fontName = "helvetica"
  ) => {
    pdf.setFont(fontName, fontStyle);
    pdf.setFontSize(size);
    pdf.setTextColor(color[0], color[1], color[2]);
    pdf.text(String(text), x, y, { align });
  };

  const line = (x1, y1, x2, y2, color = [68, 68, 68], lineWidth = 0.25) => {
    pdf.setDrawColor(color[0], color[1], color[2]);
    pdf.setLineWidth(lineWidth);
    pdf.line(x1, y1, x2, y2);
  };

  // 1. OUTER BORDER BOX
  pdf.setDrawColor(51, 51, 51);
  pdf.setLineWidth(0.32);
  pdf.rect(left, top, width, docHeight);

  // 2. HEADER SECTION: Official Logo Left + Company Info Right
  try {
    // 4.42 aspect ratio (width 58mm, height 13.1mm)
    pdf.addImage(TECHNOMOLD_LOGO_BASE64, "PNG", 16.5, 18.2, 58, 13.1);
  } catch (err) {
    console.warn("Logo draw error:", err);
  }

  const infoX = 86;
  drawText(COMPANY.name, infoX, 20.5, 10, "bold", "left", [26, 26, 26]);
  drawText(COMPANY.address, infoX, 25.2, 7.5, "normal", "left", [77, 77, 77]);
  drawText(
    `CIN: ${COMPANY.cin}  |  Email: ${COMPANY.email}`,
    infoX,
    29.3,
    7,
    "normal",
    "left",
    [115, 115, 115]
  );

  // Header bottom divider
  line(left, 34, right, 34, [68, 68, 68], 0.3);

  // 3. TITLE STRIP: EMPLOYEE PAYSLIP - MONTH YEAR
  drawText(
    `EMPLOYEE PAYSLIP - ${monthUpper}`,
    left + width / 2,
    40,
    10.5,
    "bold",
    "center",
    [26, 26, 26]
  );
  line(left, 43.2, right, 43.2, [68, 68, 68], 0.28);

  // 4. EMPLOYEE DETAILS TABLE (4 columns, 8 rows)
  const employeeRows = [
    ["Employee ID", employee.id, "Date of Joining", employee.doj],
    ["Employee Name", employee.name, "Date of Birth", employee.dob],
    ["Designation", employee.role, "Gender", employee.gender],
    ["Department", employee.department, "Grade", employee.grade],
    ["Bank Name", employee.bankName, "Location", employee.location],
    ["Bank Account", employee.bankAccount, "PAN", employee.pan],
    ["PF Number", employee.pfNumber, "UAN", employee.uan],
    ["ESI Number", employee.esiNumber, "Payment Mode", employee.paymentMode],
  ];

  const colX = [12, 44, 101, 139, 198];
  const rowHeight = 5.4;
  let y = 43.2;

  for (let i = 1; i < colX.length - 1; i++) {
    line(colX[i], y, colX[i], y + rowHeight * employeeRows.length, [68, 68, 68], 0.22);
  }

  employeeRows.forEach((row) => {
    drawText(row[0], colX[0] + 2.2, y + 3.8, 7.5, "bold", "left", [34, 34, 34]);

    const value1 = pdf.splitTextToSize(cleanSlip(row[1]), colX[2] - colX[1] - 4)[0];
    drawText(value1, colX[1] + 2.2, y + 3.8, 7.5, "normal", "left", [51, 51, 51]);

    drawText(row[2], colX[2] + 2.2, y + 3.8, 7.5, "bold", "left", [34, 34, 34]);

    const value2 = pdf.splitTextToSize(cleanSlip(row[3]), colX[4] - colX[3] - 4)[0];
    drawText(value2, colX[3] + 2.2, y + 3.8, 7.5, "normal", "left", [51, 51, 51]);

    y += rowHeight;
    line(left, y, right, y, [68, 68, 68], 0.22);
  });

  // 5. DAYS SUMMARY STRIP
  const attHeight = 6.4;
  drawText(
    `Standard Days: ${employee.standardDays}   Payable Days: ${employee.payableDays}   LOP Days: ${employee.lopDays}   Arrear Days: ${employee.arrearDays}`,
    left + width / 2,
    y + 4.3,
    8,
    "bold",
    "center",
    [26, 26, 26]
  );
  y += attHeight;
  line(left, y, right, y, [68, 68, 68], 0.25);

  // 6. SALARY BREAKDOWN TABLE (7 columns)
  const x = [12, 53, 76, 99, 119, 140, 174, 198];
  const tableHeaderHeight = 6.4;

  // Header fill: #daf0ee
  pdf.setFillColor(218, 240, 238);
  pdf.rect(left, y, width, tableHeaderHeight, "F");

  for (let i = 1; i < x.length - 1; i++) {
    line(x[i], y, x[i], y + tableHeaderHeight, [68, 68, 68], 0.22);
  }

  const headers = [
    "EARNINGS",
    "MONTHLY",
    "CURRENT",
    "ARREAR",
    "TOTAL",
    "DEDUCTIONS",
    "TOTAL",
  ];

  headers.forEach((header, i) => {
    drawText(
      header,
      i === 0 || i === 5 ? x[i] + 2 : (x[i] + x[i + 1]) / 2,
      y + 4.3,
      7,
      "bold",
      i === 0 || i === 5 ? "left" : "center",
      [34, 34, 34]
    );
  });

  y += tableHeaderHeight;
  line(left, y, right, y, [68, 68, 68], 0.22);

  const rows = getPayslipRows(employee);
  const dataRowHeight = 5.6;

  rows.forEach((row) => {
    const values = [
      row.earning,
      pdfMoney(row.amount),
      pdfMoney(row.amount),
      pdfMoney(0),
      pdfMoney(row.amount),
      row.deduction || "-",
      row.deductionAmount === null ? "-" : pdfMoney(row.deductionAmount),
    ];

    for (let i = 1; i < x.length - 1; i++) {
      line(x[i], y, x[i], y + dataRowHeight, [68, 68, 68], 0.22);
    }

    values.forEach((value, i) => {
      const text = pdf.splitTextToSize(value, x[i + 1] - x[i] - 3)[0];
      drawText(text, x[i] + 2, y + 3.9, 6.8, "normal", "left", [40, 40, 40]);
    });

    y += dataRowHeight;
    line(left, y, right, y, [68, 68, 68], 0.22);
  });

  // Totals Row: GROSS EARNINGS | TOTAL DEDUCTIONS
  const totalsHeight = 5.8;
  for (let i = 1; i < x.length - 1; i++) {
    line(x[i], y, x[i], y + totalsHeight, [68, 68, 68], 0.22);
  }

  const totals = [
    "GROSS EARNINGS",
    pdfMoney(employee.totalEarnings),
    pdfMoney(employee.totalEarnings),
    pdfMoney(0),
    pdfMoney(employee.totalEarnings),
    "TOTAL DEDUCTIONS",
    pdfMoney(employee.totalDeductions),
  ];

  totals.forEach((value, i) => {
    const text = pdf.splitTextToSize(value, x[i + 1] - x[i] - 3)[0];
    drawText(text, x[i] + 2, y + 4.1, 7, "bold", "left", [26, 26, 26]);
  });

  y += totalsHeight;
  line(left, y, right, y, [68, 68, 68], 0.25);

  // 7. NET PAY STRIP (#daf0ee)
  const netHeight = 7.8;
  pdf.setFillColor(218, 240, 238);
  pdf.rect(left, y, width, netHeight, "F");

  drawText("NET PAY", left + 5, y + 5.2, 10, "bold", "left", [26, 26, 26]);
  drawText(pdfMoney(employee.net), right - 12, y + 5.3, 11, "bold", "right", [26, 26, 26]);

  y += netHeight;
  line(left, y, right, y, [68, 68, 68], 0.25);

  // 8. AMOUNT IN WORDS
  drawText("AMOUNT IN WORDS:", left + 5, y + 5.2, 7.5, "bold", "left", [34, 34, 34]);
  const wrappedWords = pdf.splitTextToSize(amountInWords(employee.net), 170);
  drawText(wrappedWords, left + 5, y + 10, 8, "normal", "left", [34, 34, 34]);

  // 9. AUTHORIZED SIGNATORY BLOCK (Bottom Right inside box)
  drawText(COMPANY.signatory, 161, bottom - 19.5, 14, "bold", "center", [34, 34, 34], "courier");
  line(134, bottom - 16.5, 189, bottom - 16.5, [34, 34, 34], 0.28);
  drawText(
    `Authorized Signatory ${COMPANY.signatory}`,
    161.5,
    bottom - 12.2,
    7.5,
    "normal",
    "center",
    [34, 34, 34]
  );
  drawText(COMPANY.name, 161.5, bottom - 8.2, 7.5, "normal", "center", [34, 34, 34]);

  // Outer border crisp redraw
  pdf.setDrawColor(51, 51, 51);
  pdf.setLineWidth(0.32);
  pdf.rect(left, top, width, docHeight);

  pdf.save(
    `Technomold-Payslip-${employee.id}-${monthUpper.replace(/\s+/g, "-")}.pdf`
  );
}

function printPayslipDocument(rawEmployee) {
  const employee = normalizePayroll(rawEmployee);
  const monthUpper = (employee.month || MONTH).toUpperCase();
  const rows = getPayslipRows(employee);
  const printWin = window.open("", "_blank", "width=900,height=780");
  if (!printWin) return;

  const esc = (v) =>
    String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const infoRowsHtml = [
    ["Employee ID", employee.id, "Date of Joining", employee.doj],
    ["Employee Name", employee.name, "Date of Birth", employee.dob],
    ["Designation", employee.role, "Gender", employee.gender],
    ["Department", employee.department, "Grade", employee.grade],
    ["Bank Name", employee.bankName, "Location", employee.location],
    ["Bank Account", employee.bankAccount, "PAN", employee.pan],
    ["PF Number", employee.pfNumber, "UAN", employee.uan],
    ["ESI Number", employee.esiNumber, "Payment Mode", employee.paymentMode],
  ]
    .map(
      (r) => `
      <tr>
        <td class="lbl">${esc(r[0])}</td>
        <td>${esc(cleanSlip(r[1]))}</td>
        <td class="lbl">${esc(r[2])}</td>
        <td>${esc(cleanSlip(r[3]))}</td>
      </tr>`
    )
    .join("");

  const salRowsHtml = rows
    .map(
      (r) => `
      <tr>
        <td>${esc(r.earning)}</td>
        <td>${esc(pdfMoney(r.amount))}</td>
        <td>${esc(pdfMoney(r.amount))}</td>
        <td>${esc(pdfMoney(0))}</td>
        <td>${esc(pdfMoney(r.amount))}</td>
        <td>${esc(r.deduction || "-")}</td>
        <td>${r.deductionAmount === null ? "-" : esc(pdfMoney(r.deductionAmount))}</td>
      </tr>`
    )
    .join("");

  printWin.document.open();
  printWin.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Technomold Payslip - ${esc(monthUpper)}</title>
  <style>
    @page { size: A4 portrait; margin: 15mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 20px; font-family: Arial, Helvetica, sans-serif; color: #1a1a1a; background: #fff; }
    .sheet { max-width: 780px; margin: 0 auto; border: 1.4px solid #333; background: #fff; }
    .header { display: flex; justify-content: space-between; align-items: center; padding: 14px 20px; border-bottom: 1.2px solid #444; gap: 16px; }
    .header img { height: 46px; width: auto; max-width: 240px; object-fit: contain; display: block; }
    .address { text-align: left; font-size: 10px; color: #4d4d4d; line-height: 1.45; }
    .comp-name { font-size: 13px; font-weight: 700; color: #111; margin-bottom: 2px; }
    .title { text-align: center; padding: 8px; font-size: 13px; font-weight: 700; border-bottom: 1px solid #444; letter-spacing: 0.4px; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    td, th { border: 1px solid #444; padding: 5px 8px; text-align: left; }
    .lbl { font-weight: 700; width: 19%; color: #222; }
    .days { text-align: center; padding: 6px; font-size: 11px; font-weight: 700; border-bottom: 1px solid #444; }
    thead th { background: #daf0ee; font-weight: 700; font-size: 9.5px; }
    .gross td { font-weight: 700; }
    .net { display: flex; justify-content: space-between; align-items: center; padding: 8px 18px; background: #daf0ee; font-weight: 700; border-top: 1px solid #444; border-bottom: 1px solid #444; }
    .net-lbl { font-size: 13px; }
    .net-val { font-size: 14px; }
    .bottom { padding: 14px 18px 20px; display: flex; flex-direction: column; justify-content: space-between; min-height: 145px; }
    .words { font-size: 10.5px; line-height: 1.5; }
    .sig-wrap { display: flex; justify-content: flex-end; margin-top: 32px; }
    .sig-box { text-align: center; min-width: 210px; }
    .sig-name { font-family: "Courier New", Courier, monospace; font-size: 19px; font-weight: 700; margin-bottom: 4px; }
    .sig-line { border-top: 1px solid #222; margin-bottom: 5px; }
    .sig-role { font-size: 10px; line-height: 1.35; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <img src="${TECHNOMOLD_LOGO_BASE64}" alt="Technomold IT Solutions Pvt Ltd" />
      <div class="address">
        <div class="comp-name">${esc(COMPANY.name)}</div>
        <div>${esc(COMPANY.address)}</div>
        <div style="font-size:9px;color:#666;margin-top:2px;">CIN: ${esc(COMPANY.cin)}  |  Email: ${esc(COMPANY.email)}</div>
      </div>
    </div>
    <div class="title">EMPLOYEE PAYSLIP - ${esc(monthUpper)}</div>
    <table><tbody>${infoRowsHtml}</tbody></table>
    <div class="days">Standard Days: ${employee.standardDays} &nbsp;&nbsp; Payable Days: ${employee.payableDays} &nbsp;&nbsp; LOP Days: ${employee.lopDays} &nbsp;&nbsp; Arrear Days: ${employee.arrearDays}</div>
    <table>
      <thead>
        <tr>
          <th>EARNINGS</th><th>MONTHLY</th><th>CURRENT</th><th>ARREAR</th><th>TOTAL</th><th>DEDUCTIONS</th><th>TOTAL</th>
        </tr>
      </thead>
      <tbody>
        ${salRowsHtml}
        <tr class="gross">
          <td>GROSS EARNINGS</td>
          <td>${esc(pdfMoney(employee.totalEarnings))}</td>
          <td>${esc(pdfMoney(employee.totalEarnings))}</td>
          <td>${esc(pdfMoney(0))}</td>
          <td>${esc(pdfMoney(employee.totalEarnings))}</td>
          <td>TOTAL DEDUCTIONS</td>
          <td>${esc(pdfMoney(employee.totalDeductions))}</td>
        </tr>
      </tbody>
    </table>
    <div class="net">
      <span class="net-lbl">NET PAY</span>
      <span class="net-val">${esc(pdfMoney(employee.net))}</span>
    </div>
    <div class="bottom">
      <div class="words"><strong>AMOUNT IN WORDS:</strong><br/>${esc(amountInWords(employee.net))}</div>
      <div class="sig-wrap">
        <div class="sig-box">
          <div class="sig-name">${esc(COMPANY.signatory)}</div>
          <div class="sig-line"></div>
          <div class="sig-role">Authorized Signatory ${esc(COMPANY.signatory)}<br/>${esc(COMPANY.name)}</div>
        </div>
      </div>
    </div>
  </div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 300); };</script>
</body>
</html>`);
  printWin.document.close();
}

// ============================================================
// PAYSLIP PREVIEW (MATCHES OFFICIAL PRINT & PDF PAYSLIP)
// ============================================================

function PayslipPreview({ employee: rawEmployee, onClose, show }) {
  const employee = normalizePayroll(rawEmployee);
  const monthUpper = (employee.month || MONTH).toUpperCase();
  const rows = getPayslipRows(employee);

  const cell = {
    border: "1px solid #444",
    padding: "6px 9px",
    fontSize: 11.5,
    color: "#222",
    verticalAlign: "middle",
    overflowWrap: "anywhere",
  };

  const labelCell = {
    ...cell,
    fontWeight: 700,
    background: "#ffffff",
    color: "#1a1a1a",
  };

  const headerCell = {
    ...cell,
    background: "#daf0ee",
    fontWeight: 700,
    textAlign: "left",
    fontSize: 10.5,
    color: "#1a1a1a",
  };

  const amountCell = {
    ...cell,
    textAlign: "left",
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  };

  const details = [
    ["Employee ID", employee.id, "Date of Joining", employee.doj],
    ["Employee Name", employee.name, "Date of Birth", employee.dob],
    ["Designation", employee.role, "Gender", employee.gender],
    ["Department", employee.department, "Grade", employee.grade],
    ["Bank Name", employee.bankName, "Location", employee.location],
    ["Bank Account", employee.bankAccount, "PAN", employee.pan],
    ["PF Number", employee.pfNumber, "UAN", employee.uan],
    ["ESI Number", employee.esiNumber, "Payment Mode", employee.paymentMode],
  ];

  return (
    <Dialog
      title={`Payslip Preview - ${employee.name}`}
      onClose={onClose}
    >
      <div
        style={{
          background: "#fff",
          color: "#1a1a1a",
          border: "1.4px solid #333",
          maxWidth: 860,
          margin: "0 auto",
          boxShadow: "0 4px 20px rgba(0,0,0,0.16)",
        }}
      >
        {/* Top Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 16,
            padding: "16px 24px",
            borderBottom: "1.2px solid #444",
          }}
        >
          <CompanyLogo />

          <div
            style={{
              textAlign: "left",
              minWidth: 0,
              lineHeight: 1.45,
            }}
          >
            <div
              style={{
                fontSize: 14,
                fontWeight: 700,
                color: "#111",
                marginBottom: 2,
              }}
            >
              {COMPANY.name}
            </div>
            <div style={{ fontSize: 11, color: "#4d4d4d" }}>
              {COMPANY.address}
            </div>
            <div style={{ fontSize: 10, color: "#666", marginTop: 2 }}>
              CIN: {COMPANY.cin} &nbsp;|&nbsp; Email: {COMPANY.email}
            </div>
          </div>
        </div>

        {/* Title */}
        <div
          style={{
            textAlign: "center",
            padding: "9px 16px",
            fontSize: 14,
            fontWeight: 700,
            borderBottom: "1px solid #444",
            background: "#ffffff",
            color: "#1a1a1a",
            letterSpacing: "0.03em",
          }}
        >
          EMPLOYEE PAYSLIP - {monthUpper}
        </div>

        {/* Employee Details 4-Column Table */}
        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              minWidth: 640,
              borderCollapse: "collapse",
              tableLayout: "fixed",
            }}
          >
            <colgroup>
              <col style={{ width: "19%" }} />
              <col style={{ width: "31%" }} />
              <col style={{ width: "19%" }} />
              <col style={{ width: "31%" }} />
            </colgroup>

            <tbody>
              {details.map((row, index) => (
                <tr key={index}>
                  <td style={labelCell}>{row[0]}</td>
                  <td style={cell}>{cleanSlip(row[1])}</td>
                  <td style={labelCell}>{row[2]}</td>
                  <td style={cell}>{cleanSlip(row[3])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Attendance Summary Strip */}
        <div
          style={{
            background: "#ffffff",
            borderBottom: "1px solid #444",
            padding: "7px 16px",
            fontSize: 12,
            fontWeight: 700,
            color: "#1a1a1a",
            textAlign: "center",
          }}
        >
          Standard Days: {employee.standardDays} &nbsp;&nbsp; Payable Days: {employee.payableDays} &nbsp;&nbsp; LOP Days: {employee.lopDays} &nbsp;&nbsp; Arrear Days: {employee.arrearDays}
        </div>

        {/* Earnings & Deductions Table */}
        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              minWidth: 700,
              borderCollapse: "collapse",
            }}
          >
            <thead>
              <tr>
                {[
                  "EARNINGS",
                  "MONTHLY",
                  "CURRENT",
                  "ARREAR",
                  "TOTAL",
                  "DEDUCTIONS",
                  "TOTAL",
                ].map((heading, idx) => (
                  <th key={`${heading}-${idx}`} style={headerCell}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {rows.map((row) => (
                <tr key={row.earning}>
                  <td style={cell}>{row.earning}</td>
                  <td style={amountCell}>{pdfMoney(row.amount)}</td>
                  <td style={amountCell}>{pdfMoney(row.amount)}</td>
                  <td style={amountCell}>{pdfMoney(0)}</td>
                  <td style={amountCell}>{pdfMoney(row.amount)}</td>
                  <td style={cell}>{row.deduction || "-"}</td>
                  <td style={amountCell}>
                    {row.deductionAmount === null ? "-" : pdfMoney(row.deductionAmount)}
                  </td>
                </tr>
              ))}

              <tr style={{ background: "#ffffff" }}>
                <td style={labelCell}>GROSS EARNINGS</td>
                <td style={{ ...amountCell, fontWeight: 700 }}>
                  {pdfMoney(employee.totalEarnings)}
                </td>
                <td style={{ ...amountCell, fontWeight: 700 }}>
                  {pdfMoney(employee.totalEarnings)}
                </td>
                <td style={{ ...amountCell, fontWeight: 700 }}>
                  {pdfMoney(0)}
                </td>
                <td style={{ ...amountCell, fontWeight: 700 }}>
                  {pdfMoney(employee.totalEarnings)}
                </td>
                <td style={labelCell}>TOTAL DEDUCTIONS</td>
                <td style={{ ...amountCell, fontWeight: 700 }}>
                  {pdfMoney(employee.totalDeductions)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Net Pay Strip */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "9px 18px",
            background: "#daf0ee",
            borderBottom: "1px solid #444",
          }}
        >
          <strong
            style={{
              fontSize: 13.5,
              color: "#1a1a1a",
            }}
          >
            NET PAY
          </strong>

          <strong
            style={{
              fontSize: 15,
              color: "#1a1a1a",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {pdfMoney(employee.net)}
          </strong>
        </div>

        {/* Amount in Words + Signatory */}
        <div
          style={{
            padding: "14px 20px 22px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            minHeight: 150,
            background: "#ffffff",
          }}
        >
          <div>
            <strong style={{ fontSize: 11, color: "#1a1a1a" }}>
              AMOUNT IN WORDS:
            </strong>
            <p
              style={{
                margin: "4px 0 0",
                fontSize: 12,
                color: "#222",
              }}
            >
              {amountInWords(employee.net)}
            </p>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              marginTop: 28,
            }}
          >
            <div style={{ textAlign: "center", minWidth: 220 }}>
              <div
                style={{
                  fontFamily: '"Courier New", Courier, monospace',
                  fontSize: 21,
                  fontWeight: 700,
                  color: "#222",
                  marginBottom: 4,
                }}
              >
                {COMPANY.signatory}
              </div>
              <div style={{ borderTop: "1px solid #222", marginBottom: 5 }} />
              <div style={{ fontSize: 10.5, color: "#222", lineHeight: 1.35 }}>
                Authorized Signatory {COMPANY.signatory}
                <br />
                {COMPANY.name}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-3 mt-5">
        <button
          type="button"
          className="btn2"
          onClick={() => printPayslipDocument(employee)}
        >
          Print
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            try {
              downloadPayslip(employee);
              show?.("Payslip PDF generated successfully.");
            } catch (error) {
              console.error("Payslip PDF error:", error);
              show?.("Unable to generate payslip PDF.");
            }
          }}
        >
          Download PDF
        </button>
      </div>
    </Dialog>
  );
}

// ============================================================
// SALARY STRUCTURE TABLE - UPDATED LAYOUT
// ============================================================

function SalaryStructureGrid({ structures, onPreview }) {
  const headings = [
    "DESIGNATION",
    "ANNUAL CTC",
    "MONTHLY GROSS",
    "BASIC (50%)",
    "HRA (35%)",
    "CSA (25%)",
    "EPF (12%)",
    "PT",
    "LEAVE POLICY (LOP)",
    "PAYSLIP",
  ];

  const tdStyle = {
    padding: "17px 13px",
    borderBottom: `1px dashed ${COLORS.border}`,
    fontSize: 12,
    whiteSpace: "nowrap",
    color: COLORS.text,
  };

  return (
    <div style={{ width: "100%", overflowX: "auto" }}>
      <table
        style={{
          width: "100%",
          minWidth: 1250,
          borderCollapse: "collapse",
          tableLayout: "auto",
        }}
      >
        <thead>
          <tr>
            {headings.map((heading) => (
              <th
                key={heading}
                style={{
                  padding: "16px 13px",
                  textAlign: "left",
                  fontSize: 11,
                  fontWeight: 800,
                  color: COLORS.muted,
                  whiteSpace: "nowrap",
                  borderBottom: `1px dashed ${COLORS.border}`,
                }}
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {structures.map((structure) => {
            const result = calculateStructure(structure);

            return (
              <tr key={structure.id}>
                <td
                  style={{
                    ...tdStyle,
                    fontWeight: 800,
                    whiteSpace: "normal",
                    minWidth: 190,
                  }}
                >
                  {structure.designation}
                </td>

                <td style={tdStyle}>
                  {money(structure.ctc, 0)}
                </td>

                <td style={tdStyle}>
                  {money(result.gross, 0)}
                </td>

                <td style={tdStyle}>
                  {money(result.basic)}
                </td>

                <td style={tdStyle}>
                  {money(result.hra)}
                </td>

                <td style={tdStyle}>
                  {money(result.csa)}
                </td>

                <td style={tdStyle}>
                  {money(result.epf)}
                </td>

                <td style={tdStyle}>
                  {money(result.pt, 0)}
                </td>

                <td
                  style={{
                    ...tdStyle,
                    color: COLORS.warn,
                    fontWeight: 700,
                  }}
                >
                  Per Day Basic / 30 Days
                </td>

                <td style={tdStyle}>
                  <button
                    type="button"
                    className="btn2"
                    title="Preview Payslip"
                    onClick={() =>
                      onPreview(gradePayslip(structure))
                    }
                  >
                    <Icon k="eye" />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ============================================================
// PAYROLL PROCESSING
// ============================================================

const workflowStages = [
  {
    title: "Attendance & Shift Lock",
    short: "Attendance",
    description: "Biometric Attendance & Shift Lock",
  },
  {
    title: "Leave & LOP Sync",
    short: "Leave & LOP",
    description: "Leave & Loss-of-Pay Sync",
  },
  {
    title: "Salary Computation",
    short: "Earnings",
    description: "Basic, HRA, CSA, Bonus & Allowances",
  },
  {
    title: "Statutory Deductions",
    short: "Deductions",
    description: "EPF, PT, TDS & Leave Deductions",
  },
  {
    title: "Payroll Authorization",
    short: "Authorization",
    description: "Super Admin Authorization",
  },
  {
    title: "Salary Disbursement",
    short: "Disbursement",
    description: "Bank Transfer & Payslip Dispatch",
  },
];

function PayrollProcessingPanel({
  runStage,
  payrollList,
  onAdvance,
  onSelectKpi,
  activePayrollKpi = "All",
  focusSignoff = false,
}) {
  const progress = Math.round((runStage / 6) * 100);
  const totalEmployees = payrollList.length;

  const disbursedEmployees = payrollList.filter(
    (employee) => employee.status === "Disbursed"
  ).length;

  const pendingEmployees = totalEmployees - disbursedEmployees;

  const processedPercentage = totalEmployees
    ? Math.round((disbursedEmployees / totalEmployees) * 100)
    : 0;

  const totalGross = payrollList.reduce(
    (sum, employee) => sum + employee.totalEarnings,
    0
  );

  const totalDeductions = payrollList.reduce(
    (sum, employee) => sum + employee.totalDeductions,
    0
  );

  const totalNet = payrollList.reduce(
    (sum, employee) => sum + employee.net,
    0
  );

  return (
    <section
      id="pay-proc"
      className={focusSignoff ? 'notification-focus' : ''}
      style={{
        gridColumn: "1 / -1",
        width: "100%",
        minWidth: 0,
        padding: "24px 22px",
        borderRadius: "var(--radius, 18px)",
        background: "var(--surface)",
        border: "var(--card-border, 1px solid var(--line))",
        boxShadow: "var(--card-shadow)",
        backdropFilter: "var(--blur)",
        WebkitBackdropFilter: "var(--blur)",
        color: COLORS.text,
      }}
    >
      <SectionHeading
        title="Monthly Payroll Processing"
        subtitle={`${MONTH} Payroll Run`}
        action={
          <span
            style={{
              padding: "9px 17px",
              borderRadius: 25,
              background: "color-mix(in srgb, var(--accent) 14%, transparent)",
              color: COLORS.accent,
              border: "1px solid color-mix(in srgb, var(--accent) 40%, transparent)",
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {runStage >= 6
              ? "Workflow Completed (Demo)"
              : "Payroll In Progress"}
          </span>
        }
      />

      <div style={{ marginBottom: 25 }}>
        <div className="flex justify-between items-center mb-3">
          <b className="text-sm">Payroll Processing Progress</b>
          <b style={{ color: COLORS.accent }}>{progress}%</b>
        </div>

        <div
          style={{
            height: 8,
            background: "var(--surface2)",
            borderRadius: 10,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${progress}%`,
              height: "100%",
              background:
                "linear-gradient(90deg, var(--accent), var(--accent2))",
              transition: "width 0.3s ease",
            }}
          />
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 16 }}>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              overflowX: "auto",
              padding: "7px 0 16px",
            }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(6, minmax(90px, 1fr))",
                minWidth: 570,
              }}
            >
              {workflowStages.map((stage, index) => {
                const number = index + 1;
                const completed = number < runStage;
                const active = number === runStage;

                return (
                  <div
                    key={stage.title}
                    style={{ textAlign: "center" }}
                  >
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: "50%",
                        margin: "0 auto 10px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: completed
                          ? COLORS.good
                          : active
                          ? "var(--accent)"
                          : "var(--surface2)",
                        color:
                          completed || active
                            ? "var(--on-accent)"
                            : "var(--muted)",
                        fontWeight: 700,
                      }}
                    >
                      {completed ? "✓" : number}
                    </div>

                    <span
                      style={{
                        fontSize: 11,
                        color: active
                          ? COLORS.accent
                          : "var(--muted)",
                      }}
                    >
                      {stage.short}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div style={panelStyle}>
            <h3 className="font-bold mb-4">
              Processing Checklist
            </h3>

            {workflowStages.map((stage, index) => {
              const number = index + 1;
              const completed = number < runStage;
              const active = number === runStage;

              return (
                <div
                  key={stage.title}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 12,
                    padding: "13px 0",
                    borderBottom: "1px solid var(--line)",
                  }}
                >
                  <span style={{ fontSize: 12 }}>
                    {number}. {stage.description}
                  </span>

                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                      color: completed
                        ? COLORS.good
                        : active
                        ? "var(--accent)"
                        : COLORS.warn,
                    }}
                  >
                    {completed
                      ? "✓ Completed"
                      : active
                      ? "● Active"
                      : "● Pending"}
                  </span>
                </div>
              );
            })}

            <button
              type="button"
              className="btn mt-4"
              onClick={onAdvance}
              disabled={runStage >= 6}
            >
              {runStage >= 6
                ? "Workflow Complete"
                : "Advance Demo Workflow"}
            </button>

            <p className="text-xs text-muted mt-3">
              Demo workflow only. No actual salary transfer occurs.
            </p>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gap: 18,
            minWidth: 0,
            alignContent: "start",
          }}
        >
          <div style={panelStyle}>
            <h3 className="font-bold mb-4">Payroll Summary</h3>

            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(min(100%, 170px), 1fr))",
                gap: 12,
              }}
            >
              <SummaryCard
                label="Employees"
                value={totalEmployees}
                isActive={activePayrollKpi === "All"}
                onClick={() => onSelectKpi?.("Employees")}
              />

              <SummaryCard
                label="Gross Earnings"
                value={compactMoney(totalGross)}
                fullValue={money(totalGross)}
                accent={COLORS.accent}
                isActive={activePayrollKpi === "Gross Earnings"}
                onClick={() => onSelectKpi?.("Gross Earnings")}
              />

              <SummaryCard
                label="Deductions"
                value={compactMoney(totalDeductions)}
                fullValue={money(totalDeductions)}
                accent={COLORS.warn}
                isActive={activePayrollKpi === "Deductions"}
                onClick={() => onSelectKpi?.("Deductions")}
              />

              <SummaryCard
                label="Net Payable"
                value={compactMoney(totalNet)}
                fullValue={money(totalNet)}
                accent={COLORS.good}
                isActive={activePayrollKpi === "Net Payable"}
                onClick={() => onSelectKpi?.("Net Payable")}
              />
            </div>
          </div>

          <div style={panelStyle}>
            <h3 className="font-bold mb-4">
              Payroll Run Insights
            </h3>

            <div className="flex flex-wrap items-center justify-center gap-6">
              <div
                style={{
                  width: 145,
                  height: 145,
                  borderRadius: "50%",
                  background: `conic-gradient(
                    #4fdb91 0% ${processedPercentage}%,
                    #9258df ${processedPercentage}% 100%
                  )`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <div
                  style={{
                    width: 108,
                    height: 108,
                    borderRadius: "50%",
                    background: COLORS.panel,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <b style={{ fontSize: 25 }}>
                    {processedPercentage}%
                  </b>

                  <span
                    style={{
                      fontSize: 11,
                      color: COLORS.muted,
                    }}
                  >
                    Disbursed
                  </span>
                </div>
              </div>

              <div style={{ fontSize: 12, lineHeight: 2.4 }}>
                <div>
                  <span style={{ color: COLORS.good }}>●</span>{" "}
                  Disbursed: {disbursedEmployees}
                </div>

                <div>
                  <span style={{ color: "#9258df" }}>●</span>{" "}
                  Pending: {pendingEmployees}
                </div>

                <div>Total Employees: {totalEmployees}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ============================================================
// MAIN PAYROLL PAGE
// ============================================================

export default function PayrollPage({
  logAction,
  show,
  activeTab,
  notificationTarget,
  clearNotificationTarget,
}) {
  const [activeSubmenu, setActiveSubmenu] = useState(
    activeTab || "overview"
  );
  const [activePayrollKpi, setActivePayrollKpi] = useState("All");

  const [structures, setStructures] = useState(
    INITIAL_STRUCTURES
  );

  const [payrollList, setPayrollList] = useState(() =>
    INITIAL_EMPLOYEE_PAYROLL.map((employee) => {
      const resolved = resolveEmployeeIdentity(employee);

      return normalizePayroll({
        ...resolved,
        ...employee,
      });
    })
  );

  useEffect(() => {
    let active = true;
    const syncPayslips = () => {
      const token = getStoredToken();
      if (!token || token.startsWith("hrms-test-only:")) return Promise.resolve();
      return apiClient
        .get("/v1/payroll/payslips")
        .then((res) => {
          if (!active || !Array.isArray(res?.data) || !res.data.length) return;
          const dbSlips = res.data.map((s) =>
            normalizePayroll({
              id: s.employeeId || s.id,
              name: s.employeeName || "Employee",
              month: s.payPeriod,
              gross: Number(s.grossSalary || 0),
              deductions: Number(s.totalDeductions || 0),
              net: Number(s.netSalary || 0),
              status: s.status || "Processed",
            })
          );
          setPayrollList((prev) => {
            const byKey = new Map(prev.map((p) => [`${p.id}:${p.month || ""}`, p]));
            dbSlips.forEach((p) => byKey.set(`${p.id}:${p.month || ""}`, p));
            return [...byKey.values()];
          });
        })
        .catch(() => {});
    };

    syncPayslips();
    const unsub = subscribeLiveSync(["payroll", "state"], syncPayslips);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const [createOpen, setCreateOpen] = useState(false);
  const [payslipTarget, setPayslipTarget] = useState(null);

  const [search, setSearch] = useState("");
  const [settlementSearch, setSettlementSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("All");
  const [currentPage, setCurrentPage] = useState(1);
  const [runStage, setRunStage] = useState(3);
  const [focusSignoff, setFocusSignoff] = useState(false);

  const emptyStructure = {
    id: "",
    designation: "",
    ctc: "",
    basicRate: 50,
    hraRate: 35,
    csaRate: 25,
    bonus: 0,
    epfRate: 12,
    pt: 200,
    tds: 0,
  };

  const [newStructure, setNewStructure] = useState(
    emptyStructure
  );

  useEffect(() => {
    if (activeTab) setActiveSubmenu(activeTab);
  }, [activeTab]);

  useEffect(() => {
    if (notificationTarget?.page !== 'payroll' || notificationTarget?.type !== 'payroll-signoff') return
    setActiveSubmenu('processing')
    setRunStage(5)
    setFocusSignoff(true)
    requestAnimationFrame(() => document.getElementById('pay-proc')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    clearNotificationTarget?.()
  }, [notificationTarget]);

  useEffect(() => {
    if (!focusSignoff) return undefined
    const timeout = window.setTimeout(() => setFocusSignoff(false), 3200)
    return () => window.clearTimeout(timeout)
  }, [focusSignoff])

  const submenus = [
    ["overview", "Payroll Overview"],
    ["components", "Salary Components"],
    ["processing", "Payroll Processing"],
    ["monthly", "Monthly Payroll"],
    ["history", "Payroll History"],
    ["settlement", "Full & Final Settlement"],
  ];

  const totals = useMemo(() => {
    return payrollList.reduce(
      (acc, employee) => {
        acc.gross += employee.totalEarnings;
        acc.deductions += employee.totalDeductions;
        acc.net += employee.net;
        acc.epf += employee.epf;
        acc.pt += employee.pt;
        acc.tds += employee.tds;
        acc.lop += employee.leaveDeduction;
        acc.bonus += employee.bonus;
        return acc;
      },
      {
        gross: 0,
        deductions: 0,
        net: 0,
        epf: 0,
        pt: 0,
        tds: 0,
        lop: 0,
        bonus: 0,
      }
    );
  }, [payrollList]);

  const processedCount = payrollList.filter(
    (employee) => employee.status === "Disbursed"
  ).length;

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matchesKpi = (employee) => {
      switch (activePayrollKpi) {
        case "Monthly Payroll":
        case "Total Net Salary":
          return employee.net > 0;
        case "Total Gross Earnings":
          return employee.totalEarnings > 0;
        case "Total Deductions":
        case "Deductions":
          return employee.totalDeductions > 0;
        case "Gross Earnings":
          return employee.totalEarnings > 0;
        case "Income Tax (TDS)":
          return employee.tds > 0;
        case "Employee EPF":
          return employee.epf > 0;
        case "Professional Tax":
          return employee.pt > 0;
        case "Leave Deductions":
          return employee.leaveDeduction > 0 || employee.leavesTaken > 0;
        case "Net Salary":
        case "Net Payable":
          return employee.net > 0;
        case "Employees Processed":
          return employee.status === "Disbursed";
        case "Total Bonus":
          return employee.bonus > 0;
        default:
          return true;
      }
    };

    return payrollList.filter((employee) =>
      matchesKpi(employee) &&
      (deptFilter === "All" ||
        sameDepartment(employee.department, deptFilter)) &&
      (employee.name.toLowerCase().includes(query) ||
        employee.id.toLowerCase().includes(query) ||
        employee.role.toLowerCase().includes(query))
    );
  }, [payrollList, search, deptFilter, activePayrollKpi]);

  const paginated = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const settlementQuery = settlementSearch
    .trim()
    .toLowerCase();

  const settlementEmployee = payrollList[0];
  const settlementName = settlementEmployee?.name || "Lokesh Kumar";
  const settlementDepartment = settlementEmployee?.department || "Engineering";
  const settlementDesignation = settlementEmployee?.designation || "Frontend Developer";
  const settlementJoiningDate = settlementEmployee?.doj || "03 Jan 2023";

  // ==========================================================
  // CREATE SALARY STRUCTURE
  // ==========================================================

  const handleCreateStructure = (event) => {
    event.preventDefault();

    const id = newStructure.id.trim().toUpperCase();
    const ctc = num(newStructure.ctc);
    const gross = round2(ctc / 12);

    if (!id || !newStructure.designation.trim() || ctc <= 0) {
      show?.("Enter valid grade, designation and CTC.");
      return;
    }

    if (
      structures.some(
        (structure) => structure.id === id
      )
    ) {
      show?.("Grade already exists.");
      return;
    }

    const item = {
      ...newStructure,
      id,
      ctc,
      gross,
    };

    const result = calculateStructure(item);

    if (result.other < 0) {
      show?.(
        "Salary components exceed gross salary. Reduce bonus or component percentages."
      );
      return;
    }

    setStructures((previous) => [...previous, item]);
    setCreateOpen(false);

    logAction?.(
      `Created Salary Structure ${id}`,
      "Payroll Management"
    );

    show?.(`Grade ${id} created successfully.`);
    setNewStructure({ ...emptyStructure });
  };

  // ==========================================================
  // ADVANCE WORKFLOW
  // ==========================================================

  const handleAdvanceRun = () => {
    if (runStage >= 6) {
      show?.("Demo payroll workflow completed.");
      return;
    }

    const next = runStage + 1;
    setRunStage(next);

    logAction?.(
      `Advanced demo payroll to Stage ${next}`,
      "Payroll Management"
    );

    show?.(`Demo payroll advanced to Stage ${next}.`);
  };

  // ==========================================================
  // SETTLEMENT CSV
  // ==========================================================

  const downloadSettlementStatement = () => {
    if (!settlementEmployee) return;

    const rows = [
      ["Employee Name", settlementName],
      ["Employee ID", settlementEmployee.id],
      ["Department", settlementDepartment],
      ["Designation", settlementDesignation],
      ["Date of Joining", settlementJoiningDate],
      ["Last Working Date", "15 Nov 2026"],
      ["Gratuity (Demo)", "145000"],
      ["Leave Encashment (Demo)", "34000"],
      ["Notice Period Recovery", "0"],
      ["Total Settlement Amount", "179000"],
      ["Settlement Status", "Pending Approval"],
    ];

    const csv = rows
      .map((row) =>
        row
          .map(
            (value) =>
              `"${String(value).replaceAll('"', '""')}"`
          )
          .join(",")
      )
      .join("\r\n");

    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `Settlement_${settlementEmployee.id}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // ==========================================================
  // DASHBOARD KPI ITEMS
  // ==========================================================
  // DASHBOARD KPIS (THE 6 CORE PAYROLL MODULES)
  // ==========================================================

  const runProgress = Math.round((runStage / 6) * 100);

  const dashboardMetrics = [
    {
      id: "overview",
      label: "Payroll Overview",
      value: compactMoney(totals.net),
      fullValue: `${money(totals.net, 0)} Net In-Hand Salary`,
      description: `${MONTH} • Your Salary`,
      accent: COLORS.accent,
    },
    {
      id: "components",
      label: "Salary Components",
      value: "Grade L3",
      fullValue: "Frontend Developer (Grade L3)",
      description: "Basic, HRA, CSA & EPF",
      accent: "#8cb8ff",
    },
    {
      id: "processing",
      label: "Payroll Processing",
      value: "Disbursed",
      fullValue: `${MONTH} Salary Disbursed`,
      description: "Attendance Verified • 0 LOP",
      accent: COLORS.warn,
    },
    {
      id: "monthly",
      label: "Monthly Payroll",
      value: compactMoney(totals.gross),
      fullValue: `${money(totals.gross, 0)} Monthly Gross`,
      description: "1 Record • Lokesh Kumar",
      accent: COLORS.good,
    },
    {
      id: "history",
      label: "Payroll History",
      value: "10 Payslips",
      fullValue: "10 Recorded Monthly Slips",
      description: "Jan 2026 – Oct 2026",
      accent: "#b8a0ff",
    },
    {
      id: "settlement",
      label: "Full & Final Settlement",
      value: "Active",
      fullValue: "EMP-1187 Active in Service",
      description: "Confirmed Permanent",
      accent: "#f4a6d7",
    },
  ];

  const selectPayrollKpi = (target) => {
    if (typeof target === "string") {
      setActivePayrollKpi((current) => current === target ? "All" : target);
      setActiveSubmenu("monthly");
    } else if (target && typeof target === "object") {
      if (target.id) setActiveSubmenu(target.id);
      if (target.label) setActivePayrollKpi(target.label);
    }
    setCurrentPage(1);
  };

  const selectProcessingKpi = (label) => {
    setActivePayrollKpi(label === "Employees" ? "All" : label);
    setActiveSubmenu("monthly");
    setCurrentPage(1);
  };

  // ==========================================================
  // RENDER
  // ==========================================================

  return (
    <>
      {/* NAVIGATION TABS */}

      <div
        className="tabs sub w flex items-center gap-2 overflow-x-auto max-w-full p-1.5 rounded-full bg-surface2/60 border border-line"
        style={{ gridColumn: "1 / -1", minWidth: 0 }}
      >
        {submenus.map(([id, label]) => {
          const isSelected = activeSubmenu === id;
          return (
            <button
              key={id}
              type="button"
              className={`tab px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-150 ${
                isSelected
                  ? "bg-accent text-on-accent shadow-sm font-bold"
                  : "text-muted hover:text-ink hover:bg-surface2"
              }`}
              aria-pressed={isSelected}
              onClick={() => {
                setActiveSubmenu(id);
                setActivePayrollKpi(label);
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* SIX KPI CARDS - ONE ROW */}

      <SingleRowGrid minCardWidth={120}>
        {dashboardMetrics.map((metric) => (
          <MetricCard
            key={metric.label}
            {...metric}
            active={activeSubmenu === metric.id}
            onClick={() => selectPayrollKpi(metric)}
          />
        ))}
      </SingleRowGrid>

      {/* ====================================================
          SALARY STRUCTURE MANAGEMENT
          CREATE BUTTON REMOVED FROM BOTH TABS
      ==================================================== */}

      {["overview", "components"].includes(activeSubmenu) && (
        <section
          style={{
            gridColumn: "1 / -1",
            width: "100%",
            minWidth: 0,
            borderRadius: "var(--radius, 16px)",
            border: "var(--card-border, 1px solid var(--line))",
            background: "var(--surface)",
            boxShadow: "var(--card-shadow)",
            backdropFilter: "var(--blur)",
            WebkitBackdropFilter: "var(--blur)",
            padding: "22px 18px",
            color: COLORS.text,
          }}
        >
          <SectionHeading
            title="My Assigned Salary Structure"
            subtitle="Frontend Developer (Grade L3) • CTC ₹10,20,000 / annum • Confirmed Permanent"
          />

          <SalaryStructureGrid
            structures={structures}
            onPreview={setPayslipTarget}
          />

          <p className="text-xs text-muted mt-5">
            Salary rates are configurable demo examples.
            Actual statutory deductions require verification.
          </p>
        </section>
      )}

      {/* PAYROLL PROCESSING */}

      {["overview", "processing"].includes(activeSubmenu) && (
        <PayrollProcessingPanel
          runStage={runStage}
          payrollList={payrollList}
          onAdvance={handleAdvanceRun}
          onSelectKpi={selectProcessingKpi}
          activePayrollKpi={activePayrollKpi}
          focusSignoff={focusSignoff}
        />
      )}

      {/* EMPLOYEE SALARY MASTER */}

      {["overview", "monthly"].includes(activeSubmenu) && (
        <div
          id="emp-sal"
          style={{
            gridColumn: "1 / -1",
            minWidth: 0,
          }}
        >
          <Card
            id="emp-sal"
            title="Employee Salary Master & Leave Deductions"
            sub="Your confidential monthly payroll record"
          >
            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 justify-between sm:items-center mb-4">
              <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 w-full sm:w-auto">
                <input
                  className="inp text-xs w-full sm:w-auto"
                  placeholder="Search employee, ID or role"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setCurrentPage(1);
                  }}
                />

                <select
                  className="inp text-xs w-full sm:w-auto"
                  value={deptFilter}
                  onChange={(event) => {
                    setDeptFilter(event.target.value);
                    setCurrentPage(1);
                  }}
                >
                  <option value="All">
                    All Departments
                  </option>

                  {getDepartmentOptions().map((department) => (
                    <option
                      key={department}
                      value={department}
                    >
                      {department}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* SIX SUMMARY CARDS - ONE ROW */}

            <div style={{ marginBottom: 20 }}>
              <SingleRowGrid minCardWidth={145}>
                <SummaryCard
                  label="Gross Earnings"
                  value={compactMoney(totals.gross)}
                  fullValue={money(totals.gross)}
                  accent={COLORS.text}
                  isActive={activePayrollKpi === "Gross Earnings"}
                  onClick={() => selectPayrollKpi("Gross Earnings")}
                />

                <SummaryCard
                  label="Income Tax (TDS)"
                  value={compactMoney(totals.tds)}
                  fullValue={money(totals.tds)}
                  accent={COLORS.warn}
                  isActive={activePayrollKpi === "Income Tax (TDS)"}
                  onClick={() => selectPayrollKpi("Income Tax (TDS)")}
                />

                <SummaryCard
                  label="Employee EPF"
                  value={compactMoney(totals.epf)}
                  fullValue={money(totals.epf)}
                  accent={COLORS.warn}
                  isActive={activePayrollKpi === "Employee EPF"}
                  onClick={() => selectPayrollKpi("Employee EPF")}
                />

                <SummaryCard
                  label="Professional Tax"
                  value={compactMoney(totals.pt)}
                  fullValue={money(totals.pt)}
                  accent={COLORS.warn}
                  isActive={activePayrollKpi === "Professional Tax"}
                  onClick={() => selectPayrollKpi("Professional Tax")}
                />

                <SummaryCard
                  label="Leave Deductions"
                  value={compactMoney(totals.lop)}
                  fullValue={money(totals.lop)}
                  accent={COLORS.warn}
                  isActive={activePayrollKpi === "Leave Deductions"}
                  onClick={() => selectPayrollKpi("Leave Deductions")}
                />

                <SummaryCard
                  label="Net Salary"
                  value={compactMoney(totals.net)}
                  fullValue={money(totals.net)}
                  accent={COLORS.good}
                  isActive={activePayrollKpi === "Net Salary"}
                  onClick={() => selectPayrollKpi("Net Salary")}
                />
              </SingleRowGrid>
            </div>

            {/* EMPLOYEE TABLE */}

            <div
              style={{
                overflowX: "auto",
                width: "100%",
              }}
            >
              <Table
                cols={[
                  "Employee",
                  "Department",
                  "Gross Earnings",
                  "Bonus",
                  "Leaves Taken",
                  "Leave Deduction",
                  "TDS",
                  "Net Salary",
                  "Status",
                  "Payslip",
                ]}
                rows={paginated.map((employee) => [
                  <Who
                    key="employee"
                    n={employee.name}
                    s={employee.id}
                  />,
                  employee.department,
                  money(employee.totalEarnings),
                  money(employee.bonus),
                  `${employee.leavesTaken} Days`,
                  money(employee.leaveDeduction),
                  money(employee.tds),
                  <b key="net" className="text-good">
                    {money(employee.net)}
                  </b>,
                  <Pill
                    key="status"
                    k={
                      employee.status === "Disbursed"
                        ? "good"
                        : "warn"
                    }
                  >
                    {employee.status}
                  </Pill>,
                  <div
                    key="payslip"
                    className="flex w-full justify-center gap-1.5"
                  >
                    <button
                      type="button"
                      className="btn2 text-xs p-2 inline-flex items-center justify-center"
                      title={`Preview payslip for ${employee.name}`}
                      aria-label={`Preview payslip for ${employee.name}`}
                      onClick={() =>
                        setPayslipTarget(employee)
                      }
                    >
                      <Icon k="eye" />
                    </button>
                    <button
                      type="button"
                      className="btn2 text-xs p-2 inline-flex items-center justify-center"
                      title={`Download PDF payslip for ${employee.name}`}
                      aria-label={`Download PDF payslip for ${employee.name}`}
                      onClick={() => {
                        downloadPayslip(employee);
                        show?.(`Downloaded payslip PDF for ${employee.name}.`);
                      }}
                    >
                      <Icon k="download" />
                    </button>
                  </div>,
                ])}
              />
            </div>

            <Pagination
              currentPage={currentPage}
              totalItems={filtered.length}
              pageSize={PAGE_SIZE}
              onPageChange={setCurrentPage}
            />
          </Card>
        </div>
      )}

      {/* PAYROLL HISTORY */}

      {activeSubmenu === "history" && (
        <div
          style={{
            gridColumn: "1 / -1",
            minWidth: 0,
          }}
        >
          <Card id="pay-hist" title="Payroll History" sub="Your 10 monthly salary payslips and disbursals">
            <div style={{ overflowX: "auto" }}>
              <Table
                cols={[
                  "Payroll Month",
                  "Pay Period",
                  "Payment Date",
                  "Gross Salary",
                  "Deductions",
                  "Net Salary",
                  "Status",
                  "Payslip",
                ]}
                rows={INITIAL_PAYROLL_HISTORY.map((slip) => [
                  slip.month,
                  slip.period,
                  slip.paidDate,
                  money(slip.gross),
                  money(slip.deductions),
                  <b key="net" className="text-good">
                    {money(slip.net)}
                  </b>,
                  <Pill key="status" k="good">
                    {slip.status}
                  </Pill>,
                  <div key="action" className="flex items-center gap-1.5">
                    <button
                      type="button"
                      className="btn2 text-xs px-2.5 py-1 inline-flex items-center gap-1 text-accent"
                      title={`Preview ${slip.month} payslip`}
                      onClick={() => {
                        const base = payrollList[0];
                        const sameGross = num(slip.gross) === num(base.gross);
                        setPayslipTarget({
                          ...base,
                          month: slip.month,
                          period: slip.period,
                          paidDate: slip.paidDate,
                          gross: slip.gross,
                          basic: sameGross ? base.basic : undefined,
                          hra: sameGross ? base.hra : undefined,
                          tds: sameGross
                            ? base.tds
                            : Math.max(0, num(slip.deductions) - num(base.epf) - num(base.pt)),
                        });
                      }}
                    >
                      <Icon k="eye" size={13} />
                      <span>View</span>
                    </button>
                    <button
                      type="button"
                      className="btn2 text-xs px-2.5 py-1 inline-flex items-center gap-1"
                      title={`Download ${slip.month} payslip PDF`}
                      onClick={() => {
                        const base = payrollList[0];
                        const sameGross = num(slip.gross) === num(base.gross);
                        downloadPayslip({
                          ...base,
                          month: slip.month,
                          period: slip.period,
                          paidDate: slip.paidDate,
                          gross: slip.gross,
                          basic: sameGross ? base.basic : undefined,
                          hra: sameGross ? base.hra : undefined,
                          tds: sameGross
                            ? base.tds
                            : Math.max(0, num(slip.deductions) - num(base.epf) - num(base.pt)),
                        });
                        show?.(`Downloaded ${slip.month} payslip PDF.`);
                      }}
                    >
                      <Icon k="download" size={13} />
                      <span>PDF</span>
                    </button>
                  </div>,
                ])}
              />
            </div>

            <p className="text-xs text-muted mt-4">
              Monthly payslips for Lokesh Kumar (EMP-1187). Verified by Finance Desk.
            </p>
          </Card>
        </div>
      )}

      {/* ====================================================
          FULL & FINAL SETTLEMENT - UPDATED
      ==================================================== */}

      {activeSubmenu === "settlement" && (
        <div
          style={{
            gridColumn: "1 / -1",
            minWidth: 0,
          }}
        >
          <Card
            id="fnf-sec"
            title="Full & Final Settlement"
          >
            <div className="flex flex-wrap items-center gap-2 mb-5">
              <input
                className="inp"
                placeholder="Search by Employee ID or name"
                value={settlementSearch}
                onChange={(event) =>
                  setSettlementSearch(event.target.value)
                }
              />

              {settlementSearch && (
                <button
                  type="button"
                  className="btn2 text-xs"
                  onClick={() => setSettlementSearch("")}
                >
                  Clear
                </button>
              )}

              {settlementEmployee && settlementQuery && (
                <button
                  type="button"
                  className="btn text-xs"
                  onClick={downloadSettlementStatement}
                >
                  Download Settlement Statement
                </button>
              )}
            </div>

            {!settlementMatchedEmployee ? (
              <p className="text-sm text-muted py-4">
                No employee matches that ID or name.
              </p>
            ) : settlementQuery && !settlementEmployee ? (
              <p className="text-sm text-muted py-4">
                No settlement record is available for this employee.
              </p>
            ) : (
              <>
                {/* EMPLOYEE + THREE SUMMARY CARDS */}

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "minmax(320px, 1.8fr) repeat(3, minmax(170px, 1fr))",
                    gap: 15,
                    overflowX: "auto",
                    paddingBottom: 4,
                  }}
                >
                  <section
                    style={{
                      ...panelStyle,
                      background: COLORS.surface,
                      minHeight: 205,
                    }}
                  >
                    <h3
                      style={{
                        fontSize: 18,
                        fontWeight: 800,
                        marginBottom: 17,
                        color: COLORS.text,
                      }}
                    >
                      Employee Settlement
                    </h3>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(2, minmax(0, 1fr))",
                        gap: 16,
                      }}
                    >
                      {[
                        ["Employee", settlementName],
                        [
                          "Employee ID",
                          settlementEmployee?.id || "EMP-0016",
                        ],
                        ["Department", settlementDepartment],
                        ["Designation", settlementDesignation],
                        ["Date of Joining", settlementJoiningDate],
                        ["Last Working Day", "15 Nov 2026"],
                      ].map(([label, value]) => (
                        <div
                          key={label}
                          style={{ minWidth: 0 }}
                        >
                          <span
                            style={{
                              display: "block",
                              color: COLORS.muted,
                              fontSize: 11,
                              marginBottom: 5,
                            }}
                          >
                            {label}
                          </span>

                          <strong
                            style={{
                              color: COLORS.text,
                              fontSize: 12,
                              overflowWrap: "anywhere",
                            }}
                          >
                            {value}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </section>

                  {[
                    {
                      label: "Total Earnings",
                      value: "₹1,79,000",
                      accent: COLORS.good,
                    },
                    {
                      label: "Total Deductions",
                      value: "₹0",
                      accent: COLORS.warn,
                    },
                    {
                      label: "Net Final Settlement",
                      value: "₹1,79,000",
                      accent: COLORS.accent,
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      style={{
                        ...panelStyle,
                        background: COLORS.surface,
                        minHeight: 205,
                        display: "flex",
                        flexDirection: "column",
                        gap: 12,
                      }}
                    >
                      <span
                        style={{
                          color: COLORS.muted,
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        {item.label}
                      </span>

                      <strong
                        style={{
                          color: item.accent,
                          fontSize: 23,
                          fontWeight: 800,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {item.value}
                      </strong>
                    </div>
                  ))}
                </div>

                {/* SETTLEMENT COMPONENTS */}

                <div
                  style={{
                    ...panelStyle,
                    background: COLORS.surface,
                    marginTop: 16,
                    marginBottom: 18,
                  }}
                >
                  <h3
                    style={{
                      fontSize: 18,
                      fontWeight: 800,
                      marginBottom: 20,
                      color: COLORS.text,
                    }}
                  >
                    Settlement Components
                  </h3>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(180px, 1fr))",
                      gap: 20,
                    }}
                  >
                    {[
                      ["Gratuity", "₹1,45,000"],
                      [
                        "Unused Eligible Leave Encashment",
                        "₹34,000",
                      ],
                      ["Notice Period Recovery", "₹0"],
                      [
                        "Pending Salary / Other Deductions",
                        "₹0",
                      ],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        style={{ minWidth: 0 }}
                      >
                        <span
                          style={{
                            display: "block",
                            color: COLORS.muted,
                            fontSize: 12,
                            marginBottom: 8,
                          }}
                        >
                          {label}
                        </span>

                        <strong
                          style={{
                            color: COLORS.text,
                            fontSize: 14,
                          }}
                        >
                          {value}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>

                {/* SETTLEMENT TABLE */}

                <div style={{ overflowX: "auto" }}>
                  <Table
                    cols={[
                      "Employee",
                      "Last Working Day",
                      "Gratuity",
                      "Notice Pay",
                      "Leave Encashment",
                      "Final Amount",
                      "Status",
                      "Settlement Date",
                    ]}
                    rows={[
                      [
                        <Who
                          key="employee"
                          n={settlementName}
                          s={
                            settlementEmployee?.id ||
                            "EMP-0016"
                          }
                        />,
                        "15 Nov 2026",
                        "₹1,45,000",
                        "₹0",
                        "₹34,000",
                        "₹1,79,000",
                        <Pill key="status" k="warn">
                          Pending Approval
                        </Pill>,
                        "Not Scheduled",
                      ],
                    ]}
                  />
                </div>

                <p className="text-xs text-muted mt-4">
                  Settlement amounts are illustrative examples.
                </p>
              </>
            )}
          </Card>
        </div>
      )}

      {/* CREATE STRUCTURE MODAL */}

      {createOpen && (
        <Dialog
          title="Create Salary Structure"
          onClose={() => setCreateOpen(false)}
        >
          <form
            onSubmit={handleCreateStructure}
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            {[
              ["id", "Grade (Example: L5)", "text"],
              ["designation", "Designation", "text"],
              ["ctc", "Annual CTC (₹)", "number"],
              ["basicRate", "Basic (% of Gross)", "number"],
              ["hraRate", "HRA (% of Basic)", "number"],
              ["csaRate", "CSA (% of Gross)", "number"],
              ["bonus", "Monthly Bonus (₹)", "number"],
              ["epfRate", "EPF (% of Basic)", "number"],
              ["pt", "Professional Tax (₹)", "number"],
              ["tds", "Monthly TDS (₹)", "number"],
            ].map(([key, label, type]) => (
              <label
                key={key}
                className="field text-xs"
              >
                {label}

                <input
                  type={type}
                  className="inp"
                  min={type === "number" ? 0 : undefined}
                  step={
                    type === "number" ? "any" : undefined
                  }
                  value={newStructure[key]}
                  onChange={(event) =>
                    setNewStructure({
                      ...newStructure,
                      [key]: event.target.value,
                    })
                  }
                  required
                />
              </label>
            ))}

            <div className="md:col-span-2 flex justify-end gap-3">
              <button
                type="button"
                className="btn2"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="btn"
              >
                Save Structure
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {/* PAYSLIP MODAL */}

      {payslipTarget && (
        <PayslipPreview
          employee={payslipTarget}
          onClose={() => setPayslipTarget(null)}
          show={show}
        />
      )}
    </>
  );
}

export { PayrollPage };

