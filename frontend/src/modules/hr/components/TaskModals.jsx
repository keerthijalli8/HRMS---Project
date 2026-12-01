
import React, { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon.jsx";
import { Avatar } from "./Avatar.jsx";
import { StatusPill } from "./StatusPill.jsx";
import { Select } from "./Select.jsx";
import { loadEmployees } from "../services/employeeStore.js";
import { formatDate, formatDateTime } from "../utils/format.js";
import * as store from "../services/taskStore.js";


// ============================================================
// CONFIGURATION
// ============================================================

const HR_CATEGORIES = [
  "Employee Documentation",
  "Recruitment & Onboarding",
  "Payroll & Compliance",
  "Attendance & Leave",
  "Performance Review",
  "Training & Development",
  "Employee Engagement",
  "Offboarding",
  "Administrative Tasks"
];

const PRIORITIES = [
  "Critical",
  "High",
  "Medium",
  "Low"
];

const INPUT = `
  w-full min-w-0 px-3 py-2.5
  rounded-xl bg-surface border border-line
  text-xs text-ink
  focus:outline-none focus:border-accent
`;

const PRIMARY = `
  px-4 py-2 rounded-lg
  bg-accent text-on-accent
  text-xs font-semibold
  hover:opacity-90 transition cursor-pointer
  disabled:opacity-50
  disabled:cursor-not-allowed
`;

const SECONDARY = `
  px-3 py-2 rounded-lg
  bg-surface2 border border-line
  text-ink text-xs font-semibold
  hover:border-accent transition cursor-pointer
`;

const normalize = value =>
  String(value ?? "").trim().toLowerCase();

const empId = employee =>
  String(employee?.id || employee?.employeeId || "");

const empName = employee =>
  employee?.name || employee?.fullName || "Unknown";

const empDept = employee =>
  employee?.dept || employee?.department || "Unassigned";

const empRole = employee =>
  employee?.systemRole || employee?.role || "Employee";

const dateLabel = value =>
  value ? formatDate(value) : "—";

function localDate(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

function isHR(user) {
  const role = normalize(empRole(user));
  return role.includes("hr") ||
    role.includes("human resources");
}

function roleGroup(employee) {
  const role = normalize(empRole(employee))
    .replace(/[^a-z0-9]/g, "");

  if (role.includes("superadmin")) return "Super Admin";
  if (role.includes("itadmin")) return "IT Admin";
  if (role.includes("hrmanager")) return "HR Manager";
  if (role.includes("hrlead")) return "HR Manager";
  if (role.includes("hradmin")) return "HR Manager";
  if (role.includes("hr")) return "HR Executive";
  if (role.includes("admin")) return "Admin";
  if (role.includes("teamlead")) return "Team Lead";
  if (role === "tl") return "Team Lead";
  if (role.includes("manager")) return "Manager";

  return "Employee";
}

function samePerson(user, id, name) {
  const currentId = normalize(
    user?.employeeId || user?.id
  );

  if (currentId && id) {
    return currentId === normalize(id);
  }

  return Boolean(
    user?.name &&
    name &&
    normalize(user.name) === normalize(name)
  );
}

function isAssignee(task, user) {
  return samePerson(
    user,
    task?.assigneeId,
    task?.assigneeName
  );
}

function canAssign(user) {
  return Boolean(
    user && store.canUserAssignTasks(user)
  );
}

function canManage(task, user) {
  if (!user || !task) return false;

  if (
    samePerson(
      user,
      task.assignedByEmpId,
      task.assignedByName
    )
  ) {
    return true;
  }

  return canAssign(user) &&
    (store.getTeamTasks(user) || []).some(
      item => item.id === task.id
    );
}

function isFinal(task) {
  return [
    "Completed",
    "Closed",
    "Cancelled",
    "Canceled"
  ].includes(task?.status);
}

function eligibleEmployees(user) {
  if (!canAssign(user)) return [];

  return (loadEmployees() || []).filter(employee => {
    if (!empId(employee)) return false;

    if (
      samePerson(
        user,
        empId(employee),
        empName(employee)
      )
    ) {
      return false;
    }

    const status = normalize(
      employee.employmentStatus || employee.status
    );

    if (
      employee.isActive === false ||
      [
        "inactive",
        "suspended",
        "terminated",
        "resigned",
        "disabled"
      ].includes(status)
    ) {
      return false;
    }

    for (const key of [
      "companyId",
      "tenantId",
      "organizationId"
    ]) {
      if (
        user[key] &&
        employee[key] &&
        normalize(user[key]) !== normalize(employee[key])
      ) {
        return false;
      }
    }

    const role = roleGroup(employee);

    if (role === "Super Admin") return false;

    if (isHR(user)) {
      return [
        "Employee",
        "Team Lead",
        "Manager",
        "IT Admin",
        "HR Executive"
      ].includes(role);
    }

    return true;
  });
}

async function execute(action, ...args) {
  if (typeof action !== "function") {
    throw new Error(
      "This operation is not available in the task store."
    );
  }

  const result = await action(...args);

  if (result === false || result?.success === false) {
    throw new Error(
      result?.message || "Unable to complete operation."
    );
  }

  return result;
}


// ============================================================
// SHARED COMPONENTS
// ============================================================

function Field({ label, children }) {
  return (
    <label className="flex flex-col gap-1.5 min-w-0">
      <span className="text-xs font-semibold text-ink">
        {label}
      </span>
      {children}
    </label>
  );
}

function ErrorMessage({ message }) {
  return message ? (
    <div role="alert" className="
      p-3 rounded-lg bg-bad/10
      border border-bad/30 text-bad text-xs
    ">
      {message}
    </div>
  ) : null;
}

function Modal({
  title,
  subtitle,
  children,
  footer,
  onClose,
  wide = false
}) {
  return createPortal(
    <div className="
      fixed inset-0 z-50
      flex items-center justify-center
      p-4 bg-black/60 backdrop-blur-sm
    ">
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`
          glass-card !p-0 bg-surface
          border border-line rounded-2xl
          shadow-2xl w-full
          max-h-[92vh] flex flex-col
          overflow-hidden
          ${wide ? "max-w-3xl" : "max-w-lg"}
        `}
      >
        <header className="
          px-4 py-4 border-b border-line
          flex items-center justify-between
          bg-surface2/30 shrink-0
        ">
          <div className="min-w-0">
            <h2 className="
              font-display font-bold
              text-ink text-base
            ">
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
            className="
              p-2 rounded-lg text-muted
              hover:bg-surface2 cursor-pointer
            "
          >
            <Icon name="x" className="w-4 h-4" />
          </button>
        </header>

        <div className="
          flex-1 min-h-0 overflow-y-auto
          p-4 space-y-4 text-xs
        ">
          {children}
        </div>

        {footer && (
          <footer className="
            px-4 py-3 border-t border-line
            flex flex-wrap items-center
            justify-end gap-2 shrink-0
            bg-surface2/30
          ">
            {footer}
          </footer>
        )}
      </section>
    </div>,
    document.body
  );
}

function FormModal({
  title,
  subtitle,
  onClose,
  onSave,
  saveLabel,
  children,
  wide,
  disabled = false
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy || disabled) return;

    setError("");
    setBusy(true);

    try {
      await onSave();
      onClose?.();
    } catch (err) {
      setError(err.message || "Unable to save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={title}
      subtitle={subtitle}
      wide={wide}
      onClose={() => !busy && onClose?.()}
      footer={
        <>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className={SECONDARY}
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={busy || disabled}
            onClick={save}
            className={PRIMARY}
          >
            {busy ? "Processing..." : saveLabel}
          </button>
        </>
      }
    >
      <ErrorMessage message={error} />
      {children}
    </Modal>
  );
}


// ============================================================
// EMPLOYEE PICKER
// ============================================================

function EmployeePicker({
  employees,
  selected,
  setSelected,
  multiple = true
}) {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("All");
  const [department, setDepartment] = useState("All");
  const [message, setMessage] = useState("");
  const [verified, setVerified] = useState(false);

  const roles = [
    ...new Set(employees.map(roleGroup))
  ].sort();

  const departments = [
    ...new Set(employees.map(empDept))
  ].sort();

  const filtered = employees.filter(employee => {
    if (
      role !== "All" &&
      roleGroup(employee) !== role
    ) return false;

    if (
      department !== "All" &&
      empDept(employee) !== department
    ) return false;

    return normalize([
      empId(employee),
      empName(employee),
      empDept(employee),
      roleGroup(employee)
    ].join(" ")).includes(normalize(search));
  });

  const toggle = id => {
    setSelected(previous =>
      previous.includes(id)
        ? previous.filter(item => item !== id)
        : multiple ? [...previous, id] : [id]
    );
  };

  const verify = () => {
    const employee = filtered.find(item =>
      normalize(empId(item)) === normalize(search)
    );

    if (!employee || !search.trim()) {
      setVerified(false);
      setMessage("No eligible employee found for this ID.");
      return;
    }

    const id = empId(employee);

    setSelected(previous =>
      multiple
        ? [...new Set([...previous, id])]
        : [id]
    );

    setVerified(true);
    setMessage(`${empName(employee)} verified.`);
  };

  return (
    <div className="space-y-3">

      <div className="flex items-center justify-between">
        <span className="font-semibold text-ink">
          Assign To Employee(s) *
        </span>

        <span className="text-accent font-semibold">
          {selected.length} selected
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">

        <Field label="Assign To Role">
          <Select
            value={role}
            onChange={e => {
              setRole(e.target.value);
              setMessage("");
            }}
          >
            <option value="All">All Eligible Roles</option>

            {roles.map(item => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Department">
          <Select
            value={department}
            onChange={e => {
              setDepartment(e.target.value);
              setMessage("");
            }}
          >
            <option value="All">All Departments</option>

            {departments.map(item => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </Field>

      </div>

      <div className="flex gap-2">

        <input
          value={search}
          onChange={e => {
            setSearch(e.target.value);
            setMessage("");
          }}
          placeholder="Enter Employee ID or Name"
          aria-label="Search employee"
          className={INPUT}
        />

        <button
          type="button"
          onClick={verify}
          className={`${PRIMARY} shrink-0`}
        >
          Verify ID
        </button>

      </div>

      {message && (
        <p className={
          verified ? "text-good" : "text-bad"
        }>
          {message}
        </p>
      )}

      <div className="
        max-h-[160px] overflow-y-auto
        space-y-1.5 p-2 rounded-xl
        border border-line bg-surface2/30
      ">

        {!filtered.length && (
          <p className="p-4 text-center text-muted">
            No eligible employees found.
          </p>
        )}

        {filtered.map(employee => {
          const id = empId(employee);
          const checked = selected.includes(id);

          return (
            <button
              key={id}
              type="button"
              aria-pressed={checked}
              onClick={() => toggle(id)}
              className={`
                w-full p-2 rounded-lg border
                flex items-center justify-between
                text-left cursor-pointer
                ${
                  checked
                    ? "bg-accent/10 border-accent"
                    : "bg-surface border-line"
                }
              `}
            >
              <div className="flex items-center gap-2 min-w-0">

                <Avatar
                  name={empName(employee)}
                  employeeId={id}
                  size="sm"
                />

                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {empName(employee)}
                  </p>

                  <p className="text-[10.5px] text-muted">
                    {id} · {roleGroup(employee)} · {empDept(employee)}
                  </p>
                </div>

              </div>

              <span className={`
                w-4 h-4 rounded border
                flex items-center justify-center shrink-0
                ${
                  checked
                    ? "bg-accent text-on-accent border-accent"
                    : "border-line"
                }
              `}>
                {checked && (
                  <Icon name="check" className="w-3 h-3" />
                )}
              </span>
            </button>
          );
        })}

      </div>

      {employees.filter(employee =>
        selected.includes(empId(employee))
      ).map(employee => (

        <div
          key={empId(employee)}
          className="
            p-3 rounded-xl border border-accent/30
            bg-accent/5 space-y-2
          "
        >
          <div className="flex items-center justify-between">
            <span className="text-good font-semibold">
              Selected Employee
            </span>

            <button
              type="button"
              onClick={() => toggle(empId(employee))}
              className="text-muted hover:text-bad"
            >
              <Icon name="x" className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">

            {[
              ["Employee ID", empId(employee)],
              ["Employee Name", empName(employee)],
              ["Role", roleGroup(employee)],
              ["Department", empDept(employee)]
            ].map(([label, value]) => (

              <div key={label}>
                <p className="text-[10px] text-muted">
                  {label}
                </p>
                <p className="font-semibold text-ink mt-1">
                  {value}
                </p>
              </div>

            ))}

          </div>
        </div>

      ))}

    </div>
  );
}


// ============================================================
// ATTACHMENTS
// ============================================================

function Attachments({ files, setFiles }) {
  const [error, setError] = useState("");

  const upload = e => {
    const selected = Array.from(e.target.files || []);
    const valid = [];
    const errors = [];

    selected.forEach(file => {
      if (
        !/\.(pdf|xlsx|xls|docx|doc|csv|txt|png|jpg|jpeg)$/i
          .test(file.name)
      ) {
        errors.push(`${file.name}: unsupported format.`);
        return;
      }

      if (file.size > 15 * 1024 * 1024) {
        errors.push(`${file.name}: exceeds 15 MB.`);
        return;
      }

      valid.push({
        name: file.name,
        size: `${(file.size / 1048576).toFixed(2)} MB`,
        type: file.name.split(".").pop().toLowerCase()
      });
    });

    setFiles(previous => [...previous, ...valid]);
    setError(errors.join(" "));
    e.target.value = "";
  };

  return (
    <div className="space-y-2">

      <label className="
        flex items-center justify-center gap-2
        p-3 rounded-xl border border-dashed
        border-line bg-surface2/30
        text-accent font-semibold cursor-pointer
      ">
        <Icon name="paperclip" className="w-4 h-4" />
        Attach Supporting Documents

        <input
          type="file"
          multiple
          accept=".pdf,.xlsx,.xls,.doc,.docx,.csv,.txt,.png,.jpg,.jpeg"
          onChange={upload}
          className="hidden"
        />
      </label>

      <ErrorMessage message={error} />

      {files.map((file, index) => (
        <div
          key={index}
          className="
            flex items-center gap-2 p-2
            border border-line rounded-lg
          "
        >
          <Icon
            name="file-text"
            className="w-4 h-4 text-accent"
          />

          <span className="flex-1 truncate text-ink">
            {file.name}
          </span>

          <span className="text-muted">
            {file.size}
          </span>

          <button
            type="button"
            aria-label="Remove attachment"
            onClick={() =>
              setFiles(previous =>
                previous.filter((_, i) => i !== index)
              )
            }
          >
            <Icon name="x" className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}

      <p className="text-[10px] text-muted">
        Max 15 MB per file. Frontend attachment metadata only.
      </p>

    </div>
  );
}


// ============================================================
// ASSIGN TASK
// ============================================================

function AssignForm({
  currentUser,
  onClose,
  onTriggerToast
}) {
  const categories = isHR(currentUser)
    ? HR_CATEGORIES
    : [
        ...HR_CATEGORIES,
        "Project Management",
        "Technical Tasks",
        "Team Operations"
      ];

  const employees = useMemo(
    () => eligibleEmployees(currentUser),
    [currentUser]
  );

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(categories[0]);
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState([]);
  const [priority, setPriority] = useState("Medium");
  const [startDate, setStartDate] = useState(localDate());
  const [dueDate, setDueDate] = useState(localDate(5));
  const [instructions, setInstructions] = useState("");
  const [files, setFiles] = useState([]);

  const save = async () => {
    if (!canAssign(currentUser)) {
      throw new Error("You cannot assign tasks.");
    }

    if (!title.trim() || !description.trim()) {
      throw new Error("Enter task title and description.");
    }

    if (!categories.includes(category)) {
      throw new Error("Select a valid task category.");
    }

    if (!selected.length) {
      throw new Error("Select at least one employee.");
    }

    if (
      !startDate ||
      !dueDate ||
      dueDate < startDate ||
      dueDate < localDate()
    ) {
      throw new Error("Please select valid task dates.");
    }

    const assignees = eligibleEmployees(currentUser)
      .filter(employee =>
        selected.includes(empId(employee))
      );

    if (assignees.length !== selected.length) {
      throw new Error(
        "One or more employees are no longer eligible."
      );
    }

    await execute(
      store.createTask,
      {
        title: title.trim(),
        description: description.trim(),
        category,
        taskCategory: category,
        assignees,
        priority,
        startDate,
        dueDate,
        instructions,
        attachments: files
      },
      currentUser
    );

    onTriggerToast?.(
      `Task assigned to ${assignees.length} employee(s).`
    );
  };

  return (
    <FormModal
      title="Assign New Task"
      subtitle="Manage employee responsibilities and deliverables"
      onClose={onClose}
      onSave={save}
      saveLabel="Assign Task"
      disabled={!canAssign(currentUser)}
      wide
    >

      {!canAssign(currentUser) && (
        <ErrorMessage message="Task assignment permission is not enabled." />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

        <Field label="Task Title *">
          <input
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Enter task title"
            className={INPUT}
          />
        </Field>

        <Field label="Task Category *">
          <Select
            value={category}
            onChange={e => setCategory(e.target.value)}
          >
            {categories.map(item => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </Field>

      </div>

      <Field label="Task Description *">
        <textarea
          rows={3}
          value={description}
          onChange={e => setDescription(e.target.value)}
          placeholder="Enter task details..."
          className={INPUT}
        />
      </Field>

      <EmployeePicker
        employees={employees}
        selected={selected}
        setSelected={setSelected}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">

        <Field label="Priority">
          <Select
            value={priority}
            onChange={e => setPriority(e.target.value)}
          >
            {PRIORITIES.map(item => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Start Date *">
          <input
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
            className={INPUT}
          />
        </Field>

        <Field label="Due Date *">
          <input
            type="date"
            value={dueDate}
            min={startDate > localDate() ? startDate : localDate()}
            onChange={e => setDueDate(e.target.value)}
            className={INPUT}
          />
        </Field>

      </div>

      <Field label="Additional Instructions">
        <textarea
          rows={2}
          value={instructions}
          onChange={e => setInstructions(e.target.value)}
          className={INPUT}
        />
      </Field>

      <Attachments files={files} setFiles={setFiles} />

    </FormModal>
  );
}

export const AssignTaskModal = props =>
  props.isOpen ? <AssignForm {...props} /> : null;


// ============================================================
// TASK DETAILS
// ============================================================

export const TaskDetailModal = ({
  task,
  currentUser,
  isOpen = true,
  onClose,
  onTriggerToast,
  onOpenReassign,
  onOpenChangeDue,
  onOpenChangeDueDate,
  onOpenUpdateProgress,
  onOpenComplete,
  onOpenVerifyClose
}) => {
  const [tab, setTab] = useState("overview");
  const [action, setAction] = useState("");
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!task || !isOpen) return null;

  const mine = isAssignee(task, currentUser);
  const manager = canManage(task, currentUser);
  const editable = manager && !isFinal(task);

  const progress = Math.max(
    0,
    Math.min(100, Number(task.progress) || 0)
  );

  const openAction = (name, callback) => {
    if (typeof callback === "function") {
      callback(task);
      onClose?.();
    } else {
      setAction(name);
    }
  };

  const commonProps = {
    task,
    currentUser,
    isOpen: true,
    onClose: () => setAction(""),
    onTriggerToast
  };

  if (action === "progress") {
    return <UpdateProgressModal {...commonProps} />;
  }

  if (action === "complete") {
    return <CompleteTaskModal {...commonProps} />;
  }

  if (action === "reassign") {
    return <ReassignTaskModal {...commonProps} />;
  }

  if (action === "due") {
    return <ChangeDueDateModal {...commonProps} />;
  }

  if (action === "verify") {
    return <VerifyCloseModal {...commonProps} />;
  }

  if (action === "edit") {
    return <EditTaskModal {...commonProps} />;
  }

  if (action === "cancel") {
    return <CancelTaskModal {...commonProps} />;
  }

  const start = async () => {
    if (busy || !mine || task.status !== "Pending") return;

    setBusy(true);
    setError("");

    try {
      await execute(store.startTask, task.id, currentUser);
      onTriggerToast?.("Task started.");
      onClose?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const addComment = async () => {
    if (!comment.trim() || busy) return;

    setBusy(true);
    setError("");

    try {
      await execute(
        store.addTaskComment,
        task.id,
        comment.trim(),
        currentUser
      );

      setComment("");
      onTriggerToast?.("Comment added.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Task Details"
      subtitle={task.id}
      wide
      onClose={onClose}
      footer={
        <>

          {editable && (
            <>
              {typeof store["updateTaskDetails"] === "function" && (
                <button
                  className={SECONDARY}
                  onClick={() => setAction("edit")}
                >
                  Edit Task
                </button>
              )}

              <button
                className={SECONDARY}
                onClick={() =>
                  openAction("reassign", onOpenReassign)
                }
              >
                Reassign
              </button>

              <button
                className={SECONDARY}
                onClick={() =>
                  openAction(
                    "due",
                    onOpenChangeDueDate || onOpenChangeDue
                  )
                }
              >
                Change Due Date
              </button>

              {typeof store["cancelTask"] === "function" && (
                <button
                  className="
                    px-3 py-2 rounded-lg
                    bg-bad/10 text-bad
                    border border-bad/30
                    font-semibold cursor-pointer
                  "
                  onClick={() => setAction("cancel")}
                >
                  Cancel Task
                </button>
              )}
            </>
          )}

          {mine && task.status === "Pending" && (
            <button
              disabled={busy}
              className={PRIMARY}
              onClick={start}
            >
              Start Task
            </button>
          )}

          {mine &&
            ["In Progress", "On Hold"].includes(task.status) && (
              <>
                <button
                  className={SECONDARY}
                  onClick={() =>
                    openAction("progress", onOpenUpdateProgress)
                  }
                >
                  Update Progress
                </button>

                <button
                  className={PRIMARY}
                  onClick={() =>
                    openAction("complete", onOpenComplete)
                  }
                >
                  Complete
                </button>
              </>
          )}

          {manager && !mine && task.status === "Completed" && (
            <button
              className={PRIMARY}
              onClick={() =>
                openAction("verify", onOpenVerifyClose)
              }
            >
              Verify & Close
            </button>
          )}

          <button className={SECONDARY} onClick={onClose}>
            Close
          </button>

        </>
      }
    >

      <ErrorMessage message={error} />

      <div className="space-y-2">

        <div className="flex flex-wrap items-center gap-2">
          <StatusPill status={task.status} />

          <span className="font-semibold text-accent">
            {task.priority} Priority
          </span>

          {!isFinal(task) && store.isTaskOverdue(task) && (
            <span className="text-bad font-semibold">
              Overdue
            </span>
          )}
        </div>

        <h3 className="font-display font-bold text-lg text-ink">
          {task.title}
        </h3>

        <p className="text-muted">
          {task.category || task.taskCategory || "Task Management"}
        </p>

      </div>

      <div className="flex gap-2 border-b border-line pb-2">

        {[
          ["overview", "Overview"],
          ["comments", `Comments (${task.comments?.length || 0})`],
          ["activity", "Activity Log"]
        ].map(([id, label]) => (

          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`
              px-3 py-2 rounded-lg font-semibold
              ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "text-muted hover:bg-surface2"
              }
            `}
          >
            {label}
          </button>

        ))}

      </div>

      {tab === "overview" && (
        <>

          <div className="p-3 border border-line rounded-xl space-y-2">

            <div className="flex justify-between">
              <span className="font-semibold text-ink">
                Task Progress
              </span>
              <span className="font-num font-bold text-accent">
                {progress}%
              </span>
            </div>

            <div className="h-2 bg-surface2 rounded-full overflow-hidden">
              <div
                className="h-full bg-accent rounded-full"
                style={{ width: `${progress}%` }}
              />
            </div>

          </div>

          <div className="space-y-1">
            <p className="font-semibold text-ink">Description</p>
            <p className="p-3 rounded-lg bg-surface2/30 border border-line whitespace-pre-wrap">
              {task.description}
            </p>
          </div>

          {task.instructions && (
            <div className="space-y-1">
              <p className="font-semibold text-ink">
                Additional Instructions
              </p>
              <p className="p-3 rounded-lg border border-line whitespace-pre-wrap">
                {task.instructions}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

            {[
              [
                "Assigned To",
                task.assigneeName,
                task.assigneeId,
                task.assigneeRole
              ],
              [
                "Assigned By",
                task.assignedByName,
                task.assignedByEmpId,
                task.assignedByRole
              ]
            ].map(([label, name, id, role]) => (

              <div
                key={label}
                className="
                  p-3 rounded-xl border border-line
                  flex items-center gap-3
                "
              >
                <Avatar name={name || "Unknown"} employeeId={id} size="sm" />

                <div>
                  <p className="text-muted">{label}</p>
                  <p className="font-semibold text-ink mt-1">{name}</p>
                  <p className="text-[10px] text-muted">{id} · {role}</p>
                </div>
              </div>

            ))}

          </div>

          <div className="grid grid-cols-3 gap-2">

            {[
              ["Assigned Date", task.assignedDate],
              ["Start Date", task.startDate],
              ["Due Date", task.dueDate]
            ].map(([label, value]) => (

              <div key={label} className="p-3 border border-line rounded-lg">
                <p className="text-muted">{label}</p>
                <p className="font-num font-semibold text-ink mt-1">
                  {dateLabel(value)}
                </p>
              </div>

            ))}

          </div>

          {task.completionRemarks && (
            <p className="p-3 rounded-lg bg-good/10 text-good">
              Completion: {task.completionRemarks}
            </p>
          )}

          {task.cancellationReason && (
            <p className="p-3 rounded-lg bg-bad/10 text-bad">
              Cancellation: {task.cancellationReason}
            </p>
          )}

          {task.attachments?.length > 0 && (
            <div className="space-y-2">
              <p className="font-semibold text-ink">Attachments</p>

              {task.attachments.map((file, index) => (
                <div key={index} className="p-2 border border-line rounded-lg">
                  {file.name} · {file.size}
                </div>
              ))}
            </div>
          )}

        </>
      )}

      {tab === "comments" && (
        <div className="space-y-3">

          {!task.comments?.length && (
            <p className="text-muted text-center py-5">
              No comments yet.
            </p>
          )}

          {(task.comments || []).map((item, index) => (
            <div key={item.id || index} className="p-3 border border-line rounded-lg">
              <p className="font-semibold text-ink">
                {item.author} · {item.authorRole}
              </p>

              <p className="text-muted text-[10px] mt-1">
                {item.timestamp ? formatDateTime(item.timestamp) : ""}
              </p>

              <p className="mt-2 text-ink whitespace-pre-wrap">
                {item.text}
              </p>
            </div>
          ))}

          <div className="flex gap-2">
            <input
              value={comment}
              onChange={e => setComment(e.target.value)}
              placeholder="Write a comment..."
              className={INPUT}
            />

            <button
              disabled={busy || !comment.trim()}
              onClick={addComment}
              className={PRIMARY}
            >
              Send
            </button>
          </div>

        </div>
      )}

      {tab === "activity" && (
        <div className="space-y-2">

          {!task.activityHistory?.length && (
            <p className="text-center text-muted py-5">
              No activity recorded.
            </p>
          )}

          {(task.activityHistory || []).map((item, index) => (
            <div key={item.id || index} className="p-3 rounded-lg border border-line">
              <p className="font-semibold text-ink">{item.action}</p>
              <p className="text-muted mt-1">
                By {item.by} · {item.timestamp ? formatDateTime(item.timestamp) : ""}
              </p>
            </div>
          ))}

        </div>
      )}

    </Modal>
  );
};


// ============================================================
// UPDATE PROGRESS
// ============================================================

export const UpdateProgressModal = ({
  task,
  currentUser,
  isOpen,
  onClose,
  onTriggerToast
}) => {
  const [progress, setProgress] = useState(
    Math.max(0, Math.min(100, Number(task?.progress) || 0))
  );

  if (!isOpen || !task) return null;

  const allowed = isAssignee(task, currentUser) &&
    ["In Progress", "On Hold"].includes(task.status);

  return (
    <FormModal
      title="Update Progress"
      subtitle={task.title}
      onClose={onClose}
      saveLabel="Save Progress"
      disabled={!allowed}
      onSave={async () => {
        if (!allowed) throw new Error("Permission denied.");

        await execute(
          store.updateTaskProgress,
          task.id,
          progress,
          currentUser
        );

        onTriggerToast?.(`Progress updated to ${progress}%`);
      }}
    >
      <div className="text-center text-3xl font-num font-bold text-accent">
        {progress}%
      </div>

      <input
        type="range"
        min="0"
        max="100"
        step="5"
        value={progress}
        onChange={e => setProgress(Number(e.target.value))}
        className="w-full accent-accent"
      />

    </FormModal>
  );
};


// ============================================================
// COMPLETE TASK
// ============================================================

export const CompleteTaskModal = ({
  task,
  currentUser,
  isOpen,
  onClose,
  onTriggerToast
}) => {
  const [remarks, setRemarks] = useState("");

  if (!isOpen || !task) return null;

  const allowed = isAssignee(task, currentUser) &&
    ["In Progress", "On Hold"].includes(task.status);

  return (
    <FormModal
      title="Complete Task"
      subtitle={task.title}
      onClose={onClose}
      saveLabel="Submit for Review"
      disabled={!allowed}
      onSave={async () => {
        if (!allowed) throw new Error("Permission denied.");

        if (!remarks.trim()) {
          throw new Error("Enter completion remarks.");
        }

        await execute(
          store.completeTask,
          task.id,
          remarks.trim(),
          currentUser
        );

        onTriggerToast?.("Task submitted for review.");
      }}
    >
      <Field label="Completion Remarks *">
        <textarea
          rows={4}
          value={remarks}
          onChange={e => setRemarks(e.target.value)}
          className={INPUT}
          placeholder="Enter completed work details..."
        />
      </Field>
    </FormModal>
  );
};


// ============================================================
// REASSIGN TASK
// ============================================================

export const ReassignTaskModal = ({
  task,
  currentUser,
  isOpen,
  onClose,
  onTriggerToast
}) => {
  const [selected, setSelected] = useState([]);

  const employees = useMemo(() =>
    isOpen
      ? eligibleEmployees(currentUser).filter(employee =>
          normalize(empId(employee)) !== normalize(task?.assigneeId)
        )
      : [],
    [isOpen, currentUser, task?.assigneeId]
  );

  if (!isOpen || !task) return null;

  const allowed = canManage(task, currentUser) && !isFinal(task);

  return (
    <FormModal
      title="Reassign Task"
      subtitle={task.title}
      onClose={onClose}
      saveLabel="Confirm Reassignment"
      disabled={!allowed}
      onSave={async () => {
        if (!allowed) throw new Error("Permission denied.");

        const employee = eligibleEmployees(currentUser)
          .find(item =>
            empId(item) === selected[0] &&
            normalize(empId(item)) !== normalize(task.assigneeId)
          );

        if (!employee) {
          throw new Error("Select an eligible new employee.");
        }

        await execute(
          store.reassignTask,
          task.id,
          employee,
          currentUser
        );

        onTriggerToast?.(`Reassigned to ${empName(employee)}`);
      }}
    >
      <p className="p-3 rounded-lg border border-line text-muted">
        Current Assignee: {task.assigneeName}
      </p>

      <EmployeePicker
        employees={employees}
        selected={selected}
        setSelected={setSelected}
        multiple={false}
      />
    </FormModal>
  );
};


// ============================================================
// CHANGE DUE DATE
// ============================================================

export const ChangeDueDateModal = ({
  task,
  currentUser,
  isOpen,
  onClose,
  onTriggerToast
}) => {
  const [date, setDate] = useState(task?.dueDate || "");

  if (!isOpen || !task) return null;

  const allowed = canManage(task, currentUser) && !isFinal(task);

  return (
    <FormModal
      title="Change Due Date"
      subtitle={task.title}
      onClose={onClose}
      saveLabel="Update Date"
      disabled={!allowed}
      onSave={async () => {
        if (!allowed) throw new Error("Permission denied.");

        if (
          !date ||
          date < localDate() ||
          (task.startDate && date < task.startDate)
        ) {
          throw new Error("Select a valid new due date.");
        }

        await execute(
          store.changeTaskDueDate,
          task.id,
          date,
          currentUser
        );

        onTriggerToast?.("Due date updated.");
      }}
    >
      <p className="text-muted">
        Current Due Date: {dateLabel(task.dueDate)}
      </p>

      <Field label="New Due Date *">
        <input
          type="date"
          value={date}
          min={localDate()}
          onChange={e => setDate(e.target.value)}
          className={INPUT}
        />
      </Field>
    </FormModal>
  );
};


// ============================================================
// VERIFY AND CLOSE
// ============================================================

export const VerifyCloseModal = ({
  task,
  currentUser,
  isOpen,
  onClose,
  onTriggerToast
}) => {
  const [note, setNote] = useState("");

  if (!isOpen || !task) return null;

  const allowed = canManage(task, currentUser) &&
    !isAssignee(task, currentUser) &&
    task.status === "Completed";

  return (
    <FormModal
      title="Verify & Close Task"
      subtitle={task.title}
      onClose={onClose}
      saveLabel="Close Task"
      disabled={!allowed}
      onSave={async () => {
        if (!allowed) throw new Error("Permission denied.");

        await execute(
          store.verifyAndCloseTask,
          task.id,
          note,
          currentUser
        );

        onTriggerToast?.("Task verified and closed.");
      }}
    >
      <Field label="Closing Remarks">
        <textarea
          rows={3}
          value={note}
          onChange={e => setNote(e.target.value)}
          className={INPUT}
          placeholder="Enter review remarks..."
        />
      </Field>
    </FormModal>
  );
};


// ============================================================
// EDIT TASK
// ============================================================

export const EditTaskModal = ({
  task,
  currentUser,
  isOpen,
  onClose,
  onTriggerToast
}) => {
  const [title, setTitle] = useState(task?.title || "");
  const [description, setDescription] = useState(task?.description || "");
  const [priority, setPriority] = useState(task?.priority || "Medium");

  if (!isOpen || !task) return null;

  const allowed = canManage(task, currentUser) &&
    !isFinal(task) &&
    typeof store["updateTaskDetails"] === "function";

  return (
    <FormModal
      title="Edit Task"
      subtitle={task.id}
      onClose={onClose}
      saveLabel="Save Changes"
      disabled={!allowed}
      onSave={async () => {
        if (!allowed) throw new Error("Permission denied.");

        if (!title.trim() || !description.trim()) {
          throw new Error("Title and description are required.");
        }

        await execute(
          store["updateTaskDetails"],
          task.id,
          {
            title: title.trim(),
            description: description.trim(),
            priority
          },
          currentUser
        );

        onTriggerToast?.("Task updated.");
      }}
    >
      <Field label="Task Title">
        <input
          value={title}
          onChange={e => setTitle(e.target.value)}
          className={INPUT}
        />
      </Field>

      <Field label="Description">
        <textarea
          rows={4}
          value={description}
          onChange={e => setDescription(e.target.value)}
          className={INPUT}
        />
      </Field>

      <Field label="Priority">
        <Select
          value={priority}
          onChange={e => setPriority(e.target.value)}
        >
          {PRIORITIES.map(item => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </Select>
      </Field>

    </FormModal>
  );
};


// ============================================================
// CANCEL TASK
// ============================================================

export const CancelTaskModal = ({
  task,
  currentUser,
  isOpen,
  onClose,
  onTriggerToast
}) => {
  const [reason, setReason] = useState("");

  if (!isOpen || !task) return null;

  const allowed = canManage(task, currentUser) &&
    !isFinal(task) &&
    typeof store["cancelTask"] === "function";

  return (
    <FormModal
      title="Cancel Task"
      subtitle={task.title}
      onClose={onClose}
      saveLabel="Confirm Cancellation"
      disabled={!allowed}
      onSave={async () => {
        if (!allowed) throw new Error("Permission denied.");

        if (!reason.trim()) {
          throw new Error("Enter cancellation reason.");
        }

        await execute(
          store["cancelTask"],
          task.id,
          reason.trim(),
          currentUser
        );

        onTriggerToast?.("Task cancelled.");
      }}
    >
      <div className="p-3 rounded-lg bg-bad/10 border border-bad/30 text-bad">
        This task will be cancelled and retained in Task History
        if supported by the task store.
      </div>

      <Field label="Cancellation Reason *">
        <textarea
          rows={3}
          value={reason}
          onChange={e => setReason(e.target.value)}
          className={INPUT}
          placeholder="Enter cancellation reason..."
        />
      </Field>
    </FormModal>
  );
};
