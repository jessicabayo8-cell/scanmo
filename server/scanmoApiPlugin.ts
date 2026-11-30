import fs from 'node:fs';
import path from 'node:path';
import type { Connect, Plugin } from 'vite';
import {
  createDefaultDb,
  DbAdapter,
  DbSchema,
  handleScanmoApi,
  normalizeDb,
} from './scanmoApiHandler';

function getDbPath(rootDir: string): string {
  return path.join(rootDir, 'data', 'scanmo-db.json');
}

function createFileAdapter(dbPath: string): DbAdapter {
  const writeDb = async (db: DbSchema) => {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), 'utf-8');
  };

  const readDb = async (): Promise<DbSchema> => {
    try {
      if (!fs.existsSync(dbPath)) {
        const initial = createDefaultDb();
        await writeDb(initial);
        return initial;
      }
      const raw = fs.readFileSync(dbPath, 'utf-8');
      return normalizeDb(JSON.parse(raw) as Partial<DbSchema>);
    } catch {
      return createDefaultDb();
    }
  };

  return { readDb, writeDb };
}

function attachApiMiddleware(middlewares: Connect.Server, rootDir: string) {
  const adapter = createFileAdapter(getDbPath(rootDir));

  middlewares.use(async (req, res, next) => {
    const url = req.url?.split('?')[0] ?? '';
    if (!url.startsWith('/api/')) {
      next();
      return;
    }
    await handleScanmoApi(req, res, url, adapter);
  });
}

export function scanmoApiPlugin(): Plugin {
  return {
    name: 'scanmo-local-api',
    configureServer(server) {
      attachApiMiddleware(server.middlewares, server.config.root);
    },
    configurePreviewServer(server) {
      attachApiMiddleware(server.middlewares, server.config.root);
    },
  };
}
