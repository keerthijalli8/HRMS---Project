import React from 'react';
import { Icon } from './Icon.jsx';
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
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto font-data">

      <div className="bg-white text-slate-900 max-w-5xl w-full p-6 rounded-2xl shadow-2xl relative border border-slate-300 my-auto">

        {/* 1. COMPANY HEADER */}
        <div className="grid grid-cols-[1fr_1.3fr_auto] items-center gap-4 border-b-2 border-slate-300 pb-4 mb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-14 h-14 shrink-0 rounded-xl bg-[#DF1748] text-white font-display font-extrabold flex items-center justify-center text-xl">
              TM
            </div>
            <div className="min-w-0">
              <div className="text-[#DF1748] font-display font-extrabold text-xl leading-tight">
                Technomold
              </div>
              <div className="text-slate-900 font-extrabold text-xs whitespace-nowrap">
                IT SOLUTIONS PVT LTD
              </div>
            </div>
          </div>

          <div className="text-center flex flex-col items-center justify-center px-2">
            <div className="text-slate-900 font-bold text-sm">
              Technomold IT Solutions Pvt Ltd
            </div>
            <div className="text-slate-600 text-xs leading-relaxed mt-1">
              Plot No. 24, Hitech City Road, Madhapur, Hyderabad, Telangana - 500081
              <br />
              CIN: U72200TG2020PTC145892 | Email: hr@technomoldit.com
            </div>
          </div>

          <div className="flex justify-end self-start">
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-100 border border-slate-300 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <Icon name="x" className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2. PAYSLIP TITLE */}
        <div className="bg-[#EAF4F4] border border-[#D1E1E1] text-center py-3 mb-4 rounded">
          <h2 className="font-display font-extrabold text-slate-900 text-lg tracking-wide">
            {isDraft ? "DRAFT " : ""}EMPLOYEE PAYSLIP - {cycle.toUpperCase()}
          </h2>
        </div>

        {/* 3. EMPLOYEE DETAILS GRID */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-2.5 text-xs py-3 border-b border-slate-300 mb-4 bg-slate-50 p-3 rounded-lg">
          <div>
            <span className="text-slate-500 font-medium">Employee ID:</span><br />
            <strong className="text-rose-600">{calc.id || "EMP-1088"}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">Employee Name:</span><br />
            <strong className="text-slate-900">{calc.name || "Pooja Patel"}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">Designation:</span><br />
            <strong className="text-slate-900">{calc.role || calc.designation || "EMPLOYEE"}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">Department:</span><br />
            <strong className="text-slate-900">{calc.department || calc.dept || "Human Resources"}</strong>
          </div>

          <div>
            <span className="text-slate-500 font-medium">Date of Joining:</span><br />
            <strong className="text-slate-900">{calc.doj || "2022-01-15"}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">Date of Birth:</span><br />
            <strong className="text-slate-900">{calc.dob || "1996-01-28"}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">Gender:</span><br />
            <strong className="text-slate-900">{calc.gender || "Female"}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">Grade:</span><br />
            <strong className="text-rose-600">{calc.grade || "L1"}</strong>
          </div>

          <div>
            <span className="text-slate-500 font-medium">Bank Name:</span><br />
            <strong className="text-slate-900">{calc.bankName || "Not Provided"}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">Bank Account:</span><br />
            <strong className="text-slate-900">{calc.bankAccount || "Not Provided"}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">PF Number:</span><br />
            <strong className="text-slate-900">{calc.pfNumber || "Not Provided"}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">ESI Number:</span><br />
            <strong className="text-slate-900">{calc.esiNumber || "Not Applicable"}</strong>
          </div>

          <div>
            <span className="text-slate-500 font-medium">Location:</span><br />
            <strong className="text-slate-900">{calc.location || "Hyderabad"}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">PAN:</span><br />
            <strong className="text-slate-900">{calc.pan || "Not Provided"}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">UAN:</span><br />
            <strong className="text-slate-900">{calc.uan || "Not Provided"}</strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium">Payment Mode:</span><br />
            <strong className="text-slate-900">{calc.paymentMode || "Bank Transfer"}</strong>
          </div>
        </div>

        {/* 4. ATTENDANCE SUMMARY ROW */}
        <div className="grid grid-cols-4 gap-2 text-center text-xs font-bold bg-[#E7F1F3] border border-slate-300 py-2.5 my-3 rounded">
          <span>Standard Days: {standardDays}</span>
          <span>Payable Days: {payableDays}</span>
          <span>LOP Days: {lopDays}</span>
          <span>Arrear Days: 0</span>
        </div>

        {/* 5. 7-COLUMN TABLE */}
        <div className="overflow-x-auto my-3 border border-slate-300 rounded-lg">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 uppercase text-[10px] font-bold border-b border-slate-300">
                <th className="p-2.5 text-left border-r border-slate-300">Earnings</th>
                <th className="p-2.5 text-right border-r border-slate-300">Monthly</th>
                <th className="p-2.5 text-right border-r border-slate-300">Current</th>x
                <th className="p-2.5 text-right border-r border-slate-300">Arrear</th>
                <th className="p-2.5 text-right border-r border-slate-300">Total</th>
                <th className="p-2.5 text-left border-r border-slate-300">Deductions</th>
                <th className="p-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr>
                <td className="p-2.5 border-r border-slate-300 font-medium">BASIC SALARY</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(basic)}</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(basic)}</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">₹0.00</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(basic)}</td>
                <td className="p-2.5 border-r border-slate-300 font-medium">EMPLOYEE EPF</td>
                <td className="p-2.5 text-right font-mono">{formatCurrency(pfDeduction)}</td>
              </tr>
              <tr>
                <td className="p-2.5 border-r border-slate-300 font-medium">HOUSE RENT ALLOWANCE</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(hra)}</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(hra)}</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">₹0.00</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(hra)}</td>
                <td className="p-2.5 border-r border-slate-300 font-medium">PROFESSIONAL TAX</td>
                <td className="p-2.5 text-right font-mono">{formatCurrency(ptDeduction)}</td>
              </tr>
              <tr>
                <td className="p-2.5 border-r border-slate-300 font-medium">CONVEYANCE & SPECIAL</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(conveyance + specialAllowance)}</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(conveyance + specialAllowance)}</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">₹0.00</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(conveyance + specialAllowance)}</td>
                <td className="p-2.5 border-r border-slate-300 font-medium">TDS</td>
                <td className="p-2.5 text-right font-mono">{formatCurrency(tdsDeduction)}</td>
              </tr>
              <tr>
                <td className="p-2.5 border-r border-slate-300 font-medium">BONUS</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(bonusAmount)}</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(bonusAmount)}</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">₹0.00</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(bonusAmount)}</td>
                <td className="p-2.5 border-r border-slate-300 font-medium">LEAVE DEDUCTION (LOP)</td>
                <td className="p-2.5 text-right font-mono">{formatCurrency(lopDeduction)}</td>
              </tr>
              <tr>
                <td className="p-2.5 border-r border-slate-300 font-medium">OTHER ALLOWANCE</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">₹0.00</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">₹0.00</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">₹0.00</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">₹0.00</td>
                <td className="p-2.5 border-r border-slate-300 font-medium">—</td>
                <td className="p-2.5 text-right font-mono">—</td>
              </tr>
              <tr className="bg-[#E0EFEA] font-bold border-t-2 border-slate-300">
                <td className="p-2.5 border-r border-slate-300">GROSS EARNINGS</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(grossSalary)}</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(grossSalary)}</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">₹0.00</td>
                <td className="p-2.5 text-right font-mono border-r border-slate-300">{formatCurrency(grossSalary)}</td>
                <td className="p-2.5 border-r border-slate-300">TOTAL DEDUCTIONS</td>
                <td className="p-2.5 text-right font-mono">{formatCurrency(totalDeductions)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 6. NET PAY & AMOUNT IN WORDS */}
        <div className="p-4 rounded-xl bg-[#DFF1E9] border border-slate-300 flex items-center justify-between gap-3 my-3">
          <div>
            <span className="text-slate-600 text-xs font-bold tracking-wider">NET PAY</span>
            <div className="text-2xl font-mono font-extrabold text-[#126B49]">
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

        <div className="p-3 rounded-lg border border-slate-300 my-3 bg-slate-50">
          <div className="font-bold text-slate-900 text-xs mb-1">AMOUNT IN WORDS</div>
          <div className="text-sm font-semibold text-slate-900">
            {calc.amountInWords || "Rupees Thirty Five Thousand Eight Hundred Sixty Five Only"}
          </div>
        </div>

        {/* 7. FOOTER & SIGNATORY */}
        <div className="mt-6 pt-4 border-t border-dashed border-slate-300 flex justify-between items-end">
          <div className="text-xs text-slate-600 leading-relaxed">
            <div className="font-bold text-slate-900">Technomold IT Solutions Pvt Ltd</div>
            <div>Plot No. 24, Hitech City Road, Madhapur, Hyderabad, Telangana - 500081</div>
          </div>

          <div className="text-right text-xs">
            <div className="font-serif italic font-bold text-xl text-slate-900 mb-1">
              R. Vinay
            </div>
            <div className="border-t border-slate-400 pt-1 font-semibold text-slate-900">
              Authorized Signatory (R. Vinay)
            </div>
            <div className="text-slate-600 mt-0.5">
              Technomold IT Solutions Pvt Ltd
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};