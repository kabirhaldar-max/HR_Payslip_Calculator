import { supabase } from '@/supabase/client';
import type { Employee, PayrollPeriod, PayslipRecord } from '@/types';

export interface DashboardSummary {
  totalEmployees: number;
  activeEmployees: number;
  inactiveEmployees: number;
  totalGrossPaise: number;
  totalDeductionsPaise: number;
  totalNetPaise: number;
  latestPayroll: PayrollPeriod | null;
  recentEmployees: Employee[];
  recentPayslips: PayslipRecord[];
  departmentPayroll: { department: string; totalNetPaise: number; count: number }[];
  monthlyTrend: { period: string; grossPaise: number; netPaise: number }[];
}

export async function fetchDashboardSummary(): Promise<DashboardSummary> {
  const [
    totalRes,
    activeRes,
    inactiveRes,
    latestPeriodRes,
    recentEmpRes,
    recentSlipRes,
    payslipsForStatsRes,
  ] = await Promise.all([
    supabase.from('employees').select('*', { count: 'exact', head: true }),
    supabase.from('employees').select('*', { count: 'exact', head: true }).eq('employment_status', 'active'),
    supabase.from('employees').select('*', { count: 'exact', head: true }).neq('employment_status', 'active'),
    supabase.from('payroll_periods').select('*').order('period_key', { ascending: false }).limit(1).maybeSingle(),
    supabase
      .from('employees')
      .select('*, departments(id, name, code), designations(id, title)')
      .order('created_at', { ascending: false })
      .limit(5),
    supabase.from('payslips').select('*').order('created_at', { ascending: false }).limit(5),
    supabase
      .from('payslips')
      .select('pay_period, department_snapshot, gross_paise, total_deductions_paise, net_payable_paise')
      .neq('status', 'void')
      .order('pay_period', { ascending: false })
      .limit(500),
  ]);

  if (totalRes.error) throw totalRes.error;

  const slips = payslipsForStatsRes.data ?? [];
  const latestPeriodKey = latestPeriodRes.data?.period_key || slips[0]?.pay_period || '';

  let totalGrossPaise = 0;
  let totalDeductionsPaise = 0;
  let totalNetPaise = 0;

  const deptMap = new Map<string, { totalNetPaise: number; count: number }>();
  const trendMap = new Map<string, { grossPaise: number; netPaise: number }>();

  for (const s of slips) {
    if (!latestPeriodKey || s.pay_period === latestPeriodKey) {
      totalGrossPaise += s.gross_paise;
      totalDeductionsPaise += s.total_deductions_paise;
      totalNetPaise += s.net_payable_paise;

      const dept = s.department_snapshot || 'Unassigned';
      const cur = deptMap.get(dept) ?? { totalNetPaise: 0, count: 0 };
      cur.totalNetPaise += s.net_payable_paise;
      cur.count += 1;
      deptMap.set(dept, cur);
    }

    const t = trendMap.get(s.pay_period) ?? { grossPaise: 0, netPaise: 0 };
    t.grossPaise += s.gross_paise;
    t.netPaise += s.net_payable_paise;
    trendMap.set(s.pay_period, t);
  }

  const departmentPayroll = Array.from(deptMap.entries())
    .map(([department, val]) => ({ department, ...val }))
    .sort((a, b) => b.totalNetPaise - a.totalNetPaise)
    .slice(0, 6);

  const monthlyTrend = Array.from(trendMap.entries())
    .map(([period, val]) => ({ period, ...val }))
    .sort((a, b) => a.period.localeCompare(b.period))
    .slice(-6);

  return {
    totalEmployees: totalRes.count ?? 0,
    activeEmployees: activeRes.count ?? 0,
    inactiveEmployees: inactiveRes.count ?? 0,
    totalGrossPaise,
    totalDeductionsPaise,
    totalNetPaise,
    latestPayroll: (latestPeriodRes.data as PayrollPeriod) ?? null,
    recentEmployees: (recentEmpRes.data as Employee[]) ?? [],
    recentPayslips: (recentSlipRes.data as PayslipRecord[]) ?? [],
    departmentPayroll,
    monthlyTrend,
  };
}

