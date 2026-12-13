// Unified Admin GPS wrapper delegating to shared src/services/gps.js

import {
  getDeviceInfo,
  captureUnifiedGpsLocation,
  reverseGeocodeCoords,
  locationUrl,
} from '../../../services/gps.js';

export { getDeviceInfo, locationUrl };

export async function captureCurrentLocation(options = {}) {
  return captureUnifiedGpsLocation({
    workMode: options.workMode || 'Office',
    officeKey: options.officeKey || 'hyderabad',
    timeoutMs: options.timeoutMs ?? 8000,
    allowFallback: true,
  });
}

export async function reverseGeocodeLocation(location) {
  if (!location) return 'Address unavailable';
  if (location.address && !location.address.includes('°')) return location.address;
  const resolved = await reverseGeocodeCoords(
    location.latitude ?? location.lat,
    location.longitude ?? location.lng
  );
  return resolved?.areaCity || location.address || 'Address unavailable';
}

export async function captureAttendanceLocation(options = {}) {
  return captureUnifiedGpsLocation({
    workMode: options.workMode || 'Office',
    officeKey: options.officeKey || 'hyderabad',
    timeoutMs: options.timeoutMs ?? 8000,
    allowFallback: true,
  });
}
