export type UserRole =
  | 'super_admin'
  | 'hr_admin'
  | 'payroll_manager'
  | 'hr_executive'
  | 'viewer';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  description: string;
  created_at: string;
}

export interface Designation {
  id: string;
  department_id: string | null;
  title: string;
  level: string;
  created_at: string;
}

export type DeductionMode = 'rate' | 'fixed';

export interface SalaryStructure {
  id: string;
  name: string;
  description: string;
  basic_pct: number;
  hra_pct: number;
  incentive_pct: number;
  special_pct: number;
  crgc_value: number;
  crgc_mode: DeductionMode;
  tds_value: number;
  tds_mode: DeductionMode;
  leave_value: number;
  leave_mode: DeductionMode;
  auditor_value: number;
  auditor_mode: DeductionMode;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export type EmploymentStatus = 'active' | 'inactive' | 'on_leave' | 'terminated';

export interface Employee {
  id: string;
  employee_code: string;
  full_name: string;
  secondary_name?: string;
  email: string | null;
  phone: string;
  department_id: string | null;
  designation_id: string | null;
  salary_structure_id: string | null;
  date_of_joining: string;
  employment_status: EmploymentStatus;
  monthly_ctc_paise: number;
  team_name?: string;
  paid_days?: number;
  basic_value?: number | null;
  basic_mode?: DeductionMode | null;
  hra_value?: number | null;
  hra_mode?: DeductionMode | null;
  incentive_value?: number | null;
  incentive_mode?: DeductionMode | null;
  special_value?: number | null;
  special_mode?: DeductionMode | null;
  crgc_value?: number | null;
  crgc_mode?: DeductionMode | null;
  tds_value?: number | null;
  tds_mode?: DeductionMode | null;
  leave_value?: number | null;
  leave_mode?: DeductionMode | null;
  auditor_value?: number | null;
  auditor_mode?: DeductionMode | null;
  salary_release_status?: string;
  auditor_penalty_paise?: number;
  leave_policy?: string;
  hold_due_to_attrition_prob?: string;
  attendance_bonus_paise?: number;
  spot_incentive_paise?: number;
  performance_pay_paise?: number;
  salary_dispute_disbursement_paise?: number;
  pp_quality_deduction_paise?: number;
  any_advance_paise?: number;
  bank_name: string;
  bank_account_number: string;
  bank_ifsc: string;
  pan_number: string;
  created_at: string;
  updated_at: string;
  departments?: { id: string; name: string; code: string } | null;
  designations?: { id: string; title: string } | null;
  salary_structures?: SalaryStructure | null;
}

export interface PayslipRecord {
  id: string;
  payroll_period_id: string | null;
  employee_id: string | null;
  employee_code_snapshot: string;
  employee_name_snapshot: string;
  department_snapshot: string;
  designation_snapshot: string;
  date_of_joining_snapshot: string;
  pay_period: string;
  pay_date: string;
  monthly_ctc_paise: number;
  calendar_days: number;
  paid_days: number;
  unpaid_days: number;
  gross_paise: number;
  total_deductions_paise: number;
  net_payable_paise: number;
  amount_in_words: string;
  status: 'draft' | 'generated' | 'paid' | 'void';
  created_at: string;
  payslip_earnings?: { code: string; label: string; percentage: number; amount_paise: number }[];
  payslip_deductions?: { code: string; label: string; mode: DeductionMode; rate_or_amount: number; amount_paise: number }[];
}

export interface PayrollPeriod {
  id: string;
  period_key: string;
  month: number;
  year: number;
  pay_date: string;
  status: 'draft' | 'processing' | 'completed' | 'locked';
  total_employees: number;
  total_gross_paise: number;
  total_deductions_paise: number;
  total_net_paise: number;
  processed_at: string | null;
  created_at: string;
}

export interface UploadSession {
  id: string;
  uploaded_by: string;
  file_name: string;
  file_size: number;
  file_hash: string;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  duplicate_rows: number;
  total_chunks: number;
  completed_chunks: number;
  processed_rows: number;
  status: 'initialized' | 'uploading' | 'uploaded' | 'finalizing' | 'completed' | 'failed' | 'cancelled';
  final_insertion_status: 'pending' | 'inserted' | 'rolled_back' | 'cancelled';
  idempotency_key: string;
  error_summary: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  cancelled_at: string | null;
}

export interface CompanySettings {
  id: number;
  company_name: string;
  division_name: string;
  address: string;
  logo_url: string;
  default_pay_day: number;
  payslip_footer: string;
}

