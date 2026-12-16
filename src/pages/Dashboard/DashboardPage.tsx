import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Users,
  UserCheck,
  UserX,
  Wallet,
  TrendingUp,
  MinusCircle,
  Calculator,
  UploadCloud,
  PlayCircle,
  FileText,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { fetchDashboardSummary, type DashboardSummary } from '@/services/dashboardService';
import { isSupabaseConfigured } from '@/supabase/client';
import { formatRupees, periodLabel } from '@/utils/payslipMath';
import { KpiSkeleton, TableSkeleton } from '@/components/common/SkeletonLoader';
import { ErrorState } from '@/components/common/ErrorState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { translateError } from '@/utils/errorTranslator';

const EMPTY_SUMMARY: DashboardSummary = {
  totalEmployees: 0,
  activeEmployees: 0,
  inactiveEmployees: 0,
  totalGrossPaise: 0,
  totalDeductionsPaise: 0,
  totalNetPaise: 0,
  latestPayroll: null,
  recentEmployees: [],
  recentPayslips: [],
  departmentPayroll: [],
  monthlyTrend: [],
};

export const DashboardPage: React.FC = () => {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: fetchDashboardSummary,
    enabled: isSupabaseConfigured,
  });

  if (isError) {
    return <ErrorState message={translateError(error)} onRetry={() => refetch()} />;
  }

  const summary = data ?? EMPTY_SUMMARY;
  const maxDeptNet = Math.max(1, ...summary.departmentPayroll.map((d) => d.totalNetPaise));
  const maxTrendGross = Math.max(1, ...summary.monthlyTrend.map((m) => m.grossPaise));

  const activePct =
    summary.totalEmployees > 0
      ? Math.round((summary.activeEmployees / summary.totalEmployees) * 100)
      : 0;
  const donutRadius = 46;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutOffset = donutCircumference - (activePct / 100) * donutCircumference;

  return (
    <div style={{ display: 'grid', gap: '20px' }}>
      {/* Hero Banner */}
      <div
        className="panel"
        style={{
          padding: '22px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '18px',
          flexWrap: 'wrap',
          background:
            'linear-gradient(135deg, var(--bg-surface) 0%, var(--bg-subtle) 100%)',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1>HR &amp; Payroll Command Center</h1>
            <span className="badge badge-info">
              {summary.latestPayroll ? periodLabel(summary.latestPayroll.period_key) : 'Live Overview'}
            </span>
          </div>
          <p className="page-subtitle">
            Monitor workforce headcount, payroll disbursements, department budgets, and bulk upload operations.
          </p>
        </div>

        <div className="page-actions">
          <Link to="/payroll" className="btn btn-secondary">
            <PlayCircle size={16} /> Run Payroll
          </Link>
          <Link to="/bulk-upload" className="btn btn-secondary">
            <UploadCloud size={16} /> Bulk Upload
          </Link>
          <Link to="/payslip-calculator" className="btn btn-primary">
            <Calculator size={16} /> Payslip Calculator
          </Link>
        </div>
      </div>

      {!isSupabaseConfigured && (
        <div className="alert alert-warning">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong>Supabase connection not configured yet</strong> — Connect your project in <code>.env</code> (
            <code>VITE_SUPABASE_URL</code> &amp; <code>VITE_SUPABASE_ANON_KEY</code>) and run the SQL migrations in{' '}
            <code>supabase/migrations/</code> to load live employee and payroll metrics. You can still use the{' '}
            <Link to="/payslip-calculator" style={{ fontWeight: 700 }}>
              Payslip Calculator
            </Link>{' '}
            immediately.
          </div>
        </div>
      )}

      {/* 3D KPI Grid */}
      {isSupabaseConfigured && isLoading ? (
        <KpiSkeleton count={6} />
      ) : (
        <div className="grid-kpi" style={{ marginBottom: 0 }}>
          <div className="kpi-card">
            <div className="kpi-card-top">
              <span className="kpi-label">Total Employees</span>
              <span className="kpi-icon"><Users size={17} /></span>
            </div>
            <div className="kpi-value">{summary.totalEmployees.toLocaleString('en-IN')}</div>
            <div className="kpi-meta">Registered workforce</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-card-top">
              <span className="kpi-label">Active Employees</span>
              <span className="kpi-icon"><UserCheck size={17} /></span>
            </div>
            <div className="kpi-value">{summary.activeEmployees.toLocaleString('en-IN')}</div>
            <div className="kpi-meta">{activePct}% active ratio</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-card-top">
              <span className="kpi-label">Inactive / Other</span>
              <span className="kpi-icon accent"><UserX size={17} /></span>
            </div>
            <div className="kpi-value">{summary.inactiveEmployees.toLocaleString('en-IN')}</div>
            <div className="kpi-meta">On leave or inactive</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-card-top">
              <span className="kpi-label">Total Gross Salary</span>
              <span className="kpi-icon"><TrendingUp size={17} /></span>
            </div>
            <div className="kpi-value">{formatRupees(summary.totalGrossPaise)}</div>
            <div className="kpi-meta">
              {summary.latestPayroll ? periodLabel(summary.latestPayroll.period_key) : 'Latest cycle'}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-card-top">
              <span className="kpi-label">Total Deductions</span>
              <span className="kpi-icon accent"><MinusCircle size={17} /></span>
            </div>
            <div className="kpi-value">{formatRupees(summary.totalDeductionsPaise)}</div>
            <div className="kpi-meta">CRGC, TDS &amp; penalties</div>
          </div>

          <div className="kpi-card highlight">
            <div className="kpi-card-top">
              <span className="kpi-label">Total Net Payable</span>
              <span className="kpi-icon" style={{ background: 'rgba(255,255,255,0.14)', color: '#fff' }}>
                <Wallet size={17} />
              </span>
            </div>
            <div className="kpi-value">{formatRupees(summary.totalNetPaise)}</div>
            <div className="kpi-meta">
              Status: {summary.latestPayroll ? summary.latestPayroll.status.toUpperCase() : 'NO RUNS YET'}
            </div>
          </div>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid-3">
        {/* Monthly Gross vs Net SVG Bar Chart */}
        <div className="panel" style={{ gridColumn: 'span 2' }}>
          <div className="panel-header">
            <h2>Monthly Payroll Trend (Gross vs Net)</h2>
            <div style={{ display: 'flex', gap: '12px', fontSize: '12px', color: 'var(--text-muted)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--color-navy)', display: 'inline-block' }} />
                Gross
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--color-orange)', display: 'inline-block' }} />
                Net
              </span>
            </div>
          </div>
          <div className="panel-body">
            {summary.monthlyTrend.length === 0 ? (
              <div className="empty-state" style={{ padding: '28px 16px' }}>
                <p style={{ fontSize: '13.5px' }}>Generate payslips or run payroll to visualize monthly trends.</p>
              </div>
            ) : (
              <div style={{ width: '100%', overflowX: 'auto' }}>
                <svg viewBox="0 0 560 210" style={{ width: '100%', minWidth: '380px', height: '210px' }}>
                  {summary.monthlyTrend.map((m, idx) => {
                    const colWidth = 560 / Math.max(summary.monthlyTrend.length, 1);
                    const xCenter = idx * colWidth + colWidth / 2;
                    const grossH = Math.max(6, Math.round((m.grossPaise / maxTrendGross) * 145));
                    const netH = Math.max(6, Math.round((m.netPaise / maxTrendGross) * 145));
                    return (
                      <g key={m.period}>
                        <rect
                          x={xCenter - 22}
                          y={165 - grossH}
                          width={18}
                          height={grossH}
                          rx={4}
                          fill="var(--color-navy)"
                        />
                        <rect
                          x={xCenter + 2}
                          y={165 - netH}
                          width={18}
                          height={netH}
                          rx={4}
                          fill="var(--color-orange)"
                        />
                        <text
                          x={xCenter}
                          y={188}
                          textAnchor="middle"
                          fontSize="11"
                          fill="var(--text-muted)"
                          fontWeight="600"
                        >
                          {m.period}
                        </text>
                      </g>
                    );
                  })}
                  <line x1="16" y1="166" x2="544" y2="166" stroke="var(--border-default)" strokeWidth="1" />
                </svg>
              </div>
            )}
          </div>
        </div>

        {/* Workforce Donut Card */}
        <div className="panel">
          <div className="panel-header">
            <h2>Workforce Status</h2>
            <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>Active Ratio</span>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' }}>
            <svg width="130" height="130" viewBox="0 0 120 120">
              <circle
                cx="60"
                cy="60"
                r={donutRadius}
                fill="none"
                stroke="var(--bg-muted)"
                strokeWidth="12"
              />
              <circle
                cx="60"
                cy="60"
                r={donutRadius}
                fill="none"
                stroke="var(--color-orange)"
                strokeWidth="12"
                strokeDasharray={donutCircumference}
                strokeDashoffset={donutOffset}
                strokeLinecap="round"
                transform="rotate(-90 60 60)"
              />
              <text
                x="60"
                y="58"
                textAnchor="middle"
                fontSize="20"
                fontWeight="700"
                fill="var(--text-primary)"
              >
                {activePct}%
              </text>
              <text
                x="60"
                y="75"
                textAnchor="middle"
                fontSize="10.5"
                fill="var(--text-muted)"
              >
                Active
              </text>
            </svg>

            <div style={{ width: '100%', display: 'grid', gap: '8px', fontSize: '13px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Active Employees</span>
                <strong>{summary.activeEmployees.toLocaleString('en-IN')}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Inactive / On Leave</span>
                <strong>{summary.inactiveEmployees.toLocaleString('en-IN')}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Department Payroll + Quick Shortcuts */}
      <div className="grid-2">
        <div className="panel">
          <div className="panel-header">
            <h2>Department-wise Net Payroll</h2>
            <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>Latest Period</span>
          </div>
          <div className="panel-body">
            {summary.departmentPayroll.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '13.5px' }}>
                Generate payslips or run payroll to see department-wise distribution.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: '14px' }}>
                {summary.departmentPayroll.map((dept) => {
                  const pct = Math.max(4, Math.round((dept.totalNetPaise / maxDeptNet) * 100));
                  return (
                    <div key={dept.department}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '5px' }}>
                        <span style={{ fontWeight: 600 }}>
                          {dept.department}{' '}
                          <span style={{ color: 'var(--text-subtle)', fontWeight: 400 }}>({dept.count})</span>
                        </span>
                        <span style={{ fontWeight: 650 }}>{formatRupees(dept.totalNetPaise)}</span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2>Quick HR Workflows</h2>
          </div>
          <div className="panel-body" style={{ display: 'grid', gap: '10px' }}>
            <Link to="/payslip-calculator" className="btn btn-secondary" style={{ justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <Calculator size={16} /> Calculate &amp; Download Word Payslip
              </span>
              <ArrowRight size={15} />
            </Link>
            <Link to="/bulk-upload" className="btn btn-secondary" style={{ justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <UploadCloud size={16} /> Resumable Bulk Employee Upload
              </span>
              <ArrowRight size={15} />
            </Link>
            <Link to="/employees" className="btn btn-secondary" style={{ justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <Users size={16} /> Manage Employee Directory
              </span>
              <ArrowRight size={15} />
            </Link>
            <Link to="/payslips" className="btn btn-secondary" style={{ justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <FileText size={16} /> Browse Generated Payslips
              </span>
              <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </div>

      {/* Recent Tables */}
      <div className="grid-2">
        <div className="panel">
          <div className="panel-header">
            <h2>Recent Employee Additions</h2>
            <Link to="/employees" style={{ fontSize: '12.5px', fontWeight: 600 }}>View all</Link>
          </div>
          {isSupabaseConfigured && isLoading ? (
            <TableSkeleton rows={4} cols={3} />
          ) : summary.recentEmployees.length === 0 ? (
            <div className="panel-body" style={{ color: 'var(--text-muted)', fontSize: '13.5px' }}>
              No employees added yet.
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.recentEmployees.map((emp) => (
                    <tr key={emp.id}>
                      <td>
                        <Link to={`/employees/${emp.id}`} style={{ fontWeight: 600 }}>
                          {emp.full_name}
                        </Link>
                        <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>{emp.employee_code}</div>
                      </td>
                      <td>{emp.departments?.name || '—'}</td>
                      <td><StatusBadge status={emp.employment_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2>Recent Payslip Activity</h2>
            <Link to="/payslips" style={{ fontSize: '12.5px', fontWeight: 600 }}>View all</Link>
          </div>
          {summary.recentPayslips.length === 0 ? (
            <div className="panel-body" style={{ color: 'var(--text-muted)', fontSize: '13.5px' }}>
              No payslips generated yet.
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Period</th>
                    <th>Net Payable</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.recentPayslips.map((slip) => (
                    <tr key={slip.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{slip.employee_name_snapshot}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>{slip.employee_code_snapshot}</div>
                      </td>
                      <td>{periodLabel(slip.pay_period)}</td>
                      <td style={{ fontWeight: 650 }}>{formatRupees(slip.net_payable_paise)}</td>
                      <td><StatusBadge status={slip.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
