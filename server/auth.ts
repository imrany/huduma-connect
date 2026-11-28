import crypto from 'crypto';
import {and, eq, isNull} from 'drizzle-orm';
import type {NextFunction, Request, Response} from 'express';
import {db} from '../src/db/index.ts';
import {recoveryCodes, users, type UserRole} from '../src/db/schema.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length > 0 ? configured : EPHEMERAL_SECRET;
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
  avatarColor: string;
  emailNotifications: boolean;
  pushNotifications: boolean;
  isBlocked: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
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

export function createAccessToken(userId: number, ttlSeconds = 60 * 60 * 24 * 7): string {
  const payload: TokenPayload = {
    uid: userId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAccessToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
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

export function signUploadFilename(filename: string): string {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30; // 30 days
  const data = `${filename}:${exp}`;
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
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
    .createHmac('sha256', getSigningSecret())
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
  db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId)).run();
  const plainCodes: string[] = [];
  const now = new Date().toISOString();

  for (let i = 0; i < count; i++) {
    const partA = formatRecoveryChunk(crypto.randomBytes(4));
    const partB = formatRecoveryChunk(crypto.randomBytes(4));
    const code = `HC-${partA}-${partB}`;
    const codeHash = await hashPassword(code);
    db.insert(recoveryCodes)
      .values({
        userId,
        codeHash,
        usedAt: null,
        createdAt: now,
      })
      .run();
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

  const unusedRows = db
    .select()
    .from(recoveryCodes)
    .where(and(eq(recoveryCodes.userId, userId), isNull(recoveryCodes.usedAt)))
    .all();

  for (const row of unusedRows) {
    const matches = await verifyPassword(normalized, row.codeHash);
    if (matches) {
      db.update(recoveryCodes)
        .set({usedAt: new Date().toISOString()})
        .where(eq(recoveryCodes.id, row.id))
        .run();
      return true;
    }
  }
  return false;
}

export function loadUserById(userId: number): AuthUser | null {
  const row = db.select().from(users).where(eq(users.id, userId)).get();
  if (!row) {
    return null;
  }
  return {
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
    avatarColor: row.avatarColor,
    emailNotifications: row.emailNotifications,
    pushNotifications: row.pushNotifications,
    isBlocked: Boolean(row.isBlocked),
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({error: 'Authentication required'});
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    res.status(401).json({error: 'Invalid or expired session token'});
    return;
  }
  const user = loadUserById(payload.uid);
  if (!user) {
    res.status(401).json({error: 'Account not found'});
    return;
  }
  if (user.isBlocked) {
    res.status(403).json({error: 'Your account has been blocked by the centre administrator.'});
    return;
  }
  req.user = user;
  next();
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
