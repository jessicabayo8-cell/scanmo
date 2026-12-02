import type { IncomingMessage, ServerResponse } from 'node:http';
import { Redis } from '@upstash/redis';

type LicenseDuration = 'trial' | '1m' | '3m' | '1y' | 'lifetime';

interface LicenseCodeRecord {
  id: string;
  code: string;
  duration: LicenseDuration;
  createdAt: string;
  createdBy: string;
  redeemedByEmail?: string;
  redeemedByName?: string;
  redeemedAt?: string;
}

interface TeacherAccount {
  id: string;
  email: string;
  password: string;
  fullName: string;
  role: 'developer' | 'teacher';
  schoolName?: string;
  department?: string;
  gradeLevel?: string;
  licenseDuration?: LicenseDuration;
  licenseExpiresAt?: string | null;
  createdAt: string;
}

interface UserWorkspaceData {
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

interface DbSchema {
  accounts: TeacherAccount[];
  licenses: LicenseCodeRecord[];
  userData: Record<string, UserWorkspaceData>;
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

function createEmptyWorkspace(): UserWorkspaceData {
  return {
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

function createDefaultDb(): DbSchema {
  return {
    accounts: [...DEVELOPER_ASSIGNED_ACCOUNTS],
    licenses: [],
    userData: {},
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
    licenses: Array.isArray(parsed.licenses) ? parsed.licenses : [],
    userData: parsed.userData && typeof parsed.userData === 'object' ? parsed.userData : {},
    students: parsed.students ?? defaults.students,
    results: parsed.results ?? defaults.results,
    sheetMeta: parsed.sheetMeta ?? defaults.sheetMeta,
    answerKey: parsed.answerKey ?? defaults.answerKey,
    quizzes: parsed.quizzes ?? [],
  };
}

function getWorkspaceForUser(db: DbSchema, userId: string): UserWorkspaceData {
  if (!userId) {
    return {
      students: db.students,
      results: db.results,
      sheetMeta: db.sheetMeta,
      answerKey: db.answerKey,
      quizzes: db.quizzes,
    };
  }
  if (db.userData[userId]) {
    return db.userData[userId];
  }
  // Migrate legacy global data only for the primary Admin account so existing admin work is kept
  if (userId === 'acct-admin-scanmo2026') {
    const seeded: UserWorkspaceData = {
      students: db.students ?? [],
      results: db.results ?? [],
      sheetMeta: db.sheetMeta ?? createEmptyWorkspace().sheetMeta,
      answerKey: db.answerKey ?? { ...DEFAULT_ANSWER_KEY },
      quizzes: db.quizzes ?? [],
    };
    db.userData[userId] = seeded;
    return seeded;
  }
  const fresh = createEmptyWorkspace();
  db.userData[userId] = fresh;
  return fresh;
}

function sanitizeUser(acct: TeacherAccount) {
  return {
    id: acct.id,
    email: acct.email,
    fullName: acct.fullName,
    role: acct.role,
    schoolName: acct.schoolName,
    department: acct.department,
    gradeLevel: acct.gradeLevel,
    licenseDuration: acct.licenseDuration,
    licenseExpiresAt: acct.licenseExpiresAt,
    createdAt: acct.createdAt,
  };
}

function generateLicenseCodeString(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `SM-${seg(4)}-${seg(4)}`;
}

function computeLicenseExpiry(duration: LicenseDuration, currentExpiry?: string | null): string | null {
  if (duration === 'lifetime') return null;
  const now = new Date();
  const cur = currentExpiry ? new Date(currentExpiry) : null;
  const base = cur && cur.getTime() > now.getTime() ? cur : now;
  const next = new Date(base.getTime());
  if (duration === '1m') next.setMonth(next.getMonth() + 1);
  else if (duration === '3m') next.setMonth(next.getMonth() + 3);
  else if (duration === '1y') next.setFullYear(next.getFullYear() + 1);
  return next.toISOString();
}

function formatDurationLabel(duration: LicenseDuration): string {
  if (duration === '1m') return '1 Month';
  if (duration === '3m') return '3 Months';
  if (duration === '1y') return '1 Year';
  return 'Lifetime';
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

function resolveUserId(req: IncomingMessage): string {
  const headerVal = req.headers['x-scanmo-user-id'];
  if (typeof headerVal === 'string' && headerVal.trim()) return headerVal.trim();
  const rawUrl = req.url ?? '/';
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    return (parsed.searchParams.get('userId') ?? '').trim();
  } catch {
    return '';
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
        schoolName?: string;
        department?: string;
        gradeLevel?: string;
      }>(req);

      const normEmail = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';
      const fullName = (body.fullName ?? '').trim();
      const role: 'teacher' | 'developer' = body.role === 'developer' ? 'developer' : 'teacher';
      const schoolName = (body.schoolName ?? '').trim();
      const department = (body.department ?? '').trim();
      const gradeLevel = (body.gradeLevel ?? '').trim();

      if (!normEmail || !password || !fullName) {
        sendJson(res, 400, { error: 'Full name, email/username, and password are required.' });
        return;
      }

      if (role === 'teacher' && (!schoolName || !department || !gradeLevel)) {
        sendJson(res, 400, {
          error: 'School Name, Department, and Grade Level are required for teacher accounts.',
        });
        return;
      }

      const db = await readDb();
      if (db.accounts.some((a) => a.email.trim().toLowerCase() === normEmail)) {
        sendJson(res, 409, { error: 'An account with this email/username already exists.' });
        return;
      }

      const trialExpiresAt =
        role === 'teacher'
          ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
          : null;

      const created: TeacherAccount = {
        id: `acct-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        email: normEmail,
        password,
        fullName,
        role,
        schoolName: schoolName || undefined,
        department: role === 'teacher' ? department : undefined,
        gradeLevel: role === 'teacher' ? gradeLevel : undefined,
        licenseDuration: role === 'teacher' ? 'trial' : 'lifetime',
        licenseExpiresAt: trialExpiresAt,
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
        schoolName?: string;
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
      if (body.schoolName !== undefined) {
        db.accounts[idx].schoolName = body.schoolName.trim() || undefined;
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

    // GET /api/sync (isolated per userId)
    if (url === '/api/sync' && req.method === 'GET') {
      const userId = resolveUserId(req);
      const db = await readDb();
      const ws = getWorkspaceForUser(db, userId);
      sendJson(res, 200, {
        students: ws.students,
        results: ws.results,
        sheetMeta: ws.sheetMeta,
        answerKey: ws.answerKey,
        quizzes: ws.quizzes,
      });
      return;
    }

    // PUT /api/sync (isolated per userId)
    if (url === '/api/sync' && req.method === 'PUT') {
      const userId = resolveUserId(req);
      const body = await readJsonBody<Partial<UserWorkspaceData>>(req);
      const db = await readDb();
      const ws = getWorkspaceForUser(db, userId);
      if (body.students !== undefined) ws.students = body.students;
      if (body.results !== undefined) ws.results = body.results;
      if (body.sheetMeta !== undefined) ws.sheetMeta = body.sheetMeta;
      if (body.answerKey !== undefined) ws.answerKey = body.answerKey;
      if (body.quizzes !== undefined) ws.quizzes = body.quizzes;
      if (userId) {
        db.userData[userId] = ws;
      } else {
        db.students = ws.students;
        db.results = ws.results;
        db.sheetMeta = ws.sheetMeta;
        db.answerKey = ws.answerKey;
        db.quizzes = ws.quizzes;
      }
      await writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    // POST /api/results (isolated per userId)
    if (url === '/api/results' && req.method === 'POST') {
      const userId = resolveUserId(req);
      const result = await readJsonBody<{ id?: string }>(req);
      const db = await readDb();
      const ws = getWorkspaceForUser(db, userId);
      const rid = result?.id;
      ws.results = rid
        ? [result, ...ws.results.filter((r) => (r as { id?: string })?.id !== rid)]
        : [result, ...ws.results];
      if (userId) {
        db.userData[userId] = ws;
      } else {
        db.results = ws.results;
      }
      await writeDb(db);
      sendJson(res, 201, { ok: true, results: ws.results });
      return;
    }

    // GET /api/licenses
    if (url === '/api/licenses' && req.method === 'GET') {
      const db = await readDb();
      sendJson(res, 200, { licenses: db.licenses });
      return;
    }

    // POST /api/licenses (admin creates new license code)
    if (url === '/api/licenses' && req.method === 'POST') {
      const body = await readJsonBody<{ duration?: LicenseDuration; createdBy?: string }>(req);
      const duration: LicenseDuration =
        body.duration === '1m' || body.duration === '3m' || body.duration === '1y' || body.duration === 'lifetime'
          ? body.duration
          : '1m';
      const db = await readDb();
      let code = generateLicenseCodeString();
      while (db.licenses.some((l) => l.code === code)) {
        code = generateLicenseCodeString();
      }
      const record: LicenseCodeRecord = {
        id: `lic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        code,
        duration,
        createdAt: new Date().toISOString(),
        createdBy: (body.createdBy ?? 'scanmo2026').trim(),
      };
      db.licenses = [record, ...db.licenses];
      await writeDb(db);
      sendJson(res, 201, { license: record });
      return;
    }

    // DELETE /api/licenses/:id
    if (url.startsWith('/api/licenses/') && req.method === 'DELETE') {
      const id = decodeURIComponent(url.slice('/api/licenses/'.length));
      const db = await readDb();
      db.licenses = db.licenses.filter((l) => l.id !== id);
      await writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    // POST /api/licenses/redeem
    if (url === '/api/licenses/redeem' && req.method === 'POST') {
      const body = await readJsonBody<{ code?: string; userId?: string }>(req);
      const normCode = (body.code ?? '').trim().toUpperCase();
      const userId = (body.userId ?? '').trim();

      if (!normCode || !userId) {
        sendJson(res, 400, { error: 'Please enter a valid license code.' });
        return;
      }

      const db = await readDb();
      const licIdx = db.licenses.findIndex((l) => l.code.toUpperCase() === normCode);
      if (licIdx === -1) {
        sendJson(res, 404, { error: 'Invalid license code. Please check the code and try again.' });
        return;
      }

      const lic = db.licenses[licIdx];
      if (lic.redeemedAt) {
        sendJson(res, 409, {
          error: `This license code (${lic.code}) has already been used and cannot be redeemed again.`,
        });
        return;
      }

      const acctIdx = db.accounts.findIndex((a) => a.id === userId);
      if (acctIdx === -1) {
        sendJson(res, 404, { error: 'User account not found.' });
        return;
      }

      const acct = db.accounts[acctIdx];
      const nextExpiry =
        acct.licenseDuration === 'lifetime'
          ? null
          : computeLicenseExpiry(lic.duration, acct.licenseExpiresAt);

      db.accounts[acctIdx] = {
        ...acct,
        licenseDuration: acct.licenseDuration === 'lifetime' ? 'lifetime' : lic.duration,
        licenseExpiresAt: nextExpiry,
      };
      db.licenses[licIdx] = {
        ...lic,
        redeemedByEmail: acct.email,
        redeemedByName: acct.fullName,
        redeemedAt: new Date().toISOString(),
      };
      await writeDb(db);

      const durationLabel = formatDurationLabel(lic.duration);
      sendJson(res, 200, {
        user: sanitizeUser(db.accounts[acctIdx]),
        license: db.licenses[licIdx],
        durationLabel,
        message: `License Code ${lic.code} is good for ${durationLabel}. It has been activated on your account and cannot be used again.`,
      });
      return;
    }

    sendJson(res, 404, { error: `API route not found: ${url}` });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}
