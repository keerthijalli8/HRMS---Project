// Unified HR GPS wrapper delegating to shared src/services/gps.js

import { captureUnifiedGpsLocation } from '../../../services/gps.js';

export const REQUIRE_LOCATION = false;

export async function getCurrentLocation({ timeoutMs = 8000, workMode = 'Office', officeKey = 'hyderabad' } = {}) {
  return captureUnifiedGpsLocation({
    workMode,
    officeKey,
    timeoutMs,
    allowFallback: true,
  });
}
