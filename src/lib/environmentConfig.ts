export type EnvironmentVariableCategory =
  | 'database'
  | 'storage'
  | 'email'
  | 'push'
  | 'security'
  | 'runtime';

export type EnvironmentSslMode = 'auto' | 'require' | 'no-verify' | 'disable';

export type EnvironmentVariableSource = 'host_env' | 'saved_runtime' | 'database';

export interface EnvironmentVariableDefinition {
  key: string;
  label: string;
  category: EnvironmentVariableCategory;
  description: string;
  isSecret: boolean;
  /** Database app_config key used for portable DB-backed configuration when applicable. */
  appConfigKey?: string;
  /** Whether changing this value after startup requires a process restart to take full effect. */
  requiresRestart?: boolean;
  /** Whether this variable configures database connectivity (cutover handled explicitly on Admin Console). */
  isDatabaseConnection?: boolean;
  /** Allowed canonical alias mapping (for example POSTGRES_URL -> DATABASE_URL). */
  canonicalKey?: string;
  /** Accurate runtime default value used when unset. */
  defaultValue?: string;
  /** Helpful placeholder hint for editing inputs. */
  placeholder?: string;
  /** Fixed selectable options for enum or boolean variables. */
  options?: readonly string[];
}

export const ENVIRONMENT_CATEGORY_ORDER: readonly EnvironmentVariableCategory[] = [
  'database',
  'storage',
  'email',
  'push',
  'security',
  'runtime',
];

export const ENVIRONMENT_CATEGORY_LABELS: Record<EnvironmentVariableCategory, string> = {
  database: 'Database',
  storage: 'Object storage',
  email: 'Email (SMTP)',
  push: 'Web Push (VAPID)',
  security: 'Security keys',
  runtime: 'Server runtime',
};

export const ENVIRONMENT_CATEGORY_DESCRIPTIONS: Record<EnvironmentVariableCategory, string> = {
  database: 'Connection credentials, TLS mode, and PostgreSQL pool tuning.',
  storage: 'Local encrypted disk directories and S3-compatible object storage.',
  email: 'Outgoing SMTP mail server for verification codes and alerts.',
  push: 'VAPID keys and contact subject for browser Web Push notifications.',
  security: 'Encryption master key, session signing secret, and setup passcode.',
  runtime: 'Public URL, bind host/port, WebSocket limits, and host allowlist.',
};

export const ENVIRONMENT_VARIABLE_DEFINITIONS: readonly EnvironmentVariableDefinition[] = [
  // Database
  {
    key: 'DATABASE_URL',
    label: 'PostgreSQL connection URL',
    category: 'database',
    description: 'Primary PostgreSQL connection string.',
    isSecret: true,
    isDatabaseConnection: true,
    placeholder: 'postgresql://user:password@host:5432/huduma_hub?sslmode=require',
  },
  {
    key: 'POSTGRES_URL',
    label: 'PostgreSQL connection URL (alias)',
    category: 'database',
    description: 'Alias normalized to DATABASE_URL.',
    isSecret: true,
    isDatabaseConnection: true,
    canonicalKey: 'DATABASE_URL',
  },
  {
    key: 'DB_DRIVER',
    label: 'Database engine',
    category: 'database',
    description: 'Selects auto, sqlite, or postgres.',
    isSecret: false,
    isDatabaseConnection: true,
    defaultValue: 'auto',
    options: ['auto', 'sqlite', 'postgres'],
  },
  {
    key: 'DB_CLIENT',
    label: 'Database engine (alias)',
    category: 'database',
    description: 'Alias normalized to DB_DRIVER.',
    isSecret: false,
    isDatabaseConnection: true,
    canonicalKey: 'DB_DRIVER',
  },
  {
    key: 'DB_PATH',
    label: 'SQLite file path',
    category: 'database',
    description: 'Custom path for local SQLite storage.',
    isSecret: false,
    isDatabaseConnection: true,
    requiresRestart: true,
    defaultValue: './huduma.db',
    placeholder: './huduma.db',
  },
  {
    key: 'PGHOST',
    label: 'PostgreSQL host',
    category: 'database',
    description: 'PostgreSQL server hostname.',
    isSecret: false,
    isDatabaseConnection: true,
    placeholder: 'db.example.com',
  },
  {
    key: 'PGPORT',
    label: 'PostgreSQL port',
    category: 'database',
    description: 'PostgreSQL server port (default 5432).',
    isSecret: false,
    isDatabaseConnection: true,
    defaultValue: '5432',
    placeholder: '5432',
  },
  {
    key: 'PGUSER',
    label: 'PostgreSQL username',
    category: 'database',
    description: 'Database user account.',
    isSecret: false,
    isDatabaseConnection: true,
    placeholder: 'huduma_user',
  },
  {
    key: 'PGPASSWORD',
    label: 'PostgreSQL password',
    category: 'database',
    description: 'Database user password.',
    isSecret: true,
    isDatabaseConnection: true,
  },
  {
    key: 'PGDATABASE',
    label: 'PostgreSQL database name',
    category: 'database',
    description: 'Target database name.',
    isSecret: false,
    isDatabaseConnection: true,
    placeholder: 'huduma_hub',
  },
  {
    key: 'PGSSL',
    label: 'PostgreSQL TLS mode',
    category: 'database',
    description: 'TLS setting (auto, require, no-verify, disable).',
    isSecret: false,
    isDatabaseConnection: true,
    defaultValue: 'auto',
    options: ['auto', 'require', 'no-verify', 'disable'],
  },
  {
    key: 'PGSSL_REJECT_UNAUTHORIZED',
    label: 'Verify TLS certificate',
    category: 'database',
    description: 'Set to false to allow self-signed certificates.',
    isSecret: false,
    isDatabaseConnection: true,
    defaultValue: 'true',
    options: ['true', 'false'],
  },
  {
    key: 'PG_POOL_MAX',
    label: 'Pool max connections',
    category: 'database',
    description: 'Maximum PostgreSQL pool size (2–100).',
    isSecret: false,
    defaultValue: '25',
    placeholder: '25',
  },
  {
    key: 'PG_POOL_MIN',
    label: 'Pool min connections',
    category: 'database',
    description: 'Minimum idle PostgreSQL connections.',
    isSecret: false,
    defaultValue: '2',
    placeholder: '2',
  },
  {
    key: 'PG_IDLE_TIMEOUT_MS',
    label: 'Pool idle timeout (ms)',
    category: 'database',
    description: 'Milliseconds before idle clients close.',
    isSecret: false,
    defaultValue: '30000',
    placeholder: '30000',
  },
  {
    key: 'PG_CONNECTION_TIMEOUT_MS',
    label: 'Pool connection timeout (ms)',
    category: 'database',
    description: 'Milliseconds to wait for a connection.',
    isSecret: false,
    defaultValue: '12000',
    placeholder: '12000',
  },
  {
    key: 'PG_STATEMENT_TIMEOUT_MS',
    label: 'Query statement timeout (ms)',
    category: 'database',
    description: 'Maximum SQL query runtime in milliseconds.',
    isSecret: false,
    defaultValue: '30000',
    placeholder: '30000',
  },
  {
    key: 'SQL_HOST',
    label: 'SQL host (alias)',
    category: 'database',
    description: 'Alias normalized to PGHOST.',
    isSecret: false,
    isDatabaseConnection: true,
    canonicalKey: 'PGHOST',
  },
  {
    key: 'SQL_USER',
    label: 'SQL username (alias)',
    category: 'database',
    description: 'Alias normalized to PGUSER.',
    isSecret: false,
    isDatabaseConnection: true,
    canonicalKey: 'PGUSER',
  },
  {
    key: 'SQL_PASSWORD',
    label: 'SQL password (alias)',
    category: 'database',
    description: 'Alias normalized to PGPASSWORD.',
    isSecret: true,
    isDatabaseConnection: true,
    canonicalKey: 'PGPASSWORD',
  },
  {
    key: 'SQL_DB_NAME',
    label: 'SQL database name (alias)',
    category: 'database',
    description: 'Alias normalized to PGDATABASE.',
    isSecret: false,
    isDatabaseConnection: true,
    canonicalKey: 'PGDATABASE',
  },

  // Object storage & filesystem paths
  {
    key: 'STORAGE_DRIVER',
    label: 'Storage driver',
    category: 'storage',
    description: 'Selects auto, local, or s3.',
    isSecret: false,
    appConfigKey: 'storage_driver',
    defaultValue: 'auto',
    options: ['auto', 'local', 's3'],
  },
  {
    key: 'DATA_DIR',
    label: 'Data directory',
    category: 'storage',
    description: 'Directory for local runtime files and database.',
    isSecret: false,
    requiresRestart: true,
    defaultValue: '.',
    placeholder: './data',
  },
  {
    key: 'UPLOADS_DIR',
    label: 'Uploads directory',
    category: 'storage',
    description: 'Directory for local encrypted media uploads.',
    isSecret: false,
    requiresRestart: true,
    defaultValue: './uploads',
    placeholder: './uploads',
  },
  {
    key: 'S3_BUCKET',
    label: 'S3 bucket name',
    category: 'storage',
    description: 'Bucket name for S3-compatible object storage.',
    isSecret: false,
    appConfigKey: 's3_bucket',
    placeholder: 'huduma-media',
  },
  {
    key: 'S3_REGION',
    label: 'S3 region',
    category: 'storage',
    description: 'Region code (e.g. us-east-1, eu-central-1, auto).',
    isSecret: false,
    appConfigKey: 's3_region',
    defaultValue: 'us-east-1',
    placeholder: 'us-east-1',
  },
  {
    key: 'S3_ENDPOINT',
    label: 'S3 endpoint URL',
    category: 'storage',
    description: 'Custom endpoint for MinIO, R2, Spaces, or Wasabi.',
    isSecret: false,
    appConfigKey: 's3_endpoint',
    placeholder: 'https://s3.amazonaws.com',
  },
  {
    key: 'S3_ACCESS_KEY_ID',
    label: 'S3 access key ID',
    category: 'storage',
    description: 'Access key for object storage authentication.',
    isSecret: true,
    appConfigKey: 's3_access_key_id',
  },
  {
    key: 'S3_SECRET_ACCESS_KEY',
    label: 'S3 secret access key',
    category: 'storage',
    description: 'Secret key for object storage authentication.',
    isSecret: true,
    appConfigKey: 's3_secret_access_key',
  },
  {
    key: 'S3_FORCE_PATH_STYLE',
    label: 'S3 force path style',
    category: 'storage',
    description: 'Use path-style bucket URLs (auto-enabled for custom endpoints).',
    isSecret: false,
    appConfigKey: 's3_force_path_style',
    defaultValue: 'false',
    options: ['false', 'true'],
  },
  {
    key: 'S3_KEY_PREFIX',
    label: 'S3 key prefix',
    category: 'storage',
    description: 'Folder prefix inside the bucket (default huduma).',
    isSecret: false,
    appConfigKey: 's3_key_prefix',
    defaultValue: 'huduma',
    placeholder: 'huduma',
  },

  // Email (SMTP)
  {
    key: 'SMTP_HOST',
    label: 'SMTP host',
    category: 'email',
    description: 'Outgoing mail server hostname.',
    isSecret: false,
    appConfigKey: 'smtp_host',
    placeholder: 'smtp.gmail.com',
  },
  {
    key: 'SMTP_PORT',
    label: 'SMTP port',
    category: 'email',
    description: 'Outgoing mail server port (587 STARTTLS or 465 SSL).',
    isSecret: false,
    appConfigKey: 'smtp_port',
    defaultValue: '587',
    placeholder: '587',
  },
  {
    key: 'SMTP_USER',
    label: 'SMTP username',
    category: 'email',
    description: 'SMTP login username.',
    isSecret: false,
    appConfigKey: 'smtp_user',
    placeholder: 'noreply@example.com',
  },
  {
    key: 'SMTP_PASS',
    label: 'SMTP password',
    category: 'email',
    description: 'SMTP password or app-specific password.',
    isSecret: true,
    appConfigKey: 'smtp_pass',
  },
  {
    key: 'SMTP_FROM',
    label: 'SMTP sender address',
    category: 'email',
    description: 'Default From header for outbound emails.',
    isSecret: false,
    appConfigKey: 'smtp_from',
    placeholder: 'Huduma Guide <noreply@example.com>',
  },

  // Web Push (VAPID)
  {
    key: 'VAPID_PUBLIC_KEY',
    label: 'VAPID public key',
    category: 'push',
    description: 'Public key shared with browsers for Web Push.',
    isSecret: false,
    appConfigKey: 'vapid_public_key',
    placeholder: 'Base64URL encoded public key',
  },
  {
    key: 'VAPID_PRIVATE_KEY',
    label: 'VAPID private key',
    category: 'push',
    description: 'Private signing key for Web Push delivery.',
    isSecret: true,
    appConfigKey: 'vapid_private_key',
  },
  {
    key: 'VAPID_SUBJECT',
    label: 'VAPID contact subject',
    category: 'push',
    description: 'mailto: email or https:// URL identifying the sender.',
    isSecret: false,
    appConfigKey: 'vapid_subject',
    placeholder: 'mailto:support@hudumakenya.go.ke',
  },

  // Security keys
  {
    key: 'ENCRYPTION_KEY',
    label: 'At-rest encryption key',
    category: 'security',
    description: 'Master secret used to encrypt messages, files, and credentials.',
    isSecret: true,
  },
  {
    key: 'SESSION_SECRET',
    label: 'Session signing secret',
    category: 'security',
    description: 'Secret key used to sign session tokens.',
    isSecret: true,
  },
  {
    key: 'ADMIN_PASSCODE',
    label: 'Setup passcode',
    category: 'security',
    description: 'Optional passcode gating first-run server setup.',
    isSecret: true,
  },

  // Runtime
  {
    key: 'APP_URL',
    label: 'Public application URL',
    category: 'runtime',
    description: 'Canonical base URL for links and SEO metadata.',
    isSecret: false,
    appConfigKey: 'app_url',
    placeholder: 'https://huduma.example.com',
  },
  {
    key: 'MAX_WS_CONNECTIONS',
    label: 'Max WebSocket connections',
    category: 'runtime',
    description: 'Upper limit for simultaneous live socket clients (min 100).',
    isSecret: false,
    appConfigKey: 'max_ws_connections',
    defaultValue: '5000',
    placeholder: '5000',
  },
  {
    key: 'HOST',
    label: 'Server bind host',
    category: 'runtime',
    description: 'Bind interface (default 0.0.0.0).',
    isSecret: false,
    requiresRestart: true,
    defaultValue: '0.0.0.0',
    placeholder: '0.0.0.0',
  },
  {
    key: 'PORT',
    label: 'Server port',
    category: 'runtime',
    description: 'HTTP listener port (default 3000).',
    isSecret: false,
    requiresRestart: true,
    defaultValue: '3000',
    placeholder: '3000',
  },
  {
    key: 'NG_ALLOWED_HOSTS',
    label: 'Allowed hosts',
    category: 'runtime',
    description: 'Comma-separated host allowlist override.',
    isSecret: false,
    placeholder: 'huduma.example.com,localhost',
  },
  {
    key: 'VITE_API_BASE_URL',
    label: 'Client API base URL',
    category: 'runtime',
    description: 'Optional API origin override (applied on frontend build).',
    isSecret: false,
    requiresRestart: true,
    placeholder: 'https://api.example.com',
  },
];

export const ENVIRONMENT_DEFINITION_MAP = new Map<string, EnvironmentVariableDefinition>(
  ENVIRONMENT_VARIABLE_DEFINITIONS.map((def) => [def.key, def]),
);

export const RECOGNIZED_ENVIRONMENT_KEYS = new Set<string>(
  ENVIRONMENT_VARIABLE_DEFINITIONS.map((def) => def.key),
);

export interface ParsedEnvironmentEntry {
  key: string;
  rawKey: string;
  value: string;
  label: string;
  category: EnvironmentVariableCategory;
  isSecret: boolean;
  syncToDatabase: boolean;
  isDatabaseConnection: boolean;
  requiresRestart: boolean;
  maskedValue: string;
}

export interface EnvironmentParseResult {
  entries: ParsedEnvironmentEntry[];
  values: Record<string, string>;
  ignoredKeys: string[];
  invalidLines: number[];
  detectedDatabaseUrl: string | null;
  detectedSslMode: EnvironmentSslMode;
}

export interface EnvironmentVariableStatusItem {
  key: string;
  label: string;
  category: EnvironmentVariableCategory;
  description: string;
  isSecret: boolean;
  isConfigured: boolean;
  sources: EnvironmentVariableSource[];
  activeSource: EnvironmentVariableSource | 'default';
  maskedValue: string;
  defaultValue?: string;
  placeholder?: string;
  options?: readonly string[];
  syncableToDatabase: boolean;
  syncedToDatabase: boolean;
  needsDatabaseSync?: boolean;
  requiresRestart: boolean;
  isDatabaseConnection: boolean;
  removable: boolean;
}

export interface StorageRuntimeStatus {
  driver: 'local' | 's3';
  bucket: string | null;
  region: string | null;
  endpoint: string | null;
  prefix: string | null;
  forcePathStyle: boolean;
  hasCredentials: boolean;
}

export interface EnvironmentSectionTestResult {
  ok: boolean;
  category: EnvironmentVariableCategory;
  summary: string;
  detail: string;
  latencyMs: number;
  checkedTarget?: string | null;
}

export interface EnvironmentStatusSnapshot {
  totalConfigured: number;
  savedRuntimeCount: number;
  databaseSyncedCount: number;
  pendingDatabaseSyncCount: number;
  hostEnvCount: number;
  updatedAt: string | null;
  storage: StorageRuntimeStatus;
  variables: EnvironmentVariableStatusItem[];
  catalog: EnvironmentVariableStatusItem[];
}

export interface EnvironmentApplyResult {
  ok: boolean;
  appliedKeys: string[];
  skippedKeys: string[];
  invalidLines: number[];
  syncedDatabaseKeys: string[];
  requiresRestartKeys: string[];
  warnings: string[];
  detectedDatabaseUrl: string | null;
  detectedSslMode: EnvironmentSslMode;
  databaseConnected: boolean;
  databaseCreated?: boolean;
  hasExistingAdmin?: boolean;
  databaseTarget?: {
    host: string;
    port: number;
    database: string;
    sslMode: EnvironmentSslMode;
  } | null;
  migrationsTotal?: number;
  storage: StorageRuntimeStatus;
}

function unescapeDoubleQuotedValue(input: string): string {
  return input
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function stripInlineComment(unquoted: string): string {
  let inSpace = false;
  for (let i = 0; i < unquoted.length; i += 1) {
    const ch = unquoted[i];
    if (ch === '#' && inSpace) {
      return unquoted.slice(0, i).trim();
    }
    inSpace = ch === ' ' || ch === '\t';
  }
  return unquoted.trim();
}

export function maskEnvironmentValue(key: string, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (key === 'DATABASE_URL' || key === 'POSTGRES_URL') {
    try {
      const parsed = new URL(trimmed);
      const protocol = parsed.protocol || 'postgresql:';
      const host = parsed.hostname || 'host';
      const port = parsed.port ? `:${parsed.port}` : '';
      const pathname = parsed.pathname || '';
      return `${protocol}//••••@${host}${port}${pathname}`;
    } catch {
      return '••••••••';
    }
  }
  const def = ENVIRONMENT_DEFINITION_MAP.get(key);
  if (def?.isSecret) {
    return trimmed.length > 0 ? '••••••••' : '';
  }
  if (trimmed.length > 48) {
    return `${trimmed.slice(0, 28)}…${trimmed.slice(-12)}`;
  }
  return trimmed;
}

export function inferSslModeFromVariables(
  variables: Record<string, string>,
): EnvironmentSslMode {
  const rawSsl = (variables.PGSSL || '').trim().toLowerCase();
  const rejectUnauthorized = (variables.PGSSL_REJECT_UNAUTHORIZED || '').trim().toLowerCase();
  if (rawSsl === 'no-verify') return 'no-verify';
  if (rawSsl === 'true' || rawSsl === 'require' || rawSsl === '1') {
    return rejectUnauthorized === 'false' || rejectUnauthorized === '0' ? 'no-verify' : 'require';
  }
  if (rawSsl === 'false' || rawSsl === 'disable' || rawSsl === '0') {
    return 'disable';
  }
  const explicitUrl = (variables.DATABASE_URL || variables.POSTGRES_URL || '').trim();
  if (explicitUrl) {
    try {
      const parsed = new URL(explicitUrl);
      const urlSslMode = (parsed.searchParams.get('sslmode') || '').trim().toLowerCase();
      if (urlSslMode === 'disable') return 'disable';
      if (urlSslMode === 'no-verify') return 'no-verify';
      if (urlSslMode === 'require' || urlSslMode === 'verify-ca' || urlSslMode === 'verify-full') {
        return rejectUnauthorized === 'false' || rejectUnauthorized === '0' ? 'no-verify' : 'require';
      }
    } catch {
      // ignore invalid URL here; validation handles it separately
    }
  }
  return 'auto';
}

export function buildPostgresUrlFromVariables(variables: Record<string, string>): string | null {
  const explicitUrl = (variables.DATABASE_URL || variables.POSTGRES_URL || '').trim();
  if (explicitUrl && /^postgres(ql)?:\/\//i.test(explicitUrl)) {
    return explicitUrl;
  }
  const host = (variables.PGHOST || variables.SQL_HOST || '').trim();
  const user = (variables.PGUSER || variables.SQL_USER || '').trim();
  const database = (variables.PGDATABASE || variables.SQL_DB_NAME || '').trim();
  if (!host || !user || !database) {
    return null;
  }
  const password = variables.PGPASSWORD ?? variables.SQL_PASSWORD ?? '';
  const port = (variables.PGPORT || '5432').trim() || '5432';
  const encodedUser = encodeURIComponent(user);
  const encodedPass = encodeURIComponent(password);
  const encodedDb = encodeURIComponent(database);
  const auth = password ? `${encodedUser}:${encodedPass}` : encodedUser;
  return `postgresql://${auth}@${host}:${port}/${encodedDb}`;
}

export function parseEnvironmentText(rawText: string): EnvironmentParseResult {
  const valuesByCanonicalKey = new Map<string, {rawKey: string; value: string}>();
  const ignoredSet = new Set<string>();
  const invalidLines: number[] = [];

  if (!rawText || !rawText.trim()) {
    return {
      entries: [],
      values: {},
      ignoredKeys: [],
      invalidLines: [],
      detectedDatabaseUrl: null,
      detectedSslMode: 'auto',
    };
  }

  const lines = rawText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const normalizedLine = trimmed.startsWith('export ')
      ? trimmed.slice('export '.length).trim()
      : trimmed;
    const eqIdx = normalizedLine.indexOf('=');
    if (eqIdx <= 0) {
      invalidLines.push(i + 1);
      continue;
    }

    const rawKey = normalizedLine.slice(0, eqIdx).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(rawKey)) {
      invalidLines.push(i + 1);
      continue;
    }

    let rawValue = normalizedLine.slice(eqIdx + 1).trim();
    if (rawValue.startsWith('"') && rawValue.endsWith('"') && rawValue.length >= 2) {
      rawValue = unescapeDoubleQuotedValue(rawValue.slice(1, -1));
    } else if (rawValue.startsWith("'") && rawValue.endsWith("'") && rawValue.length >= 2) {
      rawValue = rawValue.slice(1, -1);
    } else {
      rawValue = stripInlineComment(rawValue);
    }

    const def = ENVIRONMENT_DEFINITION_MAP.get(rawKey);
    if (!def) {
      ignoredSet.add(rawKey);
      continue;
    }

    // Skip empty assignments so pasting an .env.example template doesn't wipe real values
    if (!rawValue.trim()) {
      continue;
    }

    const canonicalKey = def.canonicalKey || def.key;
    valuesByCanonicalKey.set(canonicalKey, {
      rawKey,
      value: rawValue,
    });
  }

  const values: Record<string, string> = {};
  const entries: ParsedEnvironmentEntry[] = [];

  for (const [canonicalKey, item] of valuesByCanonicalKey.entries()) {
    const def = ENVIRONMENT_DEFINITION_MAP.get(canonicalKey)!;
    values[canonicalKey] = item.value;
    entries.push({
      key: canonicalKey,
      rawKey: item.rawKey,
      value: item.value,
      label: def.label,
      category: def.category,
      isSecret: def.isSecret,
      syncToDatabase: Boolean(def.appConfigKey),
      isDatabaseConnection: Boolean(def.isDatabaseConnection),
      requiresRestart: Boolean(def.requiresRestart),
      maskedValue: maskEnvironmentValue(canonicalKey, item.value),
    });
  }

  const categoryIndex = (category: EnvironmentVariableCategory) =>
    ENVIRONMENT_CATEGORY_ORDER.indexOf(category);
  entries.sort(
    (a, b) =>
      categoryIndex(a.category) - categoryIndex(b.category) || a.key.localeCompare(b.key),
  );

  return {
    entries,
    values,
    ignoredKeys: Array.from(ignoredSet).sort(),
    invalidLines,
    detectedDatabaseUrl: buildPostgresUrlFromVariables(values),
    detectedSslMode: inferSslModeFromVariables(values),
  };
}
