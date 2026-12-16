import { supabase } from '@/supabase/client';
import type { PayslipRecord } from '@/types';
import {
  amountInWords,
  DEDUCTIONS_CONFIG,
  EARNINGS_CONFIG,
  type PayslipCalculationResult,
  type PayslipFormState,
} from '@/utils/payslipMath';
import type { PaginatedResult } from './employeeService';

export interface PayslipListParams {
  page: number;
  pageSize: number;
  search?: string;
  payPeriod?: string;
  department?: string;
  status?: string;
}

export async function fetchPayslips(params: PayslipListParams): Promise<PaginatedResult<PayslipRecord>> {
  const { page, pageSize, search = '', payPeriod = '', department = '', status = '' } = params;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('payslips')
    .select('*, payslip_earnings(*), payslip_deductions(*)', { count: 'exact' });

  if (search.trim()) {
    const term = search.trim();
    query = query.or(`employee_name_snapshot.ilike.%${term}%,employee_code_snapshot.ilike.%${term}%`);
  }
  if (payPeriod) {
    query = query.eq('pay_period', payPeriod);
  }
  if (department) {
    query = query.eq('department_snapshot', department);
  }
  if (status) {
    query = query.eq('status', status);
  }

  query = query.order('created_at', { ascending: false }).range(from, to);

  const { data, count, error } = await query;
  if (error) throw error;

  return {
    rows: (data as PayslipRecord[]) ?? [],
    totalCount: count ?? 0,
  };
}

export interface SavePayslipInput {
  employeeId?: string | null;
  departmentName?: string;
  designationTitle?: string;
  payrollPeriodId?: string | null;
  form: PayslipFormState;
  totals: PayslipCalculationResult;
  actorId?: string;
}

export const DUPLICATE_PAYSLIP_MESSAGE =
  'Salary slip has already been generated for this employee for the selected month.';

export async function savePayslip(input: SavePayslipInput): Promise<PayslipRecord> {
  const { form, totals, employeeId, departmentName, designationTitle, payrollPeriodId, actorId } = input;
  const employeeCode = form.employeeId.trim();
  const [yearStr, monthStr] = form.period.split('-');
  const salaryYear = Number(yearStr);
  const salaryMonth = Number(monthStr);

  // 1. Pre-check whether a salary slip already exists for this employee & month/year
  const { data: existing, error: checkErr } = await supabase
    .from('payslips')
    .select('id')
    .eq('employee_code_snapshot', employeeCode)
    .eq('salary_month', salaryMonth)
    .eq('salary_year', salaryYear)
    .maybeSingle();

  if (checkErr) throw checkErr;
  if (existing) {
    throw new Error(DUPLICATE_PAYSLIP_MESSAGE);
  }

  // 2. Insert strictly (no upsert/overwrite); DB unique constraint guards concurrent requests
  const { data: slip, error } = await supabase
    .from('payslips')
    .insert({
      payroll_period_id: payrollPeriodId ?? null,
      employee_id: employeeId ?? null,
      employee_code_snapshot: employeeCode,
      employee_name_snapshot: form.employee.trim(),
      department_snapshot: departmentName ?? '',
      designation_snapshot: designationTitle ?? '',
      date_of_joining_snapshot: form.joining,
      pay_period: form.period,
      salary_month: salaryMonth,
      salary_year: salaryYear,
      pay_date: form.payDate,
      monthly_ctc_paise: totals.salary,
      calendar_days: totals.calendarDays,
      paid_days: totals.paidDays,
      unpaid_days: totals.unpaidDays,
      gross_paise: totals.gross,
      total_deductions_paise: totals.deductions,
      net_payable_paise: totals.net,
      amount_in_words: amountInWords(totals.net),
      status: 'generated',
      generated_by: actorId ?? null,
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) {
    if ((error as { code?: string }).code === '23505' || error.message?.toLowerCase().includes('duplicate')) {
      throw new Error(DUPLICATE_PAYSLIP_MESSAGE);
    }
    throw error;
  }

  const earningsRows = EARNINGS_CONFIG.map(([code, label]) => ({
    payslip_id: slip.id,
    code,
    label,
    percentage: Number(form[code] || 0),
    amount_paise: totals[code],
  }));

  const deductionsRows = DEDUCTIONS_CONFIG.map(([code, label]) => ({
    payslip_id: slip.id,
    code,
    label,
    mode: form[`${code}Mode`],
    rate_or_amount: Number(form[code] || 0),
    amount_paise: totals[code],
  }));

  const [eRes, dRes] = await Promise.all([
    supabase.from('payslip_earnings').insert(earningsRows),
    supabase.from('payslip_deductions').insert(deductionsRows),
  ]);

  if (eRes.error) throw eRes.error;
  if (dRes.error) throw dRes.error;

  return slip as PayslipRecord;
}

export async function updatePayslipStatus(id: string, status: PayslipRecord['status']): Promise<void> {
  const { error } = await supabase
    .from('payslips')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

import { syncPayrollPeriodsFromPayslips } from './payrollService';

export async function deletePayslip(id: string): Promise<void> {
  const { error } = await supabase.from('payslips').delete().eq('id', id);
  if (error) throw error;
  await syncPayrollPeriodsFromPayslips();
}

export async function deletePayslipsBulk(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from('payslips').delete().in('id', ids);
  if (error) throw error;
  await syncPayrollPeriodsFromPayslips();
}

