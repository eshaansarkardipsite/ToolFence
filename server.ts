import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { ToolFenceDatabase } from './server/db/database';
import { ToolFenceRepository } from './server/db/repository';
import {
  refreshPendingDemoSeedApprovalsForDevKey,
  seedDatabaseIfEmpty,
} from './server/db/seed';
import { createApiRouter } from './server/routes/api';
import { AuthService } from './server/security/auth';
import { resolveRuntimeEncryptionKey } from './server/security/crypto';
import { SecurityGatewayService } from './server/security/gateway';

const PORT = Number(process.env.PORT || 3000);
const BIND_HOST = process.env.TOOLFENCE_BIND_HOST || '127.0.0.1';

function resolveAllowedOrigins(): Set<string> {
  const configured = process.env.TOOLFENCE_CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000';
  return new Set(
    configured
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean)
  );
}

export function createToolFenceApp(options?: { dbPath?: string; encryptionKey?: Buffer; sessionSecret?: string }) {
  const encryptionKey =
    options?.encryptionKey ?? resolveRuntimeEncryptionKey({ allowEphemeralDev: true }).key;

  const store = new ToolFenceDatabase(options?.dbPath);
  seedDatabaseIfEmpty(store, encryptionKey);
  refreshPendingDemoSeedApprovalsForDevKey(store, encryptionKey);

  const repo = new ToolFenceRepository(store);
  const gateway = new SecurityGatewayService(repo, encryptionKey);
  const auth = new AuthService(repo, options?.sessionSecret);

  const app = express();
  app.disable('x-powered-by');
  if (process.env.TOOLFENCE_TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }

  const allowedOrigins = resolveAllowedOrigins();
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    const origin = req.header('origin');
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-CSRF-Token, x-agent-key');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      res.setHeader('Vary', 'Origin');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    if (req.path.startsWith('/api')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  app.use(express.json({ limit: '256kb' }));
  app.use('/api', createApiRouter(repo, gateway, auth));
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!err) {
        next();
        return;
      }
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      const isMalformedJson = err instanceof SyntaxError && status === 400;
      const message = isMalformedJson
        ? 'Malformed JSON request body.'
        : status >= 500
        ? 'Internal security gateway error.'
        : 'Invalid request payload.';
      if (req.path.startsWith('/api')) {
        res.status(status).json({ error: message });
        return;
      }
      res.status(status).send(message);
    }
  );

  return { app, store, repo, gateway, auth, encryptionKey };
}

async function startServer(): Promise<void> {
  const { app } = createToolFenceApp();

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use((_req, res, next) => {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data: https://lh3.googleusercontent.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'self';"
      );
      next();
    });
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, BIND_HOST, () => {
    console.log(
      `[ToolFence] Runtime Security Gateway & Console listening on http://${BIND_HOST}:${PORT}`
    );
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 35_000;
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isEntrypoint) {
  startServer().catch((err) => {
    console.error('[ToolFence] Failed to start server:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
