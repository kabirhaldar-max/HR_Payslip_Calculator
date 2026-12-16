import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertCircle, Download, Trash2, UploadCloud, XCircle } from 'lucide-react';
import {
  cancelUploadSession,
  deleteUploadSession,
  fetchUploadErrors,
  fetchUploadHistory,
  type UploadErrorRecord,
} from '@/services/bulkUploadService';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { translateError } from '@/utils/errorTranslator';
import { exportRowsToCsv } from '@/utils/exportSanitizer';
import { Pagination } from '@/components/common/Pagination';
import { TableSkeleton } from '@/components/common/SkeletonLoader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Modal } from '@/components/common/Modal';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import type { UploadSession } from '@/types';

export const UploadHistoryPage: React.FC = () => {
  const { can } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [errorSession, setErrorSession] = useState<UploadSession | null>(null);
  const [cancelTarget, setCancelTarget] = useState<UploadSession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UploadSession | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['upload-history', page, pageSize],
    queryFn: () => fetchUploadHistory(page, pageSize),
  });

  const { data: sessionErrors = [], isLoading: loadingErrors } = useQuery({
    queryKey: ['upload-errors', errorSession?.id],
    queryFn: () => fetchUploadErrors(errorSession!.id),
    enabled: Boolean(errorSession?.id),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => cancelUploadSession(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['upload-history'] });
      notify('Upload session cancelled and staging cleaned up.', 'info');
      setCancelTarget(null);
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteUploadSession(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['upload-history'] });
      notify('Upload history record deleted.', 'success');
      setDeleteTarget(null);
    },
    onError: (err) => notify(translateError(err), 'error'),
  });

  const handleDownloadErrors = (errors: UploadErrorRecord[], fileName: string) => {
    exportRowsToCsv(
      errors.map((e) => ({
        Row: e.row_number,
        Employee_ID: e.employee_code,
        Field: e.field_name,
        Error: e.error_message,
      })),
      `errors_${fileName}`
    );
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Bulk Upload History</h1>
          <p className="page-subtitle">
            Track chunked upload sessions, validation errors, cancellations, and atomic database insertions.
          </p>
        </div>
        <Link to="/bulk-upload" className="btn btn-primary">
          <UploadCloud size={16} /> New Bulk Upload
        </Link>
      </div>

      <div className="panel">
        {isError ? (
          <ErrorState message={translateError(error)} onRetry={() => refetch()} />
        ) : isLoading ? (
          <TableSkeleton rows={6} cols={7} />
        ) : !data || data.rows.length === 0 ? (
          <EmptyState
            title="No upload sessions yet"
            description="Start a bulk employee upload to see session logs and error reports here."
          />
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>File Name</th>
                    <th>Date</th>
                    <th>Progress</th>
                    <th>Valid / Invalid</th>
                    <th>Upload Status</th>
                    <th>Final Insertion</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((s) => {
                    const pct = s.total_chunks > 0 ? Math.round((s.completed_chunks / s.total_chunks) * 100) : 0;
                    const canCancel = ['initialized', 'uploading', 'uploaded', 'failed'].includes(s.status);
                    return (
                      <tr key={s.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{s.file_name}</div>
                          <div style={{ fontSize: '11.5px', color: 'var(--text-subtle)' }}>{s.id.slice(0, 8)}...</div>
                        </td>
                        <td>{new Date(s.created_at).toLocaleString('en-IN')}</td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{pct}%</div>
                          <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
                            {s.processed_rows} / {s.total_rows} rows
                          </div>
                        </td>
                        <td>
                          <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>{s.valid_rows}</span> /{' '}
                          <span style={{ color: 'var(--color-danger)', fontWeight: 600 }}>{s.invalid_rows}</span>
                        </td>
                        <td><StatusBadge status={s.status} /></td>
                        <td><StatusBadge status={s.final_insertion_status} /></td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {s.invalid_rows > 0 && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setErrorSession(s)}
                              title="View validation errors"
                            >
                              <AlertCircle size={15} /> Errors
                            </button>
                          )}
                          {canCancel && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ color: 'var(--color-danger)' }}
                              onClick={() => setCancelTarget(s)}
                              title="Cancel session"
                            >
                              <XCircle size={15} />
                            </button>
                          )}
                          {can('employees:delete') && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ color: 'var(--color-danger)' }}
                              onClick={() => setDeleteTarget(s)}
                              title="Delete history record"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              pageSize={pageSize}
              totalCount={data.totalCount}
              onPageChange={setPage}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPage(1);
              }}
            />
          </>
        )}
      </div>

      <Modal
        open={Boolean(errorSession)}
        title={`Validation Errors · ${errorSession?.file_name || ''}`}
        onClose={() => setErrorSession(null)}
        size="lg"
        footer={
          errorSession &&
          sessionErrors.length > 0 && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleDownloadErrors(sessionErrors, errorSession.file_name)}
            >
              <Download size={15} /> Download Error CSV
            </button>
          )
        }
      >
        {loadingErrors ? (
          <TableSkeleton rows={4} cols={4} />
        ) : sessionErrors.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No row-level errors recorded for this session.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Row #</th>
                  <th>Employee ID</th>
                  <th>Field</th>
                  <th>Error Message</th>
                </tr>
              </thead>
              <tbody>
                {sessionErrors.map((err) => (
                  <tr key={err.id}>
                    <td>{err.row_number}</td>
                    <td>{err.employee_code || '—'}</td>
                    <td><code>{err.field_name}</code></td>
                    <td style={{ color: 'var(--color-danger)' }}>{err.error_message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Upload Session"
        message={`Cancel upload session for "${cancelTarget?.file_name}"? Staging records will be deleted.`}
        confirmLabel="Cancel Session"
        loading={cancelMutation.isPending}
        onConfirm={() => cancelTarget && cancelMutation.mutate(cancelTarget.id)}
        onCancel={() => setCancelTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Upload Record"
        message={`Permanently delete upload history record "${deleteTarget?.file_name}"?`}
        confirmLabel="Delete Record"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

