import React from 'react';
import { Icon } from './Icon.jsx';
import { BrandLogo } from '../../../components/BrandLogo.jsx';
import { PrimaryButton, SecondaryButton } from './Buttons.jsx';
import { formatCurrency } from '../utils/format.js';
import { POLICY } from '../utils/payrollCalc.js';

export const PayslipModal = ({ payslipData, onClose, onTriggerToast }) => {
  if (!payslipData) return null;

  const calc = payslipData.calc || payslipData;
  const cycle = payslipData.cycle || "November 2026";
  const isDraft = payslipData.draft ?? false;

  const basic = calc.basic || 0;
  const hra = calc.hra || 0;
  const conveyance = calc.conveyance || 0;
  const specialAllowance = calc.specialAllowance || 0;
  const bonusAmount = calc.bonusAmount || 0;
  const grossSalary = calc.grossSalary || (basic + hra + conveyance + specialAllowance + bonusAmount);

  const pfDeduction = calc.pfDeduction || 0;
  const ptDeduction = calc.ptDeduction || 0;
  const tdsDeduction = calc.tdsDeduction || 0;
  const lopDeduction = calc.lopDeduction || 0;
  const totalDeductions = calc.deductions || (pfDeduction + ptDeduction + tdsDeduction + lopDeduction);
  const netPayable = calc.netPayable || Math.max(0, grossSalary - totalDeductions);
  const lopDays = calc.lopDays || 0;
  const standardDays = POLICY.lopDivisor || 30;
  const payableDays = standardDays - lopDays;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto font-data">

      <div className="hr-payslip-sheet max-w-5xl w-full p-6 rounded-2xl shadow-2xl relative my-auto">

        {/* 1. COMPANY HEADER */}
        <div className="grid grid-cols-[1fr_2fr_1fr] items-center gap-4 border-b hr-payslip-divider pb-4 mb-4">
          <div className="flex items-center justify-start min-w-0">
  <BrandLogo alt="Technomold IT Solutions Pvt Ltd" className="hr-brand-mark h-9 w-auto max-w-[175px] object-contain" />
</div>

          <div className="text-center flex flex-col items-center justify-center px-2">
            <div className="text-ink font-bold text-sm">
              Technomold IT Solutions Pvt Ltd
            </div>
            <div className="text-muted text-xs leading-relaxed mt-1">
              Plot No. 24, Hitech City Road, Madhapur, Hyderabad, Telangana - 500081
              <br />
              CIN: U72200TG2020PTC145892 | Email: hr@technomoldit.com
            </div>
          </div>

          <div className="flex justify-end self-start">
            <button
              onClick={onClose}
              className="hr-surface-soft p-2 rounded-xl text-muted hover:text-ink cursor-pointer transition"
              aria-label="Close payslip"
            >
              <Icon name="x" className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2. PAYSLIP TITLE */}
        <div className="hr-payslip-band text-center py-3 mb-4 rounded-xl">
          <h2 className="font-display font-bold text-ink text-base tracking-wide">
            {isDraft ? "DRAFT " : ""}EMPLOYEE PAYSLIP - {cycle.toUpperCase()}
          </h2>
        </div>

        {/* 3. EMPLOYEE DETAILS GRID */}
        <div className="hr-payslip-label grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-3 text-xs p-4 rounded-xl mb-4">
          <div>
            <span className="text-muted font-medium">Employee ID:</span><br />
            <strong className="text-accent font-mono">{calc.id || "EMP-1088"}</strong>
          </div>
          <div>
            <span className="text-muted font-medium">Employee Name:</span><br />
            <strong className="text-ink">{calc.name || "Pooja Patel"}</strong>
          </div>
          <div>
            <span className="text-muted font-medium">Designation:</span><br />
            <strong className="text-ink">{calc.role || calc.designation || "EMPLOYEE"}</strong>
          </div>
          <div>
            <span className="text-muted font-medium">Department:</span><br />
            <strong className="text-ink">{calc.department || calc.dept || "Human Resources"}</strong>
          </div>

          <div>
            <span className="text-muted font-medium">Date of Joining:</span><br />
            <strong className="text-ink tabular-nums">{calc.doj || "2022-01-15"}</strong>
          </div>
          <div>
            <span className="text-muted font-medium">Date of Birth:</span><br />
            <strong className="text-ink tabular-nums">{calc.dob || "1996-01-28"}</strong>
          </div>
          <div>
            <span className="text-muted font-medium">Gender:</span><br />
            <strong className="text-ink">{calc.gender || "Female"}</strong>
          </div>
          <div>
            <span className="text-muted font-medium">Grade:</span><br />
            <strong className="text-accent">{calc.grade || "L1"}</strong>
          </div>

          <div>
            <span className="text-muted font-medium">Bank Name:</span><br />
            <strong className="text-ink">{calc.bankName || "Not Provided"}</strong>
          </div>
          <div>
            <span className="text-muted font-medium">Bank Account:</span><br />
            <strong className="text-ink font-mono">{calc.bankAccount || "Not Provided"}</strong>
          </div>
          <div>
            <span className="text-muted font-medium">PF Number:</span><br />
            <strong className="text-ink font-mono">{calc.pfNumber || "Not Provided"}</strong>
          </div>
          <div>
            <span className="text-muted font-medium">ESI Number:</span><br />
            <strong className="text-ink">{calc.esiNumber || "Not Applicable"}</strong>
          </div>

          <div>
            <span className="text-muted font-medium">Location:</span><br />
            <strong className="text-ink">{calc.location || "Hyderabad"}</strong>
          </div>
          <div>
            <span className="text-muted font-medium">PAN:</span><br />
            <strong className="text-ink font-mono">{calc.pan || "Not Provided"}</strong>
          </div>
          <div>
            <span className="text-muted font-medium">UAN:</span><br />
            <strong className="text-ink font-mono">{calc.uan || "Not Provided"}</strong>
          </div>
          <div>
            <span className="text-muted font-medium">Payment Mode:</span><br />
            <strong className="text-ink">{calc.paymentMode || "Bank Transfer"}</strong>
          </div>
        </div>

        {/* 4. ATTENDANCE SUMMARY ROW */}
        <div className="hr-payslip-band grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs font-semibold py-3 my-4 rounded-xl tabular-nums">
          <span>Standard Days: {standardDays}</span>
          <span>Payable Days: {payableDays}</span>
          <span>LOP Days: {lopDays}</span>
          <span>Arrear Days: 0</span>
        </div>

        {/* 5. 7-COLUMN TABLE */}
        <div className="overflow-x-auto my-4 rounded-xl">
          <table className="w-full text-xs">
            <thead>
              <tr className="hr-payslip-band text-muted uppercase text-[11px] font-semibold tracking-wider">
                <th className="p-3 text-left">Earnings</th>
                <th className="p-3 text-right">Monthly</th>
                <th className="p-3 text-right">Current</th>
                <th className="p-3 text-right">Arrear</th>
                <th className="p-3 text-right">Total</th>
                <th className="p-3 text-left">Deductions</th>
                <th className="p-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="text-ink">
              <tr>
                <td className="p-3 font-medium">BASIC SALARY</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(basic)}</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(basic)}</td>
                <td className="p-3 text-right font-mono tabular-nums">₹0.00</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(basic)}</td>
                <td className="p-3 font-medium">EMPLOYEE EPF</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(pfDeduction)}</td>
              </tr>
              <tr>
                <td className="p-3 font-medium">HOUSE RENT ALLOWANCE</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(hra)}</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(hra)}</td>
                <td className="p-3 text-right font-mono tabular-nums">₹0.00</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(hra)}</td>
                <td className="p-3 font-medium">PROFESSIONAL TAX</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(ptDeduction)}</td>
              </tr>
              <tr>
                <td className="p-3 font-medium">CONVEYANCE & SPECIAL</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(conveyance + specialAllowance)}</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(conveyance + specialAllowance)}</td>
                <td className="p-3 text-right font-mono tabular-nums">₹0.00</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(conveyance + specialAllowance)}</td>
                <td className="p-3 font-medium">TDS</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(tdsDeduction)}</td>
              </tr>
              <tr>
                <td className="p-3 font-medium">BONUS</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(bonusAmount)}</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(bonusAmount)}</td>
                <td className="p-3 text-right font-mono tabular-nums">₹0.00</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(bonusAmount)}</td>
                <td className="p-3 font-medium">LEAVE DEDUCTION (LOP)</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(lopDeduction)}</td>
              </tr>
              <tr>
                <td className="p-3 font-medium">OTHER ALLOWANCE</td>
                <td className="p-3 text-right font-mono tabular-nums">₹0.00</td>
                <td className="p-3 text-right font-mono tabular-nums">₹0.00</td>
                <td className="p-3 text-right font-mono tabular-nums">₹0.00</td>
                <td className="p-3 text-right font-mono tabular-nums">₹0.00</td>
                <td className="p-3 font-medium text-muted">—</td>
                <td className="p-3 text-right font-mono text-muted">—</td>
              </tr>
              <tr className="hr-payslip-net font-semibold">
                <td className="p-3">GROSS EARNINGS</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(grossSalary)}</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(grossSalary)}</td>
                <td className="p-3 text-right font-mono tabular-nums">₹0.00</td>
                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(grossSalary)}</td>
                <td className="p-3">TOTAL DEDUCTIONS</td>
                <td className="p-3 text-right font-mono tabular-nums text-bad">{formatCurrency(totalDeductions)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 6. NET PAY & AMOUNT IN WORDS */}
        <div className="hr-payslip-net p-5 rounded-xl flex items-center justify-between gap-3 my-4">
          <div>
            <span className="text-muted text-xs font-semibold tracking-wider">NET PAY</span>
            <div className="text-2xl font-mono font-bold text-good tabular-nums mt-0.5">
              {formatCurrency(netPayable)}
            </div>
          </div>

          <div className="flex gap-2 flex-wrap justify-end">
            <SecondaryButton icon="printer" onClick={() => window.print()}>
              Print
            </SecondaryButton>
            <PrimaryButton icon="download" onClick={() => onTriggerToast?.("Downloading PDF Payslip")}>
              Download PDF
            </PrimaryButton>
          </div>
        </div>

        <div className="hr-payslip-label p-4 rounded-xl my-4">
          <div className="font-semibold text-muted uppercase tracking-wider text-[11px] mb-1">Amount in Words</div>
          <div className="text-sm font-semibold text-ink">
            {calc.amountInWords || "Rupees Thirty Five Thousand Eight Hundred Sixty Five Only"}
          </div>
        </div>

        {/* 7. FOOTER & SIGNATORY */}
        <div className="mt-6 pt-4 border-t border-dashed hr-payslip-divider flex justify-between items-end">
          <div className="text-xs text-muted leading-relaxed">
            <div className="font-semibold text-ink">Technomold IT Solutions Pvt Ltd</div>
            <div>Plot No. 24, Hitech City Road, Madhapur, Hyderabad, Telangana - 500081</div>
          </div>

          <div className="text-right text-xs">
            <div className="font-serif italic font-bold text-xl text-ink mb-1">
              R. Vinay
            </div>
            <div className="border-t hr-payslip-divider pt-1 font-semibold text-ink">
              Authorized Signatory (R. Vinay)
            </div>
            <div className="text-muted mt-0.5">
              Technomold IT Solutions Pvt Ltd
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};