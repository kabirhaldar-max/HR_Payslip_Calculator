-- 002_rls_policies.sql
-- Row Level Security Policies & Role Helpers

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT role FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE),
    'viewer'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(allowed_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND is_active = TRUE
      AND role = ANY(allowed_roles)
  );
$$;

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.designations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payslips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payslip_earnings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payslip_deductions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upload_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upload_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upload_staging_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upload_errors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY "Users can view own profile or admins view all" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.has_any_role(ARRAY['super_admin', 'hr_admin']));

CREATE POLICY "Super admins can update profiles" ON public.profiles
  FOR UPDATE USING (public.has_any_role(ARRAY['super_admin', 'hr_admin']));

-- Departments & Designations & Salary Structures & Company Settings
CREATE POLICY "Authenticated users read departments" ON public.departments
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "HR manages departments" ON public.departments
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'hr_admin', 'payroll_manager']));

CREATE POLICY "Authenticated users read designations" ON public.designations
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "HR manages designations" ON public.designations
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'hr_admin', 'payroll_manager']));

CREATE POLICY "Authenticated users read salary structures" ON public.salary_structures
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "Payroll/HR admins manage salary structures" ON public.salary_structures
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'hr_admin', 'payroll_manager']));

CREATE POLICY "Authenticated users read company settings" ON public.company_settings
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "Admins update company settings" ON public.company_settings
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'hr_admin']));

-- Employees
CREATE POLICY "Authenticated users read employees" ON public.employees
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "HR creates/updates employees" ON public.employees
  FOR INSERT WITH CHECK (public.has_any_role(ARRAY['super_admin', 'hr_admin', 'hr_executive', 'payroll_manager']));
CREATE POLICY "HR edits employees" ON public.employees
  FOR UPDATE USING (public.has_any_role(ARRAY['super_admin', 'hr_admin', 'hr_executive', 'payroll_manager']));
CREATE POLICY "Admins delete employees" ON public.employees
  FOR DELETE USING (public.has_any_role(ARRAY['super_admin', 'hr_admin']));

-- Salary Revisions
CREATE POLICY "HR/Payroll read salary revisions" ON public.salary_revisions
  FOR SELECT USING (public.has_any_role(ARRAY['super_admin', 'hr_admin', 'payroll_manager', 'hr_executive', 'viewer']));
CREATE POLICY "HR/Payroll create salary revisions" ON public.salary_revisions
  FOR INSERT WITH CHECK (public.has_any_role(ARRAY['super_admin', 'hr_admin', 'payroll_manager']));

-- Payroll Periods & Payslips
CREATE POLICY "Authenticated users read payroll periods" ON public.payroll_periods
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "Payroll managers manage payroll periods" ON public.payroll_periods
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'hr_admin', 'payroll_manager']));

CREATE POLICY "Authenticated users read payslips" ON public.payslips
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "Payroll/HR generate payslips" ON public.payslips
  FOR INSERT WITH CHECK (public.has_any_role(ARRAY['super_admin', 'hr_admin', 'payroll_manager', 'hr_executive']));
CREATE POLICY "Payroll/HR update payslips" ON public.payslips
  FOR UPDATE USING (public.has_any_role(ARRAY['super_admin', 'hr_admin', 'payroll_manager']));
CREATE POLICY "Admins delete payslips" ON public.payslips
  FOR DELETE USING (public.has_any_role(ARRAY['super_admin', 'hr_admin']));

CREATE POLICY "Authenticated users read payslip earnings" ON public.payslip_earnings
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "Payroll/HR manage payslip earnings" ON public.payslip_earnings
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'hr_admin', 'payroll_manager', 'hr_executive']));

CREATE POLICY "Authenticated users read payslip deductions" ON public.payslip_deductions
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "Payroll/HR manage payslip deductions" ON public.payslip_deductions
  FOR ALL USING (public.has_any_role(ARRAY['super_admin', 'hr_admin', 'payroll_manager', 'hr_executive']));

-- Bulk Upload Staging Tables (owner or admin)
CREATE POLICY "Users read own or admin reads all upload sessions" ON public.upload_sessions
  FOR SELECT USING (uploaded_by = auth.uid() OR public.has_any_role(ARRAY['super_admin', 'hr_admin']));
CREATE POLICY "HR creates upload sessions" ON public.upload_sessions
  FOR INSERT WITH CHECK (
    uploaded_by = auth.uid()
    AND public.has_any_role(ARRAY['super_admin', 'hr_admin', 'hr_executive', 'payroll_manager'])
  );
CREATE POLICY "Owner or admin updates upload sessions" ON public.upload_sessions
  FOR UPDATE USING (uploaded_by = auth.uid() OR public.has_any_role(ARRAY['super_admin', 'hr_admin']));

CREATE POLICY "Owner or admin manages upload chunks" ON public.upload_chunks
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.upload_sessions s
      WHERE s.id = session_id AND (s.uploaded_by = auth.uid() OR public.has_any_role(ARRAY['super_admin', 'hr_admin']))
    )
  );

CREATE POLICY "Owner or admin manages staging records" ON public.upload_staging_records
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.upload_sessions s
      WHERE s.id = session_id AND (s.uploaded_by = auth.uid() OR public.has_any_role(ARRAY['super_admin', 'hr_admin']))
    )
  );

CREATE POLICY "Owner or admin manages upload errors" ON public.upload_errors
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.upload_sessions s
      WHERE s.id = session_id AND (s.uploaded_by = auth.uid() OR public.has_any_role(ARRAY['super_admin', 'hr_admin']))
    )
  );

-- Activity Logs
CREATE POLICY "Authenticated users read activity logs" ON public.activity_logs
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "Authenticated users insert activity logs" ON public.activity_logs
  FOR INSERT TO authenticated WITH CHECK (actor_id = auth.uid());

