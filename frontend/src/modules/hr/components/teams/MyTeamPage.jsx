import React, {
  useState,
  useMemo,
  useEffect,
  useRef
} from "react";

import Icon from "../Icon";
import MainTLCard from "./MainTLCard";
import TLCard from "./TLCard";

// Theme-compatible department dropdown
function DepartmentDropdown({
  departments,
  value,
  onChange
}) {
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener(
      "mousedown",
      handleOutsideClick
    );

    document.addEventListener(
      "keydown",
      handleEscape
    );

    return () => {
      document.removeEventListener(
        "mousedown",
        handleOutsideClick
      );

      document.removeEventListener(
        "keydown",
        handleEscape
      );
    };
  }, []);

  const options = [
    { value: "all", label: "All Departments" },
    ...departments.map(dept => ({
      value: dept,
      label: dept
    }))
  ];

  return (
    <div
      ref={dropdownRef}
      className="relative shrink-0"
      style={{ width: "170px" }}
    >
      <button
        type="button"
        aria-label="Filter by department"
        aria-expanded={open}
        aria-controls="my-team-department-options"
        onClick={() => setOpen(prev => !prev)}
        className="w-full rounded-lg border border-line bg-surface2/40 text-ink hover:border-accent transition-colors"
        style={{
          height: "34px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 10px",
          gap: "8px",
          fontSize: "12px"
        }}
      >
        <span className="truncate">
          {value === "all"
            ? "All Departments"
            : value}
        </span>

        <Icon
          name="chevron-down"
          className={`w-3.5 h-3.5 text-muted shrink-0 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          id="my-team-department-options"
          className="absolute right-0 top-full mt-1.5 w-full rounded-lg border border-line shadow-lg p-1"
          style={{
            backgroundColor: "var(--surface)",
            zIndex: 100,
            maxHeight: "240px",
            overflowY: "auto"
          }}
        >
          {options.map(option => (
            <button
              key={option.value}
              type="button"
              aria-pressed={value === option.value}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
              className={`w-full rounded-md text-left text-xs transition-colors ${
                value === option.value
                  ? "bg-accent/15 text-accent font-semibold"
                  : "text-ink hover:bg-surface2"
              }`}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "8px 10px",
                gap: "6px"
              }}
            >
              <span className="truncate">
                {option.label}
              </span>

              {value === option.value && (
                <Icon
                  name="check"
                  className="w-3.5 h-3.5 shrink-0"
                />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function MyTeamPage({
  mainTl,
  tls = [],
  allEmployees = [],
  currentUserRole = "HR",
  onSelectTL,
  onSelectEmployee,
  onAddEmployee,
  onEditEmployee
}) {
  const [departmentFilter, setDepartmentFilter] =
    useState("all");

  const tlDepartments = useMemo(() => {
    const departments = new Set();

    tls.forEach(tl => {
      if (tl.department) {
        departments.add(tl.department);
      }
    });

    return Array.from(departments).sort();
  }, [tls]);

  useEffect(() => {
    if (
      departmentFilter !== "all" &&
      !tlDepartments.includes(departmentFilter)
    ) {
      setDepartmentFilter("all");
    }
  }, [tlDepartments, departmentFilter]);

  const filteredTLs = useMemo(() => {
    return tls.filter(tl => {
      return (
        departmentFilter === "all" ||
        tl.department === departmentFilter
      );
    });
  }, [tls, departmentFilter]);

  const totalTLCount = tls.length;

  const totalEmployeesCount = useMemo(() => {
    const ids = new Set();

    tls.forEach(tl => {
      if (Array.isArray(tl.subordinates)) {
        tl.subordinates.forEach(sub => {
          ids.add(sub.id);
        });
      }
    });

    return ids.size;
  }, [tls]);

  const canAddMember =
    onAddEmployee &&
    (
      currentUserRole === "HR" ||
      currentUserRole === "Admin"
    );

  if (!mainTl) {
    return (
      <div className="flex h-52 flex-col items-center justify-center rounded-xl border border-line bg-surface2/40 p-6 text-center">

        <Icon
          name="users"
          className="mb-3 h-8 w-8 text-muted"
        />

        <h3 className="text-sm font-semibold text-ink">
          No Main Team Lead Configured
        </h3>

        <p className="mt-1 text-xs text-muted">
          Assign a Main Team Lead in Employee Management.
        </p>

      </div>
    );
  }

  return (
    <section
      className="rounded-xl border border-line bg-surface/40"
      style={{
        display: "flex",
        flexDirection: "column",
        padding: "12px",
        gap: "14px",
        width: "100%",
        minWidth: 0
      }}
    >

      {/* Main Team Lead */}

      <div className="flex flex-col gap-2">

        <h3 className="text-sm font-semibold text-ink">
          Main Team Lead
        </h3>

        <MainTLCard
          mainTl={mainTl}
          directTLsCount={totalTLCount}
          totalSubordinatesCount={totalEmployeesCount}
          onViewDetail={
            onSelectEmployee
              ? () => onSelectEmployee(mainTl.id)
              : undefined
          }
        />

      </div>

      {/* Team Leads Section */}

      <div
        className="border-t border-line/60"
        style={{
          display: "flex",
          flexDirection: "column",
          paddingTop: "12px",
          gap: "12px"
        }}
      >

        {/* Section Header and Actions */}

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px"
          }}
        >

          <div className="flex items-center gap-2">

            <h3 className="text-sm font-bold text-ink">
              Team Leads
            </h3>

            <span className="rounded-md bg-accent/10 border border-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
              {filteredTLs.length} TLs
            </span>

          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "8px"
            }}
          >

            {tlDepartments.length > 1 && (
              <DepartmentDropdown
                departments={tlDepartments}
                value={departmentFilter}
                onChange={setDepartmentFilter}
              />
            )}

            {canAddMember && (
              <button
                type="button"
                onClick={onAddEmployee}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-on-accent hover:opacity-90 whitespace-nowrap"
                style={{ height: "34px" }}
              >
                <Icon
                  name="plus"
                  className="h-3.5 w-3.5"
                />

                <span>Add Member</span>
              </button>
            )}

          </div>

        </div>

        {/* Team Lead Cards */}

        {filteredTLs.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center rounded-lg border border-line bg-surface2/30 p-6 text-center">

            <Icon
              name="users"
              className="mb-2 h-7 w-7 text-muted"
            />

            <p className="text-sm font-semibold text-ink">
              No Team Leads found
            </p>

            <p className="mt-1 text-xs text-muted">
              Select another department.
            </p>

          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3 items-stretch">

            {filteredTLs.map(tl => (
              <TLCard
                key={tl.id}
                tl={tl}
                onViewEmployees={() => onSelectTL?.(tl.id)}
                onViewDetail={() => onSelectEmployee?.(tl.id)}
                onEdit={
                  onEditEmployee
                    ? () => onEditEmployee(tl)
                    : undefined
                }
              />
            ))}

          </div>
        )}

      </div>
    </section>
  );
}