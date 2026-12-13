import React from 'react';
import { ExternalLink, MapPin, X } from 'lucide-react';
import { ModalPortal } from './ModalPortal.jsx';

const latitudeOf = location => location?.latitude ?? location?.lat;
const longitudeOf = location => location?.longitude ?? location?.lng;
const hasCoordinates = location => latitudeOf(location) != null && longitudeOf(location) != null && Number.isFinite(Number(latitudeOf(location))) && Number.isFinite(Number(longitudeOf(location)));
const formatTimestamp = timestamp => {
  if (timestamp == null || timestamp === '') return '—';
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? String(timestamp) : date.toLocaleString();
};

const AttendanceLocationDetails = ({ title, timestamp, location, pending = false }) => {
  if (pending) return <section className="rounded-xl border border-line bg-surface2 p-4 text-ink">
    <h3 className="font-semibold text-ink">{title}</h3>
    <p className="mt-2 text-sm text-muted">Pending check-out</p>
  </section>;

  const coordsExist = hasCoordinates(location);
  const latitude = coordsExist ? Number(latitudeOf(location)) : null;
  const longitude = coordsExist ? Number(longitudeOf(location)) : null;
  const address = location?.address || location?.label || '';
  const mapQuery = coordsExist ? `${latitude},${longitude}` : address;
  const mapUrl = mapQuery ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}` : null;

  return <section className="rounded-xl border border-line bg-surface2 p-4 text-ink">
    <h3 className="font-semibold text-ink">{title}</h3>
    <dl className="mt-3 space-y-3 text-sm">
      <div><dt className="text-xs text-muted">Time</dt><dd className="mt-1 text-ink">{formatTimestamp(timestamp)}</dd></div>
      <div><dt className="text-xs text-muted">Coordinates</dt><dd className="mt-1 font-mono text-xs text-ink">{coordsExist ? `${latitude.toFixed(6)}, ${longitude.toFixed(6)}` : 'Location unavailable for this record.'}</dd></div>
      {location?.accuracy != null && <div><dt className="text-xs text-muted">Accuracy</dt><dd className="mt-1 text-ink">{Number(location.accuracy).toLocaleString()} m</dd></div>}
      {address && <div><dt className="text-xs text-muted">Address / label</dt><dd className="mt-1 font-medium text-accent">{address}</dd></div>}
    </dl>
    {mapUrl && <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-xs font-bold text-on-accent shadow-sm transition hover:brightness-105">Open map <ExternalLink size={13} /></a>}
  </section>;
};

export const LocationModal = ({ open, onClose, userName, userRole, punchType, timestamp, location, attendanceRecord }) => {
  if (!open) return null;
  if (attendanceRecord) return <ModalPortal onClose={onClose} ariaLabelledby="location-modal-title" closeOnBackdrop>
    <section className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-line bg-[var(--card-bg,#0d1f29)] p-5 text-ink shadow-2xl sm:p-6">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div><h2 id="location-modal-title" className="text-lg font-bold text-ink">Attendance details</h2><p className="mt-1 text-xs text-muted">{userName || 'Unknown user'} · {userRole || 'Team member'}</p></div>
        <button onClick={onClose} aria-label="Close attendance details" className="rounded-lg p-2 text-muted transition hover:bg-surface2 hover:text-ink cursor-pointer"><X size={18} /></button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <AttendanceLocationDetails title="Check-In Location" timestamp={attendanceRecord.checkInTime || attendanceRecord.checkInLocation?.capturedAt} location={attendanceRecord.checkInLocation} />
        <AttendanceLocationDetails title="Check-Out Location" timestamp={attendanceRecord.checkOutTime || attendanceRecord.checkOutLocation?.capturedAt} location={attendanceRecord.checkOutLocation} pending={!attendanceRecord.checkOutTime} />
      </div>
    </section>
  </ModalPortal>;

  const coordsExist = hasCoordinates(location);
  const latitude = coordsExist ? Number(latitudeOf(location)) : null;
  const longitude = coordsExist ? Number(longitudeOf(location)) : null;
  const label = location?.address || location?.label || (coordsExist ? `${latitude.toFixed(6)}, ${longitude.toFixed(6)}` : typeof location === 'string' ? location : 'Location unavailable');
  const mapQuery = coordsExist ? `${latitude},${longitude}` : label;
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;
  const osmUrl = `https://www.openstreetmap.org/search?query=${encodeURIComponent(mapQuery)}`;
  const readableTimestamp = formatTimestamp(timestamp);

  return <ModalPortal onClose={onClose} ariaLabelledby="location-modal-title" closeOnBackdrop>
    <section className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-line bg-[var(--card-bg,#0d1f29)] p-5 text-ink shadow-2xl sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent"><MapPin size={19} /></span>
          <div><h2 id="location-modal-title" className="text-lg font-bold text-ink">Punch location</h2><p className="text-xs text-muted">{punchType || 'Attendance record'}</p></div>
        </div>
        <button onClick={onClose} aria-label="Close location details" className="rounded-lg p-2 text-muted transition hover:bg-surface2 hover:text-ink cursor-pointer"><X size={18} /></button>
      </div>
      <dl className="mt-6 space-y-4 rounded-xl border border-line bg-surface2 p-4 text-sm">
        <div><dt className="text-xs text-muted">Employee</dt><dd className="mt-1 font-semibold text-ink">{userName || 'Unknown user'} <span className="font-normal text-muted">· {userRole || 'Team member'}</span></dd></div>
        <div><dt className="text-xs text-muted">Timestamp</dt><dd className="mt-1 font-medium text-ink">{readableTimestamp}</dd></div>
        <div><dt className="text-xs text-muted">Area</dt><dd className="mt-1 font-medium text-accent">{label}</dd></div>
        <div><dt className="text-xs text-muted">GPS coordinates</dt><dd className="mt-1 font-mono text-xs text-ink">{coordsExist ? `Latitude ${latitude.toFixed(6)} · Longitude ${longitude.toFixed(6)}` : 'Exact coordinates are not available for this record.'}</dd></div>
        {location?.accuracy != null && <div><dt className="text-xs text-muted">Accuracy</dt><dd className="mt-1 text-ink">{Number(location.accuracy).toLocaleString()} m</dd></div>}
      </dl>
      <div className="mt-5 flex flex-wrap gap-2">
        <a href={googleMapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-xs font-bold text-on-accent shadow-sm transition hover:brightness-105">Google Maps <ExternalLink size={13} /></a>
        <a href={osmUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface2 px-3 py-2 text-xs font-semibold text-ink transition hover:border-accent/50 hover:bg-surface">OpenStreetMap <ExternalLink size={13} /></a>
      </div>
      <p className="mt-3 text-[10px] text-muted">Map links open in a new tab. Map data © OpenStreetMap contributors.</p>
    </section>
  </ModalPortal>;
};
