import { AnswerKey, EcrSectionLink, Quiz, SavedScanResult, SheetMetadata, StudentRecord } from '../types';

export interface WorkspaceSnapshot {
  students: StudentRecord[];
  results: SavedScanResult[];
  sheetMeta: SheetMetadata;
  answerKey: AnswerKey;
  quizzes: Quiz[];
  ecrSheetUrl?: string;
  ecrScriptUrl?: string;
  ecrSectionLinks?: Record<string, EcrSectionLink>;
}

export type PendingSyncItem =
  | {
      id: string;
      type: 'save_result';
      result: SavedScanResult;
      createdAt: string;
    }
  | {
      id: string;
      type: 'sync_patch';
      patch: Partial<WorkspaceSnapshot>;
      createdAt: string;
    };

const WORKSPACE_PREFIX = 'scanmo.workspace.v1.';
const QUEUE_PREFIX = 'scanmo.pendingQueue.v1.';

export function loadCachedWorkspace(userId: string): WorkspaceSnapshot | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(`${WORKSPACE_PREFIX}${userId}`);
    return raw ? (JSON.parse(raw) as WorkspaceSnapshot) : null;
  } catch {
    return null;
  }
}

export function saveCachedWorkspace(userId: string, snapshot: WorkspaceSnapshot): void {
  if (!userId) return;
  try {
    // Strip heavy base64 scanned sheet images from localStorage (they are stored in IndexedDB)
    const slimSnapshot: WorkspaceSnapshot = {
      ...snapshot,
      results: Array.isArray(snapshot.results)
        ? snapshot.results.map((r) => {
            if (!r.capturedImageUrl) return r;
            const { capturedImageUrl: _img, ...rest } = r;
            return rest;
          })
        : [],
    };
    localStorage.setItem(`${WORKSPACE_PREFIX}${userId}`, JSON.stringify(slimSnapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPendingQueue(userId: string): PendingSyncItem[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`${QUEUE_PREFIX}${userId}`);
    return raw ? (JSON.parse(raw) as PendingSyncItem[]) : [];
  } catch {
    return [];
  }
}

export function savePendingQueue(userId: string, queue: PendingSyncItem[]): void {
  if (!userId) return;
  try {
    localStorage.setItem(`${QUEUE_PREFIX}${userId}`, JSON.stringify(queue));
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueuePendingItem(userId: string, item: PendingSyncItem): PendingSyncItem[] {
  const queue = loadPendingQueue(userId);
  const next = [...queue, item];
  savePendingQueue(userId, next);
  return next;
}

/**
 * Processes pending offline items one by one and invokes `onProgress(remainingCount)`
 * after each item finishes syncing so the UI displays a live countdown (e.g. 55 -> 54 -> ... -> 0).
 */
export async function flushPendingQueue(
  userId: string,
  onProgress: (remaining: number) => void,
): Promise<{ synced: number; remaining: number }> {
  if (!userId || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    const cur = loadPendingQueue(userId).length;
    onProgress(cur);
    return { synced: 0, remaining: cur };
  }

  let queue = loadPendingQueue(userId);
  let synced = 0;

  while (queue.length > 0) {
    const head = queue[0];
    try {
      let res: Response;
      if (head.type === 'save_result') {
        res = await fetch(`/api/results?userId=${encodeURIComponent(userId)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(head.result),
        });
      } else {
        res = await fetch(`/api/sync?userId=${encodeURIComponent(userId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(head.patch),
        });
      }

      if (!res.ok) break;

      queue = queue.slice(1);
      savePendingQueue(userId, queue);
      synced += 1;
      onProgress(queue.length);
    } catch {
      // Network dropped mid-sync; stop and keep remaining items safely in queue
      break;
    }
  }

  return { synced, remaining: queue.length };
}
