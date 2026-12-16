import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Plus } from 'lucide-react';
import {
  createDepartment,
  fetchCompanySettings,
  fetchUserProfiles,
  updateCompanySettings,
  updateUserRole,
} from '@/services/settingsService';
import { fetchDepartments } from '@/services/employeeService';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { translateError } from '@/utils/errorTranslator';
import { generateUniqueDeptCode } from '@/utils/codeGenerator';
import type { CompanySettings, UserRole } from '@/types';

export const SettingsPage: React.FC = () => {
  const { user, can } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const { data: settings } = useQuery({ queryKey: ['company-settings'], queryFn: fetchCompanySettings });
  const { data: profiles = [] } = useQuery({
    queryKey: ['user-profiles'],
    queryFn: fetchUserProfiles,
    enabled: can('users:manage'),
  });
  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: fetchDepartments });

  const [form, setForm] = useState<Partial<CompanySettings>>({
    company_name: 'PMI Solutions',
    division_name: 'Human resources',
    address: '6th floor, S 11, Solitaire Corporate Park, Chakala, Andheri (East), Mumbai 400093.',
    default_pay_day: 5,
    payslip_footer: 'This is a system-generated payslip and does not require a signature.',
  });

  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptCodeManual, setDeptCodeManual] = useState(false);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  const saveSettingsMutation = useMutation({
    mutationFn: () => updateCompanySettings(form, user?.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['company-settings'] });
      notify('Company settings saved.', 'success');
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const roleMutation = useMutation({
    mutationFn: ({ id, role, isActive }: { id: string; role: UserRole; isActive: boolean }) =>
      updateUserRole(id, role, isActive),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user-profiles'] });
      notify('User role updated.', 'success');
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const deptMutation = useMutation({
    mutationFn: () => createDepartment(deptName, deptCode),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['departments'] });
      setDeptName('');
      setDeptCode('');
      setDeptCodeManual(false);
      notify('Department created.', 'success');
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Settings &amp; Administration</h1>
          <p className="page-subtitle">Manage company details, payslip template defaults, departments, and user roles.</p>
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: '20px' }}>
        <div className="panel">
          <div className="panel-header"><h2>Company &amp; Payslip Settings</h2></div>
          <div className="panel-body" style={{ display: 'grid', gap: '14px' }}>
            <div className="form-pair">
              <div className="form-group">
                <label className="form-label">Company Name</label>
                <input
                  className="form-control"
                  value={form.company_name ?? ''}
                  onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Division</label>
                <input
                  className="form-control"
                  value={form.division_name ?? ''}
                  onChange={(e) => setForm({ ...form, division_name: e.target.value })}
                />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Registered Address</label>
              <textarea
                className="form-control"
                value={form.address ?? ''}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div className="form-pair">
              <div className="form-group">
                <label className="form-label">Default Pay Day (1–28)</label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  className="form-control"
                  value={form.default_pay_day ?? 5}
                  onChange={(e) => setForm({ ...form, default_pay_day: Number(e.target.value) })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Payslip Footer</label>
                <input
                  className="form-control"
                  value={form.payslip_footer ?? ''}
                  onChange={(e) => setForm({ ...form, payslip_footer: e.target.value })}
                />
              </div>
            </div>
            {can('settings:manage') && (
              <div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saveSettingsMutation.isPending}
                  onClick={() => saveSettingsMutation.mutate()}
                >
                  <Save size={15} /> {saveSettingsMutation.isPending ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header"><h2>Departments</h2></div>
          <div className="panel-body">
            {can('settings:manage') && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (deptName && deptCode) deptMutation.mutate();
                }}
                style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}
              >
                <input
                  className="form-control"
                  placeholder="Department name"
                  value={deptName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDeptName(val);
                    if (!deptCodeManual) {
                      setDeptCode(generateUniqueDeptCode(val, departments.map((d) => d.code)));
                    }
                  }}
                  required
                />
                <input
                  className="form-control"
                  style={{ width: '110px' }}
                  placeholder="Code"
                  value={deptCode}
                  onChange={(e) => {
                    setDeptCodeManual(true);
                    setDeptCode(e.target.value.toUpperCase());
                  }}
                  required
                />
                <button type="submit" className="btn btn-primary" disabled={deptMutation.isPending}>
                  <Plus size={15} /> Add
                </button>
              </form>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {departments.map((d) => (
                <span key={d.id} className="badge badge-neutral" style={{ padding: '6px 12px', fontSize: '12.5px' }}>
                  {d.name} ({d.code})
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {can('users:manage') && (
        <div className="panel">
          <div className="panel-header"><h2>User &amp; Role Management</h2></div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Active</th>
                </tr>
              </thead>
              <tbody>
                {profiles.map((p) => (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 600 }}>{p.full_name || '—'}</td>
                    <td>{p.email}</td>
                    <td>
                      <select
                        className="form-control"
                        style={{ width: '180px', height: '32px', padding: '2px 6px' }}
                        value={p.role}
                        onChange={(e) =>
                          roleMutation.mutate({
                            id: p.id,
                            role: e.target.value as UserRole,
                            isActive: p.is_active,
                          })
                        }
                      >
                        <option value="super_admin">Super Admin</option>
                        <option value="hr_admin">HR Admin</option>
                        <option value="payroll_manager">Payroll Manager</option>
                        <option value="hr_executive">HR Executive</option>
                        <option value="viewer">Viewer</option>
                      </select>
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        checked={p.is_active}
                        onChange={(e) =>
                          roleMutation.mutate({
                            id: p.id,
                            role: p.role,
                            isActive: e.target.checked,
                          })
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

