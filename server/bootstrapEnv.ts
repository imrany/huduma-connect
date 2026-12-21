import 'dotenv/config';
import BetterSqlite3 from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import {decryptScopedSecret} from './crypto.ts';
import {ENVIRONMENT_DEFINITION_MAP} from '../src/lib/environmentConfig.ts';

/**
 * Capture which recognized keys were explicitly provided by the host process
 * (or local `.env` file loaded via dotenv) BEFORE hydrating saved runtime values.
 */
const capturedHostKeys = new Set<string>();
for (const [key, value] of Object.entries(process.env)) {
  if (typeof value === 'string' && value.trim().length > 0) {
    const def = ENVIRONMENT_DEFINITION_MAP.get(key);
    if (def) {
      capturedHostKeys.add(def.canonicalKey || key);
      capturedHostKeys.add(key);
    }
  }
}

export function getInitialHostEnvironmentKeys(): ReadonlySet<string> {
  return capturedHostKeys;
}

export function getBootstrapDataDir(): string {
  const rawDataDir = process.env.DATA_DIR?.trim();
  return rawDataDir ? path.resolve(process.cwd(), rawDataDir) : process.cwd();
}

export function getRuntimeEnvironmentFilePath(): string {
  return path.resolve(getBootstrapDataDir(), 'runtime-env.json');
}

function getBootstrapSqlitePath(): string {
  const rawDbPath = process.env.DB_PATH?.trim();
  return rawDbPath
    ? path.resolve(process.cwd(), rawDbPath)
    : path.resolve(getBootstrapDataDir(), 'huduma.db');
}

export function readRuntimeEnvironmentWrapKeySync(): string | null {
  const dbPath = getBootstrapSqlitePath();
  if (fs.existsSync(dbPath)) {
    let localDb: BetterSqlite3.Database | null = null;
    try {
      localDb = new BetterSqlite3(dbPath, {readonly: true});
      const existing = localDb
        .prepare("SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1")
        .get() as {value: string} | undefined;
      if (existing?.value?.trim()) {
        return existing.value.trim();
      }
    } catch {
      // fall through to host encryption key fallback
    } finally {
      if (localDb) {
        try {
          localDb.close();
        } catch {
          // ignore close error
        }
      }
    }
  }

  const hostEncryptionKey = process.env.ENCRYPTION_KEY?.trim();
  return hostEncryptionKey || null;
}

interface StoredRuntimeEnvironmentFile {
  version: 1;
  encryptedPayload: string;
  updatedAt: string;
}

function hydrateSavedRuntimeEnvironmentSync(): void {
  const filePath = getRuntimeEnvironmentFilePath();
  if (!fs.existsSync(filePath)) return;

  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as StoredRuntimeEnvironmentFile;
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.encryptedPayload !== 'string' ||
      !parsed.encryptedPayload.trim()
    ) {
      return;
    }

    const wrapKey = readRuntimeEnvironmentWrapKeySync();
    if (!wrapKey) return;

    const decryptedJson = decryptScopedSecret(
      parsed.encryptedPayload,
      wrapKey,
      'huduma-runtime-env-v1',
    );
    if (!decryptedJson) return;

    const payload = JSON.parse(decryptedJson) as {
      variables?: Record<string, string>;
    };
    const variables = payload?.variables;
    if (!variables || typeof variables !== 'object') return;

    for (const [key, value] of Object.entries(variables)) {
      if (typeof value !== 'string' || !value.trim()) continue;
      if (!ENVIRONMENT_DEFINITION_MAP.has(key)) continue;
      // Preserve explicitly set host environment variables over saved runtime entries
      if (!process.env[key]?.trim()) {
        process.env[key] = value;
      }
    }
  } catch (err) {
    console.warn(
      'Warning: could not hydrate saved runtime environment variables:',
      err instanceof Error ? err.message : err,
    );
  }
}

hydrateSavedRuntimeEnvironmentSync();
