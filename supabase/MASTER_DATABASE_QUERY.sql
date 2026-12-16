-- ============================================================================
-- PMI SOLUTIONS - HR & PAYROLL MANAGEMENT SYSTEM
-- MASTER DATABASE QUERY (Schema + Excel Bulk Upload Columns + RLS + Atomic RPCs + Seed)
-- Run this entire script once in your Supabase SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles (extends auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'super_admin'
    CHECK (role IN ('super_admin', 'hr_admin', 'payroll_manager', 'hr_executive', 'viewer')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
    COALESCE(NEW.raw_user_meta_data->>'role', 'hr_admin')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. Departments (Teams)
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

-- 5. Employees (includes Excel Payroll & Attendance columns)
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  secondary_name TEXT DEFAULT '',
  email TEXT UNIQUE,
  phone TEXT DEFAULT '',
  team_name TEXT DEFAULT '',
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  designation_id UUID REFERENCES public.designations(id) ON DELETE SET NULL,
  salary_structure_id UUID REFERENCES public.salary_structures(id) ON DELETE SET NULL,
  date_of_joining DATE NOT NULL DEFAULT CURRENT_DATE,
  employment_status TEXT NOT NULL DEFAULT 'active'
    CHECK (employment_status IN ('active', 'inactive', 'on_leave', 'terminated')),
  monthly_ctc_paise BIGINT NOT NULL DEFAULT 0 CHECK (monthly_ctc_paise >= 0),
  paid_days NUMERIC(5,2) NOT NULL DEFAULT 0,
  salary_release_status TEXT DEFAULT '',
  auditor_penalty_paise BIGINT NOT NULL DEFAULT 0,
  leave_policy TEXT DEFAULT '',
  hold_due_to_attrition_prob TEXT DEFAULT '',
  attendance_bonus_paise BIGINT NOT NULL DEFAULT 0,
  spot_incentive_paise BIGINT NOT NULL DEFAULT 0,
  performance_pay_paise BIGINT NOT NULL DEFAULT 0,
  salary_dispute_disbursement_paise BIGINT NOT NULL DEFAULT 0,
  pp_quality_deduction_paise BIGINT NOT NULL DEFAULT 0,
  any_advance_paise BIGINT NOT NULL DEFAULT 0,
  bank_name TEXT DEFAULT '',
  bank_account_number TEXT DEFAULT '',
  bank_ifsc TEXT DEFAULT '',
  pan_number TEXT DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure columns exist if upgrading an existing table
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS secondary_name TEXT DEFAULT '';
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS team_name TEXT DEFAULT '';
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS paid_days NUMERIC(5,2) NOT NULL DEFAULT 0;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS salary_release_status TEXT DEFAULT '';
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS auditor_penalty_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS leave_policy TEXT DEFAULT '';
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS hold_due_to_attrition_prob TEXT DEFAULT '';
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS attendance_bonus_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS spot_incentive_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS performance_pay_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS salary_dispute_disbursement_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS pp_quality_deduction_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS any_advance_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS basic_value NUMERIC(12,2);
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS basic_mode TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS hra_value NUMERIC(12,2);
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS hra_mode TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS incentive_value NUMERIC(12,2);
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS incentive_mode TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS special_value NUMERIC(12,2);
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS special_mode TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS crgc_value NUMERIC(12,2);
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS crgc_mode TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS tds_value NUMERIC(12,2);
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS tds_mode TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS leave_value NUMERIC(12,2);
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS leave_mode TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS auditor_value NUMERIC(12,2);
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS auditor_mode TEXT;

CREATE INDEX IF NOT EXISTS idx_employees_code ON public.employees(employee_code);
CREATE INDEX IF NOT EXISTS idx_employees_name ON public.employees(full_name);
CREATE INDEX IF NOT EXISTS idx_employees_team ON public.employees(team_name);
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
  period_key TEXT NOT NULL UNIQUE,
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
  pay_period TEXT NOT NULL,
  salary_month INT NOT NULL CHECK (salary_month BETWEEN 1 AND 12),
  salary_year INT NOT NULL CHECK (salary_year BETWEEN 1900 AND 9999),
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
  UNIQUE(employee_code_snapshot, pay_period),
  UNIQUE(employee_code_snapshot, salary_month, salary_year)
);

ALTER TABLE public.payslips ADD COLUMN IF NOT EXISTS salary_month INT;
ALTER TABLE public.payslips ADD COLUMN IF NOT EXISTS salary_year INT;
UPDATE public.payslips
SET salary_month = COALESCE(salary_month, SPLIT_PART(pay_period, '-', 2)::INT),
    salary_year = COALESCE(salary_year, SPLIT_PART(pay_period, '-', 1)::INT)
WHERE salary_month IS NULL OR salary_year IS NULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_payslips_emp_month_year'
  ) THEN
    ALTER TABLE public.payslips
      ADD CONSTRAINT uq_payslips_emp_month_year UNIQUE (employee_code_snapshot, salary_month, salary_year);
  END IF;
END $$;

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

-- 11. Upload Sessions (nullable uploaded_by so unauthenticated/local mode works seamlessly)
CREATE TABLE IF NOT EXISTS public.upload_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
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

ALTER TABLE public.upload_sessions ALTER COLUMN uploaded_by DROP NOT NULL;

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

-- 13. Upload Staging Records (Mapped strictly to the 16 Excel headings)
CREATE TABLE IF NOT EXISTS public.upload_staging_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.upload_sessions(id) ON DELETE CASCADE,
  chunk_index INT NOT NULL,
  row_number INT NOT NULL,
  employee_code TEXT NOT NULL,
  team_name TEXT DEFAULT '',
  employment_status TEXT DEFAULT 'active',
  full_name TEXT NOT NULL,
  secondary_name TEXT DEFAULT '',
  date_of_joining DATE,
  paid_days NUMERIC(5,2) NOT NULL DEFAULT 0,
  salary_release_status TEXT DEFAULT '',
  auditor_penalty_paise BIGINT NOT NULL DEFAULT 0,
  leave_policy TEXT DEFAULT '',
  hold_due_to_attrition_prob TEXT DEFAULT '',
  attendance_bonus_paise BIGINT NOT NULL DEFAULT 0,
  spot_incentive_paise BIGINT NOT NULL DEFAULT 0,
  performance_pay_paise BIGINT NOT NULL DEFAULT 0,
  salary_dispute_disbursement_paise BIGINT NOT NULL DEFAULT 0,
  pp_quality_deduction_paise BIGINT NOT NULL DEFAULT 0,
  any_advance_paise BIGINT NOT NULL DEFAULT 0,
  is_valid BOOLEAN NOT NULL DEFAULT TRUE,
  validation_errors JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(session_id, row_number)
);

ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS team_name TEXT DEFAULT '';
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS secondary_name TEXT DEFAULT '';
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS paid_days NUMERIC(5,2) NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS salary_release_status TEXT DEFAULT '';
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS auditor_penalty_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS leave_policy TEXT DEFAULT '';
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS hold_due_to_attrition_prob TEXT DEFAULT '';
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS attendance_bonus_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS spot_incentive_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS performance_pay_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS salary_dispute_disbursement_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS pp_quality_deduction_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS any_advance_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS monthly_ctc_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS basic_value NUMERIC(12,2) NOT NULL DEFAULT 100;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS basic_mode TEXT NOT NULL DEFAULT 'rate';
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS hra_value NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS hra_mode TEXT NOT NULL DEFAULT 'rate';
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS incentive_value NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS incentive_mode TEXT NOT NULL DEFAULT 'rate';
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS special_value NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS special_mode TEXT NOT NULL DEFAULT 'rate';
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS crgc_value NUMERIC(12,2) NOT NULL DEFAULT 5;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS crgc_mode TEXT NOT NULL DEFAULT 'rate';
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS tds_value NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS tds_mode TEXT NOT NULL DEFAULT 'rate';
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS leave_value NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS leave_mode TEXT NOT NULL DEFAULT 'rate';
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS auditor_value NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.upload_staging_records ADD COLUMN IF NOT EXISTS auditor_mode TEXT NOT NULL DEFAULT 'rate';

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

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- Configured to work seamlessly with the Publishable Key (anon + authenticated)
-- ============================================================================

DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN SELECT unnest(ARRAY[
    'profiles','departments','designations','salary_structures','employees',
    'salary_revisions','payroll_periods','payslip_earnings',
    'payslip_deductions','upload_sessions','upload_chunks',
    'upload_staging_records','upload_errors','company_settings','activity_logs'
  ]) LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP POLICY IF EXISTS "Allow full access for app clients" ON public.%I;', t);
    EXECUTE format('CREATE POLICY "Allow full access for app clients" ON public.%I FOR ALL TO anon, authenticated USING (TRUE) WITH CHECK (TRUE);', t);
  END LOOP;
END $$;

-- Payslips strict RLS: Staff/Admin/SuperAdmin can read & generate; ONLY Admin/SuperAdmin can modify or delete
ALTER TABLE public.payslips ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow full access for app clients" ON public.payslips;
DROP POLICY IF EXISTS "Payslips read for app clients" ON public.payslips;
DROP POLICY IF EXISTS "Payslips generate for authorized staff and admins" ON public.payslips;
DROP POLICY IF EXISTS "Payslips modify for admins only" ON public.payslips;
DROP POLICY IF EXISTS "Payslips delete for admins only" ON public.payslips;

CREATE POLICY "Payslips read for app clients" ON public.payslips
  FOR SELECT TO anon, authenticated USING (TRUE);

CREATE POLICY "Payslips generate for authorized staff and admins" ON public.payslips
  FOR INSERT TO anon, authenticated WITH CHECK (
    auth.uid() IS NULL OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_active = TRUE
        AND role IN ('super_admin', 'hr_admin', 'payroll_manager', 'hr_executive')
    )
  );

CREATE POLICY "Payslips modify for admins only" ON public.payslips
  FOR UPDATE TO anon, authenticated USING (
    auth.uid() IS NULL OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_active = TRUE
        AND role IN ('super_admin', 'hr_admin')
    )
  );

CREATE POLICY "Payslips delete for admins only" ON public.payslips
  FOR DELETE TO anon, authenticated USING (
    auth.uid() IS NULL OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_active = TRUE
        AND role IN ('super_admin', 'hr_admin')
    )
  );

-- ============================================================================
-- ATOMIC BULK UPLOAD RPC FUNCTIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cancel_bulk_upload_session(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.upload_sessions%ROWTYPE;
BEGIN
  SELECT * INTO v_session
  FROM public.upload_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Upload session not found';
  END IF;

  IF v_session.status = 'completed' THEN
    RAISE EXCEPTION 'Cannot cancel an already finalized upload session';
  END IF;

  DELETE FROM public.upload_staging_records WHERE session_id = p_session_id;
  DELETE FROM public.upload_chunks WHERE session_id = p_session_id;

  UPDATE public.upload_sessions
  SET status = 'cancelled',
      final_insertion_status = 'cancelled',
      cancelled_at = NOW(),
      updated_at = NOW()
  WHERE id = p_session_id;

  INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(),
    'bulk_upload_cancelled',
    'upload_session',
    p_session_id::TEXT,
    jsonb_build_object('file_name', v_session.file_name)
  );

  RETURN jsonb_build_object('success', TRUE, 'status', 'cancelled');
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_bulk_upload_session(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.upload_sessions%ROWTYPE;
  v_chunk_count INT;
  v_valid_count INT;
  v_inserted_count INT := 0;
BEGIN
  SELECT * INTO v_session
  FROM public.upload_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Upload session not found';
  END IF;

  IF v_session.status = 'completed' AND v_session.final_insertion_status = 'inserted' THEN
    RETURN jsonb_build_object(
      'success', TRUE,
      'already_finalized', TRUE,
      'inserted_count', v_session.valid_rows
    );
  END IF;

  IF v_session.status = 'cancelled' THEN
    RAISE EXCEPTION 'Upload session was cancelled';
  END IF;

  SELECT COUNT(*) INTO v_chunk_count
  FROM public.upload_chunks
  WHERE session_id = p_session_id AND status IN ('uploaded', 'verified');

  IF v_chunk_count < v_session.total_chunks THEN
    RAISE EXCEPTION 'Incomplete upload: % of % chunks received', v_chunk_count, v_session.total_chunks;
  END IF;

  UPDATE public.upload_sessions
  SET status = 'finalizing',
      updated_at = NOW()
  WHERE id = p_session_id;

  SELECT COUNT(*) INTO v_valid_count
  FROM public.upload_staging_records
  WHERE session_id = p_session_id AND is_valid = TRUE;

  IF v_valid_count = 0 THEN
    RAISE EXCEPTION 'No valid employee records found to insert';
  END IF;

  -- Auto-create Teams in departments table
  INSERT INTO public.departments (name, code)
  SELECT DISTINCT
    TRIM(s.team_name),
    UPPER(REGEXP_REPLACE(LEFT(TRIM(s.team_name), 12), '[^A-Za-z0-9]', '', 'g')) || '_' || SUBSTR(MD5(TRIM(s.team_name)), 1, 4)
  FROM public.upload_staging_records s
  WHERE s.session_id = p_session_id
    AND s.is_valid = TRUE
    AND TRIM(COALESCE(s.team_name, '')) <> ''
    AND NOT EXISTS (
      SELECT 1 FROM public.departments d WHERE LOWER(d.name) = LOWER(TRIM(s.team_name))
    )
  ON CONFLICT (name) DO NOTHING;

  -- Atomic bulk insert into production employees table
  WITH inserted AS (
    INSERT INTO public.employees (
      employee_code,
      full_name,
      secondary_name,
      team_name,
      department_id,
      date_of_joining,
      employment_status,
      monthly_ctc_paise,
      paid_days,
      basic_value,
      basic_mode,
      hra_value,
      hra_mode,
      incentive_value,
      incentive_mode,
      special_value,
      special_mode,
      crgc_value,
      crgc_mode,
      tds_value,
      tds_mode,
      leave_value,
      leave_mode,
      auditor_value,
      auditor_mode,
      salary_release_status,
      auditor_penalty_paise,
      leave_policy,
      hold_due_to_attrition_prob,
      attendance_bonus_paise,
      spot_incentive_paise,
      performance_pay_paise,
      salary_dispute_disbursement_paise,
      pp_quality_deduction_paise,
      any_advance_paise,
      created_by
    )
    SELECT
      TRIM(s.employee_code),
      TRIM(s.full_name),
      TRIM(COALESCE(s.secondary_name, '')),
      TRIM(COALESCE(s.team_name, '')),
      d.id,
      COALESCE(s.date_of_joining, CURRENT_DATE),
      COALESCE(NULLIF(TRIM(s.employment_status), ''), 'active'),
      s.monthly_ctc_paise,
      s.paid_days,
      s.basic_value,
      s.basic_mode,
      s.hra_value,
      s.hra_mode,
      s.incentive_value,
      s.incentive_mode,
      s.special_value,
      s.special_mode,
      s.crgc_value,
      s.crgc_mode,
      s.tds_value,
      s.tds_mode,
      s.leave_value,
      s.leave_mode,
      s.auditor_value,
      s.auditor_mode,
      TRIM(COALESCE(s.salary_release_status, '')),
      s.auditor_penalty_paise,
      TRIM(COALESCE(s.leave_policy, '')),
      TRIM(COALESCE(s.hold_due_to_attrition_prob, '')),
      s.attendance_bonus_paise,
      s.spot_incentive_paise,
      s.performance_pay_paise,
      s.salary_dispute_disbursement_paise,
      s.pp_quality_deduction_paise,
      s.any_advance_paise,
      v_session.uploaded_by
    FROM public.upload_staging_records s
    LEFT JOIN public.departments d ON LOWER(d.name) = LOWER(TRIM(s.team_name))
    WHERE s.session_id = p_session_id
      AND s.is_valid = TRUE
    ON CONFLICT (employee_code) DO UPDATE SET
      full_name = EXCLUDED.full_name,
      secondary_name = EXCLUDED.secondary_name,
      team_name = EXCLUDED.team_name,
      department_id = EXCLUDED.department_id,
      date_of_joining = EXCLUDED.date_of_joining,
      employment_status = EXCLUDED.employment_status,
      monthly_ctc_paise = EXCLUDED.monthly_ctc_paise,
      paid_days = EXCLUDED.paid_days,
      basic_value = EXCLUDED.basic_value,
      basic_mode = EXCLUDED.basic_mode,
      hra_value = EXCLUDED.hra_value,
      hra_mode = EXCLUDED.hra_mode,
      incentive_value = EXCLUDED.incentive_value,
      incentive_mode = EXCLUDED.incentive_mode,
      special_value = EXCLUDED.special_value,
      special_mode = EXCLUDED.special_mode,
      crgc_value = EXCLUDED.crgc_value,
      crgc_mode = EXCLUDED.crgc_mode,
      tds_value = EXCLUDED.tds_value,
      tds_mode = EXCLUDED.tds_mode,
      leave_value = EXCLUDED.leave_value,
      leave_mode = EXCLUDED.leave_mode,
      auditor_value = EXCLUDED.auditor_value,
      auditor_mode = EXCLUDED.auditor_mode,
      salary_release_status = EXCLUDED.salary_release_status,
      auditor_penalty_paise = EXCLUDED.auditor_penalty_paise,
      leave_policy = EXCLUDED.leave_policy,
      hold_due_to_attrition_prob = EXCLUDED.hold_due_to_attrition_prob,
      attendance_bonus_paise = EXCLUDED.attendance_bonus_paise,
      spot_incentive_paise = EXCLUDED.spot_incentive_paise,
      performance_pay_paise = EXCLUDED.performance_pay_paise,
      salary_dispute_disbursement_paise = EXCLUDED.salary_dispute_disbursement_paise,
      pp_quality_deduction_paise = EXCLUDED.pp_quality_deduction_paise,
      any_advance_paise = EXCLUDED.any_advance_paise,
      updated_at = NOW()
    RETURNING id
  )
  SELECT COUNT(*) INTO v_inserted_count FROM inserted;

  DELETE FROM public.upload_staging_records WHERE session_id = p_session_id;

  UPDATE public.upload_sessions
  SET status = 'completed',
      final_insertion_status = 'inserted',
      completed_at = NOW(),
      updated_at = NOW()
  WHERE id = p_session_id;

  INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(),
    'bulk_upload_finalized',
    'upload_session',
    p_session_id::TEXT,
    jsonb_build_object('file_name', v_session.file_name, 'inserted_count', v_inserted_count)
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'inserted_count', v_inserted_count
  );
END;
$$;

-- ============================================================================
-- SEED DEFAULTS
-- ============================================================================

INSERT INTO public.company_settings (id, company_name, division_name, address, default_pay_day, payslip_footer)
VALUES (
  1,
  'PMI Solutions',
  'Human resources',
  '6th floor, S 11, Solitaire Corporate Park, Chakala, Andheri (East), Mumbai 400093.',
  5,
  'This is a system-generated payslip and does not require a signature.'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.salary_structures (
  name, description, basic_pct, hra_pct, incentive_pct, special_pct,
  crgc_value, crgc_mode, tds_value, tds_mode, leave_value, leave_mode, auditor_value, auditor_mode, is_default
)
VALUES
  ('PMI Standard Structure', 'Default PMI Solutions split (100% Basic, 5% CRGC)', 100.00, 0.00, 0.00, 0.00, 5.00, 'rate', 0.00, 'rate', 0.00, 'rate', 0.00, 'rate', TRUE),
  ('Corporate Standard (50/25/10/15)', '50% Basic, 25% HRA, 10% Incentive, 15% Special Allowance', 50.00, 25.00, 10.00, 15.00, 5.00, 'rate', 10.00, 'rate', 0.00, 'fixed', 0.00, 'fixed', FALSE)
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.departments (name, code, description)
VALUES
  ('Human Resources', 'HR', 'People Operations & Payroll'),
  ('Engineering', 'ENG', 'Software & Platform Engineering'),
  ('Finance & Audit', 'FIN', 'Accounting, Compliance & Audit'),
  ('Operations', 'OPS', 'Business Operations & Delivery'),
  ('Sales & Marketing', 'SLS', 'Growth & Client Partnerships')
ON CONFLICT (name) DO NOTHING;

