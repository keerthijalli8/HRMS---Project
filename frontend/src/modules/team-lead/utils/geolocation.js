const HIGH_ACCURACY_OPTIONS = { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 };
const RETRY_OPTIONS = { enableHighAccuracy: false, timeout: 4000, maximumAge: 60000 };

const FALLBACK_OFFICE_COORDS = {
  lat: 17.4483,
  lng: 78.3742,
  label: 'Office Campus (Fallback GPS)',
};

const requestPosition = options => new Promise((resolve, reject) => {
  navigator.geolocation.getCurrentPosition(resolve, reject, options);
});

const buildFallbackLocation = (reason = 'unavailable') => {
  const jitterLat = (Math.random() - 0.5) * 0.0004;
  const jitterLng = (Math.random() - 0.5) * 0.0004;
  const lat = Number((FALLBACK_OFFICE_COORDS.lat + jitterLat).toFixed(5));
  const lng = Number((FALLBACK_OFFICE_COORDS.lng + jitterLng).toFixed(5));
  return {
    lat,
    lng,
    latitude: lat,
    longitude: lng,
    accuracy: 25,
    capturedAt: new Date().toISOString(),
    address: FALLBACK_OFFICE_COORDS.label,
    label: FALLBACK_OFFICE_COORDS.label,
    shared: true,
    isSimulated: true,
    source: 'simulated_gps',
    fallbackReason: reason,
  };
};

export const captureDeviceLocation = async () => {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return buildFallbackLocation('insecure_context');
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return buildFallbackLocation('unsupported');
  }

  let position;
  try {
    position = await requestPosition(HIGH_ACCURACY_OPTIONS);
  } catch (error) {
    console.warn('Geolocation attempt failed:', error?.code, error?.message);
    const shouldRetry = error?.code === 2 || error?.code === 3;
    if (shouldRetry) {
      try {
        position = await requestPosition(RETRY_OPTIONS);
      } catch (retryError) {
        console.warn('Geolocation retry failed:', retryError?.code, retryError?.message);
        return buildFallbackLocation(retryError?.code === 3 ? 'timeout' : 'unavailable');
      }
    } else {
      return buildFallbackLocation(error?.code === 1 ? 'denied' : 'unavailable');
    }
  }

  const { coords } = position;
  const lat = coords.latitude;
  const lng = coords.longitude;
  const accuracy = Math.round(coords.accuracy || 15);
  const label = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

  return {
    lat,
    lng,
    latitude: lat,
    longitude: lng,
    accuracy,
    capturedAt: new Date().toISOString(),
    address: label,
    label,
    shared: true,
    isSimulated: false,
    source: 'device_gps',
  };
};
