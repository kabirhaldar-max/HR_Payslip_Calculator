import { supabase } from '@/supabase/client';
import type { SalaryStructure } from '@/types';

export async function fetchSalaryStructures(): Promise<SalaryStructure[]> {
  const { data, error } = await supabase
    .from('salary_structures')
    .select('*')
    .order('is_default', { ascending: false })
    .order('name');
  if (error) throw error;
  return (data as SalaryStructure[]) ?? [];
}

export type UpsertSalaryStructureInput = Omit<SalaryStructure, 'id' | 'created_at' | 'updated_at'> & {
  id?: string;
};

export async function upsertSalaryStructure(input: UpsertSalaryStructureInput): Promise<SalaryStructure> {
  if (input.is_default) {
    await supabase.from('salary_structures').update({ is_default: false }).neq('id', input.id ?? '');
  }

  const payload = {
    name: input.name.trim(),
    description: input.description.trim(),
    basic_pct: Number(input.basic_pct),
    hra_pct: Number(input.hra_pct),
    incentive_pct: Number(input.incentive_pct),
    special_pct: Number(input.special_pct),
    crgc_value: Number(input.crgc_value),
    crgc_mode: input.crgc_mode,
    tds_value: Number(input.tds_value),
    tds_mode: input.tds_mode,
    leave_value: Number(input.leave_value),
    leave_mode: input.leave_mode,
    auditor_value: Number(input.auditor_value),
    auditor_mode: input.auditor_mode,
    is_default: input.is_default,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { data, error } = await supabase
      .from('salary_structures')
      .update(payload)
      .eq('id', input.id)
      .select()
      .single();
    if (error) throw error;
    return data as SalaryStructure;
  }

  const { data, error } = await supabase.from('salary_structures').insert(payload).select().single();
  if (error) throw error;
  return data as SalaryStructure;
}

export async function deleteSalaryStructure(id: string): Promise<void> {
  const { error } = await supabase.from('salary_structures').delete().eq('id', id);
  if (error) throw error;
}

