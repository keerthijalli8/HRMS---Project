import { useMemo, useState } from "react";
import { ArrowDownUp, ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState, LoadingSkeleton } from "./EnterpriseKit";

export default function DataTable({
  columns = [],
  rows = [],
  rowKey = (row, idx) => row?.id ?? idx,
  loading = false,
  emptyTitle = "No records found",
  emptyDescription = "There are no matching records to display.",
  pageSize = 10,
  onRowClick,
  initialSort = null,
  className = "",
}) {
  const [sort, setSort] = useState(initialSort);
  const [page, setPage] = useState(1);

  const sortedRows = useMemo(() => {
    if (!sort?.key) return rows;
    const col = columns.find((c) => c.key === sort.key);
    const getVal = col?.sortValue || ((r) => r?.[sort.key]);
    const dir = sort.direction === "desc" ? -1 : 1;
    return [...rows].sort((a, b) => {
      const av = getVal(a) ?? "";
      const bv = getVal(b) ?? "";
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * dir;
    });
  }, [rows, columns, sort]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleRows = useMemo(
    () => sortedRows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [sortedRows, safePage, pageSize]
  );

  const toggleSort = (key) => {
    setPage(1);
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, direction: "asc" };
      return { key, direction: prev.direction === "asc" ? "desc" : "asc" };
    });
  };

  if (loading) {
    return <LoadingSkeleton rows={5} />;
  }

  if (!rows.length) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className={`ent-table-container${className ? ` ${className}` : ""}`}>
      <div className="ent-table-scroll">
        <table className="ent-table">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key} style={col.align ? { textAlign: col.align } : undefined}>
                  {col.sortable ? (
                    <button
                      type="button"
                      className="ent-sort-btn"
                      onClick={() => toggleSort(col.key)}
                    >
                      <span>{col.label}</span>
                      <ArrowDownUp size={12} aria-hidden="true" />
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, index) => (
              <tr
                key={typeof rowKey === "function" ? rowKey(row, index) : row?.[rowKey] ?? index}
                className={onRowClick ? "is-clickable" : undefined}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {columns.map((col) => (
                  <td key={col.key} style={col.align ? { textAlign: col.align } : undefined}>
                    {col.render ? col.render(row) : row?.[col.key] ?? "—"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="ent-table-pagination">
          <span>
            Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, sortedRows.length)} of {sortedRows.length}
          </span>
          <div className="ent-pagination-controls">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft size={14} />
              Prev
            </button>
            <span>
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
            >
              Next
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
