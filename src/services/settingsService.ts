import { supabase } from '@/supabase/client';
import type { CompanySettings, Profile, UserRole } from '@/types';

export async function fetchCompanySettings(): Promise<CompanySettings | null> {
  const { data, error } = await supabase.from('company_settings').select('*').eq('id', 1).maybeSingle();
  if (error) throw error;
  return data as CompanySettings | null;
}

export async function updateCompanySettings(
  settings: Partial<CompanySettings>,
  actorId?: string
): Promise<CompanySettings> {
  const { data, error } = await supabase
    .from('company_settings')
    .upsert({
      id: 1,
      ...settings,
      updated_by: actorId ?? null,
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) throw error;
  return data as CompanySettings;
}

export async function fetchUserProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data as Profile[]) ?? [];
}

export async function updateUserRole(userId: string, role: UserRole, isActive: boolean): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ role, is_active: isActive, updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) throw error;
}

export async function createDepartment(name: string, code: string, description = ''): Promise<void> {
  const { error } = await supabase.from('departments').insert({ name: name.trim(), code: code.trim().toUpperCase(), description });
  if (error) throw error;
}

