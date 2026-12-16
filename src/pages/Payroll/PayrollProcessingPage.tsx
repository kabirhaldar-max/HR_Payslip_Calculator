import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PlayCircle, CheckCircle2, FolderDown, Trash2 } from 'lucide-react';
import { fetchAllActiveEmployeesForSelect } from '@/services/employeeService';
import { fetchSalaryStructures } from '@/services/salaryStructureService';
import { buildPayrollPreview, deletePayrollPeriod, fetchPayrollPeriods, processPayrollRun } from '@/services/payrollService';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import type { PayrollPeriod } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { translateError } from '@/utils/errorTranslator';
import { buildSlipFields, calculatePayslip, daysInPeriod, formatRupees, nextPayDate, periodLabel } from '@/utils/payslipMath';
import { bulkSavePdfSlipsToFolder } from '@/utils/pdfSlipGenerator';
import { TableSkeleton } from '@/components/common/SkeletonLoader';
import { StatusBadge } from '@/components/common/StatusBadge';

export const PayrollProcessingPage: React.FC = () => {
  const { user, can } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const now = new Date();
  const defaultPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [periodKey, setPeriodKey] = useState(defaultPeriod);
  const [payDate, setPayDate] = useState(nextPayDate(defaultPeriod));
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [paidDaysOverrides, setPaidDaysOverrides] = useState<Record<string, number>>({});
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);
  const [deletePeriodTarget, setDeletePeriodTarget] = useState<PayrollPeriod | null>(null);

  const { data: employees = [], isLoading: loadingEmps } = useQuery({
    queryKey: ['employees-select'],
    queryFn: fetchAllActiveEmployeesForSelect,
  });

  const { data: structures = [] } = useQuery({
    queryKey: ['salary-structures'],
    queryFn: fetchSalaryStructures,
  });

  const { data: periods = [] } = useQuery({
    queryKey: ['payroll-periods'],
    queryFn: fetchPayrollPeriods,
  });

  const defaultStructure = useMemo(
    () => structures.find((s) => s.is_default) ?? structures[0] ?? null,
    [structures]
  );

  const previewItems = useMemo(
    () => buildPayrollPreview(employees, periodKey, payDate, defaultStructure, paidDaysOverrides),
    [employees, periodKey, payDate, defaultStructure, paidDaysOverrides]
  );

  const selectedItems = useMemo(
    () => previewItems.filter((item) => selectedIds[item.employee.id] ?? true),
    [previewItems, selectedIds]
  );

  const summary = useMemo(() => {
    return selectedItems.reduce(
      (acc, i) => {
        acc.gross += i.grossPaise;
        acc.deductions += i.deductionsPaise;
        acc.net += i.netPaise;
        return acc;
      },
      { gross: 0, deductions: 0, net: 0 }
    );
  }, [selectedItems]);

  const runMutation = useMutation({
    mutationFn: () => processPayrollRun(periodKey, payDate, selectedItems, user?.id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['payroll-periods'] });
      queryClient.invalidateQueries({ queryKey: ['payslips'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      notify(`Payroll processed for ${periodLabel(res.period_key)} (${res.total_employees} employees).`, 'success');
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const deletePeriodMutation = useMutation({
    mutationFn: (id: string) => deletePayrollPeriod(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payroll-periods'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      notify('Payroll run record deleted.', 'success');
      setDeletePeriodTarget(null);
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const days = daysInPeriod(periodKey);

  const handleBulkSavePdfsToFolder = async () => {
    const valid = selectedItems.filter((i) => !i.error);
    if (valid.length === 0) {
      notify('No valid employee payslips selected to export.', 'warning');
      return;
    }
    try {
      setExportProgress({ done: 0, total: valid.length });
      const items = valid.map((item) => {
        const calc = calculatePayslip(item.form);
        return {
          fields: buildSlipFields(item.form, calc),
          employeeName: item.employee.full_name,
        };
      });
      const res = await bulkSavePdfSlipsToFolder(items, {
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Payroll Processing</h1>
          <p className="page-subtitle">
            Calculate monthly payroll for active employees, adjust paid days, and batch-generate payslips.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-accent"
            disabled={Boolean(exportProgress) || selectedItems.length === 0}
            onClick={handleBulkSavePdfsToFolder}
          >
            <FolderDown size={16} />
            {exportProgress
              ? `Saving ${exportProgress.done}/${exportProgress.total} PDFs...`
              : `Save All PDFs to Folder (${selectedItems.length})`}
          </button>
          {can('payslips:generate') && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={runMutation.isPending || selectedItems.length === 0}
              onClick={() => runMutation.mutate()}
            >
              <PlayCircle size={16} />
              {runMutation.isPending ? 'Processing Payroll...' : `Run Payroll (${selectedItems.length})`}
            </button>
          )}
        </div>
      </div>

      <div className="panel" style={{ marginBottom: '20px' }}>
        <div className="panel-body">
          <div className="grid-3">
            <div className="form-group">
              <label className="form-label">Payroll Month</label>
              <input
                type="month"
                className="form-control"
                value={periodKey}
                onChange={(e) => {
                  setPeriodKey(e.target.value);
                  setPayDate(nextPayDate(e.target.value));
                }}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Pay Date</label>
              <input
                type="date"
                className="form-control"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Batch Net Payable ({selectedItems.length} selected)</label>
              <div className="form-control-readonly" style={{ fontWeight: 700, color: 'var(--color-navy)' }}>
                {formatRupees(summary.net)} (Gross: {formatRupees(summary.gross)})
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginBottom: '20px' }}>
        <div className="panel-header">
          <h2>Active Employees Payroll Preview ({periodLabel(periodKey)})</h2>
          <span style={{ fontSize: '12.5px', color: 'var(--text-subtle)' }}>Calendar days: {days}</span>
        </div>
        {loadingEmps ? (
          <TableSkeleton rows={5} cols={6} />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Include</th>
                  <th>Employee</th>
                  <th>Monthly CTC</th>
                  <th>Paid Days</th>
                  <th>Gross</th>
                  <th>Deductions</th>
                  <th>Net Payable</th>
                </tr>
              </thead>
              <tbody>
                {previewItems.map((item) => {
                  const checked = selectedIds[item.employee.id] ?? true;
                  return (
                    <tr key={item.employee.id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedIds((prev) => ({ ...prev, [item.employee.id]: e.target.checked }))
                          }
                        />
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{item.employee.full_name}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>{item.employee.employee_code}</div>
                      </td>
                      <td>{formatRupees(item.employee.monthly_ctc_paise)}</td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max={days}
                          step="0.5"
                          className="form-control"
                          style={{ width: '80px', height: '32px' }}
                          value={item.paidDays}
                          onChange={(e) =>
                            setPaidDaysOverrides((prev) => ({
                              ...prev,
                              [item.employee.id]: Number(e.target.value),
                            }))
                          }
                        />
                      </td>
                      <td>{formatRupees(item.grossPaise)}</td>
                      <td>{formatRupees(item.deductionsPaise)}</td>
                      <td style={{ fontWeight: 700 }}>
                        {item.error ? <span style={{ color: 'var(--color-danger)' }}>{item.error}</span> : formatRupees(item.netPaise)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2>Recent Payroll Runs</h2>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Period</th>
                <th>Employees</th>
                <th>Total Gross</th>
                <th>Total Deductions</th>
                <th>Total Net</th>
                <th>Status</th>
                {can('payslips:delete') && <th style={{ textAlign: 'right' }}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {periods.map((p) => (
                <tr key={p.id}>
                  <td style={{ fontWeight: 600 }}>{periodLabel(p.period_key)}</td>
                  <td>{p.total_employees}</td>
                  <td>{formatRupees(p.total_gross_paise)}</td>
                  <td>{formatRupees(p.total_deductions_paise)}</td>
                  <td style={{ fontWeight: 700 }}>{formatRupees(p.total_net_paise)}</td>
                  <td>
                    <StatusBadge status={p.status} />
                    {p.status === 'completed' && (
                      <CheckCircle2 size={14} style={{ marginLeft: '6px', color: 'var(--color-success)', verticalAlign: 'middle' }} />
                    )}
                  </td>
                  {can('payslips:delete') && (
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ color: 'var(--color-danger)' }}
                        onClick={() => setDeletePeriodTarget(p)}
                        title="Delete payroll run record"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deletePeriodTarget)}
        title="Delete Payroll Run"
        message={`Delete payroll run summary for ${deletePeriodTarget ? periodLabel(deletePeriodTarget.period_key) : ''}?`}
        confirmLabel="Delete Run"
        loading={deletePeriodMutation.isPending}
        onConfirm={() => deletePeriodTarget && deletePeriodMutation.mutate(deletePeriodTarget.id)}
        onCancel={() => setDeletePeriodTarget(null)}
      />
    </div>
  );
};

