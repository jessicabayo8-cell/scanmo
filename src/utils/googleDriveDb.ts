import {
  AnswerKey,
  EcrSectionLink,
  Quiz,
  SavedScanResult,
  SheetMetadata,
  StudentRecord,
} from '../types';
import { getAllLocalSheetsForUser } from './localSheetDb';

const DRIVE_FOLDER_NAME = 'KeyPop Data';
const DRIVE_SHEETS_SUBFOLDER_NAME = 'Scanned Sheets';
const DRIVE_WORKSPACE_FILENAME = 'keypop-workspace.json';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export interface DriveWorkspacePayload {
  version: 1;
  updatedAt: string;
  userId: string;
  userEmail: string;
  students: StudentRecord[];
  results: SavedScanResult[];
  sheetMeta: SheetMetadata;
  answerKey: AnswerKey;
  quizzes: Quiz[];
  ecrSheetUrl?: string;
  ecrScriptUrl?: string;
  ecrSectionLinks?: Record<string, EcrSectionLink>;
}

let cachedDriveToken: { token: string; expiresAt: number } | null = null;

export function getGoogleClientId(): string {
  const envId =
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_GOOGLE_CLIENT_ID ?? '';
  if (envId.trim()) return envId.trim();
  try {
    return (localStorage.getItem('keypop.googleClientId') ?? '').trim();
  } catch {
    return '';
  }
}

export function saveGoogleClientId(clientId: string): void {
  try {
    localStorage.setItem('keypop.googleClientId', clientId.trim());
  } catch {
    // ignore
  }
}

export function isDriveConnectedInSession(): boolean {
  return Boolean(cachedDriveToken && Date.now() < cachedDriveToken.expiresAt - 30_000);
}

export function getDriveAutoSyncEnabled(userId: string): boolean {
  try {
    return localStorage.getItem(`keypop.driveAutoSync.${userId}`) === '1';
  } catch {
    return false;
  }
}

export function setDriveAutoSyncEnabled(userId: string, enabled: boolean): void {
  try {
    localStorage.setItem(`keypop.driveAutoSync.${userId}`, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

export function getDriveLastSyncAt(userId: string): string {
  try {
    return localStorage.getItem(`keypop.driveLastSync.${userId}`) ?? '';
  } catch {
    return '';
  }
}

export function requestGoogleDriveAccessToken(
  clientId: string,
  forcePrompt = false,
): Promise<string> {
  if (!forcePrompt && cachedDriveToken && Date.now() < cachedDriveToken.expiresAt - 30_000) {
    return Promise.resolve(cachedDriveToken.token);
  }
  return new Promise((resolve, reject) => {
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      reject(new Error('Google Sign-In library is still loading. Please try again in a moment.'));
      return;
    }
    if (!clientId.trim()) {
      reject(new Error('Google OAuth Client ID is required to connect Google Drive.'));
      return;
    }
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('Google Drive permission timed out. Please allow pop-ups and try again.'));
    }, 60_000);

    const tokenClient = (oauth2.initTokenClient as unknown as (cfg: Record<string, unknown>) => {
      requestAccessToken: (opts: { prompt: string }) => void;
    })({
      client_id: clientId.trim(),
      scope: DRIVE_SCOPE,
      callback: (resp: { error?: string; error_description?: string; access_token?: string }) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google Drive sign-in was cancelled.'));
          return;
        }
        cachedDriveToken = {
          token: resp.access_token,
          expiresAt: Date.now() + 50 * 60 * 1000,
        };
        resolve(resp.access_token);
      },
      error_callback: (err: { type?: string; message?: string }) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        const msg =
          err?.type === 'popup_failed_to_open'
            ? 'Google sign-in pop-up was blocked by your browser. Please allow pop-ups and try again.'
            : err?.type === 'popup_closed'
              ? 'Google Drive permission window was closed before completing.'
              : err?.message || 'Google Drive permission was cancelled.';
        reject(new Error(msg));
      },
    });
    tokenClient.requestAccessToken({ prompt: forcePrompt ? 'consent' : '' });
  });
}

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    cachedDriveToken = null;
  }
  return res;
}

async function findDriveItem(
  token: string,
  name: string,
  mimeType: string,
  parentId?: string,
): Promise<{ id: string; name: string } | null> {
  const escaped = name.replace(/'/g, "\\'");
  let q = `name='${escaped}' and mimeType='${mimeType}' and trashed=false`;
  if (parentId) {
    q += ` and '${parentId}' in parents`;
  }
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`;
  const res = await driveFetch(url, token);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Google Drive query failed (${res.status}): ${text}`);
  }
  const json = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  return json.files && json.files.length > 0 ? json.files[0] : null;
}

async function ensureDriveFolder(
  token: string,
  folderName: string,
  parentId?: string,
): Promise<string> {
  const existing = await findDriveItem(
    token,
    folderName,
    'application/vnd.google-apps.folder',
    parentId,
  );
  if (existing) return existing.id;

  const metadata: Record<string, unknown> = {
    name: folderName,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) {
    metadata.parents = [parentId];
  }
  const res = await driveFetch('https://www.googleapis.com/drive/v3/files', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Could not create "${folderName}" folder in Google Drive (${res.status}): ${text}`);
  }
  const created = (await res.json()) as { id: string };
  return created.id;
}

async function uploadMultipartFile(
  token: string,
  opts: {
    existingFileId?: string;
    name: string;
    mimeType: string;
    parentId: string;
    bodyBlob: Blob;
  },
): Promise<string> {
  const boundary = `keypop_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const meta: Record<string, unknown> = {
    name: opts.name,
    mimeType: opts.mimeType,
  };
  if (!opts.existingFileId) {
    meta.parents = [opts.parentId];
  }

  const headerPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${opts.mimeType}\r\n\r\n`;
  const footerPart = `\r\n--${boundary}--`;

  const multipartBlob = new Blob([headerPart, opts.bodyBlob, footerPart], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const url = opts.existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(opts.existingFileId)}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

  const res = await driveFetch(url, token, {
    method: opts.existingFileId ? 'PATCH' : 'POST',
    body: multipartBlob,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Google Drive upload failed (${res.status}): ${text}`);
  }
  const json = (await res.json()) as { id: string };
  return json.id;
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; mime: string; ext: string } {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:(.*?);/);
  const mime = mimeMatch?.[1] || 'image/jpeg';
  const ext = mime.includes('png') ? 'png' : 'jpg';
  const bin = atob(base64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { blob: new Blob([bytes], { type: mime }), mime, ext };
}

function sanitizePart(v: string): string {
  return (v || 'Sheet').replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48);
}

function loadUploadedIds(userId: string): Set<string> {
  try {
    const raw = localStorage.getItem(`keypop.driveUploadedSheets.${userId}`);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

function saveUploadedIds(userId: string, ids: Set<string>): void {
  try {
    localStorage.setItem(`keypop.driveUploadedSheets.${userId}`, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore
  }
}

/**
 * Automatically creates "KeyPop Data" + "Scanned Sheets" folder in the teacher's Google Drive,
 * saves the complete workspace JSON database, and uploads any newly scanned sheet images.
 */
export async function syncWorkspaceToGoogleDrive(
  clientId: string,
  payload: DriveWorkspacePayload,
  opts?: { forcePrompt?: boolean; includeImages?: boolean },
): Promise<{ uploadedSheets: number; folderName: string; syncedAt: string }> {
  const token = await requestGoogleDriveAccessToken(clientId, Boolean(opts?.forcePrompt));

  const rootFolderId = await ensureDriveFolder(token, DRIVE_FOLDER_NAME);
  const sheetsFolderId = await ensureDriveFolder(
    token,
    DRIVE_SHEETS_SUBFOLDER_NAME,
    rootFolderId,
  );

  // Strip oversized base64 images from the JSON database file (images go to Scanned Sheets/ folder!)
  const slimPayload: DriveWorkspacePayload = {
    ...payload,
    results: payload.results.map((r) => {
      if (r.capturedImageUrl && r.capturedImageUrl.length > 24000) {
        const { capturedImageUrl: _img, ...rest } = r;
        return rest;
      }
      return r;
    }),
  };

  const existingJson = await findDriveItem(
    token,
    DRIVE_WORKSPACE_FILENAME,
    'application/json',
    rootFolderId,
  );
  await uploadMultipartFile(token, {
    existingFileId: existingJson?.id,
    name: DRIVE_WORKSPACE_FILENAME,
    mimeType: 'application/json',
    parentId: rootFolderId,
    bodyBlob: new Blob([JSON.stringify(slimPayload, null, 2)], { type: 'application/json' }),
  });

  let uploadedSheets = 0;
  if (opts?.includeImages !== false) {
    const alreadyUploaded = loadUploadedIds(payload.userId);
    const localEntries = await getAllLocalSheetsForUser(payload.userId);
    const localMap = new Map<string, string>();
    for (const e of localEntries) localMap.set(e.resultId, e.imageDataUrl);

    for (const r of payload.results) {
      if (alreadyUploaded.has(r.id)) continue;
      const imgUrl = r.capturedImageUrl || localMap.get(r.id);
      if (!imgUrl || !imgUrl.startsWith('data:image/')) continue;

      const { blob, mime, ext } = dataUrlToBlob(imgUrl);
      const fileName = `${sanitizePart(r.testTitle)}_${sanitizePart(r.quizClass || r.section)}_${sanitizePart(r.fullName || r.scanmoId)}_${sanitizePart(r.id.slice(-6))}.${ext}`;
      await uploadMultipartFile(token, {
        name: fileName,
        mimeType: mime,
        parentId: sheetsFolderId,
        bodyBlob: blob,
      });
      alreadyUploaded.add(r.id);
      uploadedSheets += 1;
    }
    if (uploadedSheets > 0) {
      saveUploadedIds(payload.userId, alreadyUploaded);
    }
  }

  const syncedAt = new Date().toISOString();
  try {
    localStorage.setItem(`keypop.driveLastSync.${payload.userId}`, syncedAt);
    setDriveAutoSyncEnabled(payload.userId, true);
  } catch {
    // ignore
  }

  return {
    uploadedSheets,
    folderName: `${DRIVE_FOLDER_NAME}/${DRIVE_SHEETS_SUBFOLDER_NAME}`,
    syncedAt,
  };
}

/**
 * Restores the teacher's workspace JSON database from "KeyPop Data/keypop-workspace.json"
 * in their Google Drive.
 */
export async function restoreWorkspaceFromGoogleDrive(
  clientId: string,
  forcePrompt = false,
): Promise<DriveWorkspacePayload | null> {
  const token = await requestGoogleDriveAccessToken(clientId, forcePrompt);
  const rootFolder = await findDriveItem(
    token,
    DRIVE_FOLDER_NAME,
    'application/vnd.google-apps.folder',
  );
  if (!rootFolder) return null;

  const jsonFile = await findDriveItem(
    token,
    DRIVE_WORKSPACE_FILENAME,
    'application/json',
    rootFolder.id,
  );
  if (!jsonFile) return null;

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(jsonFile.id)}?alt=media`,
    token,
  );
  if (!res.ok) {
    throw new Error(`Could not download workspace from Google Drive (${res.status}).`);
  }
  return (await res.json()) as DriveWorkspacePayload;
}
