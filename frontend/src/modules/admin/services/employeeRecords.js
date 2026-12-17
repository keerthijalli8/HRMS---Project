import { apiClient, hasBackendSession } from "../../../api/index.js";
import initialEmployeeData from "../data/employeeData";

const EMPLOYEE_RECORDS_KEY = "hrms-employee-records";

function mapRoleLabel(roleValue) {
  const upper = String(roleValue || "EMPLOYEE").trim().toUpperCase();
  if (upper === "MANAGER") return "Manager";
  if (upper === "TEAM_LEAD" || upper === "TEAM LEADER") return "Team Leader";
  if (upper === "HR" || upper === "HR_ADMIN") return "HR";
  if (upper === "ADMIN" || upper === "SUPER_ADMIN" || upper === "IT_ADMIN") return "Administration";
  return upper === "EMPLOYEE" ? "Employee" : roleValue;
}

export function normalizeBackendEmployee(row) {
  const extra = row?.profile && typeof row.profile === "object" ? row.profile : {};
  const mode = String(row?.work_mode || extra.workMode || "office").toLowerCase();
  return {
    ...extra,
    id: row.id,
    name: row.name,
    email: row.work_email || extra.email || "",
    department: row.department || extra.department || "Engineering",
    designation: row.designation || extra.designation || "Employee",
    role: mapRoleLabel(extra.displayRole || row.role),
    rawRole: row.role,
    status: row.is_active === 0 ? "Inactive" : (extra.status || "Active"),
    workMode: mode === "hybrid" ? "Hybrid" : "Office",
    phone: row.phone || extra.phone || "",
    joiningDate: row.joining_date || extra.joiningDate || "",
  };
}

function normalizeRoleForBackend(rawRole, displayRole) {
  const v = String(rawRole || displayRole || "EMPLOYEE").trim().toUpperCase();
  if (v === "TEAM LEADER" || v === "TEAM LEAD" || v === "TEAM_LEAD" || v === "TL") return "TEAM_LEAD";
  if (v === "ADMINISTRATION" || v === "ADMIN" || v === "ORG ADMIN" || v === "ORGANIZATION ADMIN") return "ADMIN";
  if (v === "HR" || v === "HR MANAGER" || v === "HR ADMIN" || v === "HR_ADMIN") return v === "HR_ADMIN" ? "HR_ADMIN" : "HR";
  if (v === "SUPER ADMIN" || v === "SUPER_ADMIN") return "SUPER_ADMIN";
  if (v === "IT ADMIN" || v === "IT_ADMIN") return "IT_ADMIN";
  if (v.includes("MANAGER")) return "MANAGER";
  return ["EMPLOYEE", "TEAM_LEAD", "MANAGER", "HR", "HR_ADMIN", "IT_ADMIN", "ADMIN", "SUPER_ADMIN"].includes(v)
    ? v
    : "EMPLOYEE";
}

export async function syncEmployeeRecordsFromApi() {
  if (!hasBackendSession()) {
    return readEmployeeRecords();
  }
  try {
    const res = await apiClient.get("/v1/employees");
    const rows = Array.isArray(res?.data) ? res.data : [];
    const mapped = rows.map(normalizeBackendEmployee);
    saveEmployeeRecords(mapped);
    return mapped;
  } catch (error) {
    console.warn("Unable to sync employees from PostgreSQL API:", error);
    return readEmployeeRecords();
  }
}

export async function createEmployeeInApi(draft) {
  if (!hasBackendSession()) return null;
  const payload = {
    id: draft.id?.trim() || undefined,
    name: draft.name,
    workEmail: draft.email || `${String(draft.id || "user").toLowerCase()}@company.in`,
    department: draft.department || "Engineering",
    designation: draft.designation || draft.role || "Employee",
    role: normalizeRoleForBackend(draft.rawRole, draft.role),
    phone: draft.phone || undefined,
    workMode: String(draft.workMode || "office").toLowerCase(),
    joiningDate: draft.joiningDate || undefined,
    password: draft.password?.trim() || undefined,
    sendCredentialsEmail: true,
    loginUrl: typeof window !== "undefined" ? `${window.location.origin}/login` : undefined,
    profile: {
      project: draft.project || "",
      work: draft.work || "",
      salary: draft.salary ?? "",
      category: draft.category || "",
      displayRole: draft.role || "",
      status: draft.status || "Active",
      managerId: draft.managerId || "",
      departmentId: draft.departmentId || "",
    },
  };
  return apiClient.post("/v1/employees", payload);
}

export async function updateEmployeeInApi(employeeId, draft) {
  if (!hasBackendSession() || !employeeId) return null;
  const payload = {
    name: draft.name,
    department: draft.department,
    designation: draft.designation,
    role: (draft.rawRole || draft.role) ? normalizeRoleForBackend(draft.rawRole, draft.role) : undefined,
    isActive: draft.status === "Inactive" ? 0 : 1,
    phone: draft.phone,
    workMode: draft.workMode ? String(draft.workMode).toLowerCase() : undefined,
    joiningDate: draft.joiningDate,
    profile: {
      project: draft.project || "",
      work: draft.work || "",
      salary: draft.salary ?? "",
      category: draft.category || "",
      displayRole: draft.role || "",
      status: draft.status || "Active",
      managerId: draft.managerId || "",
      departmentId: draft.departmentId || "",
    },
  };
  return apiClient.patch(`/v1/employees/${encodeURIComponent(employeeId)}`, payload);
}

export async function deleteEmployeeInApi(employeeId) {
  if (!hasBackendSession() || !employeeId) return null;
  return apiClient.delete(`/v1/employees/${encodeURIComponent(employeeId)}`);
}

export function readEmployeeRecords() {
  const backend = hasBackendSession();
  try {
    const savedRecords = localStorage.getItem(EMPLOYEE_RECORDS_KEY);
    if (!savedRecords) return backend ? [] : initialEmployeeData;

    const parsedRecords = JSON.parse(savedRecords);
    if (!Array.isArray(parsedRecords)) {
      throw new TypeError("Saved employee records must be an array.");
    }

    if (backend) {
      return parsedRecords;
    }

    const savedById = new Map(parsedRecords.map((record) => [record.id, record]));
    const initialIds = new Set(initialEmployeeData.map((employee) => employee.id));
    return [
      ...initialEmployeeData.map((employee) => ({
        ...employee,
        ...(savedById.get(employee.id) || {}),
      })),
      ...parsedRecords.filter((record) => !initialIds.has(record.id)),
    ];
  } catch (error) {
    console.error("Unable to load saved employee records.", error);
    return backend ? [] : initialEmployeeData;
  }
}

export function saveEmployeeRecords(records) {
  localStorage.setItem(EMPLOYEE_RECORDS_KEY, JSON.stringify(records));
  window.dispatchEvent(new Event("hrms-employees-updated"));
}
