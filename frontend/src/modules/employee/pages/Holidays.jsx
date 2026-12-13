// src/pages/Holidays.jsx
// Unified Company Holiday Calendar module synchronized across all HRMS dashboards.

import React, { useState, useEffect } from 'react';
import { Download } from 'lucide-react';
import { apiClient, hasBackendSession } from '../../../api/index.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import { useToast } from '../context/ToastContext.jsx';
import { SecondaryButton } from '../components/Buttons.jsx';
import CompanyHolidayCalendar from '../../../components/CompanyHolidayCalendar.jsx';
import { INITIAL_HOLIDAYS } from '../data/employee.js';

export function Holidays() {
  const { showToast } = useToast();
  const [holidays, setHolidays] = useState(() => (hasBackendSession() ? [] : INITIAL_HOLIDAYS));

  useEffect(() => {
    let active = true;
    const loadHolidays = () => {
      if (!hasBackendSession()) return Promise.resolve();
      return apiClient
        .get('/v1/holidays')
        .then((res) => {
          if (active && Array.isArray(res?.data)) {
            setHolidays(
              res.data.map((h) => ({
                id: h.id,
                name: h.title || h.name,
                date: h.holidayDate || h.date,
                type: h.category || h.type || 'Company Holiday',
                location: h.location || 'All Locations',
              }))
            );
          }
        })
        .catch(() => {});
    };
    loadHolidays();
    const unsub = subscribeLiveSync(['holidays', 'state'], loadHolidays);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const handleDownloadICS = () => {
    let icsContent =
      'BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//HRMS India//Employee Holidays//EN\nCALSCALE:GREGORIAN\nMETHOD:PUBLISH\n';

    holidays.forEach((h) => {
      const cleanDate = String(h.date || '').replace(/-/g, '');
      if (!cleanDate) return;
      const festName = h.festivalName || h.name || 'Holiday';
      icsContent += `BEGIN:VEVENT\nSUMMARY:${festName} - ${h.type}\nDTSTART;VALUE=DATE:${cleanDate}\nDTEND;VALUE=DATE:${cleanDate}\nDESCRIPTION:Official company holiday observed by HRMS.\nSTATUS:CONFIRMED\nEND:VEVENT\n`;
    });

    icsContent += 'END:VCALENDAR';

    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Company_Holidays.ics';
    link.click();
    showToast('Downloaded Company_Holidays.ics');
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <SecondaryButton size="sm" onClick={handleDownloadICS}>
          <Download className="w-3.5 h-3.5" /> Add to My Calendar (.ics)
        </SecondaryButton>
      </div>
      <CompanyHolidayCalendar />
    </div>
  );
}

export default Holidays;
