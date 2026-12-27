/**
 * Centralized API client for HRMS Phase 4 HR Payroll endpoints.
 * All authoritative payroll data lives in PostgreSQL via FastAPI /api/v1/payroll/*.
 */

import { apiClient, getStoredToken } from "../../../api/index.js";

function qs(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      sp.set(k, String(v));
    }
  });
  const str = sp.toString();
  return str ? `?${str}` : "";
}

// ---------- Salary Structures ----------
export const listSalaryStructures = (params = {}) =>
  apiClient.get(`/v1/payroll/salary-structures${qs(params)}`);

export const getSalaryStructure = (structureId) =>
  apiClient.get(`/v1/payroll/salary-structures/${encodeURIComponent(structureId)}`);

export const getEmployeeSalaryStructure = (employeeId) =>
  apiClient.get(`/v1/payroll/employees/${encodeURIComponent(employeeId)}/salary-structure`);

export const createSalaryStructure = (payload) =>
  apiClient.post("/v1/payroll/salary-structures", payload);

export const updateSalaryStructure = (structureId, payload) =>
  apiClient.put(`/v1/payroll/salary-structures/${encodeURIComponent(structureId)}`, payload);

export const updateSalaryStructureStatus = (structureId, status, effectiveTo = null) =>
  apiClient.patch(`/v1/payroll/salary-structures/${encodeURIComponent(structureId)}/status`, {
    status,
    effectiveTo,
  });

// ---------- Payroll Runs & Lifecycle ----------
export const listPayrollRuns = (params = {}) =>
  apiClient.get(`/v1/payroll/runs${qs(params)}`);

export const getPayrollRunDetail = (runId) =>
  apiClient.get(`/v1/payroll/runs/${encodeURIComponent(runId)}`);

export const calculatePayrollRun = (payload) =>
  apiClient.post("/v1/payroll/runs/calculate", payload);

export const updatePayrollRunStatus = (runId, status, comment = "") =>
  apiClient.patch(`/v1/payroll/runs/${encodeURIComponent(runId)}/status`, {
    status,
    comment,
  });

// ---------- Payslips & Authoritative Backend PDF ----------
export const listPayslips = (params = {}) =>
  apiClient.get(`/v1/payroll/payslips${qs(params)}`);

export async function downloadPayslipPdf(payslipId, fallbackFileName = "payslip.pdf") {
  const token = getStoredToken();
  const baseUrl = (import.meta?.env?.VITE_API_URL || "/api").replace(/\/$/, "");
  const url = `${baseUrl}/v1/payroll/payslips/${encodeURIComponent(payslipId)}/pdf`;

  const response = await fetch(url, {
    method: "GET",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    let message = `Failed to download payslip PDF (${response.status}).`;
    try {
      const err = await response.json();
      message = err?.message || err?.error || message;
    } catch {
      // ignore non-json error bodies
    }
    throw new Error(message);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = fallbackFileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return true;
}

// ---------- Bonuses & Incentives ----------
export const listBonuses = (params = {}) =>
  apiClient.get(`/v1/payroll/bonuses${qs(params)}`);

export const getBonus = (bonusId) =>
  apiClient.get(`/v1/payroll/bonuses/${encodeURIComponent(bonusId)}`);

export const createBonusBatch = (payload) =>
  apiClient.post("/v1/payroll/bonuses", payload);

export const updateBonusBatch = (bonusId, payload) =>
  apiClient.put(`/v1/payroll/bonuses/${encodeURIComponent(bonusId)}`, payload);

export const updateBonusStatus = (bonusId, status, comment = "") =>
  apiClient.patch(`/v1/payroll/bonuses/${encodeURIComponent(bonusId)}/status`, {
    status,
    comment,
  });

export const deleteBonusBatch = (bonusId) =>
  apiClient.delete(`/v1/payroll/bonuses/${encodeURIComponent(bonusId)}`);

// ---------- LOP ----------
export const listLopRecords = () => apiClient.get("/v1/payroll/lop");

export const createLopRecord = (payload) => apiClient.post("/v1/payroll/lop", payload);

export const reviewLopRecord = (lopId, status, comment = "") =>
  apiClient.patch(`/v1/payroll/lop/${encodeURIComponent(lopId)}`, { status, comment });

// ---------- Benefits ----------
export const getBenefitsConfig = (companyId = "NEX-IND") =>
  apiClient.get(`/v1/benefits${qs({ companyId })}`);

export const saveBenefitsConfig = (companyId, activeKeys) =>
  apiClient.put("/v1/benefits", { companyId, activeKeys });

export const listBenefitAssignments = (params = {}) =>
  apiClient.get(`/v1/payroll/benefits/assignments${qs(params)}`);

export const createBenefitAssignment = (payload) =>
  apiClient.post("/v1/payroll/benefits/assignments", payload);

export const updateBenefitAssignment = (assignmentId, payload) =>
  apiClient.patch(`/v1/payroll/benefits/assignments/${encodeURIComponent(assignmentId)}`, payload);

// ---------- Reimbursements ----------
export const listReimbursements = (params = {}) =>
  apiClient.get(`/v1/payroll/reimbursements${qs(params)}`);

export const getReimbursement = (reimbursementId) =>
  apiClient.get(`/v1/payroll/reimbursements/${encodeURIComponent(reimbursementId)}`);

export const createReimbursement = (payload) =>
  apiClient.post("/v1/payroll/reimbursements", payload);

export const updateReimbursement = (reimbursementId, payload) =>
  apiClient.put(`/v1/payroll/reimbursements/${encodeURIComponent(reimbursementId)}`, payload);

export const updateReimbursementStatus = (reimbursementId, status, extra = {}) =>
  apiClient.patch(`/v1/payroll/reimbursements/${encodeURIComponent(reimbursementId)}/status`, {
    status,
    ...extra,
  });
