import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams, Link } from 'react-router-dom';
import { Download, Plus, Printer, Save, History, FileText } from 'lucide-react';
import { fetchAllActiveEmployeesForSelect, getNextAvailableEmployeeCode } from '@/services/employeeService';
import { savePayslip } from '@/services/payslipService';
import { fetchCompanySettings } from '@/services/settingsService';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { translateError } from '@/utils/errorTranslator';
import {
  buildSlipFields,
  calculatePayslip,
  daysInPeriod,
  DEDUCTIONS_CONFIG,
  EARNINGS_CONFIG,
  formatRupees,
  hundredths,
  MONTHS,
  nextPayDate,
  periodLabel,
  type PayslipFormState,
} from '@/utils/payslipMath';
import { downloadPayslipWord } from '@/utils/wordDocGenerator';
import { downloadSinglePdfSlip } from '@/utils/pdfSlipGenerator';
import { PayslipSheet } from '@/components/payslip/PayslipSheet';

function createInitialFormState(): PayslipFormState {
  const now = new Date();
  const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return {
    employee: '',
    employeeId: '',
    joining: '',
    teamName: '',
    status: 'active',
    secondaryName: '',
    salaryReleaseStatus: '',
    leavePolicy: '',
    holdAttritionProb: '',
    period,
    payDate: nextPayDate(period),
    salary: '',
    paidDays: String(daysInPeriod(period)),
    basic: '100',
    hra: '0',
    incentive: '0',
    special: '0',
    basicMode: 'rate',
    hraMode: 'rate',
    incentiveMode: 'rate',
    specialMode: 'rate',
    attendanceBonus: '0',
    spotIncentive: '0',
    performancePay: '0',
    salaryDisputeDisbursement: '0',
    attendanceBonusMode: 'fixed',
    spotIncentiveMode: 'fixed',
    performancePayMode: 'fixed',
    salaryDisputeDisbursementMode: 'fixed',
    crgc: '5',
    tds: '0',
    leave: '0',
    auditor: '0',
    crgcMode: 'rate',
    tdsMode: 'rate',
    leaveMode: 'rate',
    auditorMode: 'rate',
    ppQualityDeduction: '0',
    anyAdvance: '0',
    ppQualityDeductionMode: 'fixed',
    anyAdvanceMode: 'fixed',
  };
}

export const PayslipCalculatorPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialEmpId = searchParams.get('employeeId') || '';

  const { user, can } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [selectedEmployeeId, setSelectedEmployeeId] = useState(initialEmpId);
  const [form, setForm] = useState<PayslipFormState>(createInitialFormState);
  const [activeTab, setActiveTab] = useState<'details' | 'rates'>('details');
  const [isExample, setIsExample] = useState(false);
  const [attempted, setAttempted] = useState(false);

  const { data: employees = [] } = useQuery({
    queryKey: ['employees-select'],
    queryFn: fetchAllActiveEmployeesForSelect,
  });

  const { data: settings } = useQuery({
    queryKey: ['company-settings'],
    queryFn: fetchCompanySettings,
  });

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === selectedEmployeeId) ?? null,
    [employees, selectedEmployeeId]
  );

  const applyEmployee = (empId: string) => {
    setSelectedEmployeeId(empId);
    const emp = employees.find((e) => e.id === empId);
    if (!emp) return;
    const struct = emp.salary_structures;
    const now = new Date();
    const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const days = daysInPeriod(period);

    const empPaidDays = emp.paid_days && emp.paid_days > 0 ? emp.paid_days : days;
    const auditorPaise = emp.auditor_penalty_paise ?? 0;

    setIsExample(false);
    setAttempted(false);
    setForm((prev) => ({
      ...prev,
      employee: emp.full_name,
      employeeId: emp.employee_code,
      joining: emp.date_of_joining,
      teamName: emp.team_name || emp.departments?.name || '',
      status: emp.employment_status || 'active',
      secondaryName: emp.secondary_name || '',
      salaryReleaseStatus: emp.salary_release_status || '',
      leavePolicy: emp.leave_policy || '',
      holdAttritionProb: emp.hold_due_to_attrition_prob || '',
      period,
      payDate: nextPayDate(period, settings?.default_pay_day ?? 5),
      salary: (emp.monthly_ctc_paise / 100).toFixed(2),
      paidDays: String(empPaidDays),
      basic: String(emp.basic_value ?? struct?.basic_pct ?? prev.basic),
      basicMode: emp.basic_mode ?? 'rate',
      hra: String(emp.hra_value ?? struct?.hra_pct ?? prev.hra),
      hraMode: emp.hra_mode ?? 'rate',
      incentive: String(emp.incentive_value ?? struct?.incentive_pct ?? prev.incentive),
      incentiveMode: emp.incentive_mode ?? 'rate',
      special: String(emp.special_value ?? struct?.special_pct ?? prev.special),
      specialMode: emp.special_mode ?? 'rate',
      attendanceBonus: ((emp.attendance_bonus_paise ?? 0) / 100).toFixed(2),
      spotIncentive: ((emp.spot_incentive_paise ?? 0) / 100).toFixed(2),
      performancePay: ((emp.performance_pay_paise ?? 0) / 100).toFixed(2),
      salaryDisputeDisbursement: ((emp.salary_dispute_disbursement_paise ?? 0) / 100).toFixed(2),
      crgc: String(emp.crgc_value ?? struct?.crgc_value ?? prev.crgc),
      crgcMode: emp.crgc_mode ?? struct?.crgc_mode ?? prev.crgcMode,
      tds: String(emp.tds_value ?? struct?.tds_value ?? prev.tds),
      tdsMode: emp.tds_mode ?? struct?.tds_mode ?? prev.tdsMode,
      leave: String(emp.leave_value ?? struct?.leave_value ?? prev.leave),
      leaveMode: emp.leave_mode ?? struct?.leave_mode ?? prev.leaveMode,
      auditor:
        emp.auditor_value !== undefined && emp.auditor_value !== null
          ? String(emp.auditor_value)
          : auditorPaise > 0
          ? (auditorPaise / 100).toFixed(2)
          : String(struct?.auditor_value ?? prev.auditor),
      auditorMode:
        emp.auditor_mode ?? (auditorPaise > 0 ? 'fixed' : struct?.auditor_mode ?? prev.auditorMode),
      ppQualityDeduction: ((emp.pp_quality_deduction_paise ?? 0) / 100).toFixed(2),
      anyAdvance: ((emp.any_advance_paise ?? 0) / 100).toFixed(2),
    }));
  };

  useEffect(() => {
    if (initialEmpId && employees.length > 0) {
      applyEmployee(initialEmpId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEmpId, employees.length]);

  const totals = useMemo(() => calculatePayslip(form), [form]);
  const invalid = Boolean(totals.error);
  const days = daysInPeriod(form.period);
  const allocation = EARNINGS_CONFIG.reduce((sum, [k]) => sum + hundredths(form[k]), 0);

  const detailIssue = useMemo(() => {
    if (!form.employee.trim()) return 'Enter the employee name.';
    if (!form.employeeId.trim()) return 'Enter the employee ID.';
    if (!form.joining) return 'Enter a valid joining date.';
    if (!days) return 'Choose a valid pay period.';
    if (!form.payDate) return 'Enter a valid pay date.';
    if (form.joining.slice(0, 7) > form.period) {
      return 'The joining date is after the pay period. Check the employee dates.';
    }
    return null;
  }, [form, days]);

  const fields = useMemo(() => {
    if (invalid) return null;
    return buildSlipFields(form, totals);
  }, [form, totals, invalid]);

  const saveMutation = useMutation({
    mutationFn: () =>
      savePayslip({
        employeeId: selectedEmployee?.id ?? null,
        departmentName: selectedEmployee?.departments?.name ?? '',
        designationTitle: selectedEmployee?.designations?.title ?? '',
        form,
        totals,
        actorId: user?.id,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payslips'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      notify(`Payslip saved for ${form.employee} (${periodLabel(form.period)}).`, 'success');
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const handleFieldChange = (name: keyof PayslipFormState, value: string) => {
    setIsExample(false);
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'period' && daysInPeriod(value)) {
        next.paidDays = String(daysInPeriod(value));
        next.payDate = nextPayDate(value, settings?.default_pay_day ?? 5);
      }
      return next;
    });
  };

  const handleNewSlip = () => {
    const now = new Date();
    const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    setSelectedEmployeeId('');
    setIsExample(false);
    setAttempted(false);
    setActiveTab('details');
    setForm((prev) => ({
      ...prev,
      employee: '',
      employeeId: '',
      joining: '',
      salary: '',
      period,
      paidDays: String(daysInPeriod(period)),
      payDate: nextPayDate(period, settings?.default_pay_day ?? 5),
      crgc: prev.crgcMode === 'fixed' ? '0' : prev.crgc,
      tds: prev.tdsMode === 'fixed' ? '0' : prev.tds,
      leave: prev.leaveMode === 'fixed' ? '0' : prev.leave,
      auditor: prev.auditorMode === 'fixed' ? '0' : prev.auditor,
    }));
  };

  const validateBeforeAction = (): boolean => {
    setAttempted(true);
    if (detailIssue || totals.error) {
      if (detailIssue || !form.salary || !form.paidDays) setActiveTab('details');
      else setActiveTab('rates');
      return false;
    }
    return true;
  };

  const handleDownloadWord = () => {
    if (!validateBeforeAction() || !fields) return;
    downloadPayslipWord(fields, form.employeeId);
    notify(`Word slip downloaded for ${fields.employee}.`, 'success');
  };

  const handleSavePayslip = () => {
    if (!validateBeforeAction()) return;
    saveMutation.mutate();
  };

  const warningText = (attempted && detailIssue) || totals.error || '';
  const showWarning = Boolean(warningText && (attempted || form.salary !== '' || activeTab === 'rates'));

  return (
    <div>
      <div className="page-header no-print">
        <div>
          <h1>Payslip Calculator</h1>
          <p className="page-subtitle">
            {[periodLabel(form.period), isExample ? 'Example payslip' : form.employee.trim() || 'New payslip']
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <div className="page-actions">
          <Link to="/payslips" className="btn btn-secondary">
            <History size={16} /> View Saved Payslips
          </Link>
          <button type="button" className="btn btn-secondary" onClick={handleNewSlip}>
            <Plus size={16} /> New payslip
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => window.print()} disabled={invalid}>
            <Printer size={16} /> Print
          </button>
          {can('payslips:generate') && (
            <button
              type="button"
              className="btn btn-accent"
              onClick={handleSavePayslip}
              disabled={saveMutation.isPending}
            >
              <Save size={16} /> {saveMutation.isPending ? 'Saving...' : 'Save Payslip'}
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              if (!validateBeforeAction() || !fields) return;
              downloadSinglePdfSlip(fields, form.employee, settings?.address, settings?.payslip_footer);
              notify(`PDF slip downloaded for ${fields.employee}.`, 'success');
            }}
          >
            <FileText size={16} /> Download PDF
          </button>
          <button type="button" className="btn btn-primary" onClick={handleDownloadWord}>
            <Download size={16} /> Download Word slip
          </button>
        </div>
      </div>

      <div className="calculator-workspace">
        <section className="panel calculator-editor-panel no-print" aria-label="Payslip inputs">
          <div className="tabs-bar" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'details'}
              className={`tab-btn ${activeTab === 'details' ? 'active' : ''}`}
              onClick={() => setActiveTab('details')}
            >
              Pay details
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'rates'}
              className={`tab-btn ${activeTab === 'rates' ? 'active' : ''}`}
              onClick={() => setActiveTab('rates')}
            >
              Percentages
            </button>
          </div>

          <div className="calculator-editor-scroll">
          {activeTab === 'details' ? (
            <div>
              <div className="panel-body" style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-light)' }}>
                <h2 style={{ marginBottom: '10px', fontSize: '15px' }}>Employee</h2>
                <div style={{ display: 'grid', gap: '9px' }}>
                  <div className="form-pair">
                    <div className="form-group">
                      <label className="form-label">Select from Directory</label>
                      <select
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '13px' }}
                        value={selectedEmployeeId}
                        onChange={(e) => applyEmployee(e.target.value)}
                      >
                        <option value="">-- Manual entry --</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.full_name} ({emp.employee_code})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Employee name</label>
                      <input
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '13px' }}
                        value={form.employee}
                        onChange={(e) => handleFieldChange('employee', e.target.value)}
                        placeholder="Full name"
                        maxLength={120}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 90px', gap: '8px' }}>
                    <div className="form-group">
                      <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>Employee ID</span>
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ padding: '0 4px', minHeight: '16px', fontSize: '11px', color: 'var(--color-navy)' }}
                          onClick={async () => {
                            try {
                              const next = await getNextAvailableEmployeeCode();
                              handleFieldChange('employeeId', next);
                            } catch {
                              // Ignore if offline
                            }
                          }}
                        >
                          Auto ID
                        </button>
                      </label>
                      <input
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '13px' }}
                        value={form.employeeId}
                        onChange={(e) => handleFieldChange('employeeId', e.target.value)}
                        placeholder="ID"
                        maxLength={60}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Doj</label>
                      <input
                        type="date"
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '12.5px' }}
                        value={form.joining}
                        onChange={(e) => handleFieldChange('joining', e.target.value)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Status</label>
                      <input
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '13px' }}
                        value={form.status ?? ''}
                        onChange={(e) => handleFieldChange('status', e.target.value)}
                        placeholder="Active"
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                    <div className="form-group">
                      <label className="form-label">Team Name</label>
                      <input
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '13px' }}
                        value={form.teamName ?? ''}
                        onChange={(e) => handleFieldChange('teamName', e.target.value)}
                        placeholder="Team"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Name (Short)</label>
                      <input
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '13px' }}
                        value={form.secondaryName ?? ''}
                        onChange={(e) => handleFieldChange('secondaryName', e.target.value)}
                        placeholder="Optional"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Salary Release</label>
                      <input
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '13px' }}
                        value={form.salaryReleaseStatus ?? ''}
                        onChange={(e) => handleFieldChange('salaryReleaseStatus', e.target.value)}
                        placeholder="Released"
                      />
                    </div>
                  </div>

                  <div className="form-pair">
                    <div className="form-group">
                      <label className="form-label">Leave Policy</label>
                      <input
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '13px' }}
                        value={form.leavePolicy ?? ''}
                        onChange={(e) => handleFieldChange('leavePolicy', e.target.value)}
                        placeholder="Standard"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Hold Due To Attrition Prob</label>
                      <input
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '13px' }}
                        value={form.holdAttritionProb ?? ''}
                        onChange={(e) => handleFieldChange('holdAttritionProb', e.target.value)}
                        placeholder="No / Yes"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="panel-body" style={{ padding: '14px 18px' }}>
                <h2 style={{ marginBottom: '10px', fontSize: '15px' }}>Salary &amp; pay period</h2>
                <div style={{ display: 'grid', gap: '9px' }}>
                  <div className="form-pair">
                    <div className="form-group">
                      <label className="form-label">Monthly CTC / base salary</label>
                      <div className="input-prefix-wrap">
                        <span className="input-prefix">₹</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="form-control"
                          style={{ height: '34px', fontSize: '13px' }}
                          value={form.salary}
                          onChange={(e) => handleFieldChange('salary', e.target.value)}
                          placeholder="0.00"
                        />
                      </div>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Pay date</label>
                      <input
                        type="date"
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '12.5px' }}
                        value={form.payDate}
                        onChange={(e) => handleFieldChange('payDate', e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Pay period (Month &amp; Year)</label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 100px', gap: '8px' }}>
                      <select
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '13px' }}
                        value={form.period.split('-')[1] || ''}
                        onChange={(e) => {
                          const yr = form.period.split('-')[0] || String(new Date().getFullYear());
                          handleFieldChange('period', `${yr}-${e.target.value}`);
                        }}
                      >
                        <option value="" disabled>Select Month</option>
                        {MONTHS.map((m, idx) => (
                          <option key={m} value={String(idx + 1).padStart(2, '0')}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <select
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '13px' }}
                        value={form.period.split('-')[0] || ''}
                        onChange={(e) => {
                          const mo = form.period.split('-')[1] || '01';
                          handleFieldChange('period', `${e.target.value}-${mo}`);
                        }}
                      >
                        <option value="" disabled>Year</option>
                        {Array.from({ length: 11 }, (_, i) => String(2022 + i)).map((y) => (
                          <option key={y} value={y}>{y}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="form-pair">
                    <div className="form-group">
                      <label className="form-label">Paid days</label>
                      <input
                        type="number"
                        min="0"
                        max={days || 31}
                        step="0.5"
                        className="form-control"
                        style={{ height: '34px', padding: '4px 8px', fontSize: '13px' }}
                        value={form.paidDays}
                        onChange={(e) => handleFieldChange('paidDays', e.target.value)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Loss of pay days</label>
                      <div className="form-control-readonly" style={{ height: '34px', fontSize: '13px' }}>
                        {days && form.paidDays !== '' && !invalid ? totals.unpaidDays : '—'}
                      </div>
                    </div>
                  </div>

                  <p className="form-hint" style={{ fontSize: '11.5px' }}>
                    {days
                      ? `Prorated over ${days} calendar days in ${MONTHS[Number(form.period.slice(-2)) - 1]}.`
                      : 'Select the pay period to calculate calendar days.'}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div className="panel-body" style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-light)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <h2 style={{ fontSize: '15px' }}>Earnings split</h2>
                  <span style={{ fontSize: '12px', fontWeight: 650, color: allocation === 10000 ? '#225c56' : 'var(--text-subtle)' }}>
                    {EARNINGS_CONFIG.every(([k]) => (form[`${k}Mode`] ?? 'rate') === 'rate')
                      ? Number.isFinite(allocation) ? `${(allocation / 100).toFixed(2)}% of 100%` : '—'
                      : 'Mixed / Fixed ₹'}
                  </span>
                </div>
                {EARNINGS_CONFIG.map(([key, title]) => {
                  const mode = form[`${key}Mode`] ?? 'rate';
                  return (
                    <div key={key} className="payslip-rate-line">
                      <label htmlFor={`rate-${key}`}>{title}</label>
                      <input
                        id={`rate-${key}`}
                        type="number"
                        min="0"
                        max={mode === 'fixed' ? '999999999.99' : '100'}
                        step="0.01"
                        className="form-control"
                        value={form[key]}
                        onChange={(e) => handleFieldChange(key, e.target.value)}
                      />
                      <select
                        className="form-control"
                        value={mode}
                        onChange={(e) => handleFieldChange(`${key}Mode`, e.target.value)}
                        aria-label={`${title} basis`}
                      >
                        <option value="rate">%</option>
                        <option value="fixed">₹</option>
                      </select>
                    </div>
                  );
                })}
                {(
                  [
                    ['attendanceBonus', 'Attendence Bonus'],
                    ['spotIncentive', 'Spot Incentive'],
                    ['performancePay', 'Performance Pay'],
                    ['salaryDisputeDisbursement', 'Salary Dispute Disbursement'],
                  ] as const
                ).map(([key, title]) => {
                  const mode = form[`${key}Mode`] ?? 'fixed';
                  return (
                    <div key={key} className="payslip-rate-line">
                      <label htmlFor={`extra-earn-${key}`}>{title}</label>
                      <input
                        id={`extra-earn-${key}`}
                        type="number"
                        min="0"
                        max={mode === 'fixed' ? '999999999.99' : '100'}
                        step="0.01"
                        className="form-control"
                        value={form[key] ?? '0'}
                        onChange={(e) => handleFieldChange(key, e.target.value)}
                      />
                      <select
                        className="form-control"
                        value={mode}
                        onChange={(e) => handleFieldChange(`${key}Mode`, e.target.value)}
                        aria-label={`${title} basis`}
                      >
                        <option value="fixed">₹</option>
                        <option value="rate">%</option>
                      </select>
                    </div>
                  );
                })}
              </div>

              <div className="panel-body" style={{ padding: '14px 18px' }}>
                <h2 style={{ fontSize: '15px', marginBottom: '2px' }}>Deductions</h2>
                <p className="form-hint" style={{ margin: '0 0 8px', fontSize: '11.5px' }}>
                  % applies to Basic salary only (HRA, Incentive &amp; Special excluded).
                </p>
                {DEDUCTIONS_CONFIG.map(([key, title]) => (
                  <div key={key} className="payslip-rate-line">
                    <label htmlFor={`ded-${key}`}>{title}</label>
                    <input
                      id={`ded-${key}`}
                      type="number"
                      min="0"
                      max={form[`${key}Mode`] === 'fixed' ? '999999999.99' : '100'}
                      step="0.01"
                      className="form-control"
                      value={form[key]}
                      onChange={(e) => handleFieldChange(key, e.target.value)}
                    />
                    <select
                      className="form-control"
                      value={form[`${key}Mode`]}
                      onChange={(e) => handleFieldChange(`${key}Mode`, e.target.value)}
                      aria-label={`${title} basis`}
                    >
                      <option value="rate">%</option>
                      <option value="fixed">₹</option>
                    </select>
                  </div>
                ))}
                {(
                  [
                    ['ppQualityDeduction', 'Pp/Quality Deduction'],
                    ['anyAdvance', 'Any Advance'],
                  ] as const
                ).map(([key, title]) => {
                  const mode = form[`${key}Mode`] ?? 'fixed';
                  return (
                    <div key={key} className="payslip-rate-line">
                      <label htmlFor={`extra-ded-${key}`}>{title}</label>
                      <input
                        id={`extra-ded-${key}`}
                        type="number"
                        min="0"
                        max={mode === 'fixed' ? '999999999.99' : '100'}
                        step="0.01"
                        className="form-control"
                        value={form[key] ?? '0'}
                        onChange={(e) => handleFieldChange(key, e.target.value)}
                      />
                      <select
                        className="form-control"
                        value={mode}
                        onChange={(e) => handleFieldChange(`${key}Mode`, e.target.value)}
                        aria-label={`${title} basis`}
                      >
                        <option value="fixed">₹</option>
                        <option value="rate">%</option>
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {showWarning && (
            <div style={{ padding: '0 18px 14px' }}>
              <div className="alert alert-warning">{warningText}</div>
            </div>
          )}
          </div>
        </section>

        <section style={{ display: 'grid', gap: '16px', minWidth: 0 }} aria-label="Calculated payslip">
          <div className="panel payslip-totals-bar no-print">
            <div className="payslip-total-cell">
              <span>Gross earnings</span>
              <output>{invalid ? '—' : formatRupees(totals.gross)}</output>
            </div>
            <div className="payslip-total-cell">
              <span>Total deductions</span>
              <output>{invalid ? '—' : formatRupees(totals.deductions)}</output>
            </div>
            <div className="payslip-total-cell takehome">
              <span>Net payable</span>
              <output>{invalid ? '—' : formatRupees(totals.net)}</output>
            </div>
          </div>

          <div className="panel" style={{ overflow: 'hidden' }}>
            <div className="panel-header no-print">
              <h2 style={{ fontSize: '15px' }}>Slip preview</h2>
              <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>Word document</span>
            </div>
            {invalid || !fields ? (
              <div style={{ padding: '70px 28px', textAlign: 'center', fontSize: '14px', color: 'var(--text-muted)' }}>
                {form.salary === '' ? 'Enter a monthly salary to preview the slip.' : totals.error}
              </div>
            ) : (
              <PayslipSheet
                fields={fields}
                companyAddress={settings?.address}
                footerText={settings?.payslip_footer}
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

