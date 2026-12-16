import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Calculator } from 'lucide-react';
import { fetchEmployeeById, fetchSalaryRevisions } from '@/services/employeeService';
import { formatRupees } from '@/utils/payslipMath';
import { KpiSkeleton } from '@/components/common/SkeletonLoader';
import { ErrorState } from '@/components/common/ErrorState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { translateError } from '@/utils/errorTranslator';

export const EmployeeDetailsPage: React.FC = () => {
  const { id = '' } = useParams();

  const { data: emp, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['employee', id],
    queryFn: () => fetchEmployeeById(id),
    enabled: Boolean(id),
  });

  const { data: revisions = [] } = useQuery({
    queryKey: ['salary-revisions', id],
    queryFn: () => fetchSalaryRevisions(id),
    enabled: Boolean(id),
  });

  if (isLoading) return <KpiSkeleton count={3} />;
  if (isError) return <ErrorState message={translateError(error)} onRetry={() => refetch()} />;
  if (!emp) return <ErrorState title="Employee not found" message="The requested employee profile does not exist." />;

  return (
    <div>
      <div className="page-header">
        <div>
          <Link to="/employees" className="btn btn-ghost btn-sm" style={{ marginBottom: '8px', paddingLeft: 0 }}>
            <ArrowLeft size={15} /> Back to Employees
          </Link>
          <h1>{emp.full_name}</h1>
          <p className="page-subtitle">
            {emp.employee_code} · {emp.departments?.name || 'No Department'} · {emp.designations?.title || 'No Designation'}
          </p>
        </div>
        <div className="page-actions">
          <StatusBadge status={emp.employment_status} />
          <Link to={`/payslip-calculator?employeeId=${emp.id}`} className="btn btn-primary">
            <Calculator size={16} /> Calculate Payslip
          </Link>
        </div>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-header"><h2>Personal &amp; Employment Details</h2></div>
          <div className="panel-body" style={{ display: 'grid', gap: '12px', fontSize: '14px' }}>
            <div className="form-pair">
              <div><div className="form-label">Employee ID</div><div>{emp.employee_code}</div></div>
              <div><div className="form-label">Date of Joining</div><div>{emp.date_of_joining}</div></div>
            </div>
            <div className="form-pair">
              <div><div className="form-label">Email</div><div>{emp.email || '—'}</div></div>
              <div><div className="form-label">Phone</div><div>{emp.phone || '—'}</div></div>
            </div>
            <div className="form-pair">
              <div><div className="form-label">Department</div><div>{emp.departments?.name || '—'}</div></div>
              <div><div className="form-label">Designation</div><div>{emp.designations?.title || '—'}</div></div>
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header"><h2>Compensation &amp; Bank Details</h2></div>
          <div className="panel-body" style={{ display: 'grid', gap: '12px', fontSize: '14px' }}>
            <div className="form-pair">
              <div><div className="form-label">Monthly CTC</div><div style={{ fontWeight: 700, fontSize: '18px' }}>{formatRupees(emp.monthly_ctc_paise)}</div></div>
              <div><div className="form-label">Salary Structure</div><div>{emp.salary_structures?.name || 'Default'}</div></div>
            </div>
            <div className="form-pair">
              <div><div className="form-label">Bank Name</div><div>{emp.bank_name || '—'}</div></div>
              <div><div className="form-label">Account Number</div><div>{emp.bank_account_number || '—'}</div></div>
            </div>
            <div className="form-pair">
              <div><div className="form-label">IFSC Code</div><div>{emp.bank_ifsc || '—'}</div></div>
              <div><div className="form-label">PAN Number</div><div>{emp.pan_number || '—'}</div></div>
            </div>
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginTop: '20px' }}>
        <div className="panel-header"><h2>Salary Revision History</h2></div>
        {revisions.length === 0 ? (
          <div className="panel-body" style={{ color: 'var(--text-muted)', fontSize: '13.5px' }}>
            No salary revisions recorded for this employee.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Effective Date</th>
                  <th>Previous CTC</th>
                  <th>New CTC</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {revisions.map((rev: { id: string; effective_date: string; previous_ctc_paise: number; new_ctc_paise: number; reason: string }) => (
                  <tr key={rev.id}>
                    <td>{rev.effective_date}</td>
                    <td>{formatRupees(rev.previous_ctc_paise)}</td>
                    <td style={{ fontWeight: 650 }}>{formatRupees(rev.new_ctc_paise)}</td>
                    <td>{rev.reason || '—'}</td>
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

