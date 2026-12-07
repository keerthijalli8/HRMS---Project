// src/components/Table.jsx
// Accessible table component with 12px muted uppercase header and dashed row separators.

import React from 'react';

export function Table({
  columns = [],
  data = [],
  keyField = 'id',
  emptyMessage = 'No records found.',
  className = ''
}) {
  return (
    <div className={`w-full max-w-full ${className}`}>
      {/* Desktop / Tablet Horizontal Scroll Table with Sticky First Column */}
      <div className="hidden md:block overflow-x-auto overscroll-x-contain w-full">
        <table className="w-full text-left text-[13px] border-collapse min-w-[550px]">
          <thead>
            <tr className="border-b border-line text-[13px] tracking-wide text-muted font-semibold">
              {columns.map((col, idx) => (
                <th
                  key={col.key || idx}
                  scope="col"
                  className={`p-3 ${col.className || ''} ${idx === 0 ? 'sticky left-0 bg-surface/90 backdrop-blur-sm z-10' : ''}`}
                  style={col.style}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="py-8 text-center text-muted text-[13px]"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              data.map((row, rowIdx) => (
                <tr
                  key={row[keyField] || rowIdx}
                  className="border-b border-dashed border-line/60 hover:bg-surface2/40 transition-colors"
                >
                  {columns.map((col, colIdx) => (
                    <td
                      key={col.key || colIdx}
                      className={`py-3 px-3 text-ink ${col.className || ''} ${colIdx === 0 ? 'sticky left-0 bg-surface/90 backdrop-blur-sm font-medium' : ''}`}
                    >
                      {col.render ? col.render(row[col.key], row, rowIdx) : row[col.key]}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked Card View (<768px) */}
      <div className="md:hidden space-y-3">
        {data.length === 0 ? (
          <div className="py-8 text-center text-muted text-[13px] rounded-tpl border border-dashed border-line/60">
            {emptyMessage}
          </div>
        ) : (
          data.map((row, rowIdx) => (
            <div
              key={row[keyField] || rowIdx}
              className="p-3.5 rounded-tpl border border-line/70 bg-surface2/35 space-y-2.5"
            >
              {columns.map((col, colIdx) => {
                const value = col.render ? col.render(row[col.key], row, rowIdx) : row[col.key];
                return (
                  <div
                    key={col.key || colIdx}
                    className={`flex items-start justify-between gap-3 ${
                      colIdx === 0
                        ? 'pb-2 border-b border-line/40'
                        : 'text-[12px]'
                    }`}
                  >
                    <span className="text-[10.5px] uppercase tracking-wider text-muted font-semibold shrink-0 pt-0.5">
                      {col.header}
                    </span>
                    <div className="text-right text-ink min-w-0 max-w-full break-words flex justify-end">
                      {value}
                    </div>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default Table;

