import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit2, Trash2, CheckCircle2 } from 'lucide-react';
import {
  deleteSalaryStructure,
  fetchSalaryStructures,
  upsertSalaryStructure,
  type UpsertSalaryStructureInput,
} from '@/services/salaryStructureService';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { translateError } from '@/utils/errorTranslator';
import { TableSkeleton } from '@/components/common/SkeletonLoader';
import { Modal } from '@/components/common/Modal';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import type { DeductionMode, SalaryStructure } from '@/types';

const DEFAULT_INPUT: UpsertSalaryStructureInput = {
  name: '',
  description: '',
  basic_pct: 50,
  hra_pct: 25,
  incentive_pct: 10,
  special_pct: 15,
  crgc_value: 5,
  crgc_mode: 'rate',
  tds_value: 0,
  tds_mode: 'rate',
  leave_value: 0,
  leave_mode: 'fixed',
  auditor_value: 0,
  auditor_mode: 'fixed',
  is_default: false,
};

export const SalaryStructuresPage: React.FC = () => {
  const { can } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<UpsertSalaryStructureInput>(DEFAULT_INPUT);
  const [deleteTarget, setDeleteTarget] = useState<SalaryStructure | null>(null);

  const { data: structures = [], isLoading } = useQuery({
    queryKey: ['salary-structures'],
    queryFn: fetchSalaryStructures,
  });

  const saveMutation = useMutation({
    mutationFn: upsertSalaryStructure,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['salary-structures'] });
      notify('Salary structure saved.', 'success');
      setModalOpen(false);
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteSalaryStructure,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['salary-structures'] });
      notify('Salary structure deleted.', 'success');
      setDeleteTarget(null);
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const earningsTotal =
    Number(form.basic_pct) + Number(form.hra_pct) + Number(form.incentive_pct) + Number(form.special_pct);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (Math.abs(earningsTotal - 100) > 0.01) {
      notify(`Earnings percentages must total 100% (currently ${earningsTotal}%).`, 'error');
      return;
    }
    saveMutation.mutate(form);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Salary Structures</h1>
          <p className="page-subtitle">
            Configure reusable earnings splits (100% total) and default deduction rules.
          </p>
        </div>
        {can('salary:manage') && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setForm(DEFAULT_INPUT);
              setModalOpen(true);
            }}
          >
            <Plus size={16} /> New Structure
          </button>
        )}
      </div>

      <div className="panel">
        {isLoading ? (
          <TableSkeleton rows={4} cols={6} />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Structure Name</th>
                  <th>Earnings Split (B / H / I / S)</th>
                  <th>CRGC</th>
                  <th>TDS</th>
                  <th>Default</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {structures.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{s.name}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>{s.description}</div>
                    </td>
                    <td>{`${s.basic_pct}% / ${s.hra_pct}% / ${s.incentive_pct}% / ${s.special_pct}%`}</td>
                    <td>{s.crgc_mode === 'rate' ? `${s.crgc_value}%` : `₹${s.crgc_value}`}</td>
                    <td>{s.tds_mode === 'rate' ? `${s.tds_value}%` : `₹${s.tds_value}`}</td>
                    <td>
                      {s.is_default && (
                        <span className="badge badge-success">
                          <CheckCircle2 size={12} /> Default
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {can('salary:manage') && (
                        <>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              setForm(s);
                              setModalOpen(true);
                            }}
                          >
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--color-danger)' }}
                            onClick={() => setDeleteTarget(s)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        title={form.id ? 'Edit Salary Structure' : 'Create Salary Structure'}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" form="structForm" className="btn btn-primary" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Structure'}
            </button>
          </>
        }
      >
        <form id="structForm" onSubmit={handleSubmit} style={{ display: 'grid', gap: '14px' }}>
          <div className="form-group">
            <label className="form-label">Structure Name *</label>
            <input
              className="form-control"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Description</label>
            <input
              className="form-control"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3>Earnings Split</h3>
            <span style={{ fontSize: '12.5px', fontWeight: 650, color: Math.abs(earningsTotal - 100) < 0.01 ? '#225c56' : 'var(--color-danger)' }}>
              {earningsTotal}% of 100%
            </span>
          </div>
          <div className="form-pair">
            <div className="form-group">
              <label className="form-label">Basic (%)</label>
              <input type="number" step="0.01" className="form-control" value={form.basic_pct} onChange={(e) => setForm({ ...form, basic_pct: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">HRA (%)</label>
              <input type="number" step="0.01" className="form-control" value={form.hra_pct} onChange={(e) => setForm({ ...form, hra_pct: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">Incentive (%)</label>
              <input type="number" step="0.01" className="form-control" value={form.incentive_pct} onChange={(e) => setForm({ ...form, incentive_pct: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">Special Allowance (%)</label>
              <input type="number" step="0.01" className="form-control" value={form.special_pct} onChange={(e) => setForm({ ...form, special_pct: Number(e.target.value) })} />
            </div>
          </div>

          <h3>Default Deductions</h3>
          {(['crgc', 'tds', 'leave', 'auditor'] as const).map((key) => (
            <div key={key} className="payslip-rate-line">
              <label style={{ textTransform: 'uppercase' }}>{key}</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="form-control"
                value={form[`${key}_value`]}
                onChange={(e) => setForm({ ...form, [`${key}_value`]: Number(e.target.value) })}
              />
              <select
                className="form-control"
                value={form[`${key}_mode`]}
                onChange={(e) => setForm({ ...form, [`${key}_mode`]: e.target.value as DeductionMode })}
              >
                <option value="rate">%</option>
                <option value="fixed">₹</option>
              </select>
            </div>
          ))}

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', marginTop: '6px' }}>
            <input
              type="checkbox"
              checked={form.is_default}
              onChange={(e) => setForm({ ...form, is_default: e.target.checked })}
            />
            Set as default salary structure
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Salary Structure"
        message={`Delete "${deleteTarget?.name}"? Employees using it will fall back to the default structure.`}
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

