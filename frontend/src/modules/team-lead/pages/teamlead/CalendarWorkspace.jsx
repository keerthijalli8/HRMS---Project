import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, UserRound, Users, Building2 } from 'lucide-react';
import TeamCalendar from './TeamCalendar.jsx';
import CompanyHolidayCalendar from '../../../../components/CompanyHolidayCalendar.jsx';

const TABS = [
  { id: 'my', label: 'My Calendar', icon: UserRound },
  { id: 'team', label: 'Team Calendar', icon: Users },
  { id: 'company', label: 'Company Holidays', icon: Building2 }
];

export default function CalendarWorkspace() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('view');
  const active = TABS.some(tab => tab.id === requested)
    ? requested
    : 'team';

  return (
    <div className="w-full min-w-0 space-y-5 text-ink">

      <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">

        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface2">
            <CalendarDays className="h-5 w-5 text-accent" />
          </div>

          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-ink">
              Calendar
            </h2>
            <p className="mt-1 text-sm text-muted">
              Manage personal schedules, team availability and company holidays.
            </p>
          </div>
        </div>

        <nav
          aria-label="Calendar views"
          className="mt-5 flex flex-wrap gap-2 rounded-xl border border-line bg-surface2 p-1.5"
        >
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={active === id}
              onClick={() => setParams({ view: id })}
              className={
                'flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors ' +
                (active === id
                  ? 'border-line bg-surface text-ink shadow-sm'
                  : 'border-transparent text-muted hover:bg-surface hover:text-ink')
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </button>
          ))}
        </nav>
      </section>

      <section className="min-w-0">
        {active === 'my' && (
          <TeamCalendar key="personal-calendar" personal />
        )}

        {active === 'team' && (
          <TeamCalendar key="team-calendar" />
        )}

        {active === 'company' && (
          <CompanyHolidayCalendar />
        )}
      </section>
    </div>
  );
}
