// Unified Manager GPS wrapper delegating to shared src/services/gps.js

import {
  OFFICES,
  calculateDistanceMeters,
  formatCoordinates,
  evaluateGeofenceUnified,
  captureUnifiedGpsLocation,
  buildFallbackGpsLocation,
} from '../../../services/gps.js';

export { OFFICES, calculateDistanceMeters, formatCoordinates };

export function evaluateGeofence(userCoords, officeKey = 'hyderabad') {
  const res = evaluateGeofenceUnified(userCoords, officeKey);
  return {
    isInside: res.isInside,
    distanceMeters: res.distanceMeters,
    office: res.office,
    status: res.status,
    message: res.message,
  };
}

export async function acquireDeviceLocation(preferredOffice = 'hyderabad', workMode = 'Office') {
  return captureUnifiedGpsLocation({
    workMode,
    officeKey: preferredOffice,
    timeoutMs: 8000,
    allowFallback: true,
  });
}

export function getSimulatedLocation(officeOrKey = 'hyderabad', reason = '') {
  const key = typeof officeOrKey === 'string' ? officeOrKey : officeOrKey?.id || 'hyderabad';
  return buildFallbackGpsLocation({
    workMode: 'Office',
    officeKey: key,
    reason,
  });
}
