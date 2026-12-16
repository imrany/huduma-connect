import crypto from 'crypto';
import {and, eq, inArray} from 'drizzle-orm';
import nodemailer, {type Transporter} from 'nodemailer';
import * as webpush from 'web-push';
import {db, getAppConfigMap, setAppConfigValue} from '../src/db/index.ts';
import {emailLogs, pushSubscriptions, users} from '../src/db/schema.ts';
import {decryptText, encryptText, isEncryptionKeyConfigured} from './crypto.ts';
import {isUserActivelyUsingApp} from './ws.ts';

let vapidInitialized = false;
let cachedPublicKey = '';
let cachedVapidSignature = '';
let initWebPushPromise: Promise<string | null> | null = null;
let cachedTransporter: Transporter | null = null;
let cachedSmtpSignature = '';

const UNREADABLE_ENCRYPTED_MARKER = '[Encrypted text unavailable]';

export function isValidVapidSubject(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('mailto:')) {
    const email = trimmed.slice('mailto:'.length).trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }
  if (trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' && Boolean(parsed.hostname);
    } catch {
      return false;
    }
  }
  return false;
}

async function getEmailSettings() {
  const cfg = await getAppConfigMap();
  const host = (cfg.smtp_host || process.env.SMTP_HOST || '').trim();
  const portRaw = (cfg.smtp_port || process.env.SMTP_PORT || '587').trim();
  const port = Number(portRaw) || 587;
  const user = (cfg.smtp_user || process.env.SMTP_USER || '').trim();
  const decryptedPass = decryptText(cfg.smtp_pass || '');
  const pass = (
    (decryptedPass && decryptedPass !== UNREADABLE_ENCRYPTED_MARKER ? decryptedPass : '') ||
    process.env.SMTP_PASS ||
    ''
  ).trim();
  const from = (cfg.smtp_from || process.env.SMTP_FROM || (user ? `Huduma Hub <${user}>` : '')).trim();
  const secure = cfg.smtp_secure !== undefined ? cfg.smtp_secure === 'true' : port === 465;
  const hasEnvSmtp = Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim(),
  );
  const enabled =
    cfg.email_enabled !== undefined ? cfg.email_enabled === 'true' : hasEnvSmtp;

  return {host, port, user, pass, from, secure, enabled};
}

export function computeSmtpConfigSignature(s: {
  enabled: boolean;
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  secure: boolean;
}): string {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        enabled: Boolean(s.enabled),
        host: s.host.trim().toLowerCase(),
        port: Number(s.port) || 587,
        user: s.user.trim(),
        pass: s.pass,
        from: s.from.trim(),
        secure: Boolean(s.secure),
      }),
    )
    .digest('hex');
}

export async function isEmailConfigured(): Promise<boolean> {
  const s = await getEmailSettings();
  return Boolean(s.enabled && s.host && s.user && s.pass);
}

export async function getSmtpTestStatus(): Promise<{
  smtpTested: boolean;
  smtpTestedAt: string | null;
  smtpTestedRecipient: string;
}> {
  const s = await getEmailSettings();
  if (!(s.enabled && s.host && s.user && s.pass)) {
    return {smtpTested: false, smtpTestedAt: null, smtpTestedRecipient: ''};
  }
  const cfg = await getAppConfigMap();
  const activeSig = computeSmtpConfigSignature(s);
  if (!cfg.smtp_tested_signature || cfg.smtp_tested_signature !== activeSig) {
    return {smtpTested: false, smtpTestedAt: null, smtpTestedRecipient: ''};
  }
  return {
    smtpTested: true,
    smtpTestedAt: cfg.smtp_tested_at || null,
    smtpTestedRecipient: cfg.smtp_tested_recipient || '',
  };
}

export async function isSmtpTested(): Promise<boolean> {
  const status = await getSmtpTestStatus();
  return status.smtpTested;
}

export async function clearSmtpTested(): Promise<void> {
  await setAppConfigValue('smtp_tested_signature', '');
  await setAppConfigValue('smtp_tested_at', '');
  await setAppConfigValue('smtp_tested_recipient', '');
}

export async function markSmtpTested(recipient: string): Promise<{
  smtpTestedAt: string;
  smtpTestedRecipient: string;
}> {
  const s = await getEmailSettings();
  const activeSig = computeSmtpConfigSignature(s);
  const now = new Date().toISOString();
  await setAppConfigValue('smtp_tested_signature', activeSig);
  await setAppConfigValue('smtp_tested_at', now);
  await setAppConfigValue('smtp_tested_recipient', recipient.trim());
  return {
    smtpTestedAt: now,
    smtpTestedRecipient: recipient.trim(),
  };
}

function resolveDefaultVapidSubject(cfg: Record<string, string>): string {
  const configured = (cfg.vapid_subject || process.env.VAPID_SUBJECT || '').trim();
  if (configured) return configured;
  const supportEmail = (cfg.support_email || '').trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
    return `mailto:${supportEmail}`;
  }
  return 'mailto:support@hudumacentre.go.ke';
}

async function getWebPushSettings() {
  const cfg = await getAppConfigMap();
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim() || '';
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim() || '';
  const hasEnvPush = Boolean(envPublic && envPrivate);
  const enabled =
    cfg.webpush_enabled !== undefined ? cfg.webpush_enabled === 'true' : true;
  const subject = resolveDefaultVapidSubject(cfg);
  const publicKey = envPublic || (cfg.vapid_public_key || '').trim();
  const rawStoredPrivate = (cfg.vapid_private_key || '').trim();
  const decryptedPrivate = rawStoredPrivate ? decryptText(rawStoredPrivate) : '';
  const validStoredPrivate =
    decryptedPrivate &&
    decryptedPrivate !== UNREADABLE_ENCRYPTED_MARKER &&
    !decryptedPrivate.startsWith('enc:v1:')
      ? decryptedPrivate.trim()
      : '';
  const privateKey = envPrivate || validStoredPrivate;
  return {enabled, subject, publicKey, privateKey, hasEnvPush};
}

export async function isWebPushConfigured(): Promise<boolean> {
  const wp = await getWebPushSettings();
  if (!wp.enabled) return false;
  return isValidVapidSubject(wp.subject) || Boolean(wp.hasEnvPush);
}

export async function getWebPushAdminStatus(): Promise<{
  vapidKeysConfigured: boolean;
  vapidKeySource: 'env' | 'generated' | 'none';
  vapidPublicKeyPreview: string;
}> {
  const wp = await getWebPushSettings();
  if (wp.hasEnvPush) {
    return {
      vapidKeysConfigured: true,
      vapidKeySource: 'env',
      vapidPublicKeyPreview:
        wp.publicKey.length > 18
          ? `${wp.publicKey.slice(0, 10)}…${wp.publicKey.slice(-6)}`
          : wp.publicKey,
    };
  }
  if (wp.publicKey && wp.privateKey) {
    return {
      vapidKeysConfigured: true,
      vapidKeySource: 'generated',
      vapidPublicKeyPreview:
        wp.publicKey.length > 18
          ? `${wp.publicKey.slice(0, 10)}…${wp.publicKey.slice(-6)}`
          : wp.publicKey,
    };
  }
  return {
    vapidKeysConfigured: false,
    vapidKeySource: 'none',
    vapidPublicKeyPreview: '',
  };
}

export function resetNotificationTransporter(): void {
  cachedTransporter = null;
  cachedSmtpSignature = '';
  vapidInitialized = false;
  cachedPublicKey = '';
  cachedVapidSignature = '';
}

async function generateAndPersistVapidKeys(): Promise<{publicKey: string; privateKey: string}> {
  const generated = webpush.generateVAPIDKeys();
  await setAppConfigValue('vapid_public_key', generated.publicKey);
  await setAppConfigValue('vapid_private_key', encryptText(generated.privateKey));
  return generated;
}

export async function initWebPush(): Promise<string | null> {
  if (initWebPushPromise) {
    return initWebPushPromise;
  }

  initWebPushPromise = (async () => {
    if (!(await isWebPushConfigured())) {
      vapidInitialized = false;
      cachedPublicKey = '';
      cachedVapidSignature = '';
      return null;
    }

    const wp = await getWebPushSettings();
    let publicKey = wp.publicKey;
    let privateKey = wp.privateKey;
    const subject = isValidVapidSubject(wp.subject)
      ? wp.subject
      : 'mailto:support@hudumacentre.go.ke';

    if (!publicKey || !privateKey) {
      if (!isEncryptionKeyConfigured()) {
        return null;
      }
      const generated = await generateAndPersistVapidKeys();
      publicKey = generated.publicKey;
      privateKey = generated.privateKey;
    }

    const sig = `${subject}|${publicKey}`;
    if (vapidInitialized && cachedPublicKey && cachedVapidSignature === sig) {
      return cachedPublicKey;
    }

    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
    } catch {
      if (wp.hasEnvPush || !isEncryptionKeyConfigured()) {
        vapidInitialized = false;
        cachedPublicKey = '';
        cachedVapidSignature = '';
        return null;
      }
      const regenerated = await generateAndPersistVapidKeys();
      publicKey = regenerated.publicKey;
      privateKey = regenerated.privateKey;
      try {
        webpush.setVapidDetails(subject, publicKey, privateKey);
      } catch (err) {
        console.warn('Web Push VAPID initialization failed:', err);
        vapidInitialized = false;
        cachedPublicKey = '';
        cachedVapidSignature = '';
        return null;
      }
    }

    cachedPublicKey = publicKey;
    cachedVapidSignature = `${subject}|${publicKey}`;
    vapidInitialized = true;
    return cachedPublicKey;
  })().finally(() => {
    initWebPushPromise = null;
  });

  return initWebPushPromise;
}

async function getMailTransporter(): Promise<{transporter: Transporter; from: string} | null> {
  const s = await getEmailSettings();
  if (!s.enabled || !s.host || !s.user || !s.pass) {
    return null;
  }

  const signature = computeSmtpConfigSignature(s);
  if (!cachedTransporter || cachedSmtpSignature !== signature) {
    cachedTransporter = nodemailer.createTransport({
      host: s.host,
      port: s.port,
      secure: s.secure,
      auth: {user: s.user, pass: s.pass},
    });
    cachedSmtpSignature = signature;
  }

  return {
    transporter: cachedTransporter,
    from: s.from || `Huduma Hub <${s.user}>`,
  };
}

export async function sendSmtpTestEmail(params: {
  to: string;
  appName: string;
  subject?: string;
  text?: string;
  html?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  smtpTestedAt?: string;
  smtpTestedRecipient?: string;
}> {
  const s = await getEmailSettings();
  if (!s.enabled) {
    return {ok: false, error: 'Email notifications (SMTP) are currently disabled in settings.'};
  }
  if (!s.host || !s.user || !s.pass) {
    return {
      ok: false,
      error: 'Complete the SMTP host, username, and password and save settings before testing.',
    };
  }

  const recipient = params.to.trim();
  const from = s.from || `Huduma Hub <${s.user}>`;
  const subject = params.subject || `[${params.appName}] SMTP Configuration Test`;
  const text =
    params.text ||
    `Your SMTP configuration for ${params.appName} is working. Sign-up email verification and Email OTP 2FA can now send verification codes through ${s.host}:${s.port}.`;
  const html =
    params.html ||
    `<p>Your SMTP configuration for <strong>Huduma Hub</strong> is verified and working.</p><p>Sign-up email verification and Email OTP two-factor authentication can now send messages through this mail server.</p>`;

  const transporter = nodemailer.createTransport({
    host: s.host,
    port: s.port,
    secure: s.secure,
    auth: {user: s.user, pass: s.pass},
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 12000,
  });

  const now = new Date().toISOString();
  try {
    await transporter.verify();
    await transporter.sendMail({
      from,
      to: recipient,
      subject,
      text,
      html,
    });
    cachedTransporter = transporter;
    cachedSmtpSignature = computeSmtpConfigSignature(s);

    await db.insert(emailLogs).values({
      recipientEmail: recipient,
      subject,
      bodyPreview: text.slice(0, 220),
      status: 'delivered',
      previewUrl: null,
      createdAt: now,
    });

    const tested = await markSmtpTested(recipient);
    return {
      ok: true,
      smtpTestedAt: tested.smtpTestedAt,
      smtpTestedRecipient: tested.smtpTestedRecipient,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'SMTP verification failed';
    await clearSmtpTested();
    await db.insert(emailLogs).values({
      recipientEmail: recipient,
      subject,
      bodyPreview: `SMTP test failed: ${message}`.slice(0, 220),
      status: 'failed',
      previewUrl: null,
      createdAt: now,
    });
    return {
      ok: false,
      error: message,
    };
  }
}

export async function sendEmailNotification(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}) {
  const resolved = await getMailTransporter();
  if (!resolved) {
    return {ok: false, previewUrl: null, skipped: true};
  }

  const now = new Date().toISOString();
  try {
    await resolved.transporter.sendMail({
      from: resolved.from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });

    await db.insert(emailLogs).values({
      recipientEmail: params.to,
      subject: params.subject,
      bodyPreview: params.text.slice(0, 220),
      status: 'delivered',
      previewUrl: null,
      createdAt: now,
    });

    return {ok: true, previewUrl: null, skipped: false};
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Mail dispatch failed';
    await db.insert(emailLogs).values({
      recipientEmail: params.to,
      subject: params.subject,
      bodyPreview: `${params.text.slice(0, 160)} (${message})`,
      status: 'failed',
      previewUrl: null,
      createdAt: now,
    });
    return {ok: false, previewUrl: null, skipped: false};
  }
}

export interface PushDispatchReport {
  sent: number;
  attempted: number;
  failed: number;
  lastError: string | null;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  url: string;
  channelSlug?: string;
  tag?: string;
  alwaysShow?: boolean;
}

export interface PushDispatchOptions {
  skipIfActive?: boolean;
  alwaysShow?: boolean;
}

export async function sendPushToUsersWithReport(
  userIds: number[],
  payload: PushNotificationPayload,
  options?: PushDispatchOptions,
): Promise<PushDispatchReport> {
  const uniqueUserIds = Array.from(new Set(userIds)).filter(
    (id) => Number.isFinite(id) && id > 0,
  );
  if (uniqueUserIds.length === 0 || !(await isWebPushConfigured())) {
    return {sent: 0, attempted: 0, failed: 0, lastError: null};
  }

  const skipIfActive = options?.skipIfActive !== false;
  const targetUserIds = skipIfActive
    ? uniqueUserIds.filter((id) => !isUserActivelyUsingApp(id))
    : uniqueUserIds;

  if (targetUserIds.length === 0) {
    return {sent: 0, attempted: 0, failed: 0, lastError: null};
  }

  const publicKey = await initWebPush();
  if (!publicKey) {
    return {
      sent: 0,
      attempted: 0,
      failed: 0,
      lastError: 'Web Push VAPID keys are not initialized.',
    };
  }

  const eligibleRows = await db
    .select({
      id: users.id,
      pushNotifications: users.pushNotifications,
      isBlocked: users.isBlocked,
    })
    .from(users)
    .where(and(inArray(users.id, targetUserIds), eq(users.isBlocked, false)));

  const eligibleUsers = eligibleRows
    .filter((u) => u.pushNotifications)
    .map((u) => u.id);

  if (eligibleUsers.length === 0) {
    return {sent: 0, attempted: 0, failed: 0, lastError: null};
  }

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, eligibleUsers));

  if (subs.length === 0) {
    return {sent: 0, attempted: 0, failed: 0, lastError: null};
  }

  let sentCount = 0;
  let failedCount = 0;
  let lastError: string | null = null;
  const serialized = JSON.stringify({
    ...payload,
    ...(options?.alwaysShow ? {alwaysShow: true} : {}),
  });

  await Promise.all(
    subs.map(async (sub) => {
      if (
        !sub.endpoint ||
        !sub.p256dh ||
        !sub.auth ||
        sub.p256dh === UNREADABLE_ENCRYPTED_MARKER ||
        sub.auth === UNREADABLE_ENCRYPTED_MARKER
      ) {
        failedCount += 1;
        lastError = 'Stored push subscription keys are invalid; please re-enable notifications.';
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
        return;
      }

      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          serialized,
        );
        sentCount += 1;
      } catch (err: unknown) {
        failedCount += 1;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? (err as {statusCode?: number}).statusCode
            : undefined;
        const message =
          err instanceof Error
            ? err.message
            : typeof err === 'object' && err !== null && 'body' in err
              ? String((err as {body?: unknown}).body || 'Push delivery failed')
              : 'Push delivery failed';
        lastError = statusCode ? `Push service responded with HTTP ${statusCode}: ${message}` : message;
        console.warn(`Web Push send failed (sub #${sub.id}, status=${statusCode ?? 'unknown'}): ${message}`);
        if (
          statusCode === 400 ||
          statusCode === 401 ||
          statusCode === 403 ||
          statusCode === 404 ||
          statusCode === 410
        ) {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
        }
      }
    }),
  );

  return {
    sent: sentCount,
    attempted: subs.length,
    failed: failedCount,
    lastError,
  };
}

export async function sendPushToUsers(
  userIds: number[],
  payload: PushNotificationPayload,
  options?: PushDispatchOptions,
): Promise<number> {
  const report = await sendPushToUsersWithReport(userIds, payload, options);
  return report.sent;
}
