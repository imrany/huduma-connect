import crypto from 'crypto';
import {and, asc, desc, eq, gt, isNull, ne} from 'drizzle-orm';
import type {NextFunction, Request, Response} from 'express';
import {db} from '../src/db/index.ts';
import {
  appConfig,
  departments,
  emailOtpChallenges,
  recoveryCodes,
  userDevices,
  userSessions,
  users,
  type EmailOtpPurpose,
  type LocationSource,
  type NationalIdKind,
  type NationalIdStatus,
  type NationalIdVerifiedMethod,
  type UserRole,
} from '../src/db/schema.ts';
import {
  getManagerPermissionLabel,
  hasAdminRight,
  parsePermissions,
  type ManagerPermissionKey,
  type ManagerPermissions,
} from '../src/lib/permissions.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
let cachedDbSecret: string | null = null;
let cachedPrimaryAdminId: number | null | undefined = undefined;
export const SESSION_COOKIE_NAME = 'huduma_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export async function initAuthSecret(): Promise<void> {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length > 0) {
    cachedDbSecret = configured;
    return;
  }
  if (cachedDbSecret) return;
  try {
    const [existing] = await db
      .select({value: appConfig.value})
      .from(appConfig)
      .where(eq(appConfig.key, 'system_signing_secret'))
      .limit(1);
    if (existing?.value) {
      cachedDbSecret = existing.value;
      return;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    await db
      .insert(appConfig)
      .values({key: 'system_signing_secret', value: generated})
      .onConflictDoNothing();
    const [stored] = await db
      .select({value: appConfig.value})
      .from(appConfig)
      .where(eq(appConfig.key, 'system_signing_secret'))
      .limit(1);
    cachedDbSecret = stored?.value || generated;
  } catch {
    cachedDbSecret = EPHEMERAL_SECRET;
  }
}

function getSigningSecretSync(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length > 0) return configured;
  return cachedDbSecret || EPHEMERAL_SECRET;
}

async function getSigningSecret(): Promise<string> {
  if (!cachedDbSecret && !process.env.SESSION_SECRET?.trim()) {
    await initAuthSecret();
  }
  return getSigningSecretSync();
}

export function invalidatePrimaryAdminCache(): void {
  cachedPrimaryAdminId = undefined;
}

export async function resetAuthDatabaseCaches(): Promise<void> {
  cachedDbSecret = null;
  invalidatePrimaryAdminCache();
  invalidateAuthUserCache();
  invalidateDeptApprovalCache();
  await initAuthSecret();
}

const AUTH_CACHE_TTL_MS = 10_000;
const AUTH_CACHE_MAX_ENTRIES = 5000;
const sessionCache = new Map<string, {uid: number; exp: number; cachedUntil: number}>();
const userCache = new Map<number, {user: AuthUser; cachedUntil: number}>();
const deptApprovalCache = new Map<number, {approved: boolean; cachedUntil: number}>();

function trimCacheIfFull<K, V>(cache: Map<K, V>) {
  if (cache.size < AUTH_CACHE_MAX_ENTRIES) return;
  const oldestKey = cache.keys().next().value;
  if (oldestKey !== undefined) cache.delete(oldestKey);
}

export function invalidateAuthUserCache(userId?: number): void {
  if (typeof userId === 'number') {
    userCache.delete(userId);
    for (const [tokenHash, entry] of sessionCache.entries()) {
      if (entry.uid === userId) sessionCache.delete(tokenHash);
    }
    return;
  }
  userCache.clear();
  sessionCache.clear();
}

export function invalidateDeptApprovalCache(deptId?: number): void {
  if (typeof deptId === 'number') {
    deptApprovalCache.delete(deptId);
    return;
  }
  deptApprovalCache.clear();
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  recoveryEmail: string;
  hasPasscode: boolean;
  phone: string;
  nationalId: string;
  nationalIdStatus: NationalIdStatus;
  nationalIdKind: NationalIdKind | '';
  nationalIdVerifiedAt: string | null;
  nationalIdVerifiedMethod: NationalIdVerifiedMethod | null;
  nationalIdCardUrl: string | null;
  location: string;
  locationSource: LocationSource;
  role: UserRole;
  departmentId: number | null;
  permissions: ManagerPermissions;
  isPrimaryAdmin: boolean;
  avatarColor: string;
  avatarUrl: string | null;
  faceReferenceUrl: string | null;
  faceCapturedAt: string | null;
  hasFaceReference: boolean;
  face2faEnabled: boolean;
  emailVerified: boolean;
  email2faEnabled: boolean;
  emailNotifications: boolean;
  pushNotifications: boolean;
  isBlocked: boolean;
  isLocked?: boolean;
  lockedUntil?: string | null;
  termsAcceptedAt?: string | null;
  privacyAcceptedAt?: string | null;
  biometricConsentAt?: string | null;
  consentVersion?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  authToken?: string;
  authTokenHash?: string;
}

export interface DeviceMetadata {
  deviceId: string;
  deviceName: string;
  browser: string;
  os: string;
  ipAddress: string;
}

export type DeviceVerificationMethodUsed =
  | 'initial_login'
  | 'face_verification'
  | 'recovery_code'
  | 'email_code'
  | 'credential_confirm';

function parseBrowserAndOs(uaRaw: string | undefined): {
  browser: string;
  os: string;
  deviceName: string;
} {
  const ua = (uaRaw || '').slice(0, 400);
  let browser = 'Web browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/SamsungBrowser\//i.test(ua)) browser = 'Samsung Internet';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Unknown OS';
  if (/iPhone|iPad|iPod/i.test(ua)) os = /iPad/i.test(ua) ? 'iPadOS' : 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  const deviceName = os === 'Unknown OS' ? browser : `${browser} on ${os}`;
  return {browser, os, deviceName};
}

export function extractDeviceMetadata(req: Request, explicitDeviceId?: string): DeviceMetadata {
  const headerId = req.headers['x-device-id'];
  const rawHeaderId = Array.isArray(headerId) ? headerId[0] : headerId;
  const candidate = (explicitDeviceId || rawHeaderId || '').trim();
  const safeDeviceId = /^[a-zA-Z0-9_-]{8,100}$/.test(candidate)
    ? candidate
    : `fp-${crypto
        .createHash('sha256')
        .update(`${String(req.headers['user-agent'] || '')}:${req.ip || ''}`)
        .digest('hex')
        .slice(0, 24)}`;

  const {browser, os, deviceName} = parseBrowserAndOs(
    typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
  );

  const forwarded = req.headers['x-forwarded-for'];
  const rawIp =
    (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() ||
    req.ip ||
    req.socket?.remoteAddress ||
    '';
  const ipAddress = rawIp.replace(/^::ffff:/, '').slice(0, 64);

  return {
    deviceId: safeDeviceId,
    deviceName,
    browser,
    os,
    ipAddress,
  };
}

export function isUserAccountLocked(userRow: {
  lockedUntil?: string | null;
}): boolean {
  if (!userRow.lockedUntil) return false;
  const ts = Date.parse(userRow.lockedUntil);
  return Number.isFinite(ts) && ts > Date.now();
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export const DUMMY_PASSWORD_HASH = `huduma-dummy-salt-v1:${crypto
  .scryptSync('__huduma_dummy_timing_pad__', 'huduma-dummy-salt-v1', 64)
  .toString('hex')}`;

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, keyHex] = parts;
    const keyBuf = Buffer.from(keyHex, 'hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      if (keyBuf.length !== derivedKey.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(keyBuf, derivedKey));
    });
  });
}

const deviceChallengeFailureMap = new Map<string, {count: number; expiresAt: number}>();
const DEVICE_CHALLENGE_MAX_FAILURES = 5;

export function isDeviceChallengeBlocked(challengeToken: string): boolean {
  const key = hashSessionToken(challengeToken);
  const entry = deviceChallengeFailureMap.get(key);
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    deviceChallengeFailureMap.delete(key);
    return false;
  }
  return entry.count >= DEVICE_CHALLENGE_MAX_FAILURES;
}

export function recordDeviceChallengeFailure(challengeToken: string): number {
  const key = hashSessionToken(challengeToken);
  const now = Date.now();
  if (deviceChallengeFailureMap.size > AUTH_CACHE_MAX_ENTRIES) {
    for (const [k, v] of deviceChallengeFailureMap.entries()) {
      if (v.expiresAt < now) deviceChallengeFailureMap.delete(k);
    }
  }
  const existing = deviceChallengeFailureMap.get(key);
  const nextCount = existing && existing.expiresAt > now ? existing.count + 1 : 1;
  deviceChallengeFailureMap.set(key, {count: nextCount, expiresAt: now + 10 * 60_000});
  return nextCount;
}

export function clearDeviceChallengeFailures(challengeToken: string): void {
  deviceChallengeFailureMap.delete(hashSessionToken(challengeToken));
}

interface TokenPayload {
  uid: number;
  exp: number;
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

const sessionTouchMap = new Map<string, number>();

async function touchSessionAndDevice(
  tokenHash: string,
  userId: number,
  deviceId: string,
): Promise<void> {
  const nowMs = Date.now();
  const prev = sessionTouchMap.get(tokenHash) || 0;
  if (nowMs - prev < 60_000) return;
  if (sessionTouchMap.size > AUTH_CACHE_MAX_ENTRIES) {
    sessionTouchMap.clear();
  }
  sessionTouchMap.set(tokenHash, nowMs);
  const nowIso = new Date(nowMs).toISOString();
  try {
    await db
      .update(userSessions)
      .set({lastActiveAt: nowIso})
      .where(eq(userSessions.tokenHash, tokenHash));
    if (deviceId) {
      await db
        .update(userDevices)
        .set({lastSeenAt: nowIso})
        .where(
          and(
            eq(userDevices.userId, userId),
            eq(userDevices.deviceId, deviceId),
            isNull(userDevices.revokedAt),
          ),
        );
    }
  } catch {
    // ignore non-critical activity timestamp failures
  }
}

export async function createAccessToken(
  userId: number,
  ttlSeconds = SESSION_TTL_SECONDS,
  device?: DeviceMetadata,
): Promise<string> {
  const rawToken = `hs_${crypto.randomBytes(32).toString('base64url')}`;
  const nowIso = new Date().toISOString();
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = nowSec + ttlSeconds;
  await db.insert(userSessions).values({
    tokenHash: hashSessionToken(rawToken),
    userId,
    deviceId: device?.deviceId || '',
    deviceName: device?.deviceName || 'Web browser',
    browser: device?.browser || '',
    os: device?.os || '',
    ipAddress: device?.ipAddress || '',
    lastActiveAt: nowIso,
    revokedReason: '',
    expiresAt,
    revokedAt: null,
    createdAt: nowIso,
  });
  return rawToken;
}

export async function upsertUserDevice(params: {
  userId: number;
  device: DeviceMetadata;
  verifiedVia: DeviceVerificationMethodUsed;
}): Promise<void> {
  const now = new Date().toISOString();
  const existing = (
    await db
      .select()
      .from(userDevices)
      .where(
        and(
          eq(userDevices.userId, params.userId),
          eq(userDevices.deviceId, params.device.deviceId),
        ),
      )
      .limit(1)
  )[0];

  if (existing) {
    await db
      .update(userDevices)
      .set({
        deviceName: params.device.deviceName,
        browser: params.device.browser,
        os: params.device.os,
        ipAddress: params.device.ipAddress,
        verifiedVia: params.verifiedVia,
        lastSeenAt: now,
        lastVerifiedAt: now,
        revokedAt: null,
      })
      .where(eq(userDevices.id, existing.id));
    return;
  }

  await db.insert(userDevices).values({
    userId: params.userId,
    deviceId: params.device.deviceId,
    deviceName: params.device.deviceName,
    browser: params.device.browser,
    os: params.device.os,
    ipAddress: params.device.ipAddress,
    verifiedVia: params.verifiedVia,
    firstSeenAt: now,
    lastSeenAt: now,
    lastVerifiedAt: now,
    revokedAt: null,
  });
}

export async function issueSingleDeviceSession(params: {
  userId: number;
  device: DeviceMetadata;
  verifiedVia: DeviceVerificationMethodUsed;
  ttlSeconds?: number;
}): Promise<{token: string; tokenHash: string; revokedOtherDevice: boolean}> {
  const nowIso = new Date().toISOString();
  const nowSec = Math.floor(Date.now() / 1000);
  const existingActive = await db
    .select({id: userSessions.id, deviceId: userSessions.deviceId})
    .from(userSessions)
    .where(
      and(
        eq(userSessions.userId, params.userId),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, nowSec),
      ),
    );

  const hadOtherDeviceSession = existingActive.some(
    (s) => s.deviceId !== params.device.deviceId,
  );

  if (existingActive.length > 0) {
    await db
      .update(userSessions)
      .set({
        revokedAt: nowIso,
        revokedReason: hadOtherDeviceSession ? 'switched_device' : 'replaced',
      })
      .where(
        and(
          eq(userSessions.userId, params.userId),
          isNull(userSessions.revokedAt),
        ),
      );
  }
  invalidateAuthUserCache(params.userId);

  await upsertUserDevice({
    userId: params.userId,
    device: params.device,
    verifiedVia: params.verifiedVia,
  });

  const token = await createAccessToken(
    params.userId,
    params.ttlSeconds ?? SESSION_TTL_SECONDS,
    params.device,
  );
  return {
    token,
    tokenHash: hashSessionToken(token),
    revokedOtherDevice: hadOtherDeviceSession,
  };
}

export async function evaluateSingleDeviceLogin(
  userId: number,
  device: DeviceMetadata,
): Promise<{
  allowedImmediately: boolean;
  reason: 'active_other_device' | 'unrecognized_device' | null;
  activeSessionDevice: {
    deviceName: string;
    browser: string;
    os: string;
    ipAddress: string;
    lastActiveAt: string | null;
    createdAt: string;
  } | null;
}> {
  const nowSec = Math.floor(Date.now() / 1000);
  const activeOtherSessions = await db
    .select()
    .from(userSessions)
    .where(
      and(
        eq(userSessions.userId, userId),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, nowSec),
        ne(userSessions.deviceId, device.deviceId),
      ),
    )
    .orderBy(desc(userSessions.id))
    .limit(1);

  if (activeOtherSessions.length > 0) {
    const s = activeOtherSessions[0];
    return {
      allowedImmediately: false,
      reason: 'active_other_device',
      activeSessionDevice: {
        deviceName: s.deviceName || 'Another device',
        browser: s.browser || '',
        os: s.os || '',
        ipAddress: s.ipAddress || '',
        lastActiveAt: s.lastActiveAt || null,
        createdAt: s.createdAt,
      },
    };
  }

  const knownDevices = await db
    .select()
    .from(userDevices)
    .where(and(eq(userDevices.userId, userId), isNull(userDevices.revokedAt)));

  if (knownDevices.length === 0) {
    return {
      allowedImmediately: true,
      reason: null,
      activeSessionDevice: null,
    };
  }

  const isKnownTrustedDevice = knownDevices.some((d) => d.deviceId === device.deviceId);
  if (isKnownTrustedDevice) {
    return {
      allowedImmediately: true,
      reason: null,
      activeSessionDevice: null,
    };
  }

  const latestOtherDevice = [...knownDevices].sort((a, b) =>
    (b.lastSeenAt || '').localeCompare(a.lastSeenAt || ''),
  )[0];

  return {
    allowedImmediately: false,
    reason: 'unrecognized_device',
    activeSessionDevice: latestOtherDevice
      ? {
          deviceName: latestOtherDevice.deviceName,
          browser: latestOtherDevice.browser,
          os: latestOtherDevice.os,
          ipAddress: latestOtherDevice.ipAddress,
          lastActiveAt: latestOtherDevice.lastSeenAt,
          createdAt: latestOtherDevice.firstSeenAt,
        }
      : null,
  };
}

export async function revokeAccessToken(
  token: string,
  reason = 'signed_out',
): Promise<void> {
  if (!token || !token.startsWith('hs_')) return;
  const tokenHash = hashSessionToken(token);
  sessionCache.delete(tokenHash);
  sessionTouchMap.delete(tokenHash);
  await db
    .update(userSessions)
    .set({revokedAt: new Date().toISOString(), revokedReason: reason})
    .where(and(eq(userSessions.tokenHash, tokenHash), isNull(userSessions.revokedAt)));
}

export async function revokeAllUserSessions(
  userId: number,
  reason = 'admin_revoked',
): Promise<void> {
  invalidateAuthUserCache(userId);
  await db
    .update(userSessions)
    .set({revokedAt: new Date().toISOString(), revokedReason: reason})
    .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));
}

export async function verifyAccessToken(token: string): Promise<TokenPayload | null> {
  if (!token) return null;

  if (token.startsWith('hs_')) {
    const tokenHash = hashSessionToken(token);
    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    const cached = sessionCache.get(tokenHash);
    if (cached) {
      if (cached.exp <= nowSec) {
        sessionCache.delete(tokenHash);
      } else if (cached.cachedUntil > nowMs) {
        return {uid: cached.uid, exp: cached.exp};
      } else {
        sessionCache.delete(tokenHash);
      }
    }

    const [row] = await db
      .select()
      .from(userSessions)
      .where(and(eq(userSessions.tokenHash, tokenHash), isNull(userSessions.revokedAt)))
      .limit(1);
    if (!row) return null;
    if (Number(row.expiresAt) <= nowSec) {
      await db.delete(userSessions).where(eq(userSessions.id, row.id));
      return null;
    }
    const payload = {uid: row.userId, exp: Number(row.expiresAt)};
    trimCacheIfFull(sessionCache);
    sessionCache.set(tokenHash, {...payload, cachedUntil: nowMs + AUTH_CACHE_TTL_MS});
    void touchSessionAndDevice(tokenHash, row.userId, row.deviceId);
    return payload;
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encoded, providedSig] = parts;
  const secret = await getSigningSecret();
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (typeof parsed.uid !== 'number' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createDepartmentLinkToken(
  userId: number,
  options?: {ttlSeconds?: number; face2faVerified?: boolean; email2faVerified?: boolean},
): string {
  const ttlSeconds = options?.ttlSeconds ?? 1800;
  const payload = {
    purpose: 'dept_link' as const,
    uid: userId,
    face2faVerified: Boolean(options?.face2faVerified),
    email2faVerified: Boolean(options?.email2faVerified),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecretSync())
    .update(`dept_link:${encoded}`)
    .digest('base64url');
  return `dlt_${encoded}.${sig}`;
}

export function verifyDepartmentLinkToken(
  token: string,
): {uid: number; face2faVerified: boolean; email2faVerified: boolean} | null {
  if (!token || !token.startsWith('dlt_')) return null;
  const raw = token.slice('dlt_'.length);
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecretSync())
    .update(`dept_link:${encoded}`)
    .digest('base64url');
  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      purpose?: string;
      uid?: number;
      face2faVerified?: boolean;
      email2faVerified?: boolean;
      exp?: number;
    };
    if (
      parsed.purpose !== 'dept_link' ||
      typeof parsed.uid !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      uid: parsed.uid,
      face2faVerified: Boolean(parsed.face2faVerified),
      email2faVerified: Boolean(parsed.email2faVerified),
    };
  } catch {
    return null;
  }
}

export type FaceTwoFactorChallengePurpose = 'login_face_2fa' | 'dept_link_2fa';

export interface FaceTwoFactorChallengePayload {
  purpose: FaceTwoFactorChallengePurpose;
  uid: number;
  authMethod?: 'password' | 'passcode';
  deviceId?: string;
  jti: string;
  exp: number;
}

const face2faFailureMap = new Map<string, {count: number; expiresAt: number}>();
const face2faConsumedMap = new Map<string, number>();
const FACE_2FA_CHALLENGE_MAX_FAILURES = 5;

export function isFaceTwoFactorChallengeBlocked(challengeToken: string): boolean {
  const key = hashSessionToken(challengeToken);
  const entry = face2faFailureMap.get(key);
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    face2faFailureMap.delete(key);
    return false;
  }
  return entry.count >= FACE_2FA_CHALLENGE_MAX_FAILURES;
}

export function recordFaceTwoFactorChallengeFailure(challengeToken: string): number {
  const key = hashSessionToken(challengeToken);
  const now = Date.now();
  if (face2faFailureMap.size > AUTH_CACHE_MAX_ENTRIES) {
    for (const [k, v] of face2faFailureMap.entries()) {
      if (v.expiresAt < now) face2faFailureMap.delete(k);
    }
  }
  const existing = face2faFailureMap.get(key);
  const nextCount = existing && existing.expiresAt > now ? existing.count + 1 : 1;
  face2faFailureMap.set(key, {count: nextCount, expiresAt: now + 10 * 60_000});
  return nextCount;
}

export function isFaceTwoFactorChallengeConsumed(jti: string): boolean {
  const expMs = face2faConsumedMap.get(jti);
  if (!expMs) return false;
  if (Date.now() > expMs) {
    face2faConsumedMap.delete(jti);
    return false;
  }
  return true;
}

export function consumeFaceTwoFactorChallenge(jti: string, expUnixSeconds: number): void {
  const now = Date.now();
  if (face2faConsumedMap.size > AUTH_CACHE_MAX_ENTRIES) {
    for (const [k, v] of face2faConsumedMap.entries()) {
      if (v < now) face2faConsumedMap.delete(k);
    }
  }
  face2faConsumedMap.set(jti, Math.max(now + 60_000, expUnixSeconds * 1000 + 60_000));
}

export function createFaceTwoFactorToken(
  params: {
    purpose: FaceTwoFactorChallengePurpose;
    uid: number;
    authMethod?: 'password' | 'passcode';
    deviceId?: string;
  },
  ttlSeconds = 300,
): string {
  const payload: FaceTwoFactorChallengePayload = {
    purpose: params.purpose,
    uid: params.uid,
    ...(params.authMethod ? {authMethod: params.authMethod} : {}),
    ...(params.deviceId ? {deviceId: params.deviceId} : {}),
    jti: crypto.randomBytes(16).toString('base64url'),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecretSync())
    .update(`face_2fa:${encoded}`)
    .digest('base64url');
  return `f2f_${encoded}.${sig}`;
}

export function verifyFaceTwoFactorToken(
  token: string,
  expectedPurpose: FaceTwoFactorChallengePurpose,
): FaceTwoFactorChallengePayload | null {
  if (!token || !token.startsWith('f2f_')) return null;
  const raw = token.slice('f2f_'.length);
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecretSync())
    .update(`face_2fa:${encoded}`)
    .digest('base64url');
  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<FaceTwoFactorChallengePayload>;
    if (
      parsed.purpose !== expectedPurpose ||
      typeof parsed.uid !== 'number' ||
      typeof parsed.jti !== 'string' ||
      !parsed.jti ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (expectedPurpose === 'login_face_2fa') {
      if (
        (parsed.authMethod !== 'password' && parsed.authMethod !== 'passcode') ||
        typeof parsed.deviceId !== 'string' ||
        !parsed.deviceId
      ) {
        return null;
      }
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      purpose: parsed.purpose,
      uid: parsed.uid,
      authMethod: parsed.authMethod,
      deviceId: parsed.deviceId,
      jti: parsed.jti,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export interface DeviceChallengePayload {
  purpose: 'device_verify';
  uid: number;
  deviceId: string;
  reason: 'active_other_device' | 'unrecognized_device';
  authMethod: 'password' | 'passcode' | 'face';
  faceVerified: boolean;
  exp: number;
}

export function createDeviceChallengeToken(
  params: Omit<DeviceChallengePayload, 'purpose' | 'exp'>,
  ttlSeconds = 600,
): string {
  const payload: DeviceChallengePayload = {
    purpose: 'device_verify',
    uid: params.uid,
    deviceId: params.deviceId,
    reason: params.reason,
    authMethod: params.authMethod,
    faceVerified: params.faceVerified,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecretSync())
    .update(`device_verify:${encoded}`)
    .digest('base64url');
  return `dvc_${encoded}.${sig}`;
}

export function verifyDeviceChallengeToken(token: string): DeviceChallengePayload | null {
  if (!token || !token.startsWith('dvc_')) return null;
  const raw = token.slice('dvc_'.length);
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecretSync())
    .update(`device_verify:${encoded}`)
    .digest('base64url');
  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<DeviceChallengePayload>;
    if (
      parsed.purpose !== 'device_verify' ||
      typeof parsed.uid !== 'number' ||
      typeof parsed.deviceId !== 'string' ||
      !parsed.deviceId ||
      (parsed.reason !== 'active_other_device' && parsed.reason !== 'unrecognized_device') ||
      (parsed.authMethod !== 'password' &&
        parsed.authMethod !== 'passcode' &&
        parsed.authMethod !== 'face') ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      purpose: 'device_verify',
      uid: parsed.uid,
      deviceId: parsed.deviceId,
      reason: parsed.reason,
      authMethod: parsed.authMethod,
      faceVerified: Boolean(parsed.faceVerified),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export interface EmailOtpChallengePayload {
  purpose: EmailOtpPurpose;
  uid: number;
  authMethod?: 'password' | 'passcode';
  deviceId?: string;
  cid: string;
  exp: number;
}

export function maskEmailAddress(email: string): string {
  const clean = email.trim();
  const atIndex = clean.indexOf('@');
  if (atIndex <= 0) return clean;
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);
  if (local.length <= 2) {
    return `${local[0] || '*'}***@${domain}`;
  }
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

function hashEmailOtpCode(cid: string, code: string): string {
  return crypto
    .createHmac('sha256', getSigningSecretSync())
    .update(`email_otp_code:${cid}:${code.trim()}`)
    .digest('hex');
}

export function verifySignedEmailOtpChallengeToken(
  token: string,
  expectedPurpose?: EmailOtpPurpose,
): EmailOtpChallengePayload | null {
  if (!token || !token.startsWith('eoc_')) return null;
  const raw = token.slice('eoc_'.length);
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecretSync())
    .update(`email_otp_tok:${encoded}`)
    .digest('base64url');
  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<EmailOtpChallengePayload>;
    const validPurpose =
      parsed.purpose === 'signup_verify' ||
      parsed.purpose === 'login_email_2fa' ||
      parsed.purpose === 'dept_link_email_2fa';
    if (
      !validPurpose ||
      (expectedPurpose && parsed.purpose !== expectedPurpose) ||
      typeof parsed.uid !== 'number' ||
      typeof parsed.cid !== 'string' ||
      !parsed.cid ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.purpose === 'login_email_2fa') {
      if (
        (parsed.authMethod !== 'password' && parsed.authMethod !== 'passcode') ||
        typeof parsed.deviceId !== 'string' ||
        !parsed.deviceId
      ) {
        return null;
      }
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      purpose: parsed.purpose!,
      uid: parsed.uid,
      authMethod: parsed.authMethod,
      deviceId: parsed.deviceId,
      cid: parsed.cid,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export async function getEmailOtpResendCooldownRemaining(
  userId: number,
  purpose: EmailOtpPurpose,
  cooldownSeconds = 45,
): Promise<number> {
  const [latest] = await db
    .select({createdAt: emailOtpChallenges.createdAt})
    .from(emailOtpChallenges)
    .where(and(eq(emailOtpChallenges.userId, userId), eq(emailOtpChallenges.purpose, purpose)))
    .orderBy(desc(emailOtpChallenges.id))
    .limit(1);
  if (!latest?.createdAt) return 0;
  const elapsedSec = Math.floor((Date.now() - Date.parse(latest.createdAt)) / 1000);
  if (!Number.isFinite(elapsedSec) || elapsedSec < 0) return 0;
  return elapsedSec < cooldownSeconds ? cooldownSeconds - elapsedSec : 0;
}

export async function createEmailOtpChallenge(params: {
  userId: number;
  purpose: EmailOtpPurpose;
  authMethod?: 'password' | 'passcode';
  deviceId?: string;
  ttlSeconds?: number;
  maxAttempts?: number;
}): Promise<{
  challengeToken: string;
  code: string;
  expiresAt: string;
  ttlSeconds: number;
}> {
  const ttlSeconds = params.ttlSeconds ?? (params.purpose === 'signup_verify' ? 900 : 600);
  const maxAttempts = params.maxAttempts ?? 5;
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  const cid = crypto.randomBytes(16).toString('base64url');
  const code = String(crypto.randomInt(100000, 1000000));

  const payload: EmailOtpChallengePayload = {
    purpose: params.purpose,
    uid: params.userId,
    ...(params.authMethod ? {authMethod: params.authMethod} : {}),
    ...(params.deviceId ? {deviceId: params.deviceId} : {}),
    cid,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecretSync())
    .update(`email_otp_tok:${encoded}`)
    .digest('base64url');
  const challengeToken = `eoc_${encoded}.${sig}`;

  // Invalidate any prior active challenges for this user + purpose so only the newest OTP works
  await db
    .update(emailOtpChallenges)
    .set({usedAt: nowIso})
    .where(
      and(
        eq(emailOtpChallenges.userId, params.userId),
        eq(emailOtpChallenges.purpose, params.purpose),
        isNull(emailOtpChallenges.usedAt),
      ),
    );

  await db.insert(emailOtpChallenges).values({
    userId: params.userId,
    purpose: params.purpose,
    challengeTokenHash: hashSessionToken(challengeToken),
    codeHash: hashEmailOtpCode(cid, code),
    attempts: 0,
    maxAttempts,
    expiresAt,
    usedAt: null,
    createdAt: nowIso,
  });

  return {challengeToken, code, expiresAt, ttlSeconds};
}

export async function verifyAndConsumeEmailOtpCode(params: {
  challengeToken: string;
  expectedPurpose: EmailOtpPurpose;
  code: string;
}): Promise<
  | {ok: true; userId: number; payload: EmailOtpChallengePayload}
  | {
      ok: false;
      reason: 'invalid_token' | 'expired' | 'used' | 'max_attempts' | 'invalid_code';
      attemptsRemaining?: number;
    }
> {
  const payload = verifySignedEmailOtpChallengeToken(
    params.challengeToken,
    params.expectedPurpose,
  );
  if (!payload) {
    return {ok: false, reason: 'invalid_token'};
  }

  const tokenHash = hashSessionToken(params.challengeToken);
  const [row] = await db
    .select()
    .from(emailOtpChallenges)
    .where(eq(emailOtpChallenges.challengeTokenHash, tokenHash))
    .limit(1);

  if (!row || row.userId !== payload.uid || row.purpose !== params.expectedPurpose) {
    return {ok: false, reason: 'invalid_token'};
  }
  if (row.usedAt) {
    return {ok: false, reason: 'used'};
  }
  if (Date.parse(row.expiresAt) <= Date.now()) {
    return {ok: false, reason: 'expired'};
  }
  if (row.attempts >= row.maxAttempts) {
    return {ok: false, reason: 'max_attempts', attemptsRemaining: 0};
  }

  const normalizedCode = params.code.replace(/\s+/g, '').trim();
  const isSixDigits = /^\d{6}$/.test(normalizedCode);
  const candidateHash = isSixDigits ? hashEmailOtpCode(payload.cid, normalizedCode) : '';
  const matches =
    Boolean(candidateHash) &&
    candidateHash.length === row.codeHash.length &&
    crypto.timingSafeEqual(Buffer.from(candidateHash, 'utf8'), Buffer.from(row.codeHash, 'utf8'));

  const nowIso = new Date().toISOString();
  if (!matches) {
    const nextAttempts = row.attempts + 1;
    const exhausted = nextAttempts >= row.maxAttempts;
    await db
      .update(emailOtpChallenges)
      .set({
        attempts: nextAttempts,
        ...(exhausted ? {usedAt: nowIso} : {}),
      })
      .where(and(eq(emailOtpChallenges.id, row.id), isNull(emailOtpChallenges.usedAt)));
    return {
      ok: false,
      reason: exhausted ? 'max_attempts' : 'invalid_code',
      attemptsRemaining: Math.max(0, row.maxAttempts - nextAttempts),
    };
  }

  const consumed = await db
    .update(emailOtpChallenges)
    .set({usedAt: nowIso})
    .where(and(eq(emailOtpChallenges.id, row.id), isNull(emailOtpChallenges.usedAt)))
    .returning({id: emailOtpChallenges.id});

  if (consumed.length === 0) {
    return {ok: false, reason: 'used'};
  }

  return {ok: true, userId: row.userId, payload};
}

export async function consumeEmailOtpChallengeForRecovery(params: {
  challengeToken: string;
  expectedPurpose: EmailOtpPurpose;
}): Promise<
  | {ok: true; userId: number; payload: EmailOtpChallengePayload}
  | {ok: false; reason: 'invalid_token' | 'expired' | 'used' | 'max_attempts'}
> {
  const payload = verifySignedEmailOtpChallengeToken(
    params.challengeToken,
    params.expectedPurpose,
  );
  if (!payload) return {ok: false, reason: 'invalid_token'};
  const tokenHash = hashSessionToken(params.challengeToken);
  const [row] = await db
    .select()
    .from(emailOtpChallenges)
    .where(eq(emailOtpChallenges.challengeTokenHash, tokenHash))
    .limit(1);
  if (!row || row.userId !== payload.uid || row.purpose !== params.expectedPurpose) {
    return {ok: false, reason: 'invalid_token'};
  }
  if (row.usedAt) return {ok: false, reason: 'used'};
  if (Date.parse(row.expiresAt) <= Date.now()) return {ok: false, reason: 'expired'};
  if (row.attempts >= row.maxAttempts) return {ok: false, reason: 'max_attempts'};

  const consumed = await db
    .update(emailOtpChallenges)
    .set({usedAt: new Date().toISOString()})
    .where(and(eq(emailOtpChallenges.id, row.id), isNull(emailOtpChallenges.usedAt)))
    .returning({id: emailOtpChallenges.id});
  if (consumed.length === 0) return {ok: false, reason: 'used'};
  return {ok: true, userId: row.userId, payload};
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req?: Request): boolean {
  if (!req) return false;
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  const firstProto = Array.isArray(proto) ? proto[0] : proto;
  if (typeof firstProto === 'string') {
    return firstProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return false;
}

export function setSessionCookie(
  res: Response,
  token: string,
  ttlSeconds = SESSION_TTL_SECONDS,
): void {
  const https = isHttpsRequest(res.req);
  const attrs = https
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${ttlSeconds}; ${attrs}`,
  );
}

export function clearSessionCookie(res: Response): void {
  const https = isHttpsRequest(res.req);
  const attrs = https
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; ${attrs}`,
  );
}

export function extractRequestToken(req: Request): {
  token: string | null;
  source: 'bearer' | 'cookie' | null;
} {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const bearer = header.slice('Bearer '.length).trim();
    if (bearer) {
      return {token: bearer, source: 'bearer'};
    }
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return {token: cookieToken, source: 'cookie'};
  }
  return {token: null, source: null};
}

export function isSameOriginSafeForCookieMutation(req: Request): boolean {
  const forwardedHost = req.headers['x-forwarded-host'];
  const rawTargetHost =
    (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host;
  const targetHost =
    typeof rawTargetHost === 'string' ? rawTargetHost.split(',')[0]?.trim() || '' : '';

  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && originHeader.length > 0) {
    if (!targetHost) return false;
    try {
      return new URL(originHeader).host === targetHost;
    } catch {
      return false;
    }
  }

  const refererHeader = req.headers.referer;
  if (typeof refererHeader === 'string' && refererHeader.length > 0) {
    if (!targetHost) return false;
    try {
      return new URL(refererHeader).host === targetHost;
    } catch {
      return false;
    }
  }

  const xRequestedWith = req.headers['x-requested-with'];
  return typeof xRequestedWith === 'string' && xRequestedWith.trim().length > 0;
}

export function signUploadFilename(filename: string): string {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30; // 30 days
  const data = `${filename}:${exp}`;
  const sig = crypto
    .createHmac('sha256', getSigningSecretSync())
    .update(data)
    .digest('base64url');
  return `/api/uploads/${encodeURIComponent(filename)}?exp=${exp}&sig=${sig}`;
}

export function verifyUploadSignature(filename: string, expStr: string, sig: string): boolean {
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', getSigningSecretSync())
    .update(`${filename}:${exp}`)
    .digest('base64url');
  const bufA = Buffer.from(sig, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token.trim()).digest('hex');
}

function formatRecoveryChunk(bytes: Buffer): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export async function generateRecoveryCodesForUser(
  userId: number,
  count = 6,
): Promise<string[]> {
  await db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
  const plainCodes: string[] = [];
  const now = new Date().toISOString();

  for (let i = 0; i < count; i++) {
    const partA = formatRecoveryChunk(crypto.randomBytes(4));
    const partB = formatRecoveryChunk(crypto.randomBytes(4));
    const code = `HC-${partA}-${partB}`;
    const codeHash = await hashPassword(code);
    await db.insert(recoveryCodes).values({
      userId,
      codeHash,
      usedAt: null,
      createdAt: now,
    });
    plainCodes.push(code);
  }

  return plainCodes;
}

export async function verifyAndConsumeRecoveryCode(
  userId: number,
  rawCode: string,
): Promise<boolean> {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) return false;

  const unusedRows = await db
    .select()
    .from(recoveryCodes)
    .where(and(eq(recoveryCodes.userId, userId), isNull(recoveryCodes.usedAt)));

  for (const row of unusedRows) {
    const matches = await verifyPassword(normalized, row.codeHash);
    if (matches) {
      await db
        .update(recoveryCodes)
        .set({usedAt: new Date().toISOString()})
        .where(eq(recoveryCodes.id, row.id));
      return true;
    }
  }
  return false;
}

export async function getPrimaryAdminId(): Promise<number | null> {
  if (cachedPrimaryAdminId !== undefined) {
    return cachedPrimaryAdminId;
  }

  const [configured] = await db
    .select({value: appConfig.value})
    .from(appConfig)
    .where(eq(appConfig.key, 'primary_admin_id'))
    .limit(1);
  if (configured?.value) {
    const parsedId = Number(configured.value);
    if (Number.isInteger(parsedId) && parsedId > 0) {
      const [existingAdmin] = await db
        .select({id: users.id, role: users.role})
        .from(users)
        .where(eq(users.id, parsedId))
        .limit(1);
      if (existingAdmin && existingAdmin.role === 'admin') {
        cachedPrimaryAdminId = existingAdmin.id;
        return existingAdmin.id;
      }
    }
  }

  const [firstAdmin] = await db
    .select({id: users.id})
    .from(users)
    .where(eq(users.role, 'admin'))
    .orderBy(asc(users.id))
    .limit(1);
  if (!firstAdmin) {
    cachedPrimaryAdminId = null;
    return null;
  }
  await db
    .insert(appConfig)
    .values({key: 'primary_admin_id', value: String(firstAdmin.id)})
    .onConflictDoUpdate({
      target: appConfig.key,
      set: {value: String(firstAdmin.id)},
    });
  cachedPrimaryAdminId = firstAdmin.id;
  return firstAdmin.id;
}

export async function loadUserById(userId: number): Promise<AuthUser | null> {
  const nowMs = Date.now();
  const cached = userCache.get(userId);
  if (cached && cached.cachedUntil > nowMs) {
    return cached.user;
  }

  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!row) {
    userCache.delete(userId);
    return null;
  }
  const primaryAdminId = await getPrimaryAdminId();
  const authUser: AuthUser = {
    id: row.id,
    name: row.name,
    email: row.email,
    recoveryEmail: row.recoveryEmail || '',
    hasPasscode: Boolean(row.passcodeHash),
    phone: row.phone,
    nationalId: row.nationalId,
    nationalIdStatus: row.nationalIdStatus || 'unverified',
    nationalIdKind: row.nationalIdKind || '',
    nationalIdVerifiedAt: row.nationalIdVerifiedAt || null,
    nationalIdVerifiedMethod: row.nationalIdVerifiedMethod || null,
    nationalIdCardUrl: row.nationalIdCardUrl || null,
    location: row.location,
    locationSource: row.locationSource || 'self_declared',
    role: row.role,
    departmentId: row.departmentId,
    permissions: parsePermissions(row.permissions),
    isPrimaryAdmin: primaryAdminId !== null && row.id === primaryAdminId,
    avatarColor: row.avatarColor,
    avatarUrl: row.avatarUrl || null,
    faceReferenceUrl: row.faceReferenceUrl || null,
    faceCapturedAt: row.faceCapturedAt || null,
    hasFaceReference: Boolean(row.faceReferenceUrl),
    face2faEnabled: Boolean(row.face2faEnabled),
    emailVerified: Boolean(row.emailVerified),
    email2faEnabled: Boolean(row.email2faEnabled),
    emailNotifications: Boolean(row.emailNotifications),
    pushNotifications: Boolean(row.pushNotifications),
    isBlocked: Boolean(row.isBlocked),
    isLocked: isUserAccountLocked(row),
    lockedUntil: row.lockedUntil || null,
    termsAcceptedAt: row.termsAcceptedAt || null,
    privacyAcceptedAt: row.privacyAcceptedAt || null,
    biometricConsentAt: row.biometricConsentAt || null,
    consentVersion: row.consentVersion || '',
  };
  trimCacheIfFull(userCache);
  userCache.set(userId, {user: authUser, cachedUntil: nowMs + AUTH_CACHE_TTL_MS});
  return authUser;
}

export async function isDepartmentApprovedForUser(
  user: Pick<AuthUser, 'role' | 'departmentId'>,
): Promise<boolean> {
  if (user.role !== 'department') return true;
  if (!user.departmentId) return false;
  const nowMs = Date.now();
  const cached = deptApprovalCache.get(user.departmentId);
  if (cached && cached.cachedUntil > nowMs) {
    return cached.approved;
  }
  const [dept] = await db
    .select({
      isApproved: departments.isApproved,
      isGeneral: departments.isGeneral,
    })
    .from(departments)
    .where(eq(departments.id, user.departmentId))
    .limit(1);
  const approved = Boolean(dept && (dept.isGeneral || dept.isApproved));
  trimCacheIfFull(deptApprovalCache);
  deptApprovalCache.set(user.departmentId, {approved, cachedUntil: nowMs + 15_000});
  return approved;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const {token, source} = extractRequestToken(req);
    if (!token || !source) {
      res.status(401).json({error: 'Authentication required'});
      return;
    }
    if (
      source === 'cookie' &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
      !isSameOriginSafeForCookieMutation(req)
    ) {
      res.status(403).json({error: 'Cross-site request validation failed'});
      return;
    }
    const payload = await verifyAccessToken(token);
    if (!payload) {
      if (source === 'cookie') clearSessionCookie(res);
      res.status(401).json({error: 'Invalid or expired session token'});
      return;
    }
    const user = await loadUserById(payload.uid);
    if (!user) {
      if (source === 'cookie') clearSessionCookie(res);
      res.status(401).json({error: 'Account not found'});
      return;
    }
    if (user.isBlocked) {
      if (source === 'cookie') clearSessionCookie(res);
      res.status(403).json({error: 'Your account has been blocked by the centre administrator.'});
      return;
    }
    if (user.isLocked) {
      if (source === 'cookie') clearSessionCookie(res);
      res.status(423).json({
        error: 'Your account has been locked. Verify your identity to unlock access.',
        accountLocked: true,
      });
      return;
    }
    if (!(await isDepartmentApprovedForUser(user))) {
      if (source === 'cookie') clearSessionCookie(res);
      res.status(403).json({
        error:
          'Your department desk registration is pending approval by the centre administrator or manager.',
      });
      return;
    }
    req.user = user;
    req.authToken = token;
    req.authTokenHash = token.startsWith('hs_') ? hashSessionToken(token) : undefined;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({error: 'Authentication required'});
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({error: 'Primary administrator access required'});
    return;
  }
  next();
}

export function requireMonitorAccess(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  if (!req.user) {
    res.status(401).json({error: 'Authentication required'});
    return;
  }
  if (req.user.role !== 'admin' && req.user.role !== 'manager') {
    res.status(403).json({error: 'Administrator or manager monitoring access required'});
    return;
  }
  next();
}

export function requireRight(right: ManagerPermissionKey) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({error: 'Authentication required'});
      return;
    }
    if (!hasAdminRight(req.user, right)) {
      res.status(403).json({
        error: `Permission denied: "${getManagerPermissionLabel(right)}" right is required.`,
      });
      return;
    }
    next();
  };
}
