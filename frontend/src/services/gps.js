/**
 * Shared Unified GPS & Geofencing Service across all HRMS Dashboards
 * (Employee, Team Lead, Manager, HR, Admin, IT Admin)
 *
 * Uses the same Geolocation API + BigDataCloud Reverse Geocoding API + canonical GPS payload
 * shape so Check-In GPS and Check-Out GPS are identical and persisted cleanly to PostgreSQL.
 */

export const OFFICES = {
  hyderabad: {
    id: 'hyderabad',
    name: 'HITEC City Campus, Tower B',
    campusName: 'HITEC City Campus, Tower B',
    city: 'Hyderabad',
    state: 'Telangana',
    lat: 17.4435,
    lng: 78.3772,
    latitude: 17.4435,
    longitude: 78.3772,
    radiusMeters: 300,
  },
  bengaluru: {
    id: 'bengaluru',
    name: 'Bengaluru HQ · Cessna Business Park',
    campusName: 'Bengaluru HQ · Cessna Business Park',
    city: 'Bengaluru',
    state: 'Karnataka',
    lat: 12.9352,
    lng: 77.6946,
    latitude: 12.9352,
    longitude: 77.6946,
    radiusMeters: 200,
  },
  pune: {
    id: 'pune',
    name: 'Pune Hub · Magarpatta Cybercity',
    campusName: 'Pune Hub · Magarpatta Cybercity',
    city: 'Pune',
    state: 'Maharashtra',
    lat: 18.5529,
    lng: 73.9405,
    latitude: 18.5529,
    longitude: 73.9405,
    radiusMeters: 200,
  },
};

export const DEFAULT_OFFICE_KEY = 'hyderabad';

export function getDeviceInfo() {
  return typeof navigator === 'undefined'
    ? 'Unknown device'
    : navigator.userAgent || 'Unknown browser';
}

export function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return 0;
  const R = 6371000;
  const toRad = (val) => (val * Math.PI) / 180;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLon = toRad(Number(lon2) - Number(lon1));
  const rLat1 = toRad(Number(lat1));
  const rLat2 = toRad(Number(lat2));
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(rLat1) * Math.cos(rLat2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function formatDistance(meters) {
  const value = Number(meters);
  if (isNaN(value) || value < 0) return '0m';
  if (value >= 1000) return `${(value / 1000).toFixed(2)} km`;
  return `${Math.round(value)}m`;
}

export function formatCoordinates(lat, lng) {
  if (lat === null || lat === undefined || lng === null || lng === undefined || isNaN(Number(lat)) || isNaN(Number(lng))) {
    return '--, --';
  }
  const nLat = Number(lat);
  const nLng = Number(lng);
  const latDir = nLat >= 0 ? 'N' : 'S';
  const lngDir = nLng >= 0 ? 'E' : 'W';
  return `${Math.abs(nLat).toFixed(4)}° ${latDir}, ${Math.abs(nLng).toFixed(4)}° ${lngDir}`;
}

export function buildGoogleMapsPlaceUrl(lat, lng) {
  if (lat === null || lat === undefined || lng === null || lng === undefined || isNaN(Number(lat)) || isNaN(Number(lng))) {
    return 'https://www.google.com/maps';
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${Number(lat)},${Number(lng)}`)}`;
}

export function buildGoogleMapsDirectionsUrl(originLoc, destLoc) {
  const oLat = originLoc?.latitude ?? originLoc?.lat;
  const oLng = originLoc?.longitude ?? originLoc?.lng ?? originLoc?.lon;
  const dLat = destLoc?.latitude ?? destLoc?.lat;
  const dLng = destLoc?.longitude ?? destLoc?.lng ?? destLoc?.lon;
  if (oLat == null || oLng == null || dLat == null || dLng == null) {
    return buildGoogleMapsPlaceUrl(oLat ?? dLat, oLng ?? dLng);
  }
  const origin = encodeURIComponent(`${Number(oLat)},${Number(oLng)}`);
  const destination = encodeURIComponent(`${Number(dLat)},${Number(dLng)}`);
  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=walking`;
}

export function buildGoogleMapsPunchUrl(
  checkInLocation,
  checkOutLocation,
  fallbackOffice = OFFICES[DEFAULT_OFFICE_KEY]
) {
  const inLat = checkInLocation?.latitude ?? checkInLocation?.lat;
  const inLng = checkInLocation?.longitude ?? checkInLocation?.lng ?? checkInLocation?.lon;
  if (typeof inLat === 'number' && typeof inLng === 'number') {
    return buildGoogleMapsPlaceUrl(inLat, inLng);
  }
  const outLat = checkOutLocation?.latitude ?? checkOutLocation?.lat;
  const outLng = checkOutLocation?.longitude ?? checkOutLocation?.lng ?? checkOutLocation?.lon;
  if (typeof outLat === 'number' && typeof outLng === 'number') {
    return buildGoogleMapsPlaceUrl(outLat, outLng);
  }
  return buildGoogleMapsPlaceUrl(
    fallbackOffice?.latitude ?? fallbackOffice?.lat,
    fallbackOffice?.longitude ?? fallbackOffice?.lng
  );
}

export function openPunchInGoogleMaps(
  checkInLocation,
  checkOutLocation,
  fallbackOffice = OFFICES[DEFAULT_OFFICE_KEY]
) {
  const url = buildGoogleMapsPunchUrl(checkInLocation, checkOutLocation, fallbackOffice);
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  return url;
}

export function locationUrl(location) {
  if (!location || typeof location !== 'object') return null;
  const lat = location.latitude ?? location.lat;
  const lng = location.longitude ?? location.lng ?? location.lon;
  if (lat === null || lat === undefined || lng === null || lng === undefined || lat === '' || lng === '') {
    return null;
  }
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return null;
  return buildGoogleMapsPlaceUrl(Number(lat), Number(lng));
}

function resolveOffice(officeOrKey = DEFAULT_OFFICE_KEY) {
  if (officeOrKey && typeof officeOrKey === 'object') {
    const lat = Number(officeOrKey.latitude ?? officeOrKey.lat ?? OFFICES.hyderabad.lat);
    const lng = Number(officeOrKey.longitude ?? officeOrKey.lng ?? OFFICES.hyderabad.lng);
    return {
      ...OFFICES.hyderabad,
      ...officeOrKey,
      lat,
      lng,
      latitude: lat,
      longitude: lng,
      campusName: officeOrKey.campusName || officeOrKey.name || OFFICES.hyderabad.campusName,
      name: officeOrKey.name || officeOrKey.campusName || OFFICES.hyderabad.name,
      radiusMeters: Number(officeOrKey.radiusMeters || 300),
    };
  }
  return OFFICES[officeOrKey] || OFFICES[DEFAULT_OFFICE_KEY];
}

export function evaluateGeofenceUnified(coords, officeOrKey = DEFAULT_OFFICE_KEY) {
  const office = resolveOffice(officeOrKey);
  const lat = coords?.latitude ?? coords?.lat;
  const lng = coords?.longitude ?? coords?.lng ?? coords?.lon;

  if (lat == null || lng == null || isNaN(Number(lat)) || isNaN(Number(lng))) {
    return {
      inGeofence: false,
      isInside: false,
      distanceMeters: null,
      radiusMeters: office.radiusMeters,
      campusName: office.campusName,
      office,
      status: 'no_coords',
      displayStatus: 'No GPS',
      message: 'No GPS coordinates available',
    };
  }

  const distance = calculateDistanceMeters(Number(lat), Number(lng), office.lat, office.lng);
  const isInside = distance <= office.radiusMeters;

  return {
    inGeofence: isInside,
    isInside,
    distanceMeters: distance,
    radiusMeters: office.radiusMeters,
    campusName: office.campusName,
    office,
    status: isInside ? 'inside' : 'outside',
    displayStatus: isInside ? 'Verified on Campus' : `${formatDistance(distance)} from Campus`,
    message: isInside
      ? `Within ${office.name} geofence (${distance}m from center, limit ${office.radiusMeters}m)`
      : `Outside geofence: ${distance}m from ${office.name} (limit ${office.radiusMeters}m)`,
  };
}

/**
 * Reverse geocode lat/lng using one consistent BigDataCloud endpoint across all portals.
 */
export async function reverseGeocodeCoords(lat, lng, timeoutMs = 2500) {
  if (typeof fetch !== 'function' || lat == null || lng == null) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&localityLanguage=en`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const locality = data.locality || data.city || '';
    const city = data.city || data.locality || '';
    const state = data.principalSubdivision || '';
    const country = data.countryName || '';
    const areaCity = [locality, state || country].filter(Boolean).join(', ') || city || state || null;
    return { areaCity, locality, city, state, country };
  } catch {
    return null;
  }
}

export function normalizeGpsLocation(raw, { workMode = 'Office', officeKey = DEFAULT_OFFICE_KEY } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const rawLat = raw.latitude ?? raw.lat;
  const rawLng = raw.longitude ?? raw.lng ?? raw.lon;
  const hasCoords =
    rawLat !== null &&
    rawLat !== undefined &&
    rawLng !== null &&
    rawLng !== undefined &&
    rawLat !== '' &&
    rawLng !== '' &&
    Number.isFinite(Number(rawLat)) &&
    Number.isFinite(Number(rawLng));

  if (!hasCoords && !raw.address && !raw.label && !raw.areaCity) return null;

  const lat = hasCoords ? Number(Number(rawLat).toFixed(6)) : null;
  const lng = hasCoords ? Number(Number(rawLng).toFixed(6)) : null;
  const evalRes = hasCoords
    ? evaluateGeofenceUnified({ latitude: lat, longitude: lng }, officeKey)
    : null;
  const mode = raw.workMode || workMode || 'Office';
  const fallbackLabel = hasCoords ? formatCoordinates(lat, lng) : 'Recorded Location';
  const resolvedLabel = raw.label || raw.address || raw.areaCity || fallbackLabel;
  const resolvedAddress = raw.address || raw.label || raw.areaCity || fallbackLabel;
  const ts = raw.capturedAt || raw.timestamp || new Date().toISOString();
  const isSim = Boolean(raw.isSimulated);

  return {
    ...raw,
    ok: raw.ok ?? true,
    latitude: lat,
    longitude: lng,
    lat,
    lng,
    lon: lng,
    accuracy: raw.accuracy != null ? Math.round(Number(raw.accuracy)) : 15,
    workMode: mode,
    address: resolvedAddress,
    label: resolvedLabel,
    areaCity: raw.areaCity || resolvedLabel,
    inGeofence: raw.inGeofence ?? evalRes?.isInside ?? false,
    distanceMeters: raw.distanceMeters ?? evalRes?.distanceMeters ?? 0,
    geofence: raw.geofence || (evalRes ? {
      isInside: evalRes.isInside,
      distanceMeters: evalRes.distanceMeters,
      office: evalRes.office,
      status: evalRes.status,
      message: evalRes.message,
    } : undefined),
    isSimulated: isSim,
    source: raw.source || (isSim ? 'simulated_gps' : 'device_gps'),
    shared: raw.shared ?? hasCoords,
    capturedAt: ts,
    timestamp: ts,
  };
}

export function buildFallbackGpsLocation({
  workMode = 'Office',
  officeKey = DEFAULT_OFFICE_KEY,
  offsetMeters = 45,
  reason = '',
} = {}) {
  const office = resolveOffice(officeKey);
  let baseLat = office.lat;
  let baseLng = office.lng;
  let defaultAddr = `${office.name}, ${office.city}`;
  let areaCity = office.city === 'Hyderabad' ? 'HITEC City, Hyderabad' : `${office.city}, ${office.state}`;

  if (workMode === 'Work from home' || workMode === 'WFH' || workMode === 'wfh') {
    baseLat = 17.4612;
    baseLng = 78.3582;
    defaultAddr = 'Kondapur WFH · Fallback GPS (Enable device location for exact pin)';
    areaCity = 'Kondapur, Telangana';
  } else if (workMode === 'Remote' || workMode === 'remote') {
    baseLat = 17.4239;
    baseLng = 78.4738;
    defaultAddr = 'Remote Location · Fallback GPS (Enable device location for exact pin)';
    areaCity = 'Hyderabad, Telangana';
  }

  const latOffset = (offsetMeters / 111111) * (Math.random() > 0.5 ? 1 : -1) * 0.5;
  const lngOffset =
    (offsetMeters / (111111 * Math.cos((baseLat * Math.PI) / 180))) * (Math.random() > 0.5 ? 1 : -1) * 0.5;
  const lat = Number((baseLat + latOffset).toFixed(6));
  const lng = Number((baseLng + lngOffset).toFixed(6));
  const evalRes = evaluateGeofenceUnified({ latitude: lat, longitude: lng }, office);
  const nowIso = new Date().toISOString();

  return {
    ok: true,
    latitude: lat,
    longitude: lng,
    lat,
    lng,
    lon: lng,
    accuracy: 25,
    isSimulated: true,
    source: 'simulated_gps',
    shared: true,
    workMode,
    address: defaultAddr,
    label: defaultAddr,
    areaCity,
    inGeofence: evalRes.isInside,
    distanceMeters: evalRes.distanceMeters,
    geofence: {
      isInside: evalRes.isInside,
      distanceMeters: evalRes.distanceMeters,
      office: evalRes.office,
      status: evalRes.status,
      message: evalRes.message,
    },
    fallbackReason: reason || 'Fallback GPS location (enable Location permission for live coordinates)',
    gpsFallbackReason: reason || 'Fallback GPS location (enable Location permission for live coordinates)',
    capturedAt: nowIso,
    timestamp: nowIso,
  };
}

function requestBrowserPosition(options) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

/**
 * Unified GPS capture function used across all HRMS dashboards.
 */
export async function captureUnifiedGpsLocation({
  workMode = 'Office',
  officeKey = DEFAULT_OFFICE_KEY,
  timeoutMs = 8000,
  highAccuracy = true,
  simulatedOffset = 45,
  allowFallback = true,
} = {}) {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    if (!allowFallback) throw new Error('Location access requires HTTPS or localhost.');
    return buildFallbackGpsLocation({ workMode, officeKey, offsetMeters: simulatedOffset, reason: 'insecure_context' });
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    if (!allowFallback) throw new Error('GPS is unavailable in this browser.');
    return buildFallbackGpsLocation({ workMode, officeKey, offsetMeters: simulatedOffset, reason: 'unsupported' });
  }

  let position;
  const highAccTimeout = Math.min(Math.max(Number(timeoutMs) || 6000, 4500), 6000);
  try {
    position = await requestBrowserPosition({
      enableHighAccuracy: highAccuracy,
      timeout: highAccTimeout,
      maximumAge: 15000,
    });
  } catch (err) {
    const canRetry = err?.code === 2 || err?.code === 3;
    if (canRetry) {
      try {
        position = await requestBrowserPosition({
          enableHighAccuracy: false,
          timeout: 8000,
          maximumAge: 120000,
        });
      } catch (retryErr) {
        err = retryErr;
      }
    }
    if (!position) {
      const reason = err?.code === 1 ? 'denied' : err?.code === 3 ? 'timeout' : 'unavailable';
      if (!allowFallback) {
        const messages = {
          denied: 'Location permission was denied. Enable location access and try again.',
          timeout: 'The GPS request timed out. Please try again.',
          unavailable: 'GPS is unavailable right now. Please try again.',
        };
        throw new Error(messages[reason] || err?.message || 'Unable to capture GPS location.');
      }
      return buildFallbackGpsLocation({
        workMode,
        officeKey,
        offsetMeters: simulatedOffset,
        reason: err?.message || reason,
      });
    }
  }

  const lat = Number(Number(position.coords.latitude).toFixed(6));
  const lng = Number(Number(position.coords.longitude).toFixed(6));
  const accuracy = Number.isFinite(position.coords.accuracy) ? Math.round(position.coords.accuracy) : 15;
  const office = resolveOffice(officeKey);
  const evalRes = evaluateGeofenceUnified({ latitude: lat, longitude: lng }, office);
  const geoResolved = await reverseGeocodeCoords(lat, lng, 2500);
  const areaCity = geoResolved?.areaCity || formatCoordinates(lat, lng);

  let address;
  if (evalRes.isInside) {
    address = `${office.name}, ${office.city}`;
  } else if (geoResolved?.areaCity) {
    address =
      workMode === 'Work from home' || workMode === 'WFH' || workMode === 'Remote'
        ? `${workMode} (${geoResolved.areaCity})`
        : `${geoResolved.areaCity} (${formatCoordinates(lat, lng)})`;
  } else if (workMode === 'Work from home' || workMode === 'WFH' || workMode === 'Remote') {
    address = `${workMode} Exact GPS (${formatCoordinates(lat, lng)})`;
  } else {
    address = `Off-Campus Exact GPS (${formatCoordinates(lat, lng)})`;
  }

  const nowIso = new Date().toISOString();
  return {
    ok: true,
    latitude: lat,
    longitude: lng,
    lat,
    lng,
    lon: lng,
    accuracy,
    workMode,
    address,
    label: geoResolved?.areaCity || address,
    areaCity,
    inGeofence: evalRes.isInside,
    distanceMeters: evalRes.distanceMeters,
    geofence: {
      isInside: evalRes.isInside,
      distanceMeters: evalRes.distanceMeters,
      office: evalRes.office,
      status: evalRes.status,
      message: evalRes.message,
    },
    isSimulated: false,
    source: 'device_gps',
    shared: true,
    device: getDeviceInfo(),
    capturedAt: nowIso,
    timestamp: nowIso,
  };
}
