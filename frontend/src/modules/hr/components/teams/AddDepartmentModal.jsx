import React, { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import Icon from "../Icon";
import { loadAllEmployees, addDepartment } from "../../services/teamService";

const AVAILABLE_ICONS = [
  { id: "code", label: "Code" },
  { id: "users", label: "Users" },
  { id: "dollar-sign", label: "Finance" },
  { id: "trending-up", label: "Growth" },
  { id: "share-2", label: "Marketing" },
  { id: "settings", label: "Operations" },
  { id: "palette", label: "Design" },
  { id: "headphones", label: "Support" },
  { id: "shield", label: "Security" },
  { id: "briefcase", label: "General" },
];

const LABEL =
  "block text-muted text-[10.5px] font-semibold uppercase mb-1.5";

const FIELD =
  "w-full bg-surface2/70 border border-line rounded-lg px-3 py-2 text-xs text-ink outline-none focus:border-accent placeholder:text-muted transition-colors";

export default function AddDepartmentModal({
  isOpen,
  onClose,
  onSaved,
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("briefcase");
  const [headId, setHeadId] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const employees = useMemo(() => {
    return loadAllEmployees();
  }, []);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();

    // Safe validation
    const trimmedName =
      typeof name === "string"
        ? name.trim()
        : String(name || "").trim();

    if (!trimmedName) {
      setError("Department name is required.");
      return;
    }

    const trimmedDesc =
      typeof description === "string"
        ? description.trim()
        : String(description || "").trim();

    setIsSubmitting(true);
    setError("");

    try {
      const selectedHead = employees.find(
        (emp) => emp.id === headId
      );

      const res = addDepartment({
        name: trimmedName,
        description: trimmedDesc,
        icon,
        headName: selectedHead ? selectedHead.name : "",
        headId: headId || "",
      });

      if (res && res.ok === false) {
        setError(res.error || "Failed to create department");
        setIsSubmitting(false);
        return;
      }

      setIsSubmitting(false);

      if (onSaved) {
        onSaved(res?.department);
      }

      onClose();
    } catch (err) {
      setError(err.message || "Failed to create department");
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-department-title"
        className="relative w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-line bg-surface text-ink shadow-2xl"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-line p-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-accent/10 border border-accent/20 text-accent flex items-center justify-center shrink-0">
              <Icon name="briefcase" className="w-4 h-4" />
            </div>

            <h2
              id="add-department-title"
              className="font-display text-base font-bold text-ink"
            >
              Add New Department
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg border border-line bg-surface2 text-muted hover:text-ink hover:border-accent flex items-center justify-center transition"
          >
            <Icon name="x" className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="text-xs">
          <div className="p-4 flex flex-col gap-4">
            {/* Error Message */}
            {error && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-bad/30 bg-bad/10 p-3 text-xs text-bad"
              >
                <Icon
                  name="alert-circle"
                  className="w-4 h-4 shrink-0"
                />
                <span>{error}</span>
              </div>
            )}

            {/* Department Name */}
            <div>
              <label
                htmlFor="department-name"
                className={LABEL}
              >
                Department Name{" "}
                <span className="text-bad">*</span>
              </label>

              <input
                id="department-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError("");
                }}
                required
                placeholder="e.g. Data & Analytics"
                className={FIELD}
              />
            </div>

            {/* Department Icon */}
            <div>
              <label className={LABEL}>
                Department Icon
              </label>

              <div className="grid grid-cols-5 gap-2">
                {AVAILABLE_ICONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setIcon(item.id)}
                    aria-pressed={icon === item.id}
                    className={`min-w-0 flex flex-col items-center justify-center gap-1.5 rounded-lg border px-1 py-2.5 transition-colors ${
                      icon === item.id
                        ? "border-accent bg-accent/10 text-accent"
                        : "border-line bg-surface2/60 text-muted hover:border-accent hover:text-ink"
                    }`}
                    title={item.label}
                  >
                    <Icon
                      name={item.id}
                      className="w-4 h-4"
                    />

                    <span className="text-[10px] font-medium truncate max-w-full">
                      {item.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Description */}
            <div>
              <label
                htmlFor="department-description"
                className={LABEL}
              >
                Description
              </label>

              <textarea
                id="department-description"
                rows={3}
                value={description}
                onChange={(e) =>
                  setDescription(e.target.value)
                }
                placeholder="Brief summary of department responsibilities..."
                className={`${FIELD} resize-y`}
              />
            </div>

            {/* Department Head */}
            <div>
              <label
                htmlFor="department-head"
                className={LABEL}
              >
                Department Lead / Head (Optional)
              </label>

              <select
                id="department-head"
                value={headId}
                onChange={(e) =>
                  setHeadId(e.target.value)
                }
                className={FIELD}
              >
                <option value="">
                  Select a Department Head...
                </option>

                {employees.map((emp) => (
                  <option
                    key={emp.id}
                    value={emp.id}
                  >
                    {emp.name} ({emp.id}) &bull;{" "}
                    {emp.department}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-line bg-surface/90 p-4">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[var(--radius)] border border-line bg-surface2 text-ink hover:border-accent text-xs font-semibold transition"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-[var(--radius)] bg-accent text-on-accent text-xs font-semibold hover:brightness-105 active:scale-[0.98] transition flex items-center gap-1.5 shadow-md disabled:opacity-50"
            >
              <Icon
                name="plus"
                className="w-3.5 h-3.5 text-on-accent"
              />

              <span>
                {isSubmitting
                  ? "Creating..."
                  : "Create Department"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}