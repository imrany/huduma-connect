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
  const from = (cfg.smtp_from || process.env.SMTP_FROM || (user ? `Huduma Guide <${user}>` : '')).trim();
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

function escapeEmailHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailBrandingContext {
  appName?: string | null;
  centerName?: string | null;
  centerLocation?: string | null;
  supportEmail?: string | null;
  supportPhone?: string | null;
}

export function buildHudumaEmailShell(params: {
  branding?: EmailBrandingContext;
  preheader?: string;
  badgeLabel: string;
  badgeTone?: 'red' | 'amber' | 'emerald';
  title: string;
  greeting?: string;
  introHtml: string;
  bodyHtml: string;
  securityNote?: string;
}): string {
  const centerName = (params.branding?.centerName || '').trim() || 'Huduma Centre';
  const centerLocation = (params.branding?.centerLocation || '').trim();
  const supportEmail = (params.branding?.supportEmail || '').trim();
  const supportPhone = (params.branding?.supportPhone || '').trim();

  const toneStyles =
    params.badgeTone === 'amber'
      ? {bg: '#fffbeb', text: '#92400e', border: '#fde68a', dot: '#d97706'}
      : params.badgeTone === 'emerald'
        ? {bg: '#ecfdf5', text: '#065f46', border: '#a7f3d0', dot: '#15803d'}
        : {bg: '#fef2f2', text: '#b91c1c', border: '#fecaca', dot: '#dc2626'};

  const supportParts: string[] = [];
  if (supportEmail) {
    supportParts.push(
      `<a href="mailto:${escapeEmailHtml(supportEmail)}" style="color:#dc2626;text-decoration:none;font-weight:600;">${escapeEmailHtml(supportEmail)}</a>`,
    );
  }
  if (supportPhone) {
    supportParts.push(`<span style="color:#404040;">${escapeEmailHtml(supportPhone)}</span>`);
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeEmailHtml(params.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f5f4;font-family:'DM Sans','Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0a0a0a;-webkit-font-smoothing:antialiased;">
  ${
    params.preheader
      ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${escapeEmailHtml(params.preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>`
      : ''
  }
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f5f5f4;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:540px;background-color:#ffffff;border:1px solid #e5e5e5;border-radius:14px;overflow:hidden;">
          <!-- Kenyan Civic Tri-Color Accent Strip -->
          <tr>
            <td style="padding:0;font-size:0;line-height:0;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td width="34%" height="4" style="background-color:#171717;font-size:0;line-height:0;">&nbsp;</td>
                  <td width="33%" height="4" style="background-color:#dc2626;font-size:0;line-height:0;">&nbsp;</td>
                  <td width="33%" height="4" style="background-color:#15803d;font-size:0;line-height:0;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Header: Huduma Guide Wordmark + Active Centre -->
          <tr>
            <td style="padding:20px 26px 16px 26px;border-bottom:1px solid #f0f0ef;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td valign="middle" style="text-align:left;">
                    <span style="display:inline-block;vertical-align:middle;font-family:'Plus Jakarta Sans','DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:18px;font-weight:800;letter-spacing:-0.025em;line-height:1;">
                      <span style="color:#171717;">Huduma </span><span style="color:#15803d;">H</span><span style="color:#dc2626;">ub</span>
                    </span>
                  </td>
                  <td valign="middle" style="text-align:right;font-size:11px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:#737373;">
                    ${escapeEmailHtml(centerName)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding:26px 26px 24px 26px;">
              <!-- Status Pill -->
              <div style="margin:0 0 14px 0;">
                <span style="display:inline-block;background-color:${toneStyles.bg};color:${toneStyles.text};border:1px solid ${toneStyles.border};border-radius:9999px;padding:4px 10px;font-size:11px;font-weight:700;letter-spacing:0.01em;line-height:1.2;">
                  <span style="display:inline-block;width:6px;height:6px;border-radius:9999px;background-color:${toneStyles.dot};vertical-align:middle;margin-right:6px;"></span>${escapeEmailHtml(params.badgeLabel)}
                </span>
              </div>

              <h1 style="margin:0 0 10px 0;font-family:'Plus Jakarta Sans','DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:22px;font-weight:700;line-height:1.25;letter-spacing:-0.02em;color:#0a0a0a;">
                ${escapeEmailHtml(params.title)}
              </h1>

              ${
                params.greeting
                  ? `<p style="margin:0 0 8px 0;font-size:14px;line-height:1.6;color:#262626;">${params.greeting}</p>`
                  : ''
              }

              <p style="margin:0 0 20px 0;font-size:14px;line-height:1.6;color:#525252;">
                ${params.introHtml}
              </p>

              ${params.bodyHtml}

              ${
                params.securityNote
                  ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:20px;background-color:#fafafa;border:1px solid #e5e5e5;border-left:3px solid #dc2626;border-radius:8px;">
                      <tr>
                        <td style="padding:12px 14px;font-size:12px;line-height:1.55;color:#525252;">
                          <strong style="color:#171717;">Security notice:</strong> ${escapeEmailHtml(params.securityNote)}
                        </td>
                      </tr>
                    </table>`
                  : ''
              }
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:16px 26px;background-color:#fafafa;border-top:1px solid #e5e5e5;">
              <p style="margin:0 0 4px 0;font-size:12px;font-weight:600;color:#262626;">
                ${escapeEmailHtml(centerName)}${centerLocation ? ` <span style="font-weight:400;color:#737373;">&middot; ${escapeEmailHtml(centerLocation)}</span>` : ''}
              </p>
              ${
                supportParts.length > 0
                  ? `<p style="margin:0 0 6px 0;font-size:12px;line-height:1.5;color:#525252;">Support: ${supportParts.join(' &middot; ')}</p>`
                  : ''
              }
              <p style="margin:0;font-size:11px;line-height:1.5;color:#737373;">
                Automated security message from Huduma Guide. Huduma Centre staff will never ask you to read this code aloud.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildOtpVerificationEmailHtml(params: {
  branding?: EmailBrandingContext;
  badgeLabel: string;
  badgeTone?: 'red' | 'amber' | 'emerald';
  title: string;
  recipientName: string;
  introText: string;
  code: string;
  expiresInMinutes: number;
  detailRows?: Array<{label: string; value: string}>;
  securityNote?: string;
}): string {
  const safeCode = escapeEmailHtml(params.code);
  const detailRows = (params.detailRows || []).filter((r) => r.label && r.value);

  const otpBoxHtml = `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#fafafa;border:1px solid #e5e5e5;border-radius:12px;">
      <tr>
        <td align="center" style="padding:20px 18px;">
          <div style="margin:0 0 10px 0;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#525252;">
            6-digit verification code
          </div>
          <div style="display:inline-block;background-color:#ffffff;border:1px solid #d4d4d4;border-bottom:3px solid #dc2626;border-radius:10px;padding:12px 24px;">
            <span style="font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:30px;font-weight:700;letter-spacing:0.28em;padding-left:0.28em;color:#0a0a0a;font-variant-numeric:tabular-nums;line-height:1.2;">${safeCode}</span>
          </div>
          <div style="margin:12px 0 0 0;font-size:12px;color:#525252;">
            Expires in <strong style="color:#171717;">${params.expiresInMinutes} minutes</strong> &middot; Single-use code
          </div>
        </td>
      </tr>
      ${
        detailRows.length > 0
          ? `<tr>
              <td style="padding:0 18px 16px 18px;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-top:1px solid #e5e5e5;padding-top:10px;">
                  ${detailRows
                    .map(
                      (row) => `
                    <tr>
                      <td style="padding:4px 0;font-size:12px;color:#737373;text-align:left;">${escapeEmailHtml(row.label)}</td>
                      <td style="padding:4px 0;font-size:12px;font-weight:600;color:#171717;text-align:right;">${escapeEmailHtml(row.value)}</td>
                    </tr>`,
                    )
                    .join('')}
                </table>
              </td>
            </tr>`
          : ''
      }
    </table>
  `;

  return buildHudumaEmailShell({
    branding: params.branding,
    preheader: `Your Huduma Guide verification code is ${params.code} (valid for ${params.expiresInMinutes} minutes).`,
    badgeLabel: params.badgeLabel,
    badgeTone: params.badgeTone ?? 'red',
    title: params.title,
    greeting: `Hello <strong>${escapeEmailHtml(params.recipientName)}</strong>,`,
    introHtml: escapeEmailHtml(params.introText),
    bodyHtml: otpBoxHtml,
    securityNote: params.securityNote,
  });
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
    from: s.from || `Huduma Guide <${s.user}>`,
  };
}

export async function sendSmtpTestEmail(params: {
  to: string;
  appName: string;
  branding?: EmailBrandingContext;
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
  const from = s.from || `Huduma Guide <${s.user}>`;
  const subject = params.subject || `[${params.appName}] SMTP Configuration Test`;
  const text =
    params.text ||
    `Your SMTP configuration for ${params.appName} is working. Sign-up email verification and Email OTP 2FA can now send verification codes through ${s.host}:${s.port}.`;
  const html =
    params.html ||
    buildHudumaEmailShell({
      branding: params.branding || {appName: params.appName},
      preheader: `SMTP delivery is verified and ready for ${params.appName}.`,
      badgeLabel: 'SMTP verified',
      badgeTone: 'emerald',
      title: 'Email delivery is ready',
      introHtml: `Your SMTP mail server settings for <strong>${escapeEmailHtml(params.appName)}</strong> passed a live connection and delivery check.`,
      bodyHtml: `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#fafafa;border:1px solid #e5e5e5;border-radius:12px;"><tr><td style="padding:16px 18px;font-size:13px;line-height:1.6;color:#262626;">Sign-up email verification and Email OTP two-factor authentication can now send codes securely through <strong>${escapeEmailHtml(s.host)}:${s.port}</strong>.</td></tr></table>`,
    });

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
  allowBlocked?: boolean;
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
    .where(
      options?.allowBlocked
        ? inArray(users.id, targetUserIds)
        : and(inArray(users.id, targetUserIds), eq(users.isBlocked, false)),
    );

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
