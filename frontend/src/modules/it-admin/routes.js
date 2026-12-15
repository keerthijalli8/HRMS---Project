// src/modules/it-admin/routes.js
// Canonical IT Administration routes under /it-admin/*

export const IT_ADMIN_ROUTE_PATHS = {
  dashboard: '/it-admin/dashboard',
  accounts: '/it-admin/accounts',
  access: '/it-admin/access',
  permissions: '/it-admin/access',
  attendance: '/it-admin/attendance',
  leaves: '/it-admin/leaves',
  leave: '/it-admin/leaves',
  inventory: '/it-admin/inventory',
  hardwareSoftware: '/it-admin/inventory',
  'hardware-software': '/it-admin/inventory',
  allocate: '/it-admin/allocate',
  desk: '/it-admin/desk',
  licences: '/it-admin/licences',
  licenses: '/it-admin/licences',
  events: '/it-admin/events',
  reports: '/it-admin/reports',
  help: '/it-admin/help',
  calendar: '/it-admin/calendar',
  settings: '/it-admin/settings',
};

export function resolveItAdminPath(target) {
  if (!target) return '/it-admin/dashboard';
  const raw = String(target).trim();
  const [rawPath, rawQuery] = raw.split('?');
  const query = rawQuery ? `?${rawQuery}` : '';
  if (rawPath.startsWith('/it-admin/')) return `${rawPath}${query}`;
  const key = rawPath.replace(/^\/+/, '');
  const base = IT_ADMIN_ROUTE_PATHS[key] || '/it-admin/dashboard';
  return `${base}${query}`;
}

export function getItAdminPageId(pathname) {
  const rel = String(pathname || '')
    .replace(/^\/it-admin\/?/, '')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .split('/')[0];

  if (!rel || rel === 'dashboard') return 'dashboard';
  if (rel === 'permissions') return 'access';
  if (rel === 'leave') return 'leaves';
  if (rel === 'hardwareSoftware' || rel === 'hardware-software') return 'inventory';
  if (rel === 'licenses') return 'licences';
  if (IT_ADMIN_ROUTE_PATHS[rel]) return rel;
  return 'dashboard';
}
