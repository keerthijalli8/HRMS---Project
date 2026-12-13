// src/auth/ModuleAccessGuard.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldOff, ArrowLeft } from 'lucide-react';
import { useAuth } from './AuthContext.jsx';

export function ModuleAccessGuard({
  module,
  action = null,
  fallbackPath = '/',
  children,
}) {
  const { canAccessModule, canPerformAction, user } = useAuth();

  const allowed = action
    ? canPerformAction(module, action)
    : canAccessModule(module);

  if (allowed) {
    return children;
  }

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl border border-line bg-surface p-6 text-center shadow-lg">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-bad/30 bg-bad/15 text-bad">
          <ShieldOff className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-bold text-ink mb-1.5">
          Access Restricted by Administrator
        </h2>
        <p className="text-sm text-muted mb-5 leading-relaxed">
          Your role ({user?.role || 'Employee'}) does not currently have permission to access{' '}
          <strong className="text-ink">{module}</strong>
          {action ? <> ({action})</> : null}. Contact your Organization Admin to request access.
        </p>
        <Link
          to={fallbackPath}
          className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-xs font-bold text-on-accent hover:brightness-105 transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Overview
        </Link>
      </div>
    </div>
  );
}

export default ModuleAccessGuard;
