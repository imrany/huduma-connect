import {execFile, type ChildProcess} from 'child_process';
import fs from 'fs';
import fsPromises from 'fs/promises';
import path from 'path';
import zlib from 'zlib';
import {
  activeDbDriver,
  createOnlineDatabaseBackup,
  getAppConfigMap,
  getResolvedSqliteDbPath,
  setAppConfigValue,
} from '../src/db/index.ts';
import {broadcastSystemUpdate} from './ws.ts';

export type UpdateKind = 'major' | 'minor' | 'patch' | 'current' | 'older';

export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'backing_up'
  | 'downloading'
  | 'extracting'
  | 'verifying'
  | 'building'
  | 'swapping'
  | 'restarting'
  | 'stopped'
  | 'failed'
  | 'completed';

export interface ParsedReleaseNotes {
  majorChanges: string[];
  features: string[];
  improvements: string[];
  fixes: string[];
  otherNotes: string[];
  summary: string;
}

export interface ReleaseEntry {
  tagName: string;
  version: string;
  name: string;
  body: string;
  publishedAt: string | null;
  htmlUrl: string;
  prerelease: boolean;
  authorLogin: string | null;
  hasPrebuiltDistAsset: boolean;
  updateKind: UpdateKind;
  isNewer: boolean;
  isCurrent: boolean;
  parsedNotes: ParsedReleaseNotes;
}

export interface UpdateHistoryItem {
  id: string;
  fromVersion: string;
  toVersion: string;
  tagName: string;
  updateKind: UpdateKind;
  status: 'applied' | 'staged_restart_required' | 'stopped' | 'failed';
  backupFileName: string | null;
  actorName: string;
  timestamp: string;
  note: string;
}

export interface UpdaterJobState {
  status: UpdaterStatus;
  stage: string;
  targetTag: string | null;
  targetVersion: string | null;
  progressPercent: number;
  message: string;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  canStop: boolean;
  restartRequired: boolean;
  backupFileName: string | null;
}

export interface RuntimeUpdateCapabilities {
  writableWorkspace: boolean;
  runningInDocker: boolean;
  hasSupervisor: boolean;
  restartMode: 'automatic' | 'manual';
  dbDriver: string;
  nodeVersion: string;
}

export interface PublicReleasesPayload {
  currentVersion: string;
  currentTag: string;
  repository: string | null;
  updatesPaused: boolean;
  autoCheckEnabled: boolean;
  includePrereleases: boolean;
  lastCheckedAt: string | null;
  lastCheckError: string | null;
  latestRelease: ReleaseEntry | null;
  latestMajorRelease: ReleaseEntry | null;
  latestMinorRelease: ReleaseEntry | null;
  latestPatchRelease: ReleaseEntry | null;
  releases: ReleaseEntry[];
  job: {
    status: UpdaterStatus;
    stage: string;
    targetTag: string | null;
    targetVersion: string | null;
    progressPercent: number;
    message: string;
    error: string | null;
    startedAt: string | null;
    finishedAt: string | null;
    canStop: boolean;
    restartRequired: boolean;
  };
}

export interface AdminReleasesPayload extends PublicReleasesPayload {
  hasEnvToken: boolean;
  runtime: RuntimeUpdateCapabilities;
  history: UpdateHistoryItem[];
  backupFileName: string | null;
}

const GITHUB_REPO_PATTERN = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const TAG_NAME_PATTERN = /^[A-Za-z0-9._+-]{1,80}$/;
const ALLOWED_GITHUB_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'codeload.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

const RELEASE_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_TARBALL_BYTES = 180 * 1024 * 1024; // 180 MB compressed limit
const MAX_EXTRACTED_BYTES = 350 * 1024 * 1024; // 350 MB uncompressed limit
const MAX_EXTRACTED_FILES = 15_000;
export const HUDUMA_RESTART_EXIT_CODE = 75;

const PRESERVED_ROOT_ENTRIES = new Set([
  '.env',
  '.env.local',
  '.env.production',
  '.updates',
  '.git',
  'data',
  'uploads',
  'node_modules',
  'huduma.db',
  'huduma.db-wal',
  'huduma.db-shm',
]);

let restartServerHandler: ((exitCode: number) => Promise<void>) | null = null;
let activeAbortController: AbortController | null = null;
let activeChildProcess: ChildProcess | null = null;
let pendingRestartTimer: NodeJS.Timeout | null = null;
let backgroundCheckPromise: Promise<void> | null = null;

let jobState: UpdaterJobState = {
  status: 'idle',
  stage: 'Ready',
  targetTag: null,
  targetVersion: null,
  progressPercent: 0,
  message: 'Ready to check or apply GitHub releases.',
  error: null,
  startedAt: null,
  finishedAt: null,
  canStop: false,
  restartRequired: false,
  backupFileName: null,
};

export function registerUpdaterRestartHandler(handler: (exitCode: number) => Promise<void>): void {
  restartServerHandler = handler;
}

export function getInstalledAppVersion(): string {
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const raw = fs.readFileSync(pkgPath, 'utf8');
    const parsed = JSON.parse(raw) as {version?: unknown};
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      return parsed.version.trim().replace(/^[vV]/, '');
    }
  } catch {
    // fallback if package.json temporarily unavailable
  }
  return '0.1.0';
}

export function normalizeGithubRepoInput(rawInput: string): {valid: boolean; repo: string; error?: string} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {valid: true, repo: ''};
  }
  let candidate = trimmed;
  if (/^https?:\/\//i.test(candidate)) {
    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      return {valid: false, repo: '', error: 'Enter a valid GitHub repository as owner/repo.'};
    }
    if (url.hostname.toLowerCase() !== 'github.com') {
      return {
        valid: false,
        repo: '',
        error: 'Only github.com repositories are supported for releases.',
      };
    }
    const parts = url.pathname.replace(/^\/+|\/+$/g, '').split('/');
    if (parts.length < 2) {
      return {valid: false, repo: '', error: 'Enter a GitHub repository in owner/repo format.'};
    }
    candidate = `${parts[0]}/${parts[1]}`.replace(/\.git$/i, '');
  } else {
    candidate = candidate.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
  }

  if (
    !GITHUB_REPO_PATTERN.test(candidate) ||
    candidate.includes('..') ||
    candidate.split('/').length !== 2
  ) {
    return {
      valid: false,
      repo: '',
      error: 'GitHub repository must be formatted as owner/repo (letters, numbers, ".", "_", "-").',
    };
  }
  return {valid: true, repo: candidate};
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
  normalized: string;
}

export function parseSemver(input: string): ParsedSemver | null {
  const clean = input.trim().replace(/^[vV]/, '');
  const match = clean.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }
  const preRaw = match[4] ? match[4].split('.').filter(Boolean) : [];
  return {
    major,
    minor,
    patch,
    prerelease: preRaw,
    normalized: `${major}.${minor}.${patch}${preRaw.length > 0 ? `-${preRaw.join('.')}` : ''}`,
  };
}

export function compareSemver(a: ParsedSemver, b: ParsedSemver): number {
  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;

  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;

  const maxLen = Math.max(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < maxLen; i += 1) {
    const segA = a.prerelease[i];
    const segB = b.prerelease[i];
    if (segA === undefined) return -1;
    if (segB === undefined) return 1;
    const numA = /^\d+$/.test(segA) ? Number(segA) : null;
    const numB = /^\d+$/.test(segB) ? Number(segB) : null;
    if (numA !== null && numB !== null) {
      if (numA !== numB) return numA > numB ? 1 : -1;
    } else if (numA !== null) {
      return -1;
    } else if (numB !== null) {
      return 1;
    } else if (segA !== segB) {
      return segA > segB ? 1 : -1;
    }
  }
  return 0;
}

export function classifyRelease(tagName: string, currentVersionStr: string): {
  version: string;
  updateKind: UpdateKind;
  isNewer: boolean;
  isCurrent: boolean;
} {
  const current = parseSemver(currentVersionStr);
  const candidate = parseSemver(tagName);
  const cleanVersion = candidate?.normalized || tagName.trim().replace(/^[vV]/, '');

  if (!current || !candidate) {
    const same = cleanVersion.toLowerCase() === currentVersionStr.trim().toLowerCase();
    return {
      version: cleanVersion,
      updateKind: same ? 'current' : 'minor',
      isNewer: !same,
      isCurrent: same,
    };
  }

  const cmp = compareSemver(candidate, current);
  if (cmp === 0) {
    return {version: cleanVersion, updateKind: 'current', isNewer: false, isCurrent: true};
  }
  if (cmp < 0) {
    return {version: cleanVersion, updateKind: 'older', isNewer: false, isCurrent: false};
  }

  let updateKind: UpdateKind = 'patch';
  if (candidate.major > current.major) {
    updateKind = 'major';
  } else if (candidate.minor > current.minor) {
    updateKind = 'minor';
  } else {
    updateKind = 'patch';
  }
  return {version: cleanVersion, updateKind, isNewer: true, isCurrent: false};
}

function cleanBulletText(line: string): string {
  return line
    .replace(/^\s*(?:[-*+•]|\d+[.)])\s+/, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

export function parseReleaseNotes(rawBody: string, updateKind: UpdateKind): ParsedReleaseNotes {
  const majorChanges: string[] = [];
  const features: string[] = [];
  const improvements: string[] = [];
  const fixes: string[] = [];
  const otherNotes: string[] = [];

  type Bucket = 'major' | 'features' | 'improvements' | 'fixes' | 'other';
  let activeBucket: Bucket = updateKind === 'major' ? 'major' : 'features';

  const lines = rawBody.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const headingMatch = line.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      const h = headingMatch[1].toLowerCase();
      if (/breaking|major|migration|upgrade|important|deprecated|removed/.test(h)) {
        activeBucket = 'major';
      } else if (/feature|what'?s new|added|highlight|new\b/.test(h)) {
        activeBucket = 'features';
      } else if (/fix|bug|security|patch|resolved|hotfix/.test(h)) {
        activeBucket = 'fixes';
      } else if (/improve|enhance|change|minor|perf|update|polish|ui/.test(h)) {
        activeBucket = 'improvements';
      } else {
        activeBucket = 'other';
      }
      continue;
    }

    const isList = /^(?:[-*+•]|\d+[.)])\s+/.test(line);
    const cleaned = cleanBulletText(line);
    if (!cleaned || cleaned.startsWith('<!--')) continue;

    let lineBucket: Bucket = activeBucket;
    if (/^(?:breaking|major)\s*[:!-]/i.test(cleaned)) {
      lineBucket = 'major';
    } else if (/^(?:feat|feature|new)\s*[:(]/i.test(cleaned)) {
      lineBucket = 'features';
    } else if (/^(?:fix|bug|security|patch)\s*[:(]/i.test(cleaned)) {
      lineBucket = 'fixes';
    } else if (/^(?:chore|perf|refactor|improve|ui)\s*[:(]/i.test(cleaned)) {
      lineBucket = 'improvements';
    }

    if (!isList && cleaned.length > 260 && otherNotes.length === 0 && features.length === 0) {
      otherNotes.push(cleaned);
      continue;
    }

    const target =
      lineBucket === 'major'
        ? majorChanges
        : lineBucket === 'features'
          ? features
          : lineBucket === 'fixes'
            ? fixes
            : lineBucket === 'improvements'
              ? improvements
              : otherNotes;
    if (target.length < 30) {
      target.push(cleaned);
    }
  }

  const summary =
    majorChanges[0] ||
    features[0] ||
    improvements[0] ||
    fixes[0] ||
    otherNotes[0] ||
    'Maintenance release with platform updates.';

  return {
    majorChanges,
    features,
    improvements,
    fixes,
    otherNotes,
    summary: summary.slice(0, 220),
  };
}

function getUpdatesBaseDir(): string {
  const rawDataDir = process.env.DATA_DIR?.trim();
  const baseDataDir = rawDataDir ? path.resolve(process.cwd(), rawDataDir) : process.cwd();
  return path.resolve(baseDataDir, '.updates');
}

function hasWorkspaceSupervisor(): boolean {
  return Boolean(
    process.env.HUDUMA_SUPERVISED === '1' ||
      process.env.pm_id ||
      process.env.PM2_HOME ||
      process.env.INVOCATION_ID,
  );
}

function isRunningInDocker(): boolean {
  try {
    return fs.existsSync('/.dockerenv');
  } catch {
    return false;
  }
}

function isWorkspaceWritable(): boolean {
  try {
    fs.accessSync(process.cwd(), fs.constants.W_OK);
    const probePath = path.join(process.cwd(), `.huduma-write-probe-${process.pid}`);
    fs.writeFileSync(probePath, 'ok');
    fs.unlinkSync(probePath);
    return true;
  } catch {
    return false;
  }
}

export function getRuntimeCapabilities(): RuntimeUpdateCapabilities {
  const hasSupervisor = hasWorkspaceSupervisor();
  return {
    writableWorkspace: isWorkspaceWritable(),
    runningInDocker: isRunningInDocker(),
    hasSupervisor,
    restartMode: hasSupervisor ? 'automatic' : 'manual',
    dbDriver: activeDbDriver,
    nodeVersion: process.version,
  };
}

function isAllowedGithubUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Blocked non-HTTPS release download URL.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_GITHUB_HOSTS.has(host)) {
    throw new Error(`Blocked untrusted release host: ${host}`);
  }
  return parsed;
}

async function fetchGithubWithSafeRedirects(
  initialUrl: string,
  init: RequestInit & {useAuthToken?: boolean} = {},
): Promise<globalThis.Response> {
  let currentUrl = isAllowedGithubUrl(initialUrl).toString();
  const token = process.env.GITHUB_UPDATE_TOKEN?.trim();

  for (let hop = 0; hop <= 6; hop += 1) {
    const parsed = isAllowedGithubUrl(currentUrl);
    const headers = new Headers(init.headers);
    headers.set('User-Agent', `Huduma-Hub/${getInstalledAppVersion()}`);
    if (
      init.useAuthToken &&
      token &&
      (parsed.hostname === 'api.github.com' || parsed.hostname === 'github.com')
    ) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const res = await fetch(currentUrl, {
      ...init,
      headers,
      redirect: 'manual',
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        throw new Error('GitHub redirect missing Location header.');
      }
      const nextParsed = isAllowedGithubUrl(new URL(location, currentUrl).toString());
      currentUrl = nextParsed.toString();
      continue;
    }
    return res;
  }

  throw new Error('Too many redirects while contacting GitHub Releases.');
}

interface GithubReleaseApiItem {
  tag_name?: string;
  name?: string;
  body?: string;
  draft?: boolean;
  prerelease?: boolean;
  published_at?: string;
  html_url?: string;
  tarball_url?: string;
  author?: {login?: string};
  assets?: Array<{
    name?: string;
    browser_download_url?: string;
    url?: string;
    content_type?: string;
    size?: number;
  }>;
}

function mapGithubRelease(item: GithubReleaseApiItem, currentVersion: string): ReleaseEntry | null {
  const tagName = typeof item.tag_name === 'string' ? item.tag_name.trim() : '';
  if (!tagName || !TAG_NAME_PATTERN.test(tagName) || item.draft) return null;

  const {version, updateKind, isNewer, isCurrent} = classifyRelease(tagName, currentVersion);
  const body = typeof item.body === 'string' ? item.body : '';
  const hasPrebuiltDistAsset = Boolean(
    Array.isArray(item.assets) &&
      item.assets.some(
        (a) =>
          typeof a.name === 'string' &&
          /^(?:huduma[-_]?hub.*|dist.*)\.tar\.gz$/i.test(a.name),
      ),
  );

  return {
    tagName,
    version,
    name: (typeof item.name === 'string' && item.name.trim()) || tagName,
    body,
    publishedAt: typeof item.published_at === 'string' ? item.published_at : null,
    htmlUrl:
      typeof item.html_url === 'string' && item.html_url.startsWith('https://github.com/')
        ? item.html_url
        : '',
    prerelease: Boolean(item.prerelease),
    authorLogin: typeof item.author?.login === 'string' ? item.author.login : null,
    hasPrebuiltDistAsset,
    updateKind,
    isNewer,
    isCurrent,
    parsedNotes: parseReleaseNotes(body, updateKind),
  };
}

function readUpdateHistoryFromConfig(cfg: Record<string, string>): UpdateHistoryItem[] {
  const raw = cfg.updates_history_json;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as UpdateHistoryItem[]).slice(0, 30) : [];
  } catch {
    return [];
  }
}

async function appendUpdateHistory(entry: UpdateHistoryItem): Promise<void> {
  const cfg = await getAppConfigMap();
  const prev = readUpdateHistoryFromConfig(cfg);
  const next = [entry, ...prev].slice(0, 30);
  await setAppConfigValue('updates_history_json', JSON.stringify(next));
}

function readCachedReleasesFromConfig(
  cfg: Record<string, string>,
  currentVersion: string,
  includePrereleases: boolean,
): ReleaseEntry[] {
  const raw = cfg.updates_cache_json;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as GithubReleaseApiItem[])
      .map((item) => mapGithubRelease(item, currentVersion))
      .filter((r): r is ReleaseEntry => Boolean(r))
      .filter((r) => includePrereleases || !r.prerelease);
  } catch {
    return [];
  }
}

export function getResolvedUpdateSettings(cfg: Record<string, string>) {
  const rawRepo = (cfg.github_updates_repo ?? process.env.GITHUB_UPDATES_REPO ?? '').trim();
  const normalized = normalizeGithubRepoInput(rawRepo);
  const repo = normalized.valid && normalized.repo ? normalized.repo : null;
  const updatesPaused = cfg.updates_paused === 'true';
  const autoCheckEnabled = cfg.updates_auto_check !== 'false';
  const includePrereleases = cfg.updates_include_prereleases === 'true';
  const lastCheckedAt = cfg.updates_last_checked_at || null;
  const lastCheckError = cfg.updates_last_error || null;
  return {
    repo,
    updatesPaused,
    autoCheckEnabled,
    includePrereleases,
    lastCheckedAt,
    lastCheckError,
  };
}

function pickLatestByKind(releases: ReleaseEntry[]) {
  const newer = releases.filter((r) => r.isNewer);
  return {
    latestRelease: newer[0] ?? null,
    latestMajorRelease: newer.find((r) => r.updateKind === 'major') ?? null,
    latestMinorRelease: newer.find((r) => r.updateKind === 'minor') ?? null,
    latestPatchRelease: newer.find((r) => r.updateKind === 'patch') ?? null,
  };
}

export async function refreshReleasesFromGithub(options?: {
  repoOverride?: string;
  force?: boolean;
}): Promise<{releases: ReleaseEntry[]; error: string | null}> {
  const cfg = await getAppConfigMap();
  const settings = getResolvedUpdateSettings(cfg);
  const currentVersion = getInstalledAppVersion();

  let targetRepo = settings.repo;
  if (options?.repoOverride) {
    const norm = normalizeGithubRepoInput(options.repoOverride);
    if (!norm.valid || !norm.repo) {
      throw new Error(norm.error || 'Invalid GitHub repository format.');
    }
    targetRepo = norm.repo;
  }

  if (!targetRepo) {
    return {releases: [], error: null};
  }

  const lastCheckedMs = settings.lastCheckedAt ? Date.parse(settings.lastCheckedAt) : 0;
  const cacheFresh =
    !options?.force &&
    Number.isFinite(lastCheckedMs) &&
    Date.now() - lastCheckedMs < RELEASE_CACHE_TTL_MS &&
    Boolean(cfg.updates_cache_json);

  if (cacheFresh) {
    return {
      releases: readCachedReleasesFromConfig(cfg, currentVersion, settings.includePrereleases),
      error: settings.lastCheckError,
    };
  }

  const [owner, repoName] = targetRepo.split('/');
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/releases?per_page=20`;

  try {
    const res = await fetchGithubWithSafeRedirects(apiUrl, {
      useAuthToken: true,
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      let parsedMsg = `GitHub API returned HTTP ${res.status}.`;
      try {
        const jsonErr = JSON.parse(errBody) as {message?: string};
        if (jsonErr.message) parsedMsg = `GitHub Releases: ${jsonErr.message}`;
      } catch {
        // keep status text
      }
      await setAppConfigValue('updates_last_checked_at', new Date().toISOString());
      await setAppConfigValue('updates_last_error', parsedMsg);
      return {
        releases: readCachedReleasesFromConfig(cfg, currentVersion, settings.includePrereleases),
        error: parsedMsg,
      };
    }

    const rawList = (await res.json()) as unknown;
    const list = Array.isArray(rawList) ? (rawList as GithubReleaseApiItem[]) : [];
    const pruned = list
      .filter((r) => r && !r.draft && typeof r.tag_name === 'string')
      .slice(0, 20)
      .map((r) => ({
        tag_name: r.tag_name,
        name: r.name,
        body: r.body,
        draft: false,
        prerelease: Boolean(r.prerelease),
        published_at: r.published_at,
        html_url: r.html_url,
        tarball_url: r.tarball_url,
        author: r.author?.login ? {login: r.author.login} : undefined,
        assets: Array.isArray(r.assets)
          ? r.assets.slice(0, 8).map((a) => ({
              name: a.name,
              browser_download_url: a.browser_download_url,
              content_type: a.content_type,
              size: a.size,
            }))
          : [],
      }));

    const nowIso = new Date().toISOString();
    await setAppConfigValue('updates_cache_json', JSON.stringify(pruned));
    await setAppConfigValue('updates_last_checked_at', nowIso);
    await setAppConfigValue('updates_last_error', '');

    const mapped = pruned
      .map((item) => mapGithubRelease(item, currentVersion))
      .filter((r): r is ReleaseEntry => Boolean(r))
      .filter((r) => settings.includePrereleases || !r.prerelease);

    return {releases: mapped, error: null};
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach GitHub Releases.';
    await setAppConfigValue('updates_last_checked_at', new Date().toISOString());
    await setAppConfigValue('updates_last_error', msg);
    return {
      releases: readCachedReleasesFromConfig(cfg, currentVersion, settings.includePrereleases),
      error: msg,
    };
  }
}

export async function getPublicReleasesPayload(options?: {
  refreshIfStale?: boolean;
}): Promise<PublicReleasesPayload> {
  const cfg = await getAppConfigMap();
  const currentVersion = getInstalledAppVersion();
  const settings = getResolvedUpdateSettings(cfg);

  let releases = readCachedReleasesFromConfig(cfg, currentVersion, settings.includePrereleases);
  let lastCheckError = settings.lastCheckError;

  if (options?.refreshIfStale && settings.repo && !settings.updatesPaused) {
    const lastCheckedMs = settings.lastCheckedAt ? Date.parse(settings.lastCheckedAt) : 0;
    const stale = !Number.isFinite(lastCheckedMs) || Date.now() - lastCheckedMs >= RELEASE_CACHE_TTL_MS;
    if (stale) {
      const refreshed = await refreshReleasesFromGithub({force: false});
      releases = refreshed.releases;
      lastCheckError = refreshed.error;
    }
  }

  const reCfg = await getAppConfigMap();
  const reSettings = getResolvedUpdateSettings(reCfg);
  const picks = pickLatestByKind(releases);

  return {
    currentVersion,
    currentTag: `v${currentVersion}`,
    repository: reSettings.repo,
    updatesPaused: reSettings.updatesPaused,
    autoCheckEnabled: reSettings.autoCheckEnabled,
    includePrereleases: reSettings.includePrereleases,
    lastCheckedAt: reSettings.lastCheckedAt,
    lastCheckError,
    ...picks,
    releases,
    job: {
      status: jobState.status,
      stage: jobState.stage,
      targetTag: jobState.targetTag,
      targetVersion: jobState.targetVersion,
      progressPercent: jobState.progressPercent,
      message: jobState.message,
      error: jobState.error,
      startedAt: jobState.startedAt,
      finishedAt: jobState.finishedAt,
      canStop: jobState.canStop,
      restartRequired: jobState.restartRequired,
    },
  };
}

export async function getAdminReleasesPayload(options?: {
  refreshIfStale?: boolean;
}): Promise<AdminReleasesPayload> {
  const pub = await getPublicReleasesPayload(options);
  const cfg = await getAppConfigMap();
  return {
    ...pub,
    hasEnvToken: Boolean(process.env.GITHUB_UPDATE_TOKEN?.trim()),
    runtime: getRuntimeCapabilities(),
    history: readUpdateHistoryFromConfig(cfg),
    backupFileName: jobState.backupFileName,
  };
}

function updateJobState(patch: Partial<UpdaterJobState>) {
  jobState = {...jobState, ...patch};
  broadcastSystemUpdate({
    status: jobState.status,
    stage: jobState.stage,
    targetVersion: jobState.targetVersion,
    currentVersion: getInstalledAppVersion(),
    progressPercent: jobState.progressPercent,
    message: jobState.message,
    restarting: jobState.status === 'restarting',
  });
}

function isJobBusy(): boolean {
  return (
    jobState.status === 'backing_up' ||
    jobState.status === 'downloading' ||
    jobState.status === 'extracting' ||
    jobState.status === 'verifying' ||
    jobState.status === 'building' ||
    jobState.status === 'swapping' ||
    jobState.status === 'restarting'
  );
}

function parseOctalNumber(buf: Buffer, start: number, length: number): number {
  const slice = buf.subarray(start, start + length).toString('utf8').replace(/\0.*$/, '').trim();
  if (!slice) return 0;
  const parsed = Number.parseInt(slice, 8);
  return Number.isFinite(parsed) ? parsed : 0;
}

function readTarString(buf: Buffer, start: number, length: number): string {
  const raw = buf.subarray(start, start + length);
  const nullIdx = raw.indexOf(0);
  return raw.subarray(0, nullIdx >= 0 ? nullIdx : raw.length).toString('utf8');
}

function parsePaxRecords(data: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  let offset = 0;
  while (offset < data.length) {
    const spaceIdx = data.indexOf(0x20, offset);
    if (spaceIdx <= offset) break;
    const len = Number.parseInt(data.subarray(offset, spaceIdx).toString('utf8'), 10);
    if (!Number.isFinite(len) || len <= 0 || offset + len > data.length) break;
    const line = data.subarray(spaceIdx + 1, offset + len).toString('utf8').replace(/\n$/, '');
    const eqIdx = line.indexOf('=');
    if (eqIdx > 0) {
      out[line.slice(0, eqIdx)] = line.slice(eqIdx + 1);
    }
    offset += len;
  }
  return out;
}

function sanitizeTarRelativePath(rawEntryName: string, stripSingleTopFolder: boolean): string | null {
  let clean = rawEntryName.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  if (!clean || clean === '.' || clean === './') return null;
  if (stripSingleTopFolder) {
    const firstSlash = clean.indexOf('/');
    if (firstSlash === -1) {
      return null;
    }
    clean = clean.slice(firstSlash + 1);
    if (!clean) return null;
  }
  const segments = clean.split('/').filter((s) => s.length > 0 && s !== '.');
  if (segments.length === 0 || segments.some((s) => s === '..')) {
    return null;
  }
  return segments.join('/');
}

async function extractTarGzSafe(params: {
  tarGzBuffer: Buffer;
  destDir: string;
  signal: AbortSignal;
}): Promise<{fileCount: number; totalBytes: number}> {
  const decompressed = await new Promise<Buffer>((resolve, reject) => {
    zlib.gunzip(
      params.tarGzBuffer,
      {maxOutputLength: MAX_EXTRACTED_BYTES},
      (err, out) => {
        if (err) reject(err);
        else resolve(out);
      },
    );
  });

  if (params.signal.aborted) {
    throw new Error('Update stopped by administrator.');
  }

  // First pass: detect if all non-PAX entries share one single wrapper folder (GitHub archive convention)
  const topPrefixes = new Set<string>();
  let scanOffset = 0;
  let paxLongPath: string | null = null;
  let gnuLongName: string | null = null;
  while (scanOffset + 512 <= decompressed.length) {
    const header = decompressed.subarray(scanOffset, scanOffset + 512);
    if (header.every((b) => b === 0)) break;
    const typeflag = String.fromCharCode(header[156] || 0);
    const size = parseOctalNumber(header, 124, 12);
    const nameField = readTarString(header, 0, 100);
    const prefixField = readTarString(header, 345, 155);
    const baseName = prefixField ? `${prefixField}/${nameField}` : nameField;
    const effectiveName = gnuLongName || paxLongPath || baseName;
    const paddedSize = Math.ceil(size / 512) * 512;
    const dataStart = scanOffset + 512;

    if (typeflag === 'g') {
      // global PAX header — skip
    } else if (typeflag === 'x') {
      const pax = parsePaxRecords(decompressed.subarray(dataStart, dataStart + size));
      paxLongPath = pax.path || null;
    } else if (typeflag === 'L') {
      gnuLongName = readTarString(decompressed.subarray(dataStart, dataStart + size), 0, size);
    } else {
      paxLongPath = null;
      gnuLongName = null;
      const normalized = effectiveName.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
      const top = normalized.split('/')[0];
      if (top && top !== '.' && top !== 'pax_global_header') {
        topPrefixes.add(top);
      }
      if (topPrefixes.size > 1) break;
    }
    scanOffset = dataStart + paddedSize;
  }

  const singleTopFolder =
    topPrefixes.size === 1 && !['src', 'server', 'dist', 'public', 'package.json'].some((x) => topPrefixes.has(x));

  await fsPromises.rm(params.destDir, {recursive: true, force: true});
  await fsPromises.mkdir(params.destDir, {recursive: true});

  let offset = 0;
  let fileCount = 0;
  let totalBytes = 0;
  paxLongPath = null;
  gnuLongName = null;

  while (offset + 512 <= decompressed.length) {
    if (params.signal.aborted) {
      throw new Error('Update stopped by administrator.');
    }
    const header = decompressed.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;

    const typeflag = String.fromCharCode(header[156] || 0);
    const mode = parseOctalNumber(header, 100, 8);
    const size = parseOctalNumber(header, 124, 12);
    const nameField = readTarString(header, 0, 100);
    const prefixField = readTarString(header, 345, 155);
    const baseName = prefixField ? `${prefixField}/${nameField}` : nameField;
    const effectiveName = gnuLongName || paxLongPath || baseName;

    const dataStart = offset + 512;
    const paddedSize = Math.ceil(size / 512) * 512;
    if (dataStart + size > decompressed.length) {
      throw new Error('Release archive is truncated or corrupt.');
    }

    if (typeflag === 'g') {
      offset = dataStart + paddedSize;
      continue;
    }
    if (typeflag === 'x') {
      const pax = parsePaxRecords(decompressed.subarray(dataStart, dataStart + size));
      paxLongPath = pax.path || null;
      offset = dataStart + paddedSize;
      continue;
    }
    if (typeflag === 'L') {
      gnuLongName = readTarString(decompressed.subarray(dataStart, dataStart + size), 0, size);
      offset = dataStart + paddedSize;
      continue;
    }

    paxLongPath = null;
    gnuLongName = null;

    // Ignore symlinks, hardlinks, FIFO/device entries for security
    if (typeflag === '0' || typeflag === '\0' || typeflag === '5') {
      const rel = sanitizeTarRelativePath(effectiveName, singleTopFolder);
      if (rel) {
        const resolved = path.resolve(params.destDir, rel);
        if (!resolved.startsWith(params.destDir + path.sep)) {
          throw new Error(`Unsafe path inside release archive rejected: ${rel}`);
        }
        if (typeflag === '5') {
          await fsPromises.mkdir(resolved, {recursive: true});
        } else {
          fileCount += 1;
          totalBytes += size;
          if (fileCount > MAX_EXTRACTED_FILES || totalBytes > MAX_EXTRACTED_BYTES) {
            throw new Error('Release archive exceeds extraction safety limits.');
          }
          await fsPromises.mkdir(path.dirname(resolved), {recursive: true});
          await fsPromises.writeFile(resolved, decompressed.subarray(dataStart, dataStart + size));
          if (mode && (mode & 0o111) !== 0) {
            await fsPromises.chmod(resolved, 0o755).catch(() => {});
          }
        }
      }
    }

    offset = dataStart + paddedSize;
  }

  return {fileCount, totalBytes};
}

function runCommandSafe(
  command: string,
  args: string[],
  cwd: string,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Update stopped by administrator.'));
      return;
    }
    const child = execFile(
      command,
      args,
      {
        cwd,
        env: {
          ...process.env,
          CI: 'true',
        },
        maxBuffer: 10 * 1024 * 1024,
      },
      (err, _stdout, stderr) => {
        activeChildProcess = null;
        if (signal.aborted) {
          reject(new Error('Update stopped by administrator.'));
          return;
        }
        if (err) {
          const detail = (stderr || err.message || 'Command failed').trim().slice(0, 400);
          reject(new Error(detail));
          return;
        }
        resolve();
      },
    );
    activeChildProcess = child;

    const onAbort = () => {
      if (!child.killed) {
        child.kill('SIGTERM');
      }
    };
    signal.addEventListener('abort', onAbort, {once: true});
    child.once('exit', () => signal.removeEventListener('abort', onAbort));
  });
}

function dependenciesEqual(
  a: Record<string, string> | undefined,
  b: Record<string, string> | undefined,
): boolean {
  const keysA = Object.keys(a || {}).sort();
  const keysB = Object.keys(b || {}).sort();
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i += 1) {
    const k = keysA[i];
    if (k !== keysB[i] || a![k] !== b![k]) return false;
  }
  return true;
}

async function copyEntryRecursive(src: string, dest: string): Promise<void> {
  const stat = await fsPromises.lstat(src);
  if (stat.isSymbolicLink()) return;
  if (stat.isDirectory()) {
    await fsPromises.mkdir(dest, {recursive: true});
    const entries = await fsPromises.readdir(src);
    for (const entry of entries) {
      await copyEntryRecursive(path.join(src, entry), path.join(dest, entry));
    }
    return;
  }
  await fsPromises.mkdir(path.dirname(dest), {recursive: true});
  await fsPromises.copyFile(src, dest);
}

async function atomicSwapFromStage(params: {
  stageDir: string;
  rollbackDir: string;
  includeNodeModules: boolean;
}): Promise<void> {
  const rootDir = process.cwd();
  const stageEntries = await fsPromises.readdir(params.stageDir);
  const dbPath = getResolvedSqliteDbPath();
  const dbBaseName = dbPath && path.dirname(dbPath) === rootDir ? path.basename(dbPath) : null;

  const swapTargets = stageEntries.filter((entry) => {
    if (PRESERVED_ROOT_ENTRIES.has(entry) && !(entry === 'node_modules' && params.includeNodeModules)) {
      return false;
    }
    if (dbBaseName && (entry === dbBaseName || entry === `${dbBaseName}-wal` || entry === `${dbBaseName}-shm`)) {
      return false;
    }
    return true;
  });

  await fsPromises.mkdir(params.rollbackDir, {recursive: true});
  const backedUpEntries: string[] = [];

  try {
    // 1. Back up current live entries that will be overwritten
    for (const entry of swapTargets) {
      const livePath = path.join(rootDir, entry);
      if (fs.existsSync(livePath)) {
        const backupDest = path.join(params.rollbackDir, entry);
        await fsPromises.rm(backupDest, {recursive: true, force: true});
        await fsPromises.rename(livePath, backupDest);
        backedUpEntries.push(entry);
      }
    }

    // 2. Copy staged entries into live root
    for (const entry of swapTargets) {
      await copyEntryRecursive(path.join(params.stageDir, entry), path.join(rootDir, entry));
    }
  } catch (swapErr) {
    // Rollback any entries that were moved before failure
    for (const entry of swapTargets) {
      if (fs.existsSync(path.join(rootDir, entry))) {
        await fsPromises.rm(path.join(rootDir, entry), {recursive: true, force: true}).catch(() => {});
      }
    }
    for (const entry of backedUpEntries) {
      const backupDest = path.join(params.rollbackDir, entry);
      if (fs.existsSync(backupDest)) {
        await fsPromises.rename(backupDest, path.join(rootDir, entry)).catch(() => {});
      }
    }
    throw swapErr;
  }
}

export async function stopUpdates(actorName: string): Promise<AdminReleasesPayload> {
  await setAppConfigValue('updates_paused', 'true');
  if (pendingRestartTimer) {
    clearTimeout(pendingRestartTimer);
    pendingRestartTimer = null;
  }
  if (activeAbortController) {
    activeAbortController.abort();
  }
  if (activeChildProcess && !activeChildProcess.killed) {
    try {
      activeChildProcess.kill('SIGTERM');
    } catch {
      // ignore kill error
    }
  }

  const targetTag = jobState.targetTag;
  const targetVersion = jobState.targetVersion;
  const wasBusy = isJobBusy();

  jobState = {
    ...jobState,
    status: 'stopped',
    stage: 'Updates stopped',
    canStop: false,
    restartRequired: false,
    finishedAt: new Date().toISOString(),
    error: null,
    message: wasBusy
      ? `Update to v${targetVersion || targetTag || 'release'} was stopped before touching live services.`
      : 'Automatic update checks and release pulls are paused by the administrator.',
  };

  if (wasBusy && targetTag) {
    await appendUpdateHistory({
      id: `upd-${Date.now()}`,
      fromVersion: getInstalledAppVersion(),
      toVersion: targetVersion || targetTag,
      tagName: targetTag,
      updateKind: 'minor',
      status: 'stopped',
      backupFileName: jobState.backupFileName,
      actorName,
      timestamp: new Date().toISOString(),
      note: 'Stopped mid-flight by administrator before modifying live service.',
    });
  }

  broadcastSystemUpdate({
    status: 'stopped',
    stage: jobState.stage,
    targetVersion: jobState.targetVersion,
    currentVersion: getInstalledAppVersion(),
    progressPercent: jobState.progressPercent,
    message: jobState.message,
    paused: true,
    restarting: false,
  });

  return getAdminReleasesPayload();
}

export async function resumeUpdates(): Promise<AdminReleasesPayload> {
  await setAppConfigValue('updates_paused', 'false');
  if (jobState.status === 'stopped') {
    jobState = {
      ...jobState,
      status: 'idle',
      stage: 'Ready',
      progressPercent: 0,
      message: 'Updates resumed and ready.',
      error: null,
    };
  }
  broadcastSystemUpdate({
    status: jobState.status,
    stage: jobState.stage,
    currentVersion: getInstalledAppVersion(),
    message: 'Updates resumed by administrator.',
    paused: false,
    restarting: false,
  });
  return getAdminReleasesPayload();
}

export async function startPullAndApplyUpdate(params: {
  tagName: string;
  confirmMajor?: boolean;
  actorName: string;
}): Promise<{accepted: boolean; payload: AdminReleasesPayload}> {
  const cleanTag = params.tagName.trim();
  if (!TAG_NAME_PATTERN.test(cleanTag)) {
    throw new Error('Invalid release tag format.');
  }

  const cfg = await getAppConfigMap();
  const settings = getResolvedUpdateSettings(cfg);
  if (settings.updatesPaused) {
    throw new Error('Updates are currently stopped. Resume updates before pulling a release.');
  }
  if (!settings.repo) {
    throw new Error('Configure a GitHub repository (owner/repo) before pulling updates.');
  }
  if (isJobBusy()) {
    throw new Error('Another update is already in progress. Wait for it to finish or stop updates first.');
  }

  const runtime = getRuntimeCapabilities();
  if (!runtime.writableWorkspace) {
    throw new Error(
      'Application directory is read-only (immutable container). Pull the new container image release and redeploy with your persistent data volume intact.',
    );
  }

  const currentVersion = getInstalledAppVersion();
  const [owner, repoName] = settings.repo.split('/');
  const releaseApiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/releases/tags/${encodeURIComponent(cleanTag)}`;

  const releaseRes = await fetchGithubWithSafeRedirects(releaseApiUrl, {
    useAuthToken: true,
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!releaseRes.ok) {
    throw new Error(`Could not load GitHub release ${cleanTag} (HTTP ${releaseRes.status}).`);
  }

  const releaseJson = (await releaseRes.json()) as GithubReleaseApiItem;
  const mapped = mapGithubRelease(releaseJson, currentVersion);
  if (!mapped) {
    throw new Error(`Release ${cleanTag} is unavailable or is marked as a draft.`);
  }
  if (mapped.updateKind === 'major' && !params.confirmMajor) {
    throw new Error(
      `Release v${mapped.version} is a Major update. Review the major changes and confirm before installing.`,
    );
  }

  const abortController = new AbortController();
  activeAbortController = abortController;

  const updatesDir = getUpdatesBaseDir();
  const backupsDir = path.join(updatesDir, 'backups');
  const downloadsDir = path.join(updatesDir, 'downloads');
  const stagingDir = path.join(updatesDir, 'staging', cleanTag);
  const rollbackDir = path.join(updatesDir, 'rollback', `v${currentVersion}-${Date.now()}`);

  const prebuiltAsset = Array.isArray(releaseJson.assets)
    ? releaseJson.assets.find(
        (a) =>
          typeof a.name === 'string' &&
          typeof a.browser_download_url === 'string' &&
          /^(?:huduma[-_]?hub.*|dist.*)\.tar\.gz$/i.test(a.name),
      )
    : undefined;
  const downloadUrl = prebuiltAsset?.browser_download_url || releaseJson.tarball_url || '';
  if (!downloadUrl) {
    throw new Error(`GitHub release ${cleanTag} does not expose a downloadable .tar.gz archive.`);
  }
  isAllowedGithubUrl(downloadUrl);

  const startedAt = new Date().toISOString();
  updateJobState({
    status: 'backing_up',
    stage: 'Creating online database backup',
    targetTag: mapped.tagName,
    targetVersion: mapped.version,
    progressPercent: 10,
    message: 'Safeguarding database before downloading update...',
    error: null,
    startedAt,
    finishedAt: null,
    canStop: true,
    restartRequired: false,
    backupFileName: null,
  });

  void (async () => {
    let backupFileName: string | null = null;
    try {
      // 1. Live online database backup
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const targetBackupPath = path.join(
        backupsDir,
        `huduma-pre-v${currentVersion}-to-v${mapped.version}-${stamp}.db`,
      );
      const backupRes = await createOnlineDatabaseBackup(targetBackupPath);
      backupFileName = backupRes.backupPath ? path.basename(backupRes.backupPath) : null;

      if (abortController.signal.aborted) {
        throw new Error('Update stopped by administrator.');
      }

      // 2. Download archive in background while server runs uninterrupted
      updateJobState({
        status: 'downloading',
        stage: `Downloading v${mapped.version}`,
        progressPercent: 25,
        backupFileName,
        message: 'Downloading release bundle from GitHub while services stay online...',
      });

      await fsPromises.mkdir(downloadsDir, {recursive: true});
      const dlRes = await fetchGithubWithSafeRedirects(downloadUrl, {
        useAuthToken: true,
        headers: {Accept: 'application/octet-stream'},
        signal: abortController.signal,
      });
      if (!dlRes.ok) {
        throw new Error(`Failed to download release archive (HTTP ${dlRes.status}).`);
      }

      const chunks: Buffer[] = [];
      let receivedBytes = 0;
      const bodyStream = dlRes.body;
      if (!bodyStream) {
        throw new Error('Empty response body from GitHub release download.');
      }
      const reader = bodyStream.getReader();
      while (true) {
        if (abortController.signal.aborted) {
          await reader.cancel().catch(() => {});
          throw new Error('Update stopped by administrator.');
        }
        const {done, value} = await reader.read();
        if (done) break;
        if (value) {
          receivedBytes += value.byteLength;
          if (receivedBytes > MAX_TARBALL_BYTES) {
            await reader.cancel().catch(() => {});
            throw new Error('Release archive exceeded maximum permitted size (180 MB).');
          }
          chunks.push(Buffer.from(value));
        }
      }
      const tarGzBuffer = Buffer.concat(chunks);
      const savedArchivePath = path.join(downloadsDir, `${cleanTag}.tar.gz`);
      await fsPromises.writeFile(savedArchivePath, tarGzBuffer);

      // 3. Extract archive safely into staging
      updateJobState({
        status: 'extracting',
        stage: 'Extracting release files',
        progressPercent: 48,
        message: 'Extracting and path-verifying release archive into staging...',
      });
      await extractTarGzSafe({
        tarGzBuffer,
        destDir: stagingDir,
        signal: abortController.signal,
      });

      // 4. Verify staged package manifest
      updateJobState({
        status: 'verifying',
        stage: 'Verifying release package',
        progressPercent: 60,
        message: 'Checking staged manifest and dependency compatibility...',
      });
      const stagePkgPath = path.join(stagingDir, 'package.json');
      if (!fs.existsSync(stagePkgPath)) {
        throw new Error('Release archive is missing package.json.');
      }
      const livePkg = JSON.parse(
        await fsPromises.readFile(path.join(process.cwd(), 'package.json'), 'utf8'),
      ) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const stagePkg = JSON.parse(await fsPromises.readFile(stagePkgPath, 'utf8')) as {
        version?: string;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };

      const depsChanged =
        !dependenciesEqual(livePkg.dependencies, stagePkg.dependencies) ||
        !dependenciesEqual(livePkg.devDependencies, stagePkg.devDependencies);
      const hasPrebuiltDist = fs.existsSync(path.join(stagingDir, 'dist', 'index.html'));
      let includeNodeModulesInSwap = false;

      // 5. Build in isolated staging directory (live server stays unaffected!)
      if (depsChanged || !hasPrebuiltDist) {
        updateJobState({
          status: 'building',
          stage: depsChanged ? 'Installing dependencies & building' : 'Building updated interface',
          progressPercent: 72,
          message: depsChanged
            ? 'Updating dependencies and compiling bundle in staging (live chat stays online)...'
            : 'Compiling updated frontend bundle in staging (live chat stays online)...',
        });

        const liveNodeModules = path.join(process.cwd(), 'node_modules');
        const stageNodeModules = path.join(stagingDir, 'node_modules');

        if (depsChanged) {
          const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
          await runCommandSafe(
            npmCmd,
            ['install', '--no-audit', '--no-fund'],
            stagingDir,
            abortController.signal,
          );
          includeNodeModulesInSwap = true;
        } else if (fs.existsSync(liveNodeModules) && !fs.existsSync(stageNodeModules)) {
          await fsPromises.symlink(
            liveNodeModules,
            stageNodeModules,
            process.platform === 'win32' ? 'junction' : 'dir',
          );
        }

        if (!hasPrebuiltDist) {
          const viteBin = path.join(stagingDir, 'node_modules', 'vite', 'bin', 'vite.js');
          if (!fs.existsSync(viteBin)) {
            throw new Error('Vite compiler not available to build staged release.');
          }
          await runCommandSafe(
            process.execPath,
            [viteBin, 'build'],
            stagingDir,
            abortController.signal,
          );
        }

        if (!includeNodeModulesInSwap && fs.existsSync(stageNodeModules)) {
          await fsPromises.rm(stageNodeModules, {recursive: true, force: true}).catch(() => {});
        }
      }

      if (abortController.signal.aborted) {
        throw new Error('Update stopped by administrator.');
      }

      // 6. Atomic swap with rollback protection
      updateJobState({
        status: 'swapping',
        stage: 'Applying verified release',
        progressPercent: 88,
        canStop: false,
        message: 'Swapping verified application bundle while preserving database, uploads, and .env...',
      });

      await atomicSwapFromStage({
        stageDir: stagingDir,
        rollbackDir,
        includeNodeModules: includeNodeModulesInSwap,
      });

      const currentCaps = getRuntimeCapabilities();
      if (currentCaps.hasSupervisor && restartServerHandler) {
        await appendUpdateHistory({
          id: `upd-${Date.now()}`,
          fromVersion: currentVersion,
          toVersion: mapped.version,
          tagName: mapped.tagName,
          updateKind: mapped.updateKind,
          status: 'applied',
          backupFileName,
          actorName: params.actorName,
          timestamp: new Date().toISOString(),
          note: `Updated cleanly from v${currentVersion} to v${mapped.version} with automatic service restart.`,
        });

        updateJobState({
          status: 'restarting',
          stage: 'Restarting Huduma Hub service',
          progressPercent: 100,
          canStop: false,
          restartRequired: true,
          finishedAt: new Date().toISOString(),
          message: `v${mapped.version} applied cleanly. Draining connections and restarting service automatically...`,
        });

        pendingRestartTimer = setTimeout(() => {
          pendingRestartTimer = null;
          if (restartServerHandler) {
            void restartServerHandler(HUDUMA_RESTART_EXIT_CODE);
          }
        }, 1200);
      } else {
        await appendUpdateHistory({
          id: `upd-${Date.now()}`,
          fromVersion: currentVersion,
          toVersion: mapped.version,
          tagName: mapped.tagName,
          updateKind: mapped.updateKind,
          status: 'staged_restart_required',
          backupFileName,
          actorName: params.actorName,
          timestamp: new Date().toISOString(),
          note: `Release v${mapped.version} applied to disk; manual process restart finishes activation.`,
        });

        updateJobState({
          status: 'completed',
          stage: 'Update applied — restart to activate',
          progressPercent: 100,
          canStop: false,
          restartRequired: true,
          finishedAt: new Date().toISOString(),
          message: `v${mapped.version} files and database backup are ready. Restart your process manager to activate v${mapped.version}.`,
        });
      }

      // Cleanup staging & download archive asynchronously
      await fsPromises.rm(stagingDir, {recursive: true, force: true}).catch(() => {});
      await fsPromises.rm(savedArchivePath, {force: true}).catch(() => {});
    } catch (err) {
      const stopped = abortController.signal.aborted;
      const errMsg = err instanceof Error ? err.message : 'Update failed unexpectedly.';
      if (!stopped) {
        await appendUpdateHistory({
          id: `upd-${Date.now()}`,
          fromVersion: currentVersion,
          toVersion: mapped.version,
          tagName: mapped.tagName,
          updateKind: mapped.updateKind,
          status: 'failed',
          backupFileName,
          actorName: params.actorName,
          timestamp: new Date().toISOString(),
          note: errMsg.slice(0, 260),
        });
        updateJobState({
          status: 'failed',
          stage: 'Update failed',
          canStop: false,
          finishedAt: new Date().toISOString(),
          error: errMsg,
          message: `Live services remained untouched. Reason: ${errMsg}`,
        });
      }
      await fsPromises.rm(stagingDir, {recursive: true, force: true}).catch(() => {});
    } finally {
      if (activeAbortController === abortController) {
        activeAbortController = null;
      }
    }
  })();

  return {
    accepted: true,
    payload: await getAdminReleasesPayload(),
  };
}

export function triggerBackgroundUpdateCheck(): void {
  if (backgroundCheckPromise) return;
  backgroundCheckPromise = (async () => {
    try {
      const cfg = await getAppConfigMap();
      const settings = getResolvedUpdateSettings(cfg);
      if (!settings.repo || settings.updatesPaused || !settings.autoCheckEnabled) {
        return;
      }
      await refreshReleasesFromGithub({force: false});
    } catch {
      // ignore non-critical background check failure
    } finally {
      backgroundCheckPromise = null;
    }
  })();
}
