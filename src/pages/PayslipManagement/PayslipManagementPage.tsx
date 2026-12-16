import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Search, Eye, Download, Printer, Calculator, FolderDown, Trash2, FileText } from 'lucide-react';
import { deletePayslip, deletePayslipsBulk, fetchPayslips, updatePayslipStatus } from '@/services/payslipService';
import { fetchDepartments } from '@/services/employeeService';
import { useDebounce } from '@/hooks/useDebounce';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { translateError } from '@/utils/errorTranslator';
import { formatMoney, formatRupees, MONTHS, periodLabel, wordsForNumber, type SlipFields } from '@/utils/payslipMath';
import { downloadPayslipWord } from '@/utils/wordDocGenerator';
import { bulkSavePdfSlipsToFolder, downloadSinglePdfSlip } from '@/utils/pdfSlipGenerator';
import { Pagination } from '@/components/common/Pagination';
import { TableSkeleton } from '@/components/common/SkeletonLoader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Modal } from '@/components/common/Modal';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { MonthYearFilter } from '@/components/common/MonthYearFilter';
import { PayslipSheet } from '@/components/payslip/PayslipSheet';
import type { PayslipRecord } from '@/types';

function recordToSlipFields(r: PayslipRecord): SlipFields {
  const [year, monthNum] = r.pay_period.split('-');
  const month = MONTHS[Number(monthNum) - 1] || '';
  const [jy, jm, jd] = r.date_of_joining_snapshot.split('-');
  const [py, pm, pd] = r.pay_date.split('-');
  const wholeWords = wordsForNumber(Math.floor(r.net_payable_paise / 100));
  const currencyWords = r.amount_in_words.slice(wholeWords.length + 1, -'Only.'.length);

  const findEarn = (code: string) =>
    formatMoney(r.payslip_earnings?.find((e) => e.code === code)?.amount_paise ?? 0);
  const findDed = (code: string) =>
    formatMoney(r.payslip_deductions?.find((d) => d.code === code)?.amount_paise ?? 0);

  return {
    employee: r.employee_name_snapshot,
    employeeId: r.employee_code_snapshot,
    joining: jd ? `${jd} ${MONTHS[Number(jm) - 1]} ${jy}` : '—',
    payDate: pd ? `${pd}-${pm}-${py}` : '—',
    year,
    month,
    period: `${month} ${year}`,
    paidDays: String(r.paid_days),
    unpaidDays: String(r.unpaid_days),
    words: r.amount_in_words,
    wholeWords,
    currencyWords,
    salary: formatMoney(r.monthly_ctc_paise),
    gross: formatMoney(r.gross_paise),
    deductions: formatMoney(r.total_deductions_paise),
    net: formatMoney(r.net_payable_paise),
    basic: findEarn('basic'),
    hra: findEarn('hra'),
    incentive: findEarn('incentive'),
    special: findEarn('special'),
    crgc: findDed('crgc'),
    tds: findDed('tds'),
    leave: findDed('leave'),
    auditor: findDed('auditor'),
  };
}

export const PayslipManagementPage: React.FC = () => {
  const { can } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [payPeriod, setPayPeriod] = useState('');
  const [department, setDepartment] = useState('');
  const [status, setStatus] = useState('');
  const [viewingSlip, setViewingSlip] = useState<PayslipRecord | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<PayslipRecord | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['payslips', page, pageSize, debouncedSearch, payPeriod, department, status],
    queryFn: () =>
      fetchPayslips({ page, pageSize, search: debouncedSearch, payPeriod, department, status }),
  });

  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: fetchDepartments });

  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: PayslipRecord['status'] }) =>
      updatePayslipStatus(id, nextStatus),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payslips'] });
      notify('Payslip status updated.', 'success');
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePayslip(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payslips'] });
      queryClient.invalidateQueries({ queryKey: ['payroll-periods'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      notify('Payslip deleted.', 'success');
      setDeleteTarget(null);
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => deletePayslipsBulk(ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payslips'] });
      queryClient.invalidateQueries({ queryKey: ['payroll-periods'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      notify(`Deleted ${selectedIds.length} payslip(s).`, 'success');
      setSelectedIds([]);
      setBulkDeleteOpen(false);
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const handleBulkExportToFolder = async () => {
    const rows = data?.rows ?? [];
    const targetRows = selectedIds.length > 0 ? rows.filter((r) => selectedIds.includes(r.id)) : rows;
    if (targetRows.length === 0) {
      notify('No payslips available to export.', 'warning');
      return;
    }

    try {
      setExportProgress({ done: 0, total: targetRows.length });
      const items = targetRows.map((r) => ({
        fields: recordToSlipFields(r),
        employeeName: r.employee_name_snapshot,
      }));
      const res = await bulkSavePdfSlipsToFolder(items, {
        onProgress: (done, total) => setExportProgress({ done, total }),
      });
      notify(
        `Saved ${res.savedCount} individual PDF payslip(s) to "${res.folderName}".`,
        'success'
      );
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
      <div className="page-header no-print">
        <div>
          <h1>Payslip Management</h1>
          <p className="page-subtitle">
            Search, preview, download Word slips, and track generated payslips across payroll cycles.
          </p>
        </div>
        <div className="page-actions">
          {can('payslips:delete') && selectedIds.length > 0 && (
            <button type="button" className="btn btn-danger" onClick={() => setBulkDeleteOpen(true)}>
              <Trash2 size={16} /> Delete Selected ({selectedIds.length})
            </button>
          )}
          <button
            type="button"
            className="btn btn-accent"
            disabled={Boolean(exportProgress) || !data?.rows.length}
            onClick={handleBulkExportToFolder}
          >
            <FolderDown size={16} />
            {exportProgress
              ? `Saving ${exportProgress.done}/${exportProgress.total} PDFs...`
              : selectedIds.length > 0
              ? `Save ${selectedIds.length} PDFs to Folder`
              : 'Save All PDFs to Folder'}
          </button>
          <Link to="/payslip-calculator" className="btn btn-primary">
            <Calculator size={16} /> Open Calculator
          </Link>
        </div>
      </div>

      <div className="panel no-print">
        <div className="table-toolbar">
          <div className="table-filters">
            <div style={{ position: 'relative', width: '250px' }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-subtle)' }}
              />
              <input
                className="form-control"
                style={{ paddingLeft: '32px' }}
                placeholder="Search employee name or ID..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <MonthYearFilter
              value={payPeriod}
              onChange={(next) => {
                setPayPeriod(next);
                setPage(1);
              }}
            />

            <select
              className="form-control"
              style={{ width: '175px' }}
              value={department}
              onChange={(e) => {
                setDepartment(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.name}>{d.name}</option>
              ))}
            </select>

            <select
              className="form-control"
              style={{ width: '140px' }}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option value="generated">Generated</option>
              <option value="paid">Paid</option>
              <option value="draft">Draft</option>
              <option value="void">Void</option>
            </select>
          </div>
        </div>

        {isError ? (
          <ErrorState message={translateError(error)} onRetry={() => refetch()} />
        ) : isLoading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : !data || data.rows.length === 0 ? (
          <EmptyState
            title="No payslips found"
            description="Generate payslips using the Payslip Calculator or Payroll Processing module."
          />
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: '36px' }}>
                      <input
                        type="checkbox"
                        aria-label="Select all payslips"
                        checked={data.rows.length > 0 && selectedIds.length === data.rows.length}
                        onChange={(e) =>
                          setSelectedIds(e.target.checked ? data.rows.map((r) => r.id) : [])
                        }
                      />
                    </th>
                    <th>Employee</th>
                    <th>Period</th>
                    <th>Paid / LOP Days</th>
                    <th>Gross</th>
                    <th>Deductions</th>
                    <th>Net Payable</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((slip) => (
                    <tr key={slip.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${slip.employee_name_snapshot}`}
                          checked={selectedIds.includes(slip.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, slip.id] : prev.filter((x) => x !== slip.id)
                            )
                          }
                        />
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{slip.employee_name_snapshot}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
                          {slip.employee_code_snapshot} {slip.department_snapshot ? `· ${slip.department_snapshot}` : ''}
                        </div>
                      </td>
                      <td>{periodLabel(slip.pay_period)}</td>
                      <td>{slip.paid_days} / {slip.unpaid_days}</td>
                      <td>{formatRupees(slip.gross_paise)}</td>
                      <td>{formatRupees(slip.total_deductions_paise)}</td>
                      <td style={{ fontWeight: 700 }}>{formatRupees(slip.net_payable_paise)}</td>
                      <td>
                        {can('payslips:modify') ? (
                          <select
                            className="form-control"
                            style={{ width: '115px', height: '30px', padding: '2px 6px', fontSize: '12px' }}
                            value={slip.status}
                            onChange={(e) =>
                              statusMutation.mutate({
                                id: slip.id,
                                nextStatus: e.target.value as PayslipRecord['status'],
                              })
                            }
                          >
                            <option value="generated">generated</option>
                            <option value="paid">paid</option>
                            <option value="draft">draft</option>
                            <option value="void">void</option>
                          </select>
                        ) : (
                          <StatusBadge status={slip.status} />
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewingSlip(slip)} title="Preview">
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => downloadSinglePdfSlip(recordToSlipFields(slip), slip.employee_name_snapshot)}
                          title="Download PDF"
                        >
                          <FileText size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => downloadPayslipWord(recordToSlipFields(slip), slip.employee_code_snapshot)}
                          title="Download Word"
                        >
                          <Download size={15} />
                        </button>
                        {can('payslips:delete') && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--color-danger)' }}
                            onClick={() => setDeleteTarget(slip)}
                            title="Delete payslip"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              pageSize={pageSize}
              totalCount={data.totalCount}
              onPageChange={setPage}
              onPageSizeChange={(s) => {
                setPageSize(s);
                setPage(1);
              }}
            />
          </>
        )}
      </div>

      <Modal
        open={Boolean(viewingSlip)}
        title={viewingSlip ? `Payslip · ${viewingSlip.employee_name_snapshot}` : 'Payslip'}
        onClose={() => setViewingSlip(null)}
        size="lg"
        footer={
          viewingSlip && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                <Printer size={15} /> Print
              </button>
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => downloadSinglePdfSlip(recordToSlipFields(viewingSlip), viewingSlip.employee_name_snapshot)}
              >
                <FileText size={15} /> Download PDF
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => downloadPayslipWord(recordToSlipFields(viewingSlip), viewingSlip.employee_code_snapshot)}
              >
                <Download size={15} /> Download Word
              </button>
            </>
          )
        }
      >
        {viewingSlip && <PayslipSheet fields={recordToSlipFields(viewingSlip)} />}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Payslip"
        message={`Permanently delete payslip for ${deleteTarget?.employee_name_snapshot} (${deleteTarget?.pay_period})?`}
        confirmLabel="Delete Payslip"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        title="Delete Selected Payslips"
        message={`Are you sure you want to permanently delete ${selectedIds.length} selected payslip(s)?`}
        confirmLabel={`Delete ${selectedIds.length} Payslips`}
        loading={bulkDeleteMutation.isPending}
        onConfirm={() => bulkDeleteMutation.mutate(selectedIds)}
        onCancel={() => setBulkDeleteOpen(false)}
      />
    </div>
  );
};

