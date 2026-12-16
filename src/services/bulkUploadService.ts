import * as XLSX from 'xlsx';
import { supabase } from '@/supabase/client';
import type { UploadSession } from '@/types';
import type { ParsedStagingRow, WorkerParseResult } from '@/workers/bulkUploadWorker';
import type { PaginatedResult } from './employeeService';

export const DEFAULT_CHUNK_SIZE = 100;

export function downloadSampleEmployeeTemplate(): void {
  const sampleRows = [
    {
      'Employee name': 'Harshita Mehrotra',
      'Employee ID': 'Har25',
      'Doj': '2025-12-04',
      'Team Name': 'Operations',
      'Status': 'Active',
      'Name': 'Harshita M',
      'Monthly CTC / base salary': 25000,
      'Paid Days': 31,
      'Salary Release Status': 'Released',
      'Leave Policy': 'Standard',
      'Hold Due To Attrition Prob': 'No',
      'Basic salary': 100,
      'Basic mode': '%',
      'HRA': 0,
      'HRA mode': '%',
      'Incentive': 0,
      'Incentive mode': '%',
      'Special allowance': 0,
      'Special mode': '%',
      'Attendence Bonus': 1500,
      'Spot Incentive': 1000,
      'Performance Pay': 0,
      'Salary Dispute Last Month Disbursement': 0,
      'CRGC deduction': 5,
      'CRGC mode': '%',
      'TDS': 0,
      'TDS mode': '%',
      'Leave penalty': 0,
      'Leave mode': 'Rs',
      'Auditor Penalty': 0,
      'Auditor mode': 'Rs',
      'Pp/Quality Deduction': 0,
      'Any Advance': 0,
    },
    {
      'Employee name': 'Aarav Kulkarni',
      'Employee ID': 'Aar24',
      'Doj': '2024-06-15',
      'Team Name': 'Finance & Audit',
      'Status': 'Active',
      'Name': 'Aarav K',
      'Monthly CTC / base salary': 42000,
      'Paid Days': 30,
      'Salary Release Status': 'Released',
      'Leave Policy': 'Standard',
      'Hold Due To Attrition Prob': 'No',
      'Basic salary': 60,
      'Basic mode': '%',
      'HRA': 25,
      'HRA mode': '%',
      'Incentive': 2000,
      'Incentive mode': 'Rs',
      'Special allowance': 15,
      'Special mode': '%',
      'Attendence Bonus': 1000,
      'Spot Incentive': 500,
      'Performance Pay': 2500,
      'Salary Dispute Last Month Disbursement': 0,
      'CRGC deduction': 5,
      'CRGC mode': '%',
      'TDS': 10,
      'TDS mode': '%',
      'Leave penalty': 500,
      'Leave mode': 'Rs',
      'Auditor Penalty': 250,
      'Auditor mode': 'Rs',
      'Pp/Quality Deduction': 200,
      'Any Advance': 1000,
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Employees_Template');
  XLSX.writeFile(wb, 'PMI_Employee_Bulk_Upload_Template.xlsx');
}

export async function checkExistingEmployeeCodes(codes: string[]): Promise<Set<string>> {
  const existing = new Set<string>();
  const batchSize = 200;
  for (let i = 0; i < codes.length; i += batchSize) {
    const slice = codes.slice(i, i + batchSize).filter(Boolean);
    if (slice.length === 0) continue;
    const { data, error } = await supabase
      .from('employees')
      .select('employee_code')
      .in('employee_code', slice);
    if (error) throw error;
    for (const row of data ?? []) {
      existing.add(String(row.employee_code).toLowerCase());
    }
  }
  return existing;
}

export async function createUploadSession(
  userId: string | null,
  parsed: WorkerParseResult,
  chunkSize: number
): Promise<UploadSession> {
  const totalChunks = Math.max(1, Math.ceil(parsed.rows.length / chunkSize));
  const idempotencyKey = `${userId || 'local'}:${parsed.fileHash}:${Date.now()}`;

  const { data, error } = await supabase
    .from('upload_sessions')
    .insert({
      uploaded_by: userId,
      file_name: parsed.fileName,
      file_size: parsed.fileSize,
      file_hash: parsed.fileHash,
      total_rows: parsed.totalRows,
      valid_rows: parsed.validRows,
      invalid_rows: parsed.invalidRows,
      duplicate_rows: parsed.duplicateRows,
      total_chunks: totalChunks,
      completed_chunks: 0,
      processed_rows: 0,
      status: 'uploading',
      final_insertion_status: 'pending',
      idempotency_key: idempotencyKey,
    })
    .select()
    .single();

  if (error) throw error;
  return data as UploadSession;
}

export async function fetchServerCompletedChunks(sessionId: string): Promise<number[]> {
  const { data, error } = await supabase
    .from('upload_chunks')
    .select('chunk_index')
    .eq('session_id', sessionId)
    .in('status', ['uploaded', 'verified']);
  if (error) throw error;
  return (data ?? []).map((r) => r.chunk_index as number);
}

async function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });
}

export async function uploadChunkWithRetry(
  sessionId: string,
  chunkIndex: number,
  rows: ParsedStagingRow[],
  signal?: AbortSignal,
  maxRetries = 3
): Promise<void> {
  let attempt = 0;
  while (true) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const idempotencyKey = `${sessionId}:chunk:${chunkIndex}`;

      const stagingPayload = rows.map((r) => ({
        session_id: sessionId,
        chunk_index: chunkIndex,
        row_number: r.row_number,
        employee_code: r.employee_code,
        team_name: r.team_name,
        employment_status: r.employment_status,
        full_name: r.full_name || 'Unknown',
        secondary_name: r.secondary_name,
        date_of_joining: r.date_of_joining,
        monthly_ctc_paise: r.monthly_ctc_paise,
        paid_days: r.paid_days,
        basic_value: r.basic_value,
        basic_mode: r.basic_mode,
        hra_value: r.hra_value,
        hra_mode: r.hra_mode,
        incentive_value: r.incentive_value,
        incentive_mode: r.incentive_mode,
        special_value: r.special_value,
        special_mode: r.special_mode,
        crgc_value: r.crgc_value,
        crgc_mode: r.crgc_mode,
        tds_value: r.tds_value,
        tds_mode: r.tds_mode,
        leave_value: r.leave_value,
        leave_mode: r.leave_mode,
        auditor_value: r.auditor_value,
        auditor_mode: r.auditor_mode,
        salary_release_status: r.salary_release_status,
        auditor_penalty_paise: r.auditor_penalty_paise,
        leave_policy: r.leave_policy,
        hold_due_to_attrition_prob: r.hold_due_to_attrition_prob,
        attendance_bonus_paise: r.attendance_bonus_paise,
        spot_incentive_paise: r.spot_incentive_paise,
        performance_pay_paise: r.performance_pay_paise,
        salary_dispute_disbursement_paise: r.salary_dispute_disbursement_paise,
        pp_quality_deduction_paise: r.pp_quality_deduction_paise,
        any_advance_paise: r.any_advance_paise,
        is_valid: r.is_valid,
        validation_errors: r.validation_errors,
      }));

      const { error: stageErr } = await supabase
        .from('upload_staging_records')
        .upsert(stagingPayload, { onConflict: 'session_id,row_number' });
      if (stageErr) throw stageErr;

      const errorRows = rows.flatMap((r) =>
        r.validation_errors.map((ve) => ({
          session_id: sessionId,
          row_number: r.row_number,
          employee_code: r.employee_code,
          field_name: ve.field,
          error_message: ve.message,
          raw_data: r.raw_data,
        }))
      );
      if (errorRows.length > 0) {
        const { error: errInsertErr } = await supabase.from('upload_errors').insert(errorRows);
        if (errInsertErr) throw errInsertErr;
      }

      const { error: chunkErr } = await supabase.from('upload_chunks').upsert(
        {
          session_id: sessionId,
          chunk_index: chunkIndex,
          chunk_hash: `${chunkIndex}:${rows.length}`,
          row_count: rows.length,
          status: 'verified',
          idempotency_key: idempotencyKey,
        },
        { onConflict: 'session_id,chunk_index' }
      );
      if (chunkErr) throw chunkErr;

      return;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || signal?.aborted) throw err;
      attempt++;
      if (attempt > maxRetries) throw err;
      await sleep(Math.min(1000 * Math.pow(2, attempt - 1), 8000), signal);
    }
  }
}

export async function updateSessionProgress(
  sessionId: string,
  completedChunks: number,
  processedRows: number,
  status: UploadSession['status']
): Promise<void> {
  const { error } = await supabase
    .from('upload_sessions')
    .update({
      completed_chunks: completedChunks,
      processed_rows: processedRows,
      status,
      updated_at: new Date().toISOString(),
    })
    .eq('id', sessionId);
  if (error) throw error;
}

export async function finalizeUploadSession(sessionId: string): Promise<{ inserted_count: number }> {
  const { data, error } = await supabase.rpc('finalize_bulk_upload_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data as { inserted_count: number };
}

export async function cancelUploadSession(sessionId: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_bulk_upload_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
}

export async function deleteUploadSession(sessionId: string): Promise<void> {
  const { error } = await supabase.from('upload_sessions').delete().eq('id', sessionId);
  if (error) throw error;
}

export async function fetchUploadHistory(page: number, pageSize: number): Promise<PaginatedResult<UploadSession>> {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, count, error } = await supabase
    .from('upload_sessions')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) throw error;
  return {
    rows: (data as UploadSession[]) ?? [],
    totalCount: count ?? 0,
  };
}

export interface UploadErrorRecord {
  id: string;
  session_id: string;
  row_number: number;
  employee_code: string;
  field_name: string;
  error_message: string;
  created_at: string;
}

export async function fetchUploadErrors(sessionId: string): Promise<UploadErrorRecord[]> {
  const { data, error } = await supabase
    .from('upload_errors')
    .select('*')
    .eq('session_id', sessionId)
    .order('row_number', { ascending: true })
    .limit(500);
  if (error) throw error;
  return (data as UploadErrorRecord[]) ?? [];
}
