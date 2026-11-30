import type { IncomingMessage, ServerResponse } from 'node:http';
import { Redis } from '@upstash/redis';

interface TeacherAccount {
  id: string;
  email: string;
  password: string;
  fullName: string;
  role: 'developer' | 'teacher';
  department?: string;
  gradeLevel?: string;
  createdAt: string;
}

interface DbSchema {
  accounts: TeacherAccount[];
  students: unknown[];
  results: unknown[];
  sheetMeta: {
    testTitle: string;
    subtitle: string;
    questionCount: number;
  };
  answerKey: Record<number, string>;
  quizzes: unknown[];
}

const REDIS_DB_KEY = 'scanmo:db:v1';

const DEVELOPER_ASSIGNED_ACCOUNTS: readonly TeacherAccount[] = [
  {
    id: 'acct-admin-scanmo2026',
    email: 'scanmo2026',
    password: 'adminscanmo080995',
    fullName: 'ScanMO Administrator',
    role: 'developer',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

const DEFAULT_ANSWER_KEY: Record<number, string> = {
  1: 'A', 2: 'C', 3: 'B', 4: 'D', 5: 'A', 6: 'B', 7: 'D', 8: 'C', 9: 'A', 10: 'B',
  11: 'C', 12: 'D', 13: 'A', 14: 'C', 15: 'B', 16: 'D', 17: 'A', 18: 'D', 19: 'B', 20: 'C',
};

function createDefaultDb(): DbSchema {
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

function normalizeDb(parsed: Partial<DbSchema> | null | undefined): DbSchema {
  const defaults = createDefaultDb();
  if (!parsed) return defaults;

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

function sanitizeUser(acct: TeacherAccount) {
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

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody<T>(req: IncomingMessage & { body?: unknown }): Promise<T> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return (req.body ? JSON.parse(req.body) : {}) as T;
    }
    return req.body as T;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const text = Buffer.concat(chunks).toString('utf-8');
  return text ? (JSON.parse(text) as T) : ({} as T);
}

function createRedisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  return new Redis({ url, token });
}

function resolveApiPath(req: IncomingMessage): string {
  const rawUrl = req.url ?? '/';
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    const rewritten = parsed.searchParams.get('__path');
    if (rewritten) {
      return rewritten.startsWith('/') ? rewritten : `/${rewritten}`;
    }
    return parsed.pathname;
  } catch {
    return rawUrl.split('?')[0] ?? '/';
  }
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  try {
    const redis = createRedisClient();
    if (!redis) {
      sendJson(res, 500, {
        error:
          'Database not configured. Connect Upstash Redis in Vercel Storage (sets UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN), then Redeploy.',
      });
      return;
    }

    const readDb = async (): Promise<DbSchema> => {
      const stored = await redis.get<Partial<DbSchema>>(REDIS_DB_KEY);
      const db = normalizeDb(stored);
      if (!stored) {
        await redis.set(REDIS_DB_KEY, db);
      }
      return db;
    };

    const writeDb = async (db: DbSchema) => {
      await redis.set(REDIS_DB_KEY, db);
    };

    const url = resolveApiPath(req);

    // POST /api/auth/login
    if (url === '/api/auth/login' && req.method === 'POST') {
      const body = await readJsonBody<{ email?: string; password?: string }>(req);
      const normEmail = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';

      const db = await readDb();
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

      const db = await readDb();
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
      await writeDb(db);
      sendJson(res, 201, { user: sanitizeUser(created) });
      return;
    }

    // GET /api/accounts
    if (url === '/api/accounts' && req.method === 'GET') {
      const db = await readDb();
      sendJson(res, 200, { accounts: db.accounts.map(sanitizeUser) });
      return;
    }

    // DELETE /api/accounts/:id
    if (url.startsWith('/api/accounts/') && req.method === 'DELETE') {
      const id = decodeURIComponent(url.slice('/api/accounts/'.length));
      const db = await readDb();
      db.accounts = db.accounts.filter((a) => a.id !== id);
      await writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    // PUT /api/accounts/:id
    if (url.startsWith('/api/accounts/') && req.method === 'PUT') {
      const id = decodeURIComponent(url.slice('/api/accounts/'.length));
      const body = await readJsonBody<{
        role?: string;
        department?: string;
        gradeLevel?: string;
      }>(req);
      const db = await readDb();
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
      await writeDb(db);
      sendJson(res, 200, { user: sanitizeUser(db.accounts[idx]) });
      return;
    }

    // GET /api/sync
    if (url === '/api/sync' && req.method === 'GET') {
      const db = await readDb();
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
      const db = await readDb();
      if (body.students !== undefined) db.students = body.students;
      if (body.results !== undefined) db.results = body.results;
      if (body.sheetMeta !== undefined) db.sheetMeta = body.sheetMeta;
      if (body.answerKey !== undefined) db.answerKey = body.answerKey;
      if (body.quizzes !== undefined) db.quizzes = body.quizzes;
      await writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    // POST /api/results
    if (url === '/api/results' && req.method === 'POST') {
      const result = await readJsonBody<unknown>(req);
      const db = await readDb();
      db.results = [result, ...db.results];
      await writeDb(db);
      sendJson(res, 201, { ok: true, results: db.results });
      return;
    }

    sendJson(res, 404, { error: `API route not found: ${url}` });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}
