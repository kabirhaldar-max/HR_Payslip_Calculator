import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Unable to load data',
  message,
  onRetry,
}) => (
  <div className="empty-state">
    <div
      className="kpi-icon"
      style={{
        width: '46px',
        height: '46px',
        background: 'var(--color-danger-bg)',
        color: 'var(--color-danger)',
      }}
    >
      <AlertTriangle size={22} />
    </div>
    <h3>{title}</h3>
    <p style={{ fontSize: '13.5px', maxWidth: '460px', color: 'var(--color-danger)' }}>{message}</p>
    {onRetry && (
      <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
        Try again
      </button>
    )}
  </div>
);

