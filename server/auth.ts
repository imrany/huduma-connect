import crypto from 'crypto';
import {and, asc, eq, isNull} from 'drizzle-orm';
import type {NextFunction, Request, Response} from 'express';
import {db} from '../src/db/index.ts';
import {
  appConfig,
  departments,
  recoveryCodes,
  userSessions,
  users,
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
  location: string;
  role: UserRole;
  departmentId: number | null;
  permissions: ManagerPermissions;
  isPrimaryAdmin: boolean;
  avatarColor: string;
  avatarUrl: string | null;
  faceReferenceUrl: string | null;
  faceCapturedAt: string | null;
  hasFaceReference: boolean;
  emailNotifications: boolean;
  pushNotifications: boolean;
  isBlocked: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  authToken?: string;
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

interface TokenPayload {
  uid: number;
  exp: number;
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createAccessToken(
  userId: number,
  ttlSeconds = SESSION_TTL_SECONDS,
): Promise<string> {
  const rawToken = `hs_${crypto.randomBytes(32).toString('base64url')}`;
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = nowSec + ttlSeconds;
  await db.insert(userSessions).values({
    tokenHash: hashSessionToken(rawToken),
    userId,
    expiresAt,
    revokedAt: null,
    createdAt: new Date().toISOString(),
  });
  return rawToken;
}

export async function revokeAccessToken(token: string): Promise<void> {
  if (!token || !token.startsWith('hs_')) return;
  const tokenHash = hashSessionToken(token);
  sessionCache.delete(tokenHash);
  await db
    .update(userSessions)
    .set({revokedAt: new Date().toISOString()})
    .where(and(eq(userSessions.tokenHash, tokenHash), isNull(userSessions.revokedAt)));
}

export async function revokeAllUserSessions(userId: number): Promise<void> {
  invalidateAuthUserCache(userId);
  await db
    .update(userSessions)
    .set({revokedAt: new Date().toISOString()})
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

export function createDepartmentLinkToken(userId: number, ttlSeconds = 1800): string {
  const payload = {
    purpose: 'dept_link' as const,
    uid: userId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecretSync())
    .update(`dept_link:${encoded}`)
    .digest('base64url');
  return `dlt_${encoded}.${sig}`;
}

export function verifyDepartmentLinkToken(token: string): number | null {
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
    return parsed.uid;
  } catch {
    return null;
  }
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

function isSameOriginSafeForCookieMutation(req: Request): boolean {
  const xRequestedWith = req.headers['x-requested-with'];
  if (typeof xRequestedWith === 'string' && xRequestedWith.trim().length > 0) {
    return true;
  }
  const originHeader = req.headers.origin;
  if (typeof originHeader !== 'string' || !originHeader) {
    return false;
  }
  try {
    const originHost = new URL(originHeader).host;
    const forwardedHost = req.headers['x-forwarded-host'];
    const targetHost =
      (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host;
    return Boolean(targetHost && originHost === targetHost);
  } catch {
    return false;
  }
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
    location: row.location,
    role: row.role,
    departmentId: row.departmentId,
    permissions: parsePermissions(row.permissions),
    isPrimaryAdmin: primaryAdminId !== null && row.id === primaryAdminId,
    avatarColor: row.avatarColor,
    avatarUrl: row.avatarUrl || null,
    faceReferenceUrl: row.faceReferenceUrl || null,
    faceCapturedAt: row.faceCapturedAt || null,
    hasFaceReference: Boolean(row.faceReferenceUrl),
    emailNotifications: Boolean(row.emailNotifications),
    pushNotifications: Boolean(row.pushNotifications),
    isBlocked: Boolean(row.isBlocked),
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
