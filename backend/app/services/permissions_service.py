"""Effective role & user permissions resolution and enforcement."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.core import Employee, Organization, RolePermission

PERMISSION_MODULES: list[tuple[str, list[str]]] = [
    ("Dashboard", ["View Dashboard"]),
    ("Employees", ["View Employees", "Add Employee", "Edit Employee", "Delete Employee", "Export Employee Data"]),
    ("Departments", ["View Departments", "Create Department", "Edit Department", "Delete Department", "Add Employees", "Assign Department Manager"]),
    ("Attendance", ["View Attendance", "Edit Attendance", "Approve Attendance", "Export Attendance Reports"]),
    ("Leaves", ["View Leave Requests", "Apply for Leave", "Approve Leave", "Reject Leave", "Manage Leave Policies"]),
    ("Payroll", ["View Payroll", "Edit Salary Details", "Process Payroll", "Approve Payroll", "Generate Payslips", "Export Payroll Reports", "View Experience", "Edit Experience", "Configure Experience Slabs", "Edit Salary Components", "Manage Salary Structures", "Approve Salary Revisions"]),
    ("Performance", ["View Performance", "Create Review", "Edit Review", "Approve Review", "Export Performance Reports"]),
    ("Notifications", ["View Notifications", "Send Notifications", "Manage Preferences"]),
    ("Announcements", ["View Announcements", "Create Announcement", "Edit Announcement", "Publish Announcement", "Delete Announcement"]),
    ("Reports & Audits", ["View Reports", "Export Reports", "View Audit History"]),
    ("Settings", ["View Settings", "Edit Organization Settings"]),
    ("Company Branding", ["View Company Branding", "Apply Theme Across Company", "Edit Company Branding", "Change Theme Colours", "Upload Company Logo", "Manage Theme Presets", "Reset Theme to Default"]),
    ("Organization Profile", ["View Organization Profile", "Edit Organization Profile"]),
    ("HR Configuration", ["View HR Configuration", "Edit HR Configuration"]),
    ("Workflow Management", ["View Workflow Dashboard", "View Approval Workflows", "Create Approval Workflows", "Edit Approval Workflows", "Manage Approvers", "Manage Escalation Rules", "View Approval History", "Export Workflow Reports"]),
    ("Integrations", ["View Integrations", "Manage Integrations"]),
]

VALID_SCOPES: set[str] = {
    "All Organization Data",
    "Assigned Department Only",
    "Assigned Team Only",
    "Own Records Only",
    "Custom Scope",
    "All Organization Workflows",
    "Assigned Department Workflows",
    "Assigned Team Workflows",
    "Only Assigned Approval Requests",
    "Custom Department Scope",
}

DEFAULT_ROLE_MODULES: dict[str, str | list[str]] = {
    "Organization Admin": "all",
    "IT Admin": ["Dashboard", "Employees", "Attendance", "Leaves", "Notifications", "Reports & Audits", "Settings", "Integrations"],
    "HR Manager": [
        "Dashboard", "Employees", "Departments", "Attendance", "Leaves", "Payroll",
        "Performance", "Notifications", "Announcements", "Reports & Audits",
        "Organization Profile", "HR Configuration", "Settings",
    ],
    "Department Manager": [
        "Dashboard", "Employees", "Departments", "Attendance", "Leaves",
        "Payroll", "Performance", "Notifications", "Announcements", "Reports & Audits", "Settings",
    ],
    "Manager": [
        "Dashboard", "Employees", "Departments", "Attendance", "Leaves",
        "Payroll", "Performance", "Notifications", "Announcements", "Reports & Audits", "Settings",
    ],
    "Team Leader": [
        "Dashboard", "Employees", "Attendance", "Leaves",
        "Performance", "Notifications", "Announcements", "Reports & Audits", "Settings",
    ],
    "Payroll Admin": ["Dashboard", "Employees", "Payroll", "Notifications", "Reports & Audits", "Settings"],
    "Employee": ["Dashboard", "Attendance", "Leaves", "Payroll", "Performance", "Notifications", "Announcements", "Settings"],
}

DEFAULT_ROLE_ACTIONS: dict[str, dict[str, list[str]]] = {
    "HR Manager": {
        "Dashboard": ["View Dashboard"],
        "Employees": ["View Employees", "Add Employee", "Edit Employee", "Delete Employee", "Export Employee Data"],
        "Departments": ["View Departments", "Create Department", "Edit Department", "Delete Department", "Add Employees", "Assign Department Manager"],
        "Attendance": ["View Attendance", "Edit Attendance", "Approve Attendance", "Export Attendance Reports"],
        "Leaves": ["View Leave Requests", "Apply for Leave", "Approve Leave", "Reject Leave", "Manage Leave Policies"],
        "Payroll": ["View Payroll", "Edit Salary Details", "Process Payroll", "Approve Payroll", "Generate Payslips", "Export Payroll Reports", "View Experience", "Edit Experience", "Configure Experience Slabs", "Edit Salary Components", "Manage Salary Structures", "Approve Salary Revisions"],
        "Performance": ["View Performance", "Create Review", "Edit Review", "Approve Review", "Export Performance Reports"],
        "Notifications": ["View Notifications", "Send Notifications", "Manage Preferences"],
        "Announcements": ["View Announcements", "Create Announcement", "Edit Announcement", "Publish Announcement", "Delete Announcement"],
        "Reports & Audits": ["View Reports", "Export Reports", "View Audit History"],
        "Organization Profile": ["View Organization Profile"],
        "HR Configuration": ["View HR Configuration", "Edit HR Configuration"],
        "Settings": ["View Settings"],
    },
    "Department Manager": {
        "Dashboard": ["View Dashboard"],
        "Employees": ["View Employees", "Export Employee Data"],
        "Departments": ["View Departments"],
        "Attendance": ["View Attendance", "Approve Attendance", "Export Attendance Reports"],
        "Leaves": ["View Leave Requests", "Apply for Leave", "Approve Leave", "Reject Leave"],
        "Payroll": ["View Payroll"],
        "Performance": ["View Performance", "Create Review", "Edit Review", "Approve Review", "Export Performance Reports"],
        "Notifications": ["View Notifications", "Manage Preferences"],
        "Announcements": ["View Announcements"],
        "Reports & Audits": ["View Reports", "Export Reports"],
        "Settings": ["View Settings"],
    },
    "Manager": {
        "Dashboard": ["View Dashboard"],
        "Employees": ["View Employees", "Export Employee Data"],
        "Departments": ["View Departments"],
        "Attendance": ["View Attendance", "Approve Attendance", "Export Attendance Reports"],
        "Leaves": ["View Leave Requests", "Apply for Leave", "Approve Leave", "Reject Leave"],
        "Payroll": ["View Payroll"],
        "Performance": ["View Performance", "Create Review", "Edit Review", "Approve Review", "Export Performance Reports"],
        "Notifications": ["View Notifications", "Manage Preferences"],
        "Announcements": ["View Announcements"],
        "Reports & Audits": ["View Reports", "Export Reports"],
        "Settings": ["View Settings"],
    },
    "Team Leader": {
        "Dashboard": ["View Dashboard"],
        "Employees": ["View Employees"],
        "Attendance": ["View Attendance", "Approve Attendance"],
        "Leaves": ["View Leave Requests", "Apply for Leave", "Approve Leave", "Reject Leave"],
        "Performance": ["View Performance", "Create Review", "Edit Review"],
        "Notifications": ["View Notifications", "Manage Preferences"],
        "Announcements": ["View Announcements"],
        "Reports & Audits": ["View Reports"],
        "Settings": ["View Settings"],
    },
    "Payroll Admin": {
        "Dashboard": ["View Dashboard"],
        "Employees": ["View Employees", "Export Employee Data"],
        "Payroll": ["View Payroll", "Edit Salary Details", "Process Payroll", "Approve Payroll", "Generate Payslips", "Export Payroll Reports", "View Experience", "Edit Experience", "Configure Experience Slabs", "Edit Salary Components", "Manage Salary Structures", "Approve Salary Revisions"],
        "Notifications": ["View Notifications"],
        "Reports & Audits": ["View Reports", "Export Reports"],
        "Settings": ["View Settings"],
    },
    "IT Admin": {
        "Dashboard": ["View Dashboard"],
        "Employees": ["View Employees", "Add Employee", "Edit Employee", "Delete Employee", "Export Employee Data"],
        "Attendance": ["View Attendance"],
        "Leaves": ["View Leave Requests", "Apply for Leave"],
        "Notifications": ["View Notifications", "Send Notifications", "Manage Preferences"],
        "Reports & Audits": ["View Reports", "Export Reports", "View Audit History"],
        "Settings": ["View Settings", "Edit Organization Settings"],
        "Integrations": ["View Integrations", "Manage Integrations"],
    },
    "Employee": {
        "Dashboard": ["View Dashboard"],
        "Attendance": ["View Attendance"],
        "Leaves": ["View Leave Requests", "Apply for Leave"],
        "Payroll": ["View Payroll"],
        "Performance": ["View Performance"],
        "Notifications": ["View Notifications", "Manage Preferences"],
        "Announcements": ["View Announcements"],
        "Settings": ["View Settings"],
    },
}

VIEW_FALLBACK_ACTIONS = {
    "View Dashboard",
    "View Employees",
    "View Departments",
    "View Attendance",
    "View Leave Requests",
    "Apply for Leave",
    "View Payroll",
    "View Performance",
    "View Notifications",
    "View Announcements",
    "View Reports",
    "View Settings",
    "View Organization Profile",
    "View HR Configuration",
    "View Workflow Dashboard",
    "View Approval Workflows",
    "View Approval History",
    "View Integrations",
}


def normalize_display_role(raw_role: str | None) -> str:
    raw = (raw_role or "").strip()
    upper = raw.upper().replace("-", " ").replace("_", " ")
    upper = " ".join(upper.split())
    if upper in {"ADMIN", "ADMINISTRATOR", "ORG ADMIN", "ORGANIZATION ADMIN", "HEAD ADMIN", "ADMINISTRATION", "SYSTEM ADMINISTRATOR", "COMPANY ADMIN"}:
        return "Organization Admin"
    if upper in {"IT ADMIN", "IT ADMINISTRATOR", "IT ADMINISTRATION"}:
        return "IT Admin"
    if upper in {"HR", "HR ADMIN", "HR MANAGER", "HRBP"}:
        return "HR Manager"
    if upper in {"MANAGER", "MGR"}:
        return "Manager"
    if upper in {"DEPARTMENT MANAGER", "DEPT MANAGER"}:
        return "Department Manager"
    if upper in {"TEAM LEAD", "TEAM LEADER", "TL"}:
        return "Team Leader"
    if upper == "PAYROLL ADMIN":
        return "Payroll Admin"
    if upper in {"EMPLOYEE", "STAFF", "USER"}:
        return "Employee"
    return raw or "Employee"


def _candidate_role_keys(role: str | None, designation: str | None = None) -> list[str]:
    candidates: list[str] = []

    def _push(label: str | None) -> None:
        clean = (label or "").strip().upper()
        if not clean:
            return
        variants = [clean, clean.replace("_", " "), clean.replace(" ", "_")]
        for v in variants:
            if v not in candidates:
                candidates.append(v)

    _push(designation)
    display_designation = normalize_display_role(designation) if designation else None
    if display_designation and display_designation != "Employee":
        _push(display_designation)

    _push(role)
    display_role = normalize_display_role(role)
    _push(display_role)

    if display_role == "HR Manager":
        for k in ("HR MANAGER", "HR_MANAGER", "HR", "HR_ADMIN"):
            _push(k)
    elif display_role in {"Manager", "Department Manager"}:
        for k in ("DEPARTMENT MANAGER", "DEPARTMENT_MANAGER", "MANAGER"):
            _push(k)
    elif display_role == "Team Leader":
        for k in ("TEAM LEADER", "TEAM_LEADER", "TEAM_LEAD"):
            _push(k)
    elif display_role == "Organization Admin":
        for k in ("ORGANIZATION ADMIN", "ORGANIZATION_ADMIN", "ADMIN", "ADMINISTRATION"):
            _push(k)
    elif display_role == "IT Admin":
        for k in ("IT_ADMIN", "IT ADMIN", "IT ADMINISTRATION"):
            _push(k)
    elif display_role == "Employee":
        _push("EMPLOYEE")

    return candidates


def make_default_permissions(role: str | None) -> dict[str, Any]:
    role_name = normalize_display_role(role)
    allowed_modules = DEFAULT_ROLE_MODULES.get(role_name, DEFAULT_ROLE_MODULES["Employee"])
    action_map = DEFAULT_ROLE_ACTIONS.get(role_name, {})

    modules_state = {
        mod_name: (allowed_modules == "all" or mod_name in allowed_modules)
        for mod_name, _ in PERMISSION_MODULES
    }

    actions_state: dict[str, dict[str, bool]] = {}
    for mod_name, actions in PERMISSION_MODULES:
        if not modules_state[mod_name]:
            actions_state[mod_name] = {act: False for act in actions}
            continue
        if allowed_modules == "all":
            actions_state[mod_name] = {act: True for act in actions}
        elif mod_name in action_map:
            explicit = set(action_map[mod_name])
            actions_state[mod_name] = {act: act in explicit for act in actions}
        else:
            actions_state[mod_name] = {act: act in VIEW_FALLBACK_ACTIONS for act in actions}

    default_scope = (
        "Only Assigned Approval Requests"
        if role_name == "Employee"
        else "Assigned Team Workflows"
        if role_name == "Team Leader"
        else "Assigned Department Workflows"
        if role_name in {"Manager", "Department Manager"}
        else "All Organization Workflows"
    )

    return {
        "modules": modules_state,
        "actions": actions_state,
        "scope": default_scope,
        "customDepartments": [],
    }


def normalize_permission_state(raw: Any, role: str | None) -> dict[str, Any]:
    fallback = make_default_permissions(role)
    source = raw if isinstance(raw, dict) else {}
    raw_modules = source.get("modules") if isinstance(source.get("modules"), dict) else {}
    raw_actions = source.get("actions") if isinstance(source.get("actions"), dict) else {}

    modules_state = {
        mod_name: (
            bool(raw_modules[mod_name])
            if isinstance(raw_modules.get(mod_name), bool)
            else fallback["modules"][mod_name]
        )
        for mod_name, _ in PERMISSION_MODULES
    }

    actions_state: dict[str, dict[str, bool]] = {}
    for mod_name, actions in PERMISSION_MODULES:
        mod_raw_actions = raw_actions.get(mod_name) if isinstance(raw_actions.get(mod_name), dict) else {}
        actions_state[mod_name] = {
            act: (
                bool(mod_raw_actions[act])
                if isinstance(mod_raw_actions.get(act), bool)
                else (fallback["actions"][mod_name][act] if modules_state[mod_name] else False)
            )
            for act in actions
        }

    scope = source.get("scope") if source.get("scope") in VALID_SCOPES else fallback["scope"]
    custom_depts = source.get("customDepartments") if isinstance(source.get("customDepartments"), list) else []

    return {
        "modules": modules_state,
        "actions": actions_state,
        "scope": scope,
        "customDepartments": [str(item).strip() for item in custom_depts if str(item).strip()],
    }


def get_effective_permissions(
    db: Session,
    employee_id: str,
    role: str | None,
    designation: str | None = None,
) -> dict[str, Any]:
    """Resolve effective permissions: USER override -> Role config -> Role default."""
    canonical_upper = (role or "EMPLOYEE").strip().upper()

    emp = db.get(Employee, employee_id)
    org = db.get(Organization, emp.organization_id) if emp and emp.organization_id else None
    tenant_id = org.tenant_id if org else None

    if tenant_id:
        rows = db.scalars(
            select(RolePermission).where(RolePermission.tenant_id == tenant_id)
        ).all()
    else:
        rows = db.scalars(
            select(RolePermission).where(RolePermission.tenant_id.is_(None))
        ).all()

    prefix = f"{tenant_id}::" if tenant_id else ""
    by_key: dict[str, dict[str, Any]] = {}
    for r in rows:
        try:
            raw_key = r.role_key.strip().upper()
            if prefix and raw_key.startswith(prefix.upper()):
                raw_key = raw_key[len(prefix):]
            by_key[raw_key] = json.loads(r.permissions_json or "{}")
        except json.JSONDecodeError:
            continue

    user_key = f"USER:{employee_id.strip().upper()}"
    selected_raw: dict[str, Any] | None = None
    source = "default"
    resolved_key = normalize_display_role(role).upper()

    if user_key in by_key and isinstance(by_key[user_key].get("modules"), dict):
        selected_raw = by_key[user_key]
        source = "user"
        resolved_key = user_key
    else:
        for candidate in _candidate_role_keys(role, designation):
            row_data = by_key.get(candidate)
            if row_data and isinstance(row_data.get("modules"), dict):
                selected_raw = row_data
                source = "role"
                resolved_key = candidate
                break

    effective = normalize_permission_state(selected_raw, role)

    # Safeguard: Organization Admin cannot lock themselves out of Dashboard or Settings.
    if canonical_upper == "ADMIN":
        effective["modules"]["Dashboard"] = True
        effective["actions"]["Dashboard"]["View Dashboard"] = True
        effective["modules"]["Settings"] = True
        effective["actions"]["Settings"]["View Settings"] = True

    effective["source"] = source
    effective["resolvedRoleKey"] = resolved_key
    effective["employeeId"] = employee_id
    effective["role"] = canonical_upper
    return effective


def has_effective_permission(
    db: Session,
    employee_id: str,
    role: str | None,
    module_name: str,
    action_name: str | None = None,
) -> tuple[bool, dict[str, Any]]:
    emp = db.get(Employee, employee_id)
    designation = emp.designation if emp else None
    effective = get_effective_permissions(db, employee_id, role, designation=designation)

    mod_allowed = bool(effective["modules"].get(module_name, False))
    if not mod_allowed:
        return False, effective
    if action_name:
        return bool(effective["actions"].get(module_name, {}).get(action_name, False)), effective
    return True, effective
