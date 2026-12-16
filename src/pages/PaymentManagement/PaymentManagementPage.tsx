import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, FilePlus2, FolderDown, Search } from 'lucide-react';
import { fetchAllActiveEmployeesForSelect, fetchDepartments } from '@/services/employeeService';
import { savePayslip } from '@/services/payslipService';
import { fetchCompanySettings } from '@/services/settingsService';
import { supabase } from '@/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { translateError } from '@/utils/errorTranslator';
import {
  buildSlipFields,
  calculatePayslip,
  daysInPeriod,
  formatRupees,
  MONTHS,
  nextPayDate,
  type PayslipFormState,
} from '@/utils/payslipMath';
import { bulkSavePdfSlipsToFolder } from '@/utils/pdfSlipGenerator';
import { TableSkeleton } from '@/components/common/SkeletonLoader';
import { EmptyState } from '@/components/common/EmptyState';
import type { Employee } from '@/types';

type Mode = 'rate' | 'fixed';

interface GridRowState {
  salary: string;
  paidDays: string;
  basic: string;
  basicMode: Mode;
  hra: string;
  hraMode: Mode;
  incentive: string;
  incentiveMode: Mode;
  special: string;
  specialMode: Mode;
  attendanceBonus: string;
  spotIncentive: string;
  performancePay: string;
  salaryDisputeDisbursement: string;
  crgc: string;
  crgcMode: Mode;
  tds: string;
  tdsMode: Mode;
  leave: string;
  leaveMode: Mode;
  auditor: string;
  auditorMode: Mode;
  ppQualityDeduction: string;
  anyAdvance: string;
}

function buildRowFromEmployee(emp: Employee, defaultPaidDays: number): GridRowState {
  const s = emp.salary_structures;
  const auditorPaise = emp.auditor_penalty_paise ?? 0;

  return {
    salary: (emp.monthly_ctc_paise / 100).toFixed(2),
    paidDays: String(emp.paid_days && emp.paid_days > 0 ? emp.paid_days : defaultPaidDays),
    basic: String(emp.basic_value ?? s?.basic_pct ?? 100),
    basicMode: emp.basic_mode ?? 'rate',
    hra: String(emp.hra_value ?? s?.hra_pct ?? 0),
    hraMode: emp.hra_mode ?? 'rate',
    incentive: String(emp.incentive_value ?? s?.incentive_pct ?? 0),
    incentiveMode: emp.incentive_mode ?? 'rate',
    special: String(emp.special_value ?? s?.special_pct ?? 0),
    specialMode: emp.special_mode ?? 'rate',
    attendanceBonus: ((emp.attendance_bonus_paise ?? 0) / 100).toFixed(2),
    spotIncentive: ((emp.spot_incentive_paise ?? 0) / 100).toFixed(2),
    performancePay: ((emp.performance_pay_paise ?? 0) / 100).toFixed(2),
    salaryDisputeDisbursement: ((emp.salary_dispute_disbursement_paise ?? 0) / 100).toFixed(2),
    crgc: String(emp.crgc_value ?? s?.crgc_value ?? 5),
    crgcMode: emp.crgc_mode ?? s?.crgc_mode ?? 'rate',
    tds: String(emp.tds_value ?? s?.tds_value ?? 0),
    tdsMode: emp.tds_mode ?? s?.tds_mode ?? 'rate',
    leave: String(emp.leave_value ?? s?.leave_value ?? 0),
    leaveMode: emp.leave_mode ?? s?.leave_mode ?? 'rate',
    auditor:
      emp.auditor_value !== undefined && emp.auditor_value !== null
        ? String(emp.auditor_value)
        : auditorPaise > 0
        ? (auditorPaise / 100).toFixed(2)
        : String(s?.auditor_value ?? 0),
    auditorMode: emp.auditor_mode ?? (auditorPaise > 0 ? 'fixed' : s?.auditor_mode ?? 'rate'),
    ppQualityDeduction: ((emp.pp_quality_deduction_paise ?? 0) / 100).toFixed(2),
    anyAdvance: ((emp.any_advance_paise ?? 0) / 100).toFixed(2),
  };
}

export const PaymentManagementPage: React.FC = () => {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const now = new Date();
  const [period, setPeriod] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const [payDate, setPayDate] = useState(() =>
    nextPayDate(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
  );
  const [departmentId, setDepartmentId] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [rowsMap, setRowsMap] = useState<Record<string, GridRowState>>({});
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);

  const { data: employees = [], isLoading } = useQuery({
    queryKey: ['employees-select'],
    queryFn: fetchAllActiveEmployeesForSelect,
  });

  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: fetchDepartments,
  });

  const { data: settings } = useQuery({
    queryKey: ['company-settings'],
    queryFn: fetchCompanySettings,
  });

  const days = daysInPeriod(period);

  useEffect(() => {
    if (employees.length === 0) return;
    setRowsMap((prev) => {
      const next = { ...prev };
      for (const emp of employees) {
        if (!next[emp.id]) {
          next[emp.id] = buildRowFromEmployee(emp, days);
        }
      }
      return next;
    });
  }, [employees, days]);

  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      if (departmentId && emp.department_id !== departmentId) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const matchName = emp.full_name.toLowerCase().includes(q);
        const matchCode = emp.employee_code.toLowerCase().includes(q);
        if (!matchName && !matchCode) return false;
      }
      return true;
    });
  }, [employees, departmentId, search]);

  const computedRows = useMemo(() => {
    return filteredEmployees.map((emp) => {
      const row = rowsMap[emp.id] ?? buildRowFromEmployee(emp, days);
      const form: PayslipFormState = {
        employee: emp.full_name,
        employeeId: emp.employee_code,
        joining: emp.date_of_joining,
        period,
        payDate,
        ...row,
      };
      const calc = calculatePayslip(form);
      const checked = selectedIds[emp.id] ?? true;
      return { emp, row, form, calc, checked };
    });
  }, [filteredEmployees, rowsMap, period, payDate, days, selectedIds]);

  const selectedValidRows = useMemo(
    () => computedRows.filter((r) => r.checked && !r.calc.error),
    [computedRows]
  );

  const updateCell = <K extends keyof GridRowState>(empId: string, field: K, value: GridRowState[K]) => {
    setRowsMap((prev) => ({
      ...prev,
      [empId]: {
        ...(prev[empId] ?? buildRowFromEmployee(employees.find((e) => e.id === empId)!, days)),
        [field]: value,
      },
    }));
  };

  const saveSalariesMutation = useMutation({
    mutationFn: async () => {
      for (const item of selectedValidRows) {
        const ctcPaise = Math.round(Number(item.row.salary || 0) * 100);
        const paid = Number(item.row.paidDays || 0);
        const { error } = await supabase
          .from('employees')
          .update({
            monthly_ctc_paise: ctcPaise,
            paid_days: paid,
            basic_value: Number(item.row.basic || 0),
            basic_mode: item.row.basicMode,
            hra_value: Number(item.row.hra || 0),
            hra_mode: item.row.hraMode,
            incentive_value: Number(item.row.incentive || 0),
            incentive_mode: item.row.incentiveMode,
            special_value: Number(item.row.special || 0),
            special_mode: item.row.specialMode,
            crgc_value: Number(item.row.crgc || 0),
            crgc_mode: item.row.crgcMode,
            tds_value: Number(item.row.tds || 0),
            tds_mode: item.row.tdsMode,
            leave_value: Number(item.row.leave || 0),
            leave_mode: item.row.leaveMode,
            auditor_value: Number(item.row.auditor || 0),
            auditor_mode: item.row.auditorMode,
            attendance_bonus_paise: Math.round(Number(item.row.attendanceBonus || 0) * 100),
            spot_incentive_paise: Math.round(Number(item.row.spotIncentive || 0) * 100),
            performance_pay_paise: Math.round(Number(item.row.performancePay || 0) * 100),
            salary_dispute_disbursement_paise: Math.round(Number(item.row.salaryDisputeDisbursement || 0) * 100),
            pp_quality_deduction_paise: Math.round(Number(item.row.ppQualityDeduction || 0) * 100),
            any_advance_paise: Math.round(Number(item.row.anyAdvance || 0) * 100),
            updated_at: new Date().toISOString(),
          })
          .eq('id', item.emp.id);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['employees-select'] });
      notify(`Saved salary & paid days for ${selectedValidRows.length} active employee(s).`, 'success');
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const generatePayslipsMutation = useMutation({
    mutationFn: async () => {
      let created = 0;
      let skipped = 0;
      for (const item of selectedValidRows) {
        try {
          await savePayslip({
            employeeId: item.emp.id,
            departmentName: item.emp.departments?.name ?? '',
            designationTitle: item.emp.designations?.title ?? '',
            form: item.form,
            totals: item.calc,
            actorId: user?.id,
          });
          created++;
        } catch (err) {
          if (err instanceof Error && err.message.includes('already been generated')) {
            skipped++;
          } else {
            throw err;
          }
        }
      }
      return { created, skipped };
    },
    onSuccess: ({ created, skipped }) => {
      queryClient.invalidateQueries({ queryKey: ['payslips'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      if (created === 0 && skipped > 0) {
        notify('Salary slip has already been generated for this employee for the selected month.', 'warning');
      } else if (skipped > 0) {
        notify(`Generated ${created} payslip(s). ${skipped} skipped (already generated for this month).`, 'info');
      } else {
        notify(`Generated ${created} payslip(s) successfully!`, 'success');
      }
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const handleBulkSavePdfs = async () => {
    if (selectedValidRows.length === 0) {
      notify('No valid active employees selected.', 'warning');
      return;
    }
    try {
      setExportProgress({ done: 0, total: selectedValidRows.length });
      const items = selectedValidRows.map((item) => ({
        fields: buildSlipFields(item.form, item.calc),
        employeeName: item.emp.full_name,
      }));
      const res = await bulkSavePdfSlipsToFolder(items, {
        companyAddress: settings?.address,
        footerText: settings?.payslip_footer,
        onProgress: (done, total) => setExportProgress({ done, total }),
      });
      notify(`Saved ${res.savedCount} individual PDF payslip(s) to "${res.folderName}".`, 'success');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        notify(translateError(err, 'Bulk PDF export cancelled or failed.'), 'error');
      }
    } finally {
      setExportProgress(null);
    }
  };

  const renderRateCell = (
    empId: string,
    val: string,
    mode: Mode,
    valKey: keyof GridRowState,
    modeKey: keyof GridRowState
  ) => (
    <div style={{ display: 'flex', gap: '4px', minWidth: '112px' }}>
      <input
        type="number"
        step="0.01"
        min="0"
        className="form-control"
        style={{ height: '32px', padding: '4px 6px', fontSize: '12.5px', width: '64px' }}
        value={val}
        onChange={(e) => updateCell(empId, valKey, e.target.value)}
      />
      <select
        className="form-control"
        style={{ height: '32px', padding: '2px 4px', fontSize: '12px', width: '44px' }}
        value={mode}
        onChange={(e) => updateCell(empId, modeKey, e.target.value as Mode)}
      >
        <option value="rate">%</option>
        <option value="fixed">₹</option>
      </select>
    </div>
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Payment Management</h1>
          <p className="page-subtitle">
            Edit active employee salaries, earnings, and deductions directly in the grid by department, then save or generate multiple payslips &amp; PDFs.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={saveSalariesMutation.isPending || selectedValidRows.length === 0}
            onClick={() => saveSalariesMutation.mutate()}
          >
            <Save size={15} />
            {saveSalariesMutation.isPending ? 'Saving...' : `Save Grid Data (${selectedValidRows.length})`}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={generatePayslipsMutation.isPending || selectedValidRows.length === 0}
            onClick={() => generatePayslipsMutation.mutate()}
          >
            <FilePlus2 size={15} />
            {generatePayslipsMutation.isPending
              ? 'Generating...'
              : `Generate Payslips (${selectedValidRows.length})`}
          </button>
          <button
            type="button"
            className="btn btn-accent"
            disabled={Boolean(exportProgress) || selectedValidRows.length === 0}
            onClick={handleBulkSavePdfs}
          >
            <FolderDown size={15} />
            {exportProgress
              ? `Saving ${exportProgress.done}/${exportProgress.total} PDFs...`
              : `Save PDFs to Folder (${selectedValidRows.length})`}
          </button>
        </div>
      </div>

      <div className="panel">
        <div className="table-toolbar">
          <div className="table-filters">
            <div style={{ position: 'relative', width: '210px' }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-subtle)',
                }}
              />
              <input
                className="form-control"
                style={{ paddingLeft: '32px' }}
                placeholder="Search active employee..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              className="form-control"
              style={{ width: '185px' }}
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              aria-label="Filter by department"
            >
              <option value="">All Departments (Active)</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>

            <select
              className="form-control"
              style={{ width: '130px' }}
              value={period.split('-')[1] || ''}
              onChange={(e) => {
                const yr = period.split('-')[0] || String(now.getFullYear());
                const nextP = `${yr}-${e.target.value}`;
                setPeriod(nextP);
                setPayDate(nextPayDate(nextP, settings?.default_pay_day ?? 5));
              }}
              aria-label="Pay month"
            >
              {MONTHS.map((m, idx) => (
                <option key={m} value={String(idx + 1).padStart(2, '0')}>
                  {m}
                </option>
              ))}
            </select>

            <select
              className="form-control"
              style={{ width: '92px' }}
              value={period.split('-')[0] || ''}
              onChange={(e) => {
                const mo = period.split('-')[1] || '01';
                const nextP = `${e.target.value}-${mo}`;
                setPeriod(nextP);
                setPayDate(nextPayDate(nextP, settings?.default_pay_day ?? 5));
              }}
              aria-label="Pay year"
            >
              {Array.from({ length: 11 }, (_, i) => String(2022 + i)).map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>

            <input
              type="date"
              className="form-control"
              style={{ width: '145px' }}
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
              aria-label="Pay Date"
            />
          </div>
        </div>

        {isLoading ? (
          <TableSkeleton rows={6} cols={8} />
        ) : computedRows.length === 0 ? (
          <EmptyState
            title="No active employees found"
            description="Only employees with status 'Active' appear here. Add or upload active employees first."
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: '36px' }}>
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={computedRows.length > 0 && computedRows.every((r) => r.checked)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const next: Record<string, boolean> = {};
                        for (const r of computedRows) next[r.emp.id] = checked;
                        setSelectedIds((prev) => ({ ...prev, ...next }));
                      }}
                    />
                  </th>
                  <th>Active Employee</th>
                  <th>Monthly CTC (₹)</th>
                  <th>Paid Days</th>
                  <th>Basic</th>
                  <th>HRA</th>
                  <th>Incentive</th>
                  <th>Special</th>
                  <th>Attend. Bonus (₹)</th>
                  <th>Spot Inc. (₹)</th>
                  <th>Perf. Pay (₹)</th>
                  <th>Dispute Disb. (₹)</th>
                  <th>CRGC</th>
                  <th>TDS</th>
                  <th>Leave Pen.</th>
                  <th>Auditor Pen.</th>
                  <th>Pp/Quality (₹)</th>
                  <th>Any Advance (₹)</th>
                  <th>Gross</th>
                  <th>Deductions</th>
                  <th>Net Payable</th>
                </tr>
              </thead>
              <tbody>
                {computedRows.map(({ emp, row, calc, checked }) => (
                  <tr key={emp.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedIds((prev) => ({ ...prev, [emp.id]: e.target.checked }))
                        }
                      />
                    </td>
                    <td style={{ minWidth: '160px' }}>
                      <div style={{ fontWeight: 600 }}>{emp.full_name}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-subtle)' }}>
                        {emp.employee_code} · {emp.departments?.name || emp.team_name || '—'}
                      </div>
                    </td>
                    <td>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="form-control"
                        style={{ height: '32px', padding: '4px 6px', fontSize: '12.5px', width: '105px' }}
                        value={row.salary}
                        onChange={(e) => updateCell(emp.id, 'salary', e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max={days}
                        className="form-control"
                        style={{ height: '32px', padding: '4px 6px', fontSize: '12.5px', width: '68px' }}
                        value={row.paidDays}
                        onChange={(e) => updateCell(emp.id, 'paidDays', e.target.value)}
                      />
                    </td>
                    <td>{renderRateCell(emp.id, row.basic, row.basicMode, 'basic', 'basicMode')}</td>
                    <td>{renderRateCell(emp.id, row.hra, row.hraMode, 'hra', 'hraMode')}</td>
                    <td>{renderRateCell(emp.id, row.incentive, row.incentiveMode, 'incentive', 'incentiveMode')}</td>
                    <td>{renderRateCell(emp.id, row.special, row.specialMode, 'special', 'specialMode')}</td>
                    {(
                      ['attendanceBonus', 'spotIncentive', 'performancePay', 'salaryDisputeDisbursement'] as const
                    ).map((k) => (
                      <td key={k}>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="form-control"
                          style={{ height: '32px', padding: '4px 6px', fontSize: '12.5px', width: '84px' }}
                          value={row[k]}
                          onChange={(e) => updateCell(emp.id, k, e.target.value)}
                        />
                      </td>
                    ))}
                    <td>{renderRateCell(emp.id, row.crgc, row.crgcMode, 'crgc', 'crgcMode')}</td>
                    <td>{renderRateCell(emp.id, row.tds, row.tdsMode, 'tds', 'tdsMode')}</td>
                    <td>{renderRateCell(emp.id, row.leave, row.leaveMode, 'leave', 'leaveMode')}</td>
                    <td>{renderRateCell(emp.id, row.auditor, row.auditorMode, 'auditor', 'auditorMode')}</td>
                    {(['ppQualityDeduction', 'anyAdvance'] as const).map((k) => (
                      <td key={k}>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="form-control"
                          style={{ height: '32px', padding: '4px 6px', fontSize: '12.5px', width: '84px' }}
                          value={row[k]}
                          onChange={(e) => updateCell(emp.id, k, e.target.value)}
                        />
                      </td>
                    ))}
                    <td style={{ fontWeight: 600 }}>{calc.error ? '—' : formatRupees(calc.gross)}</td>
                    <td style={{ color: 'var(--color-danger)' }}>
                      {calc.error ? '—' : formatRupees(calc.deductions)}
                    </td>
                    <td style={{ fontWeight: 700, minWidth: '110px' }}>
                      {calc.error ? (
                        <span style={{ color: 'var(--color-danger)', fontSize: '11.5px' }}>{calc.error}</span>
                      ) : (
                        formatRupees(calc.net)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

