import {eq, inArray} from 'drizzle-orm';
import nodemailer, {type Transporter} from 'nodemailer';
import * as webpush from 'web-push';
import {db, getAppConfigMap, setAppConfigValue} from '../src/db/index.ts';
import {emailLogs, pushSubscriptions, users} from '../src/db/schema.ts';

let vapidInitialized = false;
let cachedPublicKey = '';
let cachedVapidSignature = '';
let cachedTransporter: Transporter | null = null;
let cachedSmtpSignature = '';

function getEmailSettings() {
  const cfg = getAppConfigMap();
  const host = (cfg.smtp_host || process.env.SMTP_HOST || '').trim();
  const portRaw = (cfg.smtp_port || process.env.SMTP_PORT || '587').trim();
  const port = Number(portRaw) || 587;
  const user = (cfg.smtp_user || process.env.SMTP_USER || '').trim();
  const pass = (cfg.smtp_pass || process.env.SMTP_PASS || '').trim();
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

export function isEmailConfigured(): boolean {
  const s = getEmailSettings();
  return Boolean(s.enabled && s.host && s.user && s.pass);
}

function getWebPushSettings() {
  const cfg = getAppConfigMap();
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim() || '';
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim() || '';
  const hasEnvPush = Boolean(envPublic && envPrivate);
  const enabled =
    cfg.webpush_enabled !== undefined ? cfg.webpush_enabled === 'true' : hasEnvPush;
  const subject = (cfg.vapid_subject || process.env.VAPID_SUBJECT || '').trim();
  const publicKey = envPublic || (cfg.vapid_public_key || '').trim();
  const privateKey = envPrivate || (cfg.vapid_private_key || '').trim();
  return {enabled, subject, publicKey, privateKey, hasEnvPush};
}

export function isWebPushConfigured(): boolean {
  const wp = getWebPushSettings();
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

export function initWebPush(): string | null {
  if (!isWebPushConfigured()) {
    vapidInitialized = false;
    cachedPublicKey = '';
    cachedVapidSignature = '';
    return null;
  }

  const wp = getWebPushSettings();
  let publicKey = wp.publicKey;
  let privateKey = wp.privateKey;
  const subject = wp.subject || 'mailto:support@hudumacentre.go.ke';

  if (!publicKey || !privateKey) {
    const generated = webpush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
    setAppConfigValue('vapid_public_key', publicKey);
    setAppConfigValue('vapid_private_key', privateKey);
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

function getMailTransporter(): {transporter: Transporter; from: string} | null {
  const s = getEmailSettings();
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
  const resolved = getMailTransporter();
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

    db.insert(emailLogs)
      .values({
        recipientEmail: params.to,
        subject: params.subject,
        bodyPreview: params.text.slice(0, 220),
        status: 'delivered',
        previewUrl: null,
        createdAt: now,
      })
      .run();

    return {ok: true, previewUrl: null, skipped: false};
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Mail dispatch failed';
    db.insert(emailLogs)
      .values({
        recipientEmail: params.to,
        subject: params.subject,
        bodyPreview: `${params.text.slice(0, 160)} (${message})`,
        status: 'failed',
        previewUrl: null,
        createdAt: now,
      })
      .run();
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
  if (userIds.length === 0 || !isWebPushConfigured()) {
    return 0;
  }
  const publicKey = initWebPush();
  if (!publicKey) {
    return 0;
  }

  const eligibleUsers = db
    .select({id: users.id, pushNotifications: users.pushNotifications})
    .from(users)
    .where(inArray(users.id, userIds))
    .all()
    .filter((u) => u.pushNotifications)
    .map((u) => u.id);

  if (eligibleUsers.length === 0) {
    return 0;
  }

  const subs = db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, eligibleUsers))
    .all();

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
          db.delete(pushSubscriptions)
            .where(eq(pushSubscriptions.id, sub.id))
            .run();
        }
      }
    }),
  );

  return sentCount;
}
