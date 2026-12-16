-- 001_schema.sql
-- Complete HR & Payroll Management System PostgreSQL Schema

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles (extends auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'viewer'
    CHECK (role IN ('super_admin', 'hr_admin', 'payroll_manager', 'hr_executive', 'viewer')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'role', 'viewer')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. Departments
CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Designations
CREATE TABLE IF NOT EXISTS public.designations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  level TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(department_id, title)
);

-- 4. Salary Structures
CREATE TABLE IF NOT EXISTS public.salary_structures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  basic_pct NUMERIC(5,2) NOT NULL DEFAULT 100.00 CHECK (basic_pct >= 0 AND basic_pct <= 100),
  hra_pct NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (hra_pct >= 0 AND hra_pct <= 100),
  incentive_pct NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (incentive_pct >= 0 AND incentive_pct <= 100),
  special_pct NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (special_pct >= 0 AND special_pct <= 100),
  crgc_value NUMERIC(12,2) NOT NULL DEFAULT 5.00 CHECK (crgc_value >= 0),
  crgc_mode TEXT NOT NULL DEFAULT 'rate' CHECK (crgc_mode IN ('rate', 'fixed')),
  tds_value NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (tds_value >= 0),
  tds_mode TEXT NOT NULL DEFAULT 'rate' CHECK (tds_mode IN ('rate', 'fixed')),
  leave_value NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (leave_value >= 0),
  leave_mode TEXT NOT NULL DEFAULT 'rate' CHECK (leave_mode IN ('rate', 'fixed')),
  auditor_value NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (auditor_value >= 0),
  auditor_mode TEXT NOT NULL DEFAULT 'rate' CHECK (auditor_mode IN ('rate', 'fixed')),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_earnings_total_100 CHECK (basic_pct + hra_pct + incentive_pct + special_pct = 100.00)
);

-- 5. Employees
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT DEFAULT '',
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  designation_id UUID REFERENCES public.designations(id) ON DELETE SET NULL,
  salary_structure_id UUID REFERENCES public.salary_structures(id) ON DELETE SET NULL,
  date_of_joining DATE NOT NULL,
  employment_status TEXT NOT NULL DEFAULT 'active'
    CHECK (employment_status IN ('active', 'inactive', 'on_leave', 'terminated')),
  monthly_ctc_paise BIGINT NOT NULL DEFAULT 0 CHECK (monthly_ctc_paise >= 0),
  bank_name TEXT DEFAULT '',
  bank_account_number TEXT DEFAULT '',
  bank_ifsc TEXT DEFAULT '',
  pan_number TEXT DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_employees_code ON public.employees(employee_code);
CREATE INDEX IF NOT EXISTS idx_employees_name ON public.employees(full_name);
CREATE INDEX IF NOT EXISTS idx_employees_dept ON public.employees(department_id);
CREATE INDEX IF NOT EXISTS idx_employees_status ON public.employees(employment_status);
CREATE INDEX IF NOT EXISTS idx_employees_created_at ON public.employees(created_at DESC);

-- 6. Salary Revisions
CREATE TABLE IF NOT EXISTS public.salary_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  previous_ctc_paise BIGINT NOT NULL,
  new_ctc_paise BIGINT NOT NULL CHECK (new_ctc_paise >= 0),
  salary_structure_id UUID REFERENCES public.salary_structures(id) ON DELETE SET NULL,
  effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reason TEXT DEFAULT '',
  revised_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_salary_revisions_emp ON public.salary_revisions(employee_id, effective_date DESC);

-- 7. Payroll Periods
CREATE TABLE IF NOT EXISTS public.payroll_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  period_key TEXT NOT NULL UNIQUE, -- YYYY-MM
  month INT NOT NULL CHECK (month BETWEEN 1 AND 12),
  year INT NOT NULL CHECK (year BETWEEN 1900 AND 9999),
  pay_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'processing', 'completed', 'locked')),
  total_employees INT NOT NULL DEFAULT 0,
  total_gross_paise BIGINT NOT NULL DEFAULT 0,
  total_deductions_paise BIGINT NOT NULL DEFAULT 0,
  total_net_paise BIGINT NOT NULL DEFAULT 0,
  processed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Payslips
CREATE TABLE IF NOT EXISTS public.payslips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_period_id UUID REFERENCES public.payroll_periods(id) ON DELETE SET NULL,
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  employee_code_snapshot TEXT NOT NULL,
  employee_name_snapshot TEXT NOT NULL,
  department_snapshot TEXT DEFAULT '',
  designation_snapshot TEXT DEFAULT '',
  date_of_joining_snapshot DATE NOT NULL,
  pay_period TEXT NOT NULL, -- YYYY-MM
  pay_date DATE NOT NULL,
  monthly_ctc_paise BIGINT NOT NULL CHECK (monthly_ctc_paise >= 0),
  calendar_days INT NOT NULL CHECK (calendar_days BETWEEN 28 AND 31),
  paid_days NUMERIC(4,1) NOT NULL CHECK (paid_days >= 0 AND paid_days <= 31),
  unpaid_days NUMERIC(4,1) NOT NULL CHECK (unpaid_days >= 0 AND unpaid_days <= 31),
  gross_paise BIGINT NOT NULL CHECK (gross_paise >= 0),
  total_deductions_paise BIGINT NOT NULL CHECK (total_deductions_paise >= 0),
  net_payable_paise BIGINT NOT NULL CHECK (net_payable_paise >= 0),
  amount_in_words TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'generated'
    CHECK (status IN ('draft', 'generated', 'paid', 'void')),
  generated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(employee_code_snapshot, pay_period)
);

CREATE INDEX IF NOT EXISTS idx_payslips_period ON public.payslips(pay_period DESC);
CREATE INDEX IF NOT EXISTS idx_payslips_emp_code ON public.payslips(employee_code_snapshot);
CREATE INDEX IF NOT EXISTS idx_payslips_emp_name ON public.payslips(employee_name_snapshot);
CREATE INDEX IF NOT EXISTS idx_payslips_dept ON public.payslips(department_snapshot);
CREATE INDEX IF NOT EXISTS idx_payslips_created ON public.payslips(created_at DESC);

-- 9. Payslip Earnings
CREATE TABLE IF NOT EXISTS public.payslip_earnings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payslip_id UUID NOT NULL REFERENCES public.payslips(id) ON DELETE CASCADE,
  code TEXT NOT NULL CHECK (code IN ('basic', 'hra', 'incentive', 'special')),
  label TEXT NOT NULL,
  percentage NUMERIC(5,2) NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0)
);

CREATE INDEX IF NOT EXISTS idx_payslip_earnings_slip ON public.payslip_earnings(payslip_id);

-- 10. Payslip Deductions
CREATE TABLE IF NOT EXISTS public.payslip_deductions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payslip_id UUID NOT NULL REFERENCES public.payslips(id) ON DELETE CASCADE,
  code TEXT NOT NULL CHECK (code IN ('crgc', 'tds', 'leave', 'auditor')),
  label TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('rate', 'fixed')),
  rate_or_amount NUMERIC(12,2) NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0)
);

CREATE INDEX IF NOT EXISTS idx_payslip_deductions_slip ON public.payslip_deductions(payslip_id);

-- 11. Upload Sessions (Resumable Bulk Upload)
CREATE TABLE IF NOT EXISTS public.upload_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_size BIGINT NOT NULL DEFAULT 0,
  file_hash TEXT NOT NULL,
  total_rows INT NOT NULL DEFAULT 0,
  valid_rows INT NOT NULL DEFAULT 0,
  invalid_rows INT NOT NULL DEFAULT 0,
  duplicate_rows INT NOT NULL DEFAULT 0,
  total_chunks INT NOT NULL DEFAULT 0,
  completed_chunks INT NOT NULL DEFAULT 0,
  processed_rows INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'initialized'
    CHECK (status IN ('initialized', 'uploading', 'uploaded', 'finalizing', 'completed', 'failed', 'cancelled')),
  final_insertion_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (final_insertion_status IN ('pending', 'inserted', 'rolled_back', 'cancelled')),
  idempotency_key TEXT NOT NULL UNIQUE,
  error_summary TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_upload_sessions_user ON public.upload_sessions(uploaded_by, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_upload_sessions_status ON public.upload_sessions(status);

-- 12. Upload Chunks
CREATE TABLE IF NOT EXISTS public.upload_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.upload_sessions(id) ON DELETE CASCADE,
  chunk_index INT NOT NULL CHECK (chunk_index >= 0),
  chunk_hash TEXT NOT NULL,
  row_count INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'uploaded'
    CHECK (status IN ('pending', 'uploaded', 'verified', 'failed')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(session_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_upload_chunks_session ON public.upload_chunks(session_id, chunk_index);

-- 13. Upload Staging Records (Never touches production employees until atomic RPC finalization)
CREATE TABLE IF NOT EXISTS public.upload_staging_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.upload_sessions(id) ON DELETE CASCADE,
  chunk_index INT NOT NULL,
  row_number INT NOT NULL,
  employee_code TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  department_name TEXT DEFAULT '',
  designation_title TEXT DEFAULT '',
  date_of_joining DATE,
  employment_status TEXT DEFAULT 'active',
  monthly_ctc_paise BIGINT NOT NULL DEFAULT 0,
  bank_name TEXT DEFAULT '',
  bank_account_number TEXT DEFAULT '',
  bank_ifsc TEXT DEFAULT '',
  is_valid BOOLEAN NOT NULL DEFAULT TRUE,
  validation_errors JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(session_id, row_number)
);

CREATE INDEX IF NOT EXISTS idx_staging_session_valid ON public.upload_staging_records(session_id, is_valid);
CREATE INDEX IF NOT EXISTS idx_staging_session_chunk ON public.upload_staging_records(session_id, chunk_index);

-- 14. Upload Errors
CREATE TABLE IF NOT EXISTS public.upload_errors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.upload_sessions(id) ON DELETE CASCADE,
  row_number INT NOT NULL,
  employee_code TEXT DEFAULT '',
  field_name TEXT DEFAULT '',
  error_message TEXT NOT NULL,
  raw_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_upload_errors_session ON public.upload_errors(session_id, row_number);

-- 15. Company Settings
CREATE TABLE IF NOT EXISTS public.company_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  company_name TEXT NOT NULL DEFAULT 'PMI Solutions',
  division_name TEXT NOT NULL DEFAULT 'Human resources',
  address TEXT NOT NULL DEFAULT '6th floor, S 11, Solitaire Corporate Park, Chakala, Andheri (East), Mumbai 400093.',
  logo_url TEXT DEFAULT '',
  default_pay_day INT NOT NULL DEFAULT 5 CHECK (default_pay_day BETWEEN 1 AND 28),
  payslip_footer TEXT NOT NULL DEFAULT 'This is a system-generated payslip and does not require a signature.',
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Activity Logs
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT DEFAULT '',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT DEFAULT '',
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON public.activity_logs(created_at DESC);

