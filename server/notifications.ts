import {eq, inArray} from 'drizzle-orm';
import nodemailer, {type Transporter} from 'nodemailer';
import * as webpush from 'web-push';
import {db, getAppConfigMap, setAppConfigValue} from '../src/db/index.ts';
import {emailLogs, pushSubscriptions, users} from '../src/db/schema.ts';
import {decryptText, encryptText} from './crypto.ts';

let vapidInitialized = false;
let cachedPublicKey = '';
let cachedVapidSignature = '';
let cachedTransporter: Transporter | null = null;
let cachedSmtpSignature = '';

async function getEmailSettings() {
  const cfg = await getAppConfigMap();
  const host = (cfg.smtp_host || process.env.SMTP_HOST || '').trim();
  const portRaw = (cfg.smtp_port || process.env.SMTP_PORT || '587').trim();
  const port = Number(portRaw) || 587;
  const user = (cfg.smtp_user || process.env.SMTP_USER || '').trim();
  const pass = (decryptText(cfg.smtp_pass || '') || process.env.SMTP_PASS || '').trim();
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

export async function isEmailConfigured(): Promise<boolean> {
  const s = await getEmailSettings();
  return Boolean(s.enabled && s.host && s.user && s.pass);
}

async function getWebPushSettings() {
  const cfg = await getAppConfigMap();
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim() || '';
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim() || '';
  const hasEnvPush = Boolean(envPublic && envPrivate);
  const enabled =
    cfg.webpush_enabled !== undefined ? cfg.webpush_enabled === 'true' : hasEnvPush;
  const subject = (cfg.vapid_subject || process.env.VAPID_SUBJECT || '').trim();
  const publicKey = envPublic || (cfg.vapid_public_key || '').trim();
  const privateKey = envPrivate || decryptText((cfg.vapid_private_key || '').trim());
  return {enabled, subject, publicKey, privateKey, hasEnvPush};
}

export async function isWebPushConfigured(): Promise<boolean> {
  const wp = await getWebPushSettings();
  if (!wp.enabled) return false;
  return Boolean(wp.subject || wp.hasEnvPush);
}

export function resetNotificationTransporter(): void {
  cachedTransporter = null;
  cachedSmtpSignature = '';
  vapidInitialized = false;
  cachedPublicKey = '';
  cachedVapidSignature = '';
}

export async function initWebPush(): Promise<string | null> {
  if (!(await isWebPushConfigured())) {
    vapidInitialized = false;
    cachedPublicKey = '';
    cachedVapidSignature = '';
    return null;
  }

  const wp = await getWebPushSettings();
  let publicKey = wp.publicKey;
  let privateKey = wp.privateKey;
  const subject = wp.subject || 'mailto:support@hudumacentre.go.ke';

  if (!publicKey || !privateKey) {
    const generated = webpush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
    await setAppConfigValue('vapid_public_key', publicKey);
    await setAppConfigValue('vapid_private_key', encryptText(privateKey));
  }

  const sig = `${subject}|${publicKey}`;
  if (vapidInitialized && cachedPublicKey && cachedVapidSignature === sig) {
    return cachedPublicKey;
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  cachedPublicKey = publicKey;
  cachedVapidSignature = sig;
  vapidInitialized = true;
  return cachedPublicKey;
}

async function getMailTransporter(): Promise<{transporter: Transporter; from: string} | null> {
  const s = await getEmailSettings();
  if (!s.enabled || !s.host || !s.user || !s.pass) {
    return null;
  }

  const signature = `${s.host}:${s.port}:${s.secure}:${s.user}:${s.pass.length}`;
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

export async function sendPushToUsers(
  userIds: number[],
  payload: {
    title: string;
    body: string;
    url: string;
    channelSlug?: string;
  },
) {
  if (userIds.length === 0 || !(await isWebPushConfigured())) {
    return 0;
  }
  const publicKey = await initWebPush();
  if (!publicKey) {
    return 0;
  }

  const eligibleRows = await db
    .select({id: users.id, pushNotifications: users.pushNotifications})
    .from(users)
    .where(inArray(users.id, userIds));

  const eligibleUsers = eligibleRows
    .filter((u) => u.pushNotifications)
    .map((u) => u.id);

  if (eligibleUsers.length === 0) {
    return 0;
  }

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, eligibleUsers));

  let sentCount = 0;
  const serialized = JSON.stringify(payload);

  await Promise.all(
    subs.map(async (sub) => {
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
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? (err as {statusCode?: number}).statusCode
            : undefined;
        if (statusCode === 404 || statusCode === 410) {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
        }
      }
    }),
  );

  return sentCount;
}
