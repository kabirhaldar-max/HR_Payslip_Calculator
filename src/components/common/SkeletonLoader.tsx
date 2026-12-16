import React from 'react';

export const TableSkeleton: React.FC<{ rows?: number; cols?: number }> = ({ rows = 6, cols = 6 }) => (
  <div style={{ padding: '16px 20px', display: 'grid', gap: '12px' }}>
    {Array.from({ length: rows }).map((_, r) => (
      <div
        key={r}
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gap: '12px',
        }}
      >
        {Array.from({ length: cols }).map((_, c) => (
          <div key={c} className="skeleton" style={{ height: '18px' }} />
        ))}
      </div>
    ))}
  </div>
);

export const KpiSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="grid-kpi">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="kpi-card">
        <div className="skeleton" style={{ height: '14px', width: '55%' }} />
        <div className="skeleton" style={{ height: '28px', width: '75%', marginTop: '6px' }} />
        <div className="skeleton" style={{ height: '12px', width: '40%' }} />
      </div>
    ))}
  </div>
);

