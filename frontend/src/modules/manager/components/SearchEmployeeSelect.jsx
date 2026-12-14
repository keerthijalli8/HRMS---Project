import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import Avatar from './Avatar';

export function filterEmployeeOptions(employees, query) {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return employees;
  return employees.filter((employee) =>
    [employee.name, employee.id, employee.department, employee.designation]
      .some((field) => String(field || '').toLowerCase().includes(normalizedQuery))
  );
}

export default function SearchEmployeeSelect({
  employees = [],
  value = '',
  onChange,
  loading = false,
  disabled = false,
  error = false,
  clearable = false,
  showChevron = true,
  placeholder = 'Search by name, ID, department or designation…',
  emptyMessage = 'No matching active team employees.',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef(null);
  const menuRef = useRef(null);
  const [menuStyle, setMenuStyle] = useState(null);
  const selectedEmployee = employees.find((employee) => employee.id === value);
  const filteredEmployees = useMemo(
    () => filterEmployeeOptions(employees, query),
    [employees, query]
  );

  useEffect(() => {
    const closeOnOutsideClick = (event) => {
      if (
        !rootRef.current?.contains(event.target) &&
        !menuRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const updateMenuPosition = () => {
      const bounds = rootRef.current?.getBoundingClientRect();
      if (!bounds) return;
      const spaceBelow = window.innerHeight - bounds.bottom - 12;
      const spaceAbove = bounds.top - 12;
      const opensAbove = spaceBelow < 200 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(80, Math.min(256, opensAbove ? spaceAbove : spaceBelow));
      setMenuStyle({
        left: bounds.left,
        top: opensAbove ? Math.max(8, bounds.top - maxHeight - 8) : bounds.bottom + 8,
        width: bounds.width,
        maxHeight,
      });
    };

    updateMenuPosition();
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);
    return () => {
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
    };
  }, [isOpen]);

  const selectEmployee = (employee) => {
    onChange(employee.id);
    setQuery('');
    setIsOpen(false);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Escape') {
      setIsOpen(false);
      return;
    }
    if (!isOpen && (event.key === 'ArrowDown' || event.key === 'Enter')) {
      setIsOpen(true);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, filteredEmployees.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && filteredEmployees[activeIndex]) {
      event.preventDefault();
      selectEmployee(filteredEmployees[activeIndex]);
    }
  };

  const menu = isOpen && menuStyle ? (
    <div
      ref={menuRef}
      id="task-assignee-options"
      role="listbox"
      className="fixed z-[10000] overflow-y-auto rounded-xl border border-line p-1.5 shadow-2xl"
      style={{
        ...menuStyle,
        backgroundColor: 'var(--drawer-bg, var(--card-bg, #fff))',
        color: 'var(--ink)',
      }}
    >
      {filteredEmployees.length ? filteredEmployees.map((employee, index) => (
        <button
          key={employee.id}
          id={`task-assignee-option-${employee.id}`}
          type="button"
          role="option"
          aria-selected={employee.id === value}
          onMouseDown={(event) => event.preventDefault()}
          onMouseEnter={() => setActiveIndex(index)}
          onClick={() => selectEmployee(employee)}
          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
            employee.id === value
              ? 'bg-accent/15 ring-1 ring-accent/30'
              : index === activeIndex
                ? 'bg-accent/10'
                : 'hover:bg-surface2'
          }`}
        >
          <Avatar name={employee.name} size={30} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-2">
              <span className="truncate text-[12px] font-semibold text-ink">{employee.name}</span>
              <span className="shrink-0 font-mono text-[10px] text-muted">{employee.id}</span>
            </span>
            <span className="mt-0.5 block truncate text-[11px] text-muted">
              {employee.department} · {employee.designation}
            </span>
          </span>
          {employee.id === value && <Check className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />}
        </button>
      )) : (
        <p className="px-3 py-4 text-center text-[12px] text-muted">
          {loading ? 'Loading employees…' : emptyMessage}
        </p>
      )}
    </div>
  ) : null;

  return (
    <div ref={rootRef} className="relative">
      <div className={`flex items-center gap-2 rounded-xl border bg-surface2 px-3 py-2 transition-colors ${
        error ? 'border-bad' : isOpen ? 'border-accent' : 'border-line'
      }`}>
        <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
        <input
          type="text"
          role="combobox"
          aria-label="Search and select an employee"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls="task-assignee-options"
          aria-activedescendant={filteredEmployees[activeIndex] ? `task-assignee-option-${filteredEmployees[activeIndex].id}` : undefined}
          aria-invalid={error ? 'true' : 'false'}
          aria-busy={loading}
          autoComplete="off"
          disabled={disabled}
          value={isOpen ? query : selectedEmployee ? `${selectedEmployee.name} · ${selectedEmployee.id}` : ''}
          placeholder={loading ? 'Loading team employees…' : placeholder}
          title={selectedEmployee
            ? `${selectedEmployee.name} · ${selectedEmployee.id} · ${selectedEmployee.department} · ${selectedEmployee.designation}`
            : undefined}
          onFocus={() => {
            setQuery('');
            setActiveIndex(0);
            setIsOpen(true);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-muted"
        />
        {showChevron && (
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        )}
      </div>

      {selectedEmployee && !isOpen && (
        <div className="mt-2 flex items-center gap-2 rounded-lg border border-line/70 bg-surface2/50 px-3 py-2">
          <Avatar name={selectedEmployee.name} size={28} />
          <div className="min-w-0">
            <div className="truncate text-[12px] font-semibold text-ink">{selectedEmployee.name}</div>
            <div className="truncate text-[11px] text-muted">
              {selectedEmployee.id} · {selectedEmployee.department} · {selectedEmployee.designation}
            </div>
          </div>
          {clearable ? (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setQuery('');
                setIsOpen(true);
              }}
              aria-label="Clear selected employee"
              className="ml-auto rounded-md p-1 text-muted hover:bg-surface2 hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <Check className="ml-auto h-4 w-4 shrink-0 text-good" aria-hidden="true" />
          )}
        </div>
      )}

      {menu && createPortal(menu, document.body)}
    </div>
  );
}
