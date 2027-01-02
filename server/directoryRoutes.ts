import crypto from 'crypto';
import type {Express, NextFunction, Request, Response} from 'express';
import {getAppConfigMap, setAppConfigValue} from '../src/db/index.ts';
import {createRateLimiter} from './rate-limit.ts';

type AdvisorySeverity = 'info' | 'warning' | 'urgent';
type FeedbackRating = 'accurate' | 'missing' | 'outdated';

interface StoredAdvisory {
  id: string;
  title: string;
  detail: string;
  severity: AdvisorySeverity;
  updatedAt: string;
}

interface StoredFeedbackEntry {
  id: string;
  scopeKey: string;
  rating: FeedbackRating;
  note?: string;
  createdAt: string;
}

interface StoredCentreProfile {
  centreId?: string;
  centerName: string;
  centerLocation: string;
  serviceHours: string;
  supportPhone: string;
  supportEmail: string;
}

interface StoredCounterOverride {
  counterNumber: string;
  floorWing: string;
  status?: 'open' | 'busy' | 'unavailable';
}

interface StoredPasscodeHash {
  salt: string;
  hash: string;
}

const KEY_PROFILE = 'directory_centre_profile_v1';
const KEY_COUNTERS = 'directory_counter_overrides_v1';
const KEY_ADVISORIES = 'directory_advisories_v1';
const KEY_FEEDBACK = 'directory_feedback_v1';
const KEY_UPDATED_AT = 'directory_updated_at_v1';
const KEY_CM_PASSCODE_HASH = 'directory_cm_passcode_hash_v1';

// Ephemeral fallback signing key when SESSION_SECRET isn't set in env
const SIGNING_KEY = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function hashPasscode(passcode: string): StoredPasscodeHash {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return {salt, hash};
}

function verifyPasscodeHash(passcode: string, stored: StoredPasscodeHash): boolean {
  try {
    const expected = Buffer.from(stored.hash, 'hex');
    const actual = crypto.scryptSync(passcode, stored.salt, 64);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function verifyEnvPasscode(candidate: string, envPasscode: string): boolean {
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(envPasscode, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function signCmToken(): string {
  const exp = Date.now() + TOKEN_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('base64url');
  const payload = `${exp}.${nonce}`;
  const sig = crypto.createHmac('sha256', SIGNING_KEY).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyCmToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  if (!expStr || !nonce || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const payload = `${expStr}.${nonce}`;
  const expectedSig = crypto.createHmac('sha256', SIGNING_KEY).update(payload).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function requireCmAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  if (!token || !verifyCmToken(token)) {
    res.status(401).json({error: 'Centre Manager sign-in required.'});
    return;
  }
  next();
}

function summarizeFeedback(entries: StoredFeedbackEntry[]) {
  return entries.reduce(
    (acc, item) => {
      acc.total += 1;
      if (item.rating === 'accurate' || item.rating === 'missing' || item.rating === 'outdated') {
        acc[item.rating] += 1;
      }
      return acc;
    },
    {total: 0, accurate: 0, missing: 0, outdated: 0},
  );
}

async function touchUpdatedAt(): Promise<string> {
  const now = new Date().toISOString();
  await setAppConfigValue(KEY_UPDATED_AT, now);
  return now;
}

export function registerDirectoryRoutes(app: Express): void {
  const authLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 20,
    keyPrefix: 'dir-cm-auth',
    message: 'Too many sign-in attempts. Please wait a few minutes and try again.',
  });
  const feedbackLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 40,
    keyPrefix: 'dir-feedback',
    message: 'Too many feedback submissions. Please try again shortly.',
  });

  // Public read: citizens get live centre profile, counters, advisories, and feedback totals
  app.get('/api/directory/public', async (_req: Request, res: Response) => {
    try {
      const cfg = await getAppConfigMap();
      const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
      const claimed = safeParseJson<StoredPasscodeHash | null>(cfg[KEY_CM_PASSCODE_HASH], null);
      const profile = safeParseJson<StoredCentreProfile | null>(cfg[KEY_PROFILE], null);
      const counterOverrides = safeParseJson<Record<string, StoredCounterOverride>>(
        cfg[KEY_COUNTERS],
        {},
      );
      const advisories = safeParseJson<StoredAdvisory[]>(cfg[KEY_ADVISORIES], []);
      const feedback = safeParseJson<StoredFeedbackEntry[]>(cfg[KEY_FEEDBACK], []);

      res.setHeader('Cache-Control', 'no-cache');
      res.json({
        centreProfile: profile,
        counterOverrides:
          counterOverrides && typeof counterOverrides === 'object' ? counterOverrides : {},
        advisories: Array.isArray(advisories) ? advisories : [],
        feedbackSummary: summarizeFeedback(Array.isArray(feedback) ? feedback : []),
        updatedAt: cfg[KEY_UPDATED_AT] || null,
        cmMode: envPasscode ? 'env' : claimed?.hash ? 'claimed' : 'setup',
      });
    } catch {
      res.status(500).json({error: 'Could not load centre directory updates.'});
    }
  });

  // Anonymous citizen checklist feedback
  app.post('/api/directory/feedback', feedbackLimiter, async (req: Request, res: Response) => {
    try {
      const scopeKey = cleanText(req.body?.scopeKey, 80);
      const rating = req.body?.rating;
      const note = cleanText(req.body?.note, 300);

      if (!scopeKey || !/^[a-z0-9_-]+$/i.test(scopeKey)) {
        res.status(400).json({error: 'Invalid service reference.'});
        return;
      }
      if (rating !== 'accurate' && rating !== 'missing' && rating !== 'outdated') {
        res.status(400).json({error: 'Invalid feedback rating.'});
        return;
      }

      const cfg = await getAppConfigMap();
      const existing = safeParseJson<StoredFeedbackEntry[]>(cfg[KEY_FEEDBACK], []);
      const entry: StoredFeedbackEntry = {
        id: `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        scopeKey,
        rating,
        ...(note ? {note} : {}),
        createdAt: new Date().toISOString(),
      };
      const next = [entry, ...(Array.isArray(existing) ? existing : [])].slice(0, 500);
      await setAppConfigValue(KEY_FEEDBACK, JSON.stringify(next));
      res.status(201).json({ok: true, summary: summarizeFeedback(next)});
    } catch {
      res.status(500).json({error: 'Could not record feedback.'});
    }
  });

  // CM auth status
  app.get('/api/directory/cm/status', async (_req: Request, res: Response) => {
    try {
      const cfg = await getAppConfigMap();
      const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
      const claimed = safeParseJson<StoredPasscodeHash | null>(cfg[KEY_CM_PASSCODE_HASH], null);
      res.json({
        mode: envPasscode ? 'env' : claimed?.hash ? 'claimed' : 'setup',
      });
    } catch {
      res.status(500).json({error: 'Unable to check Centre Manager status.'});
    }
  });

  // First-run one-time passcode claim (locks itself immediately once claimed or if ADMIN_PASSCODE is configured)
  app.post('/api/directory/cm/claim', authLimiter, async (req: Request, res: Response) => {
    try {
      const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
      if (envPasscode) {
        res.status(409).json({
          error: 'A Centre Manager passcode is already configured on the server.',
        });
        return;
      }
      const cfg = await getAppConfigMap();
      const existing = safeParseJson<StoredPasscodeHash | null>(cfg[KEY_CM_PASSCODE_HASH], null);
      if (existing?.hash) {
        res.status(409).json({
          error: 'Centre Manager passcode has already been set. Please sign in.',
        });
        return;
      }
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
      if (passcode.length < 6 || passcode.length > 128) {
        res.status(400).json({error: 'Choose a passcode between 6 and 128 characters.'});
        return;
      }
      const hashed = hashPasscode(passcode);
      await setAppConfigValue(KEY_CM_PASSCODE_HASH, JSON.stringify(hashed));
      res.status(201).json({token: signCmToken(), expiresInMs: TOKEN_TTL_MS, mode: 'claimed'});
    } catch {
      res.status(500).json({error: 'Could not save Centre Manager passcode.'});
    }
  });

  // CM sign-in (ADMIN_PASSCODE in env always overrides any claimed fallback hash)
  app.post('/api/directory/cm/login', authLimiter, async (req: Request, res: Response) => {
    try {
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
      if (!passcode) {
        res.status(400).json({error: 'Enter the Centre Manager passcode.'});
        return;
      }

      const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
      if (envPasscode) {
        if (!verifyEnvPasscode(passcode, envPasscode)) {
          res.status(401).json({error: 'Incorrect passcode.'});
          return;
        }
        res.json({token: signCmToken(), expiresInMs: TOKEN_TTL_MS, mode: 'env'});
        return;
      }

      const cfg = await getAppConfigMap();
      const claimed = safeParseJson<StoredPasscodeHash | null>(cfg[KEY_CM_PASSCODE_HASH], null);
      if (!claimed?.hash || !verifyPasscodeHash(passcode, claimed)) {
        res.status(401).json({error: 'Incorrect passcode.'});
        return;
      }
      res.json({token: signCmToken(), expiresInMs: TOKEN_TTL_MS, mode: 'claimed'});
    } catch {
      res.status(500).json({error: 'Sign-in failed.'});
    }
  });

  // Protected CM mutations
  app.put('/api/directory/cm/profile', requireCmAuth, async (req: Request, res: Response) => {
    try {
      const profile: StoredCentreProfile = {
        centreId: cleanText(req.body?.centreId, 60) || undefined,
        centerName: cleanText(req.body?.centerName, 120) || 'Huduma Centre',
        centerLocation: cleanText(req.body?.centerLocation, 140),
        serviceHours: cleanText(req.body?.serviceHours, 120),
        supportPhone: cleanText(req.body?.supportPhone, 40),
        supportEmail: cleanText(req.body?.supportEmail, 120),
      };
      await setAppConfigValue(KEY_PROFILE, JSON.stringify(profile));
      const updatedAt = await touchUpdatedAt();
      res.json({centreProfile: profile, updatedAt});
    } catch {
      res.status(500).json({error: 'Could not update centre profile.'});
    }
  });

  app.put('/api/directory/cm/counters', requireCmAuth, async (req: Request, res: Response) => {
    try {
      const raw = req.body?.counterOverrides;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        res.status(400).json({error: 'Invalid counter mapping payload.'});
        return;
      }
      const sanitized: Record<string, StoredCounterOverride> = {};
      for (const [agencyId, value] of Object.entries(raw as Record<string, unknown>)) {
        if (!/^[a-z0-9_-]{1,40}$/i.test(agencyId)) continue;
        if (!value || typeof value !== 'object') continue;
        const v = value as Record<string, unknown>;
        const status =
          v.status === 'busy' || v.status === 'unavailable' ? v.status : 'open';
        sanitized[agencyId] = {
          counterNumber: cleanText(v.counterNumber, 30),
          floorWing: cleanText(v.floorWing, 80),
          status,
        };
      }
      await setAppConfigValue(KEY_COUNTERS, JSON.stringify(sanitized));
      const updatedAt = await touchUpdatedAt();
      res.json({counterOverrides: sanitized, updatedAt});
    } catch {
      res.status(500).json({error: 'Could not save counter numbers.'});
    }
  });

  app.post('/api/directory/cm/advisories', requireCmAuth, async (req: Request, res: Response) => {
    try {
      const title = cleanText(req.body?.title, 120);
      const detail = cleanText(req.body?.detail, 400);
      const severity: AdvisorySeverity =
        req.body?.severity === 'warning' || req.body?.severity === 'urgent'
          ? req.body.severity
          : 'info';
      if (!title || !detail) {
        res.status(400).json({error: 'Headline and details are required.'});
        return;
      }
      const cfg = await getAppConfigMap();
      const existing = safeParseJson<StoredAdvisory[]>(cfg[KEY_ADVISORIES], []);
      const advisory: StoredAdvisory = {
        id: `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        title,
        detail,
        severity,
        updatedAt: new Date().toISOString(),
      };
      const next = [advisory, ...(Array.isArray(existing) ? existing : [])].slice(0, 12);
      await setAppConfigValue(KEY_ADVISORIES, JSON.stringify(next));
      const updatedAt = await touchUpdatedAt();
      res.status(201).json({advisory, advisories: next, updatedAt});
    } catch {
      res.status(500).json({error: 'Could not publish notice.'});
    }
  });

  app.delete(
    '/api/directory/cm/advisories/:id',
    requireCmAuth,
    async (req: Request, res: Response) => {
      try {
        const id = cleanText(req.params.id, 60);
        const cfg = await getAppConfigMap();
        const existing = safeParseJson<StoredAdvisory[]>(cfg[KEY_ADVISORIES], []);
        const next = (Array.isArray(existing) ? existing : []).filter((a) => a.id !== id);
        await setAppConfigValue(KEY_ADVISORIES, JSON.stringify(next));
        const updatedAt = await touchUpdatedAt();
        res.json({advisories: next, updatedAt});
      } catch {
        res.status(500).json({error: 'Could not remove notice.'});
      }
    },
  );

  app.get('/api/directory/cm/feedback', requireCmAuth, async (_req: Request, res: Response) => {
    try {
      const cfg = await getAppConfigMap();
      const feedback = safeParseJson<StoredFeedbackEntry[]>(cfg[KEY_FEEDBACK], []);
      const list = Array.isArray(feedback) ? feedback : [];
      res.json({feedback: list, summary: summarizeFeedback(list)});
    } catch {
      res.status(500).json({error: 'Could not load citizen feedback.'});
    }
  });

  app.delete('/api/directory/cm/feedback', requireCmAuth, async (_req: Request, res: Response) => {
    try {
      await setAppConfigValue(KEY_FEEDBACK, '[]');
      res.json({ok: true});
    } catch {
      res.status(500).json({error: 'Could not clear feedback.'});
    }
  });

  app.put(
    '/api/directory/cm/passcode',
    authLimiter,
    requireCmAuth,
    async (req: Request, res: Response) => {
      try {
        const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
        if (envPasscode) {
          res.status(409).json({
            error:
              'Passcode is managed by the ADMIN_PASSCODE environment variable on the server.',
          });
          return;
        }
        const currentPasscode =
          typeof req.body?.currentPasscode === 'string'
            ? req.body.currentPasscode.trim()
            : '';
        const newPasscode =
          typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';
        if (newPasscode.length < 6 || newPasscode.length > 128) {
          res.status(400).json({error: 'New passcode must be between 6 and 128 characters.'});
          return;
        }
        const cfg = await getAppConfigMap();
        const claimed = safeParseJson<StoredPasscodeHash | null>(
          cfg[KEY_CM_PASSCODE_HASH],
          null,
        );
        if (claimed?.hash && !verifyPasscodeHash(currentPasscode, claimed)) {
          res.status(401).json({error: 'Current passcode is incorrect.'});
          return;
        }
        const hashed = hashPasscode(newPasscode);
        await setAppConfigValue(KEY_CM_PASSCODE_HASH, JSON.stringify(hashed));
        res.json({ok: true, token: signCmToken(), expiresInMs: TOKEN_TTL_MS});
      } catch {
        res.status(500).json({error: 'Could not update passcode.'});
      }
    },
  );
}
