import type { IncomingMessage, ServerResponse } from 'node:http';
import { Redis } from '@upstash/redis';
import {
  DbAdapter,
  DbSchema,
  handleScanmoApi,
  normalizeDb,
  sendJson,
} from '../server/scanmoApiHandler';

const REDIS_DB_KEY = 'scanmo:db:v1';

function createRedisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  return new Redis({ url, token });
}

function createRedisAdapter(redis: Redis): DbAdapter {
  return {
    readDb: async () => {
      const stored = await redis.get<Partial<DbSchema>>(REDIS_DB_KEY);
      const db = normalizeDb(stored);
      if (!stored) {
        await redis.set(REDIS_DB_KEY, db);
      }
      return db;
    },
    writeDb: async (db: DbSchema) => {
      await redis.set(REDIS_DB_KEY, db);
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

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  const redis = createRedisClient();
  if (!redis) {
    sendJson(res, 500, {
      error:
        'Database not configured. Connect Upstash Redis in Vercel Storage (sets UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN).',
    });
    return;
  }

  const apiPath = resolveApiPath(req);
  await handleScanmoApi(req, res, apiPath, createRedisAdapter(redis));
}
