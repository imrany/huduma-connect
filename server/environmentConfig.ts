import BetterSqlite3 from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import nodemailer from 'nodemailer';
import * as webpush from 'web-push';
import {
  getAppConfigMap,
  invalidateAppConfigCache,
  pingDatabase,
  setAppConfigValue,
  testExternalPostgresConnection,
} from '../src/db/index.ts';
import {
  ENVIRONMENT_DEFINITION_MAP,
  ENVIRONMENT_VARIABLE_DEFINITIONS,
  buildPostgresUrlFromVariables,
  inferSslModeFromVariables,
  maskEnvironmentValue,
  parseEnvironmentText,
  type EnvironmentSectionTestResult,
  type EnvironmentSslMode,
  type EnvironmentStatusSnapshot,
  type EnvironmentVariableCategory,
  type EnvironmentVariableSource,
  type EnvironmentVariableStatusItem,
  type StorageRuntimeStatus,
} from '../src/lib/environmentConfig.ts';
import {
  getBootstrapDataDir,
  getInitialHostEnvironmentKeys,
  getRuntimeEnvironmentFilePath,
  readRuntimeEnvironmentWrapKeySync,
} from './bootstrapEnv.ts';
import {
  configureEncryptionMasterSecret,
  decryptScopedSecret,
  decryptText,
  encryptScopedSecret,
  encryptText,
} from './crypto.ts';
import {
  getStorageRuntimeStatus,
  reloadStorageConfig,
  testStorageConnection,
} from './storage.ts';

interface StoredRuntimeEnvironmentFile {
  version: 1;
  encryptedPayload: string;
  updatedAt: string;
}

interface DecryptedRuntimeEnvironmentPayload {
  variables: Record<string, string>;
  updatedAt: string;
}

const UNREADABLE_ENCRYPTED_MARKER = '[Encrypted text unavailable]';

function getOrCreateLocalRuntimeWrapKeySync(): string {
  const existing = readRuntimeEnvironmentWrapKeySync();
  if (existing) return existing;

  const rawDbPath = process.env.DB_PATH?.trim();
  const dbPath = rawDbPath
    ? path.resolve(process.cwd(), rawDbPath)
    : path.resolve(getBootstrapDataDir(), 'huduma.db');
  fs.mkdirSync(path.dirname(dbPath), {recursive: true});

  const localDb = new BetterSqlite3(dbPath);
  try {
    localDb.exec(
      'CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
    );
    const row = localDb
      .prepare("SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1")
      .get() as {value: string} | undefined;
    if (row?.value?.trim()) {
      return row.value.trim();
    }

    const generated = crypto.randomBytes(32).toString('hex');
    localDb
      .prepare(
        "INSERT INTO app_config (key, value) VALUES ('system_encryption_key', ?) ON CONFLICT(key) DO NOTHING",
      )
      .run(generated);
    const recheck = localDb
      .prepare("SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1")
      .get() as {value: string} | undefined;
    return recheck?.value?.trim() || generated;
  } finally {
    localDb.close();
  }
}

function readSavedRuntimeEnvironment(): DecryptedRuntimeEnvironmentPayload {
  const filePath = getRuntimeEnvironmentFilePath();
  if (!fs.existsSync(filePath)) {
    return {variables: {}, updatedAt: ''};
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as StoredRuntimeEnvironmentFile;
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.encryptedPayload !== 'string' ||
      !parsed.encryptedPayload.trim()
    ) {
      return {variables: {}, updatedAt: ''};
    }

    const wrapKey = readRuntimeEnvironmentWrapKeySync();
    if (!wrapKey) return {variables: {}, updatedAt: ''};

    const plainJson = decryptScopedSecret(
      parsed.encryptedPayload,
      wrapKey,
      'huduma-runtime-env-v1',
    );
    if (!plainJson) return {variables: {}, updatedAt: ''};

    const payload = JSON.parse(plainJson) as {variables?: Record<string, string>};
    const cleaned: Record<string, string> = {};
    if (payload?.variables && typeof payload.variables === 'object') {
      for (const [key, value] of Object.entries(payload.variables)) {
        if (typeof value === 'string' && value.trim() && ENVIRONMENT_DEFINITION_MAP.has(key)) {
          cleaned[key] = value;
        }
      }
    }
    return {
      variables: cleaned,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return {variables: {}, updatedAt: ''};
  }
}

function writeSavedRuntimeEnvironmentAtomic(variables: Record<string, string>): string {
  const filePath = getRuntimeEnvironmentFilePath();
  fs.mkdirSync(path.dirname(filePath), {recursive: true});

  const wrapKey = getOrCreateLocalRuntimeWrapKeySync();
  const updatedAt = new Date().toISOString();
  const encryptedPayload = encryptScopedSecret(
    JSON.stringify({variables}),
    wrapKey,
    'huduma-runtime-env-v1',
  );
  const filePayload: StoredRuntimeEnvironmentFile = {
    version: 1,
    encryptedPayload,
    updatedAt,
  };

  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(filePayload, null, 2), {encoding: 'utf8', mode: 0o600});
  fs.renameSync(tmpPath, filePath);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // ignore chmod failures on filesystems without POSIX permissions
  }
  return updatedAt;
}

function validateEnvironmentVariableValue(key: string, value: string): string | null {
  if (/[\0\r\n]/.test(value)) {
    return `${key} contains invalid control characters.`;
  }

  switch (key) {
    case 'DATABASE_URL':
    case 'POSTGRES_URL':
      if (!/^postgres(ql)?:\/\//i.test(value.trim())) {
        return `${key} must begin with postgresql:// or postgres://.`;
      }
      break;
    case 'DB_DRIVER': {
      const normalized = value.trim().toLowerCase();
      if (!['auto', 'sqlite', 'sqlite3', 'better-sqlite3', 'postgres', 'postgresql', 'pg'].includes(normalized)) {
        return `${key} must be one of: auto, sqlite, postgres.`;
      }
      break;
    }
    case 'STORAGE_DRIVER': {
      const normalized = value.trim().toLowerCase();
      if (!['auto', 'local', 's3'].includes(normalized)) {
        return `${key} must be one of: auto, local, s3.`;
      }
      break;
    }
    case 'PGSSL': {
      const normalized = value.trim().toLowerCase();
      if (!['auto', 'require', 'no-verify', 'disable', 'true', 'false', '1', '0'].includes(normalized)) {
        return `${key} must be one of: auto, require, no-verify, disable, true, false.`;
      }
      break;
    }
    case 'PORT':
    case 'PGPORT':
    case 'SMTP_PORT': {
      const port = Number(value.trim());
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        return `${key} must be a valid port number (1–65535).`;
      }
      break;
    }
    case 'PG_POOL_MAX':
    case 'PG_POOL_MIN':
    case 'PG_IDLE_TIMEOUT_MS':
    case 'PG_CONNECTION_TIMEOUT_MS':
    case 'PG_STATEMENT_TIMEOUT_MS':
    case 'MAX_WS_CONNECTIONS': {
      const n = Number(value.trim());
      if (!Number.isFinite(n) || n < 0) {
        return `${key} must be a non-negative number.`;
      }
      break;
    }
    case 'S3_ENDPOINT':
    case 'APP_URL':
    case 'VITE_API_BASE_URL': {
      try {
        const parsed = new URL(value.trim());
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return `${key} must use http:// or https://.`;
        }
      } catch {
        return `${key} must be a valid URL.`;
      }
      break;
    }
    case 'VAPID_SUBJECT': {
      const trimmed = value.trim();
      const isMailto = /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(trimmed);
      let isHttps = false;
      if (trimmed.startsWith('https://')) {
        try {
          isHttps = Boolean(new URL(trimmed).hostname);
        } catch {
          isHttps = false;
        }
      }
      if (!isMailto && !isHttps) {
        return 'VAPID_SUBJECT must be a mailto: address or an https:// URL.';
      }
      break;
    }
    case 'S3_FORCE_PATH_STYLE':
    case 'PGSSL_REJECT_UNAUTHORIZED': {
      const normalized = value.trim().toLowerCase();
      if (!['true', 'false', '1', '0'].includes(normalized)) {
        return `${key} must be true or false.`;
      }
      break;
    }
    default:
      break;
  }

  return null;
}

function readDecryptedAppConfigValue(rawValue: string | undefined, isSecret: boolean): string {
  const trimmed = (rawValue || '').trim();
  if (!trimmed) return '';
  if (!isSecret) return trimmed;
  const decrypted = decryptText(trimmed);
  if (!decrypted || decrypted === UNREADABLE_ENCRYPTED_MARKER || decrypted.startsWith('enc:v1:')) {
    return '';
  }
  return decrypted.trim();
}

/**
 * Syncs portable environment variables into the active database's `app_config` table
 * (encrypting sensitive credentials with the active `ENCRYPTION_KEY`) so pulling the
 * database into a fresh deployment brings storage, email, push, and runtime settings along.
 */
export async function syncEnvironmentToDatabaseAppConfig(
  variables: Record<string, string>,
): Promise<string[]> {
  const syncedKeys: string[] = [];

  for (const [key, value] of Object.entries(variables)) {
    const def = ENVIRONMENT_DEFINITION_MAP.get(key);
    if (!def?.appConfigKey) continue;
    const trimmed = value.trim();
    if (!trimmed) continue;

    const storedValue = def.isSecret ? encryptText(trimmed) : trimmed;
    await setAppConfigValue(def.appConfigKey, storedValue);
    syncedKeys.push(key);
  }

  if (variables.SMTP_HOST?.trim() && variables.SMTP_USER?.trim() && variables.SMTP_PASS?.trim()) {
    await setAppConfigValue('email_enabled', 'true');
  }

  if (variables.SMTP_PORT?.trim()) {
    const portNum = Number(variables.SMTP_PORT.trim());
    if (Number.isInteger(portNum) && portNum > 0) {
      await setAppConfigValue('smtp_secure', portNum === 465 ? 'true' : 'false');
    }
  }

  if (variables.VAPID_PUBLIC_KEY?.trim() && variables.VAPID_PRIVATE_KEY?.trim()) {
    await setAppConfigValue('webpush_enabled', 'true');
  }

  if (syncedKeys.length > 0) {
    await setAppConfigValue('env_config_updated_at', new Date().toISOString());
    invalidateAppConfigCache();
  }

  return syncedKeys;
}

/**
 * Tracks which environment keys in `process.env` were populated from the active
 * database's `app_config` table (as opposed to host env or local `runtime-env.json`).
 * Allows multi-instance deployments to pull updated or cleared DB values live on refresh.
 */
const hydratedFromDbKeys = new Set<string>();

/**
 * Loads portable environment configuration stored inside the active database's `app_config`
 * table into `process.env` (without overriding explicitly set host or saved runtime variables)
 * and reloads object storage so a pulled or updated database works immediately across instances.
 */
export async function hydrateEnvironmentFromDatabaseAppConfig(options?: {
  refresh?: boolean;
}): Promise<{
  hydratedKeys: string[];
  storage: StorageRuntimeStatus;
  warning: string | null;
}> {
  if (options?.refresh) {
    invalidateAppConfigCache();
  }
  const hostKeys = getInitialHostEnvironmentKeys();
  const savedRuntime = readSavedRuntimeEnvironment().variables;
  const cfg = await getAppConfigMap();
  const hydratedKeys: string[] = [];

  for (const def of ENVIRONMENT_VARIABLE_DEFINITIONS) {
    if (def.canonicalKey || !def.appConfigKey) continue;
    if (hostKeys.has(def.key)) {
      hydratedFromDbKeys.delete(def.key);
      continue;
    }
    if (savedRuntime[def.key]?.trim()) {
      hydratedFromDbKeys.delete(def.key);
      continue;
    }

    const dbValue = readDecryptedAppConfigValue(cfg[def.appConfigKey], def.isSecret);
    const currentValue = (process.env[def.key] || '').trim();
    const wasHydratedFromDb = hydratedFromDbKeys.has(def.key);

    if (dbValue) {
      // Populate empty keys, OR update keys that originally came from the database.
      if (!currentValue || wasHydratedFromDb) {
        if (currentValue !== dbValue) {
          process.env[def.key] = dbValue;
          hydratedKeys.push(def.key);
        }
        hydratedFromDbKeys.add(def.key);
      }
    } else if (wasHydratedFromDb) {
      // Key was cleared from the database on another instance.
      delete process.env[def.key];
      hydratedFromDbKeys.delete(def.key);
      hydratedKeys.push(def.key);
    }
  }

  const storageReload = reloadStorageConfig();
  return {
    hydratedKeys,
    storage: storageReload.status,
    warning: storageReload.warning,
  };
}

export interface SaveAndApplyEnvironmentResult {
  appliedKeys: string[];
  skippedKeys: string[];
  invalidLines: number[];
  syncedDatabaseKeys: string[];
  requiresRestartKeys: string[];
  warnings: string[];
  detectedDatabaseUrl: string | null;
  detectedSslMode: EnvironmentSslMode;
  storage: StorageRuntimeStatus;
}

export interface ValidatedEnvironmentInput {
  mergedValues: Record<string, string>;
  skippedKeys: string[];
  invalidLines: number[];
  detectedDatabaseUrl: string | null;
  detectedSslMode: EnvironmentSslMode;
}

/**
 * Parses and validates all incoming environment variables before any database
 * connection or filesystem mutation is attempted.
 */
export function validateAndNormalizeEnvironmentInput(options: {
  environmentText?: string;
  variables?: Record<string, string>;
}): ValidatedEnvironmentInput {
  const mergedValues: Record<string, string> = {};
  const skippedSet = new Set<string>();
  let invalidLines: number[] = [];

  if (typeof options.environmentText === 'string' && options.environmentText.trim()) {
    const parsed = parseEnvironmentText(options.environmentText);
    Object.assign(mergedValues, parsed.values);
    for (const k of parsed.ignoredKeys) skippedSet.add(k);
    invalidLines = parsed.invalidLines;
  }

  if (options.variables && typeof options.variables === 'object') {
    for (const [rawKey, rawValue] of Object.entries(options.variables)) {
      if (typeof rawValue !== 'string' || !rawValue.trim()) continue;
      const def = ENVIRONMENT_DEFINITION_MAP.get(rawKey.trim());
      if (!def) {
        skippedSet.add(rawKey.trim());
        continue;
      }
      mergedValues[def.canonicalKey || def.key] = rawValue.trim();
    }
  }

  const keysToProcess = Object.keys(mergedValues);
  if (keysToProcess.length === 0) {
    throw new Error('No recognized Huduma Guide environment variables were found.');
  }

  for (const key of keysToProcess) {
    const validationError = validateEnvironmentVariableValue(key, mergedValues[key]);
    if (validationError) {
      throw new Error(validationError);
    }
  }

  return {
    mergedValues,
    skippedKeys: Array.from(skippedSet).sort(),
    invalidLines,
    detectedDatabaseUrl: buildPostgresUrlFromVariables(mergedValues),
    detectedSslMode: inferSslModeFromVariables(mergedValues),
  };
}

/**
 * Parses, validates, persists (encrypted in `runtime-env.json`), applies to `process.env`,
 * syncs portable settings to the active database's `app_config`, and reloads storage.
 */
export async function saveAndApplyEnvironmentConfiguration(options: {
  environmentText?: string;
  variables?: Record<string, string>;
  /** When false, database connection keys are returned for preview/migration instead of saved to runtime-env.json. */
  persistDatabaseConnectionKeys: boolean;
  /** Skip database sync when called before a new Postgres target is connected. */
  syncToDatabase?: boolean;
}): Promise<SaveAndApplyEnvironmentResult> {
  const validated = validateAndNormalizeEnvironmentInput(options);
  const {mergedValues, skippedKeys, invalidLines, detectedDatabaseUrl, detectedSslMode} = validated;
  const keysToProcess = Object.keys(mergedValues);

  const warnings: string[] = [];
  const appliedKeys: string[] = [];
  const requiresRestartKeys: string[] = [];

  const existingSaved = readSavedRuntimeEnvironment().variables;
  const nextSaved: Record<string, string> = {...existingSaved};

  // Apply ENCRYPTION_KEY first so any subsequent database encryption uses the active key.
  if (mergedValues.ENCRYPTION_KEY?.trim()) {
    process.env.ENCRYPTION_KEY = mergedValues.ENCRYPTION_KEY.trim();
    configureEncryptionMasterSecret(mergedValues.ENCRYPTION_KEY.trim());
    nextSaved.ENCRYPTION_KEY = mergedValues.ENCRYPTION_KEY.trim();
    appliedKeys.push('ENCRYPTION_KEY');
  }

  const databaseKeysDeferred: string[] = [];
  for (const key of keysToProcess) {
    if (key === 'ENCRYPTION_KEY') continue;
    const def = ENVIRONMENT_DEFINITION_MAP.get(key);
    if (!def) continue;
    const value = mergedValues[key].trim();

    if (def.isDatabaseConnection && !options.persistDatabaseConnectionKeys) {
      databaseKeysDeferred.push(key);
      continue;
    }

    nextSaved[key] = value;
    process.env[key] = value;
    hydratedFromDbKeys.delete(key);
    appliedKeys.push(key);
    if (def.requiresRestart) {
      requiresRestartKeys.push(key);
    }
  }

  if (databaseKeysDeferred.length > 0) {
    warnings.push(
      `Database connection variables (${databaseKeysDeferred.join(', ')}) were pre-filled in the PostgreSQL switcher. Test the connection and run migration to cut over safely.`,
    );
  }

  if (Object.keys(nextSaved).length > 0 && appliedKeys.length > 0) {
    writeSavedRuntimeEnvironmentAtomic(nextSaved);
  }

  const storageReload = reloadStorageConfig();
  if (storageReload.warning) {
    warnings.push(storageReload.warning);
  }

  let syncedDatabaseKeys: string[] = [];
  if (options.syncToDatabase !== false) {
    const varsToSync: Record<string, string> = {};
    for (const key of appliedKeys) {
      if (mergedValues[key]) varsToSync[key] = mergedValues[key];
    }
    syncedDatabaseKeys = await syncEnvironmentToDatabaseAppConfig(varsToSync);
  }

  if (requiresRestartKeys.length > 0) {
    warnings.push(
      `Saved ${requiresRestartKeys.join(', ')}. Restart the server for startup-only settings to take full effect.`,
    );
  }

  return {
    appliedKeys,
    skippedKeys,
    invalidLines,
    syncedDatabaseKeys,
    requiresRestartKeys,
    warnings,
    detectedDatabaseUrl,
    detectedSslMode,
    storage: storageReload.status,
  };
}

export async function removeSavedEnvironmentVariable(
  key: string,
): Promise<{removed: boolean; storage: StorageRuntimeStatus; warning: string | null}> {
  const def = ENVIRONMENT_DEFINITION_MAP.get(key);
  if (!def) {
    throw new Error('Unknown environment variable key.');
  }
  const canonicalKey = def.canonicalKey || def.key;
  const saved = readSavedRuntimeEnvironment().variables;
  const existed = Boolean(saved[canonicalKey]);
  if (existed) {
    delete saved[canonicalKey];
    writeSavedRuntimeEnvironmentAtomic(saved);
  }

  const hostKeys = getInitialHostEnvironmentKeys();
  if (!hostKeys.has(canonicalKey)) {
    delete process.env[canonicalKey];
    hydratedFromDbKeys.delete(canonicalKey);
  }

  if (def.appConfigKey) {
    await setAppConfigValue(def.appConfigKey, '');
    invalidateAppConfigCache();
  }

  const storageReload = reloadStorageConfig();
  return {
    removed: existed,
    storage: storageReload.status,
    warning: storageReload.warning,
  };
}

export async function clearAllSavedEnvironmentVariables(): Promise<{
  removedCount: number;
  storage: StorageRuntimeStatus;
  warning: string | null;
}> {
  const saved = readSavedRuntimeEnvironment().variables;
  const keys = Object.keys(saved);
  const hostKeys = getInitialHostEnvironmentKeys();

  for (const key of keys) {
    const def = ENVIRONMENT_DEFINITION_MAP.get(key);
    if (!hostKeys.has(key)) {
      delete process.env[key];
      hydratedFromDbKeys.delete(key);
    }
    if (def?.appConfigKey) {
      await setAppConfigValue(def.appConfigKey, '');
    }
  }

  invalidateAppConfigCache();

  const filePath = getRuntimeEnvironmentFilePath();
  if (fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      writeSavedRuntimeEnvironmentAtomic({});
    }
  }

  const storageReload = reloadStorageConfig();
  return {
    removedCount: keys.length,
    storage: storageReload.status,
    warning: storageReload.warning,
  };
}

/**
 * Explicitly imports all currently active portable environment variables
 * (from host env, saved runtime store, or existing DB values) into `app_config`
 * so pulling the database restores the full configuration out of the box.
 */
export async function syncAllAppliedEnvironmentToDatabase(): Promise<{
  syncedKeys: string[];
  updatedAt: string;
}> {
  const saved = readSavedRuntimeEnvironment().variables;
  const varsToSync: Record<string, string> = {};

  for (const def of ENVIRONMENT_VARIABLE_DEFINITIONS) {
    if (def.canonicalKey || !def.appConfigKey) continue;
    const effectiveVal = (process.env[def.key] || saved[def.key] || '').trim();
    if (!effectiveVal) continue;
    varsToSync[def.key] = effectiveVal;
  }

  const syncedKeys = await syncEnvironmentToDatabaseAppConfig(varsToSync);
  const updatedAt = new Date().toISOString();
  if (syncedKeys.length > 0) {
    await setAppConfigValue('env_config_updated_at', updatedAt);
    invalidateAppConfigCache();
  }
  return {syncedKeys, updatedAt};
}

/**
 * Tests a section of environment configuration by merging any draft overrides
 * over the currently active values (without persisting or mutating global state).
 */
export async function testEnvironmentSection(options: {
  category: EnvironmentVariableCategory;
  variables?: Record<string, string>;
}): Promise<EnvironmentSectionTestResult> {
  const startedAt = Date.now();
  const {category} = options;
  const saved = readSavedRuntimeEnvironment().variables;
  let cfg: Record<string, string> = {};
  try {
    cfg = await getAppConfigMap();
  } catch {
    cfg = {};
  }

  // Merge active values with any non-empty draft values typed in the UI.
  const effective: Record<string, string> = {};
  for (const def of ENVIRONMENT_VARIABLE_DEFINITIONS) {
    if (def.canonicalKey) continue;
    const draftVal = options.variables?.[def.key];
    if (typeof draftVal === 'string' && draftVal.trim()) {
      effective[def.key] = draftVal.trim();
      continue;
    }
    const runtimeVal = (process.env[def.key] || saved[def.key] || '').trim();
    if (runtimeVal) {
      effective[def.key] = runtimeVal;
      continue;
    }
    if (def.appConfigKey) {
      const dbVal = readDecryptedAppConfigValue(cfg[def.appConfigKey], def.isSecret);
      if (dbVal) effective[def.key] = dbVal;
    }
  }

  // Validate format for every provided key in the selected section first.
  for (const def of ENVIRONMENT_VARIABLE_DEFINITIONS) {
    if (def.canonicalKey || def.category !== category) continue;
    const val = effective[def.key];
    if (!val) continue;
    const err = validateEnvironmentVariableValue(def.key, val);
    if (err) {
      return {
        ok: false,
        category,
        summary: `Invalid ${def.key}`,
        detail: err,
        latencyMs: Date.now() - startedAt,
        checkedTarget: def.key,
      };
    }
  }

  if (category === 'email') {
    const host = effective.SMTP_HOST || '';
    const port = Number(effective.SMTP_PORT || '587');
    const user = effective.SMTP_USER || '';
    const pass = effective.SMTP_PASS || '';
    if (!host || !user || !pass) {
      const missing = [
        !host ? 'SMTP_HOST' : null,
        !user ? 'SMTP_USER' : null,
        !pass ? 'SMTP_PASS' : null,
      ].filter(Boolean);
      return {
        ok: false,
        category,
        summary: 'Missing required SMTP settings',
        detail: `Provide ${missing.join(', ')} to test outgoing email connectivity.`,
        latencyMs: Date.now() - startedAt,
        checkedTarget: host || null,
      };
    }
    const secure = port === 465;
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: {user, pass},
      connectionTimeout: 8_000,
      greetingTimeout: 8_000,
      socketTimeout: 10_000,
    });
    try {
      await transporter.verify();
      return {
        ok: true,
        category,
        summary: 'SMTP server connection verified',
        detail: `Authenticated to ${host}:${port} (${secure ? 'SSL/TLS' : 'STARTTLS'}). No test email was sent.`,
        latencyMs: Date.now() - startedAt,
        checkedTarget: `${host}:${port}`,
      };
    } catch (err) {
      return {
        ok: false,
        category,
        summary: 'SMTP verification failed',
        detail:
          err instanceof Error
            ? err.message
            : 'Could not connect or authenticate to the configured SMTP server.',
        latencyMs: Date.now() - startedAt,
        checkedTarget: `${host}:${port}`,
      };
    } finally {
      transporter.close();
    }
  }

  if (category === 'storage') {
    const res = await testStorageConnection({
      driver: effective.STORAGE_DRIVER,
      bucket: effective.S3_BUCKET,
      region: effective.S3_REGION,
      endpoint: effective.S3_ENDPOINT,
      accessKeyId: effective.S3_ACCESS_KEY_ID,
      secretAccessKey: effective.S3_SECRET_ACCESS_KEY,
      forcePathStyle: effective.S3_FORCE_PATH_STYLE,
      prefix: effective.S3_KEY_PREFIX,
    });
    return {
      ok: res.ok,
      category,
      summary: res.summary,
      detail: res.detail,
      latencyMs: Date.now() - startedAt,
      checkedTarget: res.target,
    };
  }

  if (category === 'database') {
    const pgUrl = buildPostgresUrlFromVariables(effective);
    const driver = (effective.DB_DRIVER || 'auto').toLowerCase();
    const shouldTestPg = Boolean(pgUrl && driver !== 'sqlite' && driver !== 'sqlite3' && driver !== 'better-sqlite3');
    if (shouldTestPg && pgUrl) {
      const sslMode = inferSslModeFromVariables(effective);
      try {
        const probe = await testExternalPostgresConnection({databaseUrl: pgUrl, sslMode});
        const maskedTarget = `${probe.target.host}:${probe.target.port}/${probe.target.database}`;
        return {
          ok: true,
          category,
          summary: 'PostgreSQL connection verified',
          detail: probe.databaseExists
            ? `Connected to ${maskedTarget} (TLS ${probe.target.sslMode}).`
            : `Authenticated to server at ${probe.target.host}:${probe.target.port}. Target database "${probe.target.database}" does not exist yet.`,
          latencyMs: Date.now() - startedAt,
          checkedTarget: maskedTarget,
        };
      } catch (err) {
        return {
          ok: false,
          category,
          summary: 'PostgreSQL connection failed',
          detail: err instanceof Error ? err.message : 'Unable to reach PostgreSQL server.',
          latencyMs: Date.now() - startedAt,
          checkedTarget: maskEnvironmentValue('DATABASE_URL', pgUrl),
        };
      }
    }
    try {
      await pingDatabase();
      return {
        ok: true,
        category,
        summary: 'Active local database is healthy',
        detail: `SQLite responded cleanly (path default: ${effective.DB_PATH || './huduma.db'}).`,
        latencyMs: Date.now() - startedAt,
        checkedTarget: effective.DB_PATH || './huduma.db',
      };
    } catch (err) {
      return {
        ok: false,
        category,
        summary: 'Database ping failed',
        detail: err instanceof Error ? err.message : 'Unable to query the active database.',
        latencyMs: Date.now() - startedAt,
        checkedTarget: effective.DB_PATH || './huduma.db',
      };
    }
  }

  if (category === 'push') {
    const publicKey = effective.VAPID_PUBLIC_KEY || '';
    const privateKey = effective.VAPID_PRIVATE_KEY || '';
    const subject = effective.VAPID_SUBJECT || 'mailto:support@hudumakenya.go.ke';
    if (!publicKey || !privateKey) {
      return {
        ok: false,
        category,
        summary: 'Missing VAPID keys',
        detail: 'Provide both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY to enable Web Push notifications.',
        latencyMs: Date.now() - startedAt,
        checkedTarget: subject,
      };
    }
    try {
      // Validate keypair syntax and length without mutating global webpush credentials.
      const testSubject = subject.trim();
      const pubBuf = Buffer.from(publicKey, 'base64url');
      const privBuf = Buffer.from(privateKey, 'base64url');
      if (pubBuf.length !== 65 || pubBuf[0] !== 4) {
        throw new Error('VAPID_PUBLIC_KEY must be a 65-byte uncompressed Base64URL P-256 public key.');
      }
      if (privBuf.length !== 32) {
        throw new Error('VAPID_PRIVATE_KEY must be a 32-byte Base64URL P-256 private key.');
      }
      // Exercise web-push validation directly on the provided tuple.
      webpush.generateRequestDetails(
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/validation-check',
          keys: {
            p256dh: crypto.randomBytes(65).toString('base64url'),
            auth: crypto.randomBytes(16).toString('base64url'),
          },
        },
        null,
        {
          vapidDetails: {subject: testSubject, publicKey, privateKey},
        },
      );
      return {
        ok: true,
        category,
        summary: 'VAPID key pair is valid',
        detail: `Confirmed valid P-256 Web Push key pair for subject ${testSubject}.`,
        latencyMs: Date.now() - startedAt,
        checkedTarget: testSubject,
      };
    } catch (err) {
      return {
        ok: false,
        category,
        summary: 'VAPID key validation failed',
        detail: err instanceof Error ? err.message : 'Invalid VAPID key format or contact subject.',
        latencyMs: Date.now() - startedAt,
        checkedTarget: subject,
      };
    }
  }

  if (category === 'security') {
    const warnings: string[] = [];
    if (effective.ENCRYPTION_KEY && effective.ENCRYPTION_KEY.length < 32) {
      warnings.push('ENCRYPTION_KEY is shorter than 32 characters.');
    }
    if (effective.SESSION_SECRET && effective.SESSION_SECRET.length < 32) {
      warnings.push('SESSION_SECRET is shorter than 32 characters.');
    }
    const probe = 'huduma-env-check';
    const roundTrip = decryptText(encryptText(probe));
    if (roundTrip !== probe) {
      return {
        ok: false,
        category,
        summary: 'Encryption round-trip check failed',
        detail: 'Unable to encrypt and decrypt with the currently active encryption key.',
        latencyMs: Date.now() - startedAt,
      };
    }
    if (warnings.length > 0) {
      return {
        ok: false,
        category,
        summary: 'Weak security key warning',
        detail: warnings.join(' '),
        latencyMs: Date.now() - startedAt,
      };
    }
    return {
      ok: true,
      category,
      summary: 'Security keys verified',
      detail: 'Active encryption round-trip succeeded and configured secrets meet length checks.',
      latencyMs: Date.now() - startedAt,
    };
  }

  // Runtime
  const checkedCount = ENVIRONMENT_VARIABLE_DEFINITIONS.filter(
    (def) => !def.canonicalKey && def.category === 'runtime' && Boolean(effective[def.key]),
  ).length;
  return {
    ok: true,
    category,
    summary: 'Runtime settings are valid',
    detail:
      checkedCount > 0
        ? `Validated ${checkedCount} configured runtime setting${checkedCount === 1 ? '' : 's'} with defaults ready for unset values.`
        : 'Using safe server defaults (0.0.0.0:3000, max 5000 WebSocket connections).',
    latencyMs: Date.now() - startedAt,
    checkedTarget: effective.APP_URL || `${effective.HOST || '0.0.0.0'}:${effective.PORT || '3000'}`,
  };
}

/**
 * Returns a strictly masked view of configured environment variables grouped by
 * source (host env, saved runtime store, or database app_config), plus the full
 * catalog of supported variables with defaults for sectioned editing.
 * Plaintext secrets are NEVER returned to the client.
 */
export async function getEnvironmentConfigurationStatus(): Promise<EnvironmentStatusSnapshot> {
  const hostKeys = getInitialHostEnvironmentKeys();
  const saved = readSavedRuntimeEnvironment();
  let cfg: Record<string, string> = {};
  try {
    cfg = await getAppConfigMap();
  } catch {
    cfg = {};
  }

  const variables: EnvironmentVariableStatusItem[] = [];
  const catalog: EnvironmentVariableStatusItem[] = [];
  let savedRuntimeCount = 0;
  let databaseSyncedCount = 0;
  let pendingDatabaseSyncCount = 0;
  let hostEnvCount = 0;

  for (const def of ENVIRONMENT_VARIABLE_DEFINITIONS) {
    // Skip alias definitions so keys are listed once under their canonical name
    if (def.canonicalKey) continue;

    const sources: EnvironmentVariableSource[] = [];
    const hasHost = hostKeys.has(def.key) && Boolean(process.env[def.key]?.trim());
    const hasSaved = Boolean(saved.variables[def.key]?.trim());
    const rawDbVal = def.appConfigKey ? cfg[def.appConfigKey] : undefined;
    const hasDatabase = Boolean(rawDbVal && rawDbVal.trim().length > 0);

    if (hasHost) {
      sources.push('host_env');
      hostEnvCount += 1;
    }
    if (hasSaved) {
      sources.push('saved_runtime');
      savedRuntimeCount += 1;
    }
    if (hasDatabase) {
      sources.push('database');
      databaseSyncedCount += 1;
    }

    const isConfigured = sources.length > 0;
    const syncableToDatabase = Boolean(def.appConfigKey);
    const localRuntimeVal = hasHost
      ? (process.env[def.key] || '').trim()
      : hasSaved
        ? (saved.variables[def.key] || '').trim()
        : '';
    const decryptedDbVal = hasDatabase
      ? readDecryptedAppConfigValue(rawDbVal, def.isSecret)
      : '';
    const needsDatabaseSync = Boolean(
      syncableToDatabase &&
        localRuntimeVal &&
        (!hasDatabase || (decryptedDbVal && localRuntimeVal !== decryptedDbVal)),
    );
    if (needsDatabaseSync) {
      pendingDatabaseSyncCount += 1;
    }

    const activeSource: EnvironmentVariableSource | 'default' = hasHost
      ? 'host_env'
      : hasSaved
        ? 'saved_runtime'
        : hasDatabase
          ? 'database'
          : 'default';

    let maskedValue = '';
    if (isConfigured) {
      if (def.isSecret) {
        maskedValue = '••••••••';
      } else if (hasHost) {
        maskedValue = maskEnvironmentValue(def.key, process.env[def.key] || '');
      } else if (hasSaved) {
        maskedValue = maskEnvironmentValue(def.key, saved.variables[def.key] || '');
      } else if (hasDatabase) {
        maskedValue = maskEnvironmentValue(def.key, rawDbVal || '');
      }
    }

    const item: EnvironmentVariableStatusItem = {
      key: def.key,
      label: def.label,
      category: def.category,
      description: def.description,
      isSecret: def.isSecret,
      isConfigured,
      sources,
      activeSource,
      maskedValue,
      defaultValue: def.defaultValue,
      placeholder: def.placeholder,
      options: def.options,
      syncableToDatabase,
      syncedToDatabase: hasDatabase,
      needsDatabaseSync,
      requiresRestart: Boolean(def.requiresRestart),
      isDatabaseConnection: Boolean(def.isDatabaseConnection),
      removable: hasSaved,
    };

    catalog.push(item);
    if (isConfigured) {
      variables.push(item);
    }
  }

  return {
    totalConfigured: variables.length,
    savedRuntimeCount,
    databaseSyncedCount,
    pendingDatabaseSyncCount,
    hostEnvCount,
    updatedAt: saved.updatedAt || cfg.env_config_updated_at || null,
    storage: getStorageRuntimeStatus(),
    variables,
    catalog,
  };
}
