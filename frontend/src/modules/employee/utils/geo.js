// Unified Employee GPS wrapper delegating to shared src/services/gps.js

import { ATTENDANCE_RULES } from '../config/attendanceRules.js';
import {
  calculateDistanceMeters,
  formatCoordinates,
  buildGoogleMapsPlaceUrl,
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPunchUrl as sharedBuildGoogleMapsPunchUrl,
  formatDistance,
  openPunchInGoogleMaps as sharedOpenPunchInGoogleMaps,
  evaluateGeofenceUnified,
  captureUnifiedGpsLocation,
  buildFallbackGpsLocation,
  normalizeGpsLocation,
} from '../../../services/gps.js';

export {
  calculateDistanceMeters,
  formatCoordinates,
  buildGoogleMapsPlaceUrl,
  buildGoogleMapsDirectionsUrl,
  formatDistance,
  normalizeGpsLocation,
};

export function buildGoogleMapsPunchUrl(
  checkInLocation,
  checkOutLocation,
  fallbackOffice = ATTENDANCE_RULES.geofence
) {
  return sharedBuildGoogleMapsPunchUrl(checkInLocation, checkOutLocation, fallbackOffice);
}

export function openPunchInGoogleMaps(
  checkInLocation,
  checkOutLocation,
  fallbackOffice = ATTENDANCE_RULES.geofence
) {
  return sharedOpenPunchInGoogleMaps(checkInLocation, checkOutLocation, fallbackOffice);
}

export function evaluateGeofence(coords, geofence = ATTENDANCE_RULES.geofence) {
  const res = evaluateGeofenceUnified(coords, geofence);
  return {
    inGeofence: res.inGeofence,
    distanceMeters: res.distanceMeters ?? 0,
    radiusMeters: res.radiusMeters,
    campusName: res.campusName,
    status: res.displayStatus,
  };
}

export async function getDeviceGPSLocation(offsetOrOptions = 0, workModeArg = 'Office') {
  const opts =
    typeof offsetOrOptions === 'object' && offsetOrOptions !== null
      ? offsetOrOptions
      : { simulatedOffset: offsetOrOptions, workMode: workModeArg };

  return captureUnifiedGpsLocation({
    workMode: opts.workMode || 'Office',
    officeKey: opts.officeKey || 'hyderabad',
    highAccuracy: opts.highAccuracy ?? true,
    simulatedOffset: opts.simulatedOffset ?? 45,
    timeoutMs: opts.timeoutMs ?? 8000,
    allowFallback: true,
  });
}

export function getFallbackLocationForMode(workMode = 'Office', offsetMeters = 45, reason = '') {
  return buildFallbackGpsLocation({
    workMode,
    officeKey: 'hyderabad',
    offsetMeters,
    reason,
  });
}

export function getDefaultCampusLocation(offsetMeters = 45, reason = '') {
  return buildFallbackGpsLocation({
    workMode: 'Office',
    officeKey: 'hyderabad',
    offsetMeters,
    reason: reason || 'Default Campus GPS fallback',
  });
}
