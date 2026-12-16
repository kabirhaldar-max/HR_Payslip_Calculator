import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, Download } from 'lucide-react';
import { fetchPayslips } from '@/services/payslipService';
import { fetchEmployees } from '@/services/employeeService';
import { fetchUploadHistory } from '@/services/bulkUploadService';
import { exportRowsToCsv, exportRowsToExcel } from '@/utils/exportSanitizer';
import { formatMoney, periodLabel } from '@/utils/payslipMath';
import { TableSkeleton } from '@/components/common/SkeletonLoader';
import { MonthYearFilter } from '@/components/common/MonthYearFilter';

type ReportTab = 'payroll' | 'employees' | 'uploads';

export const ReportsPage: React.FC = () => {
  const [tab, setTab] = useState<ReportTab>('payroll');
  const [payPeriod, setPayPeriod] = useState('');

  const { data: payslipData, isLoading: loadingSlips } = useQuery({
    queryKey: ['report-payslips', payPeriod],
    queryFn: () => fetchPayslips({ page: 1, pageSize: 200, payPeriod }),
    enabled: tab === 'payroll',
  });

  const { data: employeeData, isLoading: loadingEmps } = useQuery({
    queryKey: ['report-employees'],
    queryFn: () => fetchEmployees({ page: 1, pageSize: 200 }),
    enabled: tab === 'employees',
  });

  const { data: uploadData, isLoading: loadingUploads } = useQuery({
    queryKey: ['report-uploads'],
    queryFn: () => fetchUploadHistory(1, 100),
    enabled: tab === 'uploads',
  });

  const getExportRows = (): { rows: Record<string, unknown>[]; name: string } => {
    if (tab === 'payroll') {
      return {
        name: `Payroll_Report_${payPeriod || 'All'}`,
        rows: (payslipData?.rows ?? []).map((p) => ({
          Employee_ID: p.employee_code_snapshot,
          Employee_Name: p.employee_name_snapshot,
          Department: p.department_snapshot,
          Pay_Period: periodLabel(p.pay_period),
          Paid_Days: p.paid_days,
          Monthly_CTC: formatMoney(p.monthly_ctc_paise),
          Gross_Salary: formatMoney(p.gross_paise),
          Total_Deductions: formatMoney(p.total_deductions_paise),
          Net_Payable: formatMoney(p.net_payable_paise),
          Status: p.status,
        })),
      };
    }
    if (tab === 'employees') {
      return {
        name: 'Employee_Salary_Report',
        rows: (employeeData?.rows ?? []).map((e) => ({
          Employee_ID: e.employee_code,
          Full_Name: e.full_name,
          Email: e.email || '',
          Department: e.departments?.name || '',
          Designation: e.designations?.title || '',
          Date_of_Joining: e.date_of_joining,
          Status: e.employment_status,
          Monthly_CTC: formatMoney(e.monthly_ctc_paise),
        })),
      };
    }
    return {
      name: 'Bulk_Upload_Report',
      rows: (uploadData?.rows ?? []).map((u) => ({
        Session_ID: u.id,
        File_Name: u.file_name,
        Total_Rows: u.total_rows,
        Valid_Rows: u.valid_rows,
        Invalid_Rows: u.invalid_rows,
        Upload_Status: u.status,
        Insertion_Status: u.final_insertion_status,
        Created_At: u.created_at,
      })),
    };
  };

  const handleExport = (format: 'xlsx' | 'csv') => {
    const { rows, name } = getExportRows();
    if (format === 'xlsx') exportRowsToExcel(rows, tab.toUpperCase(), name);
    else exportRowsToCsv(rows, name);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Reports &amp; Exports</h1>
          <p className="page-subtitle">
            Generate payroll, employee salary, and bulk upload reports with formula-injection-safe Excel/CSV exports.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={() => handleExport('csv')}>
            <Download size={16} /> Export CSV
          </button>
          <button type="button" className="btn btn-primary" onClick={() => handleExport('xlsx')}>
            <FileSpreadsheet size={16} /> Export Excel
          </button>
        </div>
      </div>

      <div className="panel">
        <div className="tabs-bar">
          <button
            type="button"
            className={`tab-btn ${tab === 'payroll' ? 'active' : ''}`}
            onClick={() => setTab('payroll')}
          >
            Monthly Payroll Report
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'employees' ? 'active' : ''}`}
            onClick={() => setTab('employees')}
          >
            Employee Salary Report
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'uploads' ? 'active' : ''}`}
            onClick={() => setTab('uploads')}
          >
            Bulk Upload Report
          </button>
        </div>

        {tab === 'payroll' && (
          <div className="table-toolbar">
            <div className="table-filters">
              <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>Filter Period:</span>
              <MonthYearFilter value={payPeriod} onChange={setPayPeriod} />
            </div>
          </div>
        )}

        {tab === 'payroll' &&
          (loadingSlips ? (
            <TableSkeleton rows={5} cols={6} />
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Period</th>
                    <th>Gross (₹)</th>
                    <th>Deductions (₹)</th>
                    <th>Net Payable (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {(payslipData?.rows ?? []).map((p) => (
                    <tr key={p.id}>
                      <td>{p.employee_name_snapshot} ({p.employee_code_snapshot})</td>
                      <td>{p.department_snapshot || '—'}</td>
                      <td>{periodLabel(p.pay_period)}</td>
                      <td>{formatMoney(p.gross_paise)}</td>
                      <td>{formatMoney(p.total_deductions_paise)}</td>
                      <td style={{ fontWeight: 700 }}>{formatMoney(p.net_payable_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

        {tab === 'employees' &&
          (loadingEmps ? (
            <TableSkeleton rows={5} cols={5} />
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Name</th>
                    <th>Department</th>
                    <th>Joining Date</th>
                    <th>Monthly CTC (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {(employeeData?.rows ?? []).map((e) => (
                    <tr key={e.id}>
                      <td>{e.employee_code}</td>
                      <td>{e.full_name}</td>
                      <td>{e.departments?.name || '—'}</td>
                      <td>{e.date_of_joining}</td>
                      <td style={{ fontWeight: 650 }}>{formatMoney(e.monthly_ctc_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

        {tab === 'uploads' &&
          (loadingUploads ? (
            <TableSkeleton rows={5} cols={5} />
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>File</th>
                    <th>Total Rows</th>
                    <th>Valid / Invalid</th>
                    <th>Status</th>
                    <th>Insertion</th>
                  </tr>
                </thead>
                <tbody>
                  {(uploadData?.rows ?? []).map((u) => (
                    <tr key={u.id}>
                      <td>{u.file_name}</td>
                      <td>{u.total_rows}</td>
                      <td>{u.valid_rows} / {u.invalid_rows}</td>
                      <td>{u.status}</td>
                      <td>{u.final_insertion_status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </div>
    </div>
  );
};

