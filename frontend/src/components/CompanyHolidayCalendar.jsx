import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { apiClient, hasBackendSession } from "../api/index.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { publishLiveSync, subscribeLiveSync } from "../services/liveSync.js";
import "../styles/CompanyHolidayCalendar.css";

const STORAGE_KEY = "hrms-company-holidays";

const SAMPLE_HOLIDAYS = [
  {
    id: "sample-company-1",
    name: "Annual Foundation Day",
    date: "2026-11-14",
    type: "Company Holiday",
    description: "Sample company holiday for frontend demonstration.",
    location: "All India offices",
    department: "All departments",
    createdBy: "Admin User",
    sample: true,
  },
  {
    id: "sample-festival-1",
    name: "Sample Regional Holiday",
    date: "2026-11-22",
    type: "Festival Holiday",
    description: "Sample festival holiday record. This date is not officially verified.",
    location: "Karnataka (demo)",
    department: "All departments",
    createdBy: "Admin User",
    sample: true,
  },
];

const EMPTY_HOLIDAY = {
  name: "",
  date: "",
  type: "Company Holiday",
  description: "",
  location: "All Locations",
  department: "All departments",
};

const TYPE_KEYS = {
  "Company Holiday": "company",
  "Festival Holiday": "government",
  "Government Holiday": "government",
};

const PRIVILEGED_ROLES = new Set([
  "ADMIN",
  "HR_ADMIN",
  "SUPER_ADMIN",
  "HR",
  "MANAGER",
  "ADMINISTRATION",
]);

function toLocalDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function normalizeCategory(rawType) {
  const val = String(rawType || "").toLowerCase();
  if (val.includes("festival") || val.includes("government") || val === "public" || val === "national") {
    return "Festival Holiday";
  }
  return "Company Holiday";
}

function readStoredHolidays(fallback) {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export default function CompanyHolidayCalendar({ openHolidayRequest = 0 }) {
  const { user } = useAuth();
  const backend = hasBackendSession();

  const [holidays, setHolidays] = useState(() =>
    backend ? [] : readStoredHolidays(SAMPLE_HOLIDAYS)
  );
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  );
  const [filter, setFilter] = useState("All");
  const [selectedHoliday, setSelectedHoliday] = useState(null);
  const [draft, setDraft] = useState(EMPTY_HOLIDAY);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (backend) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(holidays));
    } catch {
      // ignore storage quota errors
    }
  }, [backend, holidays]);

  const loadHolidays = useCallback(() => {
    if (!hasBackendSession()) {
      setHolidays(readStoredHolidays(SAMPLE_HOLIDAYS));
      return Promise.resolve();
    }
    return apiClient
      .get("/v1/holidays")
      .then((res) => {
        if (!Array.isArray(res?.data)) return;
        const mapped = res.data.map((h) => ({
          id: h.id,
          name: h.title || h.name || "Holiday",
          date: h.holidayDate || h.date,
          type: normalizeCategory(h.category || h.type),
          description: h.description || "",
          location: h.location || "All Locations",
          department: h.department || "All departments",
          createdBy: h.createdBy || "Admin",
          sample: false,
        }));
        setHolidays(mapped);
        setSelectedHoliday((prev) =>
          prev ? mapped.find((m) => m.id === prev.id) || null : null
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadHolidays();
    return subscribeLiveSync(["holidays", "attendance", "state"], loadHolidays, {
      pollIntervalMs: 5000,
    });
  }, [loadHolidays]);

  const authRole = String(user?.role || "").trim().toUpperCase();
  const canManage = PRIVILEGED_ROLES.has(authRole);

  useEffect(() => {
    if (!openHolidayRequest || !canManage) return;
    setDraft(EMPTY_HOLIDAY);
    setError("");
    setShowForm(true);
  }, [openHolidayRequest, canManage]);

  useEffect(() => {
    if (!showForm && !selectedHoliday) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setShowForm(false);
        setSelectedHoliday(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [showForm, selectedHoliday]);

  const visible = useMemo(
    () => holidays.filter((holiday) => filter === "All" || holiday.type === filter),
    [holidays, filter]
  );

  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const padCount = (first.getDay() + 6) % 7;
    return [
      ...Array(padCount).fill(null),
      ...Array.from({ length: count }, (_, index) =>
        toLocalDateKey(new Date(month.getFullYear(), month.getMonth(), index + 1))
      ),
    ];
  }, [month]);

  const todayKey = toLocalDateKey(new Date());

  const openNew = () => {
    setDraft(EMPTY_HOLIDAY);
    setError("");
    setShowForm(true);
  };

  const openEdit = (holiday) => {
    setDraft({ ...holiday });
    setError("");
    setSelectedHoliday(null);
    setShowForm(true);
  };

  const saveHoliday = async (event) => {
    event.preventDefault();
    if (saving) return;
    if (!draft.name.trim() || !draft.date || !draft.location.trim()) {
      setError("Holiday name, date, and applicable location are required.");
      return;
    }

    let savedId = draft.id;
    if (hasBackendSession()) {
      setSaving(true);
      try {
        if (draft.id && String(draft.id).startsWith("HOL_")) {
          const res = await apiClient.patch(`/v1/holidays/${encodeURIComponent(draft.id)}`, {
            title: draft.name.trim(),
            holidayDate: draft.date,
            category: draft.type,
            location: draft.location.trim(),
            description: draft.description,
            department: draft.department,
          });
          if (res?.data?.id) savedId = res.data.id;
        } else {
          const res = await apiClient.post("/v1/holidays", {
            title: draft.name.trim(),
            holidayDate: draft.date,
            category: draft.type,
            location: draft.location.trim(),
            description: draft.description,
            department: draft.department,
          });
          if (res?.data?.id) savedId = res.data.id;
        }
      } catch (err) {
        setError(err?.message || "Unable to save holiday to database.");
        setSaving(false);
        return;
      }
      setSaving(false);
    }

    const next = {
      ...draft,
      id: savedId || `holiday-${Date.now()}`,
      name: draft.name.trim(),
      createdBy: draft.createdBy || user?.name || "Admin User",
      sample: false,
    };

    setHolidays((current) => {
      const updated = draft.id
        ? current.map((holiday) => (holiday.id === draft.id ? next : holiday))
        : [...current, next];
      if (!backend) {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        } catch {
          // ignore storage errors
        }
      }
      return updated;
    });
    publishLiveSync(["holidays", "attendance", "state"], { reason: "holiday-saved" });
    setShowForm(false);
    setDraft(EMPTY_HOLIDAY);
  };

  const deleteHoliday = async (holiday) => {
    if (!canManage || !window.confirm(`Delete ${holiday.name}?`)) return;
    if (hasBackendSession() && holiday?.id && String(holiday.id).startsWith("HOL_")) {
      try {
        await apiClient.delete(`/v1/holidays/${encodeURIComponent(holiday.id)}`);
      } catch {
        // Fallback remove from local view
      }
    }
    setHolidays((current) => {
      const updated = current.filter((item) => item.id !== holiday.id);
      if (!backend) {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        } catch {
          // ignore storage errors
        }
      }
      return updated;
    });
    publishLiveSync(["holidays", "attendance", "state"], { reason: "holiday-deleted" });
    setSelectedHoliday(null);
  };

  const goToday = () => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const changeMonth = (amount) =>
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  const update = (key, value) => setDraft((current) => ({ ...current, [key]: value }));

  const canPortal = typeof document !== "undefined";

  const addEditModal = showForm ? (
    <div
      className="company-holiday-overlay"
      onClick={() => !saving && setShowForm(false)}
    >
      <form
        className="company-holiday-modal"
        onSubmit={saveHoliday}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="company-holiday-modal-heading">
          <div>
            <span className="company-holiday-eyebrow">HOLIDAY MANAGEMENT</span>
            <h3>{draft.id ? "Edit Holiday" : "Add Holiday"}</h3>
          </div>
          <button
            type="button"
            aria-label="Close holiday form"
            onClick={() => !saving && setShowForm(false)}
          >
            <X size={18} />
          </button>
        </div>

        {error && <p className="company-holiday-error">{error}</p>}

        <div className="company-holiday-form-grid">
          <label>
            Holiday Name
            <input
              required
              value={draft.name}
              onChange={(event) => update("name", event.target.value)}
            />
          </label>
          <label>
            Holiday Date
            <input
              required
              type="date"
              value={draft.date}
              onChange={(event) => update("date", event.target.value)}
            />
          </label>
          <label>
            Holiday Type
            <select
              value={draft.type}
              onChange={(event) => update("type", event.target.value)}
            >
              <option value="Company Holiday">Company Holiday</option>
              <option value="Festival Holiday">Festival Holiday</option>
            </select>
          </label>
          <label>
            Applicable Location or Region
            <input
              required
              value={draft.location}
              onChange={(event) => update("location", event.target.value)}
              placeholder="e.g. All India or Maharashtra"
            />
          </label>
          <label>
            Optional Department
            <input
              value={draft.department}
              onChange={(event) => update("department", event.target.value)}
            />
          </label>
          <label className="company-holiday-wide">
            Description
            <textarea
              value={draft.description}
              onChange={(event) => update("description", event.target.value)}
            />
          </label>
        </div>

        <div className="company-holiday-actions">
          <button type="button" disabled={saving} onClick={() => setShowForm(false)}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className="company-holiday-primary">
            {saving ? "Saving..." : "Save Holiday"}
          </button>
        </div>
      </form>
    </div>
  ) : null;

  const detailsModal = selectedHoliday ? (
    <div
      className="company-holiday-overlay"
      onClick={() => setSelectedHoliday(null)}
    >
      <div
        className="company-holiday-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="company-holiday-modal-heading">
          <div>
            <span className={`holiday-type-label ${TYPE_KEYS[selectedHoliday.type] || "company"}`}>
              {selectedHoliday.type}
            </span>
            <h3>{selectedHoliday.name}</h3>
          </div>
          <button
            type="button"
            aria-label="Close holiday details"
            onClick={() => setSelectedHoliday(null)}
          >
            <X size={18} />
          </button>
        </div>

        <dl className="company-holiday-details">
          <dt>Holiday date</dt>
          <dd>{selectedHoliday.date}</dd>
          <dt>Description</dt>
          <dd>{selectedHoliday.description || "No description provided."}</dd>
          <dt>Location / region</dt>
          <dd>{selectedHoliday.location}</dd>
          <dt>Department</dt>
          <dd>{selectedHoliday.department || "All departments"}</dd>
          <dt>Created by</dt>
          <dd>{selectedHoliday.createdBy || "Admin"}</dd>
        </dl>

        {selectedHoliday.sample && (
          <p className="company-holiday-note">
            Demonstration record — not an officially verified holiday listing.
          </p>
        )}

        {canManage && (
          <div className="company-holiday-actions">
            <button type="button" onClick={() => openEdit(selectedHoliday)}>
              Edit
            </button>
            <button
              type="button"
              className="company-holiday-delete"
              onClick={() => deleteHoliday(selectedHoliday)}
            >
              Delete
            </button>
          </div>
        )}
      </div>
    </div>
  ) : null;

  return (
    <section
      className="company-holiday-calendar"
      aria-labelledby="company-holiday-calendar-title"
    >
      <div className="company-holiday-header">
        <div>
          <span className="company-holiday-eyebrow">ATTENDANCE / HOLIDAY SCHEDULE</span>
          <h2 id="company-holiday-calendar-title">Company Holiday Calendar</h2>
          <p>Official company and festival holidays synchronized across all portals.</p>
        </div>
        {canManage && (
          <button type="button" className="company-holiday-primary" onClick={openNew}>
            <Plus size={16} /> Add Holiday
          </button>
        )}
      </div>

      <div className="company-holiday-toolbar">
        <div className="company-holiday-navigation">
          <button type="button" onClick={goToday}>
            Today
          </button>
          <button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)}>
            <ChevronLeft size={18} />
          </button>
          <strong>
            {month.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
          </strong>
          <button type="button" aria-label="Next month" onClick={() => changeMonth(1)}>
            <ChevronRight size={18} />
          </button>
        </div>
        <select
          aria-label="Filter holiday type"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="All">All</option>
          <option value="Company Holiday">Company Holiday</option>
          <option value="Festival Holiday">Festival Holiday</option>
        </select>
      </div>

      <div className="company-holiday-legend">
        <span>
          <i className="holiday-company" />
          Company Holidays
        </span>
        <span>
          <i className="holiday-government" />
          Festival Holidays
        </span>
        <button type="button" onClick={() => setFilter("All")}>
          Reset Filters
        </button>
      </div>

      <div className="company-holiday-grid">
        <div className="company-holiday-weekdays">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="company-holiday-days">
          {days.map((day, index) =>
            day ? (
              <div
                className={`company-holiday-day ${day === todayKey ? "today" : ""}`}
                key={day}
              >
                <strong>{day.slice(-2)}</strong>
                {visible
                  .filter((holiday) => holiday.date === day)
                  .map((holiday) => (
                    <button
                      type="button"
                      className={`holiday-chip ${TYPE_KEYS[holiday.type] || "company"}`}
                      key={holiday.id}
                      onClick={() => setSelectedHoliday(holiday)}
                      title={holiday.name}
                    >
                      {holiday.name}
                    </button>
                  ))}
              </div>
            ) : (
              <span className="company-holiday-empty" key={`empty-${index}`} />
            )
          )}
        </div>
      </div>

      <div className="company-holiday-list">
        <div>
          <h3>Holiday records</h3>
          <span>{visible.length} matching records</span>
        </div>
        {visible.map((holiday) => (
          <button
            type="button"
            key={holiday.id}
            onClick={() => setSelectedHoliday(holiday)}
          >
            <i className={`holiday-${TYPE_KEYS[holiday.type] || "company"}`} />
            <span>
              <strong>{holiday.name}</strong>
              <small>
                {holiday.date} · {holiday.type} · {holiday.location}
              </small>
            </span>
          </button>
        ))}
        {!visible.length && <p>No holiday records match the current filters.</p>}
      </div>

      {canPortal && addEditModal ? createPortal(addEditModal, document.body) : addEditModal}
      {canPortal && detailsModal ? createPortal(detailsModal, document.body) : detailsModal}
    </section>
  );
}
