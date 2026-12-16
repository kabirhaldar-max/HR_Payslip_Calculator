import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  UploadCloud,
  Download,
  Play,
  XCircle,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  History,
} from 'lucide-react';
import {
  cancelUploadSession,
  createUploadSession,
  DEFAULT_CHUNK_SIZE,
  downloadSampleEmployeeTemplate,
  fetchServerCompletedChunks,
  finalizeUploadSession,
  updateSessionProgress,
  uploadChunkWithRetry,
} from '@/services/bulkUploadService';
import { fetchAllEmployeeCodes } from '@/services/employeeService';
import { findHighestNumericSuffix, formatEmployeeCode } from '@/utils/codeGenerator';
import {
  getLatestPersistedUploadForUser,
  removePersistedUpload,
  savePersistedUpload,
  type PersistedUploadState,
} from '@/utils/uploadIndexedDb';
import type { ParsedStagingRow, WorkerParseResult } from '@/workers/bulkUploadWorker';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { translateError } from '@/utils/errorTranslator';
import { formatRupees } from '@/utils/payslipMath';
import { Pagination } from '@/components/common/Pagination';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatusBadge } from '@/components/common/StatusBadge';

type UploadStage =
  | 'idle'
  | 'parsing'
  | 'preview'
  | 'uploading'
  | 'interrupted'
  | 'finalizing'
  | 'completed'
  | 'cancelled';

export const BulkUploadPage: React.FC = () => {
  const { user, can } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [stage, setStage] = useState<UploadStage>('idle');
  const [parsed, setParsed] = useState<WorkerParseResult | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [chunkSize] = useState(DEFAULT_CHUNK_SIZE);
  const [completedChunks, setCompletedChunks] = useState<number[]>([]);
  const [totalChunks, setTotalChunks] = useState(0);
  const [etaSeconds, setEtaSeconds] = useState<number | null>(null);
  const [errorBanner, setErrorBanner] = useState('');
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [resumableDraft, setResumableDraft] = useState<PersistedUploadState | null>(null);
  const [insertedCount, setInsertedCount] = useState<number | null>(null);

  const [previewPage, setPreviewPage] = useState(1);
  const previewPageSize = 20;

  const effectiveUserId = user?.id ?? 'local-admin';

  // Check IndexedDB on mount for any interrupted upload session
  useEffect(() => {
    getLatestPersistedUploadForUser(effectiveUserId).then((draft) => {
      if (draft && draft.completedChunkIndices.length < draft.totalChunks) {
        setResumableDraft(draft);
      } else if (draft) {
        setResumableDraft(draft);
      }
    });
  }, [effectiveUserId]);

  const handleFileSelected = async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ext || !['xlsx', 'xls', 'csv'].includes(ext)) {
      notify('Unsupported file format. Please upload .xlsx, .xls, or .csv.', 'error');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      notify('File exceeds 25 MB limit.', 'error');
      return;
    }

    setErrorBanner('');
    setInsertedCount(null);
    setStage('parsing');

    try {
      const buffer = await file.arrayBuffer();
      const worker = new Worker(new URL('../../workers/bulkUploadWorker.ts', import.meta.url), {
        type: 'module',
      });

      const result = await new Promise<WorkerParseResult>((resolve, reject) => {
        worker.onmessage = (e) => {
          worker.terminate();
          if (e.data.type === 'success') resolve(e.data.payload);
          else reject(new Error(e.data.error));
        };
        worker.onerror = (err) => {
          worker.terminate();
          reject(new Error(err.message || 'Worker failed to parse file.'));
        };
        worker.postMessage({ fileName: file.name, fileSize: file.size, buffer }, [buffer]);
      });

      // Ensure zero duplicate Employee IDs: check DB highest ID and auto-increment +1 for missing or colliding IDs
      let existingDbCodes: string[] = [];
      try {
        existingDbCodes = await fetchAllEmployeeCodes();
      } catch {
        existingDbCodes = [];
      }

      const usedCodes = new Set(existingDbCodes.map((c) => c.trim().toLowerCase()));
      let nextSeq = findHighestNumericSuffix(existingDbCodes, 'PMI');

      let validCount = 0;
      let invalidCount = 0;
      let dupCount = 0;

      const resolvedRows: ParsedStagingRow[] = result.rows.map((row) => {
        // Remove any in-file duplicate Employee ID error since we auto-assign highest + 1
        const filteredErrors = row.validation_errors.filter((e) => e.field !== 'Employee ID');
        let finalCode = row.employee_code.trim();

        if (!row.has_explicit_code || !finalCode || usedCodes.has(finalCode.toLowerCase())) {
          do {
            nextSeq++;
            finalCode = formatEmployeeCode(nextSeq, 'PMI', 3);
          } while (usedCodes.has(finalCode.toLowerCase()));
        }

        usedCodes.add(finalCode.toLowerCase());
        const isValid = filteredErrors.length === 0;
        if (isValid) validCount++;
        else invalidCount++;

        return {
          ...row,
          employee_code: finalCode,
          is_duplicate: false,
          is_valid: isValid,
          validation_errors: filteredErrors,
        };
      });

      const resolvedResult: WorkerParseResult = {
        ...result,
        validRows: validCount,
        invalidRows: invalidCount,
        duplicateRows: dupCount,
        rows: resolvedRows,
      };

      setParsed(resolvedResult);
      setPreviewPage(1);
      setSessionId(null);
      setCompletedChunks([]);
      setTotalChunks(Math.max(1, Math.ceil(resolvedResult.rows.length / chunkSize)));
      setStage('preview');
    } catch (err) {
      setErrorBanner(translateError(err));
      setStage('idle');
    }
  };

  const runChunkedUpload = async (
    activeSessionId: string,
    rows: ParsedStagingRow[],
    alreadyCompleted: number[],
    meta: { fileName: string; fileSize: number; fileHash: string; totalRows: number; validRows: number; invalidRows: number; duplicateRows: number }
  ) => {
    const chunksTotal = Math.max(1, Math.ceil(rows.length / chunkSize));
    setTotalChunks(chunksTotal);
    setStage('uploading');
    setErrorBanner('');

    const controller = new AbortController();
    abortRef.current = controller;

    // Verify server-side completed chunks to prevent duplicate chunk uploads
    const serverCompleted = await fetchServerCompletedChunks(activeSessionId);
    const completedSet = new Set<number>([...alreadyCompleted, ...serverCompleted]);
    setCompletedChunks(Array.from(completedSet));

    const startTime = Date.now();
    let uploadedThisRun = 0;
    const remainingChunksCount = chunksTotal - completedSet.size;

    try {
      for (let idx = 0; idx < chunksTotal; idx++) {
        if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        if (completedSet.has(idx)) continue;

        const slice = rows.slice(idx * chunkSize, (idx + 1) * chunkSize);
        await uploadChunkWithRetry(activeSessionId, idx, slice, controller.signal);

        completedSet.add(idx);
        uploadedThisRun++;
        const completedArr = Array.from(completedSet);
        setCompletedChunks(completedArr);

        const processedRows = Math.min(rows.length, completedArr.length * chunkSize);

        // Estimate remaining time
        const elapsedSec = (Date.now() - startTime) / 1000;
        if (uploadedThisRun > 0) {
          const secPerChunk = elapsedSec / uploadedThisRun;
          setEtaSeconds(Math.max(0, Math.round(secPerChunk * (remainingChunksCount - uploadedThisRun))));
        }

        // Persist resumable state in IndexedDB
        await savePersistedUpload({
          sessionId: activeSessionId,
          userId: effectiveUserId,
          fileName: meta.fileName,
          fileSize: meta.fileSize,
          fileHash: meta.fileHash,
          chunkSize,
          totalRows: meta.totalRows,
          validRows: meta.validRows,
          invalidRows: meta.invalidRows,
          duplicateRows: meta.duplicateRows,
          totalChunks: chunksTotal,
          completedChunkIndices: completedArr,
          rows,
          updatedAt: new Date().toISOString(),
        });

        await updateSessionProgress(
          activeSessionId,
          completedArr.length,
          processedRows,
          completedArr.length === chunksTotal ? 'uploaded' : 'uploading'
        );
      }

      // All chunks verified -> separate atomic finalization stage
      setStage('finalizing');
      setEtaSeconds(null);
      const res = await finalizeUploadSession(activeSessionId);

      await removePersistedUpload(activeSessionId);
      setResumableDraft(null);
      setInsertedCount(res.inserted_count);
      setStage('completed');
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['upload-history'] });
      notify(`Bulk upload finalized! ${res.inserted_count} employees inserted atomically.`, 'success');
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return;
      }
      setErrorBanner(translateError(err, 'Upload interrupted. You can resume from the last completed chunk.'));
      setStage('interrupted');
      notify('Upload interrupted. Progress saved in browser for resumption.', 'warning');
    }
  };

  const handleStartUpload = async () => {
    if (!parsed) return;
    if (parsed.validRows === 0) {
      notify('There are no valid rows ready for upload.', 'error');
      return;
    }

    try {
      const session = await createUploadSession(user?.id ?? null, parsed, chunkSize);
      setSessionId(session.id);

      await savePersistedUpload({
        sessionId: session.id,
        userId: effectiveUserId,
        fileName: parsed.fileName,
        fileSize: parsed.fileSize,
        fileHash: parsed.fileHash,
        chunkSize,
        totalRows: parsed.totalRows,
        validRows: parsed.validRows,
        invalidRows: parsed.invalidRows,
        duplicateRows: parsed.duplicateRows,
        totalChunks: session.total_chunks,
        completedChunkIndices: [],
        rows: parsed.rows,
        updatedAt: new Date().toISOString(),
      });

      await runChunkedUpload(session.id, parsed.rows, [], parsed);
    } catch (err) {
      setErrorBanner(translateError(err));
      setStage('interrupted');
    }
  };

  const handleResumeDraft = async (draft: PersistedUploadState) => {
    setParsed({
      fileName: draft.fileName,
      fileSize: draft.fileSize,
      fileHash: draft.fileHash,
      totalRows: draft.totalRows,
      validRows: draft.validRows,
      invalidRows: draft.invalidRows,
      duplicateRows: draft.duplicateRows,
      rows: draft.rows,
    });
    setSessionId(draft.sessionId);
    setCompletedChunks(draft.completedChunkIndices);
    setTotalChunks(draft.totalChunks);
    setResumableDraft(null);

    await runChunkedUpload(draft.sessionId, draft.rows, draft.completedChunkIndices, draft);
  };

  const handleConfirmCancel = async () => {
    setCancelling(true);
    try {
      abortRef.current?.abort();
      if (sessionId) {
        await cancelUploadSession(sessionId);
        await removePersistedUpload(sessionId);
      }
      setResumableDraft(null);
      setStage('cancelled');
      queryClient.invalidateQueries({ queryKey: ['upload-history'] });
      notify('Upload cancelled. Temporary staging data cleaned up; production employees untouched.', 'info');
    } catch (err) {
      notify(translateError(err), 'error');
    } finally {
      setCancelling(false);
      setCancelDialogOpen(false);
    }
  };

  const chunkProgressPct = totalChunks > 0 ? Math.round((completedChunks.length / totalChunks) * 100) : 0;
  const processedRecords = parsed ? Math.min(parsed.totalRows, completedChunks.length * chunkSize) : 0;
  const remainingRecords = parsed ? Math.max(0, parsed.totalRows - processedRecords) : 0;

  const previewRows = useMemo(() => {
    if (!parsed) return [];
    const start = (previewPage - 1) * previewPageSize;
    return parsed.rows.slice(start, start + previewPageSize);
  }, [parsed, previewPage]);

  if (!can('bulk_upload:run')) {
    return (
      <div className="panel panel-body">
        <div className="alert alert-warning">You do not have permission to perform bulk employee uploads.</div>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Bulk Employee Upload</h1>
          <p className="page-subtitle">
            Resumable, chunked staging upload with Web Worker validation and atomic database finalization.
          </p>
        </div>
        <div className="page-actions">
          <Link to="/upload-history" className="btn btn-secondary">
            <History size={16} /> Upload History
          </Link>
          <button type="button" className="btn btn-secondary" onClick={downloadSampleEmployeeTemplate}>
            <Download size={16} /> Download Sample Excel
          </button>
        </div>
      </div>

      {resumableDraft && stage === 'idle' && (
        <div className="alert alert-info" style={{ marginBottom: '20px', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong>Interrupted upload session found</strong>
            <div style={{ fontSize: '13px', marginTop: '3px' }}>
              File: <strong>{resumableDraft.fileName}</strong> ({resumableDraft.completedChunkIndices.length} / {resumableDraft.totalChunks} chunks uploaded)
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => handleResumeDraft(resumableDraft)}>
              <RefreshCw size={14} /> Resume Upload
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                await removePersistedUpload(resumableDraft.sessionId);
                setResumableDraft(null);
              }}
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {errorBanner && (
        <div className="alert alert-danger" style={{ marginBottom: '20px' }}>
          <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* Upload Dropzone */}
      {(stage === 'idle' || stage === 'completed' || stage === 'cancelled') && (
        <div className="panel" style={{ marginBottom: '20px' }}>
          <div className="panel-body" style={{ textAlign: 'center', padding: '42px 24px' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileSelected(file);
                e.target.value = '';
              }}
            />
            <div className="kpi-icon" style={{ width: '52px', height: '52px', margin: '0 auto 14px' }}>
              <UploadCloud size={26} />
            </div>
            <h2>Select Excel or CSV file</h2>
            <p className="form-hint" style={{ maxWidth: '480px', margin: '8px auto 18px' }}>
              Supports <strong>.xlsx</strong>, <strong>.xls</strong>, and <strong>.csv</strong>. Files are parsed in a background Web Worker and staged safely before atomic insertion.
            </p>
            <button type="button" className="btn btn-primary" onClick={() => fileInputRef.current?.click()}>
              <UploadCloud size={16} /> Choose Spreadsheet
            </button>

            {stage === 'completed' && insertedCount !== null && (
              <div className="alert alert-success" style={{ marginTop: '20px', justifyContent: 'center' }}>
                <CheckCircle2 size={18} />
                <span>
                  Upload finalized! <strong>{insertedCount}</strong> employee records inserted into production database.
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {stage === 'parsing' && (
        <div className="panel panel-body" style={{ textAlign: 'center', padding: '40px' }}>
          <h3>Parsing &amp; validating spreadsheet in background worker...</h3>
          <p className="form-hint" style={{ marginTop: '6px' }}>Your browser remains responsive while rows are validated.</p>
        </div>
      )}

      {/* Progress & Controls during active/interrupted/finalizing states */}
      {(stage === 'uploading' || stage === 'interrupted' || stage === 'finalizing') && parsed && (
        <div className="panel" style={{ marginBottom: '20px' }}>
          <div className="panel-header">
            <div>
              <h2>
                {stage === 'finalizing'
                  ? 'Finalizing Atomic Database Transaction...'
                  : stage === 'interrupted'
                  ? 'Upload Interrupted (Resumable)'
                  : 'Upload in Progress'}
              </h2>
              <span style={{ fontSize: '12.5px', color: 'var(--text-subtle)' }}>
                Session ID: {sessionId} · File: {parsed.fileName}
              </span>
            </div>
            <StatusBadge status={stage === 'interrupted' ? 'failed' : stage} />
          </div>
          <div className="panel-body" style={{ display: 'grid', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 650 }}>
              <span>
                {stage === 'finalizing'
                  ? '100% chunks staged — committing production transaction...'
                  : `Chunk Upload Progress: ${chunkProgressPct}%`}
              </span>
              {etaSeconds !== null && stage === 'uploading' && (
                <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>Est. remaining: ~{etaSeconds}s</span>
              )}
            </div>
            <div className="progress-track" style={{ height: '14px' }}>
              <div className="progress-fill" style={{ width: `${chunkProgressPct}%` }} />
            </div>
            <div className="grid-kpi" style={{ marginBottom: 0 }}>
              <div className="kpi-card" style={{ padding: '12px 14px' }}>
                <span className="kpi-label">Processed</span>
                <strong style={{ fontSize: '18px' }}>{processedRecords.toLocaleString('en-IN')} / {parsed.totalRows.toLocaleString('en-IN')}</strong>
              </div>
              <div className="kpi-card" style={{ padding: '12px 14px' }}>
                <span className="kpi-label">Remaining</span>
                <strong style={{ fontSize: '18px' }}>{remainingRecords.toLocaleString('en-IN')}</strong>
              </div>
              <div className="kpi-card" style={{ padding: '12px 14px' }}>
                <span className="kpi-label">Valid Records</span>
                <strong style={{ fontSize: '18px', color: 'var(--color-success)' }}>{parsed.validRows.toLocaleString('en-IN')}</strong>
              </div>
              <div className="kpi-card" style={{ padding: '12px 14px' }}>
                <span className="kpi-label">Failed Validation</span>
                <strong style={{ fontSize: '18px', color: 'var(--color-danger)' }}>{parsed.invalidRows.toLocaleString('en-IN')}</strong>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              {stage === 'interrupted' && sessionId && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => runChunkedUpload(sessionId, parsed.rows, completedChunks, parsed)}
                >
                  <RefreshCw size={15} /> Resume Upload
                </button>
              )}
              {stage !== 'finalizing' && (
                <button type="button" className="btn btn-danger" onClick={() => setCancelDialogOpen(true)}>
                  <XCircle size={15} /> Cancel Upload
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Preview & Validation Summary */}
      {parsed && stage === 'preview' && (
        <>
          <div className="grid-kpi">
            <div className="kpi-card">
              <span className="kpi-label">Total Rows</span>
              <div className="kpi-value">{parsed.totalRows.toLocaleString('en-IN')}</div>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Valid Rows</span>
              <div className="kpi-value" style={{ color: 'var(--color-success)' }}>{parsed.validRows.toLocaleString('en-IN')}</div>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Invalid Rows</span>
              <div className="kpi-value" style={{ color: 'var(--color-danger)' }}>{parsed.invalidRows.toLocaleString('en-IN')}</div>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Duplicate Rows</span>
              <div className="kpi-value" style={{ color: 'var(--color-warning)' }}>{parsed.duplicateRows.toLocaleString('en-IN')}</div>
            </div>
            <div className="kpi-card highlight">
              <span className="kpi-label">Ready for Upload</span>
              <div className="kpi-value">{parsed.validRows.toLocaleString('en-IN')}</div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div>
                <h2>Preview: {parsed.fileName}</h2>
                <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
                  Production database remains untouched until 100% of chunks are staged and finalized.
                </span>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStage('idle')}>
                  Choose Another File
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={parsed.validRows === 0}
                  onClick={handleStartUpload}
                >
                  <Play size={15} /> Start Chunked Upload ({parsed.validRows} valid)
                </button>
              </div>
            </div>

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Row #</th>
                    <th>Employee name</th>
                    <th>Employee ID</th>
                    <th>Date of joining</th>
                    <th>Department</th>
                    <th>Status</th>
                    <th>Monthly CTC</th>
                    <th>Paid days</th>
                    <th>Basic</th>
                    <th>HRA</th>
                    <th>Incentive</th>
                    <th>Special</th>
                    <th>CRGC</th>
                    <th>TDS</th>
                    <th>Leave pen.</th>
                    <th>Auditor pen.</th>
                    <th>Validation</th>
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((r) => (
                    <tr key={r.row_number}>
                      <td>{r.row_number}</td>
                      <td style={{ fontWeight: 600 }}>{r.full_name || '—'}</td>
                      <td>{r.employee_code}</td>
                      <td>{r.date_of_joining || '—'}</td>
                      <td>{r.team_name || '—'}</td>
                      <td><StatusBadge status={r.employment_status} /></td>
                      <td>{formatRupees(r.monthly_ctc_paise)}</td>
                      <td>{r.paid_days}</td>
                      <td>{r.basic_value}{r.basic_mode === 'rate' ? '%' : ' ₹'}</td>
                      <td>{r.hra_value}{r.hra_mode === 'rate' ? '%' : ' ₹'}</td>
                      <td>{r.incentive_value}{r.incentive_mode === 'rate' ? '%' : ' ₹'}</td>
                      <td>{r.special_value}{r.special_mode === 'rate' ? '%' : ' ₹'}</td>
                      <td>{r.crgc_value}{r.crgc_mode === 'rate' ? '%' : ' ₹'}</td>
                      <td>{r.tds_value}{r.tds_mode === 'rate' ? '%' : ' ₹'}</td>
                      <td>{r.leave_value}{r.leave_mode === 'rate' ? '%' : ' ₹'}</td>
                      <td>{r.auditor_value}{r.auditor_mode === 'rate' ? '%' : ' ₹'}</td>
                      <td>
                        {r.is_valid ? (
                          <span className="badge badge-success">Valid</span>
                        ) : (
                          <div style={{ color: 'var(--color-danger)', fontSize: '12px' }}>
                            {r.validation_errors.map((e) => e.message).join(' ')}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={previewPage}
              pageSize={previewPageSize}
              totalCount={parsed.rows.length}
              onPageChange={setPreviewPage}
            />
          </div>
        </>
      )}

      <ConfirmDialog
        open={cancelDialogOpen}
        title="Cancel Bulk Upload"
        message="Are you sure you want to cancel this upload? All staged chunks will be deleted and zero records will be inserted into the production employee table."
        confirmLabel="Yes, Cancel Upload"
        loading={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelDialogOpen(false)}
      />
    </div>
  );
};

