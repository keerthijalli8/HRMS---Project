// Unified Team Lead GPS wrapper delegating to shared src/services/gps.js

import { captureUnifiedGpsLocation } from '../../../services/gps.js';

export const captureDeviceLocation = async (options = {}) => {
  return captureUnifiedGpsLocation({
    workMode: options.workMode || 'Office',
    officeKey: options.officeKey || 'hyderabad',
    timeoutMs: options.timeoutMs ?? 8000,
    allowFallback: true,
  });
};
