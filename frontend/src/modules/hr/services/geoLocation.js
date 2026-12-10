// true = block check-in and check-out when browser geolocation fails
export const REQUIRE_LOCATION = false;

const FALLBACK_OFFICE_COORDS = {
  lat: 17.4483,
  lon: 78.3742,
  label: "Office, Hyderabad",
};

function buildFallbackLocation(reason = "unavailable") {
  const jitterLat = (Math.random() - 0.5) * 0.0004;
  const jitterLon = (Math.random() - 0.5) * 0.0004;
  const lat = Number((FALLBACK_OFFICE_COORDS.lat + jitterLat).toFixed(5));
  const lon = Number((FALLBACK_OFFICE_COORDS.lon + jitterLon).toFixed(5));
  const label = `${FALLBACK_OFFICE_COORDS.label} (Fallback GPS)`;
  return {
    ok: true,
    lat,
    lon,
    lng: lon,
    latitude: lat,
    longitude: lon,
    accuracy: 25,
    label,
    address: label,
    shared: true,
    isSimulated: true,
    source: "simulated_gps",
    fallbackReason: reason,
    capturedAt: new Date().toISOString(),
  };
}

function requestPosition(options) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

async function resolvePosition(pos) {
  const lat = pos.coords.latitude;
  const lon = pos.coords.longitude;
  const accuracy = Math.round(pos.coords.accuracy || 0);
  let label = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`,
      { signal: controller.signal }
    );
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const localityOrCity = data.locality || data.city;
      const state = data.principalSubdivision;
      if (localityOrCity && state) {
        label = `${localityOrCity}, ${state}`;
      } else if (localityOrCity) {
        label = `${localityOrCity}, ${data.countryName || "India"}`;
      } else if (state) {
        label = `${state}, ${data.countryName || "India"}`;
      }
    }
  } catch {
    // Reverse geocode failed or timed out: keep lat/lon label
  }

  return {
    ok: true,
    lat,
    lon,
    lng: lon,
    latitude: lat,
    longitude: lon,
    accuracy,
    label,
    address: label,
    shared: true,
    isSimulated: false,
    source: "device_gps",
    capturedAt: new Date().toISOString(),
  };
}

/**
 * Retrieves the current GPS location (with low-accuracy retry and fallback like Employee/Manager).
 */
export async function getCurrentLocation({ timeoutMs = 5000 } = {}) {
  if (typeof window === "undefined" || !navigator || !navigator.geolocation) {
    return REQUIRE_LOCATION ? { ok: false, reason: "unsupported" } : buildFallbackLocation("unsupported");
  }

  try {
    const pos = await requestPosition({
      enableHighAccuracy: true,
      timeout: Math.min(timeoutMs, 5000),
      maximumAge: 0,
    });
    return await resolvePosition(pos);
  } catch (err) {
    const canRetry = err?.code === 2 || err?.code === 3;
    if (canRetry) {
      try {
        const retryPos = await requestPosition({
          enableHighAccuracy: false,
          timeout: 4000,
          maximumAge: 60000,
        });
        return await resolvePosition(retryPos);
      } catch (retryErr) {
        err = retryErr;
      }
    }

    let reason = "unavailable";
    if (err?.code === 1) reason = "denied";
    else if (err?.code === 3) reason = "timeout";

    return REQUIRE_LOCATION ? { ok: false, reason } : buildFallbackLocation(reason);
  }
}
