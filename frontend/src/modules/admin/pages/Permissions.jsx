import { useEffect, useMemo, useState } from "react";
import { apiClient, getStoredToken } from "../../../api/index.js";
import { useAuth } from "../../../auth/AuthContext.jsx";
import {
  PERMISSION_MODULES as modules,
  DATA_SCOPES as scopes,
  normalizeDisplayRole,
  makeDefaultPermissions as makeDefault,
  normalizePermissionState,
  notifyPermissionsUpdated,
} from "../../../auth/permissions.js";
import {
  Check,
  ChevronDown,
  Database,
  RotateCcw,
  Save,
  UserRound,
  Users,
} from "lucide-react";
import { readEmployeeRecords, syncEmployeeRecordsFromApi } from "../services/employeeRecords";
import { ConfirmationModal } from "../components/Modal";
import { useAdminToast } from "../components/EnterpriseKit";
import "../style/Modules.css";
import "../style/OrganizationAdmin.css";

const keyFor = (type, id) => "hrms-permissions-" + type + "-" + id;

function loadLocalPermission(targetType, targetId, role) {
  try {
    const saved = localStorage.getItem(keyFor(targetType, targetId));
    return saved ? JSON.parse(saved) : makeDefault(role);
  } catch {
    return makeDefault(role);
  }
}

function Heading({ title, description }) {
  return (
    <div className="module-card-heading">
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
    </div>
  );
}

function PermissionActions({
  moduleName,
  actions,
  permissionState,
  toggleAction,
}) {
  return (
    <div className="permission-actions">
      {actions.map((action) => (
        <label key={action}>
          <input
            type="checkbox"
            checked={Boolean(permissionState.actions[moduleName]?.[action])}
            onChange={() => toggleAction(moduleName, action)}
          />
          <span>{action}</span>
          <small>
            {permissionState.actions[moduleName]?.[action]
              ? "Allowed"
              : "Denied"}
          </small>
        </label>
      ))}
    </div>
  );
}

export default function Permissions() {
  const { refreshPermissions } = useAuth();
  const { showToast } = useAdminToast();
  const [employees, setEmployees] = useState(() => readEmployeeRecords());
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  useEffect(() => {
    if (!getStoredToken() || getStoredToken().startsWith("hrms-test-only:")) return;
    let active = true;
    syncEmployeeRecordsFromApi({ includeInactive: true }).then((list) => {
      if (active && Array.isArray(list)) setEmployees(list);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const roles = useMemo(
    () => [
      ...new Set([
        "Organization Admin",
        "HR Manager",
        "Department Manager",
        "Team Leader",
        "Payroll Admin",
        "Manager",
        "Employee",
        "IT Admin",
        ...employees
          .map((employee) => normalizeDisplayRole(employee.role))
          .filter(Boolean),
      ]),
    ],
    [employees],
  );

  const people = employees.filter(
    (employee) => employee.status !== "Inactive",
  );

  const [targetType, setTargetType] = useState("role");
  const [targetId, setTargetId] = useState("Organization Admin");
  const [permissionState, setPermissionState] = useState(() =>
    makeDefault("Organization Admin"),
  );
  const [expanded, setExpanded] = useState(
    () => new Set(["Employees", "Workflow Management"]),
  );
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const selectedPerson = people.find(
    (employee) => String(employee.id) === String(targetId),
  );

  const selectedRole =
    targetType === "role"
      ? targetId
      : selectedPerson?.role || "Employee";

  const hasBackendSession = () => {
    const t = getStoredToken();
    return Boolean(t && !t.startsWith("hrms-test-only:"));
  };

  useEffect(() => {
    if (!hasBackendSession()) return;
    let active = true;
    apiClient
      .get("/v1/permissions")
      .then((res) => {
        if (!active || !res?.data || typeof res.data !== "object") return;
        const permKey = targetType === "role" ? String(targetId).toUpperCase() : `USER:${targetId}`;
        if (res.data[permKey]) {
          setPermissionState(normalizePermissionState(res.data[permKey], selectedRole));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [targetType, targetId, selectedRole]);

  const selectTarget = async (type, id) => {
    setTargetType(type);
    setTargetId(id);
    setLoading(true);

    const role =
      type === "role"
        ? id
        : people.find((employee) => String(employee.id) === String(id))
            ?.role || "Employee";

    setPermissionState(
      normalizePermissionState(loadLocalPermission(type, id, role), role),
    );

    setLoading(false);
  };

  const toggleModule = (name) =>
    setPermissionState((current) => ({
      ...current,
      modules: {
        ...current.modules,
        [name]: !current.modules[name],
      },
      actions: {
        ...current.actions,
        [name]: Object.fromEntries(
          (modules.find(([module]) => module === name)?.[1] || []).map(
            (action) => [action, !current.modules[name]],
          ),
        ),
      },
    }));

  const toggleAction = (module, action) =>
    setPermissionState((current) => ({
      ...current,
      modules: {
        ...current.modules,
        [module]: true,
      },
      actions: {
        ...current.actions,
        [module]: {
          ...current.actions[module],
          [action]: !current.actions[module]?.[action],
        },
      },
    }));

  const visibleModules = modules.filter(([name, actions]) =>
    (name + " " + actions.join(" "))
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  const allowedModules = Object.values(permissionState.modules).filter(
    Boolean,
  ).length;

  const allowedActions = Object.values(permissionState.actions)
    .flatMap((actions) => Object.values(actions))
    .filter(Boolean).length;

  const selectAll = () =>
    setPermissionState((current) => ({
      ...current,
      modules: Object.fromEntries(
        modules.map(([name]) => [name, true]),
      ),
      actions: Object.fromEntries(
        modules.map(([name, actions]) => [
          name,
          Object.fromEntries(actions.map((action) => [action, true])),
        ]),
      ),
    }));

  const clearAll = () =>
    setPermissionState((current) => ({
      ...current,
      modules: Object.fromEntries(
        modules.map(([name]) => [name, false]),
      ),
      actions: Object.fromEntries(
        modules.map(([name, actions]) => [
          name,
          Object.fromEntries(actions.map((action) => [action, false])),
        ]),
      ),
    }));

  const reset = () =>
    setPermissionState(normalizePermissionState(null, selectedRole));

  const save = () => {
    setConfirmSaveOpen(true);
  };

  const executeSave = async () => {
    setLoading(true);
    try {
      localStorage.setItem(
        keyFor(targetType, targetId),
        JSON.stringify(permissionState),
      );
      if (hasBackendSession()) {
        const roleKey = targetType === "role" ? String(targetId).toUpperCase() : `USER:${targetId}`;
        await apiClient.put("/v1/permissions", {
          roleKey,
          permissions: permissionState,
        });
        setNotice("Permissions saved to database and applied across roles.");
        showToast("Permissions saved to database.", "success");
      } else {
        setNotice("Permissions saved locally and applied.");
        showToast("Permissions saved locally.", "success");
      }
      notifyPermissionsUpdated({ targetType, targetId });
      refreshPermissions?.();
      setConfirmSaveOpen(false);
    } catch (err) {
      const msg = err?.message || "Unable to save permissions.";
      setNotice(msg);
      showToast(msg, "error");
    }

    setLoading(false);
    window.setTimeout(() => setNotice(""), 4000);
  };

  return (
    <div className="module-page permissions-page">
      <header className="module-page-header">
        <div>
          <p>
            Configure module access, action permissions and organizational
            data scope.
          </p>
        </div>
      </header>

      {notice && (
        <div className="module-notice">
          <Check size={16} />
          {notice}
        </div>
      )}

      <section className="permissions-target module-card">
        <div className="permissions-target-type">
          <button
            className={targetType === "role" ? "active" : ""}
            onClick={() => selectTarget("role", "Organization Admin")}
          >
            <Users size={16} />
            Role
          </button>
          <button
            className={targetType === "user" ? "active" : ""}
            onClick={() => selectTarget("user", people[0]?.id || "")}
          >
            <UserRound size={16} />
            Individual User
          </button>
        </div>

        <select
          value={targetId}
          onChange={(event) =>
            selectTarget(targetType, event.target.value)
          }
        >
          {(targetType === "role"
            ? roles
            : people.map((employee) => employee.id)
          ).map((id) => (
            <option value={id} key={id}>
              {targetType === "role"
                ? id
                : people.find(
                    (employee) => String(employee.id) === String(id),
                  )?.name +
                  " (" +
                  id +
                  ")"}
            </option>
          ))}
        </select>

        {targetType === "user" && (
          <span className="permissions-inherited">
            Inherited role: {selectedRole}
          </span>
        )}
      </section>

      <div className="permissions-toolbar">
        <button className="module-button secondary" onClick={selectAll}>
          Select all
        </button>
        <button className="module-button secondary" onClick={clearAll}>
          Clear all
        </button>
        <button className="module-button secondary" onClick={reset}>
          <RotateCcw size={15} />
          Reset to Role Defaults
        </button>
      </div>

      <div className="permissions-layout">
        <main>
          <section className="module-card permissions-section">
            <Heading
              title="Module and action permissions"
              description="Deny by default. Expand Workflow Management to configure grouped actions."
            />

            {loading && (
              <p className="permissions-empty">Loading permission data...</p>
            )}

            {!loading &&
              visibleModules.map(([name, actions]) => (
                <div className="permission-module" key={name}>
                  <div className="permission-module-header">
                    <button
                      className="permission-expand"
                      onClick={() =>
                        setExpanded((current) => {
                          const next = new Set(current);
                          next.has(name)
                            ? next.delete(name)
                            : next.add(name);
                          return next;
                        })
                      }
                    >
                      <ChevronDown
                        className={expanded.has(name) ? "expanded" : ""}
                        size={17}
                      />
                      <strong>{name}</strong>
                      <span>
                        {
                          actions.filter(
                            (action) =>
                              permissionState.actions[name]?.[action],
                          ).length
                        }
                        /{actions.length} actions allowed
                      </span>
                    </button>

                    <button
                      className={
                        "permission-toggle " +
                        (permissionState.modules[name]
                          ? "allowed"
                          : "denied")
                      }
                      onClick={() => toggleModule(name)}
                    >
                      {permissionState.modules[name]
                        ? name === "Workflow Management"
                          ? "View Workflow Management"
                          : "Allow Access"
                        : name === "Workflow Management"
                          ? "No Access"
                          : "Deny Access"}
                    </button>
                  </div>

                  {expanded.has(name) && (
                    <PermissionActions
                      moduleName={name}
                      actions={actions}
                      permissionState={permissionState}
                      toggleAction={toggleAction}
                    />
                  )}
                </div>
              ))}

            {!visibleModules.length && (
              <p className="permissions-empty">
                No permissions match your search.
              </p>
            )}
          </section>

          <section className="module-card permissions-section">
            <Heading
              title="Data scope permissions"
              description="Limit records to the selected organization, department, team, or assigned approval requests."
            />

            <div className="scope-grid">
              {scopes.map((scope) => (
                <label
                  className={
                    permissionState.scope === scope ? "selected" : ""
                  }
                  key={scope}
                >
                  <input
                    type="radio"
                    name="scope"
                    checked={permissionState.scope === scope}
                    onChange={() =>
                      setPermissionState({
                        ...permissionState,
                        scope,
                      })
                    }
                  />
                  <Database size={16} />
                  <span>{scope}</span>
                </label>
              ))}
            </div>

            {(permissionState.scope === "Custom Scope" ||
              permissionState.scope === "Custom Department Scope") && (
              <input
                className="module-input"
                placeholder="Specific departments, teams, or workflow boundaries"
                value={permissionState.customDepartments.join(", ")}
                onChange={(event) =>
                  setPermissionState({
                    ...permissionState,
                    customDepartments: event.target.value
                      .split(",")
                      .map((item) => item.trim())
                      .filter(Boolean),
                  })
                }
              />
            )}
          </section>
        </main>

        <aside className="permissions-summary module-card">
          <Heading
            title="Permission summary"
            description={
              targetType === "role"
                ? "Role: " + targetId
                : "User: " + (selectedPerson?.name || targetId)
            }
          />

          <div className="permission-summary-stat">
            <strong>{allowedModules}</strong>
            <span>Modules enabled</span>
          </div>

          <div className="permission-summary-stat">
            <strong>{allowedActions}</strong>
            <span>Actions allowed</span>
          </div>

          <div className="permission-summary-scope">
            <span>Data scope</span>
            <strong>{permissionState.scope}</strong>
          </div>

          <button
            className="module-button permissions-save"
            disabled={loading}
            onClick={save}
          >
            <Save size={16} />
            Save Changes
          </button>

          <button
            className="module-button secondary permissions-cancel"
            onClick={reset}
          >
            Cancel Changes
          </button>
        </aside>
      </div>

      <ConfirmationModal
        open={confirmSaveOpen}
        title="Save Permission Policy"
        message={`Save permissions for ${targetType === "role" ? `role ${targetId}` : selectedPerson?.name || "selected user"}?`}
        confirmLabel="Save Permissions"
        busy={loading}
        onConfirm={executeSave}
        onCancel={() => !loading && setConfirmSaveOpen(false)}
      />
    </div>
  );
}