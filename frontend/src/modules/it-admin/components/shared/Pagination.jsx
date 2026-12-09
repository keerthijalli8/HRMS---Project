import React from 'react';
import { Button } from './Button';

const PAGE_SIZES = [5, 10, 20, 50];

export function Pagination({
  page,
  pageSize,
  total,
  label = 'records',
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = PAGE_SIZES,
  showFirstLast = false,
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages);
  const first = total ? (currentPage - 1) * pageSize + 1 : 0;
  const last = Math.min(currentPage * pageSize, total);

  const startPage = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
  const endPage = Math.min(totalPages, startPage + 4);
  const numbers = Array.from({ length: endPage - startPage + 1 }, (_, i) => startPage + i);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-line">
      <div className="flex flex-wrap items-center gap-3">
        <span aria-live="polite" className="text-[12px] text-muted tabular-nums">
          Showing <strong className="text-ink font-semibold">{first}–{last}</strong> of{' '}
          <strong className="text-ink font-semibold">{total}</strong> {label}
        </span>

        {onPageSizeChange && (
          <label className="flex items-center gap-2 text-[11.5px] text-muted">
            <span>Rows</span>
            <select
              value={pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
              className="it-select !h-7 !text-[12px]"
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {showFirstLast && (
          <Button
            variant="secondary"
            size="sm"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(1)}
            className="!h-7 !px-2 !text-[11.5px]"
          >
            First
          </Button>
        )}
        <Button
          variant="secondary"
          size="sm"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          className="!h-7 !px-2.5 !text-[11.5px]"
        >
          Previous
        </Button>

        {numbers.map((number) => (
          <button
            key={number}
            type="button"
            aria-label={`Page ${number}`}
            aria-current={currentPage === number ? 'page' : undefined}
            onClick={() => onPageChange(number)}
            className={`min-w-[28px] h-7 px-2 rounded-[var(--radius-sm)] border text-[12px] font-semibold tabular-nums transition-colors cursor-pointer ${
              currentPage === number
                ? 'bg-accent text-on-accent border-accent'
                : 'bg-surface2 text-muted border-line hover:text-ink hover:border-[var(--line-strong)]'
            }`}
          >
            {number}
          </button>
        ))}

        <Button
          variant="secondary"
          size="sm"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          className="!h-7 !px-2.5 !text-[11.5px]"
        >
          Next
        </Button>
        {showFirstLast && (
          <Button
            variant="secondary"
            size="sm"
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange(totalPages)}
            className="!h-7 !px-2 !text-[11.5px]"
          >
            Last
          </Button>
        )}
      </div>
    </div>
  );
}
