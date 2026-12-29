import { SavedScanResult, StudentRecord } from '../types';

const DB_NAME = 'KeyPopLocalSheetsDB';
const DB_VERSION = 2;
const STORE_NAME = 'sheets';
const DIR_STORE_NAME = 'dirHandles';

export interface LocalSheetEntry {
  resultId: string;
  userId: string;
  studentName: string;
  scanmoId: string;
  testTitle: string;
  quizClass: string;
  imageDataUrl: string;
  savedAt: string;
}

interface DirHandleRecord {
  userId: string;
  folderName: string;
  handle: FileSystemDirectoryHandle;
  connectedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'resultId' });
        store.createIndex('by_user', 'userId', { unique: false });
      }
      if (!db.objectStoreNames.contains(DIR_STORE_NAME)) {
        db.createObjectStore(DIR_STORE_NAME, { keyPath: 'userId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB.'));
  });
}

/**
 * Requests persistent browser storage so IndexedDB data (scanned sheets & offline data)
 * is protected from automatic eviction by the browser.
 */
export async function requestPersistentStoragePermission(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      const already = await navigator.storage.persisted?.();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

export function isDeviceFolderApiSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { showDirectoryPicker?: unknown };
  return typeof win.showDirectoryPicker === 'function';
}

export async function saveCapturedSheetLocal(
  userId: string,
  result: SavedScanResult,
): Promise<void> {
  if (!result.capturedImageUrl || !userId) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const entry: LocalSheetEntry = {
        resultId: result.id,
        userId,
        studentName: result.fullName || `ID ${result.scanmoId}`,
        scanmoId: result.scanmoId || '',
        testTitle: result.testTitle || 'Exam',
        quizClass: result.quizClass || result.section || 'Unassigned',
        imageDataUrl: result.capturedImageUrl!,
        savedAt: result.timestamp || new Date().toISOString(),
      };
      store.put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore storage errors silently
  }
}

export async function saveAllCapturedSheetsLocal(
  userId: string,
  results: SavedScanResult[],
): Promise<void> {
  if (!userId || results.length === 0) return;
  const withImages = results.filter((r) => Boolean(r.capturedImageUrl));
  if (withImages.length === 0) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const r of withImages) {
        store.put({
          resultId: r.id,
          userId,
          studentName: r.fullName || `ID ${r.scanmoId}`,
          scanmoId: r.scanmoId || '',
          testTitle: r.testTitle || 'Exam',
          quizClass: r.quizClass || r.section || 'Unassigned',
          imageDataUrl: r.capturedImageUrl!,
          savedAt: r.timestamp || new Date().toISOString(),
        } satisfies LocalSheetEntry);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function getAllLocalSheetsForUser(userId: string): Promise<LocalSheetEntry[]> {
  if (!userId) return [];
  try {
    const db = await openDb();
    const entries = await new Promise<LocalSheetEntry[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('by_user');
      const req = index.getAll(userId);
      req.onsuccess = () => resolve((req.result as LocalSheetEntry[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return entries;
  } catch {
    return [];
  }
}

export async function hydrateCapturedSheetsLocal(
  userId: string,
  results: SavedScanResult[],
): Promise<SavedScanResult[]> {
  const entries = await getAllLocalSheetsForUser(userId);
  if (entries.length === 0) return results;
  const imgMap = new Map<string, string>();
  for (const e of entries) {
    if (e.imageDataUrl) imgMap.set(e.resultId, e.imageDataUrl);
  }
  return results.map((r) =>
    r.capturedImageUrl
      ? r
      : imgMap.has(r.id)
        ? { ...r, capturedImageUrl: imgMap.get(r.id) }
        : r,
  );
}

export async function deleteCapturedSheetLocal(resultId: string): Promise<void> {
  if (!resultId) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(resultId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function getLocalSheetStorageStats(
  userId: string,
): Promise<{ count: number; approxMb: string }> {
  const entries = await getAllLocalSheetsForUser(userId);
  let totalBytes = 0;
  for (const e of entries) {
    totalBytes += (e.imageDataUrl?.length ?? 0) * 0.75;
  }
  return {
    count: entries.length,
    approxMb: (totalBytes / (1024 * 1024)).toFixed(2),
  };
}

function sanitizeFilePart(v: string): string {
  return (v || 'Sheet').replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48);
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:(.*?);/);
  const mime = mimeMatch?.[1] || 'image/jpeg';
  const bin = atob(base64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

// ── Connected Device Folder (File System Access API) ─────────────────────────

async function getStoredFolderRecord(userId: string): Promise<DirHandleRecord | null> {
  if (!userId) return null;
  try {
    const db = await openDb();
    const rec = await new Promise<DirHandleRecord | null>((resolve, reject) => {
      const tx = db.transaction(DIR_STORE_NAME, 'readonly');
      const req = tx.objectStore(DIR_STORE_NAME).get(userId);
      req.onsuccess = () => resolve((req.result as DirHandleRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rec;
  } catch {
    return null;
  }
}

export async function getConnectedDeviceFolderInfo(
  userId: string,
): Promise<{ connected: boolean; folderName: string }> {
  const rec = await getStoredFolderRecord(userId);
  if (!rec) return { connected: false, folderName: '' };
  return { connected: true, folderName: rec.folderName };
}

export async function disconnectDeviceFolder(userId: string): Promise<void> {
  if (!userId) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DIR_STORE_NAME, 'readwrite');
      tx.objectStore(DIR_STORE_NAME).delete(userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

async function ensureKeyPopSubfolders(rootHandle: FileSystemDirectoryHandle) {
  const keypopDir = await rootHandle.getDirectoryHandle('KeyPop', { create: true });
  const studentsDir = await keypopDir.getDirectoryHandle('Students', { create: true });
  const sheetsDir = await keypopDir.getDirectoryHandle('Scanned Sheets', { create: true });
  const backupsDir = await keypopDir.getDirectoryHandle('Backups', { create: true });
  return { keypopDir, studentsDir, sheetsDir, backupsDir };
}

async function getAuthorizedFolders(userId: string, requestIfNeeded: boolean) {
  const rec = await getStoredFolderRecord(userId);
  if (!rec) return null;
  const h = rec.handle as FileSystemDirectoryHandle & {
    queryPermission?: (opts: { mode: 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
    requestPermission?: (opts: { mode: 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  };
  let perm = typeof h.queryPermission === 'function' ? await h.queryPermission({ mode: 'readwrite' }) : 'granted';
  if (perm !== 'granted' && requestIfNeeded && typeof h.requestPermission === 'function') {
    perm = await h.requestPermission({ mode: 'readwrite' });
  }
  if (perm !== 'granted') return null;
  return ensureKeyPopSubfolders(rec.handle);
}

/**
 * Prompts the user ONCE to pick a device folder, automatically creates:
 *   KeyPop/Students/
 *   KeyPop/Scanned Sheets/
 *   KeyPop/Backups/
 * and saves the handle in IndexedDB for automatic saving on every future scan/upload.
 */
export async function connectDeviceFolder(
  userId: string,
): Promise<{ folderName: string }> {
  const win = window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  };
  if (typeof win.showDirectoryPicker !== 'function') {
    throw new Error(
      'Automatic device folder access is supported on Desktop Chrome/Edge and compatible Android browsers. On iOS/Safari, scanned sheets are automatically saved in IndexedDB local storage.',
    );
  }
  const handle = await win.showDirectoryPicker({ mode: 'readwrite' });
  await ensureKeyPopSubfolders(handle);

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DIR_STORE_NAME, 'readwrite');
    tx.objectStore(DIR_STORE_NAME).put({
      userId,
      folderName: handle.name || 'Selected Folder',
      handle,
      connectedAt: new Date().toISOString(),
    } satisfies DirHandleRecord);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  void requestPersistentStoragePermission();
  return { folderName: handle.name || 'Selected Folder' };
}

/**
 * Automatically writes a newly scanned answer sheet photo into
 * <Connected Folder>/KeyPop/Scanned Sheets/<Section>/<Quiz>_<Student>_<ID>.jpg
 */
export async function autoSaveCapturedSheetToConnectedFolder(
  userId: string,
  result: SavedScanResult,
): Promise<boolean> {
  if (!userId || !result.capturedImageUrl || !isDeviceFolderApiSupported()) return false;
  try {
    const dirs = await getAuthorizedFolders(userId, false);
    if (!dirs) return false;
    const secName = sanitizeFilePart(result.quizClass || result.section || 'Unassigned') || 'Unassigned';
    const sectionDir = await dirs.sheetsDir.getDirectoryHandle(secName, { create: true });
    const ext = result.capturedImageUrl.startsWith('data:image/png') ? 'png' : 'jpg';
    const fileName = `${sanitizeFilePart(result.testTitle)}_${sanitizeFilePart(result.fullName || result.scanmoId)}_${sanitizeFilePart(result.scanmoId || result.id.slice(-6))}.${ext}`;
    const fh = await sectionDir.getFileHandle(fileName, { create: true });
    const writable = await fh.createWritable();
    await writable.write(dataUrlToBlob(result.capturedImageUrl));
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

/**
 * Automatically writes the current students list into
 * <Connected Folder>/KeyPop/Students/students-roster.json
 */
export async function autoSaveStudentsToConnectedFolder(
  userId: string,
  students: StudentRecord[],
): Promise<boolean> {
  if (!userId || !isDeviceFolderApiSupported()) return false;
  try {
    const dirs = await getAuthorizedFolders(userId, false);
    if (!dirs) return false;
    const fh = await dirs.studentsDir.getFileHandle('students-roster.json', { create: true });
    const writable = await fh.createWritable();
    await writable.write(new Blob([JSON.stringify(students, null, 2)], { type: 'application/json' }));
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

/**
 * Automatically writes a workspace backup JSON into
 * <Connected Folder>/KeyPop/Backups/keypop-workspace.json
 */
export async function autoSaveBackupToConnectedFolder(
  userId: string,
  payload: unknown,
): Promise<boolean> {
  if (!userId || !isDeviceFolderApiSupported()) return false;
  try {
    const dirs = await getAuthorizedFolders(userId, false);
    if (!dirs) return false;
    const fh = await dirs.backupsDir.getFileHandle('keypop-workspace.json', { create: true });
    const writable = await fh.createWritable();
    await writable.write(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

/**
 * Saves all locally stored scanned answer sheets into a user-chosen device folder
 * (using the connected folder if available, or prompting once via showDirectoryPicker),
 * or falls back to downloading a JSON archive on browsers without directory picker support.
 */
export async function exportLocalSheetsToFolder(
  userId: string,
  results: SavedScanResult[],
): Promise<{ savedCount: number; mode: 'folder' | 'download' }> {
  const localEntries = await getAllLocalSheetsForUser(userId);
  const byId = new Map<string, LocalSheetEntry>();
  for (const e of localEntries) byId.set(e.resultId, e);
  for (const r of results) {
    if (r.capturedImageUrl && !byId.has(r.id)) {
      byId.set(r.id, {
        resultId: r.id,
        userId,
        studentName: r.fullName || `ID ${r.scanmoId}`,
        scanmoId: r.scanmoId || '',
        testTitle: r.testTitle || 'Exam',
        quizClass: r.quizClass || r.section || 'Unassigned',
        imageDataUrl: r.capturedImageUrl,
        savedAt: r.timestamp,
      });
    }
  }
  const all = Array.from(byId.values());
  if (all.length === 0) {
    return { savedCount: 0, mode: 'folder' };
  }

  const win = window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  };

  if (typeof win.showDirectoryPicker === 'function') {
    let dirs = await getAuthorizedFolders(userId, true);
    if (!dirs) {
      await connectDeviceFolder(userId);
      dirs = await getAuthorizedFolders(userId, true);
    }
    if (dirs) {
      const sectionDirCache = new Map<string, FileSystemDirectoryHandle>();
      const getSectionDir = async (secName: string) => {
        let dir = sectionDirCache.get(secName);
        if (!dir) {
          dir = await dirs.sheetsDir.getDirectoryHandle(secName, { create: true });
          sectionDirCache.set(secName, dir);
        }
        return dir;
      };

      // Pre-open unique section folders once
      const uniqueSections = Array.from(
        new Set(all.map((item) => sanitizeFilePart(item.quizClass || 'Unassigned') || 'Unassigned')),
      );
      await Promise.all(uniqueSections.map((sec) => getSectionDir(sec)));

      // Write sheets in parallel batches for much faster saving
      const BATCH_SIZE = 8;
      let savedCount = 0;
      for (let i = 0; i < all.length; i += BATCH_SIZE) {
        const batch = all.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (item) => {
            const secName = sanitizeFilePart(item.quizClass || 'Unassigned') || 'Unassigned';
            const sectionDir = await getSectionDir(secName);
            const ext = item.imageDataUrl.startsWith('data:image/png') ? 'png' : 'jpg';
            const fileName = `${sanitizeFilePart(item.testTitle)}_${sanitizeFilePart(item.studentName)}_${sanitizeFilePart(item.scanmoId)}.${ext}`;
            const fileHandle = await sectionDir.getFileHandle(fileName, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(dataUrlToBlob(item.imageDataUrl));
            await writable.close();
          }),
        );
        savedCount += batch.length;
      }
      return { savedCount, mode: 'folder' };
    }
  }

  // Fallback: download a single JSON backup containing all scanned sheets + images
  const payload = JSON.stringify({ exportedAt: new Date().toISOString(), sheets: all });
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `KeyPop-Scanned-Sheets-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { savedCount: all.length, mode: 'download' };
}
