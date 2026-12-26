import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  getConfiguredSqliteDbPath,
  getResolvedDataDir,
  type DbDriver,
} from '../src/db/driver.ts';
import {
  backupActivePostgresToLocalSqlite,
  createOnlineDatabaseBackup,
  getActiveDbDriver,
} from '../src/db/index.ts';

export const DEFAULT_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const CHECK_POLL_INTERVAL_MS = 60 * 60 * 1000; // Check every hour whether a 24h backup is due
const INITIAL_CHECK_DELAY_MS = 15_000; // Non-blocking check 15s after startup
const DEFAULT_RETENTION_COUNT = 14;

// Strict allowlist for backup filenames to prevent path traversal
const BACKUP_FILENAME_RE = /^huduma-backup-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z-(sqlite|postgres)\.db$/;

export interface BackupSnapshotEntry {
  filename: string;
  driver: DbDriver;
  sizeBytes: number;
  createdAt: string;
  trigger: 'auto' | 'manual' | 'unknown';
}

export interface AutoDbBackupState {
  lastRunAt: string | null;
  lastStatus: 'ok' | 'error' | null;
  lastError: string | null;
  lastFilename: string | null;
  lastSizeBytes: number | null;
  lastDriver: DbDriver | null;
  lastTrigger: 'auto' | 'manual' | null;
  triggers?: Record<string, 'auto' | 'manual'>;
}

export interface AutoDbBackupStatus {
  enabled: boolean;
  intervalHours: number;
  retentionCount: number;
  isRunning: boolean;
  lastRunAt: string | null;
  lastStatus: 'ok' | 'error' | null;
  lastError: string | null;
  lastFilename: string | null;
  lastSizeBytes: number | null;
  lastDriver: DbDriver | null;
  lastTrigger: 'auto' | 'manual' | null;
  nextScheduledAt: string | null;
  totalSizeBytes: number;
  backups: BackupSnapshotEntry[];
}

let initialTimer: NodeJS.Timeout | null = null;
let pollTimer: NodeJS.Timeout | null = null;
let isBackupRunning = false;

export function getBackupIntervalMs(): number {
  const raw = Number(process.env.DB_BACKUP_INTERVAL_HOURS);
  if (Number.isFinite(raw) && raw >= 1 && raw <= 168) {
    return Math.round(raw) * 60 * 60 * 1000;
  }
  return DEFAULT_BACKUP_INTERVAL_MS;
}

export function getBackupRetentionCount(): number {
  const raw = Number(process.env.DB_BACKUP_RETENTION_COUNT);
  if (Number.isFinite(raw) && raw >= 1 && raw <= 90) {
    return Math.round(raw);
  }
  return DEFAULT_RETENTION_COUNT;
}

export function isAutoBackupEnabled(): boolean {
  const raw = (process.env.DB_AUTO_BACKUP || 'true').trim().toLowerCase();
  return raw !== '0' && raw !== 'false' && raw !== 'off' && raw !== 'no';
}

export function getBackupsDirectory(): string {
  return path.resolve(getResolvedDataDir(), 'backups');
}

function getBackupStateFilePath(): string {
  return path.resolve(getBackupsDirectory(), 'backup-state.json');
}

function ensureBackupsDir(): string {
  const dir = getBackupsDirectory();
  fs.mkdirSync(dir, {recursive: true, mode: 0o700});
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    // ignore chmod failures on filesystems that disallow it
  }
  return dir;
}

function resolveBackupFileInsideDir(filename: string): string | null {
  if (typeof filename !== 'string' || !BACKUP_FILENAME_RE.test(filename)) {
    return null;
  }
  const baseDir = getBackupsDirectory();
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

function formatBackupTimestamp(date: Date): string {
  return date.toISOString().replace(/[:.]/g, '-').slice(0, 19) + 'Z';
}

function parseTimestampFromFilename(filename: string): string | null {
  const m = filename.match(
    /^huduma-backup-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z-(sqlite|postgres)\.db$/,
  );
  if (!m) return null;
  return `${m[1]}T${m[2]}:${m[3]}:${m[4]}.000Z`;
}

function parseDriverFromFilename(filename: string): DbDriver {
  return filename.endsWith('-postgres.db') ? 'postgres' : 'sqlite';
}

function readBackupState(): AutoDbBackupState {
  const statePath = getBackupStateFilePath();
  try {
    if (!fs.existsSync(statePath)) {
      return {
        lastRunAt: null,
        lastStatus: null,
        lastError: null,
        lastFilename: null,
        lastSizeBytes: null,
        lastDriver: null,
        lastTrigger: null,
        triggers: {},
      };
    }
    const raw = fs.readFileSync(statePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AutoDbBackupState>;
    return {
      lastRunAt: typeof parsed.lastRunAt === 'string' ? parsed.lastRunAt : null,
      lastStatus: parsed.lastStatus === 'ok' || parsed.lastStatus === 'error' ? parsed.lastStatus : null,
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError : null,
      lastFilename: typeof parsed.lastFilename === 'string' ? parsed.lastFilename : null,
      lastSizeBytes: typeof parsed.lastSizeBytes === 'number' ? parsed.lastSizeBytes : null,
      lastDriver: parsed.lastDriver === 'sqlite' || parsed.lastDriver === 'postgres' ? parsed.lastDriver : null,
      lastTrigger: parsed.lastTrigger === 'auto' || parsed.lastTrigger === 'manual' ? parsed.lastTrigger : null,
      triggers: parsed.triggers && typeof parsed.triggers === 'object' ? parsed.triggers : {},
    };
  } catch {
    return {
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
      lastFilename: null,
      lastSizeBytes: null,
      lastDriver: null,
      lastTrigger: null,
      triggers: {},
    };
  }
}

function writeBackupState(state: AutoDbBackupState): void {
  const dir = ensureBackupsDir();
  const statePath = getBackupStateFilePath();
  const tmpPath = path.resolve(dir, `.backup-state.${crypto.randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), {encoding: 'utf8', mode: 0o600});
    fs.renameSync(tmpPath, statePath);
    try {
      fs.chmodSync(statePath, 0o600);
    } catch {
      // ignore chmod failures
    }
  } finally {
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
    }
  }
}

export function listDatabaseBackups(state?: AutoDbBackupState): BackupSnapshotEntry[] {
  const dir = getBackupsDirectory();
  if (!fs.existsSync(dir)) return [];
  const triggers = state?.triggers ?? readBackupState().triggers ?? {};
  const entries: BackupSnapshotEntry[] = [];

  for (const name of fs.readdirSync(dir)) {
    const resolved = resolveBackupFileInsideDir(name);
    if (!resolved) continue;
    try {
      const stat = fs.statSync(resolved);
      if (!stat.isFile()) continue;
      const createdAt = parseTimestampFromFilename(name) || stat.mtime.toISOString();
      entries.push({
        filename: name,
        driver: parseDriverFromFilename(name),
        sizeBytes: stat.size,
        createdAt,
        trigger: triggers[name] || 'unknown',
      });
    } catch {
      // skip unreadable file
    }
  }

  entries.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return entries;
}

function pruneOldBackups(retentionCount: number, triggers: Record<string, 'auto' | 'manual'>): void {
  const dir = getBackupsDirectory();
  if (!fs.existsSync(dir)) return;

  const files: Array<{name: string; resolved: string; sortMs: number}> = [];
  for (const name of fs.readdirSync(dir)) {
    const resolved = resolveBackupFileInsideDir(name);
    if (!resolved) continue;
    try {
      const stat = fs.statSync(resolved);
      if (!stat.isFile()) continue;
      const parsedTs = parseTimestampFromFilename(name);
      files.push({
        name,
        resolved,
        sortMs: parsedTs ? Date.parse(parsedTs) : stat.mtimeMs,
      });
    } catch {
      // ignore
    }
  }

  files.sort((a, b) => b.sortMs - a.sortMs);
  for (const stale of files.slice(retentionCount)) {
    try {
      fs.unlinkSync(stale.resolved);
      delete triggers[stale.name];
    } catch {
      // ignore unlink failures
    }
  }
}

export function getAutoDbBackupStatus(): AutoDbBackupStatus {
  const enabled = isAutoBackupEnabled();
  const intervalMs = getBackupIntervalMs();
  const intervalHours = Math.round(intervalMs / (60 * 60 * 1000));
  const retentionCount = getBackupRetentionCount();
  const state = readBackupState();
  const backups = listDatabaseBackups(state);
  const newestBackup = backups[0] ?? null;

  const effectiveLastRunAt = state.lastRunAt || newestBackup?.createdAt || null;
  let nextScheduledAt: string | null = null;
  if (enabled) {
    if (effectiveLastRunAt) {
      const nextMs = Date.parse(effectiveLastRunAt) + intervalMs;
      nextScheduledAt = new Date(Math.max(nextMs, Date.now() + 60_000)).toISOString();
    } else {
      nextScheduledAt = new Date(Date.now() + INITIAL_CHECK_DELAY_MS).toISOString();
    }
  }

  const totalSizeBytes = backups.reduce((sum, entry) => sum + entry.sizeBytes, 0);

  return {
    enabled,
    intervalHours,
    retentionCount,
    isRunning: isBackupRunning,
    lastRunAt: state.lastRunAt || newestBackup?.createdAt || null,
    lastStatus: state.lastStatus || (newestBackup ? 'ok' : null),
    lastError: state.lastError,
    lastFilename: state.lastFilename || newestBackup?.filename || null,
    lastSizeBytes: state.lastSizeBytes ?? newestBackup?.sizeBytes ?? null,
    lastDriver: state.lastDriver || newestBackup?.driver || null,
    lastTrigger: state.lastTrigger,
    nextScheduledAt,
    totalSizeBytes,
    backups,
  };
}

export async function runDatabaseBackupSnapshot(
  trigger: 'auto' | 'manual',
): Promise<{
  entry: BackupSnapshotEntry;
  status: AutoDbBackupStatus;
}> {
  if (isBackupRunning) {
    throw new Error('A database backup is already in progress. Try again in a moment.');
  }

  isBackupRunning = true;
  const startedAt = new Date();
  const driver = getActiveDbDriver();
  const backupsDir = ensureBackupsDir();
  const stamp = formatBackupTimestamp(startedAt);
  const filename = `huduma-backup-${stamp}-${driver}.db`;
  const finalPath = resolveBackupFileInsideDir(filename);
  if (!finalPath) {
    isBackupRunning = false;
    throw new Error('Could not generate a valid backup filename.');
  }
  const tmpPath = path.resolve(backupsDir, `.${filename}.${crypto.randomUUID()}.tmp`);

  try {
    let sizeBytes = 0;

    if (driver === 'postgres') {
      await backupActivePostgresToLocalSqlite();
      const sqlitePath = getConfiguredSqliteDbPath();
      if (!fs.existsSync(sqlitePath)) {
        throw new Error('PostgreSQL snapshot file was not produced.');
      }
      fs.copyFileSync(sqlitePath, tmpPath);
      fs.renameSync(tmpPath, finalPath);
      try {
        fs.chmodSync(finalPath, 0o600);
      } catch {
        // ignore chmod failures
      }
      sizeBytes = fs.statSync(finalPath).size;
    } else {
      const result = await createOnlineDatabaseBackup(tmpPath);
      if (!result.backupPath || !fs.existsSync(result.backupPath)) {
        throw new Error('SQLite online backup did not produce a snapshot file.');
      }
      fs.renameSync(tmpPath, finalPath);
      try {
        fs.chmodSync(finalPath, 0o600);
      } catch {
        // ignore chmod failures
      }
      sizeBytes = fs.statSync(finalPath).size;
    }

    const prevState = readBackupState();
    const nextTriggers: Record<string, 'auto' | 'manual'> = {
      ...(prevState.triggers || {}),
      [filename]: trigger,
    };

    pruneOldBackups(getBackupRetentionCount(), nextTriggers);

    const finishedIso = new Date().toISOString();
    writeBackupState({
      lastRunAt: finishedIso,
      lastStatus: 'ok',
      lastError: null,
      lastFilename: filename,
      lastSizeBytes: sizeBytes,
      lastDriver: driver,
      lastTrigger: trigger,
      triggers: nextTriggers,
    });

    const entry: BackupSnapshotEntry = {
      filename,
      driver,
      sizeBytes,
      createdAt: parseTimestampFromFilename(filename) || finishedIso,
      trigger,
    };

    return {entry, status: getAutoDbBackupStatus()};
  } catch (err) {
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
    }
    const message = err instanceof Error ? err.message : 'Database backup failed.';
    const prevState = readBackupState();
    writeBackupState({
      ...prevState,
      lastRunAt: new Date().toISOString(),
      lastStatus: 'error',
      lastError: message.slice(0, 500),
      lastDriver: driver,
      lastTrigger: trigger,
    });
    throw err;
  } finally {
    isBackupRunning = false;
  }
}

export async function runAutoBackupIfDue(): Promise<boolean> {
  if (!isAutoBackupEnabled() || isBackupRunning) return false;

  const intervalMs = getBackupIntervalMs();
  const state = readBackupState();
  const backups = listDatabaseBackups(state);
  const newestBackup = backups[0] ?? null;
  const lastReferenceIso =
    (state.lastStatus === 'ok' ? state.lastRunAt : null) || newestBackup?.createdAt || null;

  if (lastReferenceIso) {
    const elapsedMs = Date.now() - Date.parse(lastReferenceIso);
    if (Number.isFinite(elapsedMs) && elapsedMs < intervalMs) {
      return false;
    }
  }

  // If the last *failed* attempt happened less than 15 minutes ago, wait to avoid tight error loops
  if (state.lastStatus === 'error' && state.lastRunAt) {
    const sinceErrMs = Date.now() - Date.parse(state.lastRunAt);
    if (Number.isFinite(sinceErrMs) && sinceErrMs < 15 * 60 * 1000) {
      return false;
    }
  }

  try {
    const {entry} = await runDatabaseBackupSnapshot('auto');
    console.log(
      `Automatic DB backup completed (${entry.driver}): ${entry.filename} (${entry.sizeBytes} bytes)`,
    );
    return true;
  } catch (err) {
    console.warn(
      'Automatic DB backup failed:',
      err instanceof Error ? err.message : err,
    );
    return false;
  }
}

export function getValidatedBackupFilePath(filename: string): string | null {
  const resolved = resolveBackupFileInsideDir(filename);
  if (!resolved) return null;
  try {
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) return null;
    return resolved;
  } catch {
    return null;
  }
}

export function deleteDatabaseBackup(filename: string): boolean {
  const resolved = getValidatedBackupFilePath(filename);
  if (!resolved) return false;
  fs.unlinkSync(resolved);

  const state = readBackupState();
  const nextTriggers = {...(state.triggers || {})};
  delete nextTriggers[filename];
  writeBackupState({
    ...state,
    triggers: nextTriggers,
  });
  return true;
}

export function startAutoDbBackupScheduler(): void {
  if (pollTimer || initialTimer) return;
  if (!isAutoBackupEnabled()) return;

  initialTimer = setTimeout(() => {
    initialTimer = null;
    void runAutoBackupIfDue();
  }, INITIAL_CHECK_DELAY_MS);
  initialTimer.unref?.();

  pollTimer = setInterval(() => {
    void runAutoBackupIfDue();
  }, CHECK_POLL_INTERVAL_MS);
  pollTimer.unref?.();
}

export function stopAutoDbBackupScheduler(): void {
  if (initialTimer) {
    clearTimeout(initialTimer);
    initialTimer = null;
  }
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}
