import { supabase } from '@/supabase/client';
import type { Department, Designation, Employee, EmploymentStatus } from '@/types';
import { findHighestNumericSuffix, formatEmployeeCode } from '@/utils/codeGenerator';

export interface EmployeeListParams {
  page: number;
  pageSize: number;
  search?: string;
  departmentId?: string;
  status?: string;
  sortBy?: 'full_name' | 'employee_code' | 'date_of_joining' | 'monthly_ctc_paise' | 'created_at';
  sortDir?: 'asc' | 'desc';
}

export interface PaginatedResult<T> {
  rows: T[];
  totalCount: number;
}

export async function fetchEmployees(params: EmployeeListParams): Promise<PaginatedResult<Employee>> {
  const {
    page,
    pageSize,
    search = '',
    departmentId = '',
    status = '',
    sortBy = 'created_at',
    sortDir = 'desc',
  } = params;

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('employees')
    .select(
      '*, departments(id, name, code), designations(id, title), salary_structures(*)',
      { count: 'exact' }
    );

  if (search.trim()) {
    const term = search.trim();
    query = query.or(`full_name.ilike.%${term}%,employee_code.ilike.%${term}%,email.ilike.%${term}%`);
  }
  if (departmentId) {
    query = query.eq('department_id', departmentId);
  }
  if (status) {
    query = query.eq('employment_status', status);
  }

  query = query.order(sortBy, { ascending: sortDir === 'asc' }).range(from, to);

  const { data, count, error } = await query;
  if (error) throw error;

  return {
    rows: (data as Employee[]) ?? [],
    totalCount: count ?? 0,
  };
}

export async function fetchEmployeeById(id: string): Promise<Employee | null> {
  const { data, error } = await supabase
    .from('employees')
    .select('*, departments(id, name, code), designations(id, title), salary_structures(*)')
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  return data as Employee | null;
}

export async function fetchAllActiveEmployeesForSelect(): Promise<Employee[]> {
  const { data, error } = await supabase
    .from('employees')
    .select('*, departments(id, name, code), designations(id, title), salary_structures(*)')
    .eq('employment_status', 'active')
    .order('full_name', { ascending: true })
    .limit(500);

  if (error) throw error;
  return (data as Employee[]) ?? [];
}

export interface UpsertEmployeeInput {
  id?: string;
  employee_code: string;
  full_name: string;
  email: string | null;
  phone: string;
  department_id: string | null;
  designation_id: string | null;
  salary_structure_id: string | null;
  date_of_joining: string;
  employment_status: EmploymentStatus;
  monthly_ctc_paise: number;
  bank_name: string;
  bank_account_number: string;
  bank_ifsc: string;
  pan_number: string;
}

export async function upsertEmployee(input: UpsertEmployeeInput, actorId?: string): Promise<Employee> {
  const payload = {
    employee_code: input.employee_code.trim(),
    full_name: input.full_name.trim(),
    email: input.email?.trim() || null,
    phone: input.phone.trim(),
    department_id: input.department_id || null,
    designation_id: input.designation_id || null,
    salary_structure_id: input.salary_structure_id || null,
    date_of_joining: input.date_of_joining,
    employment_status: input.employment_status,
    monthly_ctc_paise: input.monthly_ctc_paise,
    bank_name: input.bank_name.trim(),
    bank_account_number: input.bank_account_number.trim(),
    bank_ifsc: input.bank_ifsc.trim().toUpperCase(),
    pan_number: input.pan_number.trim().toUpperCase(),
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { data, error } = await supabase
      .from('employees')
      .update(payload)
      .eq('id', input.id)
      .select('*, departments(id, name, code), designations(id, title)')
      .single();
    if (error) throw error;
    return data as Employee;
  }

  const { data, error } = await supabase
    .from('employees')
    .insert({ ...payload, created_by: actorId ?? null })
    .select('*, departments(id, name, code), designations(id, title)')
    .single();
  if (error) throw error;
  return data as Employee;
}

export async function deleteEmployee(id: string): Promise<void> {
  const { error } = await supabase.from('employees').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteEmployeesBulk(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from('employees').delete().in('id', ids);
  if (error) throw error;
}

export async function fetchAllEmployeeCodes(): Promise<string[]> {
  const { data, error } = await supabase.from('employees').select('employee_code').limit(10000);
  if (error) throw error;
  return (data ?? []).map((r) => String(r.employee_code));
}

export async function getNextAvailableEmployeeCode(): Promise<string> {
  const codes = await fetchAllEmployeeCodes();
  const highest = findHighestNumericSuffix(codes, 'PMI');
  const existingSet = new Set(codes.map((c) => c.toUpperCase()));
  let next = highest + 1;
  while (existingSet.has(formatEmployeeCode(next))) {
    next++;
  }
  return formatEmployeeCode(next);
}

export async function fetchDepartments(): Promise<Department[]> {
  const { data, error } = await supabase.from('departments').select('*').order('name');
  if (error) throw error;
  return (data as Department[]) ?? [];
}

export async function fetchDesignations(): Promise<Designation[]> {
  const { data, error } = await supabase.from('designations').select('*').order('title');
  if (error) throw error;
  return (data as Designation[]) ?? [];
}

export async function fetchSalaryRevisions(employeeId: string) {
  const { data, error } = await supabase
    .from('salary_revisions')
    .select('*')
    .eq('employee_id', employeeId)
    .order('effective_date', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

