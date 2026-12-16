import { supabase } from '@/supabase/client';
import type { Employee, PayrollPeriod, SalaryStructure } from '@/types';
import { calculatePayslip, daysInPeriod, type PayslipFormState } from '@/utils/payslipMath';
import { savePayslip } from './payslipService';

export async function fetchPayrollPeriods(): Promise<PayrollPeriod[]> {
  const [periodsRes, slipsRes] = await Promise.all([
    supabase.from('payroll_periods').select('*').order('period_key', { ascending: false }).limit(24),
    supabase.from('payslips').select('pay_period, gross_paise, total_deductions_paise, net_payable_paise, status'),
  ]);
  if (periodsRes.error) throw periodsRes.error;

  const slips = slipsRes.data ?? [];
  const agg = new Map<string, { count: number; gross: number; ded: number; net: number }>();
  for (const s of slips) {
    if (s.status === 'void') continue;
    const cur = agg.get(s.pay_period) ?? { count: 0, gross: 0, ded: 0, net: 0 };
    cur.count += 1;
    cur.gross += s.gross_paise;
    cur.ded += s.total_deductions_paise;
    cur.net += s.net_payable_paise;
    agg.set(s.pay_period, cur);
  }

  return ((periodsRes.data as PayrollPeriod[]) ?? [])
    .map((p) => {
      const live = agg.get(p.period_key);
      if (!live) return null;
      return {
        ...p,
        total_employees: live.count,
        total_gross_paise: live.gross,
        total_deductions_paise: live.ded,
        total_net_paise: live.net,
      };
    })
    .filter((p): p is PayrollPeriod => p !== null);
}

export async function deletePayrollPeriod(id: string): Promise<void> {
  const { error } = await supabase.from('payroll_periods').delete().eq('id', id);
  if (error) throw error;
}

export async function syncPayrollPeriodsFromPayslips(): Promise<void> {
  const { data: periods } = await supabase.from('payroll_periods').select('id, period_key');
  if (!periods || periods.length === 0) return;

  const { data: slips } = await supabase
    .from('payslips')
    .select('pay_period, gross_paise, total_deductions_paise, net_payable_paise, status');

  const agg = new Map<string, { count: number; gross: number; ded: number; net: number }>();
  for (const s of slips ?? []) {
    if (s.status === 'void') continue;
    const cur = agg.get(s.pay_period) ?? { count: 0, gross: 0, ded: 0, net: 0 };
    cur.count += 1;
    cur.gross += s.gross_paise;
    cur.ded += s.total_deductions_paise;
    cur.net += s.net_payable_paise;
    agg.set(s.pay_period, cur);
  }

  for (const p of periods) {
    const live = agg.get(p.period_key);
    if (!live || live.count === 0) {
      await supabase.from('payroll_periods').delete().eq('id', p.id);
    } else {
      await supabase
        .from('payroll_periods')
        .update({
          total_employees: live.count,
          total_gross_paise: live.gross,
          total_deductions_paise: live.ded,
          total_net_paise: live.net,
        })
        .eq('id', p.id);
    }
  }
}

export interface PayrollRunItem {
  employee: Employee;
  paidDays: number;
  grossPaise: number;
  deductionsPaise: number;
  netPaise: number;
  form: PayslipFormState;
  error?: string;
}

export function buildPayrollPreview(
  employees: Employee[],
  periodKey: string,
  payDate: string,
  defaultStructure: SalaryStructure | null,
  paidDaysOverrides: Record<string, number>
): PayrollRunItem[] {
  const days = daysInPeriod(periodKey);
  return employees.map((emp) => {
    const struct = emp.salary_structures ?? defaultStructure;
    const paidDays = paidDaysOverrides[emp.id] ?? days;
    const form: PayslipFormState = {
      employee: emp.full_name,
      employeeId: emp.employee_code,
      joining: emp.date_of_joining,
      period: periodKey,
      payDate,
      salary: (emp.monthly_ctc_paise / 100).toFixed(2),
      paidDays: String(paidDays),
      basic: String(struct?.basic_pct ?? 100),
      hra: String(struct?.hra_pct ?? 0),
      incentive: String(struct?.incentive_pct ?? 0),
      special: String(struct?.special_pct ?? 0),
      crgc: String(struct?.crgc_value ?? 5),
      tds: String(struct?.tds_value ?? 0),
      leave: String(struct?.leave_value ?? 0),
      auditor: String(struct?.auditor_value ?? 0),
      crgcMode: struct?.crgc_mode ?? 'rate',
      tdsMode: struct?.tds_mode ?? 'rate',
      leaveMode: struct?.leave_mode ?? 'rate',
      auditorMode: struct?.auditor_mode ?? 'rate',
    };

    const calc = calculatePayslip(form);
    return {
      employee: emp,
      paidDays,
      grossPaise: calc.gross,
      deductionsPaise: calc.deductions,
      netPaise: calc.net,
      form,
      error: calc.error,
    };
  });
}

export async function processPayrollRun(
  periodKey: string,
  payDate: string,
  items: PayrollRunItem[],
  actorId?: string
): Promise<PayrollPeriod> {
  const [year, month] = periodKey.split('-').map(Number);
  const validItems = items.filter((i) => !i.error);

  const totalGross = validItems.reduce((sum, i) => sum + i.grossPaise, 0);
  const totalDed = validItems.reduce((sum, i) => sum + i.deductionsPaise, 0);
  const totalNet = validItems.reduce((sum, i) => sum + i.netPaise, 0);

  const { data: periodRow, error: periodErr } = await supabase
    .from('payroll_periods')
    .upsert(
      {
        period_key: periodKey,
        month,
        year,
        pay_date: payDate,
        status: 'processing',
        total_employees: validItems.length,
        total_gross_paise: totalGross,
        total_deductions_paise: totalDed,
        total_net_paise: totalNet,
        processed_by: actorId ?? null,
      },
      { onConflict: 'period_key' }
    )
    .select()
    .single();

  if (periodErr) throw periodErr;

  for (const item of validItems) {
    const calc = calculatePayslip(item.form);
    if (calc.error) continue;
    try {
      await savePayslip({
        employeeId: item.employee.id,
        departmentName: item.employee.departments?.name ?? '',
        designationTitle: item.employee.designations?.title ?? '',
        payrollPeriodId: periodRow.id,
        form: item.form,
        totals: calc,
        actorId,
      });
    } catch (err) {
      if (!(err instanceof Error && err.message.includes('already been generated'))) {
        throw err;
      }
    }
  }

  const { data: completed, error: completeErr } = await supabase
    .from('payroll_periods')
    .update({ status: 'completed', processed_at: new Date().toISOString() })
    .eq('id', periodRow.id)
    .select()
    .single();

  if (completeErr) throw completeErr;
  return completed as PayrollPeriod;
}

