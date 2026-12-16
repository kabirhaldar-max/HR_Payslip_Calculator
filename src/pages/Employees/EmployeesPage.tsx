import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, Search, Eye, Edit2, Trash2, UploadCloud, ArrowUpDown } from 'lucide-react';
import {
  deleteEmployee,
  deleteEmployeesBulk,
  fetchDepartments,
  fetchDesignations,
  fetchEmployees,
  getNextAvailableEmployeeCode,
  upsertEmployee,
  type EmployeeListParams,
  type UpsertEmployeeInput,
} from '@/services/employeeService';
import { fetchSalaryStructures } from '@/services/salaryStructureService';
import { useDebounce } from '@/hooks/useDebounce';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { translateError } from '@/utils/errorTranslator';
import { formatRupees } from '@/utils/payslipMath';
import { Pagination } from '@/components/common/Pagination';
import { TableSkeleton } from '@/components/common/SkeletonLoader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Modal } from '@/components/common/Modal';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import type { Employee, EmploymentStatus } from '@/types';

const EMPTY_FORM: UpsertEmployeeInput = {
  employee_code: '',
  full_name: '',
  email: '',
  phone: '',
  department_id: '',
  designation_id: '',
  salary_structure_id: '',
  date_of_joining: new Date().toISOString().slice(0, 10),
  employment_status: 'active',
  monthly_ctc_paise: 2500000,
  bank_name: '',
  bank_account_number: '',
  bank_ifsc: '',
  pan_number: '',
};

export const EmployeesPage: React.FC = () => {
  const { user, can } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [departmentId, setDepartmentId] = useState('');
  const [status, setStatus] = useState('');
  const [sortBy, setSortBy] = useState<EmployeeListParams['sortBy']>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<UpsertEmployeeInput>(EMPTY_FORM);
  const [salaryInput, setSalaryInput] = useState('25000');
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['employees', page, pageSize, debouncedSearch, departmentId, status, sortBy, sortDir],
    queryFn: () =>
      fetchEmployees({
        page,
        pageSize,
        search: debouncedSearch,
        departmentId,
        status,
        sortBy,
        sortDir,
      }),
  });

  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: fetchDepartments });
  const { data: designations = [] } = useQuery({ queryKey: ['designations'], queryFn: fetchDesignations });
  const { data: structures = [] } = useQuery({ queryKey: ['salary-structures'], queryFn: fetchSalaryStructures });

  const saveMutation = useMutation({
    mutationFn: (payload: UpsertEmployeeInput) => upsertEmployee(payload, user?.id),
    onSuccess: (_saved, vars) => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      notify(vars.id ? 'Employee updated successfully.' : 'Employee created successfully.', 'success');
      setModalOpen(false);
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteEmployee(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      notify('Employee deleted.', 'success');
      setDeleteTarget(null);
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => deleteEmployeesBulk(ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      notify(`Deleted ${selectedIds.length} employee(s).`, 'success');
      setSelectedIds([]);
      setBulkDeleteOpen(false);
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const openCreate = async () => {
    setForm(EMPTY_FORM);
    setSalaryInput('25000');
    setModalOpen(true);
    try {
      const nextCode = await getNextAvailableEmployeeCode();
      setForm((prev) => (prev.id || prev.employee_code ? prev : { ...prev, employee_code: nextCode }));
    } catch {
      // Ignore if offline/unconfigured
    }
  };

  const openEdit = (emp: Employee) => {
    setForm({
      id: emp.id,
      employee_code: emp.employee_code,
      full_name: emp.full_name,
      email: emp.email ?? '',
      phone: emp.phone ?? '',
      department_id: emp.department_id ?? '',
      designation_id: emp.designation_id ?? '',
      salary_structure_id: emp.salary_structure_id ?? '',
      date_of_joining: emp.date_of_joining,
      employment_status: emp.employment_status,
      monthly_ctc_paise: emp.monthly_ctc_paise,
      bank_name: emp.bank_name ?? '',
      bank_account_number: emp.bank_account_number ?? '',
      bank_ifsc: emp.bank_ifsc ?? '',
      pan_number: emp.pan_number ?? '',
    });
    setSalaryInput((emp.monthly_ctc_paise / 100).toFixed(2));
    setModalOpen(true);
  };

  const handleSort = (col: NonNullable<EmployeeListParams['sortBy']>) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
    setPage(1);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedCtc = Math.round(Number(salaryInput || 0) * 100);
    if (!Number.isFinite(parsedCtc) || parsedCtc < 0) {
      notify('Please enter a valid non-negative Monthly CTC.', 'error');
      return;
    }
    saveMutation.mutate({ ...form, monthly_ctc_paise: parsedCtc });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Employee Management</h1>
          <p className="page-subtitle">
            Manage employee profiles, departments, designations, salary structures, and bank details.
          </p>
        </div>
        <div className="page-actions">
          {can('employees:delete') && selectedIds.length > 0 && (
            <button type="button" className="btn btn-danger" onClick={() => setBulkDeleteOpen(true)}>
              <Trash2 size={16} /> Delete Selected ({selectedIds.length})
            </button>
          )}
          {can('bulk_upload:run') && (
            <Link to="/bulk-upload" className="btn btn-secondary">
              <UploadCloud size={16} /> Bulk Upload
            </Link>
          )}
          {can('employees:write') && (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={16} /> Add Employee
            </button>
          )}
        </div>
      </div>

      <div className="panel">
        <div className="table-toolbar">
          <div className="table-filters">
            <div style={{ position: 'relative', width: '260px' }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-subtle)' }}
              />
              <input
                className="form-control"
                style={{ paddingLeft: '32px' }}
                placeholder="Search name, ID, or email..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <select
              className="form-control"
              style={{ width: '180px' }}
              value={departmentId}
              onChange={(e) => {
                setDepartmentId(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by department"
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>

            <select
              className="form-control"
              style={{ width: '150px' }}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by status"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="on_leave">On Leave</option>
              <option value="terminated">Terminated</option>
            </select>
          </div>
        </div>

        {isError ? (
          <ErrorState message={translateError(error)} onRetry={() => refetch()} />
        ) : isLoading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : !data || data.rows.length === 0 ? (
          <EmptyState
            title="No employees found"
            description="Add an employee manually or use Bulk Employee Upload to import your workforce."
            action={
              can('employees:write') && (
                <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
                  <Plus size={15} /> Add Employee
                </button>
              )
            }
          />
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {can('employees:delete') && (
                      <th style={{ width: '36px' }}>
                        <input
                          type="checkbox"
                          aria-label="Select all employees"
                          checked={data.rows.length > 0 && selectedIds.length === data.rows.length}
                          onChange={(e) =>
                            setSelectedIds(e.target.checked ? data.rows.map((r) => r.id) : [])
                          }
                        />
                      </th>
                    )}
                    <th className="sortable" onClick={() => handleSort('employee_code')}>
                      Employee ID <ArrowUpDown size={12} style={{ verticalAlign: 'middle' }} />
                    </th>
                    <th className="sortable" onClick={() => handleSort('full_name')}>
                      Name <ArrowUpDown size={12} style={{ verticalAlign: 'middle' }} />
                    </th>
                    <th>Department &amp; Role</th>
                    <th className="sortable" onClick={() => handleSort('date_of_joining')}>
                      Joining Date <ArrowUpDown size={12} style={{ verticalAlign: 'middle' }} />
                    </th>
                    <th className="sortable" onClick={() => handleSort('monthly_ctc_paise')}>
                      Monthly CTC <ArrowUpDown size={12} style={{ verticalAlign: 'middle' }} />
                    </th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((emp) => (
                    <tr key={emp.id}>
                      {can('employees:delete') && (
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Select ${emp.full_name}`}
                            checked={selectedIds.includes(emp.id)}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked ? [...prev, emp.id] : prev.filter((x) => x !== emp.id)
                              )
                            }
                          />
                        </td>
                      )}
                      <td style={{ fontWeight: 600 }}>{emp.employee_code}</td>
                      <td>
                        <Link to={`/employees/${emp.id}`} style={{ fontWeight: 600 }}>
                          {emp.full_name}
                        </Link>
                        {emp.email && <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>{emp.email}</div>}
                      </td>
                      <td>
                        <div>{emp.departments?.name || '—'}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
                          {emp.designations?.title || ''}
                        </div>
                      </td>
                      <td>{emp.date_of_joining}</td>
                      <td style={{ fontWeight: 600 }}>{formatRupees(emp.monthly_ctc_paise)}</td>
                      <td><StatusBadge status={emp.employment_status} /></td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <Link to={`/employees/${emp.id}`} className="btn btn-ghost btn-sm" title="View details">
                          <Eye size={15} />
                        </Link>
                        {can('employees:write') && (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(emp)} title="Edit">
                            <Edit2 size={15} />
                          </button>
                        )}
                        {can('employees:delete') && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--color-danger)' }}
                            onClick={() => setDeleteTarget(emp)}
                            title="Delete"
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
        open={modalOpen}
        title={form.id ? 'Edit Employee' : 'Add New Employee'}
        onClose={() => setModalOpen(false)}
        size="lg"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="empForm" className="btn btn-primary" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Employee'}
            </button>
          </>
        }
      >
        <form id="empForm" onSubmit={handleSave} style={{ display: 'grid', gap: '14px' }}>
          <div className="form-pair">
            <div className="form-group">
              <label className="form-label">Employee ID *</label>
              <input
                className="form-control"
                required
                value={form.employee_code}
                onChange={(e) => setForm({ ...form, employee_code: e.target.value })}
                placeholder="PMI101"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Full Name *</label>
              <input
                className="form-control"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Harshita Mehrotra"
              />
            </div>
          </div>

          <div className="form-pair">
            <div className="form-group">
              <label className="form-label">Email</label>
              <input
                type="email"
                className="form-control"
                value={form.email ?? ''}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="name@pmisolutions.in"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Phone Number</label>
              <input
                className="form-control"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98200 00000"
              />
            </div>
          </div>

          <div className="form-pair">
            <div className="form-group">
              <label className="form-label">Department</label>
              <select
                className="form-control"
                value={form.department_id ?? ''}
                onChange={(e) => setForm({ ...form, department_id: e.target.value })}
              >
                <option value="">Select department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Designation</label>
              <select
                className="form-control"
                value={form.designation_id ?? ''}
                onChange={(e) => setForm({ ...form, designation_id: e.target.value })}
              >
                <option value="">Select designation</option>
                {designations.map((dg) => (
                  <option key={dg.id} value={dg.id}>{dg.title}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-pair">
            <div className="form-group">
              <label className="form-label">Date of Joining *</label>
              <input
                type="date"
                className="form-control"
                required
                value={form.date_of_joining}
                onChange={(e) => setForm({ ...form, date_of_joining: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Employment Status</label>
              <select
                className="form-control"
                value={form.employment_status}
                onChange={(e) => setForm({ ...form, employment_status: e.target.value as EmploymentStatus })}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="on_leave">On Leave</option>
                <option value="terminated">Terminated</option>
              </select>
            </div>
          </div>

          <div className="form-pair">
            <div className="form-group">
              <label className="form-label">Monthly CTC / Base Salary (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="form-control"
                required
                value={salaryInput}
                onChange={(e) => setSalaryInput(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Salary Structure</label>
              <select
                className="form-control"
                value={form.salary_structure_id ?? ''}
                onChange={(e) => setForm({ ...form, salary_structure_id: e.target.value })}
              >
                <option value="">Use Default Structure</option>
                {structures.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-pair">
            <div className="form-group">
              <label className="form-label">Bank Name</label>
              <input
                className="form-control"
                value={form.bank_name}
                onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
                placeholder="HDFC Bank"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Account Number</label>
              <input
                className="form-control"
                value={form.bank_account_number}
                onChange={(e) => setForm({ ...form, bank_account_number: e.target.value })}
              />
            </div>
          </div>

          <div className="form-pair">
            <div className="form-group">
              <label className="form-label">IFSC Code</label>
              <input
                className="form-control"
                value={form.bank_ifsc}
                onChange={(e) => setForm({ ...form, bank_ifsc: e.target.value })}
                placeholder="HDFC0000123"
              />
            </div>
            <div className="form-group">
              <label className="form-label">PAN Number</label>
              <input
                className="form-control"
                value={form.pan_number}
                onChange={(e) => setForm({ ...form, pan_number: e.target.value })}
                placeholder="ABCDE1234F"
              />
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Employee"
        message={`Are you sure you want to permanently delete ${deleteTarget?.full_name} (${deleteTarget?.employee_code})?`}
        confirmLabel="Delete Employee"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        title="Delete Selected Employees"
        message={`Are you sure you want to permanently delete ${selectedIds.length} selected employee(s)?`}
        confirmLabel={`Delete ${selectedIds.length} Employees`}
        loading={bulkDeleteMutation.isPending}
        onConfirm={() => bulkDeleteMutation.mutate(selectedIds)}
        onCancel={() => setBulkDeleteOpen(false)}
      />
    </div>
  );
};

