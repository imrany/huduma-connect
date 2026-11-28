import {eq, inArray} from 'drizzle-orm';
import nodemailer, {type Transporter} from 'nodemailer';
import * as webpush from 'web-push';
import {db} from '../src/db/index.ts';
import {appConfig, emailLogs, pushSubscriptions, users} from '../src/db/schema.ts';

let vapidInitialized = false;
let cachedPublicKey = '';
let cachedTransporter: Transporter | null = null;
let transporterMode: 'smtp' | 'ethereal' | 'json' = 'json';

function getConfigValue(key: string): string | null {
  const row = db.select().from(appConfig).where(eq(appConfig.key, key)).get();
  return row ? row.value : null;
}

function setConfigValue(key: string, value: string): void {
  const existing = getConfigValue(key);
  if (existing !== null) {
    db.update(appConfig).set({value}).where(eq(appConfig.key, key)).run();
  } else {
    db.insert(appConfig).values({key, value}).run();
  }
}

export function initWebPush(): string {
  if (vapidInitialized && cachedPublicKey) {
    return cachedPublicKey;
  }

  let publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || getConfigValue('vapid_public_key');
  let privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || getConfigValue('vapid_private_key');
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:support@hudumacentre.go.ke';

  if (!publicKey || !privateKey) {
    const generated = webpush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
    setConfigValue('vapid_public_key', publicKey);
    setConfigValue('vapid_private_key', privateKey);
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  cachedPublicKey = publicKey;
  vapidInitialized = true;
  return cachedPublicKey;
}

async function getMailTransporter(): Promise<Transporter> {
  if (cachedTransporter) {
    return cachedTransporter;
  }

  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const port = Number(process.env.SMTP_PORT || '587');

  if (host && user && pass) {
    cachedTransporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: {user, pass},
    });
    transporterMode = 'smtp';
    return cachedTransporter;
  }

  try {
    const testAccount = await nodemailer.createTestAccount();
    cachedTransporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
    transporterMode = 'ethereal';
    return cachedTransporter;
  } catch {
    cachedTransporter = nodemailer.createTransport({jsonTransport: true});
    transporterMode = 'json';
    return cachedTransporter;
  }
}

export async function sendEmailNotification(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}) {
  const from = process.env.SMTP_FROM?.trim() || 'Huduma Connect <noreply@hudumacentre.go.ke>';
  const now = new Date().toISOString();

  try {
    const transporter = await getMailTransporter();
    const info = await transporter.sendMail({
      from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });

    const previewUrl =
      transporterMode === 'ethereal' ? nodemailer.getTestMessageUrl(info) || null : null;

    db.insert(emailLogs)
      .values({
        recipientEmail: params.to,
        subject: params.subject,
        bodyPreview: params.text.slice(0, 220),
        status: transporterMode === 'smtp' ? 'delivered' : transporterMode === 'ethereal' ? 'ethereal-preview' : 'queued-local',
        previewUrl,
        createdAt: now,
      })
      .run();

    return {ok: true, previewUrl};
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
    return {ok: false, previewUrl: null};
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
  if (userIds.length === 0) {
    return 0;
  }
  initWebPush();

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
