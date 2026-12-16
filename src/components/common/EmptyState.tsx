import React from 'react';
import { Inbox } from 'lucide-react';

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ title, description, action }) => (
  <div className="empty-state">
    <div className="kpi-icon" style={{ width: '46px', height: '46px' }}>
      <Inbox size={22} />
    </div>
    <h3 style={{ marginTop: '4px' }}>{title}</h3>
    {description && <p style={{ fontSize: '13.5px', maxWidth: '420px' }}>{description}</p>}
    {action && <div style={{ marginTop: '8px' }}>{action}</div>}
  </div>
);

