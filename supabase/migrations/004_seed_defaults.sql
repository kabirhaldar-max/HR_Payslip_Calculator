-- 004_seed_defaults.sql
-- Default Company Settings, Standard Salary Structure, and Core Departments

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

