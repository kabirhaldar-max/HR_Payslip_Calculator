import type { ParsedStagingRow } from '@/workers/bulkUploadWorker';

const DB_NAME = 'pmi_hr_bulk_uploads_db';
const DB_VERSION = 1;
const STORE_NAME = 'upload_sessions';

export interface PersistedUploadState {
  sessionId: string;
  userId: string;
  fileName: string;
  fileSize: number;
  fileHash: string;
  chunkSize: number;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  totalChunks: number;
  completedChunkIndices: number[];
  rows: ParsedStagingRow[];
  updatedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'sessionId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function savePersistedUpload(state: PersistedUploadState): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(state);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPersistedUpload(sessionId: string): Promise<PersistedUploadState | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(sessionId);
    req.onsuccess = () => resolve((req.result as PersistedUploadState) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function getLatestPersistedUploadForUser(userId: string): Promise<PersistedUploadState | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const all = (req.result as PersistedUploadState[]).filter((s) => s.userId === userId);
      all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      resolve(all[0] ?? null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function removePersistedUpload(sessionId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(sessionId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

