
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { apiClient, getStoredToken } from "../../../../api/index.js";
import { subscribeLiveSync } from "../../../../services/liveSync.js";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  Eye,
  FileClock,
  KeyRound,
  LockKeyhole,
  LogIn,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  XCircle
} from "lucide-react";
import "./SecurityAuditLogs.css";
import { downloadAuthorizedCsv } from "../../utils/digitalSignature";

const PAGE_SIZE = 6;

const initialLogs = [];

const TABS = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "all", label: "All Audit Logs", icon: FileClock },
  { id: "login", label: "Login History", icon: LogIn },
  { id: "admin", label: "Admin Activities", icon: Users },
  { id: "roles", label: "Role & Permissions", icon: KeyRound },
  { id: "alerts", label: "Security Alerts", icon: ShieldAlert }
];

const CATEGORY_BY_TAB = {
  login: "Login History",
  admin: "Administrative Activities",
  roles: "Role & Permission Changes",
  alerts: "Security Alerts"
};

const getLogId = (id) => `LOG-${String(id).padStart(4, "0")}`;

const escapeCsv = (value) =>
  `"${String(value ?? "").replace(/"/g, '""')}"`;

export default function SecurityAuditLogs() {
  const [searchParams] = useSearchParams();
  const [logs, setLogs] = useState(initialLogs);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    const syncAuditLogs = () => {
      const token = getStoredToken();
      if (!token || token.startsWith("hrms-test-only:")) {
        setLoading(false);
        setLogs([]);
        return Promise.resolve();
      }
      setLoading(true);
      return apiClient
        .get("/v1/audit-logs")
        .then((res) => {
          if (!active) return;
          const records = Array.isArray(res?.data) ? res.data : res?.data?.data;
          if (!Array.isArray(records)) throw new Error("Invalid audit log response.");
          const mapped = records.map((r, idx) => ({
            id: r.id || idx + 1,
            activity: r.action || "System Activity",
            user: r.actor || r.actorId || "System",
            actorId: r.actorId || "",
            actorRole: r.actorRole || "SUPER_ADMIN",
            module: r.module || "General",
            category: r.category || "Administrative Activities",
            action: r.action,
            date: r.createdAt ? new Date(r.createdAt).toLocaleString("en-IN") : "Not available",
            timestamp: r.createdAt || "",
            ip: r.details?.ip || r.details?.ipAddress || "Not available",
            result: r.status || r.details?.outcome || "Success",
            severity: r.details?.severity || "Low",
            details: r.summary || r.description || "",
            requestId: r.requestId || r.details?.requestId || "Not available",
            changedInformation: r.details?.changedFields || r.details?.changedInformation || "Not available",
            rawDetails: r.details || {},
          }));
          setLogs(mapped);
          setLoadError("");
        })
        .catch((error) => {
          if (!active) return;
          setLogs([]);
          setLoadError(error?.message || "Unable to load Super Admin audit events.");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    syncAuditLogs();
    const unsub = subscribeLiveSync(["audit", "employees", "tickets", "it_assets", "state"], syncAuditLogs);
    return () => {
      active = false;
      unsub();
    };
  }, []);
  const requestedTab = searchParams.get("tab");
  const validTabs = TABS.map((tab) => tab.id);
  const initialTab = validTabs.includes(requestedTab) ? requestedTab : "all";
  const [activeTab, setActiveTab] = useState(initialTab);
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [filter, setFilter] = useState(["Success", "Failed", "Warning", "Critical"].includes(searchParams.get("status")) ? searchParams.get("status") : "All");
  const [severityFilter, setSeverityFilter] = useState(["Low", "Medium", "High", "Critical"].includes(searchParams.get("severity")) ? searchParams.get("severity") : "All");
  const [moduleFilter, setModuleFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [dateFilter, setDateFilter] = useState("");
  const [dateToFilter, setDateToFilter] = useState("");
  const [actorFilter, setActorFilter] = useState("All");
  const [page, setPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState(null);

  useEffect(() => {
    const nextTab = searchParams.get("tab");
    setActiveTab(validTabs.includes(nextTab) ? nextTab : "all");
    setSearch(searchParams.get("search") || "");
    setFilter(["Success", "Failed", "Warning", "Critical"].includes(searchParams.get("status")) ? searchParams.get("status") : "All");
    setSeverityFilter(["Low", "Medium", "High", "Critical"].includes(searchParams.get("severity")) ? searchParams.get("severity") : "All");
    setModuleFilter("All");
    setCategoryFilter("All");
    setDateFilter("");
    setDateToFilter("");
    setActorFilter("All");
    setPage(1);
  }, [searchParams]);

  const modules = useMemo(
    () => [...new Set(logs.map((log) => log.module))].sort(),
    [logs]
  );
  const categories = useMemo(
    () => [...new Set(logs.map((log) => log.category).filter(Boolean))].sort(),
    [logs]
  );
  const actors = useMemo(
    () => [...new Map(logs.map((log) => [log.actorId, log.user])).entries()]
      .filter(([id]) => id)
      .sort((a, b) => a[1].localeCompare(b[1])),
    [logs]
  );

  const sortedLogs = useMemo(
    () =>
      [...logs].sort(
        (a, b) => new Date(b.timestamp) - new Date(a.timestamp)
      ),
    [logs]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const category = CATEGORY_BY_TAB[activeTab];

    return sortedLogs.filter((log) => {
      const matchesTab = !category || log.category === category;

      const searchable = [
        getLogId(log.id),
        log.activity,
        log.user,
        log.module,
        log.category,
        log.action,
        log.ip,
        log.result,
        log.severity
      ]
        .join(" ")
        .toLowerCase();

      return (
        matchesTab &&
        (!term || searchable.includes(term)) &&
        (filter === "All" || log.result === filter) &&
        (severityFilter === "All" || log.severity === severityFilter) &&
        (moduleFilter === "All" || log.module === moduleFilter) &&
        (categoryFilter === "All" || log.category === categoryFilter) &&
        (!dateFilter || log.timestamp.slice(0, 10) >= dateFilter) &&
        (!dateToFilter || log.timestamp.slice(0, 10) <= dateToFilter) &&
        (actorFilter === "All" || log.actorId === actorFilter)
      );
    });
  }, [sortedLogs, activeTab, search, filter, severityFilter, moduleFilter, categoryFilter, dateFilter, dateToFilter, actorFilter]);

  const stats = useMemo(
    () => ({
      total: filtered.length,
      success: filtered.filter((log) => log.result === "Success").length,
      failed: filtered.filter((log) => log.result === "Failed").length,
      alerts: filtered.filter((log) => log.severity === "Critical").length,
      logins: filtered.filter((log) => log.category === "Login History").length,
      changes: filtered.filter((log) => log.category === "Role & Permission Changes").length
    }),
    [filtered]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const visibleLogs = filtered.slice(startIndex, startIndex + PAGE_SIZE);

  const changeTab = (id) => {
    setActiveTab(id);
    setSearch("");
    setFilter("All");
    setSeverityFilter("All");
    setModuleFilter("All");
    setCategoryFilter("All");
    setDateFilter("");
    setDateToFilter("");
    setActorFilter("All");
    setPage(1);
  };

  const openFilteredRecords = (tab, { search: query = "", severity = "All" } = {}) => {
    setActiveTab(tab);
    setSearch(query);
    setFilter("All");
    setSeverityFilter(severity);
    setModuleFilter("All");
    setCategoryFilter("All");
    setDateFilter("");
    setDateToFilter("");
    setActorFilter("All");
    setPage(1);
  };

  const clearFilters = () => {
    setSearch("");
    setFilter("All");
    setSeverityFilter("All");
    setModuleFilter("All");
    setCategoryFilter("All");
    setDateFilter("");
    setDateToFilter("");
    setActorFilter("All");
    setPage(1);
  };

  const applyStatFilter = (kind) => {
    setActiveTab("all");
    setSearch("");
    setFilter(kind === "success" ? "Success" : kind === "failed" ? "Failed" : "All");
    setSeverityFilter(kind === "high" ? "High" : "All");
    setModuleFilter("All");
    setCategoryFilter("All");
    setDateFilter("");
    setDateToFilter("");
    setActorFilter("All");
    setPage(1);
  };

  const exportLogs = () => {
    const headers = [
      "Timestamp",
      "Super Admin",
      "Action",
      "Module",
      "IP Address",
      "Result",
      "Category",
      "Details"
    ];

    const rows = filtered.map((log) => [
      log.date,
      log.user,
      log.activity,
      log.module,
      log.ip,
      log.result,
      log.category,
      log.details
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map(escapeCsv).join(","))
      .join("\r\n");

    return downloadAuthorizedCsv("security-audit-logs.csv", csv);
  };

  const renderTable = () => (
    <section className="sal-panel sal-table-panel">
      <div className="sal-panel-heading">
        <div>
          <h2>
            {TABS.find((tab) => tab.id === activeTab)?.label || "Audit Logs"}
          </h2>
          <p>Read-only platform activity records</p>
        </div>
        <span className="sal-count">{filtered.length} records</span>
      </div>

      <div className="sal-toolbar">
        <div className="sal-search">
          <Search size={17} />
          <input
            aria-label="Search audit logs"
            placeholder="Search logs, users, activities, IP..."
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>

        <select
          aria-label="Filter by result"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Results</option>
          <option value="Success">Success</option>
          <option value="Failed">Failed</option>
          <option value="Warning">Warning</option>
          <option value="Critical">Critical</option>
        </select>

        <select aria-label="Filter by category" value={categoryFilter} onChange={(event) => {
          setCategoryFilter(event.target.value);
          setPage(1);
        }}>
          <option value="All">All Event Categories</option>
          {categories.map((category) => <option key={category} value={category}>{category}</option>)}
        </select>

        <select
          aria-label="Filter by Super Admin"
          value={actorFilter}
          onChange={(event) => {
            setActorFilter(event.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Super Admins</option>
          {actors.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>

        <input
          className="sal-date"
          aria-label="Filter by date"
          type="date"
          value={dateFilter}
          onChange={(event) => {
            setDateFilter(event.target.value);
            setPage(1);
          }}
        />

        <input
          className="sal-date"
          aria-label="Filter by end date"
          type="date"
          value={dateToFilter}
          onChange={(event) => {
            setDateToFilter(event.target.value);
            setPage(1);
          }}
        />

        <button type="button" className="sal-export" onClick={exportLogs}>
          <Download size={17} /> Export CSV
        </button>
      </div>

      <div className="sal-table-wrap">
        <table className="sal-table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Super Admin</th>
              <th>Action</th>
              <th>Module</th>
              <th>IP Address</th>
              <th>Result</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="sal-empty">Loading Super Admin audit events…</td></tr>
            ) : visibleLogs.map((log) => (
              <tr
                key={log.id}
                className="sal-clickable-row"
                onClick={() => setSelectedLog(log)}
              >
                <td>
                  <time dateTime={log.timestamp}>{log.date}</time>
                </td>
                <td>{log.user}</td>
                <td><div className="sal-activity"><strong>{log.activity}</strong><small>{log.category}</small></div></td>
                <td>{log.module}</td>
                <td>{log.ip}</td>
                <td>
                  <span className={`sal-result ${log.result.toLowerCase()}`}>
                    {log.result}
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    className="sal-view"
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedLog(log);
                    }}
                    title="View event details"
                  >
                    <Eye size={17} />
                  </button>
                </td>
              </tr>
            ))}

            {!loading && visibleLogs.length === 0 && (
              <tr>
                <td colSpan={7} className="sal-empty">
                  No audit events found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="sal-pagination">
        <span>
          Showing {filtered.length ? startIndex + 1 : 0}–
          {Math.min(startIndex + PAGE_SIZE, filtered.length)} of{" "}
          {filtered.length} records
        </span>

        <div className="sal-pagination-actions">
          <button
            type="button"
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            Page {currentPage} of {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage === totalPages}
            onClick={() => setPage(currentPage + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </section>
  );

  return (
    <div className="sal-page">
      <div className="sal-header">
        <div>
          <p>
            Platform-level security events and Super Admin activity only.
          </p>
        </div>
      </div>

      {loadError && <div className="sal-error" role="alert">Unable to load Super Admin audit events. Please try again later.</div>}

      <div className="sal-stats">
        <button type="button" className="sal-stat" onClick={() => applyStatFilter("all")}>
          <div className="sal-stat-top">
            <span>Total Super Admin Events</span>
            <Activity size={19} />
          </div>
          <strong>{stats.total}</strong>
            <small>Authorized platform events</small>
        </button>

        <button type="button" className="sal-stat" onClick={() => applyStatFilter("success")}>
          <div className="sal-stat-top">
            <span>Successful Actions</span>
            <CheckCircle2 size={19} />
          </div>
          <strong>{stats.success}</strong>
          <small>Completed activities</small>
        </button>

        <button type="button" className="sal-stat" onClick={() => applyStatFilter("failed")}>
          <div className="sal-stat-top">
            <span>Failed Actions</span>
            <XCircle size={19} />
          </div>
          <strong>{stats.failed}</strong>
          <small>Unsuccessful activities</small>
        </button>

        <button type="button" className="sal-stat" onClick={() => applyStatFilter("high")}>
          <div className="sal-stat-top">
            <span>Critical Alerts</span>
            <AlertTriangle size={19} />
          </div>
          <strong>{stats.alerts}</strong>
          <small>High-priority events</small>
        </button>
      </div>

      {activeTab === "overview" && (
        <>
          <div className="sal-overview-grid">
            <section className="sal-panel">
              <div className="sal-panel-heading">
                <div>
                  <h2>Security Overview</h2>
                  <p>Summary of platform security events</p>
                </div>
                <ShieldCheck size={20} className="sal-accent-icon" />
              </div>

              <div className="sal-summary-list">
                <button
                  type="button"
                  className="sal-summary-filter"
                  onClick={() => openFilteredRecords("login")}
                >
                  <span>
                    <LogIn size={17} /> Login / Logout Events
                  </span>
                  <strong>{stats.logins}</strong>
                </button>
                <button
                  type="button"
                  className="sal-summary-filter"
                  onClick={() => openFilteredRecords("roles")}
                >
                  <span>
                    <KeyRound size={17} /> Role & Permission Changes
                  </span>
                  <strong>{stats.changes}</strong>
                </button>
                <button
                  type="button"
                  className="sal-summary-filter"
                  onClick={() => openFilteredRecords("all", { severity: "High" })}
                >
                  <span>
                    <ShieldAlert size={17} /> High-Severity Events
                  </span>
                  <strong>{stats.alerts}</strong>
                </button>
              </div>
            </section>

            <section className="sal-panel">
              <div className="sal-panel-heading">
                <div>
                  <h2>Recent Security Alerts</h2>
                  <p>High-severity events requiring review</p>
                </div>
                <AlertTriangle size={20} className="sal-warning-icon" />
              </div>

              <div className="sal-alert-list">
                {sortedLogs
                  .filter((log) => log.severity === "High")
                  .slice(0, 3)
                  .map((log) => (
                    <button
                      key={log.id}
                      type="button"
                      className="sal-alert-item"
                      onClick={() => openFilteredRecords("all", { search: log.activity, severity: "High" })}
                    >
                      <ShieldAlert size={18} />
                      <span>
                        <strong>{log.activity}</strong>
                        <small>{log.date}</small>
                      </span>
                      <Eye size={16} />
                    </button>
                  ))}
              </div>
            </section>
          </div>

          <section className="sal-panel sal-recent-panel">
            <div className="sal-panel-heading">
              <div>
                <h2>Recent Platform Activities</h2>
                <p>Latest administrative and security events</p>
              </div>
              <button
                type="button"
                className="sal-text-button"
                onClick={() => changeTab("all")}
              >
                View All Logs
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="sal-recent-list">
              {sortedLogs.slice(0, 5).map((log) => (
                <button
                  type="button"
                  className="sal-recent-item"
                  key={log.id}
                  onClick={() => setSelectedLog(log)}
                >
                  <div className="sal-recent-icon">
                    {log.result === "Success" ? (
                      <CheckCircle2 size={18} />
                    ) : (
                      <AlertTriangle size={18} />
                    )}
                  </div>

                  <div className="sal-recent-info">
                    <strong>{log.activity}</strong>
                    <small>
                      {log.user} • {log.module}
                    </small>
                  </div>

                  <div className="sal-recent-end">
                    <span className={`sal-result ${log.result.toLowerCase()}`}>
                      {log.result}
                    </span>
                    <small>
                      <Clock3 size={12} /> {log.date}
                    </small>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      {activeTab !== "overview" && renderTable()}

      {selectedLog && (
        <div
          className="sal-modal-backdrop"
          onClick={() => setSelectedLog(null)}
        >
          <div
            className="sal-modal"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sal-modal-header">
              <div>
                <h2>Audit Event Details</h2>
                <p>{getLogId(selectedLog.id)}</p>
              </div>

              <button
                type="button"
                className="sal-modal-close"
                onClick={() => setSelectedLog(null)}
              >
                <XCircle size={22} />
              </button>
            </div>

            <div className="sal-detail-grid">
              {[
                ["Event name", selectedLog.activity],
                ["Performed By", selectedLog.user],
                ["Role", selectedLog.actorRole],
                ["Module", selectedLog.module],
                ["Category", selectedLog.category],
                ["Action", selectedLog.action],
                ["Date & Time", selectedLog.date],
                ["IP Address", selectedLog.ip],
                ["Request ID", selectedLog.requestId],
                ["Result", selectedLog.result],
                ["Severity", selectedLog.severity],
                ["Previous Values", selectedLog.rawDetails?.oldValues || selectedLog.rawDetails?.oldValue || "Not available"],
                ["New Values", selectedLog.rawDetails?.newValues || selectedLog.rawDetails?.newValue || "Not available"]
              ].map(([label, value]) => (
                <div key={label}>
                  <span>{label}</span>
                  <strong>{typeof value === "string" ? value : JSON.stringify(value)}</strong>
                </div>
              ))}
            </div>

            <div className="sal-detail-description">
              <span>Changed Information</span>
              <p>{typeof selectedLog.changedInformation === "string"
                ? selectedLog.changedInformation
                : JSON.stringify(selectedLog.changedInformation)}</p>
              <span>Description</span>
              <p>{selectedLog.details}</p>
            </div>

            <div className="sal-modal-footer">
              <LockKeyhole size={15} />
              Read-only audit event
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
