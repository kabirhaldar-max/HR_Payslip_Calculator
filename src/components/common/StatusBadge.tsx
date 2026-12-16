import React from 'react';

const VARIANT_MAP: Record<string, string> = {
  active: 'badge-success',
  completed: 'badge-success',
  inserted: 'badge-success',
  paid: 'badge-success',
  generated: 'badge-info',
  uploaded: 'badge-info',
  uploading: 'badge-info',
  finalizing: 'badge-warning',
  processing: 'badge-warning',
  on_leave: 'badge-warning',
  draft: 'badge-neutral',
  pending: 'badge-neutral',
  initialized: 'badge-neutral',
  inactive: 'badge-neutral',
  cancelled: 'badge-danger',
  failed: 'badge-danger',
  terminated: 'badge-danger',
  rolled_back: 'badge-danger',
  void: 'badge-danger',
};

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const cls = VARIANT_MAP[status.toLowerCase()] || 'badge-neutral';
  return <span className={`badge ${cls}`}>{status.replace(/_/g, ' ')}</span>;
};

