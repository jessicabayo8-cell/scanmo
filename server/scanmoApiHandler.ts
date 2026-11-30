import type { IncomingMessage, ServerResponse } from 'node:http';
import { DEVELOPER_ASSIGNED_ACCOUNTS, TeacherAccount } from '../src/config/accounts';
import type { AnswerKey, Quiz, SavedScanResult, SheetMetadata, StudentRecord } from '../src/types';

export interface DbSchema {
  accounts: TeacherAccount[];
  students: StudentRecord[];
  results: SavedScanResult[];
  sheetMeta: SheetMetadata;
  answerKey: AnswerKey;
  quizzes: Quiz[];
}

export interface DbAdapter {
  readDb: () => Promise<DbSchema>;
  writeDb: (db: DbSchema) => Promise<void>;
}

const DEFAULT_ANSWER_KEY: AnswerKey = {
  1: 'A', 2: 'C', 3: 'B', 4: 'D', 5: 'A', 6: 'B', 7: 'D', 8: 'C', 9: 'A', 10: 'B',
  11: 'C', 12: 'D', 13: 'A', 14: 'C', 15: 'B', 16: 'D', 17: 'A', 18: 'D', 19: 'B', 20: 'C',
};

export function createDefaultDb(): DbSchema {
  return {
    accounts: [...DEVELOPER_ASSIGNED_ACCOUNTS],
    students: [],
    results: [],
    sheetMeta: {
      testTitle: 'ENG9.Term1.TE.26.27',
      subtitle: '20 Questions • Multiple Choice (A–D)',
      questionCount: 20,
    },
    answerKey: { ...DEFAULT_ANSWER_KEY },
    quizzes: [],
  };
}

export function normalizeDb(parsed: Partial<DbSchema> | null | undefined): DbSchema {
  const defaults = createDefaultDb();
  if (!parsed) return defaults;

  // Ensure primary developer-assigned accounts are always present
  const byEmail = new Map<string, TeacherAccount>();
  for (const dev of DEVELOPER_ASSIGNED_ACCOUNTS) {
    byEmail.set(dev.email.toLowerCase(), dev);
  }
  for (const acct of parsed.accounts ?? []) {
    const key = acct.email.toLowerCase();
    if (!byEmail.has(key)) {
      byEmail.set(key, acct);
    }
  }

  return {
    accounts: Array.from(byEmail.values()),
    students: parsed.students ?? defaults.students,
    results: parsed.results ?? defaults.results,
    sheetMeta: parsed.sheetMeta ?? defaults.sheetMeta,
    answerKey: parsed.answerKey ?? defaults.answerKey,
    quizzes: parsed.quizzes ?? [],
  };
}

export function sanitizeUser(acct: TeacherAccount) {
  return {
    id: acct.id,
    email: acct.email,
    fullName: acct.fullName,
    role: acct.role,
    department: acct.department,
    gradeLevel: acct.gradeLevel,
    createdAt: acct.createdAt,
  };
}

export function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody<T>(req: IncomingMessage & { body?: unknown }): Promise<T> {
  if (req.body !== undefined) {
    return (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as T;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const text = Buffer.concat(chunks).toString('utf-8');
  return text ? (JSON.parse(text) as T) : ({} as T);
}

/**
 * Shared request handler for all `/api/*` endpoints (used by both Vite local plugin and Vercel serverless).
 */
export async function handleScanmoApi(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
  url: string,
  adapter: DbAdapter,
) {
  try {
    // POST /api/auth/login
    if (url === '/api/auth/login' && req.method === 'POST') {
      const body = await readJsonBody<{ email?: string; password?: string }>(req);
      const normEmail = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';

      const db = await adapter.readDb();
      const matched = db.accounts.find((a) => a.email.trim().toLowerCase() === normEmail);
      if (!matched || matched.password !== password) {
        sendJson(res, 401, { error: 'Invalid email/username or password.' });
        return;
      }
      sendJson(res, 200, { user: sanitizeUser(matched) });
      return;
    }

    // POST /api/auth/register
    if (url === '/api/auth/register' && req.method === 'POST') {
      const body = await readJsonBody<{
        email?: string;
        password?: string;
        fullName?: string;
        role?: 'teacher' | 'developer';
        department?: string;
        gradeLevel?: string;
      }>(req);

      const normEmail = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';
      const fullName = (body.fullName ?? '').trim();
      const role: 'teacher' | 'developer' = body.role === 'developer' ? 'developer' : 'teacher';
      const department = (body.department ?? '').trim();
      const gradeLevel = (body.gradeLevel ?? '').trim();

      if (!normEmail || !password || !fullName) {
        sendJson(res, 400, { error: 'Full name, email/username, and password are required.' });
        return;
      }

      if (role === 'teacher' && (!department || !gradeLevel)) {
        sendJson(res, 400, { error: 'Department and Grade Level are required for teacher accounts.' });
        return;
      }

      const db = await adapter.readDb();
      if (db.accounts.some((a) => a.email.trim().toLowerCase() === normEmail)) {
        sendJson(res, 409, { error: 'An account with this email/username already exists.' });
        return;
      }

      const created: TeacherAccount = {
        id: `acct-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        email: normEmail,
        password,
        fullName,
        role,
        department: role === 'teacher' ? department : undefined,
        gradeLevel: role === 'teacher' ? gradeLevel : undefined,
        createdAt: new Date().toISOString(),
      };

      db.accounts.push(created);
      await adapter.writeDb(db);
      sendJson(res, 201, { user: sanitizeUser(created) });
      return;
    }

    // GET /api/accounts
    if (url === '/api/accounts' && req.method === 'GET') {
      const db = await adapter.readDb();
      sendJson(res, 200, { accounts: db.accounts.map(sanitizeUser) });
      return;
    }

    // DELETE /api/accounts/:id
    if (url.startsWith('/api/accounts/') && req.method === 'DELETE') {
      const id = decodeURIComponent(url.slice('/api/accounts/'.length));
      const db = await adapter.readDb();
      db.accounts = db.accounts.filter((a) => a.id !== id);
      await adapter.writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    // PUT /api/accounts/:id — admin updates role, department, gradeLevel
    if (url.startsWith('/api/accounts/') && req.method === 'PUT') {
      const id = decodeURIComponent(url.slice('/api/accounts/'.length));
      const body = await readJsonBody<{
        role?: string;
        department?: string;
        gradeLevel?: string;
      }>(req);
      const db = await adapter.readDb();
      const idx = db.accounts.findIndex((a) => a.id === id);
      if (idx === -1) {
        sendJson(res, 404, { error: 'Account not found' });
        return;
      }
      if (body.role && (body.role === 'teacher' || body.role === 'developer')) {
        db.accounts[idx].role = body.role;
      }
      if (body.department !== undefined) {
        db.accounts[idx].department = body.department || undefined;
      }
      if (body.gradeLevel !== undefined) {
        db.accounts[idx].gradeLevel = body.gradeLevel || undefined;
      }
      await adapter.writeDb(db);
      sendJson(res, 200, { user: sanitizeUser(db.accounts[idx]) });
      return;
    }

    // GET /api/sync
    if (url === '/api/sync' && req.method === 'GET') {
      const db = await adapter.readDb();
      sendJson(res, 200, {
        students: db.students,
        results: db.results,
        sheetMeta: db.sheetMeta,
        answerKey: db.answerKey,
        quizzes: db.quizzes,
      });
      return;
    }

    // PUT /api/sync
    if (url === '/api/sync' && req.method === 'PUT') {
      const body = await readJsonBody<Partial<Omit<DbSchema, 'accounts'>>>(req);
      const db = await adapter.readDb();
      if (body.students !== undefined) db.students = body.students;
      if (body.results !== undefined) db.results = body.results;
      if (body.sheetMeta !== undefined) db.sheetMeta = body.sheetMeta;
      if (body.answerKey !== undefined) db.answerKey = body.answerKey;
      if (body.quizzes !== undefined) db.quizzes = body.quizzes;
      await adapter.writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    // POST /api/results (atomic append for simultaneous mobile/PC scanning)
    if (url === '/api/results' && req.method === 'POST') {
      const result = await readJsonBody<SavedScanResult>(req);
      const db = await adapter.readDb();
      db.results = [result, ...db.results];
      await adapter.writeDb(db);
      sendJson(res, 201, { ok: true, results: db.results });
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}
