import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@libsql/client';
import { neon } from '@neondatabase/serverless';
import { Redis } from '@upstash/redis';

type LicenseDuration = 'trial' | '1m' | '3m' | '1y' | 'lifetime';
type UserRole = 'developer' | 'super_admin' | 'dept_admin' | 'teacher';

interface SchoolRecord {
  id: string;
  displayName: string;
  normalizedName: string;
  createdAt: string;
}

interface MasterStudentRecord {
  id: string;
  scanmoId: string;
  lrn: string;
  firstName: string;
  lastName: string;
  fullName: string;
  gradeLevel: string;
  section: string;
  quizClass: string;
  schoolId: string;
  departments?: string[];
  addedByUserId?: string;
  updatedAt: string;
}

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
  role: UserRole;
  schoolId?: string;
  schoolName?: string;
  department?: string;
  gradeLevel?: string;
  licenseDuration?: LicenseDuration;
  licenseExpiresAt?: string | null;
  referralCode?: string;
  referredByUserId?: string;
  referredByName?: string;
  referredByEmail?: string;
  referredByCode?: string;
  referredAt?: string;
  lastActiveAt?: string;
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
  ecrSheetUrl?: string;
  ecrScriptUrl?: string;
  ecrSectionLinks?: Record<string, { sheetUrl?: string; scriptUrl?: string }>;
  docxHeaderFooter?: unknown;
  curriculumBanks?: unknown[];
  lockedSessions?: Array<{
    id: string;
    quizId: string;
    quizName: string;
    studentId: string;
    fullName: string;
    gradeLevel: string;
    section: string;
    warningsCount: number;
    reason: string;
    lockedAt: string;
    status: 'locked' | 'unlocked';
    unlockedAt?: string;
  }>;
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
const REDIS_META_KEY = 'keypop:meta:v1';
const wsKey = (userId?: string) => `keypop:ws:${(userId || 'shared').trim()}`;
const schoolRosterKey = (schoolId: string) => `keypop:school:roster:${schoolId}`;
const schoolSeqKey = (schoolId: string) => `keypop:school:seq:${schoolId}`;

function normalizeSchoolName(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function normalizeLrnKey(raw: string): string {
  return String(raw ?? '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .trim()
    .toUpperCase();
}

function isSuperAdminRole(role?: string): boolean {
  return role === 'developer' || role === 'super_admin';
}

function canManageSchoolRosterRole(role?: string): boolean {
  return role === 'developer' || role === 'super_admin' || role === 'dept_admin';
}

export interface AdminAnnouncement {
  id: string;
  title: string;
  badgeText?: string;
  body: string;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
  createdBy?: string;
}

export interface MaintenanceState {
  enabled: boolean;
  message: string;
  updatedAt?: string;
  updatedBy?: string;
}

interface MetaSchema {
  accounts: TeacherAccount[];
  licenses: LicenseCodeRecord[];
  announcements?: AdminAnnouncement[];
  eosyBackupReminderActive?: boolean;
  schools?: SchoolRecord[];
  maintenance?: MaintenanceState;
}

function slimWorkspaceForCloud(ws: UserWorkspaceData): UserWorkspaceData {
  const results = Array.isArray(ws.results)
    ? ws.results.map((r) => {
        if (!r || typeof r !== 'object') return r;
        const rec = r as Record<string, unknown>;
        if ('capturedImageUrl' in rec) {
          const { capturedImageUrl: _omitted, ...rest } = rec;
          return rest;
        }
        return r;
      })
    : [];
  // Never store heavy header/footer base64 images or parsed LAW curriculum banks in cloud Postgres
  let slimHeaderFooter = ws.docxHeaderFooter;
  if (slimHeaderFooter && typeof slimHeaderFooter === 'object') {
    const { headerImage: _h, footerImage: _f, ...textOnly } = slimHeaderFooter as Record<string, unknown>;
    slimHeaderFooter = textOnly;
  }
  return {
    ...ws,
    results,
    docxHeaderFooter: slimHeaderFooter,
    curriculumBanks: [],
  };
}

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

function computeTrialExpiry14Weekdays(startIso?: string): string {
  const d = startIso ? new Date(startIso) : new Date();
  if (Number.isNaN(d.getTime())) {
    const fallback = new Date();
    let added = 0;
    while (added < 14) {
      fallback.setDate(fallback.getDate() + 1);
      const day = fallback.getDay();
      if (day !== 0 && day !== 6) added += 1;
    }
    return fallback.toISOString();
  }
  let added = 0;
  while (added < 14) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay();
    if (day !== 0 && day !== 6) added += 1;
  }
  return d.toISOString();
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
      // Upgrade all existing & active trial accounts to 14 weekdays (excluding Sat & Sun)
      if (acct.role !== 'developer' && acct.licenseDuration === 'trial') {
        const expected14 = computeTrialExpiry14Weekdays(acct.createdAt);
        const curMs = acct.licenseExpiresAt ? new Date(acct.licenseExpiresAt).getTime() : 0;
        const expMs = new Date(expected14).getTime();
        byEmail.set(key, {
          ...acct,
          licenseExpiresAt: !curMs || curMs < expMs ? expected14 : acct.licenseExpiresAt,
        });
      } else {
        byEmail.set(key, acct);
      }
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

function deriveReferralCode(acct: Pick<TeacherAccount, 'id' | 'referralCode'>): string {
  if (acct.referralCode && acct.referralCode.trim()) {
    return acct.referralCode.trim().toUpperCase();
  }
  const clean = acct.id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `KP-${clean.slice(-6) || 'USER'}`;
}

function sanitizeUser(acct: TeacherAccount) {
  return {
    id: acct.id,
    email: acct.email,
    fullName: acct.fullName,
    role: acct.role,
    schoolId: acct.schoolId,
    schoolName: acct.schoolName,
    department: acct.department,
    gradeLevel: acct.gradeLevel,
    licenseDuration: acct.licenseDuration,
    licenseExpiresAt: acct.licenseExpiresAt,
    referralCode: deriveReferralCode(acct),
    referredByName: acct.referredByName,
    referredByEmail: acct.referredByEmail,
    referredByCode: acct.referredByCode,
    lastActiveAt: acct.lastActiveAt,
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

const MAX_JSON_BODY_BYTES = 4 * 1024 * 1024; // 4 MB payload limit
const memRateBuckets = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: IncomingMessage): string {
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf.trim()) return cf.trim();
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  const real = req.headers['x-real-ip'];
  if (typeof real === 'string' && real.trim()) return real.trim();
  return req.socket?.remoteAddress || 'unknown';
}

function checkMemoryRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  if (memRateBuckets.size > 5000) {
    for (const [k, v] of memRateBuckets.entries()) {
      if (v.resetAt <= now) memRateBuckets.delete(k);
    }
  }
  const existing = memRateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    memRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  existing.count += 1;
  if (existing.count > limit) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

async function verifyTurnstileToken(
  token: string | undefined,
  remoteIp: string,
): Promise<{ ok: boolean; error?: string }> {
  const secret = (process.env.TURNSTILE_SECRET_KEY ?? '').trim();
  if (!secret) {
    // Turnstile secret key not configured yet in Vercel env — allow request while rate limits remain active
    return { ok: true };
  }
  const cleanToken = (token ?? '').trim();
  if (!cleanToken) {
    // Fallback for school firewalls / in-app browsers (e.g. Messenger) that block challenges.cloudflare.com:
    // allow under stricter IP rate limit so real teachers are never locked out.
    const fallbackRl = checkMemoryRateLimit(`no-turnstile:${remoteIp}`, 8, 10 * 60_000);
    if (!fallbackRl.allowed) {
      return {
        ok: false,
        error: 'Too many requests without security verification. Please reload the page or try again in a few minutes.',
      };
    }
    return { ok: true };
  }
  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', cleanToken);
    if (remoteIp && remoteIp !== 'unknown') form.set('remoteip', remoteIp);
    const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    const data = (await verifyRes.json()) as { success?: boolean };
    if (!data.success) {
      return { ok: false, error: 'Background bot protection check failed. Please refresh and try again.' };
    }
    return { ok: true };
  } catch {
    // Do not hard-block legitimate teachers if Cloudflare siteverify has a transient network hiccup
    return { ok: true };
  }
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.end(JSON.stringify(payload));
}

async function readJsonBody<T>(req: IncomingMessage & { body?: unknown }): Promise<T> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf-8') > MAX_JSON_BODY_BYTES) {
        throw new Error('Request payload too large.');
      }
      return (req.body ? JSON.parse(req.body) : {}) as T;
    }
    return req.body as T;
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_JSON_BODY_BYTES) {
      throw new Error('Request payload too large.');
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf-8');
  return text ? (JSON.parse(text) as T) : ({} as T);
}

interface KvStore {
  get: <T>(key: string) => Promise<T | null>;
  set: (key: string, value: unknown) => Promise<void>;
  del: (key: string) => Promise<void>;
}

let tursoTableInit: Promise<void> | null = null;
let neonTableInit: Promise<void> | null = null;
let autoBulkMigrateAttempted = false;

function getDbEnvConfig() {
  const pgUrl =
    process.env.KEYPOP_DATABASE_URL ??
    process.env.DATABASE_URL ??
    process.env.POSTGRES_URL ??
    process.env.POSTGRES_URL_NON_POOLING;
  const tursoUrl =
    process.env.TURSO_DATABASE_URL ??
    process.env.KEYPOP_TURSO_DATABASE_URL ??
    process.env.STORAGE_TURSO_DATABASE_URL;
  const tursoToken =
    process.env.TURSO_AUTH_TOKEN ??
    process.env.KEYPOP_TURSO_AUTH_TOKEN ??
    process.env.STORAGE_TURSO_AUTH_TOKEN;
  const redisUrl =
    process.env.KEYPOP_REDIS_URL ??
    process.env.UPSTASH_REDIS_REST_URL ??
    process.env.KV_REST_API_URL;
  const redisToken =
    process.env.KEYPOP_REDIS_TOKEN ??
    process.env.UPSTASH_REDIS_REST_TOKEN ??
    process.env.KV_REST_API_TOKEN;
  return { pgUrl, tursoUrl, tursoToken, redisUrl, redisToken };
}

async function runBulkUpstashToTursoMigration(
  tursoUrl: string,
  tursoToken: string | undefined,
  redisUrl: string,
  redisToken: string,
  overwrite = false,
): Promise<{
  migratedCount: number;
  mergedMetaAccounts: number;
  skippedCount: number;
  totalUpstashKeys: number;
  totalTursoKeys: number;
}> {
  const client = createClient({ url: tursoUrl, authToken: tursoToken || undefined });
  await client.execute(
    `CREATE TABLE IF NOT EXISTS keypop_kv (
      k TEXT PRIMARY KEY,
      v TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
  );

  const r = new Redis({ url: redisUrl, token: redisToken });
  const existingKeys = new Set<string>();
  const existingRes = await client.execute('SELECT k FROM keypop_kv');
  for (const row of existingRes.rows) {
    if (typeof row.k === 'string') existingKeys.add(row.k);
  }

  let currentTursoMeta: Partial<MetaSchema> | null = null;
  const existingMetaRes = await client.execute({
    sql: 'SELECT v FROM keypop_kv WHERE k = ? LIMIT 1',
    args: [REDIS_META_KEY],
  });
  if (existingMetaRes.rows.length > 0 && existingMetaRes.rows[0].v != null) {
    try {
      const raw = existingMetaRes.rows[0].v;
      currentTursoMeta = typeof raw === 'string' ? JSON.parse(raw) : (raw as Partial<MetaSchema>);
    } catch {
      currentTursoMeta = null;
    }
  }

  const keysToInspect = new Set<string>([REDIS_META_KEY, REDIS_DB_KEY]);
  try {
    const wsKeys = (await r.keys('keypop:ws:*')) as string[];
    if (Array.isArray(wsKeys)) {
      for (const wk of wsKeys) {
        if (typeof wk === 'string' && wk) keysToInspect.add(wk);
      }
    }
  } catch {
    // Fallback if KEYS is restricted; still check meta + legacy DB
  }

  let migratedCount = 0;
  let mergedMetaAccounts = 0;
  let skippedCount = 0;
  let totalUpstashKeys = 0;

  for (const key of keysToInspect) {
    const val = await r.get<unknown>(key);
    if (val === null || val === undefined) continue;
    totalUpstashKeys += 1;

    // Smart-merge REDIS_META_KEY so all teacher accounts, schools, licenses, and announcements
    // from Upstash are restored WITHOUT overwriting newer records in Turso.
    if (key === REDIS_META_KEY && !overwrite && currentTursoMeta) {
      const upMeta = (typeof val === 'string' ? JSON.parse(val) : val) as Partial<MetaSchema>;
      const tursoAccounts = Array.isArray(currentTursoMeta.accounts) ? currentTursoMeta.accounts : [];
      const upAccounts = Array.isArray(upMeta.accounts) ? upMeta.accounts : [];
      const byAcctId = new Set<string>();
      const byAcctEmail = new Set<string>();
      const mergedAccounts: TeacherAccount[] = [];
      for (const a of tursoAccounts) {
        if (!a) continue;
        byAcctId.add(a.id);
        byAcctEmail.add((a.email || '').toLowerCase());
        mergedAccounts.push(a);
      }
      for (const a of upAccounts) {
        if (!a) continue;
        const emailKey = (a.email || '').toLowerCase();
        if (!byAcctId.has(a.id) && (!emailKey || !byAcctEmail.has(emailKey))) {
          byAcctId.add(a.id);
          if (emailKey) byAcctEmail.add(emailKey);
          mergedAccounts.push(a);
          mergedMetaAccounts += 1;
        }
      }

      const tursoLicenses = Array.isArray(currentTursoMeta.licenses) ? currentTursoMeta.licenses : [];
      const upLicenses = Array.isArray(upMeta.licenses) ? upMeta.licenses : [];
      const seenCodes = new Set(tursoLicenses.map((l) => l.code));
      const mergedLicenses = [...tursoLicenses];
      for (const l of upLicenses) {
        if (l && l.code && !seenCodes.has(l.code)) {
          seenCodes.add(l.code);
          mergedLicenses.push(l);
        }
      }

      const tursoSchools = Array.isArray(currentTursoMeta.schools) ? currentTursoMeta.schools : [];
      const upSchools = Array.isArray(upMeta.schools) ? upMeta.schools : [];
      const seenSchoolIds = new Set(tursoSchools.map((s) => s.id));
      const seenSchoolNorms = new Set(tursoSchools.map((s) => (s.normalizedName || '').toLowerCase()));
      const mergedSchools = [...tursoSchools];
      for (const s of upSchools) {
        if (!s) continue;
        const norm = (s.normalizedName || '').toLowerCase();
        if (!seenSchoolIds.has(s.id) && (!norm || !seenSchoolNorms.has(norm))) {
          seenSchoolIds.add(s.id);
          if (norm) seenSchoolNorms.add(norm);
          mergedSchools.push(s);
        }
      }

      const tursoAnns = Array.isArray(currentTursoMeta.announcements) ? currentTursoMeta.announcements : [];
      const upAnns = Array.isArray(upMeta.announcements) ? upMeta.announcements : [];
      const seenAnnIds = new Set(tursoAnns.map((an) => an.id));
      const mergedAnns = [...tursoAnns];
      for (const an of upAnns) {
        if (an && an.id && !seenAnnIds.has(an.id)) {
          seenAnnIds.add(an.id);
          mergedAnns.push(an);
        }
      }

      const mergedMeta: MetaSchema = {
        accounts: mergedAccounts,
        licenses: mergedLicenses,
        schools: mergedSchools,
        announcements: mergedAnns,
        eosyBackupReminderActive: currentTursoMeta.eosyBackupReminderActive,
        maintenance: currentTursoMeta.maintenance,
      };
      await client.execute({
        sql: `INSERT INTO keypop_kv (k, v, updated_at)
              VALUES (?, ?, ?)
              ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`,
        args: [REDIS_META_KEY, JSON.stringify(mergedMeta), new Date().toISOString()],
      });
      currentTursoMeta = mergedMeta;
      migratedCount += 1;
      continue;
    }

    // Legacy single-doc snapshot (scanmo:db:v1): also extract accounts into meta if missing
    if (key === REDIS_DB_KEY && !overwrite) {
      try {
        const legacyDb = normalizeDb(
          (typeof val === 'string' ? JSON.parse(val) : val) as Partial<DbSchema>,
        );
        if (legacyDb.accounts.length > 0 && currentTursoMeta) {
          const curAccts = Array.isArray(currentTursoMeta.accounts) ? currentTursoMeta.accounts : [];
          const byId = new Set(curAccts.map((a) => a.id));
          const byEmail = new Set(curAccts.map((a) => (a.email || '').toLowerCase()));
          const nextAccts = [...curAccts];
          let added = 0;
          for (const a of legacyDb.accounts) {
            const ek = (a.email || '').toLowerCase();
            if (!byId.has(a.id) && (!ek || !byEmail.has(ek))) {
              byId.add(a.id);
              if (ek) byEmail.add(ek);
              nextAccts.push(a);
              added += 1;
              mergedMetaAccounts += 1;
            }
          }
          if (added > 0) {
            const nextMeta: MetaSchema = {
              accounts: nextAccts,
              licenses: currentTursoMeta.licenses ?? [],
              schools: currentTursoMeta.schools ?? [],
              announcements: currentTursoMeta.announcements ?? [],
            };
            await client.execute({
              sql: `INSERT INTO keypop_kv (k, v, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`,
              args: [REDIS_META_KEY, JSON.stringify(nextMeta), new Date().toISOString()],
            });
            currentTursoMeta = nextMeta;
          }
        }
        // Migrate each user workspace inside legacyDb if missing in Turso
        for (const [uid, ws] of Object.entries(legacyDb.userData ?? {})) {
          const wk = wsKey(uid);
          if (!existingKeys.has(wk)) {
            await client.execute({
              sql: `INSERT INTO keypop_kv (k, v, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`,
              args: [wk, JSON.stringify(slimWorkspaceForCloud(ws)), new Date().toISOString()],
            });
            existingKeys.add(wk);
            migratedCount += 1;
          }
        }
      } catch {
        // ignore legacy parse error
      }
      continue;
    }

    if (!overwrite && existingKeys.has(key)) {
      skippedCount += 1;
      continue;
    }

    const jsonStr = typeof val === 'string' ? val : JSON.stringify(val ?? {});
    await client.execute({
      sql: `INSERT INTO keypop_kv (k, v, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`,
      args: [key, jsonStr, new Date().toISOString()],
    });
    existingKeys.add(key);
    migratedCount += 1;
  }

  const countRes = await client.execute('SELECT COUNT(*) AS cnt FROM keypop_kv');
  const totalTursoKeys = Number(countRes.rows[0]?.cnt ?? 0);

  return {
    migratedCount,
    mergedMetaAccounts,
    skippedCount,
    totalUpstashKeys,
    totalTursoKeys,
  };
}

async function runBulkNeonToTursoMigration(
  tursoUrl: string,
  tursoToken: string | undefined,
  pgUrl: string,
  overwrite = false,
): Promise<{
  migratedCount: number;
  mergedMetaAccounts: number;
  skippedCount: number;
  totalNeonKeys: number;
  totalTursoKeys: number;
}> {
  const client = createClient({ url: tursoUrl, authToken: tursoToken || undefined });
  await client.execute(
    `CREATE TABLE IF NOT EXISTS keypop_kv (
      k TEXT PRIMARY KEY,
      v TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
  );

  const sql = neon(pgUrl);
  const neonRows = (await sql`SELECT k, v, updated_at FROM keypop_kv`) as Array<{
    k: string;
    v: unknown;
    updated_at?: string | Date;
  }>;

  const existingKeys = new Set<string>();
  const existingMetaRes = await client.execute({
    sql: 'SELECT v FROM keypop_kv WHERE k = ? LIMIT 1',
    args: [REDIS_META_KEY],
  });
  let currentTursoMeta: Partial<MetaSchema> | null = null;
  if (existingMetaRes.rows.length > 0 && existingMetaRes.rows[0].v != null) {
    try {
      const raw = existingMetaRes.rows[0].v;
      currentTursoMeta = typeof raw === 'string' ? JSON.parse(raw) : (raw as Partial<MetaSchema>);
    } catch {
      currentTursoMeta = null;
    }
  }

  if (!overwrite) {
    const existingRes = await client.execute('SELECT k FROM keypop_kv');
    for (const row of existingRes.rows) {
      if (typeof row.k === 'string') existingKeys.add(row.k);
    }
  }

  let migratedCount = 0;
  let mergedMetaAccounts = 0;
  let skippedCount = 0;
  for (const row of neonRows) {
    const key = String(row.k ?? '');
    if (!key) continue;

    // ALWAYS smart-merge REDIS_META_KEY so created teacher accounts, schools,
    // licenses, and announcements from Neon are NEVER skipped even if Turso
    // already initialized a fresh meta record.
    if (key === REDIS_META_KEY && !overwrite && currentTursoMeta) {
      try {
        const neonMeta = (
          typeof row.v === 'string' ? JSON.parse(row.v) : (row.v ?? {})
        ) as Partial<MetaSchema>;

        const tursoAccounts = Array.isArray(currentTursoMeta.accounts) ? currentTursoMeta.accounts : [];
        const neonAccounts = Array.isArray(neonMeta.accounts) ? neonMeta.accounts : [];
        const byAcctId = new Set<string>();
        const byAcctEmail = new Set<string>();
        const mergedAccounts: TeacherAccount[] = [];
        for (const a of tursoAccounts) {
          if (!a) continue;
          byAcctId.add(a.id);
          byAcctEmail.add((a.email || '').toLowerCase());
          mergedAccounts.push(a);
        }
        for (const a of neonAccounts) {
          if (!a) continue;
          const emailKey = (a.email || '').toLowerCase();
          if (!byAcctId.has(a.id) && (!emailKey || !byAcctEmail.has(emailKey))) {
            byAcctId.add(a.id);
            if (emailKey) byAcctEmail.add(emailKey);
            mergedAccounts.push(a);
            mergedMetaAccounts += 1;
          }
        }

        const tursoLicenses = Array.isArray(currentTursoMeta.licenses) ? currentTursoMeta.licenses : [];
        const neonLicenses = Array.isArray(neonMeta.licenses) ? neonMeta.licenses : [];
        const seenCodes = new Set(tursoLicenses.map((l) => l.code));
        const mergedLicenses = [...tursoLicenses];
        for (const l of neonLicenses) {
          if (l && l.code && !seenCodes.has(l.code)) {
            seenCodes.add(l.code);
            mergedLicenses.push(l);
          }
        }

        const tursoSchools = Array.isArray(currentTursoMeta.schools) ? currentTursoMeta.schools : [];
        const neonSchools = Array.isArray(neonMeta.schools) ? neonMeta.schools : [];
        const seenSchoolIds = new Set(tursoSchools.map((s) => s.id));
        const seenSchoolNorms = new Set(tursoSchools.map((s) => (s.normalizedName || '').toLowerCase()));
        const mergedSchools = [...tursoSchools];
        for (const s of neonSchools) {
          if (!s) continue;
          const norm = (s.normalizedName || '').toLowerCase();
          if (!seenSchoolIds.has(s.id) && (!norm || !seenSchoolNorms.has(norm))) {
            seenSchoolIds.add(s.id);
            if (norm) seenSchoolNorms.add(norm);
            mergedSchools.push(s);
          }
        }

        const tursoAnns = Array.isArray(currentTursoMeta.announcements) ? currentTursoMeta.announcements : [];
        const neonAnns = Array.isArray(neonMeta.announcements) ? neonMeta.announcements : [];
        const seenAnnIds = new Set(tursoAnns.map((an) => an.id));
        const mergedAnns = [...tursoAnns];
        for (const an of neonAnns) {
          if (an && an.id && !seenAnnIds.has(an.id)) {
            seenAnnIds.add(an.id);
            mergedAnns.push(an);
          }
        }

        const mergedMeta: MetaSchema = {
          accounts: mergedAccounts,
          licenses: mergedLicenses,
          schools: mergedSchools,
          announcements: mergedAnns,
          eosyBackupReminderActive: currentTursoMeta.eosyBackupReminderActive,
          maintenance: currentTursoMeta.maintenance,
        };
        await client.execute({
          sql: `INSERT INTO keypop_kv (k, v, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`,
          args: [REDIS_META_KEY, JSON.stringify(mergedMeta), new Date().toISOString()],
        });
        migratedCount += 1;
        continue;
      } catch {
        // Fall through to normal skip if JSON parse fails
      }
    }

    if (!overwrite && existingKeys.has(key)) {
      skippedCount += 1;
      continue;
    }
    const jsonStr = typeof row.v === 'string' ? row.v : JSON.stringify(row.v ?? {});
    const updatedAt = row.updated_at
      ? new Date(row.updated_at as string | Date).toISOString()
      : new Date().toISOString();
    await client.execute({
      sql: `INSERT INTO keypop_kv (k, v, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`,
      args: [key, jsonStr, updatedAt],
    });
    migratedCount += 1;
  }

  const countRes = await client.execute('SELECT COUNT(*) AS cnt FROM keypop_kv');
  const totalTursoKeys = Number(countRes.rows[0]?.cnt ?? 0);

  return {
    migratedCount,
    mergedMetaAccounts,
    skippedCount,
    totalNeonKeys: neonRows.length,
    totalTursoKeys,
  };
}

function createNeonStore(pgUrl: string): KvStore {
  const sql = neon(pgUrl);
  const ensureTable = async () => {
    if (!neonTableInit) {
      neonTableInit = sql`
        CREATE TABLE IF NOT EXISTS keypop_kv (
          k TEXT PRIMARY KEY,
          v JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `.then(() => undefined);
    }
    await neonTableInit;
  };

  return {
    async get<T>(key: string): Promise<T | null> {
      await ensureTable();
      const rows = (await sql`SELECT v FROM keypop_kv WHERE k = ${key} LIMIT 1`) as Array<{
        v: T;
      }>;
      return rows.length > 0 ? rows[0].v : null;
    },
    async set(key: string, value: unknown): Promise<void> {
      await ensureTable();
      const jsonStr = JSON.stringify(value ?? {});
      await sql`
        INSERT INTO keypop_kv (k, v, updated_at)
        VALUES (${key}, ${jsonStr}::jsonb, NOW())
        ON CONFLICT (k) DO UPDATE
          SET v = EXCLUDED.v,
              updated_at = NOW()
      `;
    },
    async del(key: string): Promise<void> {
      await ensureTable();
      await sql`DELETE FROM keypop_kv WHERE k = ${key}`;
    },
  };
}

function createKvStore(): KvStore | null {
  const pgUrl =
    process.env.KEYPOP_DATABASE_URL ??
    process.env.DATABASE_URL ??
    process.env.POSTGRES_URL ??
    process.env.POSTGRES_URL_NON_POOLING;

  const tursoUrl =
    process.env.TURSO_DATABASE_URL ??
    process.env.KEYPOP_TURSO_DATABASE_URL ??
    process.env.STORAGE_TURSO_DATABASE_URL;
  const tursoToken =
    process.env.TURSO_AUTH_TOKEN ??
    process.env.KEYPOP_TURSO_AUTH_TOKEN ??
    process.env.STORAGE_TURSO_AUTH_TOKEN;

  // Prefer Turso (libSQL) when connected in Vercel Storage.
  // If Neon is also still configured, lazily migrate existing keys from Neon -> Turso on first read.
  if (tursoUrl) {
    const client = createClient({
      url: tursoUrl,
      authToken: tursoToken || undefined,
    });
    const neonFallback = pgUrl ? createNeonStore(pgUrl) : null;

    const ensureTursoTable = async () => {
      if (!tursoTableInit) {
        tursoTableInit = client
          .execute(
            `CREATE TABLE IF NOT EXISTS keypop_kv (
              k TEXT PRIMARY KEY,
              v TEXT NOT NULL,
              updated_at TEXT NOT NULL
            )`,
          )
          .then(() => undefined);
      }
      await tursoTableInit;
      // Trigger one-time automatic bulk migration from Neon -> Turso when both are configured
      if (neonFallback && pgUrl && !autoBulkMigrateAttempted) {
        autoBulkMigrateAttempted = true;
        try {
          await runBulkNeonToTursoMigration(tursoUrl, tursoToken, pgUrl, false);
        } catch {
          // If Neon is suspended (e.g. HTTP 402 quota exceeded), continue smoothly on Turso
        }
      }
    };

    return {
      async get<T>(key: string): Promise<T | null> {
        await ensureTursoTable();
        const res = await client.execute({
          sql: 'SELECT v FROM keypop_kv WHERE k = ? LIMIT 1',
          args: [key],
        });
        if (res.rows.length > 0 && res.rows[0].v != null) {
          const raw = res.rows[0].v;
          if (typeof raw === 'string') {
            return JSON.parse(raw) as T;
          }
          return raw as T;
        }
        // Seamless one-time read-through migration from Neon -> Turso
        if (neonFallback) {
          try {
            const legacyVal = await neonFallback.get<T>(key);
            if (legacyVal !== null) {
              const jsonStr = JSON.stringify(legacyVal);
              await client.execute({
                sql: `INSERT INTO keypop_kv (k, v, updated_at)
                      VALUES (?, ?, ?)
                      ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`,
                args: [key, jsonStr, new Date().toISOString()],
              });
              return legacyVal;
            }
          } catch {
            // ignore fallback read errors
          }
        }
        return null;
      },
      async set(key: string, value: unknown): Promise<void> {
        await ensureTursoTable();
        const jsonStr = JSON.stringify(value ?? {});
        await client.execute({
          sql: `INSERT INTO keypop_kv (k, v, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`,
          args: [key, jsonStr, new Date().toISOString()],
        });
      },
      async del(key: string): Promise<void> {
        await ensureTursoTable();
        await client.execute({
          sql: 'DELETE FROM keypop_kv WHERE k = ?',
          args: [key],
        });
        if (neonFallback) {
          try {
            await neonFallback.del(key);
          } catch {
            // ignore fallback delete errors
          }
        }
      },
    };
  }

  if (pgUrl) {
    return createNeonStore(pgUrl);
  }

  const url =
    process.env.KEYPOP_REDIS_URL ??
    process.env.UPSTASH_REDIS_REST_URL ??
    process.env.KV_REST_API_URL;
  const token =
    process.env.KEYPOP_REDIS_TOKEN ??
    process.env.UPSTASH_REDIS_REST_TOKEN ??
    process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  const r = new Redis({ url, token });
  return {
    get: <T>(key: string) => r.get<T>(key),
    set: async (key: string, value: unknown) => {
      await r.set(key, value);
    },
    del: async (key: string) => {
      await r.del(key);
    },
  };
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
    const redis = createKvStore();
    if (!redis) {
      sendJson(res, 500, {
        error:
          'Database not configured. Connect Turso (TURSO_DATABASE_URL / TURSO_AUTH_TOKEN), Neon Postgres (DATABASE_URL / POSTGRES_URL), or Upstash Redis in Vercel Storage, then Redeploy.',
      });
      return;
    }

    const migrateLegacyIfNeeded = async (): Promise<DbSchema | null> => {
      try {
        const legacy = await redis.get<Partial<DbSchema>>(REDIS_DB_KEY);
        if (!legacy) return null;
        const db = normalizeDb(legacy);
        const meta: MetaSchema = { accounts: db.accounts, licenses: db.licenses };
        await redis.set(REDIS_META_KEY, meta);
        for (const [uid, ws] of Object.entries(db.userData)) {
          await redis.set(wsKey(uid), slimWorkspaceForCloud(ws));
        }
        return db;
      } catch {
        return null;
      }
    };

    const readMeta = async (): Promise<MetaSchema> => {
      const stored = await redis.get<Partial<MetaSchema>>(REDIS_META_KEY);
      if (stored && Array.isArray(stored.accounts)) {
        const accounts = [...stored.accounts];
        for (const dev of DEVELOPER_ASSIGNED_ACCOUNTS) {
          if (!accounts.some((a) => a.id === dev.id || a.email.toLowerCase() === dev.email.toLowerCase())) {
            accounts.unshift({ ...dev });
          }
        }
        return {
          accounts,
          licenses: Array.isArray(stored.licenses) ? stored.licenses : [],
          announcements: Array.isArray(stored.announcements) ? stored.announcements : [],
          eosyBackupReminderActive: Boolean(stored.eosyBackupReminderActive),
          schools: Array.isArray(stored.schools) ? stored.schools : [],
          maintenance: stored.maintenance && typeof stored.maintenance === 'object'
            ? {
                enabled: Boolean(stored.maintenance.enabled),
                message: typeof stored.maintenance.message === 'string' ? stored.maintenance.message : '',
                updatedAt: stored.maintenance.updatedAt,
                updatedBy: stored.maintenance.updatedBy,
              }
            : { enabled: false, message: '' },
        };
      }
      const migrated = await migrateLegacyIfNeeded();
      if (migrated) {
        return { accounts: migrated.accounts, licenses: migrated.licenses, announcements: [], schools: [] };
      }
      const fresh: MetaSchema = {
        accounts: [...DEVELOPER_ASSIGNED_ACCOUNTS],
        licenses: [],
        announcements: [],
        schools: [],
      };
      await redis.set(REDIS_META_KEY, fresh);
      return fresh;
    };

    const writeMeta = async (meta: MetaSchema) => {
      await redis.set(REDIS_META_KEY, meta);
    };

    const ensureSchoolsBackfilled = (meta: MetaSchema): SchoolRecord[] => {
      const list: SchoolRecord[] = Array.isArray(meta.schools) ? [...meta.schools] : [];
      const byNorm = new Map<string, SchoolRecord>();
      for (const s of list) {
        if (s.normalizedName) byNorm.set(s.normalizedName, s);
      }
      for (const acct of meta.accounts) {
        const raw = (acct.schoolName ?? '').trim();
        const norm = normalizeSchoolName(raw);
        if (!norm) continue;
        let existing = byNorm.get(norm);
        if (!existing) {
          const slug = norm.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
          existing = {
            id: `sch-${slug || Date.now()}`,
            displayName: raw.replace(/\s+/g, ' ').trim(),
            normalizedName: norm,
            createdAt: acct.createdAt || new Date().toISOString(),
          };
          list.push(existing);
          byNorm.set(norm, existing);
        }
        if (!acct.schoolId) {
          acct.schoolId = existing.id;
        }
      }
      meta.schools = list;
      return list;
    };

    const resolveOrCreateSchool = (meta: MetaSchema, rawName: string): SchoolRecord | null => {
      const cleaned = rawName.trim().replace(/\s+/g, ' ');
      const norm = normalizeSchoolName(cleaned);
      if (!norm) return null;
      const list = ensureSchoolsBackfilled(meta);
      const found = list.find((s) => s.normalizedName === norm);
      if (found) return found;
      const slug = norm.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
      const uniqueId = list.some((s) => s.id === `sch-${slug}`)
        ? `sch-${slug}-${Math.random().toString(36).slice(2, 6)}`
        : `sch-${slug || Date.now()}`;
      const created: SchoolRecord = {
        id: uniqueId,
        displayName: cleaned,
        normalizedName: norm,
        createdAt: new Date().toISOString(),
      };
      list.push(created);
      meta.schools = list;
      return created;
    };

    const readSchoolRoster = async (schoolId: string): Promise<MasterStudentRecord[]> => {
      const stored = await redis.get<MasterStudentRecord[]>(schoolRosterKey(schoolId));
      return Array.isArray(stored) ? stored : [];
    };

    const writeSchoolRoster = async (schoolId: string, list: MasterStudentRecord[]) => {
      await redis.set(schoolRosterKey(schoolId), list);
    };

    const peekNextKeyPopId = async (schoolId: string, usedIds: Set<string>): Promise<string> => {
      const currentSeq = Number((await redis.get<number>(schoolSeqKey(schoolId))) ?? 9999);
      let candidate = Math.max(10000, Number.isFinite(currentSeq) ? currentSeq + 1 : 10000);
      while (usedIds.has(String(candidate))) {
        candidate += 1;
      }
      return String(candidate);
    };

    const allocateNextKeyPopId = async (schoolId: string, usedIds: Set<string>): Promise<string> => {
      const key = schoolSeqKey(schoolId);
      await redis.set(key, 9999, { nx: true });
      let next = await redis.incr(key);
      while (next < 10000 || usedIds.has(String(next))) {
        if (next < 10000) {
          await redis.set(key, 9999);
        }
        next = await redis.incr(key);
      }
      const idStr = String(next);
      usedIds.add(idStr);
      return idStr;
    };

    const readWorkspace = async (userId?: string): Promise<UserWorkspaceData> => {
      const key = wsKey(userId);
      const stored = await redis.get<Partial<UserWorkspaceData>>(key);
      if (stored) {
        return {
          ...createEmptyWorkspace(),
          ...stored,
          students: Array.isArray(stored.students) ? stored.students : [],
          results: Array.isArray(stored.results) ? stored.results : [],
          quizzes: Array.isArray(stored.quizzes) ? stored.quizzes : [],
          lockedSessions: Array.isArray(stored.lockedSessions) ? stored.lockedSessions : [],
        };
      }
      // Fallback: check legacy monolithic key once if userId exists there
      try {
        const legacy = await redis.get<Partial<DbSchema>>(REDIS_DB_KEY);
        if (legacy?.userData && userId && legacy.userData[userId]) {
          const ws = slimWorkspaceForCloud(normalizeDb(legacy).userData[userId]);
          await redis.set(key, ws);
          return ws;
        }
      } catch {
        // ignore legacy read failure
      }
      return createEmptyWorkspace();
    };

    const writeWorkspace = async (userId: string | undefined, ws: UserWorkspaceData) => {
      await redis.set(wsKey(userId), slimWorkspaceForCloud(ws));
    };

    const url = resolveApiPath(req);
    const clientIp = getClientIp(req);

    // Global flood protection: 120 API requests per minute per IP
    const globalRl = checkMemoryRateLimit(`global:${clientIp}`, 120, 60_000);
    if (!globalRl.allowed) {
      res.setHeader('Retry-After', String(globalRl.retryAfterSec));
      sendJson(res, 429, { error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }

    // GET /api/schools?q=... (public autocomplete for school signup & normalized auto-detect)
    if (url === '/api/schools' && req.method === 'GET') {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const q = normalizeSchoolName(parsed.searchParams.get('q') ?? '');
      const meta = await readMeta();
      const schools = ensureSchoolsBackfilled(meta);
      const filtered = q
        ? schools.filter((s) => s.normalizedName.includes(q))
        : schools;
      const sorted = [...filtered].sort((a, b) => a.displayName.localeCompare(b.displayName));
      sendJson(res, 200, { schools: sorted.slice(0, 25) });
      return;
    }

    // GET /api/auth/me?userId=... (live account role/school/dept refresh, never cached)
    if (url === '/api/auth/me' && req.method === 'GET') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const userId = (parsed.searchParams.get('userId') ?? '').trim();
      const meta = await readMeta();
      const matched = meta.accounts.find((a) => a.id === userId);
      if (!matched) {
        sendJson(res, 404, { error: 'Account not found.' });
        return;
      }
      let metaDirty = false;
      if (matched.schoolName && !matched.schoolId) {
        const school = resolveOrCreateSchool(meta, matched.schoolName);
        if (school) {
          matched.schoolId = school.id;
          matched.schoolName = school.displayName;
          metaDirty = true;
        }
      }
      const nowIso = new Date().toISOString();
      const prevActiveMs = matched.lastActiveAt ? new Date(matched.lastActiveAt).getTime() : 0;
      if (!prevActiveMs || Date.now() - prevActiveMs > 5 * 60 * 1000) {
        matched.lastActiveAt = nowIso;
        metaDirty = true;
      }
      if (metaDirty) {
        await writeMeta(meta);
      }
      sendJson(res, 200, { user: sanitizeUser(matched) });
      return;
    }

    // POST /api/auth/login
    if (url === '/api/auth/login' && req.method === 'POST') {
      const loginRl = checkMemoryRateLimit(`auth-login:${clientIp}`, 15, 10 * 60_000);
      if (!loginRl.allowed) {
        res.setHeader('Retry-After', String(loginRl.retryAfterSec));
        sendJson(res, 429, { error: 'Too many login attempts. Please wait a few minutes and try again.' });
        return;
      }
      const body = await readJsonBody<{ email?: string; password?: string; turnstileToken?: string }>(req);
      const tsCheck = await verifyTurnstileToken(body.turnstileToken, clientIp);
      if (!tsCheck.ok) {
        sendJson(res, 403, { error: tsCheck.error });
        return;
      }
      const normEmail = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';

      const meta = await readMeta();
      const matched = meta.accounts.find((a) => a.email.trim().toLowerCase() === normEmail);
      if (!matched || matched.password !== password) {
        sendJson(res, 401, { error: 'Invalid email/username or password.' });
        return;
      }
      if (matched.schoolName && !matched.schoolId) {
        const school = resolveOrCreateSchool(meta, matched.schoolName);
        if (school) {
          matched.schoolId = school.id;
          matched.schoolName = school.displayName;
        }
      }
      matched.lastActiveAt = new Date().toISOString();
      await writeMeta(meta);
      sendJson(res, 200, { user: sanitizeUser(matched) });
      return;
    }

    // POST /api/auth/register
    if (url === '/api/auth/register' && req.method === 'POST') {
      const regRl = checkMemoryRateLimit(`auth-reg:${clientIp}`, 10, 10 * 60_000);
      if (!regRl.allowed) {
        res.setHeader('Retry-After', String(regRl.retryAfterSec));
        sendJson(res, 429, { error: 'Too many registration attempts. Please try again shortly.' });
        return;
      }
      const body = await readJsonBody<{
        email?: string;
        password?: string;
        fullName?: string;
        role?: UserRole;
        schoolName?: string;
        department?: string;
        gradeLevel?: string;
        referralCode?: string;
        turnstileToken?: string;
      }>(req);
      const tsCheck = await verifyTurnstileToken(body.turnstileToken, clientIp);
      if (!tsCheck.ok) {
        sendJson(res, 403, { error: tsCheck.error });
        return;
      }

      const normEmail = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';
      const fullName = (body.fullName ?? '').trim();
      const role: UserRole =
        body.role === 'developer' || body.role === 'super_admin' || body.role === 'dept_admin'
          ? body.role
          : 'teacher';
      const rawSchoolName = (body.schoolName ?? '').trim();
      const department = (body.department ?? '').trim();
      const gradeLevel = (body.gradeLevel ?? '').trim();
      const refInput = (body.referralCode ?? '').trim().toUpperCase();

      if (!normEmail || !password || !fullName) {
        sendJson(res, 400, { error: 'Full name, email/username, and password are required.' });
        return;
      }

      if (!rawSchoolName) {
        sendJson(res, 400, { error: 'School Name is required for all accounts.' });
        return;
      }

      if (role === 'teacher' && (!department || !gradeLevel)) {
        sendJson(res, 400, {
          error: 'School Name, Department, and Grade Level are required for teacher accounts.',
        });
        return;
      }

      const meta = await readMeta();
      if (meta.accounts.some((a) => a.email.trim().toLowerCase() === normEmail)) {
        sendJson(res, 409, { error: 'An account with this email/username already exists.' });
        return;
      }

      const resolvedSchool = resolveOrCreateSchool(meta, rawSchoolName);

      const referrer = refInput
        ? meta.accounts.find(
            (a) =>
              deriveReferralCode(a) === refInput ||
              a.id.toUpperCase() === refInput ||
              a.email.trim().toUpperCase() === refInput,
          )
        : undefined;

      const createdAtIso = new Date().toISOString();
      const trialExpiresAt =
        role === 'teacher' || role === 'dept_admin'
          ? computeTrialExpiry14Weekdays(createdAtIso)
          : null;
      const newId = `acct-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const created: TeacherAccount = {
        id: newId,
        email: normEmail,
        password,
        fullName,
        role,
        schoolId: resolvedSchool?.id,
        schoolName: resolvedSchool?.displayName || rawSchoolName,
        department: department || undefined,
        gradeLevel: gradeLevel || undefined,
        licenseDuration: role === 'teacher' || role === 'dept_admin' ? 'trial' : 'lifetime',
        licenseExpiresAt: trialExpiresAt,
        referralCode: deriveReferralCode({ id: newId }),
        ...(referrer && referrer.email.trim().toLowerCase() !== normEmail
          ? {
              referredByUserId: referrer.id,
              referredByName: referrer.fullName,
              referredByEmail: referrer.email,
              referredByCode: deriveReferralCode(referrer),
              referredAt: createdAtIso,
            }
          : {}),
        createdAt: createdAtIso,
      };

      meta.accounts.push(created);
      await writeMeta(meta);
      sendJson(res, 201, { user: sanitizeUser(created), school: resolvedSchool });
      return;
    }

    // POST /api/auth/reset-password (self-service reset verified by registered school name or full name)
    if (url === '/api/auth/reset-password' && req.method === 'POST') {
      const resetRl = checkMemoryRateLimit(`auth-reset:${clientIp}`, 8, 10 * 60_000);
      if (!resetRl.allowed) {
        res.setHeader('Retry-After', String(resetRl.retryAfterSec));
        sendJson(res, 429, { error: 'Too many password reset attempts. Please try again later.' });
        return;
      }
      const body = await readJsonBody<{
        email?: string;
        schoolName?: string;
        newPassword?: string;
        turnstileToken?: string;
      }>(req);
      const tsCheck = await verifyTurnstileToken(body.turnstileToken, clientIp);
      if (!tsCheck.ok) {
        sendJson(res, 403, { error: tsCheck.error });
        return;
      }

      const normEmail = (body.email ?? '').trim().toLowerCase();
      const verifyInput = (body.schoolName ?? '').trim().toLowerCase();
      const newPassword = body.newPassword ?? '';

      if (!normEmail || !verifyInput || !newPassword) {
        sendJson(res, 400, {
          error: 'Email/username, registered School Name, and new password are required.',
        });
        return;
      }
      if (newPassword.length < 6) {
        sendJson(res, 400, { error: 'New password must be at least 6 characters.' });
        return;
      }

      const meta = await readMeta();
      const idx = meta.accounts.findIndex((a) => a.email.trim().toLowerCase() === normEmail);
      if (idx === -1) {
        sendJson(res, 404, { error: 'No account found with that email/username.' });
        return;
      }

      const acct = meta.accounts[idx];
      if (acct.role === 'developer' && acct.id === 'acct-admin-scanmo2026') {
        sendJson(res, 403, { error: 'Developer admin password cannot be reset from this form.' });
        return;
      }

      const expectedSchool = (acct.schoolName ?? '').trim().toLowerCase();
      const expectedName = (acct.fullName ?? '').trim().toLowerCase();
      const matchesSchool = expectedSchool && verifyInput === expectedSchool;
      const matchesName = !expectedSchool && expectedName && verifyInput === expectedName;

      if (!matchesSchool && !matchesName) {
        sendJson(res, 403, {
          error: 'The School Name does not match our records for this account. Please check spelling or contact Sir Randy.',
        });
        return;
      }

      meta.accounts[idx] = { ...acct, password: newPassword };
      await writeMeta(meta);
      sendJson(res, 200, {
        ok: true,
        message: 'Password has been reset! You can now sign in with your new password.',
      });
      return;
    }

    // GET /api/accounts (optionally scoped to schoolId for school super_admin)
    if (url === '/api/accounts' && req.method === 'GET') {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const requesterId = (parsed.searchParams.get('requesterId') ?? '').trim();
      const meta = await readMeta();
      ensureSchoolsBackfilled(meta);
      let list = meta.accounts;
      if (requesterId) {
        const reqAcct = meta.accounts.find((a) => a.id === requesterId);
        if (reqAcct && reqAcct.role === 'super_admin' && reqAcct.schoolId) {
          list = list.filter((a) => a.schoolId === reqAcct.schoolId);
        } else if (reqAcct && reqAcct.role !== 'developer') {
          list = list.filter((a) => a.id === reqAcct.id);
        }
      }
      sendJson(res, 200, { accounts: list.map(sanitizeUser) });
      return;
    }

    // GET /api/admin/usage-stats?developerId=... (developer-only usage analytics)
    if (url === '/api/admin/usage-stats' && req.method === 'GET') {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const developerId = (parsed.searchParams.get('developerId') ?? '').trim();
      const meta = await readMeta();
      ensureSchoolsBackfilled(meta);
      const devAcct = meta.accounts.find((a) => a.id === developerId);
      if (!devAcct || devAcct.role !== 'developer') {
        sendJson(res, 403, { error: 'Developer Admin access required.' });
        return;
      }
      const nowMs = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      const nonDev = meta.accounts.filter((a) => a.role !== 'developer');
      let activeToday = 0;
      let activeLast7Days = 0;
      let activeLast30Days = 0;
      let teachersCount = 0;
      let deptAdminsCount = 0;
      let superAdminsCount = 0;
      let paidUsersCount = 0;
      let trialUsersCount = 0;
      for (const a of nonDev) {
        if (a.role === 'teacher') teachersCount += 1;
        else if (a.role === 'dept_admin') deptAdminsCount += 1;
        else if (a.role === 'super_admin') superAdminsCount += 1;

        if (a.licenseDuration && a.licenseDuration !== 'trial') paidUsersCount += 1;
        else trialUsersCount += 1;

        const ts = new Date(a.lastActiveAt || a.createdAt).getTime();
        if (Number.isFinite(ts) && ts > 0) {
          const diff = nowMs - ts;
          if (diff <= dayMs) activeToday += 1;
          if (diff <= 7 * dayMs) activeLast7Days += 1;
          if (diff <= 30 * dayMs) activeLast30Days += 1;
        }
      }
      sendJson(res, 200, {
        totalUsers: nonDev.length,
        teachersCount,
        deptAdminsCount,
        superAdminsCount,
        activeToday,
        activeLast7Days,
        activeLast30Days,
        totalSchools: (meta.schools ?? []).length,
        paidUsersCount,
        trialUsersCount,
        totalLicensesGenerated: meta.licenses.length,
        redeemedLicenses: meta.licenses.filter((l) => Boolean(l.redeemedByUserId)).length,
      });
      return;
    }

    // GET /api/admin/db-status?developerId=... (check active database driver, exact storage usage & migration status)
    if (url === '/api/admin/db-status' && req.method === 'GET') {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const developerId = (parsed.searchParams.get('developerId') ?? '').trim();
      const meta = await readMeta();
      const devAcct = meta.accounts.find((a) => a.id === developerId);
      if (!devAcct || devAcct.role !== 'developer') {
        sendJson(res, 403, { error: 'Developer Admin access required.' });
        return;
      }
      const { pgUrl, tursoUrl, tursoToken, redisUrl, redisToken } = getDbEnvConfig();
      const TURSO_FREE_QUOTA_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB Starter Plan
      let tursoKeyCount: number | null = null;
      let totalBytes = 0;
      let metaBytes = 0;
      let workspaceCount = 0;
      let workspaceBytes = 0;
      let legacyBytes = 0;
      let largestKeys: Array<{ key: string; bytes: number; label: string }> = [];
      let dbError: string | null = null;

      if (tursoUrl) {
        try {
          const client = createClient({ url: tursoUrl, authToken: tursoToken || undefined });
          const resRows = await client.execute(
            `SELECT k,
                    LENGTH(CAST(k AS BLOB)) + LENGTH(CAST(v AS BLOB)) + LENGTH(CAST(updated_at AS BLOB)) AS bytes,
                    updated_at
             FROM keypop_kv
             ORDER BY bytes DESC`,
          );
          tursoKeyCount = resRows.rows.length;
          const acctNameById = new Map<string, string>();
          for (const a of meta.accounts) {
            acctNameById.set(a.id, `${a.fullName || a.email} (${a.email})`);
          }
          for (const row of resRows.rows) {
            const k = String(row.k ?? '');
            const b = Number(row.bytes ?? 0);
            totalBytes += b;
            if (k === REDIS_META_KEY) {
              metaBytes += b;
            } else if (k.startsWith('keypop:ws:')) {
              workspaceCount += 1;
              workspaceBytes += b;
            } else if (k === REDIS_DB_KEY) {
              legacyBytes += b;
            }
            if (largestKeys.length < 6) {
              let label = k;
              if (k === REDIS_META_KEY) {
                label = 'Accounts, Schools, Licenses & Announcements';
              } else if (k.startsWith('keypop:ws:')) {
                const uid = k.slice('keypop:ws:'.length);
                label = acctNameById.get(uid) || `Workspace: ${uid}`;
              } else if (k === REDIS_DB_KEY) {
                label = 'Legacy Database Snapshot';
              }
              largestKeys.push({ key: k, bytes: b, label });
            }
          }
        } catch (err) {
          tursoKeyCount = -1;
          dbError = err instanceof Error ? err.message : String(err);
        }
      }

      const usedPercent =
        TURSO_FREE_QUOTA_BYTES > 0
          ? Number(((totalBytes / TURSO_FREE_QUOTA_BYTES) * 100).toFixed(4))
          : 0;

      sendJson(res, 200, {
        activeDriver: tursoUrl ? 'turso' : pgUrl ? 'neon' : 'redis',
        tursoConfigured: Boolean(tursoUrl),
        neonConfigured: Boolean(pgUrl),
        redisConfigured: Boolean(redisUrl && redisToken),
        tursoKeyCount,
        totalBytes,
        metaBytes,
        workspaceCount,
        workspaceBytes,
        legacyBytes,
        quotaBytes: TURSO_FREE_QUOTA_BYTES,
        usedPercent,
        largestKeys,
        dbError,
        checkedAt: new Date().toISOString(),
      });
      return;
    }

    // POST /api/admin/migrate-neon-to-turso (one-shot bulk copy of all keypop_kv rows from Neon -> Turso)
    if (url === '/api/admin/migrate-neon-to-turso' && req.method === 'POST') {
      const body = await readJsonBody<{ developerId?: string; overwrite?: boolean }>(req);
      const meta = await readMeta();
      const devAcct = meta.accounts.find((a) => a.id === (body.developerId ?? '').trim());
      if (!devAcct || devAcct.role !== 'developer') {
        sendJson(res, 403, { error: 'Developer Admin access required.' });
        return;
      }
      const { pgUrl, tursoUrl, tursoToken, redisUrl, redisToken } = getDbEnvConfig();
      if (!tursoUrl) {
        sendJson(res, 400, { error: 'Turso is not configured (missing TURSO_DATABASE_URL).' });
        return;
      }
      if (!pgUrl) {
        sendJson(res, 400, { error: 'Neon Postgres is not configured (missing DATABASE_URL).' });
        return;
      }
      try {
        const result = await runBulkNeonToTursoMigration(
          tursoUrl,
          tursoToken,
          pgUrl,
          Boolean(body.overwrite),
        );
        sendJson(res, 200, { ok: true, ...result });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        sendJson(res, 502, {
          ok: false,
          error: `Could not read from Neon Postgres: ${msg}`,
        });
      }
      return;
    }

    // GET /api/maintenance (public — allows all clients to show polite maintenance notice)
    if (url === '/api/maintenance' && req.method === 'GET') {
      const meta = await readMeta();
      const m = meta.maintenance;
      sendJson(res, 200, {
        enabled: Boolean(m?.enabled),
        message: typeof m?.message === 'string' ? m.message : '',
        updatedAt: m?.updatedAt ?? null,
        updatedBy: m?.updatedBy ?? null,
      });
      return;
    }

    // POST /api/admin/maintenance (developer admin ONLY — toggle maintenance mode & polite message)
    if (url === '/api/admin/maintenance' && req.method === 'POST') {
      const body = await readJsonBody<{
        developerId?: string;
        enabled?: boolean;
        message?: string;
      }>(req);
      const meta = await readMeta();
      const devAcct = meta.accounts.find((a) => a.id === (body.developerId ?? '').trim());
      if (!devAcct || devAcct.role !== 'developer') {
        sendJson(res, 403, { error: 'Developer Admin access required.' });
        return;
      }
      const nextState: MaintenanceState = {
        enabled: Boolean(body.enabled),
        message: typeof body.message === 'string' ? body.message.trim() : '',
        updatedAt: new Date().toISOString(),
        updatedBy: devAcct.fullName || devAcct.email,
      };
      meta.maintenance = nextState;
      await writeMeta(meta);
      sendJson(res, 200, { ok: true, maintenance: nextState });
      return;
    }

    // POST /api/admin/migrate-upstash-to-turso (smart-merge all accounts & workspaces from Upstash Redis -> Turso)
    if (url === '/api/admin/migrate-upstash-to-turso' && req.method === 'POST') {
      const body = await readJsonBody<{ developerId?: string; overwrite?: boolean }>(req);
      const meta = await readMeta();
      const devAcct = meta.accounts.find((a) => a.id === (body.developerId ?? '').trim());
      if (!devAcct || devAcct.role !== 'developer') {
        sendJson(res, 403, { error: 'Developer Admin access required.' });
        return;
      }
      const { tursoUrl, tursoToken, redisUrl, redisToken } = getDbEnvConfig();
      if (!tursoUrl) {
        sendJson(res, 400, { error: 'Turso is not configured (missing TURSO_DATABASE_URL).' });
        return;
      }
      if (!redisUrl || !redisToken) {
        sendJson(res, 400, {
          error: 'Upstash Redis is not configured in Vercel Environment Variables (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN).',
        });
        return;
      }
      try {
        const result = await runBulkUpstashToTursoMigration(
          tursoUrl,
          tursoToken,
          redisUrl,
          redisToken,
          Boolean(body.overwrite),
        );
        sendJson(res, 200, { ok: true, ...result });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        sendJson(res, 502, {
          ok: false,
          error: `Could not read from Upstash Redis: ${msg}`,
        });
      }
      return;
    }

    // DELETE /api/accounts/:id
    if (url.startsWith('/api/accounts/') && req.method === 'DELETE') {
      const id = decodeURIComponent(url.slice('/api/accounts/'.length));
      const meta = await readMeta();
      meta.accounts = meta.accounts.filter((a) => a.id !== id);
      await writeMeta(meta);
      try {
        await redis.del(wsKey(id));
      } catch {
        // ignore workspace cleanup error
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    // PUT /api/accounts/:id (with Super Admin RBAC + normalized school resolution)
    if (url.startsWith('/api/accounts/') && req.method === 'PUT') {
      const id = decodeURIComponent(url.slice('/api/accounts/'.length));
      const body = await readJsonBody<{
        requesterId?: string;
        role?: string;
        schoolName?: string;
        department?: string;
        gradeLevel?: string;
        newPassword?: string;
      }>(req);
      const meta = await readMeta();
      const idx = meta.accounts.findIndex((a) => a.id === id);
      if (idx === -1) {
        sendJson(res, 404, { error: 'Account not found' });
        return;
      }
      if (body.requesterId) {
        const reqAcct = meta.accounts.find((a) => a.id === body.requesterId);
        const isSelf = body.requesterId === id;
        if (!reqAcct) {
          sendJson(res, 403, { error: 'Unauthorized account update.' });
          return;
        }
        if (!isSelf && !isSuperAdminRole(reqAcct.role)) {
          sendJson(res, 403, {
            error: 'Only Super Admins can modify other accounts or assign Department Admins.',
          });
          return;
        }
        if (
          !isSelf &&
          reqAcct.role === 'super_admin' &&
          reqAcct.schoolId &&
          meta.accounts[idx].schoolId !== reqAcct.schoolId
        ) {
          sendJson(res, 403, { error: 'Cannot modify accounts from a different school.' });
          return;
        }
        if (body.role !== undefined && !isSuperAdminRole(reqAcct.role)) {
          sendJson(res, 403, { error: 'Only Super Admins can change user roles.' });
          return;
        }
      }
      if (body.newPassword !== undefined) {
        if (body.newPassword.length < 6) {
          sendJson(res, 400, { error: 'Password must be at least 6 characters.' });
          return;
        }
        meta.accounts[idx].password = body.newPassword;
      }
      if (
        body.role &&
        (body.role === 'teacher' ||
          body.role === 'dept_admin' ||
          body.role === 'super_admin' ||
          body.role === 'developer')
      ) {
        meta.accounts[idx].role = body.role;
      }
      if (body.schoolName !== undefined) {
        const cleaned = body.schoolName.trim();
        if (cleaned) {
          const sch = resolveOrCreateSchool(meta, cleaned);
          meta.accounts[idx].schoolId = sch?.id;
          meta.accounts[idx].schoolName = sch?.displayName || cleaned;
        } else {
          meta.accounts[idx].schoolId = undefined;
          meta.accounts[idx].schoolName = undefined;
        }
      }
      if (body.department !== undefined) {
        meta.accounts[idx].department = body.department || undefined;
      }
      if (body.gradeLevel !== undefined) {
        meta.accounts[idx].gradeLevel = body.gradeLevel || undefined;
      }
      await writeMeta(meta);
      sendJson(res, 200, { user: sanitizeUser(meta.accounts[idx]) });
      return;
    }

    // GET /api/school-roster?userId=... (centralized school master roster, scoped by schoolId)
    if (url === '/api/school-roster' && req.method === 'GET') {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const userId = (parsed.searchParams.get('userId') ?? '').trim();
      const meta = await readMeta();
      ensureSchoolsBackfilled(meta);
      const acct = meta.accounts.find((a) => a.id === userId);
      if (!acct) {
        sendJson(res, 404, { error: 'Account not found.' });
        return;
      }
      if (!acct.schoolId && acct.schoolName) {
        const sch = resolveOrCreateSchool(meta, acct.schoolName);
        if (sch) {
          acct.schoolId = sch.id;
          acct.schoolName = sch.displayName;
          await writeMeta(meta);
        }
      }
      if (!acct.schoolId) {
        sendJson(res, 200, {
          school: null,
          students: [],
          nextKeyPopId: '10000',
        });
        return;
      }
      const school = (meta.schools ?? []).find((s) => s.id === acct.schoolId) ?? null;
      let students = await readSchoolRoster(acct.schoolId);

      // Backfill/merge existing students uploaded in workspaces of same-school admins/accounts
      const sameSchoolAccounts = meta.accounts.filter(
        (a) => a.schoolId === acct.schoolId && canManageSchoolRosterRole(a.role),
      );
      const fallbackPool =
        sameSchoolAccounts.length > 0
          ? sameSchoolAccounts
          : meta.accounts.filter((a) => a.schoolId === acct.schoolId);

      if (fallbackPool.length > 0) {
        const byIdentity = new Map<string, MasterStudentRecord>();
        const idKey = (s: { lrn?: string; quizClass?: string; section?: string; fullName?: string }) => {
          const lrn = normalizeLrnKey(s.lrn ?? '');
          if (lrn && lrn.length >= 6) return `lrn:${lrn}`;
          return `${(s.quizClass || s.section || 'unassigned').trim().toLowerCase()}::${(s.fullName || '').trim().toLowerCase()}`;
        };
        for (const existing of students) {
          byIdentity.set(idKey(existing), existing);
        }
        let changed = false;
        const usedIds = new Set(students.map((s) => String(s.scanmoId ?? '').trim()).filter(Boolean));
        for (const member of fallbackPool) {
          try {
            const mWs = await readWorkspace(member.id);
            const wsStudents = Array.isArray(mWs.students) ? mWs.students : [];
            for (const rawItem of wsStudents) {
              if (!rawItem || typeof rawItem !== 'object') continue;
              const raw = rawItem as Record<string, unknown>;
              const fullName =
                String(raw.fullName ?? '').trim() ||
                `${String(raw.firstName ?? '').trim()} ${String(raw.lastName ?? '').trim()}`.trim();
              if (!fullName) continue;
              const lrn = String(raw.lrn ?? '').trim();
              const quizClass = String(raw.quizClass ?? raw.section ?? 'Unassigned').trim() || 'Unassigned';
              const section = String(raw.section ?? quizClass).trim() || 'Unassigned';
              const k = idKey({ lrn, quizClass, section, fullName });
              if (!byIdentity.has(k)) {
                let scanmoId = String(raw.scanmoId ?? '').trim();
                if (!scanmoId || usedIds.has(scanmoId)) {
                  scanmoId = await allocateNextKeyPopId(acct.schoolId, usedIds);
                }
                usedIds.add(scanmoId);
                const rec: MasterStudentRecord = {
                  id: String(raw.id ?? '').trim() || `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  scanmoId,
                  lrn,
                  firstName: String(raw.firstName ?? '').trim(),
                  lastName: String(raw.lastName ?? '').trim(),
                  fullName,
                  gradeLevel: String(raw.gradeLevel ?? 'Unassigned').trim() || 'Unassigned',
                  section,
                  quizClass,
                  schoolId: acct.schoolId,
                  departments: member.department ? [member.department] : [],
                  addedByUserId: member.id,
                  updatedAt: new Date().toISOString(),
                };
                byIdentity.set(k, rec);
                changed = true;
              }
            }
          } catch {
            // ignore workspace read error
          }
        }
        if (changed) {
          students = Array.from(byIdentity.values());
          await writeSchoolRoster(acct.schoolId, students);
        }
      }

      const usedIds = new Set(students.map((s) => String(s.scanmoId ?? '').trim()).filter(Boolean));
      const nextKeyPopId = await peekNextKeyPopId(acct.schoolId, usedIds);
      sendJson(res, 200, {
        school,
        students,
        nextKeyPopId,
      });
      return;
    }

    // DELETE /api/school-roster/:studentId?userId=... (Super Admin & Dept Admin only)
    if (url.startsWith('/api/school-roster/') && req.method === 'DELETE') {
      const studentId = decodeURIComponent(url.slice('/api/school-roster/'.length));
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const userId = (parsed.searchParams.get('userId') ?? '').trim();
      const meta = await readMeta();
      ensureSchoolsBackfilled(meta);
      const acct = meta.accounts.find((a) => a.id === userId);
      if (!acct || !canManageSchoolRosterRole(acct.role)) {
        sendJson(res, 403, { error: 'Only Super Admins and Department Admins can remove students.' });
        return;
      }
      if (acct.schoolId) {
        const roster = await readSchoolRoster(acct.schoolId);
        const nextRoster = roster.filter((s) => s.id !== studentId);
        await writeSchoolRoster(acct.schoolId, nextRoster);
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    // POST /api/school-roster/upsert (Admins & Teachers: centralized school roster with strict no-duplicate LRN / Name / KeyPop ID)
    if (url === '/api/school-roster/upsert' && req.method === 'POST') {
      const body = await readJsonBody<{
        userId?: string;
        department?: string;
        students?: Array<{
          id?: string;
          scanmoId?: string;
          lrn?: string;
          firstName?: string;
          lastName?: string;
          fullName?: string;
          gradeLevel?: string;
          section?: string;
          quizClass?: string;
        }>;
      }>(req);

      const userId = (body.userId ?? '').trim();
      const meta = await readMeta();
      ensureSchoolsBackfilled(meta);
      const acct = meta.accounts.find((a) => a.id === userId);
      if (!acct) {
        sendJson(res, 404, { error: 'Account not found.' });
        return;
      }
      if (!acct.schoolId && acct.schoolName) {
        const sch = resolveOrCreateSchool(meta, acct.schoolName);
        if (sch) {
          acct.schoolId = sch.id;
          acct.schoolName = sch.displayName;
          await writeMeta(meta);
        }
      }
      if (!acct.schoolId) {
        sendJson(res, 400, { error: 'Your account must have a School Name before enrolling students.' });
        return;
      }

      const incoming = Array.isArray(body.students) ? body.students : [];
      if (incoming.length === 0) {
        sendJson(res, 400, { error: 'No student rows provided.' });
        return;
      }

      const schoolId = acct.schoolId;
      const targetDept =
        acct.role === 'dept_admin' || acct.role === 'teacher'
          ? (acct.department ?? '').trim()
          : (body.department ?? acct.department ?? '').trim();

      const roster = await readSchoolRoster(schoolId);
      const usedIds = new Set<string>(
        roster.map((s) => String(s.scanmoId ?? '').trim()).filter(Boolean),
      );
      const byLrn = new Map<string, MasterStudentRecord>();
      const byName = new Map<string, MasterStudentRecord>();
      const nameKeys = (full: string, first: string, last: string): string[] => {
        const keys = new Set<string>();
        const normFull = full.trim().replace(/\s+/g, ' ').toLowerCase();
        if (normFull) keys.add(normFull);
        const f = first.trim().replace(/\s+/g, ' ').toLowerCase();
        const l = last.trim().replace(/\s+/g, ' ').toLowerCase();
        if (f && l) {
          keys.add(`${l}, ${f}`);
          keys.add(`${f} ${l}`);
        } else if (normFull.includes(',')) {
          const [pLast, pFirst] = normFull.split(',').map((p) => p.trim());
          if (pLast && pFirst) keys.add(`${pFirst} ${pLast}`);
        }
        return Array.from(keys);
      };

      for (const s of roster) {
        const k = normalizeLrnKey(s.lrn);
        if (k) byLrn.set(k, s);
        for (const nk of nameKeys(s.fullName || '', s.firstName || '', s.lastName || '')) {
          byName.set(nk, s);
        }
      }

      // Strictly block ANY duplicate KeyPop ID, LRN, or Student Name within the same school
      const seenIncomingIds = new Set<string>();
      const seenIncomingLrns = new Set<string>();
      const seenIncomingNames = new Set<string>();

      for (const row of incoming) {
        const explicitId = String(row.scanmoId ?? '').trim();
        const lrnRaw = String(row.lrn ?? '').trim();
        const lrnKey = normalizeLrnKey(lrnRaw);
        const first = String(row.firstName ?? '').trim();
        const last = String(row.lastName ?? '').trim();
        const fullName =
          String(row.fullName ?? '').trim() || `${first} ${last}`.trim();

        if (explicitId) {
          const existingOwner = roster.find((s) => String(s.scanmoId ?? '').trim() === explicitId);
          if (existingOwner || seenIncomingIds.has(explicitId)) {
            const nextAvailable = await peekNextKeyPopId(schoolId, usedIds);
            sendJson(res, 409, {
              error: existingOwner
                ? `Duplicate KeyPop ID "${explicitId}"! Already assigned to ${existingOwner.fullName}. Next available KeyPop ID: ${nextAvailable}`
                : `Duplicate KeyPop ID "${explicitId}" in uploaded file! Next available KeyPop ID: ${nextAvailable}`,
              duplicateField: 'keypopId',
              duplicateKeyPopId: explicitId,
              nextAvailableKeyPopId: nextAvailable,
            });
            return;
          }
          seenIncomingIds.add(explicitId);
        }

        if (lrnKey) {
          const existingByLrn = byLrn.get(lrnKey);
          if (existingByLrn || seenIncomingLrns.has(lrnKey)) {
            sendJson(res, 409, {
              error: existingByLrn
                ? `Duplicate LRN "${lrnRaw}"! Student ${existingByLrn.fullName} (KeyPop ID: ${existingByLrn.scanmoId}) already exists in this school.`
                : `Duplicate LRN "${lrnRaw}" found in your upload.`,
              duplicateField: 'lrn',
            });
            return;
          }
          seenIncomingLrns.add(lrnKey);
        }

        if (fullName) {
          const rowNameKeys = nameKeys(fullName, first, last);
          const existingByName = rowNameKeys.map((nk) => byName.get(nk)).find(Boolean);
          const dupInBatch = rowNameKeys.some((nk) => seenIncomingNames.has(nk));
          if (existingByName || dupInBatch) {
            sendJson(res, 409, {
              error: existingByName
                ? `Duplicate Student Name "${fullName}"! Already registered as ${existingByName.fullName} (KeyPop ID: ${existingByName.scanmoId}${existingByName.lrn ? `, LRN: ${existingByName.lrn}` : ''}) in this school.`
                : `Duplicate Student Name "${fullName}" found in your upload.`,
              duplicateField: 'name',
            });
            return;
          }
          for (const nk of rowNameKeys) seenIncomingNames.add(nk);
        }
      }

      let addedCount = 0;
      const nowIso = new Date().toISOString();

      for (const row of incoming) {
        const lrnRaw = String(row.lrn ?? '').trim();
        const explicitId = String(row.scanmoId ?? '').trim();
        const fullName =
          String(row.fullName ?? '').trim() ||
          `${String(row.firstName ?? '').trim()} ${String(row.lastName ?? '').trim()}`.trim();
        if (!fullName) continue;

        const assignedId = explicitId || (await allocateNextKeyPopId(schoolId, usedIds));
        usedIds.add(assignedId);
        const created: MasterStudentRecord = {
          id: String(row.id ?? '').trim() || `stu-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          scanmoId: assignedId,
          lrn: lrnRaw,
          firstName: String(row.firstName ?? '').trim(),
          lastName: String(row.lastName ?? '').trim(),
          fullName,
          gradeLevel: String(row.gradeLevel ?? '').trim() || 'Unassigned',
          section: String(row.section ?? '').trim() || 'Unassigned',
          quizClass: String(row.quizClass ?? '').trim() || 'Unassigned',
          schoolId,
          departments: targetDept ? [targetDept] : [],
          addedByUserId: acct.id,
          updatedAt: nowIso,
        };
        roster.push(created);
        addedCount += 1;
      }

      await writeSchoolRoster(schoolId, roster);
      const nextKeyPopId = await peekNextKeyPopId(schoolId, usedIds);
      sendJson(res, 200, {
        ok: true,
        students: roster,
        addedCount,
        updatedCount: 0,
        nextKeyPopId,
      });
      return;
    }

    // GET /api/sync (isolated per userId)
    if (url === '/api/sync' && req.method === 'GET') {
      const userId = resolveUserId(req);
      const ws = await readWorkspace(userId);
      sendJson(res, 200, {
        students: ws.students,
        results: ws.results,
        sheetMeta: ws.sheetMeta,
        answerKey: ws.answerKey,
        quizzes: ws.quizzes,
        ecrSheetUrl: ws.ecrSheetUrl ?? '',
        ecrScriptUrl: ws.ecrScriptUrl ?? '',
        ecrSectionLinks: ws.ecrSectionLinks ?? {},
        docxHeaderFooter: ws.docxHeaderFooter ?? null,
        curriculumBanks: ws.curriculumBanks ?? [],
        lockedSessions: ws.lockedSessions ?? [],
      });
      return;
    }

    // PUT /api/sync (isolated per userId)
    if (url === '/api/sync' && req.method === 'PUT') {
      const userId = resolveUserId(req);
      const body = await readJsonBody<Partial<UserWorkspaceData>>(req);
      const ws = await readWorkspace(userId);
      if (body.students !== undefined) ws.students = body.students;
      if (body.results !== undefined) ws.results = body.results;
      if (body.sheetMeta !== undefined) ws.sheetMeta = body.sheetMeta;
      if (body.answerKey !== undefined) ws.answerKey = body.answerKey;
      if (body.quizzes !== undefined) ws.quizzes = body.quizzes;
      if (body.ecrSheetUrl !== undefined) ws.ecrSheetUrl = body.ecrSheetUrl;
      if (body.ecrScriptUrl !== undefined) ws.ecrScriptUrl = body.ecrScriptUrl;
      if (body.ecrSectionLinks !== undefined) ws.ecrSectionLinks = body.ecrSectionLinks;
      if (body.docxHeaderFooter !== undefined) ws.docxHeaderFooter = body.docxHeaderFooter;
      if (body.curriculumBanks !== undefined) ws.curriculumBanks = body.curriculumBanks;
      await writeWorkspace(userId, ws);

      if (userId) {
        try {
          const meta = await readMeta();
          const syncAcct = meta.accounts.find((a) => a.id === userId);
          if (syncAcct) {
            const prevActiveMs = syncAcct.lastActiveAt ? new Date(syncAcct.lastActiveAt).getTime() : 0;
            if (!prevActiveMs || Date.now() - prevActiveMs > 5 * 60 * 1000) {
              syncAcct.lastActiveAt = new Date().toISOString();
              await writeMeta(meta);
            }
          }
        } catch {
          // ignore activity timestamp error
        }
      }

      // Mirror admin student updates to centralized school master roster
      if (Array.isArray(body.students) && userId) {
        try {
          const meta = await readMeta();
          ensureSchoolsBackfilled(meta);
          const acct = meta.accounts.find((a) => a.id === userId);
          if (acct && acct.schoolId && canManageSchoolRosterRole(acct.role)) {
            const roster = await readSchoolRoster(acct.schoolId);
            const byIdentity = new Map<string, MasterStudentRecord>();
            const idKey = (s: { lrn?: string; quizClass?: string; section?: string; fullName?: string }) => {
              const lrn = normalizeLrnKey(s.lrn ?? '');
              if (lrn && lrn.length >= 6) return `lrn:${lrn}`;
              return `${(s.quizClass || s.section || 'unassigned').trim().toLowerCase()}::${(s.fullName || '').trim().toLowerCase()}`;
            };
            for (const existing of roster) byIdentity.set(idKey(existing), existing);
            const usedIds = new Set(roster.map((s) => String(s.scanmoId ?? '').trim()).filter(Boolean));
            let changed = false;
            for (const rawItem of body.students) {
              if (!rawItem || typeof rawItem !== 'object') continue;
              const raw = rawItem as Record<string, unknown>;
              const fullName = String(raw.fullName ?? '').trim();
              if (!fullName) continue;
              const lrn = String(raw.lrn ?? '').trim();
              const quizClass = String(raw.quizClass ?? raw.section ?? 'Unassigned').trim() || 'Unassigned';
              const section = String(raw.section ?? quizClass).trim() || 'Unassigned';
              const k = idKey({ lrn, quizClass, section, fullName });
              if (!byIdentity.has(k)) {
                let scanmoId = String(raw.scanmoId ?? '').trim();
                if (!scanmoId || usedIds.has(scanmoId)) {
                  scanmoId = await allocateNextKeyPopId(acct.schoolId, usedIds);
                }
                usedIds.add(scanmoId);
                byIdentity.set(k, {
                  id: String(raw.id ?? '').trim() || `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  scanmoId,
                  lrn,
                  firstName: String(raw.firstName ?? '').trim(),
                  lastName: String(raw.lastName ?? '').trim(),
                  fullName,
                  gradeLevel: String(raw.gradeLevel ?? 'Unassigned').trim() || 'Unassigned',
                  section,
                  quizClass,
                  schoolId: acct.schoolId,
                  departments: acct.department ? [acct.department] : [],
                  addedByUserId: acct.id,
                  updatedAt: new Date().toISOString(),
                });
                changed = true;
              }
            }
            if (changed) {
              await writeSchoolRoster(acct.schoolId, Array.from(byIdentity.values()));
            }
          }
        } catch {
          // ignore roster mirror error
        }
      }

      sendJson(res, 200, { ok: true });
      return;
    }

    // POST /api/results (isolated per userId; scanned sheet images stay local-only)
    if (url === '/api/results' && req.method === 'POST') {
      const userId = resolveUserId(req);
      const rawResult = await readJsonBody<{ id?: string; capturedImageUrl?: unknown }>(req);
      const { capturedImageUrl: _omittedImg, ...result } = rawResult ?? {};
      const ws = await readWorkspace(userId);
      const rid = result?.id;
      ws.results = rid
        ? [result, ...ws.results.filter((r) => (r as { id?: string })?.id !== rid)]
        : [result, ...ws.results];
      await writeWorkspace(userId, ws);
      sendJson(res, 201, { ok: true, results: ws.results });
      return;
    }

    // GET /api/licenses
    if (url === '/api/licenses' && req.method === 'GET') {
      const meta = await readMeta();
      sendJson(res, 200, { licenses: meta.licenses });
      return;
    }

    // POST /api/licenses (developer admin ONLY creates new license code)
    if (url === '/api/licenses' && req.method === 'POST') {
      const body = await readJsonBody<{
        duration?: LicenseDuration;
        createdBy?: string;
        createdByUserId?: string;
      }>(req);
      const duration: LicenseDuration =
        body.duration === '1m' || body.duration === '3m' || body.duration === '1y' || body.duration === 'lifetime'
          ? body.duration
          : '1m';
      const meta = await readMeta();
      const requester = body.createdByUserId
        ? meta.accounts.find((a) => a.id === body.createdByUserId)
        : meta.accounts.find(
            (a) => a.role === 'developer' && a.email.toLowerCase() === String(body.createdBy ?? '').trim().toLowerCase(),
          );
      if (!requester || requester.role !== 'developer') {
        sendJson(res, 403, { error: 'Only the Developer Admin can generate KeyPop license codes.' });
        return;
      }
      let code = generateLicenseCodeString();
      while (meta.licenses.some((l) => l.code === code)) {
        code = generateLicenseCodeString();
      }
      const record: LicenseCodeRecord = {
        id: `lic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        code,
        duration,
        createdAt: new Date().toISOString(),
        createdBy: (body.createdBy ?? 'scanmo2026').trim(),
      };
      meta.licenses = [record, ...meta.licenses];
      await writeMeta(meta);
      sendJson(res, 201, { license: record });
      return;
    }

    // DELETE /api/licenses/:id
    if (url.startsWith('/api/licenses/') && req.method === 'DELETE') {
      const id = decodeURIComponent(url.slice('/api/licenses/'.length));
      const meta = await readMeta();
      meta.licenses = meta.licenses.filter((l) => l.id !== id);
      await writeMeta(meta);
      sendJson(res, 200, { ok: true });
      return;
    }

    // POST /api/licenses/redeem
    if (url === '/api/licenses/redeem' && req.method === 'POST') {
      const redeemRl = checkMemoryRateLimit(`lic-redeem:${clientIp}`, 8, 15 * 60_000);
      if (!redeemRl.allowed) {
        res.setHeader('Retry-After', String(redeemRl.retryAfterSec));
        sendJson(res, 429, { error: 'Too many license code attempts. Please wait 15 minutes.' });
        return;
      }
      const body = await readJsonBody<{ code?: string; userId?: string; turnstileToken?: string }>(req);
      const tsCheck = await verifyTurnstileToken(body.turnstileToken, clientIp);
      if (!tsCheck.ok) {
        sendJson(res, 403, { error: tsCheck.error });
        return;
      }
      const normCode = (body.code ?? '').trim().toUpperCase();
      const userId = (body.userId ?? '').trim();

      if (!normCode || !userId) {
        sendJson(res, 400, { error: 'Please enter a valid license code.' });
        return;
      }

      const meta = await readMeta();
      const licIdx = meta.licenses.findIndex((l) => l.code.toUpperCase() === normCode);
      if (licIdx === -1) {
        sendJson(res, 404, { error: 'Invalid license code. Please check the code and try again.' });
        return;
      }

      const lic = meta.licenses[licIdx];
      if (lic.redeemedAt) {
        sendJson(res, 409, {
          error: `This license code (${lic.code}) has already been used and cannot be redeemed again.`,
        });
        return;
      }

      const acctIdx = meta.accounts.findIndex((a) => a.id === userId);
      if (acctIdx === -1) {
        sendJson(res, 404, { error: 'User account not found.' });
        return;
      }

      const acct = meta.accounts[acctIdx];
      const nextExpiry =
        acct.licenseDuration === 'lifetime'
          ? null
          : computeLicenseExpiry(lic.duration, acct.licenseExpiresAt);

      meta.accounts[acctIdx] = {
        ...acct,
        licenseDuration: acct.licenseDuration === 'lifetime' ? 'lifetime' : lic.duration,
        licenseExpiresAt: nextExpiry,
      };
      meta.licenses[licIdx] = {
        ...lic,
        redeemedByEmail: acct.email,
        redeemedByName: acct.fullName,
        redeemedAt: new Date().toISOString(),
      };
      await writeMeta(meta);

      const durationLabel = formatDurationLabel(lic.duration);
      sendJson(res, 200, {
        user: sanitizeUser(meta.accounts[acctIdx]),
        license: meta.licenses[licIdx],
        durationLabel,
        message: `License Code ${lic.code} is good for ${durationLabel}. It has been activated on your account and cannot be used again.`,
      });
      return;
    }

    // GET /api/student-quiz?t=<teacherId>&q=<quizId> (public student online sheet metadata; never leaks answerKey)
    if (url === '/api/student-quiz' && req.method === 'GET') {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const teacherId = (parsed.searchParams.get('t') ?? '').trim();
      const quizId = (parsed.searchParams.get('q') ?? '').trim();
      const stuParam = (parsed.searchParams.get('stu') ?? '').trim();
      if (!teacherId || !quizId) {
        sendJson(res, 400, { error: 'Missing teacher or quiz link parameters.' });
        return;
      }

      const ws = await readWorkspace(teacherId);
      const quiz = (ws.quizzes as Array<{
        id: string;
        name: string;
        subject?: string;
        gradeLevel?: string;
        questionCount: number;
        includeOptionE?: boolean;
        sections?: unknown[];
      }>).find((item) => item.id === quizId);

      if (!quiz) {
        sendJson(res, 404, { error: 'Quiz not found. Please ask your teacher for an updated link.' });
        return;
      }

      const matchedStu = stuParam
        ? (ws.students as Array<{
            id: string;
            scanmoId?: string;
            fullName?: string;
            gradeLevel?: string;
            section?: string;
            quizClass?: string;
          }>).find(
            (s) =>
              s.id === stuParam ||
              (s.scanmoId && s.scanmoId.trim().toLowerCase() === stuParam.toLowerCase()),
          )
        : undefined;

      const meta = await readMeta();
      const teacher = meta.accounts.find((a) => a.id === teacherId);
      sendJson(res, 200, {
        quiz: {
          id: quiz.id,
          name: quiz.name,
          subject: quiz.subject ?? '',
          gradeLevel: quiz.gradeLevel ?? '',
          questionCount: quiz.questionCount,
          includeOptionE: Boolean(quiz.includeOptionE),
          sections: quiz.sections ?? undefined,
        },
        teacherName: teacher?.fullName ?? 'Teacher',
        schoolName: teacher?.schoolName ?? '',
        ...(matchedStu
          ? {
              prefilledStudent: {
                id: matchedStu.id,
                scanmoId: matchedStu.scanmoId ?? '',
                fullName: matchedStu.fullName ?? '',
                gradeLevel: matchedStu.gradeLevel ?? '',
                section: matchedStu.section || matchedStu.quizClass || '',
              },
            }
          : {}),
      });
      return;
    }

    // POST /api/student-submit?t=<teacherId>&q=<quizId> (public student answer sheet submission)
    if (url === '/api/student-submit' && req.method === 'POST') {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const teacherId = (parsed.searchParams.get('t') ?? '').trim();
      const quizId = (parsed.searchParams.get('q') ?? '').trim();
      if (!teacherId || !quizId) {
        sendJson(res, 400, { error: 'Missing teacher or quiz link parameters.' });
        return;
      }

      const body = await readJsonBody<{
        sessionId?: string;
        studentId?: string;
        fullName?: string;
        gradeLevel?: string;
        section?: string;
        answers?: Record<string, string | null>;
      }>(req);

      const sessionIdInput = (body.sessionId ?? '').trim();
      const fullNameInput = (body.fullName ?? '').trim();
      const studentIdInput = (body.studentId ?? '').trim();
      if (!fullNameInput && !studentIdInput) {
        sendJson(res, 400, { error: 'Please enter your Full Name or KeyPop ID before submitting.' });
        return;
      }

      const meta = await readMeta();
      ensureSchoolsBackfilled(meta);
      const teacherAcct = meta.accounts.find((a) => a.id === teacherId);
      const ws = await readWorkspace(teacherId);

      const quiz = (ws.quizzes as Array<{
        id: string;
        name: string;
        questionCount: number;
        answerKey?: Record<string, string | null>;
      }>).find((item) => item.id === quizId);

      if (!quiz) {
        sendJson(res, 404, { error: 'Quiz not found.' });
        return;
      }

      const studentsList = ws.students as Array<{
        id?: string;
        scanmoId?: string;
        lrn?: string;
        firstName?: string;
        lastName?: string;
        fullName?: string;
        gradeLevel?: string;
        section?: string;
        quizClass?: string;
      }>;
      let schoolRosterList: MasterStudentRecord[] = [];
      if (teacherAcct?.schoolId) {
        schoolRosterList = await readSchoolRoster(teacherAcct.schoolId);
      }

      const findStudentMatch = (list: typeof studentsList) => {
        if (studentIdInput) {
          const byId = list.find(
            (s) => (s.scanmoId ?? '').trim().toUpperCase() === studentIdInput.toUpperCase(),
          );
          if (byId) return byId;
        }
        if (fullNameInput) {
          const normIn = fullNameInput.replace(/\s+/g, ' ').toLowerCase();
          return list.find(
            (s) => (s.fullName ?? '').trim().replace(/\s+/g, ' ').toLowerCase() === normIn,
          );
        }
        return undefined;
      };

      const matched = findStudentMatch(studentsList) || findStudentMatch(schoolRosterList);

      const resolvedName = matched?.fullName || fullNameInput || `Student ${studentIdInput}`;
      const nameParts = resolvedName.split(/\s+/).filter(Boolean);
      const firstName = matched?.firstName || nameParts[0] || resolvedName;
      const lastName = matched?.lastName || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : '');
      const gradeLevel = matched?.gradeLevel || (body.gradeLevel ?? '').trim() || 'Online';
      const section = matched?.section || (body.section ?? '').trim() || 'Online Submission';
      const quizClass = matched?.quizClass || (gradeLevel && section ? `${gradeLevel} - ${section}` : section);

      // Enforce ONE-TIME submission per student per quiz
      const normResolvedName = resolvedName.trim().replace(/\s+/g, ' ').toLowerCase();
      const normSec = section.trim().toLowerCase();
      const alreadySubmitted = (ws.results as Array<{
        testTitle?: string;
        sessionId?: string;
        scanmoId?: string;
        fullName?: string;
        section?: string;
      }>).some((r) => {
        if ((r.testTitle ?? '').trim() !== quiz.name.trim()) return false;
        if (sessionIdInput && r.sessionId && r.sessionId === sessionIdInput) return true;
        const rId = (r.scanmoId ?? '').trim().toUpperCase();
        const inId = (matched?.scanmoId || studentIdInput).trim().toUpperCase();
        if (inId && inId !== 'ONLINE' && rId === inId) return true;
        const rName = (r.fullName ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
        const rSec = (r.section ?? '').trim().toLowerCase();
        return Boolean(normResolvedName && rName === normResolvedName && (!normSec || !rSec || rSec === normSec));
      });

      if (alreadySubmitted) {
        sendJson(res, 409, {
          error: 'You have already submitted this quiz. Only one submission per student is allowed.',
        });
        return;
      }

      // Auto-add new online student to Roster (both teacher workspace & centralized school roster)
      let assignedScanmoId = matched?.scanmoId || studentIdInput;
      if (!matched) {
        if (teacherAcct?.schoolId) {
          const usedIds = new Set<string>(
            schoolRosterList.map((s) => String(s.scanmoId ?? '').trim()).filter(Boolean),
          );
          if (!assignedScanmoId || usedIds.has(assignedScanmoId)) {
            assignedScanmoId = await allocateNextKeyPopId(teacherAcct.schoolId, usedIds);
          }
          const newMasterStu: MasterStudentRecord = {
            id: `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            scanmoId: assignedScanmoId,
            lrn: '',
            firstName,
            lastName,
            fullName: resolvedName,
            gradeLevel,
            section,
            quizClass,
            schoolId: teacherAcct.schoolId,
            departments: teacherAcct.department ? [teacherAcct.department] : [],
            addedByUserId: teacherId,
            updatedAt: new Date().toISOString(),
          };
          schoolRosterList.push(newMasterStu);
          await writeSchoolRoster(teacherAcct.schoolId, schoolRosterList);
          ws.students = [...ws.students, newMasterStu];
        } else {
          if (!assignedScanmoId) {
            assignedScanmoId = String(10000 + studentsList.length);
          }
          ws.students = [
            ...ws.students,
            {
              id: `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              scanmoId: assignedScanmoId,
              lrn: '',
              firstName,
              lastName,
              fullName: resolvedName,
              gradeLevel,
              section,
              quizClass,
            },
          ];
        }
      }

      const total = quiz.questionCount || 20;
      const key = quiz.answerKey ?? {};
      const answers = body.answers ?? {};
      let score = 0;
      let blankCount = 0;
      const readouts: Array<{
        question: number;
        selected: string | null;
        correct: string | null;
        status: 'correct' | 'incorrect' | 'blank';
      }> = [];

      for (let q = 1; q <= total; q++) {
        const selected = (answers[String(q)] ?? null) as string | null;
        const correct = (key[String(q)] ?? null) as string | null;
        let status: 'correct' | 'incorrect' | 'blank' = 'blank';
        if (!selected) {
          blankCount++;
          status = 'blank';
        } else if (correct && selected === correct) {
          score++;
          status = 'correct';
        } else {
          status = 'incorrect';
        }
        readouts.push({ question: q, selected, correct, status });
      }

      const percentage = Math.round((score / Math.max(1, total)) * 100);
      const submittedAt = new Date().toISOString();
      const resultId = `online-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const savedResult = {
        id: resultId,
        sessionId: sessionIdInput || undefined,
        scanmoId: assignedScanmoId || 'ONLINE',
        lrn: matched?.lrn || 'Online',
        firstName,
        lastName,
        fullName: resolvedName,
        gradeLevel,
        section,
        quizClass,
        testTitle: quiz.name,
        questionCount: total,
        score,
        total,
        percentage,
        timestamp: submittedAt,
        status: blankCount > 0 ? 'Needs Review' : 'Scanned',
        ...(teacherAcct?.schoolId ? { schoolId: teacherAcct.schoolId } : {}),
        ...(teacherAcct?.schoolName ? { schoolName: teacherAcct.schoolName } : {}),
        ...(teacherAcct?.department ? { department: teacherAcct.department } : {}),
        readouts,
      };

      ws.results = [savedResult, ...ws.results];
      await writeWorkspace(teacherId, ws);

      sendJson(res, 201, {
        ok: true,
        score,
        total,
        percentage,
        fullName: resolvedName,
        submittedAt,
      });
      return;
    }

    // POST /api/student-lock?t=<teacherId>&q=<quizId> (lock student after 3 tab-switch warnings)
    if (url === '/api/student-lock' && req.method === 'POST') {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const teacherId = (parsed.searchParams.get('t') ?? '').trim();
      const quizId = (parsed.searchParams.get('q') ?? '').trim();
      if (!teacherId || !quizId) {
        sendJson(res, 400, { error: 'Missing teacher or quiz parameters.' });
        return;
      }
      const body = await readJsonBody<{
        sessionId?: string;
        studentId?: string;
        fullName?: string;
        gradeLevel?: string;
        section?: string;
        warningsCount?: number;
        reason?: string;
      }>(req);

      const sessionId = (body.sessionId ?? '').trim();
      if (!sessionId) {
        sendJson(res, 400, { error: 'Missing sessionId.' });
        return;
      }

      const ws = await readWorkspace(teacherId);
      const quiz = (ws.quizzes as Array<{ id: string; name: string }>).find((item) => item.id === quizId);
      const list = ws.lockedSessions ?? [];
      const entry = {
        id: sessionId,
        quizId,
        quizName: quiz?.name ?? 'Online Exam',
        studentId: (body.studentId ?? '').trim() || 'ONLINE',
        fullName: (body.fullName ?? '').trim() || 'Student',
        gradeLevel: (body.gradeLevel ?? '').trim() || '—',
        section: (body.section ?? '').trim() || '—',
        warningsCount: body.warningsCount ?? 3,
        reason: (body.reason ?? '').trim() || 'Switched tab or exited exam screen 3 times',
        lockedAt: new Date().toISOString(),
        status: 'locked' as const,
      };
      ws.lockedSessions = [entry, ...list.filter((s) => s.id !== sessionId)];
      await writeWorkspace(teacherId, ws);

      sendJson(res, 200, { ok: true, session: entry });
      return;
    }

    // GET /api/student-lock-status?t=<teacherId>&q=<quizId>&sid=<sessionId>
    if (url === '/api/student-lock-status' && req.method === 'GET') {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const teacherId = (parsed.searchParams.get('t') ?? '').trim();
      const quizId = (parsed.searchParams.get('q') ?? '').trim();
      const sid = (parsed.searchParams.get('sid') ?? '').trim();
      if (!teacherId || !quizId || !sid) {
        sendJson(res, 200, { status: 'none' });
        return;
      }
      const ws = await readWorkspace(teacherId);
      const found = (ws?.lockedSessions ?? []).find((s) => s.id === sid && s.quizId === quizId);
      sendJson(res, 200, { status: found ? found.status : 'none' });
      return;
    }

    // POST /api/unlock-student?userId=<teacherId> (teacher unlocks 1 student or all for a quiz)
    if (url === '/api/unlock-student' && req.method === 'POST') {
      const userId = resolveUserId(req);
      if (!userId) {
        sendJson(res, 400, { error: 'Missing userId.' });
        return;
      }
      const body = await readJsonBody<{ sessionId?: string; unlockAllQuizId?: string }>(req);
      const ws = await readWorkspace(userId);
      const list = ws.lockedSessions ?? [];
      const nowIso = new Date().toISOString();

      ws.lockedSessions = list.map((s) => {
        if (body.unlockAllQuizId && s.quizId === body.unlockAllQuizId && s.status === 'locked') {
          return { ...s, status: 'unlocked' as const, unlockedAt: nowIso };
        }
        if (body.sessionId && s.id === body.sessionId) {
          return { ...s, status: 'unlocked' as const, unlockedAt: nowIso };
        }
        return s;
      });
      await writeWorkspace(userId, ws);

      sendJson(res, 200, { ok: true, lockedSessions: ws.lockedSessions });
      return;
    }

    // GET /api/subject-analytics?subject=English&schoolName=...
    // Aggregates Grade 7-10 statistics (Mean, Median, Mode, Std Dev, MPS, Passing Rate)
    // across all teachers in the same subject area (department) & school.
    if (url === '/api/subject-analytics' && req.method === 'GET') {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const targetSubjectRaw = (parsed.searchParams.get('subject') ?? '').trim();
      const targetSubject = targetSubjectRaw.toLowerCase();
      const targetSchool = (parsed.searchParams.get('schoolName') ?? '').trim().toLowerCase();
      const rawQuestionCount = Number(parsed.searchParams.get('questionCount') ?? 0);
      const targetQuizNameRaw = (parsed.searchParams.get('quizName') ?? '').trim();
      const targetQuizNorm = targetQuizNameRaw.replace(/\s+/g, ' ').toLowerCase();

      const normalizeGrade = (raw?: string): string => {
        const s = String(raw ?? '').trim().toLowerCase();
        if (!s) return '';
        if (/\b10\b|grade\s*10|gr\.?\s*10|\bg10\b/.test(s)) return 'Grade 10';
        if (/\b9\b|grade\s*9|gr\.?\s*9|\bg9\b/.test(s)) return 'Grade 9';
        if (/\b8\b|grade\s*8|gr\.?\s*8|\bg8\b/.test(s)) return 'Grade 8';
        if (/\b7\b|grade\s*7|gr\.?\s*7|\bg7\b/.test(s)) return 'Grade 7';
        return raw?.trim() || '';
      };

      const computeGradeStats = (
        gradeLabel: string,
        entries: Array<{
          score: number;
          total: number;
          pct: number;
          section: string;
          teacherName: string;
          quizName: string;
        }>,
      ) => {
        const n = entries.length;
        const teachers = Array.from(new Set(entries.map((e) => e.teacherName).filter(Boolean)));
        const sections = Array.from(new Set(entries.map((e) => e.section).filter((s) => s && s !== 'Unassigned')));
        const quizzes = Array.from(new Set(entries.map((e) => e.quizName).filter(Boolean)));
        if (n === 0) {
          return {
            gradeLevel: gradeLabel,
            examinees: 0,
            meanScore: 0,
            medianScore: 0,
            modeLabel: '—',
            stdDevScore: 0,
            mps: 0,
            minScore: 0,
            maxScore: 0,
            passingCount: 0,
            passingRate: 0,
            meanTotal: 0,
            teachers,
            sections,
            quizCount: 0,
          };
        }

        const scores = entries.map((e) => e.score).sort((a, b) => a - b);
        const totals = entries.map((e) => e.total);
        const pcts = entries.map((e) => e.pct);
        const sumScores = scores.reduce((a, b) => a + b, 0);
        const sumTotals = totals.reduce((a, b) => a + b, 0);
        const meanScore = sumScores / n;
        const meanTotal = sumTotals / n;
        const mid = Math.floor(n / 2);
        const medianScore = n % 2 !== 0 ? scores[mid] : (scores[mid - 1] + scores[mid]) / 2;

        // Mode calculation (supports unimodal, multimodal up to 3 values, or "No Mode")
        const freq = new Map<number, number>();
        let maxFreq = 0;
        for (const s of scores) {
          const c = (freq.get(s) ?? 0) + 1;
          freq.set(s, c);
          if (c > maxFreq) maxFreq = c;
        }
        let modeLabel = 'No Mode';
        if (maxFreq > 1) {
          const modes = Array.from(freq.entries())
            .filter(([, c]) => c === maxFreq)
            .map(([val]) => val)
            .sort((a, b) => a - b);
          modeLabel =
            modes.length <= 3
              ? modes.join(', ')
              : `${modes.slice(0, 3).join(', ')} (+${modes.length - 3})`;
        }

        const variance = scores.reduce((acc, s) => acc + (s - meanScore) ** 2, 0) / n;
        const stdDevScore = Math.sqrt(variance);
        const mps = sumTotals > 0 ? (sumScores / sumTotals) * 100 : 0;
        const passingCount = pcts.filter((p) => p >= 75).length;
        const passingRate = (passingCount / n) * 100;

        return {
          gradeLevel: gradeLabel,
          examinees: n,
          meanScore,
          medianScore,
          modeLabel,
          stdDevScore,
          mps,
          minScore: scores[0],
          maxScore: scores[scores.length - 1],
          passingCount,
          passingRate,
          meanTotal,
          teachers,
          sections,
          quizCount: quizzes.length,
        };
      };

      const meta = await readMeta();
      const matchingAccounts = meta.accounts.filter((acct) => {
        if (targetSchool && acct.schoolName) {
          if (acct.schoolName.trim().toLowerCase() !== targetSchool) return false;
        }
        return true;
      });

      const workspaces = await Promise.all(
        matchingAccounts.map(async (acct) => ({
          acct,
          ws: await readWorkspace(acct.id),
        })),
      );

      const gradeBuckets = new Map<
        string,
        Array<{
          score: number;
          total: number;
          pct: number;
          section: string;
          teacherName: string;
          quizName: string;
        }>
      >([
        ['Grade 7', []],
        ['Grade 8', []],
        ['Grade 9', []],
        ['Grade 10', []],
      ]);

      const availableSubjects = new Set<string>();
      const rawSubjectEntries: Array<{
        grade: string;
        score: number;
        total: number;
        pct: number;
        section: string;
        teacherName: string;
        quizName: string;
        timestamp: string;
      }> = [];
      const availableQuestionCountSet = new Set<number>();

      for (const { acct, ws } of workspaces) {
        if (acct.department?.trim()) availableSubjects.add(acct.department.trim());
        const acctDept = (acct.department ?? '').trim().toLowerCase();
        const quizByName = new Map<
          string,
          { subject?: string; department?: string; gradeLevel?: string; questionCount?: number }
        >();
        for (const q of ws.quizzes ?? []) {
          if (q.subject?.trim()) availableSubjects.add(q.subject.trim());
          if (q.department?.trim()) availableSubjects.add(q.department.trim());
          quizByName.set(q.name, q);
        }

        const studentGradeById = new Map<string, string>();
        const studentGradeByName = new Map<string, string>();
        for (const st of ws.students ?? []) {
          if (st.gradeLevel) {
            if (st.scanmoId) studentGradeById.set(st.scanmoId.trim(), st.gradeLevel);
            if (st.fullName) studentGradeByName.set(st.fullName.trim().toLowerCase(), st.gradeLevel);
          }
        }

        for (const r of ws.results ?? []) {
          const qMeta = quizByName.get(r.testTitle);
          const quizSubj = (qMeta?.subject || qMeta?.department || acctDept || '').trim().toLowerCase();
          if (targetSubject && quizSubj !== targetSubject) continue;

          const resolvedGrade = normalizeGrade(
            qMeta?.gradeLevel ||
              (r.scanmoId ? studentGradeById.get(r.scanmoId.trim()) : undefined) ||
              (r.fullName ? studentGradeByName.get(r.fullName.trim().toLowerCase()) : undefined) ||
              acct.gradeLevel,
          );
          if (!['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10'].includes(resolvedGrade)) {
            continue;
          }

          const total = Math.max(1, Number(r.total || qMeta?.questionCount || r.questionCount || 20));
          const score = Number(r.score || 0);
          const pct = Number.isFinite(r.percentage) ? Number(r.percentage) : (score / total) * 100;

          availableQuestionCountSet.add(total);
          rawSubjectEntries.push({
            grade: resolvedGrade,
            score,
            total,
            pct,
            section: r.quizClass || r.section || 'Unassigned',
            teacherName: acct.fullName,
            quizName: (r.testTitle || 'Untitled Assessment').trim().replace(/\s+/g, ' '),
            timestamp: String(r.timestamp || ''),
          });
        }
      }

      const availableQuestionCounts = Array.from(availableQuestionCountSet).sort((a, b) => a - b);
      const selectedQuestionCount =
        rawQuestionCount > 0 && availableQuestionCountSet.has(rawQuestionCount)
          ? rawQuestionCount
          : availableQuestionCountSet.has(50)
            ? 50
            : availableQuestionCounts.length > 0
              ? availableQuestionCounts[availableQuestionCounts.length - 1]
              : rawQuestionCount > 0
                ? rawQuestionCount
                : 50;

      const entriesForCount = rawSubjectEntries.filter((e) => e.total === selectedQuestionCount);
      const quizLatestTs = new Map<string, { display: string; latestTs: string }>();
      for (const e of entriesForCount) {
        const norm = e.quizName.toLowerCase();
        const prev = quizLatestTs.get(norm);
        if (!prev || e.timestamp.localeCompare(prev.latestTs) > 0) {
          quizLatestTs.set(norm, {
            display: prev?.display || e.quizName,
            latestTs: e.timestamp,
          });
        }
      }
      const availableQuizNames = Array.from(quizLatestTs.values())
        .sort((a, b) => a.display.localeCompare(b.display))
        .map((v) => v.display);
      const latestQuizEntry = Array.from(quizLatestTs.values()).sort((a, b) =>
        b.latestTs.localeCompare(a.latestTs),
      )[0];
      const selectedQuizName =
        targetQuizNorm && quizLatestTs.has(targetQuizNorm)
          ? quizLatestTs.get(targetQuizNorm)!.display
          : latestQuizEntry?.display || '';
      const selectedQuizNorm = selectedQuizName.toLowerCase();

      for (const entry of entriesForCount) {
        if (selectedQuizNorm && entry.quizName.toLowerCase() !== selectedQuizNorm) continue;
        gradeBuckets.get(entry.grade)!.push({
          score: entry.score,
          total: entry.total,
          pct: entry.pct,
          section: entry.section,
          teacherName: entry.teacherName,
          quizName: entry.quizName,
        });
      }

      const assignAvgRanks = <T extends { examinees: number; mps: number }>(
        items: T[],
      ): Map<T, number> => {
        const active = items
          .filter((x) => x.examinees > 0)
          .sort((a, b) => Number(b.mps.toFixed(4)) - Number(a.mps.toFixed(4)));
        const rankMap = new Map<T, number>();
        let i = 0;
        while (i < active.length) {
          let j = i;
          const val = Number(active[i].mps.toFixed(2));
          while (j + 1 < active.length && Number(active[j + 1].mps.toFixed(2)) === val) {
            j += 1;
          }
          const avgRank = (i + 1 + (j + 1)) / 2;
          for (let k = i; k <= j; k++) {
            rankMap.set(active[k], avgRank);
          }
          i = j + 1;
        }
        return rankMap;
      };

      const rawGrades = ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10'].map((g) =>
        computeGradeStats(g, gradeBuckets.get(g) ?? []),
      );
      const allEntries = [
        ...(gradeBuckets.get('Grade 7') ?? []),
        ...(gradeBuckets.get('Grade 8') ?? []),
        ...(gradeBuckets.get('Grade 9') ?? []),
        ...(gradeBuckets.get('Grade 10') ?? []),
      ];
      const overall = computeGradeStats('Overall (Grade 7–10)', allEntries);

      const gradeRankMap = assignAvgRanks(rawGrades);
      const grades = rawGrades.map((g) => ({
        ...g,
        rank: gradeRankMap.get(g) ?? null,
        deviationFromOverallMean:
          g.examinees > 0 && overall.examinees > 0 ? g.meanScore - overall.meanScore : null,
      }));

      // Build By-Section statistics & rankings (gradewide + schoolwide)
      const sectionBuckets = new Map<
        string,
        {
          gradeLevel: string;
          section: string;
          entries: typeof allEntries;
        }
      >();
      for (const gLabel of ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10']) {
        for (const e of gradeBuckets.get(gLabel) ?? []) {
          const secName = (e.section || 'Unassigned').trim() || 'Unassigned';
          const key = `${gLabel}::${secName}`;
          const bucket = sectionBuckets.get(key) ?? {
            gradeLevel: gLabel,
            section: secName,
            entries: [],
          };
          bucket.entries.push(e);
          sectionBuckets.set(key, bucket);
        }
      }

      const rawSectionRows = Array.from(sectionBuckets.values())
        .map((b) => {
          const st = computeGradeStats(b.gradeLevel, b.entries);
          return {
            ...st,
            gradeLevel: b.gradeLevel,
            section: b.section,
          };
        })
        .sort((a, b) => {
          const ga = Number(a.gradeLevel.replace(/\D/g, '') || 99);
          const gb = Number(b.gradeLevel.replace(/\D/g, '') || 99);
          if (ga !== gb) return ga - gb;
          return a.section.localeCompare(b.section);
        });

      const schoolRankMap = assignAvgRanks(rawSectionRows);
      const gradewideRankMaps = new Map<string, ReturnType<typeof assignAvgRanks>>();
      for (const gLabel of ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10']) {
        gradewideRankMaps.set(
          gLabel,
          assignAvgRanks(rawSectionRows.filter((r) => r.gradeLevel === gLabel)),
        );
      }

      const sectionRows = rawSectionRows.map((r) => ({
        ...r,
        rankGradewide: gradewideRankMaps.get(r.gradeLevel)?.get(r) ?? null,
        rankSchoolwide: schoolRankMap.get(r) ?? null,
      }));

      sendJson(res, 200, {
        subject: targetSubjectRaw || 'All Subjects',
        schoolName: targetSchool ? parsed.searchParams.get('schoolName') : '',
        selectedQuestionCount,
        availableQuestionCounts,
        selectedQuizName,
        availableQuizNames,
        availableSubjects: Array.from(availableSubjects).sort((a, b) => a.localeCompare(b)),
        grades,
        overall,
        sectionRows,
        updatedAt: new Date().toISOString(),
      });
      return;
    }

    // POST /api/ecr-sync (server-side proxy to Google Apps Script Web App to avoid browser CORS)
    if (url === '/api/ecr-sync' && req.method === 'POST') {
      const body = await readJsonBody<{
        scriptUrl?: string;
        sheetName?: string;
        targetColumn?: string;
        hps?: number;
        hpsRow?: number;
        rows?: unknown[];
      }>(req);

      const scriptUrl = (body.scriptUrl ?? '').trim();
      if (!scriptUrl.startsWith('https://script.google.com/')) {
        sendJson(res, 400, {
          error: 'Please enter a valid Google Apps Script Web App URL (starts with https://script.google.com/).',
        });
        return;
      }

      const upstream = await fetch(scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'follow',
        body: JSON.stringify({
          sheetName: body.sheetName ?? '',
          targetColumn: body.targetColumn ?? '',
          hps: body.hps,
          hpsRow: body.hpsRow ?? 8,
          rows: body.rows ?? [],
        }),
      });

      const rawText = await upstream.text();
      try {
        const parsedJson = JSON.parse(rawText) as Record<string, unknown>;
        sendJson(res, upstream.ok ? 200 : 502, parsedJson);
      } catch {
        sendJson(res, 502, {
          ok: false,
          error: 'Google Sheets returned an unexpected response. Make sure the Web App is deployed with "Who has access: Anyone".',
        });
      }
      return;
    }

    // GET /api/referral-info?code=... OR ?userId=...
    if (url === '/api/referral-info' && req.method === 'GET') {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const code = (parsed.searchParams.get('code') ?? '').trim().toUpperCase();
      const userId = (parsed.searchParams.get('userId') ?? '').trim();
      const meta = await readMeta();

      if (userId) {
        const me = meta.accounts.find((a) => a.id === userId);
        const myCode = me ? deriveReferralCode(me) : '';
        const myReferrals = meta.accounts
          .filter(
            (a) =>
              a.referredByUserId === userId ||
              (myCode && a.referredByCode?.toUpperCase() === myCode),
          )
          .map((a) => ({
            id: a.id,
            fullName: a.fullName,
            email: a.email,
            schoolName: a.schoolName ?? '',
            createdAt: a.referredAt || a.createdAt,
          }))
          .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        sendJson(res, 200, {
          referralCode: myCode,
          totalReferred: myReferrals.length,
          referrals: myReferrals,
        });
        return;
      }

      if (code) {
        const ref = meta.accounts.find(
          (a) =>
            deriveReferralCode(a) === code ||
            a.id.toUpperCase() === code ||
            a.email.trim().toUpperCase() === code,
        );
        if (!ref) {
          sendJson(res, 200, { valid: false });
          return;
        }
        sendJson(res, 200, {
          valid: true,
          referrerName: ref.fullName,
          referralCode: deriveReferralCode(ref),
        });
        return;
      }

      sendJson(res, 400, { error: 'Missing code or userId.' });
      return;
    }

    // GET /api/referrals?adminUserId=... (Admin-only grouped referral tracker)
    if (url === '/api/referrals' && req.method === 'GET') {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const adminUserId = (parsed.searchParams.get('adminUserId') ?? '').trim();
      const meta = await readMeta();
      const admin = meta.accounts.find((a) => a.id === adminUserId && a.role === 'developer');
      if (!admin) {
        sendJson(res, 403, { error: 'Only Admin accounts can view referral records.' });
        return;
      }

      const acctById = new Map<string, TeacherAccount>();
      const acctByCode = new Map<string, TeacherAccount>();
      for (const a of meta.accounts) {
        acctById.set(a.id, a);
        acctByCode.set(deriveReferralCode(a), a);
      }

      const groups = new Map<
        string,
        {
          referrerId: string;
          referrerName: string;
          referrerEmail: string;
          referrerCode: string;
          referrerSchool: string;
          totalReferred: number;
          referredUsers: Array<{
            id: string;
            fullName: string;
            email: string;
            schoolName: string;
            department: string;
            gradeLevel: string;
            createdAt: string;
          }>;
        }
      >();

      for (const a of meta.accounts) {
        if (!a.referredByUserId && !a.referredByCode && !a.referredByEmail) continue;
        const referrer =
          (a.referredByUserId ? acctById.get(a.referredByUserId) : undefined) ??
          (a.referredByCode ? acctByCode.get(a.referredByCode.toUpperCase()) : undefined);
        const key = referrer?.id || a.referredByUserId || a.referredByEmail || a.referredByCode || 'unknown';
        const existing = groups.get(key) ?? {
          referrerId: referrer?.id || key,
          referrerName: referrer?.fullName || a.referredByName || 'Unknown Teacher',
          referrerEmail: referrer?.email || a.referredByEmail || '—',
          referrerCode: referrer ? deriveReferralCode(referrer) : a.referredByCode || '—',
          referrerSchool: referrer?.schoolName || '',
          totalReferred: 0,
          referredUsers: [],
        };
        existing.totalReferred += 1;
        existing.referredUsers.push({
          id: a.id,
          fullName: a.fullName,
          email: a.email,
          schoolName: a.schoolName || '',
          department: a.department || '',
          gradeLevel: a.gradeLevel || '',
          createdAt: a.referredAt || a.createdAt,
        });
        groups.set(key, existing);
      }

      const referrers = Array.from(groups.values())
        .map((g) => ({
          ...g,
          referredUsers: g.referredUsers.sort((x, y) =>
            String(y.createdAt).localeCompare(String(x.createdAt)),
          ),
        }))
        .sort((a, b) => b.totalReferred - a.totalReferred);

      sendJson(res, 200, {
        totalReferrers: referrers.length,
        totalReferredUsers: referrers.reduce((sum, r) => sum + r.totalReferred, 0),
        goalReachedCount: referrers.filter((r) => r.totalReferred >= 5).length,
        referrers,
      });
      return;
    }

    // GET /api/announcements (public: returns active & all announcements, never cached)
    if (url === '/api/announcements' && req.method === 'GET') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const meta = await readMeta();
      const list = Array.isArray(meta.announcements) ? meta.announcements : [];
      const sorted = [...list].sort((a, b) =>
        String(b.createdAt).localeCompare(String(a.createdAt)),
      );
      sendJson(res, 200, {
        announcements: sorted,
        eosyBackupReminderActive: Boolean(meta.eosyBackupReminderActive),
      });
      return;
    }

    // POST /api/announcements (admin only: create & publish a new announcement)
    if (url === '/api/announcements' && req.method === 'POST') {
      const body = await readJsonBody<{
        adminUserId?: string;
        title?: string;
        badgeText?: string;
        body?: string;
        active?: boolean;
      }>(req);
      const meta = await readMeta();
      const admin = meta.accounts.find((a) => a.id === body.adminUserId && a.role === 'developer');
      if (!admin) {
        sendJson(res, 403, { error: 'Only Admin accounts can post announcements.' });
        return;
      }
      const title = (body.title ?? '').trim();
      const msgBody = (body.body ?? '').trim();
      if (!title || !msgBody) {
        sendJson(res, 400, { error: 'Title and announcement message are required.' });
        return;
      }
      const next: AdminAnnouncement = {
        id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        badgeText: (body.badgeText ?? '').trim() || 'Admin Announcement',
        body: msgBody,
        active: body.active !== false,
        createdAt: new Date().toISOString(),
        createdBy: admin.fullName,
      };
      const existing = Array.isArray(meta.announcements) ? meta.announcements : [];
      meta.announcements = [next, ...existing].slice(0, 25);
      await writeMeta(meta);
      sendJson(res, 200, { announcement: next, announcements: meta.announcements });
      return;
    }

    // PATCH /api/announcements (admin only: toggle active, stopAll, eosyBackupReminderActive, or edit)
    if (url === '/api/announcements' && req.method === 'PATCH') {
      const body = await readJsonBody<{
        adminUserId?: string;
        id?: string;
        stopAll?: boolean;
        eosyBackupReminderActive?: boolean;
        active?: boolean;
        title?: string;
        badgeText?: string;
        body?: string;
      }>(req);
      const meta = await readMeta();
      const admin = meta.accounts.find((a) => a.id === body.adminUserId && a.role === 'developer');
      if (!admin) {
        sendJson(res, 403, { error: 'Only Admin accounts can update announcements.' });
        return;
      }
      const list = Array.isArray(meta.announcements) ? meta.announcements : [];
      if (body.eosyBackupReminderActive !== undefined) {
        meta.eosyBackupReminderActive = Boolean(body.eosyBackupReminderActive);
        await writeMeta(meta);
        sendJson(res, 200, {
          eosyBackupReminderActive: meta.eosyBackupReminderActive,
          announcements: list,
        });
        return;
      }
      if (body.stopAll) {
        const now = new Date().toISOString();
        meta.announcements = list.map((a) => ({ ...a, active: false, updatedAt: now }));
        await writeMeta(meta);
        sendJson(res, 200, { announcements: meta.announcements });
        return;
      }
      const idx = list.findIndex((a) => a.id === body.id);
      if (idx === -1) {
        sendJson(res, 404, { error: 'Announcement not found.' });
        return;
      }
      list[idx] = {
        ...list[idx],
        ...(body.active !== undefined ? { active: Boolean(body.active) } : {}),
        ...(body.title !== undefined ? { title: body.title.trim() } : {}),
        ...(body.badgeText !== undefined ? { badgeText: body.badgeText.trim() } : {}),
        ...(body.body !== undefined ? { body: body.body.trim() } : {}),
        updatedAt: new Date().toISOString(),
      };
      meta.announcements = list;
      await writeMeta(meta);
      sendJson(res, 200, { announcement: list[idx], announcements: list });
      return;
    }

    // DELETE /api/announcements?id=...&adminUserId=...
    if (url === '/api/announcements' && req.method === 'DELETE') {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      const id = (parsed.searchParams.get('id') ?? '').trim();
      const adminUserId = (parsed.searchParams.get('adminUserId') ?? '').trim();
      const meta = await readMeta();
      const admin = meta.accounts.find((a) => a.id === adminUserId && a.role === 'developer');
      if (!admin) {
        sendJson(res, 403, { error: 'Only Admin accounts can delete announcements.' });
        return;
      }
      const list = Array.isArray(meta.announcements) ? meta.announcements : [];
      meta.announcements = list.filter((a) => a.id !== id);
      await writeMeta(meta);
      sendJson(res, 200, { announcements: meta.announcements });
      return;
    }

    sendJson(res, 404, { error: `API route not found: ${url}` });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}
