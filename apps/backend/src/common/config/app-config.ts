import * as fs from 'node:fs';
import * as path from 'node:path';
import { config as loadDotenv } from 'dotenv';

export interface AppConfig {
  port: number;
  useInMemoryDb: boolean;
  databaseUrl: string;
  jobicoFeedUrl: string;
  jobicoFeedTimeoutMs: number;
  importIntervalMs: number;
  enableScheduler: boolean;
}

const FORBIDDEN_LOCAL_PORTS = new Set(['5432', '5433', '5434']);

function loadBackendEnvIfPresent(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), 'apps/backend/.env'),
    path.resolve(__dirname, '../../../.env'),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      loadDotenv({ path: envPath, override: false });
      break;
    }
  }
}

export function validateDatabaseUrl(rawUrl: string | undefined): string {
  const databaseUrl = rawUrl?.trim();
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required and cannot be empty.');
  }

  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error(
      `Unsupported DATABASE_URL protocol "${parsed.protocol}". Expected postgresql://.`,
    );
  }

  const isLocalHost =
    parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '::1';
  const port = parsed.port || '5432';
  if (isLocalHost && FORBIDDEN_LOCAL_PORTS.has(port)) {
    throw new Error(
      `DATABASE_URL uses forbidden local port ${port}. Ports 5432, 5433, 5434 are disallowed for local environment isolation.`,
    );
  }

  return databaseUrl;
}

export function loadAppConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  loadBackendEnvIfPresent();

  const portRaw = env.PORT ?? '3000';
  const port = Number(portRaw);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`Invalid PORT value "${portRaw}". Expected a positive integer.`);
  }

  const importIntervalRaw = env.IMPORT_CRON_INTERVAL_MS ?? '86400000';
  const importIntervalMs = Number(importIntervalRaw);
  if (!Number.isInteger(importIntervalMs) || importIntervalMs <= 0) {
    throw new Error(
      `Invalid IMPORT_CRON_INTERVAL_MS value "${importIntervalRaw}". Expected a positive integer.`,
    );
  }

  const jobicoTimeoutRaw = env.JOBICO_FEED_TIMEOUT_MS ?? '10000';
  const jobicoFeedTimeoutMs = Number(jobicoTimeoutRaw);
  if (!Number.isInteger(jobicoFeedTimeoutMs) || jobicoFeedTimeoutMs <= 0) {
    throw new Error(
      `Invalid JOBICO_FEED_TIMEOUT_MS value "${jobicoTimeoutRaw}". Expected a positive integer.`,
    );
  }

  const databaseUrl = validateDatabaseUrl(env.DATABASE_URL);
  const useInMemoryDb = env.USE_IN_MEMORY_DB === 'true';
  const jobicoFeedUrl = env.JOBICO_FEED_URL?.trim() || 'https://jobico.io/api/feeds/jobs.xml';
  const enableScheduler = env.ENABLE_SCHEDULER !== 'false' && env.NODE_ENV !== 'test';

  return {
    port,
    useInMemoryDb,
    databaseUrl,
    jobicoFeedUrl,
    jobicoFeedTimeoutMs,
    importIntervalMs,
    enableScheduler,
  };
}
