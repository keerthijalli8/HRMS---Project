import { useSearchParams } from "react-router-dom";
import "../style/KpiRecordsRoute.css";

const pageTitles = {
  employees: "Employees",
  departments: "Departments",
  leaves: "Leaves",
  payroll: "Payroll",
  documents: "Documents",
  performance: "Performance",
  support: "Help & Support",
};

const filterTitles = {
  all: "All Records",
  totalDepartments: "Total Departments",
  activeDepartments: "Active Departments",
  totalEmployees: "Total Employees",
  completed: "Reviews Completed",
  pending: "Pending Records",
  average: "Average Score",
  high: "High Priority",
  report: "Performance Report",
};

const moduleFilterTitles = {
  employees: {
    all: "Company Directory",
  },
  departments: {
    totalDepartments: "All Departments",
    activeDepartments: "Active Departments",
    totalEmployees: "Department Staff",
  },
  leaves: {
    All: "All Requests",
    Pending: "Pending Requests",
    Approved: "Approved Requests",
    Rejected: "Rejected Requests",
  },
  payroll: {
    All: "All Payroll Records",
    Paid: "Paid Disbursements",
    Pending: "Pending Disbursements",
    Employees: "Staff Compensation",
    "Monthly Payroll": "Monthly Summary",
    Deductions: "Deductions",
    "Payroll Status": "Processing Status",
  },
  documents: {
    "Total Documents": "All Documents",
    Submitted: "Submitted Files",
    Pending: "Pending Verification",
    Approved: "Approved Files",
    Verified: "Verified Files",
    Rejected: "Rejected Files",
  },
  support: {
    all: "All Tickets",
    Open: "Open Tickets",
    "In Progress": "In Progress",
    high: "High Priority",
    pending: "Pending Review",
    Resolved: "Resolved Tickets",
    Closed: "Closed Tickets",
  },
  performance: {
    total: "All Reviews",
    completed: "Completed Reviews",
    pending: "Pending Reviews",
    average: "Average Scores",
  },
};

const roleDisplayTitles = {
  "All Employees": "Company Directory",
  Employee: "Staff Directory",
  Administration: "Administration",
  Manager: "Managers",
  HR: "HR Team",
  "Team Leader": "Team Leaders",
};

const roleDisplayDescriptions = {
  "All Employees": "Complete workforce directory across all roles and departments.",
  Employee: "Browse staff assignments, work modes, and project details.",
  Administration: "Personnel managing company operations and administration.",
  Manager: "Department managers, reporting structure, and compensation details.",
  HR: "Project HR, Administrative HR, and Recruitment HR specialists.",
  "Team Leader": "Team leads and their active project responsibilities.",
};

function getFilterTitle(module, filter) {
  if (moduleFilterTitles[module]?.[filter]) return moduleFilterTitles[module][filter];
  if (!filter) return pageTitles[module] || "All Records";
  if (filter.startsWith("workmode:")) {
    const mode = filter.slice("workmode:".length).trim();
    return `${mode} Workforce`;
  }
  if (filter.startsWith("role:")) {
    const role = filter.slice("role:".length).trim();
    return roleDisplayTitles[role] || `${role} Directory`;
  }
  if (filter.startsWith("report:")) {
    const report = filter.slice("report:".length).replaceAll("-", " ");
    return `${report.replace(/\b\w/g, (letter) => letter.toUpperCase())} Report`;
  }
  if (filterTitles[filter]) return filterTitles[filter];
  return filter.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getFilterDescription(module, filter) {
  if (filter.startsWith("role:")) {
    const role = filter.slice("role:".length).trim();
    return roleDisplayDescriptions[role] || `Filtered records for the ${role} category.`;
  }
  if (filter.startsWith("workmode:")) {
    const mode = filter.slice("workmode:".length).trim().toLowerCase();
    return `Employees assigned to ${mode} work mode across departments.`;
  }
  const moduleDescriptions = {
    employees: "Browse and filter active workforce records, roles, and assignments.",
    departments: "Department hierarchy, managers, and headcount overview.",
    leaves: "Review filtered employee leave requests and approval statuses.",
    payroll: "Payroll runs, salary disbursements, and compensation records.",
    documents: "Employee documents and verification statuses.",
    performance: "Performance evaluations, review completion, and ratings.",
    support: "Support tickets filtered by status and priority.",
  };
  return moduleDescriptions[module] || "Viewing filtered records for the selected module.";
}

export default function KpiRecordsRoute({ module, children }) {
  const [searchParams] = useSearchParams();
  const filter = searchParams.get("filter") || "";
  const title = getFilterTitle(module, filter);
  const description = getFilterDescription(module, filter);

  return (
    <div
      className="kpi-records-route"
      data-module={module}
      data-filter={filter}
    >
      <header className="kpi-records-header">
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
      </header>
      {children}
    </div>
  );
}
