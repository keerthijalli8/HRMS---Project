import React from 'react';

export default function Table({
  columns = [], // [{ header: 'Name', key: 'name', sticky: true, render: (row) => ... }]
  data = [],
  className = '',
  keyField = 'id',
  onRowClick,
}) {
  return (
    <div className={`w-full relative select-text ${className}`}>
      {/* Mobile Stacked Card List (< 768px) */}
      <div className="flex flex-col gap-2.5 md:hidden">
        {data.map((row, rIdx) => (
          <div
            key={row[keyField] || rIdx}
            onClick={() => onRowClick && onRowClick(row)}
            className={`rounded-xl border border-line bg-surface2/35 p-3 flex flex-col gap-2 text-[13px] transition-colors ${
              onRowClick ? 'cursor-pointer hover:border-accent/50 active:bg-surface2/60' : ''
            }`}
          >
            {columns.map((col, cIdx) => {
              const content = col.render ? col.render(row, rIdx) : row[col.key];
              const isActionCol =
                typeof col.header === 'string' &&
                col.header.toLowerCase().includes('action');
              return (
                <div
                  key={col.key || cIdx}
                  className={`flex items-start justify-between gap-3 ${
                    cIdx === 0 ? 'pb-2 border-b border-line/50' : ''
                  } ${isActionCol ? 'pt-1.5 border-t border-line/40 flex-wrap' : ''}`}
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted shrink-0">
                    {col.header}
                  </span>
                  <div className="min-w-0 text-right font-body text-ink break-words">
                    {content}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        {data.length === 0 && (
          <div className="py-8 text-center text-muted text-[13px] italic rounded-xl border border-line bg-surface2/20">
            All caught up — no records to display.
          </div>
        )}
      </div>

      {/* Desktop & Tablet Scroll Table (>= 768px) */}
      <div className="hidden md:block w-full overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[620px]">
          <thead>
            <tr className="border-b border-line text-[13px] font-semibold tracking-wide text-muted select-none">
              {columns.map((col, idx) => (
                <th
                  key={col.key || idx}
                  className={`p-3 ${
                    col.sticky ? 'sticky left-0 bg-[#071922] z-10' : ''
                  } ${col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'}`}
                  style={col.width ? { width: col.width } : {}}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-dashed divide-line text-[13px] font-body">
            {data.map((row, rIdx) => (
              <tr
                key={row[keyField] || rIdx}
                onClick={() => onRowClick && onRowClick(row)}
                className={`transition-colors duration-150 ${
                  onRowClick
                    ? 'cursor-pointer hover:bg-surface2/60 active:bg-surface2'
                    : 'hover:bg-surface2/30'
                }`}
              >
                {columns.map((col, cIdx) => (
                  <td
                    key={col.key || cIdx}
                    className={`p-3 align-middle ${
                      col.sticky
                        ? 'sticky left-0 bg-[#071922] z-10 font-medium'
                        : ''
                    } ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                    }`}
                  >
                    {col.render ? col.render(row, rIdx) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))}
            {data.length === 0 && (
              <tr>
                <td
                  colSpan={columns.length}
                  className="py-8 text-center text-muted text-[13px] italic"
                >
                  All caught up — no records to display.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

