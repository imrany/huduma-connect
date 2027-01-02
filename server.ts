import 'dotenv/config';
import './server/bootstrapEnv.ts';
import crypto from 'crypto';
import {and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, lte, ne, or, sql} from 'drizzle-orm';
import express, {type NextFunction, type Request, type RequestHandler, type Response} from 'express';
import fsPromises from 'fs/promises';
import http from 'http';
import multer from 'multer';
import path from 'path';
import {
  clearDeviceChallengeFailures,
  clearSessionCookie,
  consumeEmailOtpChallengeForRecovery,
  consumeFaceTwoFactorChallenge,
  createDepartmentLinkToken,
  createDeviceChallengeToken,
  createEmailOtpChallenge,
  createFaceTwoFactorToken,
  DUMMY_PASSWORD_HASH,
  evaluateSingleDeviceLogin,
  extractDeviceMetadata,
  extractRequestToken,
  generateRecoveryCodesForUser,
  getEmailOtpResendCooldownRemaining,
  getPrimaryAdminId,
  hashPassword,
  hashResetToken,
  hashSessionToken,
  invalidateAuthUserCache,
  invalidateDeptApprovalCache,
  isDepartmentApprovedForUser,
  isDeviceChallengeBlocked,
  isFaceTwoFactorChallengeBlocked,
  isFaceTwoFactorChallengeConsumed,
  isSameOriginSafeForCookieMutation,
  isUserAccountLocked,
  issueSingleDeviceSession,
  loadUserById,
  maskEmailAddress,
  recordDeviceChallengeFailure,
  recordFaceTwoFactorChallengeFailure,
  requireAdmin,
  requireAuth,
  requireMonitorAccess,
  requireRight,
  resetAuthDatabaseCaches,
  revokeAccessToken,
  revokeAllUserSessions,
  setSessionCookie,
  signUploadFilename,
  upsertUserDevice,
  verifyAccessToken,
  verifyAndConsumeEmailOtpCode,
  verifyAndConsumeRecoveryCode,
  verifyDepartmentLinkToken,
  verifyDeviceChallengeToken,
  verifyFaceTwoFactorToken,
  verifyPassword,
  verifySignedEmailOtpChallengeToken,
  verifyUploadSignature,
  type AuthenticatedRequest,
  type DeviceVerificationMethodUsed,
} from './server/auth.ts';
import {
  hasAdminRight,
  parsePermissions,
  serializePermissions,
  type ManagerPermissionKey,
  type ManagerPermissions,
} from './src/lib/permissions.ts';
import {
  buildOtpVerificationEmailHtml,
  getSmtpTestStatus,
  getWebPushAdminStatus,
  initWebPush,
  isEmailConfigured,
  isSmtpTested,
  isValidVapidSubject,
  isWebPushConfigured,
  resetNotificationTransporter,
  sendEmailNotification,
  sendPushToUsers,
  sendPushToUsersWithReport,
  sendSmtpTestEmail,
} from './server/notifications.ts';
import {createLinkPreviewHandler} from './server/link-preview.ts';
import {createRateLimiter, getClientIp} from './server/rate-limit.ts';
import {
  fetchDepartmentLiveGuide,
  fetchSafeLogoAsset,
  lookupDepartmentProfile,
} from './server/web-intel.ts';
import {registerSponsorRoutes} from './server/sponsorsRoutes.ts';
import {registerDirectoryRoutes} from './server/directoryRoutes.ts';
import {
  startEventReminderScheduler,
  stopEventReminderScheduler,
} from './server/event-reminders.ts';
import {
  deleteDatabaseBackup,
  getAutoDbBackupStatus,
  getValidatedBackupFilePath,
  runDatabaseBackupSnapshot,
  startAutoDbBackupScheduler,
  stopAutoDbBackupScheduler,
} from './server/dbBackupScheduler.ts';
import {
  ALLOWED_GALLERY_FILENAME_RE,
  buildGalleryDownloadFilename,
  deleteEventGalleryFiles,
  EventGalleryImageError,
  MAX_EVENT_GALLERY_IMAGES,
  MAX_GALLERY_CAPTION_LENGTH,
  MAX_GALLERY_FILE_BYTES,
  MAX_GALLERY_UPLOAD_BATCH,
  optimizeEventGalleryImage,
  sanitizeOriginalImageName,
  storeEventGalleryAsset,
} from './server/eventGallery.ts';
import {
  buildDynamicManifest,
  buildSitemapXml,
  injectSeoIntoHtml,
  resolveRequestOrigin,
  resolveServerSeo,
} from './server/seo.ts';
import {
  activeStorageDriver,
  deleteStoredFile,
  initStorage,
  migrateLocalStorageToEncrypted,
  putStoredFile,
  readStoredFileBuffer,
  sendStoredFile,
} from './server/storage.ts';
import {
  clearAllSavedEnvironmentVariables,
  getEnvironmentConfigurationStatus,
  hydrateEnvironmentFromDatabaseAppConfig,
  removeSavedEnvironmentVariable,
  saveAndApplyEnvironmentConfiguration,
  syncAllAppliedEnvironmentToDatabase,
  testEnvironmentSection,
} from './server/environmentConfig.ts';
import {
  ENVIRONMENT_CATEGORY_ORDER,
  type EnvironmentVariableCategory,
} from './src/lib/environmentConfig.ts';
import {decryptText, encryptText} from './server/crypto.ts';
import {
  cosineSimilarity,
  deleteFaceFile,
  extractFaceFilename,
  FaceVerificationError,
  inferFaceMimeFromFilename,
  isAutomatedFaceVerificationConfigured,
  parseBase64ImageDataUrl,
  parseEmbeddingJson,
  storeFaceSnapshotDataUrl,
  validateAndAnalyzeFaceBuffer,
  verifyLiveFaceAgainstReference,
  warmBiometricEngine,
  type FaceVerificationMode,
  type StoredReferenceEmbedding,
} from './server/faceVerification.ts';
import type {FaceTargetPose} from './src/lib/faceQuality.ts';
import {
  deleteIdDocFiles,
  extractFrontIdDetails,
  inferIdDocMimeFromFilename,
  parseIdCardImageDataUrl,
  storeEncryptedIdDocPair,
  verifyIdCardAgainstSelfie,
} from './server/nationalIdVerification.ts';
import {warmOcrEngine} from './server/nationalIdOcr.ts';
import {
  attachWebSocketServer,
  broadcastAdminAttentionUpdated,
  broadcastConfigUpdated,
  broadcastDataExportUpdated,
  broadcastDepartmentDataAccessUpdated,
  broadcastDepartmentUpdated,
  broadcastDirectMessageCreated,
  broadcastDirectMessageDeleted,
  broadcastDirectMessageUpdated,
  broadcastDirectReactionUpdate,
  broadcastEventUpdated,
  broadcastFaceVerificationUpdated,
  broadcastInquiryStatus,
  broadcastInquiryTriage,
  broadcastMessageDeleted,
  broadcastMessageUpdated,
  broadcastNationalIdVerificationUpdated,
  broadcastNewMessage,
  broadcastPhoneChangeUpdated,
  broadcastPollUpdated,
  broadcastReactionUpdate,
  canUserReceiveChannelMessage,
  closeWebSocketServer,
  disconnectDepartmentSockets,
  disconnectUserSockets,
  getOnlineUserIds,
  getVisibleActiveVoiceCallsForUser,
  invalidateWsDmCache,
  isUserCustomRoomMember,
  type ChatPoll,
  type ChatPollOption,
  type DirectQuotedRoomPreview,
  type DirectReplyPreview,
  type HydratedDirectMessage,
  type HydratedMessage,
  type MessageAttachment,
  type PollVoterSummary,
  type ReplyPreview,
} from './server/ws.ts';
import {
  backupActivePostgresToLocalSqlite,
  closeDatabase,
  configurePostgresForInitialSetup,
  db,
  getActiveDbDriver,
  getAppConfigMap,
  getDatabaseRuntimeStatus,
  getDepartmentBySlug,
  initDatabase,
  invalidateAppConfigCache,
  migrateDatabaseTextToEncrypted,
  migrateDatabaseToExternalPostgres,
  pingDatabase,
  restoreLocalSqliteBackupToActivePostgres,
  runPendingMigrations,
  runTransaction,
  setAppConfigValue,
  switchDatabaseToLocalSqlite,
  switchInitialSetupBackToSqlite,
  TargetPostgresNotEmptyError,
  testExternalPostgresConnection,
  type PgSslMode,
} from './src/db/index.ts';
import {normalizeSslMode, sanitizePgErrorMessage} from './src/db/postgresSetup.ts';
import {evaluatePasswordStrength} from './src/lib/password.ts';
import {formatKenyanNationalIdKind, validateKenyanNationalId} from './src/lib/nationalId.ts';
import {validateKenyanPhone, validateKenyanSupportPhone} from './src/lib/phone.ts';
import {checkTextAppropriateness, validateCleanFields} from './src/lib/profanityFilter.ts';
import {deriveDepartmentShortCode} from './src/lib/shortCode.ts';
import {
  centreEvents,
  complianceAuditLogs,
  dataExportRequests,
  departmentDataAccessRequests,
  departments,
  directConversations,
  directMediaAssets,
  directMessages,
  directReactions,
  emailLogs,
  eventImages,
  eventRsvps,
  eventSponsors,
  faceVerifications,
  inquiryFeedback,
  inquiryTickets,
  mediaAssets,
  messages,
  nationalIdVerifications,
  passwordResetTokens,
  phoneChangeRequests,
  pollOptions,
  polls,
  pollVotes,
  pushSubscriptions,
  reactions,
  recoveryCodes,
  roomMembers,
  sponsors,
  userDepartments,
  userDevices,
  userFaceReferences,
  userSessions,
  users,
  type AttachmentKind,
  type ComplianceAuditCategory,
  type DataAccessPurpose,
  type DataAccessScope,
  type EventCategory,
  type FaceReferenceAngleKey,
  type FaceVerificationPurpose,
  type FaceVerificationStatus,
  type InquiryPriority,
  type InquiryQueueLane,
  type LocationSource,
  type NationalIdDecisionMode,
  type NationalIdKind,
  type NationalIdStatus,
  type NationalIdVerificationRecordStatus,
  type RoomType,
  type TicketStatus,
  type UserRole,
} from './src/db/schema.ts';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST?.trim() || '0.0.0.0';

await initStorage();
await initDatabase();
await migrateLocalStorageToEncrypted();
await migrateDatabaseTextToEncrypted();
await hydrateEnvironmentFromDatabaseAppConfig();
await initWebPush();

const AVATAR_COLORS = [
  '#059669',
  '#0284C7',
  '#D97706',
  '#DB2777',
  '#7C3AED',
  '#0D9488',
  '#EA580C',
  '#4F46E5',
];

function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function maskPiiValue(value: string | null | undefined, kind: 'phone' | 'id' | 'email'): string {
  const clean = (value || '').trim();
  if (!clean) return '';
  if (kind === 'email') {
    const atIdx = clean.indexOf('@');
    if (atIdx <= 1) return '••••';
    return `${clean.slice(0, 2)}••••${clean.slice(atIdx)}`;
  }
  if (kind === 'phone') {
    if (clean.length <= 6) return '••••';
    return `${clean.slice(0, 3)}••••${clean.slice(-3)}`;
  }
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
}

const DEFAULT_MAX_MESSAGE_MEDIA_MB = 5;
const MIN_MAX_MESSAGE_MEDIA_MB = 1;
const MAX_CONFIGURABLE_MESSAGE_MEDIA_MB = 100;

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.mp3',
  '.wav',
  '.ogg',
  '.opus',
  '.flac',
  '.weba',
  '.webm',
  '.m4a',
  '.aac',
  '.mp4',
  '.mov',
  '.m4v',
  '.mkv',
  '.avi',
  '.3gp',
  '.pdf',
  '.txt',
  '.doc',
  '.docx',
  '.csv',
]);

const ALLOWED_LOGO_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.svg', '.ico']);
const ALLOWED_AVATAR_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.ico']);

function isAllowedImageOrIco(ext: string, mime: string, allowed: Set<string>): boolean {
  if (!allowed.has(ext)) return false;
  if (mime.startsWith('image/')) return true;
  if (ext === '.ico') {
    return (
      mime === '' ||
      mime === 'application/octet-stream' ||
      mime === 'application/ico' ||
      mime === 'application/x-icon'
    );
  }
  return false;
}

const BLOCKED_CHAT_EXTENSIONS = new Set([
  '.svg',
  '.svgz',
  '.html',
  '.htm',
  '.xhtml',
  '.js',
  '.mjs',
  '.cjs',
  '.xml',
]);

const BLOCKED_CHAT_MIME_RE = /(svg|html|javascript|ecmascript|xml)/i;

const messageUploadFileFilter: multer.Options['fileFilter'] = (_req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();
  if (BLOCKED_CHAT_EXTENSIONS.has(ext) || BLOCKED_CHAT_MIME_RE.test(mime)) {
    cb(new Error('SVG, HTML, XML, and script files cannot be uploaded as message attachments.'));
    return;
  }
  if (
    mime.startsWith('image/') ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/') ||
    mime === 'application/pdf' ||
    mime === 'text/plain' ||
    mime === 'text/csv' ||
    mime.includes('wordprocessingml') ||
    mime === 'application/msword' ||
    ALLOWED_EXTENSIONS.has(ext)
  ) {
    cb(null, true);
  } else {
    cb(
      new Error(
        'Unsupported file format. Upload photos, videos, voice notes, PDF, or documents.',
      ),
    );
  }
};

function createSingleStoredUpload(
  category: 'logos' | 'avatars',
  allowedExtensions: Set<string>,
  fallbackExt: string,
  errorMessage: string,
) {
  const parser = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 5 * 1024 * 1024,
      fieldSize: 4 * 1024 * 1024,
    },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const mime = (file.mimetype || '').toLowerCase();
      if (isAllowedImageOrIco(ext, mime, allowedExtensions)) {
        cb(null, true);
      } else {
        cb(new Error(errorMessage));
      }
    },
  });

  return {
    single(fieldName: string): RequestHandler {
      const runMulter = parser.single(fieldName);
      return (req: Request, res: Response, next: NextFunction) => {
        runMulter(req, res, async (err: unknown) => {
          if (err) {
            next(err);
            return;
          }
          if (!req.file) {
            next();
            return;
          }
          try {
            const ext = path.extname(req.file.originalname || '').toLowerCase();
            const safeExt = allowedExtensions.has(ext) ? ext : fallbackExt;
            const generatedName = `${crypto.randomUUID()}${safeExt}`;
            const contentType =
              safeExt === '.ico'
                ? 'image/x-icon'
                : req.file.mimetype || 'application/octet-stream';
            await putStoredFile(category, generatedName, req.file.buffer, contentType);
            req.file.filename = generatedName;
            req.file.buffer = Buffer.alloc(0);
            next();
          } catch (storageErr) {
            next(storageErr);
          }
        });
      };
    },
    fields(fieldDefs: Array<{name: string; maxCount?: number}>): RequestHandler {
      const runMulter = parser.fields(fieldDefs);
      return (req: Request, res: Response, next: NextFunction) => {
        runMulter(req, res, async (err: unknown) => {
          if (err) {
            next(err);
            return;
          }
          const filesByField = req.files as Record<string, Express.Multer.File[]> | undefined;
          if (!filesByField) {
            next();
            return;
          }
          try {
            for (const list of Object.values(filesByField)) {
              for (const file of list) {
                const ext = path.extname(file.originalname || '').toLowerCase();
                const safeExt = allowedExtensions.has(ext) ? ext : fallbackExt;
                const generatedName = `${crypto.randomUUID()}${safeExt}`;
                const contentType =
                  safeExt === '.ico'
                    ? 'image/x-icon'
                    : file.mimetype || 'application/octet-stream';
                await putStoredFile(category, generatedName, file.buffer, contentType);
                file.filename = generatedName;
                file.buffer = Buffer.alloc(0);
              }
            }
            next();
          } catch (storageErr) {
            next(storageErr);
          }
        });
      };
    },
  };
}

const logoUpload = createSingleStoredUpload(
  'logos',
  ALLOWED_LOGO_EXTENSIONS,
  '.png',
  'Logo must be a PNG, JPG, WEBP, SVG, or ICO image under 5MB.',
);

const avatarUpload = createSingleStoredUpload(
  'avatars',
  ALLOWED_AVATAR_EXTENSIONS,
  '.png',
  'Profile photo must be a PNG, JPG, WEBP, GIF, or ICO image under 5MB.',
);

const eventGalleryUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_GALLERY_FILE_BYTES,
    files: MAX_GALLERY_UPLOAD_BATCH,
  },
});

async function deleteOldAvatarFile(avatarUrl?: string | null): Promise<boolean> {
  if (!avatarUrl || !avatarUrl.startsWith('/api/avatars/')) {
    return false;
  }
  const rawName = avatarUrl.slice('/api/avatars/'.length).split('?')[0] || '';
  let decoded = rawName;
  try {
    decoded = decodeURIComponent(rawName);
  } catch {
    // keep rawName
  }
  const safeName = path.basename(decoded);
  if (!safeName) return false;
  return await deleteStoredFile('avatars', safeName);
}

async function deleteOldLogoFile(logoUrl?: string | null): Promise<boolean> {
  if (!logoUrl || !logoUrl.startsWith('/api/logos/')) {
    return false;
  }
  const rawName = logoUrl.slice('/api/logos/'.length).split('?')[0] || '';
  let decoded = rawName;
  try {
    decoded = decodeURIComponent(rawName);
  } catch {
    // keep rawName
  }
  const safeName = path.basename(decoded);
  if (!safeName) return false;
  return await deleteStoredFile('logos', safeName);
}

async function cleanupUserFaceFiles(userId: number, faceReferenceUrl?: string | null) {
  if (faceReferenceUrl) {
    await deleteFaceFile(faceReferenceUrl);
  }
  try {
    const refs = await db
      .select({imageUrl: userFaceReferences.imageUrl})
      .from(userFaceReferences)
      .where(eq(userFaceReferences.userId, userId));
    for (const r of refs) {
      if (r.imageUrl && r.imageUrl !== faceReferenceUrl) {
        await deleteFaceFile(r.imageUrl);
      }
    }
  } catch {
    // ignore multi-angle face cleanup failures
  }
  try {
    const checks = (await db
      .select({snapshotUrl: faceVerifications.snapshotUrl})
      .from(faceVerifications)
      .where(eq(faceVerifications.userId, userId)));
    for (const c of checks) {
      if (c.snapshotUrl) {
        await deleteFaceFile(c.snapshotUrl);
      }
    }
  } catch {
    // ignore face cleanup failures during user teardown
  }
}

async function loadUserFaceEmbeddings(userId: number): Promise<StoredReferenceEmbedding[]> {
  try {
    const rows = await db
      .select({
        angleKey: userFaceReferences.angleKey,
        embeddingJson: userFaceReferences.embeddingJson,
      })
      .from(userFaceReferences)
      .where(eq(userFaceReferences.userId, userId));
    const parsed: StoredReferenceEmbedding[] = [];
    for (const row of rows) {
      const embedding = parseEmbeddingJson(row.embeddingJson);
      if (embedding) {
        parsed.push({angleKey: row.angleKey, embedding});
      }
    }
    return parsed;
  } catch {
    return [];
  }
}

const ALL_FACE_REFERENCE_ANGLES: ReadonlyArray<FaceReferenceAngleKey> = [
  'front',
  'left',
  'right',
  'up',
  'down',
  'alt_light',
];

async function loadUserFaceAngleSummary(
  userId: number,
  hasFaceReference: boolean,
): Promise<{count: number; angles: FaceReferenceAngleKey[]; allAnglesEnrolled: boolean}> {
  if (!hasFaceReference) return {count: 0, angles: [], allAnglesEnrolled: false};
  try {
    const rows = await db
      .select({angleKey: userFaceReferences.angleKey})
      .from(userFaceReferences)
      .where(eq(userFaceReferences.userId, userId));
    if (rows.length === 0) {
      return {count: 1, angles: ['front'], allAnglesEnrolled: false};
    }
    const order: Record<FaceReferenceAngleKey, number> = {
      front: 0,
      left: 1,
      right: 2,
      up: 3,
      down: 4,
      alt_light: 5,
    };
    const angles = Array.from(new Set(rows.map((r) => r.angleKey as FaceReferenceAngleKey))).sort(
      (a, b) => (order[a] ?? 99) - (order[b] ?? 99),
    );
    const allAnglesEnrolled = ALL_FACE_REFERENCE_ANGLES.every((angle) => angles.includes(angle));
    return {count: angles.length, angles, allAnglesEnrolled};
  } catch {
    return {count: 1, angles: ['front'], allAnglesEnrolled: false};
  }
}

interface ProcessedFaceReferenceSample {
  angleKey: FaceReferenceAngleKey;
  imageUrl: string;
  embedding: number[];
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  meanLuma: number;
}

function parseExtraFaceSamplesInput(
  raw: unknown,
): Array<{angleKey?: string; imageDataUrl?: string}> {
  if (Array.isArray(raw)) {
    return raw as Array<{angleKey?: string; imageDataUrl?: string}>;
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

const ALLOWED_EXTRA_FACE_ANGLES = new Set<FaceReferenceAngleKey>([
  'left',
  'right',
  'up',
  'down',
  'alt_light',
]);

async function prepareExtraFaceSamples(
  primaryEmbedding: number[],
  extraSamplesRaw: unknown,
  urlsToRollback: string[],
): Promise<ProcessedFaceReferenceSample[]> {
  const rollback = async () => {
    for (const url of urlsToRollback) {
      await deleteFaceFile(url).catch(() => {});
    }
  };

  const extraSamples = parseExtraFaceSamplesInput(extraSamplesRaw);
  const processedSamples: ProcessedFaceReferenceSample[] = [];
  if (extraSamples.length === 0) {
    return processedSamples;
  }

  const seenAngles = new Set<FaceReferenceAngleKey>(['front']);
  for (const sample of extraSamples.slice(0, 5)) {
    const rawAngle = typeof sample?.angleKey === 'string' ? sample.angleKey.trim() : '';
    if (!ALLOWED_EXTRA_FACE_ANGLES.has(rawAngle as FaceReferenceAngleKey)) continue;
    const angleKey = rawAngle as FaceReferenceAngleKey;
    if (seenAngles.has(angleKey) || typeof sample.imageDataUrl !== 'string') continue;
    seenAngles.add(angleKey);

    const targetPose: FaceTargetPose = angleKey === 'alt_light' ? 'flexible' : angleKey;
    let savedExtra: Awaited<ReturnType<typeof storeFaceSnapshotDataUrl>>;
    try {
      savedExtra = await storeFaceSnapshotDataUrl(sample.imageDataUrl, {
        source: 'camera',
        targetPose,
      });
      urlsToRollback.push(savedExtra.url);
    } catch (err) {
      await rollback();
      const statusCode = err instanceof FaceVerificationError ? err.statusCode : 400;
      const msg =
        err instanceof Error
          ? `Could not save ${angleKey} angle: ${err.message}`
          : `Invalid ${angleKey} angle capture.`;
      throw new FaceVerificationError(msg, statusCode);
    }

    const extraFace = savedExtra.analyzed.face;
    if (!extraFace) {
      await rollback();
      throw new FaceVerificationError(
        `Could not read facial features from the ${angleKey} angle capture. Please retake it.`,
        400,
      );
    }

    // Security check: ensure every extra angle belongs to the same person as the primary front frame
    const extraSpoof =
      (extraFace.real > 0 && extraFace.real < 0.18) ||
      (extraFace.real > 0 &&
        extraFace.real < 0.28 &&
        extraFace.live > 0 &&
        extraFace.live < 0.45);
    const similarityToFront = cosineSimilarity(primaryEmbedding, extraFace.embedding);
    if (extraSpoof || similarityToFront < 0.65) {
      await rollback();
      throw new FaceVerificationError(
        `The ${angleKey} angle capture did not match your front-facing photo. Make sure the same person completes all angles live.`,
        400,
      );
    }

    processedSamples.push({
      angleKey,
      imageUrl: savedExtra.url,
      embedding: extraFace.embedding,
      yawDeg: Math.round(extraFace.poseDeg.yaw),
      pitchDeg: Math.round(extraFace.poseDeg.pitch),
      rollDeg: Math.round(extraFace.poseDeg.roll),
      meanLuma: Math.round(savedExtra.analyzed.quality.metrics.meanLuma),
    });
  }

  return processedSamples;
}

async function prepareEnrolledFaceSamples(
  primaryImageDataUrl: string | undefined,
  extraSamplesRaw: unknown,
): Promise<{
  primaryUrl: string;
  samples: ProcessedFaceReferenceSample[];
  urlsToRollback: string[];
}> {
  const urlsToRollback: string[] = [];
  const rollback = async () => {
    for (const url of urlsToRollback) {
      await deleteFaceFile(url).catch(() => {});
    }
  };

  if (!primaryImageDataUrl || typeof primaryImageDataUrl !== 'string' || !primaryImageDataUrl.trim()) {
    throw new FaceVerificationError(
      'Capture your front-facing photo first before saving your face reference profile.',
      400,
    );
  }
  let primarySaved: Awaited<ReturnType<typeof storeFaceSnapshotDataUrl>>;
  try {
    primarySaved = await storeFaceSnapshotDataUrl(primaryImageDataUrl, {
      source: 'camera',
      targetPose: 'front',
    });
    urlsToRollback.push(primarySaved.url);
  } catch (err) {
    await rollback();
    if (err instanceof FaceVerificationError) {
      throw err;
    }
    throw new FaceVerificationError(
      err instanceof Error ? err.message : 'Invalid face capture snapshot.',
      400,
    );
  }

  if (!primarySaved.analyzed.face) {
    await rollback();
    throw new FaceVerificationError(
      'Could not extract facial features from the front capture. Please retake in clearer light.',
      400,
    );
  }

  const primaryEmbedding = primarySaved.analyzed.face.embedding;
  const processedExtras = await prepareExtraFaceSamples(
    primaryEmbedding,
    extraSamplesRaw,
    urlsToRollback,
  );
  const processedSamples: ProcessedFaceReferenceSample[] = [
    {
      angleKey: 'front',
      imageUrl: primarySaved.url,
      embedding: primaryEmbedding,
      yawDeg: Math.round(primarySaved.analyzed.face.poseDeg.yaw),
      pitchDeg: Math.round(primarySaved.analyzed.face.poseDeg.pitch),
      rollDeg: Math.round(primarySaved.analyzed.face.poseDeg.roll),
      meanLuma: Math.round(primarySaved.analyzed.quality.metrics.meanLuma),
    },
    ...processedExtras,
  ];

  return {
    primaryUrl: primarySaved.url,
    samples: processedSamples,
    urlsToRollback,
  };
}

async function cleanupUserIdDocFiles(userId: number) {
  try {
    const [docRows, userRow] = await Promise.all([
      db
        .select({
          idCardImageUrl: nationalIdVerifications.idCardImageUrl,
          selfieSnapshotUrl: nationalIdVerifications.selfieSnapshotUrl,
        })
        .from(nationalIdVerifications)
        .where(eq(nationalIdVerifications.userId, userId)),
      db
        .select({nationalIdCardUrl: users.nationalIdCardUrl})
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
    ]);
    const urls: Array<string | null | undefined> = [userRow[0]?.nationalIdCardUrl];
    for (const r of docRows) {
      urls.push(r.idCardImageUrl, r.selfieSnapshotUrl);
    }
    await deleteIdDocFiles(urls);
  } catch {
    // ignore ID document cleanup failures during user teardown
  }
}

function inferAttachmentKind(mimetype: string, originalname: string): AttachmentKind {
  const mime = mimetype.toLowerCase();
  const ext = path.extname(originalname).toLowerCase();
  if (mime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(ext)) {
    return 'image';
  }
  if (
    mime.startsWith('video/') ||
    ['.mp4', '.mov', '.m4v', '.mkv', '.avi', '.3gp'].includes(ext)
  ) {
    return 'video';
  }
  if (
    mime.startsWith('audio/') ||
    ['.mp3', '.wav', '.ogg', '.opus', '.flac', '.weba', '.webm', '.m4a', '.aac'].includes(ext)
  ) {
    return 'audio';
  }
  return 'document';
}

const CONSENT_POLICY_VERSION = '2026-12-05';

async function recordComplianceAudit(params: {
  req?: Request;
  actorUserId?: number | null;
  targetUserId?: number | null;
  category: ComplianceAuditCategory;
  action: string;
  summary: string;
}): Promise<void> {
  try {
    await db.insert(complianceAuditLogs).values({
      actorUserId: params.actorUserId ?? null,
      targetUserId: params.targetUserId ?? null,
      category: params.category,
      action: params.action.slice(0, 80),
      summary: params.summary.slice(0, 500),
      ipAddress: params.req ? getClientIp(params.req).slice(0, 100) : '',
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('[ComplianceAudit] Failed to record audit event:', err);
  }
}

const DEPARTMENT_DATA_ACCESS_TTL_MS = 30 * 60 * 1000; // 30 minutes max per automated grant
const DEPARTMENT_DATA_ACCESS_COOLDOWN_MS = 4 * 60 * 60 * 1000; // 4 hours cooldown between data access requests per desk & citizen
const dataAccessRequestInFlight = new Set<string>();
const VALID_DATA_ACCESS_SCOPES = new Set<DataAccessScope>(['national_id', 'face', 'contact', 'all']);
const VALID_DATA_ACCESS_PURPOSES = new Set<DataAccessPurpose>([
  'verify_identity',
  'process_application',
  'service_record',
  'other',
]);

function hasFullCitizenDataAccess(user: NonNullable<AuthenticatedRequest['user']>): boolean {
  return user.role === 'admin' || (user.role === 'manager' && hasAdminRight(user, 'canManageUsers'));
}

function scopeSatisfies(
  grantScope: DataAccessScope,
  neededScope: 'national_id' | 'face' | 'contact',
): boolean {
  return grantScope === 'all' || grantScope === neededScope;
}

async function isCitizenAssociatedWithDepartment(
  channelId: number,
  citizenId: number,
): Promise<boolean> {
  const [hasThread, hasJoined, hasTicket] = await Promise.all([
    db
      .select({id: messages.id})
      .from(messages)
      .where(and(eq(messages.channelId, channelId), eq(messages.citizenId, citizenId)))
      .limit(1),
    db
      .select({id: userDepartments.id})
      .from(userDepartments)
      .where(and(eq(userDepartments.departmentId, channelId), eq(userDepartments.userId, citizenId)))
      .limit(1),
    db
      .select({id: inquiryTickets.id})
      .from(inquiryTickets)
      .where(and(eq(inquiryTickets.channelId, channelId), eq(inquiryTickets.citizenId, citizenId)))
      .limit(1),
  ]);
  return hasThread.length > 0 || hasJoined.length > 0 || hasTicket.length > 0;
}

async function emitUserFaceVerificationUpdated(
  userId: number,
  verificationId?: number,
): Promise<void> {
  try {
    const [threadRows, ticketRows, joinedRows] = await Promise.all([
      db
        .selectDistinct({channelId: messages.channelId})
        .from(messages)
        .where(eq(messages.citizenId, userId)),
      db
        .selectDistinct({channelId: inquiryTickets.channelId})
        .from(inquiryTickets)
        .where(eq(inquiryTickets.citizenId, userId)),
      db
        .selectDistinct({channelId: userDepartments.departmentId})
        .from(userDepartments)
        .where(eq(userDepartments.userId, userId)),
    ]);
    const channelIds = Array.from(
      new Set(
        [...threadRows, ...ticketRows, ...joinedRows]
          .map((r) => r.channelId)
          .filter((id): id is number => typeof id === 'number' && Number.isFinite(id)),
      ),
    );
    broadcastFaceVerificationUpdated({userId, channelIds, verificationId});
  } catch {
    broadcastFaceVerificationUpdated({userId, verificationId});
  }
}

let lastDeptAccessSweepAt = 0;
async function revokeExpiredDepartmentDataAccessGrants(force = false): Promise<void> {
  const nowMs = Date.now();
  if (!force && nowMs - lastDeptAccessSweepAt < 10_000) return;
  lastDeptAccessSweepAt = nowMs;
  try {
    const nowIso = new Date(nowMs).toISOString();
    const expiredRows = await db
      .update(departmentDataAccessRequests)
      .set({
        status: 'revoked',
        revokedAt: nowIso,
      })
      .where(
        and(
          eq(departmentDataAccessRequests.status, 'approved'),
          isNull(departmentDataAccessRequests.revokedAt),
          lte(departmentDataAccessRequests.expiresAt, nowIso),
        ),
      )
      .returning({
        id: departmentDataAccessRequests.id,
        channelId: departmentDataAccessRequests.channelId,
        citizenId: departmentDataAccessRequests.citizenId,
        scope: departmentDataAccessRequests.scope,
      });
    for (const row of expiredRows) {
      broadcastDepartmentDataAccessUpdated({
        channelId: row.channelId,
        citizenId: row.citizenId,
        requestId: row.id,
      });
      void recordComplianceAudit({
        targetUserId: row.citizenId,
        category: 'identity_access',
        action: 'department_data_access_revoked',
        summary: `Department data access grant #${row.id} (${row.scope}) automatically revoked after 30-minute limit on account #${row.citizenId}.`,
      });
    }
  } catch {
    // non-fatal expiration sweep
  }
}

async function revokeInquiryDepartmentDataAccessGrants(params: {
  channelId: number;
  citizenId: number;
  revokedById: number;
  reasonLabel: string;
  req?: Request;
}): Promise<number> {
  try {
    const nowIso = new Date().toISOString();
    const revokedRows = await db
      .update(departmentDataAccessRequests)
      .set({
        status: 'revoked',
        revokedAt: nowIso,
        revokedById: params.revokedById,
      })
      .where(
        and(
          eq(departmentDataAccessRequests.channelId, params.channelId),
          eq(departmentDataAccessRequests.citizenId, params.citizenId),
          eq(departmentDataAccessRequests.status, 'approved'),
          isNull(departmentDataAccessRequests.revokedAt),
        ),
      )
      .returning({
        id: departmentDataAccessRequests.id,
        scope: departmentDataAccessRequests.scope,
      });
    for (const row of revokedRows) {
      broadcastDepartmentDataAccessUpdated({
        channelId: params.channelId,
        citizenId: params.citizenId,
        requestId: row.id,
      });
      void recordComplianceAudit({
        req: params.req,
        actorUserId: params.revokedById,
        targetUserId: params.citizenId,
        category: 'identity_access',
        action: 'department_data_access_revoked',
        summary: `Department data access grant #${row.id} (${row.scope}) automatically revoked (${params.reasonLabel}) on account #${params.citizenId}.`,
      });
    }
    return revokedRows.length;
  } catch {
    return 0;
  }
}

function formatCooldownRemaining(msRemaining: number): string {
  const totalMinutes = Math.max(1, Math.ceil(msRemaining / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours} hour${hours === 1 ? '' : 's'}`;
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

async function getDepartmentDataAccessCooldownMap(
  channelId: number,
  citizenIds: number[],
): Promise<Map<number, {nextRequestAllowedAt: string; lastRequestedAt: string}>> {
  const result = new Map<number, {nextRequestAllowedAt: string; lastRequestedAt: string}>();
  if (citizenIds.length === 0) return result;
  const nowMs = Date.now();
  const cutoffIso = new Date(nowMs - DEPARTMENT_DATA_ACCESS_COOLDOWN_MS).toISOString();
  const rows = await db
    .select({
      citizenId: departmentDataAccessRequests.citizenId,
      createdAt: departmentDataAccessRequests.createdAt,
    })
    .from(departmentDataAccessRequests)
    .where(
      and(
        eq(departmentDataAccessRequests.channelId, channelId),
        inArray(departmentDataAccessRequests.citizenId, citizenIds),
        inArray(departmentDataAccessRequests.status, ['approved', 'revoked']),
        gt(departmentDataAccessRequests.createdAt, cutoffIso),
      ),
    )
    .orderBy(desc(departmentDataAccessRequests.id));

  for (const row of rows) {
    if (result.has(row.citizenId)) continue;
    const createdMs = new Date(row.createdAt).getTime();
    if (!Number.isFinite(createdMs)) continue;
    const nextAllowedMs = createdMs + DEPARTMENT_DATA_ACCESS_COOLDOWN_MS;
    if (nextAllowedMs > nowMs) {
      result.set(row.citizenId, {
        lastRequestedAt: row.createdAt,
        nextRequestAllowedAt: new Date(nextAllowedMs).toISOString(),
      });
    }
  }
  return result;
}

async function getActiveDepartmentDataAccessMap(channelId: number, citizenIds: number[]) {
  const result = new Map<
    number,
    {
      hasNationalIdAccess: boolean;
      hasFaceAccess: boolean;
      hasContactAccess: boolean;
      grantedScopes: DataAccessScope[];
      activeGrants: Array<{
        id: number;
        scope: DataAccessScope;
        purpose: DataAccessPurpose;
        reason: string;
        requestedById: number;
        requestedByName: string | null;
        expiresAt: string;
        createdAt: string;
        accessCount: number;
      }>;
    }
  >();

  if (citizenIds.length === 0) return result;
  await revokeExpiredDepartmentDataAccessGrants();
  const nowIso = new Date().toISOString();
  const rows = await db
    .select()
    .from(departmentDataAccessRequests)
    .where(
      and(
        eq(departmentDataAccessRequests.channelId, channelId),
        inArray(departmentDataAccessRequests.citizenId, citizenIds),
        eq(departmentDataAccessRequests.status, 'approved'),
        isNull(departmentDataAccessRequests.revokedAt),
        gt(departmentDataAccessRequests.expiresAt, nowIso),
      ),
    )
    .orderBy(desc(departmentDataAccessRequests.id));

  const staffIds = Array.from(new Set(rows.map((r) => r.requestedById)));
  const staffRows =
    staffIds.length > 0
      ? await db.select({id: users.id, name: users.name}).from(users).where(inArray(users.id, staffIds))
      : [];
  const staffMap = new Map(staffRows.map((s) => [s.id, s.name]));

  for (const row of rows) {
    let entry = result.get(row.citizenId);
    if (!entry) {
      entry = {
        hasNationalIdAccess: false,
        hasFaceAccess: false,
        hasContactAccess: false,
        grantedScopes: [],
        activeGrants: [],
      };
      result.set(row.citizenId, entry);
    }
    if (scopeSatisfies(row.scope, 'national_id')) entry.hasNationalIdAccess = true;
    if (scopeSatisfies(row.scope, 'face')) entry.hasFaceAccess = true;
    if (scopeSatisfies(row.scope, 'contact')) entry.hasContactAccess = true;
    if (!entry.grantedScopes.includes(row.scope)) {
      entry.grantedScopes.push(row.scope);
    }
    entry.activeGrants.push({
      id: row.id,
      scope: row.scope,
      purpose: row.purpose,
      reason: row.reason,
      requestedById: row.requestedById,
      requestedByName: staffMap.get(row.requestedById) || null,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
      accessCount: row.accessCount,
    });
  }
  return result;
}

async function findActiveDepartmentDataAccessGrant(
  channelId: number,
  citizenId: number,
  neededScope: 'national_id' | 'face' | 'contact',
) {
  await revokeExpiredDepartmentDataAccessGrants();
  const nowIso = new Date().toISOString();
  const rows = await db
    .select()
    .from(departmentDataAccessRequests)
    .where(
      and(
        eq(departmentDataAccessRequests.channelId, channelId),
        eq(departmentDataAccessRequests.citizenId, citizenId),
        eq(departmentDataAccessRequests.status, 'approved'),
        isNull(departmentDataAccessRequests.revokedAt),
        gt(departmentDataAccessRequests.expiresAt, nowIso),
        inArray(departmentDataAccessRequests.scope, [neededScope, 'all']),
      ),
    )
    .orderBy(desc(departmentDataAccessRequests.id))
    .limit(1);
  return rows[0] ?? null;
}

async function touchDepartmentDataAccessGrant(grantId: number): Promise<void> {
  try {
    await db
      .update(departmentDataAccessRequests)
      .set({
        accessCount: sql`${departmentDataAccessRequests.accessCount} + 1`,
        lastAccessedAt: new Date().toISOString(),
      })
      .where(eq(departmentDataAccessRequests.id, grantId));
  } catch {
    // non-fatal telemetry update
  }
}

async function consumeOneTimeFaceGrant(
  channelId: number,
  citizenId: number,
  revokedById: number,
): Promise<typeof departmentDataAccessRequests.$inferSelect | null> {
  const nowIso = new Date().toISOString();
  const rows = await db
    .update(departmentDataAccessRequests)
    .set({
      status: 'revoked',
      revokedAt: nowIso,
      revokedById,
      accessCount: sql`${departmentDataAccessRequests.accessCount} + 1`,
      lastAccessedAt: nowIso,
    })
    .where(
      and(
        eq(departmentDataAccessRequests.channelId, channelId),
        eq(departmentDataAccessRequests.citizenId, citizenId),
        eq(departmentDataAccessRequests.status, 'approved'),
        isNull(departmentDataAccessRequests.revokedAt),
        gt(departmentDataAccessRequests.expiresAt, nowIso),
        inArray(departmentDataAccessRequests.scope, ['face', 'all']),
      ),
    )
    .returning();
  return rows[0] ?? null;
}

async function getStaffUsersByRight(
  right?: ManagerPermissionKey | null,
  excludeUserId?: number,
) {
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      permissions: users.permissions,
      emailNotifications: users.emailNotifications,
      pushNotifications: users.pushNotifications,
    })
    .from(users)
    .where(and(eq(users.isBlocked, false), inArray(users.role, ['admin', 'manager'])));

  return rows.filter((u) => {
    if (excludeUserId && u.id === excludeUserId) return false;
    if (u.role === 'admin') return true;
    if (!right) return true;
    return parsePermissions(u.permissions)[right];
  });
}

async function getDepartmentOfficerIds(
  departmentId: number,
  excludeUserId?: number,
): Promise<number[]> {
  const rows = await db
    .select({id: users.id})
    .from(users)
    .where(
      and(
        eq(users.departmentId, departmentId),
        eq(users.role, 'department'),
        eq(users.isBlocked, false),
      ),
    );
  return rows.map((r) => r.id).filter((id) => id !== excludeUserId);
}

async function serializeUser(row: typeof users.$inferSelect) {
  const [primaryAdminId, faceAngles] = await Promise.all([
    getPrimaryAdminId(),
    loadUserFaceAngleSummary(row.id, Boolean(row.faceReferenceUrl)),
  ]);
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    recoveryEmail: row.recoveryEmail || '',
    hasPasscode: Boolean(row.passcodeHash),
    hasFaceReference: Boolean(row.faceReferenceUrl),
    faceReferenceUrl: row.faceReferenceUrl || null,
    faceCapturedAt: row.faceCapturedAt || null,
    faceSampleCount: faceAngles.count,
    faceSampleAngles: faceAngles.angles,
    faceReferenceLocked: faceAngles.allAnglesEnrolled,
    face2faEnabled: Boolean(row.face2faEnabled),
    emailVerified: Boolean(row.emailVerified),
    email2faEnabled: Boolean(row.email2faEnabled),
    phone: row.phone,
    nationalId: row.nationalId,
    nationalIdStatus: (row.nationalIdStatus || 'unverified') as NationalIdStatus,
    nationalIdKind: (row.nationalIdKind || '') as NationalIdKind | '',
    nationalIdVerifiedAt: row.nationalIdVerifiedAt || null,
    nationalIdVerifiedMethod: row.nationalIdVerifiedMethod || null,
    nationalIdCardUrl: row.nationalIdCardUrl || null,
    location: row.location,
    locationSource: (row.locationSource || 'self_declared') as LocationSource,
    role: row.role,
    departmentId: row.departmentId,
    permissions: parsePermissions(row.permissions),
    isPrimaryAdmin: primaryAdminId !== null && row.id === primaryAdminId,
    avatarColor: row.avatarColor,
    avatarUrl: row.avatarUrl || null,
    emailNotifications: row.emailNotifications,
    pushNotifications: row.pushNotifications,
    isBlocked: Boolean(row.isBlocked),
    isLocked: isUserAccountLocked(row),
    lockedUntil: row.lockedUntil || null,
    lockReason: row.lockReason || '',
    termsAcceptedAt: row.termsAcceptedAt || null,
    privacyAcceptedAt: row.privacyAcceptedAt || null,
    biometricConsentAt: row.biometricConsentAt || null,
    consentVersion: row.consentVersion || '',
    createdAt: row.createdAt,
  };
}

async function unlinkMediaForMessage(messageId: number): Promise<number> {
  const assets = (await db
    .select()
    .from(mediaAssets)
    .where(eq(mediaAssets.messageId, messageId)));

  const results = await Promise.all(
    assets.map(async (asset) => {
      const safeName = path.basename(asset.storageFilename || '');
      if (!safeName) return false;
      return await deleteStoredFile('uploads', safeName);
    }),
  );
  const unlinked = results.filter(Boolean).length;
  (await db.delete(mediaAssets).where(eq(mediaAssets.messageId, messageId)));
  return unlinked;
}

async function hydratePollsByMessageIds(
  messageIds: number[],
  viewerUserId?: number,
): Promise<Map<number, ChatPoll>> {
  const result = new Map<number, ChatPoll>();
  if (messageIds.length === 0) return result;

  const pollRows = await db
    .select()
    .from(polls)
    .where(inArray(polls.messageId, messageIds));
  if (pollRows.length === 0) return result;

  const pollIds = pollRows.map((p) => p.id);
  const [optionRows, voteRows, msgEditedRows] = await Promise.all([
    db.select().from(pollOptions).where(inArray(pollOptions.pollId, pollIds)),
    db.select().from(pollVotes).where(inArray(pollVotes.pollId, pollIds)),
    db
      .select({id: messages.id, editedAt: messages.editedAt})
      .from(messages)
      .where(inArray(messages.id, messageIds)),
  ]);
  const editedAtByMessageId = new Map<number, string | null>(
    msgEditedRows.map((m) => [m.id, m.editedAt ?? null]),
  );

  const nonAnonymousPollIds = new Set(
    pollRows.filter((p) => !p.isAnonymous).map((p) => p.id),
  );
  const voterUserIds = Array.from(
    new Set(
      voteRows
        .filter((v) => nonAnonymousPollIds.has(v.pollId))
        .map((v) => v.userId),
    ),
  );
  const voterUserRows =
    voterUserIds.length > 0
      ? await db
          .select({
            id: users.id,
            name: users.name,
            avatarColor: users.avatarColor,
            avatarUrl: users.avatarUrl,
          })
          .from(users)
          .where(inArray(users.id, voterUserIds))
      : [];
  const voterUserMap = new Map<number, PollVoterSummary>(
    voterUserRows.map((u) => [
      u.id,
      {
        id: u.id,
        name: u.name,
        avatarColor: u.avatarColor,
        avatarUrl: u.avatarUrl || null,
      },
    ]),
  );

  const optionsByPoll = new Map<number, Array<typeof pollOptions.$inferSelect>>();
  for (const opt of optionRows) {
    let list = optionsByPoll.get(opt.pollId);
    if (!list) {
      list = [];
      optionsByPoll.set(opt.pollId, list);
    }
    list.push(opt);
  }

  const votesByPoll = new Map<number, Array<typeof pollVotes.$inferSelect>>();
  for (const v of voteRows) {
    let list = votesByPoll.get(v.pollId);
    if (!list) {
      list = [];
      votesByPoll.set(v.pollId, list);
    }
    list.push(v);
  }

  const nowMs = Date.now();
  for (const pollRow of pollRows) {
    const opts = (optionsByPoll.get(pollRow.id) || []).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.id - b.id,
    );
    const votes = votesByPoll.get(pollRow.id) || [];
    const votesByOption = new Map<number, Array<typeof pollVotes.$inferSelect>>();
    const uniqueVoterSet = new Set<number>();
    const myOptionSet = new Set<number>();

    for (const v of votes) {
      uniqueVoterSet.add(v.userId);
      if (typeof viewerUserId === 'number' && v.userId === viewerUserId) {
        myOptionSet.add(v.optionId);
      }
      let list = votesByOption.get(v.optionId);
      if (!list) {
        list = [];
        votesByOption.set(v.optionId, list);
      }
      list.push(v);
    }

    const closesAtMs = pollRow.closesAt ? Date.parse(pollRow.closesAt) : NaN;
    const isExpired = Number.isFinite(closesAtMs) && closesAtMs <= nowMs;
    const isClosed = Boolean(pollRow.isClosed) || Boolean(pollRow.closedAt) || isExpired;

    const hydratedOptions: ChatPollOption[] = opts.map((opt) => {
      const optVotes = votesByOption.get(opt.id) || [];
      if (pollRow.isAnonymous) {
        return {
          id: opt.id,
          label: opt.label,
          position: opt.sortOrder,
          voteCount: optVotes.length,
        };
      }
      const voters: PollVoterSummary[] = optVotes
        .map((v) => voterUserMap.get(v.userId))
        .filter((u): u is PollVoterSummary => Boolean(u));
      return {
        id: opt.id,
        label: opt.label,
        position: opt.sortOrder,
        voteCount: optVotes.length,
        voters,
      };
    });

    result.set(pollRow.messageId, {
      id: pollRow.id,
      messageId: pollRow.messageId,
      question: pollRow.question,
      allowMultiple: Boolean(pollRow.allowMultiple),
      isAnonymous: Boolean(pollRow.isAnonymous),
      isClosed,
      closesAt: pollRow.closesAt ?? null,
      closedAt: pollRow.closedAt ?? null,
      editedAt: editedAtByMessageId.get(pollRow.messageId) ?? null,
      totalVotes: votes.length,
      uniqueVoters: uniqueVoterSet.size,
      myOptionIds: Array.from(myOptionSet),
      options: hydratedOptions,
    });
  }

  return result;
}

async function hydrateMessages(
  rows: Array<typeof messages.$inferSelect>,
  channelSlug?: string,
  viewerUserId?: number,
): Promise<HydratedMessage[]> {
  if (rows.length === 0) return [];

  const userIds = new Set<number>();
  const messageIds: number[] = [];
  const replyIds = new Set<number>();

  for (const r of rows) {
    userIds.add(r.senderId);
    if (r.citizenId) userIds.add(r.citizenId);
    if (r.recipientId) userIds.add(r.recipientId);
    if (r.pinnedById) userIds.add(r.pinnedById);
    if (r.replyToMessageId) replyIds.add(r.replyToMessageId);
    messageIds.push(r.id);
  }

  const parentRows =
    replyIds.size > 0
      ? (await db
          .select()
          .from(messages)
          .where(inArray(messages.id, Array.from(replyIds))))
      : [];
  for (const pr of parentRows) {
    userIds.add(pr.senderId);
  }
  const parentMap = new Map(parentRows.map((p) => [p.id, p]));

  const userRows = (await db
    .select({
      id: users.id,
      name: users.name,
      role: users.role,
      departmentId: users.departmentId,
      avatarColor: users.avatarColor,
      avatarUrl: users.avatarUrl,
    })
    .from(users)
    .where(inArray(users.id, Array.from(userIds))));
  const userMap = new Map(userRows.map((u) => [u.id, u]));

  const deptRows = (await db
    .select({
      id: departments.id,
      name: departments.name,
      shortCode: departments.shortCode,
      logoUrl: departments.logoUrl,
      accentColor: departments.accentColor,
    })
    .from(departments)
    .where(eq(departments.isGeneral, false)));
  const deptMap = new Map(deptRows.map((d) => [d.id, d]));

  const reactionRows = (await db
    .select()
    .from(reactions)
    .where(inArray(reactions.messageId, messageIds)));

  const reactionMap = new Map<
    number,
    Map<string, {emoji: string; count: number; userIds: number[]}>
  >();

  for (const rx of reactionRows) {
    let byEmoji = reactionMap.get(rx.messageId);
    if (!byEmoji) {
      byEmoji = new Map();
      reactionMap.set(rx.messageId, byEmoji);
    }
    let entry = byEmoji.get(rx.emoji);
    if (!entry) {
      entry = {emoji: rx.emoji, count: 0, userIds: []};
      byEmoji.set(rx.emoji, entry);
    }
    entry.count += 1;
    entry.userIds.push(rx.userId);
  }

  const allAssetMessageIds = Array.from(new Set([...messageIds, ...Array.from(replyIds)]));
  const assetRows =
    allAssetMessageIds.length > 0
      ? (await db
          .select()
          .from(mediaAssets)
          .where(inArray(mediaAssets.messageId, allAssetMessageIds)))
          .sort((a, b) => a.id - b.id)
      : [];

  const assetMap = new Map<number, MessageAttachment[]>();
  for (const asset of assetRows) {
    let list = assetMap.get(asset.messageId);
    if (!list) {
      list = [];
      assetMap.set(asset.messageId, list);
    }
    list.push({
      id: asset.id,
      url: signUploadFilename(asset.storageFilename),
      name: asset.originalName,
      type: asset.mediaKind,
      size: asset.sizeBytes,
      mimeType: asset.mimeType,
    });
  }

  const pollMap = await hydratePollsByMessageIds(allAssetMessageIds, viewerUserId);

  return rows.map((r) => {
    const sender = userMap.get(r.senderId);
    const senderDept =
      sender?.role === 'department' && sender.departmentId ? deptMap.get(sender.departmentId) : undefined;
    const isDeptIdentity = Boolean(r.sendAsDepartment && senderDept);
    const citizen = r.citizenId ? userMap.get(r.citizenId) : undefined;
    const msgReactions = reactionMap.get(r.id);
    const parent = r.replyToMessageId ? parentMap.get(r.replyToMessageId) : undefined;
    const parentSender = parent ? userMap.get(parent.senderId) : undefined;
    const parentDept =
      parentSender?.role === 'department' && parentSender.departmentId
        ? deptMap.get(parentSender.departmentId)
        : undefined;
    const parentAsDept = Boolean(parent?.sendAsDepartment && parentDept);
    const parentAssets = parent ? assetMap.get(parent.id) || [] : [];
    const parentAttachmentCount =
      parentAssets.length > 0 ? parentAssets.length : parent?.attachmentUrl ? 1 : 0;

    const msgAttachments = assetMap.get(r.id) || [];
    const attachments: MessageAttachment[] =
      msgAttachments.length > 0
        ? msgAttachments
        : r.attachmentUrl
          ? [
              {
                url: r.attachmentUrl,
                name: r.attachmentName || 'attachment',
                type: r.attachmentType || 'document',
                size: r.attachmentSize ?? null,
              },
            ]
          : [];

    const parentPoll = parent ? pollMap.get(parent.id) : undefined;
    const replyTo: ReplyPreview | null = parent
      ? {
          id: parent.id,
          senderId: parent.senderId,
          senderName: parentAsDept
            ? `${parentDept!.name} (${parentDept!.shortCode})`
            : parentSender?.name || 'Unknown User',
          senderRole: parentSender?.role || 'citizen',
          sendAsDepartment: parentAsDept,
          senderDepartmentName: parentDept?.name || null,
          senderDepartmentShortCode: parentDept?.shortCode || null,
          content: parent.content || (parentPoll ? `Poll: ${parentPoll.question}` : ''),
          attachmentName: parent.attachmentName,
          attachmentType: parent.attachmentType,
          attachmentCount: parentAttachmentCount,
        }
      : null;

    return {
      id: r.id,
      channelId: r.channelId,
      channelSlug,
      senderId: r.senderId,
      senderName: sender?.name || 'Unknown User',
      senderRole: sender?.role || 'citizen',
      senderAvatarColor: sender?.avatarColor || '#059669',
      senderAvatarUrl: sender?.avatarUrl || null,
      sendAsDepartment: isDeptIdentity,
      senderDepartmentId: senderDept?.id ?? null,
      senderDepartmentName: senderDept?.name || null,
      senderDepartmentShortCode: senderDept?.shortCode || null,
      senderDepartmentLogoUrl: senderDept?.logoUrl || null,
      senderDepartmentAccentColor: senderDept?.accentColor || null,
      recipientId: r.recipientId ?? null,
      citizenId: r.citizenId,
      citizenName: citizen?.name || null,
      replyToMessageId: r.replyToMessageId ?? null,
      replyTo,
      content: r.content,
      attachmentUrl: attachments[0]?.url ?? r.attachmentUrl,
      attachmentName: attachments[0]?.name ?? r.attachmentName,
      attachmentType: attachments[0]?.type ?? r.attachmentType,
      attachmentSize: attachments[0]?.size ?? r.attachmentSize,
      attachments,
      clientTempId: r.clientTempId,
      status: r.status,
      isPinned: Boolean(r.isPinned),
      pinnedAt: r.pinnedAt ?? null,
      pinnedById: r.pinnedById ?? null,
      pinnedByName: r.pinnedById ? userMap.get(r.pinnedById)?.name || null : null,
      createdAt: r.createdAt,
      editedAt: r.editedAt ?? null,
      reactions: msgReactions ? Array.from(msgReactions.values()) : [],
      poll: pollMap.get(r.id) ?? null,
    };
  });
}

async function getReactionsForMessage(messageId: number): Promise<HydratedMessage['reactions']> {
  const rows = (await db.select().from(reactions).where(eq(reactions.messageId, messageId)));
  const byEmoji = new Map<string, {emoji: string; count: number; userIds: number[]}>();
  for (const rx of rows) {
    let entry = byEmoji.get(rx.emoji);
    if (!entry) {
      entry = {emoji: rx.emoji, count: 0, userIds: []};
      byEmoji.set(rx.emoji, entry);
    }
    entry.count += 1;
    entry.userIds.push(rx.userId);
  }
  return Array.from(byEmoji.values());
}

async function unlinkDirectMediaForMessage(messageId: number): Promise<number> {
  const assets = await db
    .select()
    .from(directMediaAssets)
    .where(eq(directMediaAssets.messageId, messageId));

  const results = await Promise.all(
    assets.map(async (asset) => {
      const safeName = path.basename(asset.storageFilename || '');
      if (!safeName) return false;
      return await deleteStoredFile('uploads', safeName);
    }),
  );
  const unlinked = results.filter(Boolean).length;
  await db.delete(directMediaAssets).where(eq(directMediaAssets.messageId, messageId));
  return unlinked;
}

async function getDirectReactionsForMessage(
  messageId: number,
): Promise<HydratedDirectMessage['reactions']> {
  const rows = await db
    .select()
    .from(directReactions)
    .where(eq(directReactions.messageId, messageId));
  const byEmoji = new Map<string, {emoji: string; count: number; userIds: number[]}>();
  for (const rx of rows) {
    let entry = byEmoji.get(rx.emoji);
    if (!entry) {
      entry = {emoji: rx.emoji, count: 0, userIds: []};
      byEmoji.set(rx.emoji, entry);
    }
    entry.count += 1;
    entry.userIds.push(rx.userId);
  }
  return Array.from(byEmoji.values());
}

async function hydrateDirectMessages(
  rows: Array<typeof directMessages.$inferSelect>,
): Promise<HydratedDirectMessage[]> {
  if (rows.length === 0) return [];

  const userIds = new Set<number>();
  const messageIds: number[] = [];
  const replyIds = new Set<number>();

  for (const r of rows) {
    userIds.add(r.senderId);
    userIds.add(r.recipientId);
    if (r.replyToMessageId) replyIds.add(r.replyToMessageId);
    messageIds.push(r.id);
  }

  const parentRows =
    replyIds.size > 0
      ? await db
          .select()
          .from(directMessages)
          .where(inArray(directMessages.id, Array.from(replyIds)))
      : [];
  for (const pr of parentRows) {
    userIds.add(pr.senderId);
  }
  const parentMap = new Map(parentRows.map((p) => [p.id, p]));

  const userRows = await db
    .select({
      id: users.id,
      name: users.name,
      role: users.role,
      departmentId: users.departmentId,
      avatarColor: users.avatarColor,
      avatarUrl: users.avatarUrl,
    })
    .from(users)
    .where(inArray(users.id, Array.from(userIds)));
  const userMap = new Map(userRows.map((u) => [u.id, u]));

  const deptRows = await db
    .select({
      id: departments.id,
      shortCode: departments.shortCode,
    })
    .from(departments)
    .where(eq(departments.isGeneral, false));
  const deptMap = new Map(deptRows.map((d) => [d.id, d]));

  const reactionRows = await db
    .select()
    .from(directReactions)
    .where(inArray(directReactions.messageId, messageIds));
  const reactionMap = new Map<
    number,
    Map<string, {emoji: string; count: number; userIds: number[]}>
  >();
  for (const rx of reactionRows) {
    let byEmoji = reactionMap.get(rx.messageId);
    if (!byEmoji) {
      byEmoji = new Map();
      reactionMap.set(rx.messageId, byEmoji);
    }
    let entry = byEmoji.get(rx.emoji);
    if (!entry) {
      entry = {emoji: rx.emoji, count: 0, userIds: []};
      byEmoji.set(rx.emoji, entry);
    }
    entry.count += 1;
    entry.userIds.push(rx.userId);
  }

  const allAssetMessageIds = Array.from(new Set([...messageIds, ...Array.from(replyIds)]));
  const assetRows =
    allAssetMessageIds.length > 0
      ? (
          await db
            .select()
            .from(directMediaAssets)
            .where(inArray(directMediaAssets.messageId, allAssetMessageIds))
        ).sort((a, b) => a.id - b.id)
      : [];
  const assetMap = new Map<number, MessageAttachment[]>();
  for (const asset of assetRows) {
    let list = assetMap.get(asset.messageId);
    if (!list) {
      list = [];
      assetMap.set(asset.messageId, list);
    }
    list.push({
      id: asset.id,
      url: signUploadFilename(asset.storageFilename),
      name: asset.originalName,
      type: asset.mediaKind,
      size: asset.sizeBytes,
      mimeType: asset.mimeType,
    });
  }

  return rows.map((r) => {
    const sender = userMap.get(r.senderId);
    const senderDept =
      sender?.role === 'department' && sender.departmentId
        ? deptMap.get(sender.departmentId)
        : undefined;
    const msgReactions = reactionMap.get(r.id);
    const parent = r.replyToMessageId ? parentMap.get(r.replyToMessageId) : undefined;
    const parentSender = parent ? userMap.get(parent.senderId) : undefined;
    const parentAssets = parent ? assetMap.get(parent.id) || [] : [];
    const parentAttachmentCount =
      parentAssets.length > 0 ? parentAssets.length : parent?.attachmentUrl ? 1 : 0;

    const msgAttachments = assetMap.get(r.id) || [];
    const attachments: MessageAttachment[] =
      msgAttachments.length > 0
        ? msgAttachments
        : r.attachmentUrl
          ? [
              {
                url: r.attachmentUrl,
                name: r.attachmentName || 'attachment',
                type: r.attachmentType || 'document',
                size: r.attachmentSize ?? null,
              },
            ]
          : [];

    const replyTo: DirectReplyPreview | null = parent
      ? {
          id: parent.id,
          senderId: parent.senderId,
          senderName: parentSender?.name || 'Unknown User',
          senderRole: parentSender?.role || 'citizen',
          content: parent.content || '',
          attachmentName: parent.attachmentName,
          attachmentType: parent.attachmentType,
          attachmentCount: parentAttachmentCount,
        }
      : null;

    const quotedRoomMessage: DirectQuotedRoomPreview | null =
      r.quotedRoomMessageId && r.quotedRoomSlug && r.quotedRoomName && r.quotedSenderName
        ? {
            roomMessageId: r.quotedRoomMessageId,
            roomSlug: r.quotedRoomSlug,
            roomName: r.quotedRoomName,
            senderName: r.quotedSenderName,
            content: r.quotedContent || '',
          }
        : null;

    return {
      id: r.id,
      conversationId: r.conversationId,
      senderId: r.senderId,
      senderName: sender?.name || 'Unknown User',
      senderRole: sender?.role || 'citizen',
      senderAvatarColor: sender?.avatarColor || '#059669',
      senderAvatarUrl: sender?.avatarUrl || null,
      senderDepartmentShortCode: senderDept?.shortCode || null,
      recipientId: r.recipientId,
      replyToMessageId: r.replyToMessageId ?? null,
      replyTo,
      quotedRoomMessage,
      content: r.content,
      attachmentUrl: attachments[0]?.url ?? r.attachmentUrl,
      attachmentName: attachments[0]?.name ?? r.attachmentName,
      attachmentType: attachments[0]?.type ?? r.attachmentType,
      attachmentSize: attachments[0]?.size ?? r.attachmentSize,
      attachments,
      clientTempId: r.clientTempId,
      createdAt: r.createdAt,
      editedAt: r.editedAt ?? null,
      reactions: msgReactions ? Array.from(msgReactions.values()) : [],
    };
  });
}

async function serializeDirectConversations(
  convRows: Array<typeof directConversations.$inferSelect>,
  viewerUserId: number,
) {
  if (convRows.length === 0) return [];
  const convIds = convRows.map((c) => c.id);
  const peerIds = Array.from(
    new Set(convRows.map((c) => (c.userOneId === viewerUserId ? c.userTwoId : c.userOneId))),
  );
  const onlineSet = new Set(getOnlineUserIds());

  const [peerRows, deptRows, latestIdRows] = await Promise.all([
    peerIds.length > 0
      ? db
          .select({
            id: users.id,
            name: users.name,
            role: users.role,
            avatarColor: users.avatarColor,
            avatarUrl: users.avatarUrl,
            departmentId: users.departmentId,
          })
          .from(users)
          .where(inArray(users.id, peerIds))
      : Promise.resolve([]),
    db
      .select({id: departments.id, shortCode: departments.shortCode})
      .from(departments)
      .where(eq(departments.isGeneral, false)),
    db
      .select({
        conversationId: directMessages.conversationId,
        maxId: sql<number>`cast(max(${directMessages.id}) as integer)`,
      })
      .from(directMessages)
      .where(inArray(directMessages.conversationId, convIds))
      .groupBy(directMessages.conversationId),
  ]);

  const peerMap = new Map(peerRows.map((u) => [u.id, u]));
  const deptShortCodeMap = new Map(deptRows.map((d) => [d.id, d.shortCode]));
  const latestIds = latestIdRows.map((r) => r.maxId).filter((id) => Number.isFinite(id) && id > 0);
  const latestMessages =
    latestIds.length > 0
      ? await db.select().from(directMessages).where(inArray(directMessages.id, latestIds))
      : [];
  const latestMsgByConv = new Map(latestMessages.map((m) => [m.conversationId, m]));

  const minReadId = convRows.reduce((minVal, c) => {
    const isUserOne = c.userOneId === viewerUserId;
    const readId = (isUserOne ? c.userOneLastReadMsgId : c.userTwoLastReadMsgId) || 0;
    const clearedId = (isUserOne ? c.userOneClearedBeforeMsgId : c.userTwoClearedBeforeMsgId) || 0;
    return Math.min(minVal, Math.max(readId, clearedId));
  }, Number.MAX_SAFE_INTEGER);

  const unreadCandidates = await db
    .select({
      id: directMessages.id,
      conversationId: directMessages.conversationId,
      senderId: directMessages.senderId,
    })
    .from(directMessages)
    .where(
      and(
        inArray(directMessages.conversationId, convIds),
        ne(directMessages.senderId, viewerUserId),
        minReadId < Number.MAX_SAFE_INTEGER && minReadId > 0
          ? gt(directMessages.id, minReadId)
          : sql`1 = 1`,
      ),
    );

  const readCutoffByConv = new Map<number, number>();
  for (const c of convRows) {
    const isUserOne = c.userOneId === viewerUserId;
    const readId = (isUserOne ? c.userOneLastReadMsgId : c.userTwoLastReadMsgId) || 0;
    const clearedId = (isUserOne ? c.userOneClearedBeforeMsgId : c.userTwoClearedBeforeMsgId) || 0;
    readCutoffByConv.set(c.id, Math.max(readId, clearedId));
  }
  const unreadCountByConv = new Map<number, number>();
  for (const candidate of unreadCandidates) {
    const cutoff = readCutoffByConv.get(candidate.conversationId) ?? 0;
    if (candidate.id > cutoff) {
      unreadCountByConv.set(
        candidate.conversationId,
        (unreadCountByConv.get(candidate.conversationId) || 0) + 1,
      );
    }
  }

  return convRows
    .map((c) => {
      const isUserOne = c.userOneId === viewerUserId;
      const peerId = isUserOne ? c.userTwoId : c.userOneId;
      const peer = peerMap.get(peerId);
      if (!peer) return null;
      const clearedId =
        (isUserOne ? c.userOneClearedBeforeMsgId : c.userTwoClearedBeforeMsgId) || 0;
      const rawLastMsg = latestMsgByConv.get(c.id) || null;
      const lastMsg = rawLastMsg && rawLastMsg.id > clearedId ? rawLastMsg : null;
      return {
        id: c.id,
        peer: {
          id: peer.id,
          name: peer.name,
          role: peer.role,
          avatarColor: peer.avatarColor,
          avatarUrl: peer.avatarUrl || null,
          isOnline: onlineSet.has(peer.id),
          departmentId: peer.departmentId ?? null,
          departmentShortCode:
            peer.role === 'department' && peer.departmentId
              ? deptShortCodeMap.get(peer.departmentId) || null
              : null,
        },
        lastMessageAt: lastMsg ? lastMsg.createdAt : null,
        unreadCount: unreadCountByConv.get(c.id) || 0,
        lastMessage: lastMsg
          ? {
              id: lastMsg.id,
              senderId: lastMsg.senderId,
              content: lastMsg.content,
              attachmentName: lastMsg.attachmentName ?? null,
              attachmentType: lastMsg.attachmentType ?? null,
              hasAttachment: Boolean(lastMsg.attachmentUrl),
              createdAt: lastMsg.createdAt,
            }
          : null,
        isMuted: Boolean(isUserOne ? c.userOneMuted : c.userTwoMuted),
        isPinned: Boolean(isUserOne ? c.userOnePinned : c.userTwoPinned),
        createdAt: c.createdAt,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .sort((a, b) => (a.isPinned === b.isPinned ? 0 : a.isPinned ? -1 : 1));
}

type DepartmentSignupMode = 'open' | 'restricted' | 'disabled';

function isAcceptedTerms(value: unknown): boolean {
  return value === true || value === 'true';
}

/** Checks if email, phone, or national_id is already in use by another user. */
async function findDuplicateUser(
  email: string,
  phone: string,
  nationalId: string,
  excludeUserId?: number,
): Promise<string | null> {
  if (email) {
    const byEmail = (await db.select({id: users.id}).from(users).where(eq(users.email, email)))[0];
    if (byEmail && byEmail.id !== excludeUserId) return 'email';
  }
  if (phone) {
    const byPhone = (await db.select({id: users.id}).from(users).where(eq(users.phone, phone)))[0];
    if (byPhone && byPhone.id !== excludeUserId) return 'phone';
  }
  if (nationalId) {
    const byId = (await db.select({id: users.id}).from(users).where(eq(users.nationalId, nationalId)))[0];
    if (byId && byId.id !== excludeUserId) return 'national ID';
  }
  return null;
}

const PASSCODE_FAIL_WINDOW_MS = 10 * 60 * 1000;
const PASSCODE_MAX_FAILURES = 10;
const passcodeFailureBuckets = new Map<string, {count: number; resetAt: number}>();

function getPasscodeThrottleRemainingMs(key: string): number {
  const entry = passcodeFailureBuckets.get(key);
  if (!entry) return 0;
  const now = Date.now();
  if (now >= entry.resetAt) {
    passcodeFailureBuckets.delete(key);
    return 0;
  }
  return entry.count >= PASSCODE_MAX_FAILURES ? entry.resetAt - now : 0;
}

function recordPasscodeFailure(key: string) {
  const now = Date.now();
  const entry = passcodeFailureBuckets.get(key);
  if (!entry || now >= entry.resetAt) {
    passcodeFailureBuckets.set(key, {count: 1, resetAt: now + PASSCODE_FAIL_WINDOW_MS});
  } else {
    entry.count += 1;
  }
  if (passcodeFailureBuckets.size > 5000) {
    for (const [k, v] of passcodeFailureBuckets.entries()) {
      if (now >= v.resetAt) passcodeFailureBuckets.delete(k);
    }
  }
}

function clearPasscodeFailures(key: string) {
  passcodeFailureBuckets.delete(key);
}

async function findUserByIdentifier(identifier: string) {
  const raw = identifier.trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const phoneLookup = validateKenyanPhone(raw);
  return (
    (await db
      .select()
      .from(users)
      .where(
        or(
          eq(users.email, lower),
          eq(users.phone, raw),
          ...(phoneLookup.valid ? [eq(users.phone, phoneLookup.normalized)] : []),
          eq(users.nationalId, raw),
          sql`lower(trim(${users.nationalId})) = ${lower}`,
        ),
      ))[0] ?? null
  );
}

async function getThemePayload(): Promise<{mode: 'light' | 'dark' | 'system'; forced: boolean}> {
  const cfg = await getAppConfigMap();
  const rawMode = (cfg.theme_mode || 'system').trim();
  const mode: 'light' | 'dark' | 'system' =
    rawMode === 'light' || rawMode === 'dark' ? rawMode : 'system';
  return {
    mode,
    forced: cfg.theme_forced === 'true',
  };
}

async function getFaceVerificationMode(): Promise<FaceVerificationMode> {
  const cfg = await getAppConfigMap();
  return (cfg.face_verification_mode || '').trim() === 'manual' ? 'manual' : 'auto';
}

async function getFaceAuthEnabled(): Promise<boolean> {
  const cfg = await getAppConfigMap();
  if (cfg.face_auth_enabled !== undefined) {
    return cfg.face_auth_enabled === 'true';
  }
  return true;
}

async function getEnforceSignupIdVerification(): Promise<boolean> {
  const cfg = await getAppConfigMap();
  if (cfg.enforce_signup_id_verification !== undefined) {
    return cfg.enforce_signup_id_verification === 'true';
  }
  return true;
}

const DIRECT_MESSAGING_DISABLED_ERROR =
  'Private direct messages are currently disabled by the centre administrator.';

async function getCitizenToCitizenDmEnabled(): Promise<boolean> {
  const cfg = await getAppConfigMap();
  return cfg.citizen_to_citizen_dm_enabled === 'true';
}

async function requireDirectMessagingEnabled(
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!(await getCitizenToCitizenDmEnabled())) {
      res.status(403).json({error: DIRECT_MESSAGING_DISABLED_ERROR});
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}

function stripBiometricPercentageText(text: string): string {
  return text
    .replace(/\s*\(\s*\d+(?:\.\d+)?%\s*(?:biometric\s+(?:match|similarity))?\s*\)/gi, '')
    .replace(/\s+\./g, '.')
    .replace(/\s+/g, ' ')
    .trim();
}

function redactFaceVerificationForCitizen<
  T extends {confidence?: number | null; summary?: string | null},
>(item: T): T {
  return {
    ...item,
    confidence: null,
    summary:
      typeof item.summary === 'string'
        ? stripBiometricPercentageText(item.summary)
        : item.summary,
  };
}

const MAX_LOGIN_FAILURES = 5;
const ACCOUNT_LOCK_DURATION_MS = 30 * 60 * 1000;

async function clearLoginFailuresAndLocks(userId: number): Promise<void> {
  await db
    .update(users)
    .set({
      failedLoginAttempts: 0,
      lockedUntil: null,
      lockReason: '',
    })
    .where(eq(users.id, userId));
  invalidateAuthUserCache(userId);
}

async function recordFailedLoginAttempt(userRow: typeof users.$inferSelect): Promise<{
  lockedNow: boolean;
  lockedUntil: string | null;
  remainingAttempts: number;
}> {
  const nextAttempts = (userRow.failedLoginAttempts || 0) + 1;
  if (nextAttempts >= MAX_LOGIN_FAILURES) {
    const lockedUntil = new Date(Date.now() + ACCOUNT_LOCK_DURATION_MS).toISOString();
    await db
      .update(users)
      .set({
        failedLoginAttempts: nextAttempts,
        lockedUntil,
        lockReason: 'Too many failed sign-in attempts',
      })
      .where(eq(users.id, userRow.id));
    invalidateAuthUserCache(userRow.id);
    await revokeAllUserSessions(userRow.id, 'account_locked');
    disconnectUserSockets(userRow.id, 'Account locked after multiple failed attempts');
    broadcastAdminAttentionUpdated('account_locked');
    void getStaffUsersByRight('canManageUsers', userRow.id)
      .then((staff) => {
        if (staff.length === 0) return;
        return sendPushToUsers(
          staff.map((s) => s.id),
          {
            title: 'Security Alert: Account Locked',
            body: `${userRow.name} (${userRow.email}) was temporarily locked after failed sign-in attempts.`,
            url: '/admin/users',
            tag: `admin-security-lock-${userRow.id}`,
          },
        );
      })
      .catch(() => {});
    return {lockedNow: true, lockedUntil, remainingAttempts: 0};
  }
  await db
    .update(users)
    .set({failedLoginAttempts: nextAttempts})
    .where(eq(users.id, userRow.id));
  return {
    lockedNow: false,
    lockedUntil: null,
    remainingAttempts: Math.max(0, MAX_LOGIN_FAILURES - nextAttempts),
  };
}

async function sendAccountLockedResponse(
  res: Response,
  userRow: typeof users.$inferSelect,
  customMessage?: string,
): Promise<void> {
  const faceAuthEnabled = await getFaceAuthEnabled();
  res.status(423).json({
    error:
      customMessage ||
      'Your account is locked for security. Verify your face or use a backup recovery code to unlock access.',
    accountLocked: true,
    lockedUntil: userRow.lockedUntil || null,
    lockReason: userRow.lockReason || '',
    canUnlockWithFace: Boolean(faceAuthEnabled && userRow.faceReferenceUrl),
  });
}

async function completeLoginWithSingleDeviceCheck(params: {
  req: Request;
  res: Response;
  userRow: typeof users.$inferSelect;
  authMethod: 'password' | 'passcode' | 'face';
  faceVerified?: boolean;
  explicitDeviceId?: string;
  extraPayload?: Record<string, unknown>;
}): Promise<void> {
  const {
    req,
    res,
    userRow,
    authMethod,
    faceVerified = false,
    explicitDeviceId,
    extraPayload,
  } = params;
  if ((userRow.failedLoginAttempts || 0) > 0 || userRow.lockedUntil) {
    await clearLoginFailuresAndLocks(userRow.id);
  }
  const device = extractDeviceMetadata(req, explicitDeviceId);
  const check = await evaluateSingleDeviceLogin(userRow.id, device);

  if (check.allowedImmediately) {
    if (!userRow.termsAcceptedAt || !userRow.privacyAcceptedAt || userRow.consentVersion !== CONSENT_POLICY_VERSION) {
      const now = new Date().toISOString();
      await db
        .update(users)
        .set({
          termsAcceptedAt: userRow.termsAcceptedAt || now,
          privacyAcceptedAt: userRow.privacyAcceptedAt || now,
          consentVersion: CONSENT_POLICY_VERSION,
        })
        .where(eq(users.id, userRow.id));
      invalidateAuthUserCache(userRow.id);
    }
    const {token, tokenHash} = await issueSingleDeviceSession({
      userId: userRow.id,
      device,
      verifiedVia: authMethod === 'face' ? 'face_verification' : 'initial_login',
    });
    disconnectUserSockets(userRow.id, 'Signed in on a new session', {exceptTokenHash: tokenHash});
    setSessionCookie(res, token);
    const freshRow = (await db.select().from(users).where(eq(users.id, userRow.id)))[0] ?? userRow;
    res.json({
      ...(extraPayload || {}),
      token,
      user: await serializeUser(freshRow),
      currentDeviceId: device.deviceId,
    });
    return;
  }

  const faceAuthEnabled = await getFaceAuthEnabled();
  const emailSupported = await isEmailConfigured();
  const canUseFaceVerification = Boolean((faceAuthEnabled || faceVerified) && userRow.faceReferenceUrl);
  const availableMethods: string[] = [];
  if (faceVerified && canUseFaceVerification) {
    availableMethods.push('face_confirm');
  }
  if (canUseFaceVerification) {
    availableMethods.push('face');
  }
  if (authMethod !== 'password') {
    availableMethods.push('password');
  }
  if (authMethod !== 'passcode' && Boolean(userRow.passcodeHash)) {
    availableMethods.push('passcode');
  }
  if (emailSupported) {
    availableMethods.push('email_code');
  }
  availableMethods.push('recovery_code');

  const challengeToken = createDeviceChallengeToken({
    uid: userRow.id,
    deviceId: device.deviceId,
    reason: check.reason!,
    authMethod,
    faceVerified,
  });

  const message =
    check.reason === 'active_other_device'
      ? `Your account is active on ${check.activeSessionDevice?.deviceName || 'another device'}. Verify your identity to sign out that device and link this one.`
      : 'Unrecognized device detected. Verify your identity to link this device and continue.';

  res.status(409).json({
    error: message,
    requiresDeviceVerification: true,
    challengeToken,
    reason: check.reason,
    activeDevice: check.activeSessionDevice,
    currentDevice: {
      deviceName: device.deviceName,
      browser: device.browser,
      os: device.os,
    },
    canUseFaceVerification,
    availableMethods,
    hasPasscode: Boolean(userRow.passcodeHash),
    emailSupported,
  });
}

async function sendSignupVerificationChallenge(
  res: Response,
  params: {
    userRow: typeof users.$inferSelect;
    branding: Awaited<ReturnType<typeof getBrandingPayload>>;
    statusCode: 201 | 403;
    pendingApproval?: boolean;
    department?: typeof departments.$inferSelect;
  },
): Promise<void> {
  const {userRow, branding, statusCode, pendingApproval = false, department} = params;
  if (!(await isEmailConfigured())) {
    res.status(403).json({
      error:
        'Your email address has not been verified yet and SMTP email delivery is unavailable. Ask the centre administrator to configure SMTP or verify your account.',
    });
    return;
  }

  const challenge = await createEmailOtpChallenge({
    userId: userRow.id,
    purpose: 'signup_verify',
    ttlSeconds: 900,
  });

  await sendEmailNotification({
    to: userRow.email,
    subject: `[${branding.appName}] Verify your email address`,
    text: `Hello ${userRow.name}, your email verification code for ${branding.appName} is ${challenge.code}. It expires in 15 minutes.`,
    html: buildOtpVerificationEmailHtml({
      branding,
      badgeLabel: 'Email verification',
      badgeTone: 'amber',
      title: 'Verify your email address',
      recipientName: userRow.name,
      introText: `Enter this 6-digit verification code to confirm your email address and activate your account on ${branding.appName}.`,
      code: challenge.code,
      expiresInMinutes: 15,
      detailRows: [{label: 'Account email', value: userRow.email}],
      securityNote:
        'If you did not create an account at this Huduma Centre workspace, you can safely ignore this message.',
    }),
  });

  const masked = maskEmailAddress(userRow.email);
  res.status(statusCode).json({
    error:
      statusCode === 403
        ? `Verify your email address before continuing. We sent a 6-digit verification code to ${masked}.`
        : undefined,
    requiresEmailVerification: true,
    verificationToken: challenge.challengeToken,
    emailMasked: masked,
    expiresAt: challenge.expiresAt,
    resendCooldownSeconds: 45,
    pendingApproval,
    ...(department ? {department} : {}),
    ...(statusCode === 201
      ? {
          email: userRow.email,
          user: await serializeUser(userRow),
          message: `We sent a 6-digit verification code to ${userRow.email}. Enter it below to finish verifying your account.`,
        }
      : {}),
  });
}

async function sendEmailTwoFactorChallenge(
  res: Response,
  params: {
    userRow: typeof users.$inferSelect;
    context: 'login' | 'dept_link';
    authMethod?: 'password' | 'passcode';
    deviceId?: string;
  },
): Promise<void> {
  const {userRow, context, authMethod, deviceId} = params;
  if (!(await isEmailConfigured())) {
    res.status(503).json({
      error:
        'Two-factor email verification is enabled on this account, but SMTP email delivery is currently unavailable. Contact the centre administrator or use account recovery.',
    });
    return;
  }
  const branding = await getBrandingPayload();
  const challenge = await createEmailOtpChallenge({
    userId: userRow.id,
    purpose: context === 'login' ? 'login_email_2fa' : 'dept_link_email_2fa',
    authMethod,
    deviceId,
    ttlSeconds: 600,
  });

  await sendEmailNotification({
    to: userRow.email,
    subject: `[${branding.appName}] Your two-factor sign-in code`,
    text: `Hello ${userRow.name}, your two-factor sign-in code for ${branding.appName} is ${challenge.code}. It expires in 10 minutes. If you did not try to sign in, change your password immediately.`,
    html: buildOtpVerificationEmailHtml({
      branding,
      badgeLabel: 'Two-factor email OTP',
      badgeTone: 'red',
      title:
        context === 'login'
          ? 'Verify your sign-in code'
          : 'Confirm your officer account link',
      recipientName: userRow.name,
      introText: `Your credentials matched. Enter the 6-digit verification code below to finish your ${context === 'login' ? 'sign-in' : 'department account verification'} on ${branding.appName}.`,
      code: challenge.code,
      expiresInMinutes: 10,
      securityNote:
        'If you did not attempt to sign in, someone may have your password. Change your password or lock your account immediately.',
    }),
  });

  const masked = maskEmailAddress(userRow.email);
  res.status(409).json({
    error: `Two-factor email verification is enabled on this account. Enter the 6-digit code sent to ${masked} to continue.`,
    requiresEmail2fa: true,
    challengeToken: challenge.challengeToken,
    context,
    ...(authMethod ? {authMethod} : {}),
    userName: userRow.name,
    emailMasked: masked,
    expiresAt: challenge.expiresAt,
    resendCooldownSeconds: 45,
  });
}

async function getDepartmentSignupPolicy(): Promise<{mode: DepartmentSignupMode; code: string}> {
  const cfg = await getAppConfigMap();
  const rawMode = (cfg.department_signup_mode || 'open').trim();
  const mode: DepartmentSignupMode =
    rawMode === 'restricted' || rawMode === 'disabled' ? rawMode : 'open';
  return {
    mode,
    code: (cfg.department_signup_code || '').trim(),
  };
}

async function getMessageMediaLimitMb(): Promise<number> {
  const cfg = await getAppConfigMap();
  const raw = Number(cfg.max_message_media_mb);
  if (
    Number.isInteger(raw) &&
    raw >= MIN_MAX_MESSAGE_MEDIA_MB &&
    raw <= MAX_CONFIGURABLE_MESSAGE_MEDIA_MB
  ) {
    return raw;
  }
  return DEFAULT_MAX_MESSAGE_MEDIA_MB;
}

async function getMessageMediaLimitBytes(): Promise<number> {
  return await getMessageMediaLimitMb() * 1024 * 1024;
}

async function getBrandingPayload() {
  const cfg = await getAppConfigMap();
  const configuredCenter =
    (cfg.center_name || '').trim() ||
    (cfg.app_name && cfg.app_name.trim() !== 'Huduma Hub' ? cfg.app_name.trim() : '');
  return {
    appName: 'Huduma Hub',
    centerName: configuredCenter || 'Huduma Centre',
    centerLocation: cfg.center_location || '',
    supportEmail: cfg.support_email || '',
    supportPhone: cfg.support_phone || '',
    centerDescription: cfg.center_description || '',
    serviceHours: cfg.center_service_hours || 'Monday – Friday, 8:00 AM – 5:00 PM',
    dpoName: cfg.dpo_name || '',
    dpoEmail: cfg.dpo_email || '',
    dpoPhone: cfg.dpo_phone || '',
    odpcRegistrationNumber: cfg.odpc_registration_number || '',
    logoUrl: cfg.app_logo_url || null,
    heroImageUrl: cfg.center_hero_image_url || null,
  };
}

function getDeptRoomType(dept: {isGeneral?: boolean | number | null; roomType?: string | null}): RoomType {
  if (dept.isGeneral || dept.roomType === 'general') return 'general';
  if (dept.roomType === 'custom') return 'custom';
  return 'department';
}

async function canUserAccessCentreRoom(
  room: {
    id: number;
    isGeneral?: boolean | number | null;
    roomType?: string | null;
    isPublic?: boolean | number | null;
    isBlocked?: boolean | number | null;
  },
  user: {id: number; role: UserRole; permissions?: ManagerPermissions},
): Promise<boolean> {
  if (user.role === 'admin' || hasAdminRight(user, 'canManageChatrooms')) return true;
  if (room.isBlocked) return false;
  if (Boolean(room.isPublic)) return true;
  return await isUserCustomRoomMember(room.id, user.id);
}

async function readOptionalAuthUser(req: Request) {
  const {token} = extractRequestToken(req);
  if (!token) return null;
  const payload = await verifyAccessToken(token);
  if (!payload) return null;
  const user = await loadUserById(payload.uid);
  if (!user || user.isBlocked) return null;
  return user;
}

const VALID_EVENT_CATEGORIES: ReadonlyArray<EventCategory> = [
  'Service Clinic',
  'Outreach',
  'Town Hall',
  'Mobile Desk',
  'Announcement',
];

function normalizeEventCategory(raw: unknown): EventCategory {
  if (typeof raw === 'string') {
    const found = VALID_EVENT_CATEGORIES.find(
      (c) => c.toLowerCase() === raw.trim().toLowerCase(),
    );
    if (found) return found;
  }
  return 'Service Clinic';
}

function serializeEventGalleryRow(img: typeof eventImages.$inferSelect) {
  return {
    id: img.id,
    eventId: img.eventId,
    url: `/api/event-gallery/${encodeURIComponent(img.filename)}`,
    thumbUrl: `/api/event-gallery/${encodeURIComponent(img.thumbFilename)}`,
    downloadUrl: `/api/event-gallery/${encodeURIComponent(img.filename)}?download=1`,
    originalName: img.originalName || '',
    caption: img.caption || '',
    width: img.width || 0,
    height: img.height || 0,
    sizeBytes: img.sizeBytes || 0,
    thumbSizeBytes: img.thumbSizeBytes || 0,
    position: img.position || 0,
    createdAt: img.createdAt,
  };
}

function parseSponsorIdsInput(raw: unknown): number[] {
  let items: unknown[] = [];
  if (Array.isArray(raw)) {
    items = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) items = parsed;
      } catch {
        return [];
      }
    } else {
      items = trimmed.split(',');
    }
  } else {
    return [];
  }

  const unique: number[] = [];
  const seen = new Set<number>();
  for (const item of items) {
    const num = Number(item);
    if (!Number.isInteger(num) || num <= 0 || seen.has(num)) continue;
    seen.add(num);
    unique.push(num);
    if (unique.length >= 50) break;
  }
  return unique;
}

async function syncEventSponsors(eventId: number, rawIds: number[]): Promise<void> {
  let validOrderedIds: number[] = [];
  if (rawIds.length > 0) {
    const existingRows = await db
      .select({id: sponsors.id})
      .from(sponsors)
      .where(inArray(sponsors.id, rawIds));
    const existingSet = new Set(existingRows.map((row) => row.id));
    validOrderedIds = rawIds.filter((id) => existingSet.has(id));
  }

  await db.delete(eventSponsors).where(eq(eventSponsors.eventId, eventId));
  if (validOrderedIds.length === 0) return;

  const now = new Date().toISOString();
  await db.insert(eventSponsors).values(
    validOrderedIds.map((sponsorId, index) => ({
      eventId,
      sponsorId,
      sortOrder: index,
      createdAt: now,
    })),
  );
}

interface SerializedEventSponsor {
  id: number;
  slug: string;
  name: string;
  category: string;
  tier: string;
  logoUrl: string | null;
  accentColor: string;
  isActive: boolean;
}

async function serializeEventsList(
  rows: Array<typeof centreEvents.$inferSelect>,
  viewer: Awaited<ReturnType<typeof readOptionalAuthUser>>,
  options?: {includeInactiveSponsors?: boolean},
) {
  if (rows.length === 0) return [];
  const eventIds = rows.map((r) => r.id);
  const [allRsvps, allGalleryRows, allEventSponsorRows] = await Promise.all([
    db
      .select({eventId: eventRsvps.eventId, userId: eventRsvps.userId})
      .from(eventRsvps)
      .where(inArray(eventRsvps.eventId, eventIds)),
    db
      .select()
      .from(eventImages)
      .where(inArray(eventImages.eventId, eventIds))
      .orderBy(asc(eventImages.position), asc(eventImages.id)),
    db
      .select({
        eventId: eventSponsors.eventId,
        id: sponsors.id,
        slug: sponsors.slug,
        name: sponsors.name,
        category: sponsors.category,
        tier: sponsors.tier,
        logoUrl: sponsors.logoUrl,
        accentColor: sponsors.accentColor,
        isActive: sponsors.isActive,
      })
      .from(eventSponsors)
      .innerJoin(sponsors, eq(eventSponsors.sponsorId, sponsors.id))
      .where(inArray(eventSponsors.eventId, eventIds))
      .orderBy(asc(eventSponsors.sortOrder), asc(eventSponsors.id)),
  ]);

  const rsvpCountMap = new Map<number, number>();
  const viewerRsvpSet = new Set<number>();
  for (const r of allRsvps) {
    rsvpCountMap.set(r.eventId, (rsvpCountMap.get(r.eventId) || 0) + 1);
    if (viewer && r.userId === viewer.id) {
      viewerRsvpSet.add(r.eventId);
    }
  }

  const galleryMap = new Map<number, ReturnType<typeof serializeEventGalleryRow>[]>();
  for (const img of allGalleryRows) {
    const list = galleryMap.get(img.eventId) || [];
    list.push(serializeEventGalleryRow(img));
    galleryMap.set(img.eventId, list);
  }

  const includeInactive = Boolean(options?.includeInactiveSponsors);
  const sponsorsMap = new Map<number, SerializedEventSponsor[]>();
  for (const sp of allEventSponsorRows) {
    const active = Boolean(sp.isActive);
    if (!includeInactive && !active) continue;
    const list = sponsorsMap.get(sp.eventId) || [];
    list.push({
      id: sp.id,
      slug: sp.slug,
      name: sp.name,
      category: sp.category,
      tier: sp.tier,
      logoUrl: sp.logoUrl,
      accentColor: sp.accentColor,
      isActive: active,
    });
    sponsorsMap.set(sp.eventId, list);
  }

  const linkedIds = Array.from(
    new Set(rows.map((r) => r.linkedChannelId).filter((id): id is number => typeof id === 'number')),
  );
  const linkedDepts =
    linkedIds.length > 0
      ? (await db.select().from(departments).where(inArray(departments.id, linkedIds)))
      : [];
  const linkedDeptMap = new Map(linkedDepts.map((d) => [d.id, d]));

  return await Promise.all(
    rows.map(async (ev) => {
      const linked = ev.linkedChannelId ? linkedDeptMap.get(ev.linkedChannelId) : undefined;
      let visibleLinkedSlug: string | null = null;
      let visibleLinkedName: string | null = null;
      if (linked && !linked.isBlocked) {
        const rt = getDeptRoomType(linked);
        if (rt === 'department' && Boolean(linked.isApproved)) {
          visibleLinkedSlug = linked.slug;
          visibleLinkedName = linked.name;
        } else if (
          (rt === 'general' || rt === 'custom') &&
          (Boolean(linked.isPublic) ||
            (viewer &&
              (viewer.role === 'admin' ||
                hasAdminRight(viewer, 'canManageChatrooms') ||
                (await isUserCustomRoomMember(linked.id, viewer.id)))))
        ) {
          visibleLinkedSlug = linked.slug;
          visibleLinkedName = linked.name;
        }
      }
      return {
        ...ev,
        isAllDay: Boolean(ev.isAllDay),
        isCancelled: Boolean(ev.isCancelled),
        isPublished: Boolean(ev.isPublished),
        rsvpCount: rsvpCountMap.get(ev.id) || 0,
        isRsvped: viewerRsvpSet.has(ev.id),
        linkedChannelSlug: visibleLinkedSlug,
        linkedChannelName: visibleLinkedName,
        galleryImages: galleryMap.get(ev.id) || [],
        sponsors: sponsorsMap.get(ev.id) || [],
      };
    }),
  );
}

function sanitizeApiLogTarget(rawUrl: string): string {
  const qIdx = rawUrl.indexOf('?');
  if (qIdx === -1) return rawUrl;
  const base = rawUrl.slice(0, qIdx);
  const query = rawUrl.slice(qIdx + 1);
  const params = new URLSearchParams(query);
  const redactedKeys = new Set([
    'token',
    'sig',
    'signature',
    'exp',
    'password',
    'passcode',
    'code',
    'secret',
    'key',
  ]);
  const cleaned: string[] = [];
  for (const [k, v] of params.entries()) {
    if (redactedKeys.has(k.toLowerCase())) {
      cleaned.push(`${encodeURIComponent(k)}=[redacted]`);
    } else {
      cleaned.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
    }
  }
  return cleaned.length > 0 ? `${base}?${cleaned.join('&')}` : base;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const startedNs = process.hrtime.bigint();
    const target = sanitizeApiLogTarget(req.originalUrl || req.url);
    const method = req.method;
    let logged = false;

    const writeLog = (aborted: boolean) => {
      if (logged) return;
      logged = true;
      const durationMs = Number(process.hrtime.bigint() - startedNs) / 1_000_000;
      const statusLabel = aborted && !res.writableEnded ? 'ABORT' : String(res.statusCode);
      const line = `[API] ${new Date().toISOString()} ${method} ${target} -> ${statusLabel} (${durationMs.toFixed(1)}ms)`;
      if (aborted || res.statusCode >= 500) {
        console.error(line);
      } else if (res.statusCode >= 400) {
        console.warn(line);
      } else {
        console.log(line);
      }
    };

    res.on('finish', () => writeLog(false));
    res.on('close', () => {
      if (!res.writableEnded) writeLog(true);
    });
    next();
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.setHeader('Content-Security-Policy', "base-uri 'self'; object-src 'none'; form-action 'self'");
    if (
      req.path.startsWith('/api/auth') ||
      req.path.startsWith('/api/admin') ||
      req.path.startsWith('/api/faces') ||
      req.path.startsWith('/api/id-docs')
    ) {
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Pragma', 'no-cache');
    }
    next();
  });
  const defaultJsonParser = express.json({limit: '4mb'});
  const biometricJsonParser = express.json({limit: '16mb'});
  const BIOMETRIC_JSON_PATHS = new Set([
    '/api/auth/face-reference',
    '/api/auth/register',
    '/api/auth/register-department',
    '/api/auth/national-id/verify',
  ]);
  app.use((req, res, next) => {
    if (BIOMETRIC_JSON_PATHS.has(req.path)) {
      biometricJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });

  const getRateLimitKey = (req: Request): string => {
    const authReq = req as AuthenticatedRequest;
    if (authReq.user) return `u:${authReq.user.id}`;
    const {token} = extractRequestToken(req);
    if (token) {
      const digest = crypto.createHash('sha256').update(token).digest('hex').slice(0, 16);
      return `t:${digest}`;
    }
    return `ip:${getClientIp(req)}`;
  };

  const globalApiLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 300,
    keyPrefix: 'api',
    keyGenerator: getRateLimitKey,
    skip: (req) => {
      const p = req.path;
      return (
        p === '/health' ||
        p.startsWith('/uploads/') ||
        p.startsWith('/logos/') ||
        p.startsWith('/avatars/')
      );
    },
  });

  const authMutationLimiter = createRateLimiter({
    windowMs: 10 * 60_000,
    max: 40,
    keyPrefix: 'auth',
    message: 'Too many authentication attempts. Please wait a few minutes and try again.',
  });

  const heavyActionLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 60,
    keyPrefix: 'heavy',
    keyGenerator: getRateLimitKey,
    skip: (req) => req.method === 'GET' && req.originalUrl.includes('/messages'),
  });

  app.use('/api', globalApiLimiter);
  app.use(
    [
      '/api/auth/login',
      '/api/auth/login-passcode',
      '/api/auth/login-face',
      '/api/auth/verify-face-2fa',
      '/api/auth/verify-email-2fa',
      '/api/auth/verify-email-2fa/resend',
      '/api/auth/face-check',
      '/api/auth/verify-device',
      '/api/auth/verify-device/email-code',
      '/api/auth/unlock',
      '/api/auth/register',
      '/api/auth/verify-email',
      '/api/auth/verify-email/resend',
      '/api/auth/verify-department-account',
      '/api/auth/verify-department-account/face-2fa',
      '/api/auth/verify-department-account/email-2fa',
      '/api/auth/register-department',
      '/api/auth/forgot-password/email',
      '/api/auth/forgot-password/face',
      '/api/auth/reset-password/email',
      '/api/auth/reset-password/face',
      '/api/auth/reset-password/recovery-code',
    ],
    authMutationLimiter,
  );
  app.use(
    [
      '/api/link-preview',
      '/api/channels/:slug/messages',
      '/api/channels/:slug/polls',
      '/api/auth/face-quality',
      '/api/auth/face-reference',
      '/api/auth/verify-face',
      '/api/auth/devices/link',
      '/api/auth/national-id/extract',
      '/api/auth/national-id/verify',
      '/api/auth/register/national-id/extract',
      '/api/auth/reverse-geocode',
      '/api/auth/data-export-requests',
      '/api/auth/my-data-export',
      '/api/channels/:slug/inquiries/:citizenId/data-access/request',
      '/api/users/lookup',
      '/api/auth/transfer-candidates',
    ],
    heavyActionLimiter,
  );

  app.get('/api/health', async (_req, res) => {
    try {
      await pingDatabase();
      res.json({ok: true});
    } catch {
      res.status(503).json({ok: false});
    }
  });

  app.get('/api/calls/active', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const calls = await getVisibleActiveVoiceCallsForUser(req.user!);
      res.json({calls});
    } catch {
      res.status(500).json({error: 'Unable to load active voice calls.'});
    }
  });

  // Public strictly-confined logo serving
  app.get('/api/logos/:filename', async (req: Request, res: Response) => {
    const filename = path.basename(String(req.params.filename || ''));
    if (!filename) {
      res.status(404).json({error: 'Logo not found'});
      return;
    }
    const served = await sendStoredFile(res, 'logos', filename, {
      cacheControl: 'public, max-age=31536000, immutable',
      contentType: filename.toLowerCase().endsWith('.ico') ? 'image/x-icon' : undefined,
      securityHeaders: {
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
    if (!served) {
      res.status(404).json({error: 'Logo not found'});
    }
  });

  // Public strictly-confined optimized WebP event gallery serving with immutable caching & optional attachment download
  app.get('/api/event-gallery/:filename', async (req: Request, res: Response) => {
    const filename = path.basename(String(req.params.filename || ''));
    if (!ALLOWED_GALLERY_FILENAME_RE.test(filename)) {
      res.status(404).json({error: 'Gallery image not found'});
      return;
    }

    const row = (
      await db
        .select({
          id: eventImages.id,
          originalName: eventImages.originalName,
          isPublished: centreEvents.isPublished,
        })
        .from(eventImages)
        .innerJoin(centreEvents, eq(eventImages.eventId, centreEvents.id))
        .where(
          or(
            eq(eventImages.filename, filename),
            eq(eventImages.thumbFilename, filename),
          ),
        )
    )[0];

    if (!row) {
      res.status(404).json({error: 'Gallery image not found'});
      return;
    }

    const isPublished = Boolean(row.isPublished);
    if (!isPublished) {
      const viewer = await readOptionalAuthUser(req);
      if (!viewer || (viewer.role !== 'admin' && !hasAdminRight(viewer, 'canManageEvents'))) {
        res.status(404).json({error: 'Gallery image not found'});
        return;
      }
    }

    const isDownload = req.query.download === '1';
    const downloadName = isDownload
      ? buildGalleryDownloadFilename(row.originalName, row.id)
      : '';

    const served = await sendStoredFile(res, 'event_gallery', filename, {
      contentType: 'image/webp',
      cacheControl: isPublished
        ? 'public, max-age=31536000, immutable'
        : 'private, max-age=300',
      contentDisposition: isDownload ? `attachment; filename="${downloadName}"` : undefined,
      securityHeaders: {
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
    if (!served) {
      res.status(404).json({error: 'Gallery image not found'});
    }
  });

  // Public strictly-confined user profile avatar serving
  app.get('/api/avatars/:filename', async (req: Request, res: Response) => {
    const filename = path.basename(String(req.params.filename || ''));
    if (!filename) {
      res.status(404).json({error: 'Avatar not found'});
      return;
    }
    const served = await sendStoredFile(res, 'avatars', filename, {
      cacheControl: 'public, max-age=31536000, immutable',
      contentType: filename.toLowerCase().endsWith('.ico') ? 'image/x-icon' : undefined,
      securityHeaders: {
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
    if (!served) {
      res.status(404).json({error: 'Avatar not found'});
    }
  });

  // Read-only serving of local client-side face detector & mesh models (whitelisted)
  const ALLOWED_FACE_MODEL_FILES = new Map<string, {dir: string; mime: string}>([
    [
      'blazeface.json',
      {
        dir: path.resolve(process.cwd(), 'node_modules/@vladmandic/human/models'),
        mime: 'application/json; charset=utf-8',
      },
    ],
    [
      'blazeface.bin',
      {
        dir: path.resolve(process.cwd(), 'node_modules/@vladmandic/human/models'),
        mime: 'application/octet-stream',
      },
    ],
    [
      'facemesh.json',
      {
        dir: path.resolve(process.cwd(), 'node_modules/@vladmandic/human/models'),
        mime: 'application/json; charset=utf-8',
      },
    ],
    [
      'facemesh.bin',
      {
        dir: path.resolve(process.cwd(), 'node_modules/@vladmandic/human/models'),
        mime: 'application/octet-stream',
      },
    ],
    [
      'tfjs-backend-wasm.wasm',
      {
        dir: path.resolve(process.cwd(), 'node_modules/@tensorflow/tfjs-backend-wasm/dist'),
        mime: 'application/wasm',
      },
    ],
    [
      'tfjs-backend-wasm-simd.wasm',
      {
        dir: path.resolve(process.cwd(), 'node_modules/@tensorflow/tfjs-backend-wasm/dist'),
        mime: 'application/wasm',
      },
    ],
    [
      'tfjs-backend-wasm-threaded-simd.wasm',
      {
        dir: path.resolve(process.cwd(), 'node_modules/@tensorflow/tfjs-backend-wasm/dist'),
        mime: 'application/wasm',
      },
    ],
  ]);

  app.get('/api/face-models/:filename', async (req: Request, res: Response) => {
    const filename = path.basename(String(req.params.filename || ''));
    const entry = ALLOWED_FACE_MODEL_FILES.get(filename);
    if (!entry) {
      res.status(404).json({error: 'Model asset not found'});
      return;
    }
    const targetPath = path.resolve(entry.dir, filename);
    if (!targetPath.startsWith(entry.dir + path.sep)) {
      res.status(404).json({error: 'Model asset not found'});
      return;
    }
    try {
      const bytes = await fsPromises.readFile(targetPath);
      res.setHeader('Content-Type', entry.mime);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(bytes);
    } catch {
      res.status(404).json({error: 'Model asset unavailable'});
    }
  });

  // Private authenticated serving of enrolled face references & live verification captures
  app.get('/api/faces/:filename', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const viewer = req.user!;
    const filename = path.basename(String(req.params.filename || ''));
    if (!filename || filename === '.' || filename === '..') {
      res.status(404).json({error: 'Face image not found'});
      return;
    }

    const faceUrl = `/api/faces/${encodeURIComponent(filename)}`;
    const matchedUser = (await db
      .select({id: users.id, departmentId: users.departmentId})
      .from(users)
      .where(eq(users.faceReferenceUrl, faceUrl)))[0];
    const matchedRef = !matchedUser
      ? (await db
          .select({userId: userFaceReferences.userId})
          .from(userFaceReferences)
          .where(eq(userFaceReferences.imageUrl, faceUrl)))[0]
      : undefined;
    const matchedVerification = (await db
      .select({userId: faceVerifications.userId, channelId: faceVerifications.channelId})
      .from(faceVerifications)
      .where(eq(faceVerifications.snapshotUrl, faceUrl)))[0];

    const ownerId =
      matchedUser?.id ?? matchedRef?.userId ?? matchedVerification?.userId ?? null;
    if (!ownerId) {
      res.status(404).json({error: 'Face image not found'});
      return;
    }

    let allowed =
      viewer.id === ownerId || viewer.role === 'admin';
    if (!allowed && viewer.role === 'manager' && hasAdminRight(viewer, 'canManageUsers')) {
      const ownerRoleRow = (
        await db
          .select({role: users.role})
          .from(users)
          .where(eq(users.id, ownerId))
          .limit(1)
      )[0];
      if (ownerRoleRow && ownerRoleRow.role !== 'admin' && ownerRoleRow.role !== 'manager') {
        allowed = true;
      }
    }

    let consumedDeptGrant: typeof departmentDataAccessRequests.$inferSelect | null = null;
    if (!allowed && viewer.role === 'department' && viewer.departmentId) {
      const assignedTicket = (
        await db
          .select({id: inquiryTickets.id})
          .from(inquiryTickets)
          .where(
            and(
              eq(inquiryTickets.channelId, viewer.departmentId),
              eq(inquiryTickets.citizenId, ownerId),
              eq(inquiryTickets.assignedOfficerId, viewer.id),
            ),
          )
          .limit(1)
      )[0];
      if (assignedTicket) {
        consumedDeptGrant = await consumeOneTimeFaceGrant(
          viewer.departmentId,
          ownerId,
          viewer.id,
        );
        if (consumedDeptGrant) {
          allowed = true;
        }
      }
    }

    if (!allowed) {
      res.status(403).json({
        error:
          viewer.role === 'department'
            ? 'Single-use face photo access required before viewing this citizen portrait. Submit a new request to view again.'
            : 'You do not have permission to view this identity image.',
      });
      return;
    }

    const served = await sendStoredFile(res, 'faces', filename, {
      cacheControl: 'private, no-store',
      contentType: inferFaceMimeFromFilename(filename),
      securityHeaders: {
        'X-Content-Type-Options': 'nosniff',
      },
    });
    if (consumedDeptGrant && viewer.departmentId) {
      broadcastDepartmentDataAccessUpdated({
        channelId: viewer.departmentId,
        citizenId: ownerId,
        requestId: consumedDeptGrant.id,
      });
      void recordComplianceAudit({
        req,
        actorUserId: viewer.id,
        targetUserId: ownerId,
        category: 'identity_access',
        action: 'department_data_access_revoked',
        summary: `Single-use face photo access grant #${consumedDeptGrant.id} (${consumedDeptGrant.scope}) automatically revoked after 1 view by ${viewer.name} (${viewer.role}) for account #${ownerId}.`,
      });
    }
    if (!served) {
      res.status(404).json({error: 'Face image not found'});
      return;
    }
    if (viewer.id !== ownerId) {
      void recordComplianceAudit({
        req,
        actorUserId: viewer.id,
        targetUserId: ownerId,
        category: 'identity_access',
        action: 'face_photo_viewed',
        summary: `Authorized staff (${viewer.role}${consumedDeptGrant ? `, single-use access request #${consumedDeptGrant.id}` : ''}) viewed encrypted face portrait for account #${ownerId}.`,
      });
    }
  });

  // Private authenticated serving of encrypted retained National ID images (strictly owner, Admin/canManageUsers Manager, or authorized Desk Officer assisting that citizen)
  app.get('/api/id-docs/:filename', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const viewer = req.user!;
    const filename = path.basename(String(req.params.filename || ''));
    if (!filename || filename === '.' || filename === '..') {
      res.status(404).json({error: 'Encrypted ID image not found.'});
      return;
    }

    const docUrl = `/api/id-docs/${encodeURIComponent(filename)}`;
    const [matchedVerifRows, matchedUserRows] = await Promise.all([
      db
        .select({
          userId: nationalIdVerifications.userId,
          idCardImageUrl: nationalIdVerifications.idCardImageUrl,
          selfieSnapshotUrl: nationalIdVerifications.selfieSnapshotUrl,
        })
        .from(nationalIdVerifications)
        .where(
          or(
            eq(nationalIdVerifications.idCardImageUrl, docUrl),
            eq(nationalIdVerifications.selfieSnapshotUrl, docUrl),
          ),
        )
        .limit(5),
      db
        .select({id: users.id})
        .from(users)
        .where(eq(users.nationalIdCardUrl, docUrl))
        .limit(1),
    ]);

    const ownerId = matchedVerifRows[0]?.userId ?? matchedUserRows[0]?.id ?? null;
    if (!ownerId) {
      res.status(404).json({error: 'Encrypted ID image not found.'});
      return;
    }

    const isIdCardImage =
      matchedUserRows.length > 0 ||
      matchedVerifRows.some((r) => r.idCardImageUrl === docUrl);
    const isIdSelfieImage =
      !isIdCardImage && matchedVerifRows.some((r) => r.selfieSnapshotUrl === docUrl);

    let allowed =
      viewer.id === ownerId || viewer.role === 'admin';
    if (!allowed && viewer.role === 'manager' && hasAdminRight(viewer, 'canManageUsers')) {
      const ownerRoleRow = (
        await db
          .select({role: users.role})
          .from(users)
          .where(eq(users.id, ownerId))
          .limit(1)
      )[0];
      if (ownerRoleRow && ownerRoleRow.role !== 'admin' && ownerRoleRow.role !== 'manager') {
        allowed = true;
      }
    }

    let matchedDeptGrantId: number | null = null;
    let consumedFaceGrant: typeof departmentDataAccessRequests.$inferSelect | null = null;
    if (!allowed && viewer.role === 'department' && viewer.departmentId) {
      const assignedTicket = (
        await db
          .select({id: inquiryTickets.id})
          .from(inquiryTickets)
          .where(
            and(
              eq(inquiryTickets.channelId, viewer.departmentId),
              eq(inquiryTickets.citizenId, ownerId),
              eq(inquiryTickets.assignedOfficerId, viewer.id),
            ),
          )
          .limit(1)
      )[0];
      if (assignedTicket) {
        const nationalIdGrant = await findActiveDepartmentDataAccessGrant(
          viewer.departmentId,
          ownerId,
          'national_id',
        );
        if (nationalIdGrant) {
          allowed = true;
          matchedDeptGrantId = nationalIdGrant.id;
        } else if (isIdSelfieImage) {
          consumedFaceGrant = await consumeOneTimeFaceGrant(
            viewer.departmentId,
            ownerId,
            viewer.id,
          );
          if (consumedFaceGrant) {
            allowed = true;
            matchedDeptGrantId = consumedFaceGrant.id;
          }
        }
      }
    }

    if (!allowed) {
      res.status(403).json({
        error:
          viewer.role === 'department'
            ? isIdSelfieImage
              ? 'Department National ID or single-use Face access request required before viewing this ID verification selfie.'
              : 'Department access request required before viewing this encrypted National ID image.'
            : 'You do not have permission to view this encrypted National ID image.',
      });
      return;
    }

    const served = await sendStoredFile(res, 'id_docs', filename, {
      cacheControl: 'private, no-store',
      contentType: inferIdDocMimeFromFilename(filename),
      securityHeaders: {
        'X-Content-Type-Options': 'nosniff',
      },
    });
    if (consumedFaceGrant && viewer.departmentId) {
      broadcastDepartmentDataAccessUpdated({
        channelId: viewer.departmentId,
        citizenId: ownerId,
        requestId: consumedFaceGrant.id,
      });
      void recordComplianceAudit({
        req,
        actorUserId: viewer.id,
        targetUserId: ownerId,
        category: 'identity_access',
        action: 'department_data_access_revoked',
        summary: `Single-use face photo access grant #${consumedFaceGrant.id} (${consumedFaceGrant.scope}) automatically revoked after 1 view of ID selfie by ${viewer.name} (${viewer.role}) for account #${ownerId}.`,
      });
    } else if (matchedDeptGrantId) {
      void touchDepartmentDataAccessGrant(matchedDeptGrantId);
    }
    if (!served) {
      res.status(404).json({error: 'Encrypted ID image not found.'});
      return;
    }
    if (viewer.id !== ownerId) {
      void recordComplianceAudit({
        req,
        actorUserId: viewer.id,
        targetUserId: ownerId,
        category: 'identity_access',
        action: 'id_document_viewed',
        summary: `Authorized staff (${viewer.role}${matchedDeptGrantId ? `, ${consumedFaceGrant ? 'single-use ' : ''}access request #${matchedDeptGrantId}` : ''}) inspected encrypted ${isIdSelfieImage ? 'ID verification selfie' : 'ID verification image'} for account #${ownerId}.`,
      });
    }
  });

  // Bootstrap status & live centre branding
  app.get('/api/auth/bootstrap-status', async (_req, res) => {
    const adminRow = (await db
      .select({count: sql<number>`cast(count(*) as integer)`})
      .from(users)
      .where(eq(users.role, 'admin')))[0];

    const allActiveRows = (await db.select().from(departments));

    const deptRows = allActiveRows.filter((d) => {
      if (d.isBlocked) return false;
      const rt = getDeptRoomType(d);
      if (rt === 'general') return Boolean(d.isPublic);
      if (rt === 'department') return Boolean(d.isApproved) && Boolean(d.isPublic);
      return false;
    });

    const publicRooms = allActiveRows.filter((d) => {
      if (d.isBlocked) return false;
      const rt = getDeptRoomType(d);
      return (rt === 'general' || rt === 'custom') && Boolean(d.isPublic);
    });
    const publicRoomIds = publicRooms.map((r) => r.id);

    const [publicMsgCounts, publicMemberCounts] =
      publicRoomIds.length > 0
        ? await Promise.all([
            db
              .select({
                channelId: messages.channelId,
                count: sql<number>`cast(count(*) as integer)`,
              })
              .from(messages)
              .where(inArray(messages.channelId, publicRoomIds))
              .groupBy(messages.channelId),
            db
              .select({
                channelId: roomMembers.channelId,
                count: sql<number>`cast(count(*) as integer)`,
              })
              .from(roomMembers)
              .where(inArray(roomMembers.channelId, publicRoomIds))
              .groupBy(roomMembers.channelId),
          ])
        : [[], []];

    const publicMsgCountMap = new Map(publicMsgCounts.map((r) => [r.channelId, r.count]));
    const publicMemberCountMap = new Map(publicMemberCounts.map((r) => [r.channelId, r.count]));

    const publicChatrooms = publicRooms.map((room) => ({
      id: room.id,
      slug: room.slug,
      name: room.name,
      shortCode: room.shortCode,
      description: room.description,
      rules: room.rules,
      logoUrl: room.logoUrl,
      iconName: room.iconName,
      accentColor: room.accentColor,
      isGeneral: Boolean(room.isGeneral),
      roomType: getDeptRoomType(room),
      isPublic: true,
      isApproved: Boolean(room.isApproved),
      isBlocked: Boolean(room.isBlocked),
      requiresFaceVerification: Boolean(room.requiresFaceVerification),
      createdAt: room.createdAt,
      messageCount: publicMsgCountMap.get(room.id) || 0,
      openInquiries: 0,
      memberCount: publicMemberCountMap.get(room.id) || 0,
    }));

    const citizenRow = (await db
      .select({count: sql<number>`cast(count(*) as integer)`})
      .from(users)
      .where(and(eq(users.role, 'citizen'), eq(users.isBlocked, false))))[0];
    const messageRow = (await db
      .select({count: sql<number>`cast(count(*) as integer)`})
      .from(messages))[0];
    const signupPolicy = await getDepartmentSignupPolicy();
    const hasAdminCount = (adminRow?.count || 0) > 0;
    let setupDatabaseSummary: {
      driver: 'sqlite' | 'postgres';
      target: {
        host: string;
        port: number;
        database: string;
        sslMode: PgSslMode;
      } | null;
    } | null = null;
    if (!hasAdminCount) {
      try {
        const dbStatus = await getDatabaseRuntimeStatus();
        setupDatabaseSummary = {
          driver: dbStatus.driver,
          target: dbStatus.target
            ? {
                host: dbStatus.target.host,
                port: dbStatus.target.port,
                database: dbStatus.target.database,
                sslMode: dbStatus.target.sslMode,
              }
            : null,
        };
      } catch {
        setupDatabaseSummary = {driver: getActiveDbDriver(), target: null};
      }
    }

    res.json({
      hasAdmin: hasAdminCount,
      adminPasscodeRequired: Boolean(process.env.ADMIN_PASSCODE?.trim()),
      ...(setupDatabaseSummary ? {database: setupDatabaseSummary} : {}),
      departmentSignupMode: signupPolicy.mode,
      departmentSignupRestricted: signupPolicy.mode === 'restricted',
      branding: await getBrandingPayload(),
      departments: deptRows.map((d) => ({
        id: d.id,
        slug: d.slug,
        name: d.name,
        shortCode: d.shortCode,
        description: d.description,
        rules: d.rules,
        companyEmail: d.companyEmail,
        companyPhone: d.companyPhone,
        officeLocation: d.officeLocation,
        counterNumber: d.counterNumber,
        floorWing: d.floorWing,
        serviceHours: d.serviceHours,
        servicesOffered: d.servicesOffered,
        logoUrl: d.logoUrl,
        iconName: d.iconName,
        accentColor: d.accentColor,
        roomType: getDeptRoomType(d),
        isGeneral: Boolean(d.isGeneral),
        isPublic: Boolean(d.isPublic),
        isApproved: Boolean(d.isApproved),
        isBlocked: Boolean(d.isBlocked),
        requiresFaceVerification: Boolean(d.requiresFaceVerification),
        createdAt: d.createdAt,
      })),
      publicChatrooms,
      capabilities: {
        emailSupported: await isEmailConfigured(),
        smtpTested: await isSmtpTested(),
        signupEmailVerificationEnabled: (await isEmailConfigured()) && (await isSmtpTested()),
        webpushSupported: await isWebPushConfigured(),
        maxMessageMediaMb: await getMessageMediaLimitMb(),
        faceVerificationMode: await getFaceVerificationMode(),
        faceVerificationAutoSupported: isAutomatedFaceVerificationConfigured(),
        faceAuthEnabled: await getFaceAuthEnabled(),
        enforceSignupIdVerification: await getEnforceSignupIdVerification(),
        citizenToCitizenDmEnabled: await getCitizenToCitizenDmEnabled(),
      },
      theme: await getThemePayload(),
      stats: {
        departmentCount: deptRows.filter((d) => !d.isGeneral).length,
        publicChatroomCount: publicChatrooms.length,
        citizenCount: citizenRow?.count || 0,
        messageCount: messageRow?.count || 0,
      },
    });
  });

  const hasAnyAdmin = async (): Promise<boolean> => {
    const row = (await db
      .select({count: sql<number>`cast(count(*) as integer)`})
      .from(users)
      .where(eq(users.role, 'admin')))[0];
    return (row?.count || 0) > 0;
  };

  const setupHintLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 10,
    keyPrefix: 'setup-hint',
    keyGenerator: (req) => getClientIp(req),
  });

  const setupAssetLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 20,
    keyPrefix: 'setup-asset',
    keyGenerator: (req) => getClientIp(req),
  });

  app.post('/api/auth/setup-hint', setupHintLimiter, async (req: Request, res: Response) => {
    try {
      if (await hasAnyAdmin()) {
        res.status(403).json({found: false});
        return;
      }
    } catch {
      res.status(403).json({found: false});
      return;
    }
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (rawQuery.length < 2 || rawQuery.length > 140) {
      res.json({found: false});
      return;
    }
    try {
      const result = await lookupDepartmentProfile(rawQuery);
      res.json(result);
    } catch {
      res.json({found: false});
    }
  });

  app.get('/api/auth/setup-asset', setupAssetLimiter, async (req: Request, res: Response) => {
    try {
      if (await hasAnyAdmin()) {
        res.status(403).end();
        return;
      }
    } catch {
      res.status(403).end();
      return;
    }
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 600) {
      res.status(404).end();
      return;
    }
    try {
      const asset = await fetchSafeLogoAsset(rawUrl);
      if (!asset) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', asset.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('Content-Length', String(asset.bytes.length));
      res.end(asset.bytes);
    } catch {
      res.status(404).end();
    }
  });

  const setupDbLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 12,
    keyPrefix: 'setup-db',
    keyGenerator: (req) => getClientIp(req),
  });

  const refreshRuntimeCachesAfterDbCutover = async () => {
    invalidateAppConfigCache();
    await resetAuthDatabaseCaches();
    await hydrateEnvironmentFromDatabaseAppConfig();
    await initStorage();
    invalidateWsDmCache();
    resetNotificationTransporter();
    if (await isWebPushConfigured()) {
      await initWebPush();
    }
  };

  const safeComparePasscode = (provided: string, expected: string): boolean => {
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  };

  const assertFirstRunSetupDbAccess = async (
    req: Request,
    res: Response,
  ): Promise<boolean> => {
    try {
      if (await hasAnyAdmin()) {
        res.status(409).json({
          error:
            'Initial setup has already been completed. Sign in as administrator to manage database settings.',
        });
        return false;
      }
    } catch {
      res.status(503).json({error: 'Unable to verify setup status.'});
      return false;
    }

    const configuredPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (configuredPasscode) {
      const provided = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      if (!provided || !safeComparePasscode(provided, configuredPasscode)) {
        res.status(403).json({error: 'Invalid administrator setup passcode.'});
        return false;
      }
    }
    return true;
  };

  // First-run setup step: test an external PostgreSQL link
  app.post('/api/auth/setup-db/test', setupDbLimiter, async (req: Request, res: Response) => {
    if (!(await assertFirstRunSetupDbAccess(req, res))) return;
    const {databaseUrl, sslMode} = (req.body || {}) as {
      databaseUrl?: string;
      sslMode?: string;
    };
    if (typeof databaseUrl !== 'string' || !databaseUrl.trim()) {
      res.status(400).json({error: 'Provide an external PostgreSQL connection URL.'});
      return;
    }
    try {
      const probe = await testExternalPostgresConnection({
        databaseUrl,
        sslMode: normalizeSslMode(sslMode),
      });
      res.json(probe);
    } catch (err) {
      res.status(400).json({error: sanitizePgErrorMessage(err)});
    }
  });

  // First-run setup step: connect PostgreSQL (auto-create DB if absent + apply schema migrations)
  app.post(
    '/api/auth/setup-db/configure',
    setupDbLimiter,
    async (req: Request, res: Response) => {
      if (!(await assertFirstRunSetupDbAccess(req, res))) return;
      const {databaseUrl, sslMode, autoCreateDatabase} = (req.body || {}) as {
        databaseUrl?: string;
        sslMode?: string;
        autoCreateDatabase?: boolean;
      };
      if (typeof databaseUrl !== 'string' || !databaseUrl.trim()) {
        res.status(400).json({error: 'Provide an external PostgreSQL connection URL.'});
        return;
      }
      try {
        const result = await configurePostgresForInitialSetup({
          databaseUrl,
          sslMode: normalizeSslMode(sslMode),
          autoCreateDatabase: autoCreateDatabase !== false,
        });
        await refreshRuntimeCachesAfterDbCutover();
        broadcastConfigUpdated();
        res.json({
          ok: true,
          driver: 'postgres',
          createdDatabase: result.createdDatabase,
          hasExistingAdmin: result.hasExistingAdmin,
          hasExistingData: result.hasExistingData,
          existingUsersCount: result.existingUsersCount,
          serverVersion: result.serverVersion,
          target: result.target,
          migrationsApplied: result.migrationRunResult.applied.length,
          migrationsTotal:
            result.migrationRunResult.applied.length + result.migrationRunResult.skipped.length,
        });
      } catch (err) {
        res.status(400).json({error: sanitizePgErrorMessage(err)});
      }
    },
  );

  // First-run setup step: revert back to local SQLite before creating admin
  app.post(
    '/api/auth/setup-db/use-sqlite',
    setupDbLimiter,
    async (req: Request, res: Response) => {
      if (!(await assertFirstRunSetupDbAccess(req, res))) return;
      try {
        await switchInitialSetupBackToSqlite();
        await refreshRuntimeCachesAfterDbCutover();
        broadcastConfigUpdated();
        res.json({ok: true, driver: 'sqlite'});
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Could not switch to local SQLite.',
        });
      }
    },
  );

  // First-run initial setup: configure app branding + #general + administrator account
  app.post(
    '/api/auth/claim-admin',
    logoUpload.single('logo'),
    async (req: Request, res: Response) => {
      const cleanupUploadedLogo = () => {
        if (req.file) {
          deleteOldLogoFile(`/api/logos/${encodeURIComponent(req.file.filename)}`);
        }
      };

      try {
        const body = req.body as {
          appName?: string;
          centerName?: string;
          centerLocation?: string;
          supportEmail?: string;
          supportPhone?: string;
          name?: string;
          email?: string;
          recoveryEmail?: string;
          phone?: string;
          nationalId?: string;
          password?: string;
          passcode?: string;
          quickPasscode?: string;
          acceptedTerms?: boolean | string;
          deviceId?: string;
        };

        const configuredPasscode = process.env.ADMIN_PASSCODE?.trim();
        const adminCount =
          (await db
            .select({count: sql<number>`cast(count(*) as integer)`})
            .from(users)
            .where(eq(users.role, 'admin')))[0]?.count || 0;

        if (adminCount > 0) {
          cleanupUploadedLogo();
          res.status(409).json({
            error: 'Initial setup has already been completed. Please sign in.',
          });
          return;
        }

        if (configuredPasscode && (!body.passcode || body.passcode !== configuredPasscode)) {
          cleanupUploadedLogo();
          res.status(403).json({error: 'Invalid administrator setup passcode'});
          return;
        }

        if (!isAcceptedTerms(body.acceptedTerms)) {
          cleanupUploadedLogo();
          res.status(400).json({error: 'You must accept the Terms & Conditions to continue.'});
          return;
        }

        const cleanCenterName = (body.centerName || body.appName || '').trim();
        const cleanLocation = (body.centerLocation || '').trim();
        const cleanSupportEmail = (body.supportEmail || '').trim().toLowerCase();
        const rawSupportPhone = (body.supportPhone || '').trim();
        const cleanName = (body.name || '').trim();
        const cleanEmail = (body.email || '').trim().toLowerCase();
        const cleanRecoveryEmail = (body.recoveryEmail || '').trim().toLowerCase() || cleanEmail;
        const rawPhone = (body.phone || '').trim();
        const cleanNationalId = (body.nationalId || '').trim();
        const password = body.password || '';

        if (!cleanCenterName || !cleanLocation) {
          cleanupUploadedLogo();
          res.status(400).json({
            error: 'Provide the Huduma Centre branch name and physical location.',
          });
          return;
        }

        if (
          !cleanName ||
          !cleanEmail.includes('@') ||
          !cleanRecoveryEmail.includes('@') ||
          !rawPhone ||
          !cleanNationalId ||
          !password
        ) {
          cleanupUploadedLogo();
          res.status(400).json({
            error:
              'Administrator full name, email, valid recovery email, phone number, National ID, and password are required.',
          });
          return;
        }

        if (cleanSupportEmail && !cleanSupportEmail.includes('@')) {
          cleanupUploadedLogo();
          res.status(400).json({error: 'Provide a valid official support email address.'});
          return;
        }

        const phoneCheck = validateKenyanPhone(rawPhone);
        if (!phoneCheck.valid) {
          cleanupUploadedLogo();
          res.status(400).json({error: phoneCheck.error});
          return;
        }

        const supportPhoneCheck = rawSupportPhone
          ? validateKenyanSupportPhone(rawSupportPhone)
          : phoneCheck;
        if (!supportPhoneCheck.valid) {
          cleanupUploadedLogo();
          res.status(400).json({error: `Support phone: ${supportPhoneCheck.error}`});
          return;
        }

        const cleanPhone = phoneCheck.normalized;
        const cleanSupportPhone = supportPhoneCheck.normalized;
        const effectiveSupportEmail = cleanSupportEmail || cleanEmail;

        const nationalIdCheck = validateKenyanNationalId(cleanNationalId);
        if (!nationalIdCheck.valid) {
          cleanupUploadedLogo();
          res.status(400).json({error: nationalIdCheck.error});
          return;
        }
        const normalizedNationalId = nationalIdCheck.normalized;

        const strength = evaluatePasswordStrength(password);
        if (!strength.valid) {
          cleanupUploadedLogo();
          res.status(400).json({error: strength.error});
          return;
        }

        const cleanQuickPasscode = (body.quickPasscode || '').trim();
        if (
          cleanQuickPasscode &&
          (cleanQuickPasscode.length < 4 || cleanQuickPasscode.length > 12)
        ) {
          cleanupUploadedLogo();
          res.status(400).json({
            error: 'Quick-login passcode must be between 4 and 12 characters or digits.',
          });
          return;
        }

        const duplicate = await findDuplicateUser(cleanEmail, cleanPhone, normalizedNationalId);
        if (duplicate) {
          cleanupUploadedLogo();
          res.status(409).json({error: `An account with this ${duplicate} already exists.`});
          return;
        }

        const logoUrl = req.file ? `/api/logos/${encodeURIComponent(req.file.filename)}` : '';
        await setAppConfigValue('app_name', 'Huduma Hub');
        await setAppConfigValue('center_name', cleanCenterName);
        await setAppConfigValue('center_location', cleanLocation);
        await setAppConfigValue('support_email', effectiveSupportEmail);
        await setAppConfigValue('support_phone', cleanSupportPhone);
        if (logoUrl) {
          await setAppConfigValue('app_logo_url', logoUrl);
        }

        // Do not create #general by default; only sync branding if a legacy #general row already exists.
        const existingGeneral = await getDepartmentBySlug('general');
        if (existingGeneral) {
          (await db.update(departments)
            .set({
              companyEmail: effectiveSupportEmail,
              companyPhone: cleanSupportPhone,
              officeLocation: cleanLocation,
              ...(logoUrl ? {logoUrl} : {}),
            })
            .where(eq(departments.id, existingGeneral.id)));
          broadcastDepartmentUpdated(existingGeneral.id);
        }

        const now = new Date().toISOString();
        const passwordHash = await hashPassword(password);
        const adminQuickPasscodeHash = cleanQuickPasscode
          ? await hashPassword(cleanQuickPasscode)
          : null;
        const inserted = (await db
          .insert(users)
          .values({
            name: cleanName,
            email: cleanEmail,
            recoveryEmail: cleanRecoveryEmail,
            phone: cleanPhone,
            nationalId: normalizedNationalId,
            nationalIdKind: nationalIdCheck.kind ?? '',
            location: cleanLocation,
            passwordHash,
            passcodeHash: adminQuickPasscodeHash,
            role: 'admin',
            departmentId: null,
            avatarColor: '#059669',
            emailVerified: true,
            emailNotifications: true,
            pushNotifications: true,
            termsAcceptedAt: now,
            privacyAcceptedAt: now,
            consentVersion: CONSENT_POLICY_VERSION,
            createdAt: now,
          })
          .returning())[0];

        const generatedRecoveryCodes = await generateRecoveryCodesForUser(inserted.id, 6);
        const device = extractDeviceMetadata(
          req,
          typeof body.deviceId === 'string' ? body.deviceId : undefined,
        );
        const {token} = await issueSingleDeviceSession({
          userId: inserted.id,
          device,
          verifiedVia: 'initial_login',
        });
        setSessionCookie(res, token);
        broadcastConfigUpdated();
        void recordComplianceAudit({
          req,
          actorUserId: inserted.id,
          targetUserId: inserted.id,
          category: 'consent',
          action: 'admin_setup_completed',
          summary: `Primary centre administrator accepted Terms & Privacy Notice (${CONSENT_POLICY_VERSION}) and initialized ${cleanCenterName}.`,
        });
        res.status(201).json({
          token,
          user: await serializeUser(inserted),
          branding: await getBrandingPayload(),
          recoveryCodes: generatedRecoveryCodes,
          currentDeviceId: device.deviceId,
        });
      } catch (err) {
        cleanupUploadedLogo();
        console.error('Claim admin failed:', err);
        res.status(500).json({error: 'Failed to complete initial setup.'});
      }
    },
  );

  const ocrExtractLimiter = createRateLimiter({
    windowMs: 10 * 60_000,
    max: 12,
    keyPrefix: 'ocr-extract',
    message: 'Too many ID scan attempts. Please wait a few minutes and try again.',
  });

  const reverseGeocodeLimiter = createRateLimiter({
    windowMs: 5 * 60_000,
    max: 20,
    keyPrefix: 'rev-geo',
    message: 'Too many location lookups. Please wait a moment and try again.',
  });

  // Public registration helper: extract National ID / Maisha Namba from front ID card photo
  app.post('/api/auth/register/national-id/extract', ocrExtractLimiter, async (req: Request, res: Response) => {
    const {idCardDataUrl} = (req.body || {}) as {idCardDataUrl?: unknown};
    try {
      const extracted = await extractFrontIdDetails({idCardDataUrl});
      res.json(extracted);
    } catch (err) {
      const statusCode = err instanceof FaceVerificationError ? err.statusCode : 400;
      res.status(statusCode).json({
        error:
          err instanceof Error
            ? err.message
            : 'Could not read details from the uploaded front ID photo.',
      });
    }
  });

  // Public registration helper: reverse-geocode GPS coordinates to a concise county/town string
  app.get('/api/auth/reverse-geocode', reverseGeocodeLimiter, async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      res.status(400).json({error: 'Valid latitude and longitude coordinates are required.'});
      return;
    }

    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat.toFixed(6))}&lon=${encodeURIComponent(lon.toFixed(6))}&zoom=14&addressdetails=1`;
      const upstream = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'Accept-Language': 'en',
          'User-Agent': 'HudumaHub/1.0 (civic-registration)',
        },
        signal: AbortSignal.timeout(5000),
      });
      if (!upstream.ok) {
        res.status(502).json({error: 'Unable to determine residency from GPS coordinates right now.'});
        return;
      }

      const payload = (await upstream.json()) as {
        display_name?: string;
        address?: Record<string, string | undefined>;
      };
      const addr = payload?.address || {};
      const area =
        addr.suburb ||
        addr.neighbourhood ||
        addr.city_district ||
        addr.town ||
        addr.village ||
        addr.municipality ||
        addr.city ||
        '';
      const regionRaw = addr.county || addr.state_district || addr.state || addr.city || '';
      const region = regionRaw.replace(/\s+County$/i, '').trim();

      const parts: string[] = [];
      if (area.trim()) parts.push(area.trim());
      if (region && region.toLowerCase() !== area.trim().toLowerCase()) {
        parts.push(region);
      }

      let locationText = parts.join(', ');
      if (!locationText && typeof payload?.display_name === 'string') {
        locationText = payload.display_name
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 2)
          .join(', ');
      }

      if (!locationText) {
        res.status(404).json({error: 'Could not resolve a town or county from these coordinates.'});
        return;
      }

      res.json({location: locationText.slice(0, 120)});
    } catch {
      res.status(503).json({error: 'GPS location lookup timed out. Enter your residency manually.'});
    }
  });

  // Citizen / Client Registration (requires Full Name, Phone, National ID, Location, Email, Password, Terms Acceptance, optional Quick Passcode, ID Photo & Face Reference)
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    let savedFaceUrl: string | null = null;
    let savedFaceUrls: string[] = [];
    let savedIdDocUrls: string[] = [];
    try {
      const {
        name,
        email,
        phone,
        nationalId,
        location,
        locationSource,
        password,
        passcode,
        acceptedTerms,
        faceCaptureDataUrl,
        faceExtraSamples,
        idCardDataUrl,
        deviceId,
      } = req.body as {
        name?: string;
        email?: string;
        phone?: string;
        nationalId?: string;
        location?: string;
        locationSource?: LocationSource;
        password?: string;
        passcode?: string;
        acceptedTerms?: boolean;
        faceCaptureDataUrl?: string;
        faceExtraSamples?: Array<{angleKey?: string; imageDataUrl?: string}>;
        idCardDataUrl?: string;
        deviceId?: string;
      };

      if (!isAcceptedTerms(acceptedTerms)) {
        res.status(400).json({error: 'You must accept the Terms & Conditions to sign up.'});
        return;
      }

      const enforceSignupIdVerification = await getEnforceSignupIdVerification();
      const hasFaceCapture =
        typeof faceCaptureDataUrl === 'string' && faceCaptureDataUrl.trim().length > 0;
      const hasIdCardUpload = typeof idCardDataUrl === 'string' && idCardDataUrl.trim().length > 0;

      const cleanName = (name || '').trim();
      const cleanEmail = (email || '').trim().toLowerCase();
      const rawPhone = (phone || '').trim();
      const cleanNationalId = (nationalId || '').trim();
      const cleanLocation = (location || '').trim();
      const cleanPasscode = typeof passcode === 'string' ? passcode.trim() : '';

      if (
        !cleanName ||
        !cleanEmail.includes('@') ||
        !rawPhone ||
        (!enforceSignupIdVerification && !cleanNationalId) ||
        !cleanLocation ||
        !password
      ) {
        res.status(400).json({
          error: enforceSignupIdVerification
            ? 'Full name, email, phone number, location, password, and front ID card verification are required.'
            : 'Full name, email, phone number, National ID, location, and password are required.',
        });
        return;
      }

      if (enforceSignupIdVerification && !hasIdCardUpload) {
        res.status(400).json({
          error:
            'Uploading or capturing the front of your National ID or Maisha card is required to sign up.',
        });
        return;
      }

      const regTextCheck = validateCleanFields([
        {label: 'Full name', value: cleanName, isPersonName: true},
        {label: 'Residency location', value: cleanLocation},
      ]);
      if (!regTextCheck.allowed) {
        res.status(400).json({error: regTextCheck.reason});
        return;
      }

      const phoneCheck = validateKenyanPhone(rawPhone);
      if (!phoneCheck.valid) {
        res.status(400).json({error: phoneCheck.error});
        return;
      }
      const cleanPhone = phoneCheck.normalized;

      let nationalIdCheck: ReturnType<typeof validateKenyanNationalId> = {
        valid: false,
        normalized: '',
        kind: null,
        label: '',
        error: 'National ID is required.',
      };
      let normalizedNationalId = '';

      if (!enforceSignupIdVerification) {
        nationalIdCheck = validateKenyanNationalId(cleanNationalId);
        if (!nationalIdCheck.valid) {
          res.status(400).json({error: nationalIdCheck.error});
          return;
        }
        normalizedNationalId = nationalIdCheck.normalized;
      }

      const strength = evaluatePasswordStrength(password);
      if (!strength.valid) {
        res.status(400).json({error: strength.error});
        return;
      }

      if (cleanPasscode && (cleanPasscode.length < 4 || cleanPasscode.length > 12)) {
        res.status(400).json({
          error: 'Quick login passcode must be between 4 and 12 characters or digits.',
        });
        return;
      }

      const now = new Date().toISOString();
      let faceCapturedAt: string | null = null;
      let preparedFace: Awaited<ReturnType<typeof prepareEnrolledFaceSamples>> | null = null;

      if (hasFaceCapture) {
        if ((req.body as {source?: string})?.source === 'upload') {
          res.status(400).json({
            error: 'Live camera capture is required. Uploaded portrait photos are not accepted.',
          });
          return;
        }
        try {
          preparedFace = await prepareEnrolledFaceSamples(faceCaptureDataUrl!, faceExtraSamples);
          savedFaceUrl = preparedFace.primaryUrl;
          savedFaceUrls = preparedFace.urlsToRollback;
          faceCapturedAt = now;
        } catch (faceErr) {
          const statusCode = faceErr instanceof FaceVerificationError ? faceErr.statusCode : 400;
          res.status(statusCode).json({
            error: faceErr instanceof Error ? faceErr.message : 'Invalid face reference snapshot.',
          });
          return;
        }
      }

      let idMatchResult: Awaited<ReturnType<typeof verifyIdCardAgainstSelfie>> | null = null;
      let storedIdUrls: {idCardUrl: string; selfieUrl: string} | null = null;
      let savedOnlyIdCardUrl: string | null = null;
      let frontOnlyVerif: {
        status: 'verified' | 'pending_review';
        decisionMode: 'auto_verified' | 'auto_queued';
        idFaceDetected: boolean;
        summary: string;
      } | null = null;

      if (hasIdCardUpload) {
        if (hasFaceCapture) {
          try {
            idMatchResult = await verifyIdCardAgainstSelfie({
              idCardDataUrl,
              selfieDataUrl: faceCaptureDataUrl,
              mode: 'auto',
            });
            if (enforceSignupIdVerification) {
              const extractedRaw = idMatchResult.ocrExtraction?.extractedIdNumber || '';
              const extractedCheck = extractedRaw ? validateKenyanNationalId(extractedRaw) : null;
              if (!extractedCheck || !extractedCheck.valid) {
                for (const u of savedFaceUrls) {
                  await deleteFaceFile(u).catch(() => {});
                }
                savedFaceUrls = [];
                savedFaceUrl = null;
                res.status(400).json({
                  error:
                    'Could not capture a valid Kenyan National ID or Maisha Namba from the front of your ID card. Upload or capture a clearer, glare-free photo of the front side.',
                });
                return;
              }
              nationalIdCheck = extractedCheck;
              normalizedNationalId = extractedCheck.normalized;
            }
            storedIdUrls = await storeEncryptedIdDocPair({
              idCard: idMatchResult.idCardParsed,
              selfie: idMatchResult.selfieParsed,
            });
            savedIdDocUrls.push(storedIdUrls.idCardUrl, storedIdUrls.selfieUrl);
          } catch (idErr) {
            for (const u of savedFaceUrls) {
              await deleteFaceFile(u).catch(() => {});
            }
            savedFaceUrls = [];
            savedFaceUrl = null;
            const statusCode = idErr instanceof FaceVerificationError ? idErr.statusCode : 400;
            res.status(statusCode).json({
              error:
                idErr instanceof Error
                  ? idErr.message
                  : 'Unable to verify the uploaded National ID photo.',
            });
            return;
          }
        } else {
          try {
            const parsedIdCard = parseIdCardImageDataUrl(idCardDataUrl);
            const frontDetails = await extractFrontIdDetails({idCardDataUrl});
            if (enforceSignupIdVerification) {
              const extractedRaw = frontDetails.extractedIdNumber || '';
              const extractedCheck = extractedRaw ? validateKenyanNationalId(extractedRaw) : null;
              if (!extractedCheck || !extractedCheck.valid) {
                res.status(400).json({
                  error:
                    'Could not capture a valid Kenyan National ID or Maisha Namba from the front of your ID card. Upload or capture a clearer, glare-free photo of the front side.',
                });
                return;
              }
              nationalIdCheck = extractedCheck;
              normalizedNationalId = extractedCheck.normalized;
            }
            const idCardName = `idcard-${crypto.randomUUID()}${parsedIdCard.ext}`;
            await putStoredFile('id_docs', idCardName, parsedIdCard.buffer, parsedIdCard.mimeType);
            savedOnlyIdCardUrl = `/api/id-docs/${encodeURIComponent(idCardName)}`;
            savedIdDocUrls.push(savedOnlyIdCardUrl);

            const ocrMatches =
              !frontDetails.extractedIdNumber ||
              frontDetails.extractedIdNumber === normalizedNationalId;
            const verifiedFromFrontPhoto = Boolean(
              ocrMatches &&
                (frontDetails.portraitDetected ||
                  frontDetails.extractedIdNumber === normalizedNationalId),
            );
            frontOnlyVerif = verifiedFromFrontPhoto
              ? {
                  status: 'verified',
                  decisionMode: 'auto_verified',
                  idFaceDetected: frontDetails.portraitDetected,
                  summary:
                    'Kenyan National ID verified during registration from uploaded front ID card photo.',
                }
              : {
                  status: 'pending_review',
                  decisionMode: 'auto_queued',
                  idFaceDetected: frontDetails.portraitDetected,
                  summary:
                    frontDetails.extractedIdNumber &&
                    frontDetails.extractedIdNumber !== normalizedNationalId
                      ? 'Uploaded ID card number differed from entered ID number; queued for administrator review.'
                      : 'Uploaded ID card photo stored securely and queued for administrator confirmation.',
                };
          } catch (idErr) {
            for (const u of savedFaceUrls) {
              await deleteFaceFile(u).catch(() => {});
            }
            savedFaceUrls = [];
            savedFaceUrl = null;
            const statusCode = idErr instanceof FaceVerificationError ? idErr.statusCode : 400;
            res.status(statusCode).json({
              error:
                idErr instanceof Error
                  ? idErr.message
                  : 'Invalid National ID photo.',
            });
            return;
          }
        }
      }

      const duplicate = await findDuplicateUser(cleanEmail, cleanPhone, normalizedNationalId);
      if (duplicate) {
        for (const u of savedFaceUrls) {
          await deleteFaceFile(u).catch(() => {});
        }
        savedFaceUrls = [];
        savedFaceUrl = null;
        if (savedIdDocUrls.length > 0) {
          await deleteIdDocFiles(savedIdDocUrls);
          savedIdDocUrls = [];
        }
        res.status(409).json({
          error: 'An account already exists with those details. Sign in or reset your password instead.',
        });
        return;
      }

      const passwordHash = await hashPassword(password);
      const passcodeHash = cleanPasscode ? await hashPassword(cleanPasscode) : null;

      const resolvedNationalIdStatus: NationalIdStatus = idMatchResult
        ? idMatchResult.status === 'verified'
          ? 'verified'
          : idMatchResult.status === 'rejected'
            ? 'rejected'
            : 'pending_review'
        : frontOnlyVerif
          ? frontOnlyVerif.status
          : 'unverified';
      const resolvedNationalIdCardUrl = storedIdUrls
        ? resolvedNationalIdStatus === 'verified'
          ? storedIdUrls.idCardUrl
          : null
        : savedOnlyIdCardUrl && resolvedNationalIdStatus === 'verified'
          ? savedOnlyIdCardUrl
          : null;

      const requireEmailVerification = (await isEmailConfigured()) && (await isSmtpTested());

      const inserted = await runTransaction(async (tx) => {
        const created = (await tx
          .insert(users)
          .values({
            name: cleanName,
            email: cleanEmail,
            phone: cleanPhone,
            nationalId: normalizedNationalId,
            nationalIdKind: nationalIdCheck.kind ?? '',
            nationalIdStatus: resolvedNationalIdStatus,
            nationalIdVerifiedAt: resolvedNationalIdStatus === 'verified' ? now : null,
            nationalIdVerifiedMethod:
              resolvedNationalIdStatus === 'verified' ? 'auto_biometric' : null,
            nationalIdCardUrl: resolvedNationalIdCardUrl,
            location: cleanLocation,
            locationSource: locationSource === 'gps' ? 'gps' : 'self_declared',
            passwordHash,
            passcodeHash,
            faceReferenceUrl: savedFaceUrl,
            faceCapturedAt,
            role: 'citizen',
            departmentId: null,
            avatarColor: pickAvatarColor(cleanEmail),
            emailVerified: !requireEmailVerification,
            emailNotifications: true,
            pushNotifications: true,
            termsAcceptedAt: now,
            privacyAcceptedAt: now,
            biometricConsentAt: savedFaceUrl || idMatchResult || frontOnlyVerif ? now : null,
            consentVersion: CONSENT_POLICY_VERSION,
            createdAt: now,
          })
          .returning())[0];

        if (idMatchResult && storedIdUrls) {
          const isPendingReview = idMatchResult.status === 'pending_review';
          await tx.insert(nationalIdVerifications).values({
            userId: created.id,
            nationalIdNumber: normalizedNationalId,
            idKind: nationalIdCheck.kind || 'national_id',
            idCardImageUrl: storedIdUrls.idCardUrl,
            selfieSnapshotUrl: storedIdUrls.selfieUrl,
            status: idMatchResult.status,
            decisionMode: idMatchResult.decisionMode,
            matchConfidence: idMatchResult.confidence,
            idFaceDetected: idMatchResult.idFaceDetected,
            livenessPassed: idMatchResult.livenessPassed,
            summary: idMatchResult.summary,
            consentAcceptedAt: now,
            photoDeletedAt: null,
            photoDeletionReason: null,
            reviewedById: null,
            reviewNote: '',
            reviewedAt: null,
            expiresAt: now,
            createdAt: now,
            completedAt: isPendingReview ? null : now,
          });
        } else if (frontOnlyVerif && savedOnlyIdCardUrl) {
          const isPendingReview = frontOnlyVerif.status === 'pending_review';
          await tx.insert(nationalIdVerifications).values({
            userId: created.id,
            nationalIdNumber: normalizedNationalId,
            idKind: nationalIdCheck.kind || 'national_id',
            idCardImageUrl: savedOnlyIdCardUrl,
            selfieSnapshotUrl: null,
            status: frontOnlyVerif.status,
            decisionMode: frontOnlyVerif.decisionMode,
            matchConfidence: null,
            idFaceDetected: frontOnlyVerif.idFaceDetected,
            livenessPassed: false,
            summary: frontOnlyVerif.summary,
            consentAcceptedAt: now,
            photoDeletedAt: null,
            photoDeletionReason: null,
            reviewedById: null,
            reviewNote: '',
            reviewedAt: null,
            expiresAt: now,
            createdAt: now,
            completedAt: isPendingReview ? null : now,
          });
        }

        if (preparedFace && preparedFace.samples.length > 0) {
          for (const s of preparedFace.samples) {
            await tx.insert(userFaceReferences).values({
              userId: created.id,
              angleKey: s.angleKey,
              imageUrl: s.imageUrl,
              embeddingJson: JSON.stringify(s.embedding),
              yawDeg: s.yawDeg,
              pitchDeg: s.pitchDeg,
              rollDeg: s.rollDeg,
              meanLuma: s.meanLuma,
              createdAt: now,
            });
          }
        }

        return created;
      });

      savedFaceUrl = null; // committed
      savedFaceUrls = []; // committed
      savedIdDocUrls = []; // committed
      const branding = await getBrandingPayload();

      void recordComplianceAudit({
        req,
        actorUserId: inserted.id,
        targetUserId: inserted.id,
        category: 'consent',
        action: 'citizen_registered',
        summary: `Citizen account registered with Terms & Privacy consent (${CONSENT_POLICY_VERSION})${faceCapturedAt ? ' and face verification consent' : ''}${idMatchResult ? ` and National ID check (${idMatchResult.status})` : frontOnlyVerif ? ` and National ID card verification (${frontOnlyVerif.status})` : ''}${requireEmailVerification ? ' (pending email verification)' : ''}.`,
      });
      broadcastAdminAttentionUpdated('citizen_registered');

      void getStaffUsersByRight('canManageUsers', inserted.id)
        .then((staff) => {
          if (staff.length === 0) return;
          if (resolvedNationalIdStatus === 'pending_review') {
            return sendPushToUsers(
              staff.map((s) => s.id),
              {
                title: 'ID Verification Review Needed',
                body: `${inserted.name} registered with a National ID awaiting visual review.`,
                url: '/admin/verifications',
                tag: 'admin-verifications',
              },
            );
          }
          return sendPushToUsers(
            staff.map((s) => s.id),
            {
              title: 'New Member Joined',
              body: `${inserted.name} registered on ${branding.appName}.`,
              url: '/admin/users',
              tag: 'admin-new-members',
            },
          );
        })
        .catch(() => {});

      if (requireEmailVerification) {
        await sendSignupVerificationChallenge(res, {
          userRow: inserted,
          branding,
          statusCode: 201,
        });
        return;
      }

      const device = extractDeviceMetadata(req, typeof deviceId === 'string' ? deviceId : undefined);
      const {token} = await issueSingleDeviceSession({
        userId: inserted.id,
        device,
        verifiedVia: 'initial_login',
      });
      setSessionCookie(res, token);

      const citizenRecoveryCodes = await generateRecoveryCodesForUser(inserted.id, 6);

      void sendEmailNotification({
        to: inserted.email,
        subject: `Welcome to ${branding.appName}`,
        text: `Hello ${inserted.name}, your citizen account is active on ${branding.appName}.`,
        html: `<p>Hello <strong>${escapeHtml(inserted.name)}</strong>,</p><p>Your citizen account is now active on <strong>${escapeHtml(branding.appName)}</strong>. Join #general or select any registered department room to begin a private inquiry.</p>`,
      });

      res.status(201).json({
        token,
        user: await serializeUser(inserted),
        recoveryCodes: citizenRecoveryCodes,
        currentDeviceId: device.deviceId,
      });
    } catch (err) {
      for (const u of savedFaceUrls) {
        await deleteFaceFile(u).catch(() => {});
      }
      if (savedFaceUrl && !savedFaceUrls.includes(savedFaceUrl)) {
        await deleteFaceFile(savedFaceUrl).catch(() => {});
      }
      if (savedIdDocUrls.length > 0) {
        await deleteIdDocFiles(savedIdDocUrls);
      }
      console.error('Registration failed:', err);
      res.status(500).json({error: 'Registration failed.'});
    }
  });

  // Verify an existing account (via password or quick passcode) for department desk setup and return its details
  app.post('/api/auth/verify-department-account', async (req: Request, res: Response) => {
    try {
      const signupPolicy = await getDepartmentSignupPolicy();
      if (signupPolicy.mode === 'disabled') {
        res.status(403).json({
          error: 'Department desk sign-up is currently disabled by the centre administrator.',
        });
        return;
      }

      const {identifier, password, passcode} = req.body as {
        identifier?: string;
        password?: string;
        passcode?: string;
      };

      const ident = (identifier || '').trim();
      const rawPassword = password || '';
      const rawPasscode = (passcode || '').trim();
      if (!ident || (!rawPassword && !rawPasscode)) {
        res.status(400).json({
          error: 'Enter your email, phone number, or National ID and your password or passcode.',
        });
        return;
      }

      const throttleKey = `dept-verify:${req.ip || 'unknown'}:${ident.toLowerCase()}`;
      if (rawPasscode) {
        const waitMs = getPasscodeThrottleRemainingMs(throttleKey);
        if (waitMs > 0) {
          const waitMinutes = Math.max(1, Math.ceil(waitMs / 60000));
          res.status(429).json({
            error: `Too many failed passcode attempts. Try again in ${waitMinutes} minute${waitMinutes === 1 ? '' : 's'} or verify with your account password.`,
          });
          return;
        }
      }

      const matched = await findUserByIdentifier(ident);
      const candidateHash = rawPasscode
        ? matched?.passcodeHash || DUMMY_PASSWORD_HASH
        : matched?.passwordHash || DUMMY_PASSWORD_HASH;
      const hashMatched = await verifyPassword(rawPasscode || rawPassword, candidateHash);
      const verified = Boolean(matched && (!rawPasscode || matched.passcodeHash) && hashMatched);

      if (!verified || !matched) {
        if (rawPasscode) recordPasscodeFailure(throttleKey);
        if (matched && !matched.isBlocked) {
          await recordFailedLoginAttempt(matched);
        }
        res.status(401).json({error: 'Invalid account credentials.'});
        return;
      }
      if (matched.isBlocked) {
        res.status(403).json({
          error: 'Your account has been blocked by the centre administrator.',
        });
        return;
      }
      if (isUserAccountLocked(matched)) {
        await sendAccountLockedResponse(res, matched);
        return;
      }
      if (matched.role === 'admin') {
        res.status(403).json({
          error: 'Primary administrator accounts cannot be converted to a department desk account.',
        });
        return;
      }
      if (matched.role === 'department' && matched.departmentId) {
        res.status(409).json({
          error: 'This user account already manages an existing department desk.',
        });
        return;
      }

      if (rawPasscode) clearPasscodeFailures(throttleKey);

      if (!matched.emailVerified) {
        await sendSignupVerificationChallenge(res, {
          userRow: matched,
          branding: await getBrandingPayload(),
          statusCode: 403,
        });
        return;
      }

      if (matched.face2faEnabled && matched.faceReferenceUrl) {
        const challengeToken = createFaceTwoFactorToken({
          purpose: 'dept_link_2fa',
          uid: matched.id,
        });
        res.status(409).json({
          error:
            'This account has two-factor face verification enabled. Complete a live face check to pull its details.',
          requiresFace2fa: true,
          challengeToken,
          context: 'dept_link',
          userName: matched.name,
        });
        return;
      }

      if (matched.email2faEnabled) {
        await sendEmailTwoFactorChallenge(res, {
          userRow: matched,
          context: 'dept_link',
        });
        return;
      }

      const linkToken = createDepartmentLinkToken(matched.id, {
        face2faVerified: false,
        email2faVerified: false,
      });
      res.json({
        user: await serializeUser(matched),
        linkToken,
      });
    } catch (err) {
      console.error('Department account verification failed:', err);
      res.status(500).json({error: 'Account verification failed.'});
    }
  });

  // Complete 2FA live face verification before pulling an existing account for department desk setup
  app.post('/api/auth/verify-department-account/face-2fa', async (req: Request, res: Response) => {
    try {
      const signupPolicy = await getDepartmentSignupPolicy();
      if (signupPolicy.mode === 'disabled') {
        res.status(403).json({
          error: 'Department desk sign-up is currently disabled by the centre administrator.',
        });
        return;
      }

      const {challengeToken, imageDataUrl, source} = (req.body || {}) as {
        challengeToken?: string;
        imageDataUrl?: string;
        source?: 'camera' | 'upload';
      };

      if (source === 'upload') {
        res.status(400).json({
          error: 'Live camera capture is required. Uploaded portrait photos are not accepted.',
        });
        return;
      }

      const rawChallenge = (challengeToken || '').trim();
      const challenge = verifyFaceTwoFactorToken(rawChallenge, 'dept_link_2fa');
      if (!challenge) {
        res.status(401).json({
          error: 'Two-factor face verification challenge expired. Re-enter credentials and try again.',
        });
        return;
      }
      if (isFaceTwoFactorChallengeConsumed(challenge.jti)) {
        res.status(401).json({
          error: 'This verification challenge has already been used. Start verification again.',
        });
        return;
      }
      if (isFaceTwoFactorChallengeBlocked(rawChallenge)) {
        res.status(429).json({
          error: 'Too many failed face verification attempts. Re-verify your credentials to try again.',
        });
        return;
      }

      const matched = (await db.select().from(users).where(eq(users.id, challenge.uid)))[0];
      if (!matched || matched.isBlocked) {
        res.status(403).json({error: 'Account unavailable or blocked.'});
        return;
      }
      if (isUserAccountLocked(matched)) {
        await sendAccountLockedResponse(res, matched);
        return;
      }
      if (matched.role === 'admin') {
        res.status(403).json({
          error: 'Primary administrator accounts cannot be converted to a department desk account.',
        });
        return;
      }
      if (matched.role === 'department' && matched.departmentId) {
        res.status(409).json({
          error: 'This user account already manages an existing department desk.',
        });
        return;
      }
      if (!matched.faceReferenceUrl) {
        res.status(400).json({
          error: 'No face reference is enrolled on this account.',
        });
        return;
      }

      let saved: Awaited<ReturnType<typeof storeFaceSnapshotDataUrl>>;
      try {
        saved = await storeFaceSnapshotDataUrl(imageDataUrl, {
          source: 'camera',
          targetPose: 'flexible',
        });
      } catch (faceErr) {
        const statusCode = faceErr instanceof FaceVerificationError ? faceErr.statusCode : 400;
        res.status(statusCode).json({
          error: faceErr instanceof Error ? faceErr.message : 'Invalid live face capture.',
        });
        return;
      }

      let assessment: Awaited<ReturnType<typeof verifyLiveFaceAgainstReference>>;
      try {
        assessment = await verifyLiveFaceAgainstReference({
          referenceUrl: matched.faceReferenceUrl,
          referenceEmbeddings: await loadUserFaceEmbeddings(matched.id),
          liveBuffer: saved.buffer,
          liveMimeType: saved.mimeType,
          mode: 'auto',
          preAnalyzedLive: saved.analyzed,
        });
      } catch (verifyErr) {
        await deleteFaceFile(saved.url);
        const statusCode = verifyErr instanceof FaceVerificationError ? verifyErr.statusCode : 502;
        res.status(statusCode).json({
          error: verifyErr instanceof Error ? verifyErr.message : 'Face verification check failed.',
        });
        return;
      }

      const now = new Date().toISOString();
      await db.insert(faceVerifications).values({
        userId: matched.id,
        purpose: 'dept_setup_2fa',
        channelId: null,
        requestedById: null,
        snapshotUrl: saved.url,
        status: assessment.status,
        confidence: assessment.confidence,
        method: assessment.method,
        summary: assessment.summary,
        reviewedAt: assessment.status === 'verified' ? now : null,
        reviewNote:
          assessment.status === 'verified'
            ? 'Verified two-factor face check for department desk setup'
            : 'Denied two-factor face check for department desk setup',
        completedAt: now,
        createdAt: now,
      });
      void emitUserFaceVerificationUpdated(matched.id);

      if (assessment.status !== 'verified') {
        recordFaceTwoFactorChallengeFailure(rawChallenge);
        const failRes = await recordFailedLoginAttempt(matched);
        if (failRes.lockedNow) {
          const lockedRow = (await db.select().from(users).where(eq(users.id, matched.id)))[0] ?? matched;
          await sendAccountLockedResponse(res, lockedRow);
          return;
        }
        res.status(401).json({
          error:
            (assessment.summary && stripBiometricPercentageText(assessment.summary)) ||
            'Two-factor face verification failed. Retake a clear live portrait.',
        });
        return;
      }

      consumeFaceTwoFactorChallenge(challenge.jti, challenge.exp);
      if ((matched.failedLoginAttempts || 0) > 0 || matched.lockedUntil) {
        await clearLoginFailuresAndLocks(matched.id);
      }
      void recordComplianceAudit({
        req,
        actorUserId: matched.id,
        targetUserId: matched.id,
        category: 'security',
        action: 'face_2fa_dept_link_verified',
        summary: 'Completed two-factor face verification before pulling account for department desk setup.',
      });

      const linkToken = createDepartmentLinkToken(matched.id, {face2faVerified: true});
      const freshMatched = (await db.select().from(users).where(eq(users.id, matched.id)))[0] ?? matched;
      res.json({
        user: await serializeUser(freshMatched),
        linkToken,
      });
    } catch (err) {
      console.error('Department account 2FA verification failed:', err);
      res.status(500).json({error: 'Two-factor face verification failed.'});
    }
  });

  // Complete 2FA email OTP verification before pulling an existing account for department desk setup
  app.post('/api/auth/verify-department-account/email-2fa', async (req: Request, res: Response) => {
    try {
      const signupPolicy = await getDepartmentSignupPolicy();
      if (signupPolicy.mode === 'disabled') {
        res.status(403).json({
          error: 'Department desk sign-up is currently disabled by the centre administrator.',
        });
        return;
      }

      const {challengeToken, code, recoveryCode} = (req.body || {}) as {
        challengeToken?: string;
        code?: string;
        recoveryCode?: string;
      };
      const rawChallenge = (challengeToken || '').trim();
      const rawCode = (code || '').trim();
      const rawRecovery = (recoveryCode || '').trim().toUpperCase();

      if (!rawChallenge || (!rawCode && !rawRecovery)) {
        res.status(400).json({
          error: 'Enter the 6-digit verification code sent to your email (or a backup recovery code).',
        });
        return;
      }

      let matchedUserId: number;
      if (rawRecovery) {
        const consumedChallenge = await consumeEmailOtpChallengeForRecovery({
          challengeToken: rawChallenge,
          expectedPurpose: 'dept_link_email_2fa',
        });
        if (!consumedChallenge.ok) {
          res.status(401).json({
            error: 'Two-factor email verification challenge expired or invalid. Re-verify your credentials to continue.',
          });
          return;
        }
        const okRecovery = await verifyAndConsumeRecoveryCode(consumedChallenge.userId, rawRecovery);
        if (!okRecovery) {
          res.status(401).json({error: 'Invalid or already used backup recovery code.'});
          return;
        }
        matchedUserId = consumedChallenge.userId;
      } else {
        const otpCheck = await verifyAndConsumeEmailOtpCode({
          challengeToken: rawChallenge,
          expectedPurpose: 'dept_link_email_2fa',
          code: rawCode,
        });
        if (!otpCheck.ok) {
          if (otpCheck.reason === 'max_attempts') {
            res.status(429).json({
              error: 'Too many invalid verification codes. Re-verify your credentials or request a new code.',
            });
            return;
          }
          if (otpCheck.reason === 'expired' || otpCheck.reason === 'used' || otpCheck.reason === 'invalid_token') {
            res.status(401).json({
              error: 'Verification code expired or invalid. Request a new code or re-verify your credentials.',
            });
            return;
          }
          res.status(401).json({
            error: `Invalid verification code${typeof otpCheck.attemptsRemaining === 'number' ? ` (${otpCheck.attemptsRemaining} attempt${otpCheck.attemptsRemaining === 1 ? '' : 's'} remaining)` : ''}.`,
          });
          return;
        }
        matchedUserId = otpCheck.userId;
      }

      const matched = (await db.select().from(users).where(eq(users.id, matchedUserId)))[0];
      if (!matched || matched.isBlocked) {
        res.status(403).json({error: 'Account unavailable or blocked.'});
        return;
      }
      if (isUserAccountLocked(matched)) {
        await sendAccountLockedResponse(res, matched);
        return;
      }
      if (matched.role === 'admin') {
        res.status(403).json({
          error: 'Primary administrator accounts cannot be converted to a department desk account.',
        });
        return;
      }
      if (matched.role === 'department' && matched.departmentId) {
        res.status(409).json({
          error: 'This user account already manages an existing department desk.',
        });
        return;
      }

      if ((matched.failedLoginAttempts || 0) > 0 || matched.lockedUntil) {
        await clearLoginFailuresAndLocks(matched.id);
      }
      void recordComplianceAudit({
        req,
        actorUserId: matched.id,
        targetUserId: matched.id,
        category: 'security',
        action: 'email_2fa_dept_link_verified',
        summary: 'Completed two-factor email OTP verification before pulling account for department desk setup.',
      });

      const linkToken = createDepartmentLinkToken(matched.id, {email2faVerified: true});
      const freshMatched = (await db.select().from(users).where(eq(users.id, matched.id)))[0] ?? matched;
      res.json({
        user: await serializeUser(freshMatched),
        linkToken,
      });
    } catch (err) {
      console.error('Department account Email 2FA verification failed:', err);
      res.status(500).json({error: 'Two-factor email verification failed.'});
    }
  });

  // Department Registration (enforces Admin/Manager open/restricted/disabled policy, Terms acceptance, and Department + new/existing/authenticated Officer)
  app.post(
    '/api/auth/register-department',
    logoUpload.single('logo'),
    async (req: Request, res: Response) => {
      try {
        const body = req.body as {
          departmentName?: string;
          shortCode?: string;
          description?: string;
          companyEmail?: string;
          companyPhone?: string;
          officeLocation?: string;
          counterNumber?: string;
          floorWing?: string;
          serviceHours?: string;
          servicesOffered?: string;
          accentColor?: string;
          userMode?: string;
          useCurrentSession?: boolean | string;
          existingLinkToken?: string;
          existingIdentifier?: string;
          existingPassword?: string;
          existingPasscode?: string;
          name?: string;
          email?: string;
          recoveryEmail?: string;
          phone?: string;
          nationalId?: string;
          password?: string;
          passcode?: string;
          signupCode?: string;
          acceptedTerms?: boolean | string;
          faceCaptureDataUrl?: string;
          faceExtraSamples?: unknown;
          idCardDataUrl?: string;
        };

        const signupPolicy = await getDepartmentSignupPolicy();
        if (signupPolicy.mode === 'disabled') {
          if (req.file) deleteOldLogoFile(`/api/logos/${encodeURIComponent(req.file.filename)}`);
          res.status(403).json({
            error: 'Department desk sign-up is currently disabled by the centre administrator.',
          });
          return;
        }
        if (signupPolicy.mode === 'restricted') {
          const providedCode = (body.signupCode || '').trim();
          if (!signupPolicy.code || providedCode !== signupPolicy.code) {
            if (req.file) deleteOldLogoFile(`/api/logos/${encodeURIComponent(req.file.filename)}`);
            res.status(403).json({
              error:
                'Department desk sign-up is restricted. Enter a valid department authorization code.',
            });
            return;
          }
        }

        if (!isAcceptedTerms(body.acceptedTerms)) {
          if (req.file) deleteOldLogoFile(`/api/logos/${encodeURIComponent(req.file.filename)}`);
          res.status(400).json({error: 'You must accept the Terms & Conditions to sign up.'});
          return;
        }

        const branding = await getBrandingPayload();
        const deptName = (body.departmentName || '').trim();
        const shortCode =
          (body.shortCode || '')
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9-]/g, '')
            .slice(0, 6) || deriveDepartmentShortCode(deptName);
        const description = (body.description || '').trim();
        const companyEmail = (body.companyEmail || '').trim().toLowerCase();
        const rawCompanyPhone = (body.companyPhone || '').trim();
        const officeLocation =
          branding.centerLocation.trim() ||
          branding.centerName.trim() ||
          (body.officeLocation || '').trim();
        const counterNumber = (body.counterNumber || '').trim();
        const floorWing = (body.floorWing || '').trim();
        const serviceHours = (body.serviceHours || '').trim();
        const servicesOffered = (body.servicesOffered || '').trim().slice(0, 1200);
        const accentColor =
          body.accentColor && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)
            ? body.accentColor
            : '#059669';

        const userMode = body.userMode === 'existing' ? 'existing' : 'new';

        if (!req.file) {
          res.status(400).json({error: 'Department / company logo image is required.'});
          return;
        }

        const uploadedLogoUrl = `/api/logos/${encodeURIComponent(req.file.filename)}`;

        if (
          !deptName ||
          !shortCode ||
          !description ||
          !companyEmail.includes('@') ||
          !rawCompanyPhone ||
          !officeLocation
        ) {
          deleteOldLogoFile(uploadedLogoUrl);
          res.status(400).json({
            error:
              'All department details (name, short code, description, official email, phone, and office location) are required.',
          });
          return;
        }

        if (shortCode === 'GEN') {
          deleteOldLogoFile(uploadedLogoUrl);
          res.status(400).json({error: 'Short code GEN is reserved for the #general lobby.'});
          return;
        }

        const deptRegCheck = validateCleanFields([
          {label: 'Department name', value: deptName},
          {label: 'Short code', value: shortCode},
          {label: 'Description', value: description},
          {label: 'Office location', value: officeLocation},
          {label: 'Counter number', value: counterNumber},
          {label: 'Floor or wing', value: floorWing},
          {label: 'Service hours', value: serviceHours},
          {label: 'Services offered', value: servicesOffered},
          ...(userMode === 'new' ? [{label: 'Full name', value: body.name || '', isPersonName: true}] : []),
        ]);
        if (!deptRegCheck.allowed) {
          deleteOldLogoFile(uploadedLogoUrl);
          res.status(400).json({error: deptRegCheck.reason});
          return;
        }

        const companyPhoneCheck = validateKenyanSupportPhone(rawCompanyPhone);
        if (!companyPhoneCheck.valid) {
          deleteOldLogoFile(uploadedLogoUrl);
          res.status(400).json({error: `Department phone: ${companyPhoneCheck.error}`});
          return;
        }
        const companyPhone = companyPhoneCheck.normalized;

        const baseSlug = deptName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '');
        if (!baseSlug || baseSlug === 'general') {
          deleteOldLogoFile(uploadedLogoUrl);
          res.status(400).json({error: 'Choose a valid, unique department name.'});
          return;
        }
        const existingDept = await getDepartmentBySlug(baseSlug);
        if (existingDept) {
          deleteOldLogoFile(uploadedLogoUrl);
          res.status(409).json({
            error: 'A department with this name already exists. Contact an administrator.',
          });
          return;
        }

        let existingUserRow: typeof users.$inferSelect | null = null;
        let newOfficerValues: {
          name: string;
          email: string;
          recoveryEmail: string;
          phone: string;
          nationalId: string;
          nationalIdKind: NationalIdKind | '';
          nationalIdStatus: NationalIdStatus;
          nationalIdCardUrl: string | null;
          passwordHash: string;
          passcodeHash: string | null;
          faceReferenceUrl: string | null;
          preparedFace: Awaited<ReturnType<typeof prepareEnrolledFaceSamples>> | null;
          idVerifRecord: {
            status: 'verified' | 'pending_review';
            decisionMode: 'auto_verified' | 'auto_queued';
            idFaceDetected: boolean;
            summary: string;
          } | null;
        } | null = null;
        let savedOfficerIdDocUrls: string[] = [];

        const {token: currentReqToken} = extractRequestToken(req);
        const currentSessionPayload = currentReqToken ? await verifyAccessToken(currentReqToken) : null;
        let usedCurrentSession = false;

        if (userMode === 'existing') {
          const linkToken = (body.existingLinkToken || '').trim();
          const explicitCurrentSession =
            body.useCurrentSession === true || body.useCurrentSession === 'true';
          const wantsCurrentSession =
            explicitCurrentSession ||
            (!linkToken &&
              !body.existingIdentifier &&
              !body.existingPassword &&
              !body.existingPasscode);

          if (linkToken) {
            const verifiedLink = verifyDepartmentLinkToken(linkToken);
            if (!verifiedLink) {
              deleteOldLogoFile(uploadedLogoUrl);
              res.status(401).json({
                error: 'Your account verification expired. Re-verify your account to continue.',
              });
              return;
            }
            const matched =
              (await db.select().from(users).where(eq(users.id, verifiedLink.uid)))[0] ?? null;
            if (!matched || matched.isBlocked) {
              deleteOldLogoFile(uploadedLogoUrl);
              res.status(401).json({error: 'No active user account matches that verification.'});
              return;
            }
            if (matched.role === 'admin') {
              deleteOldLogoFile(uploadedLogoUrl);
              res.status(403).json({
                error: 'Primary administrator accounts cannot be converted to a department desk account.',
              });
              return;
            }
            if (matched.role === 'department' && matched.departmentId) {
              deleteOldLogoFile(uploadedLogoUrl);
              res.status(409).json({
                error: 'This user account already manages an existing department desk.',
              });
              return;
            }
            if (!matched.emailVerified) {
              deleteOldLogoFile(uploadedLogoUrl);
              await sendSignupVerificationChallenge(res, {
                userRow: matched,
                branding,
                statusCode: 403,
              });
              return;
            }
            if (matched.face2faEnabled && matched.faceReferenceUrl && !verifiedLink.face2faVerified) {
              deleteOldLogoFile(uploadedLogoUrl);
              const challengeToken = createFaceTwoFactorToken({
                purpose: 'dept_link_2fa',
                uid: matched.id,
              });
              res.status(409).json({
                error:
                  'This account has two-factor face verification enabled. Complete a live face check to pull its details.',
                requiresFace2fa: true,
                challengeToken,
                context: 'dept_link',
                userName: matched.name,
              });
              return;
            }
            if (matched.email2faEnabled && !verifiedLink.email2faVerified) {
              deleteOldLogoFile(uploadedLogoUrl);
              await sendEmailTwoFactorChallenge(res, {
                userRow: matched,
                context: 'dept_link',
              });
              return;
            }
            existingUserRow = matched;
            if (currentSessionPayload && currentSessionPayload.uid === matched.id) {
              usedCurrentSession = true;
            }
          } else if (explicitCurrentSession && !currentSessionPayload) {
            deleteOldLogoFile(uploadedLogoUrl);
            res.status(401).json({
              error: 'Your signed-in session expired. Sign in again or verify your credentials below.',
            });
            return;
          } else if (wantsCurrentSession && currentSessionPayload) {
            const matched =
              (await db.select().from(users).where(eq(users.id, currentSessionPayload.uid)))[0] ?? null;
            if (!matched || matched.isBlocked) {
              deleteOldLogoFile(uploadedLogoUrl);
              res.status(401).json({error: 'Your signed-in session is no longer active.'});
              return;
            }
            if (matched.role === 'admin') {
              deleteOldLogoFile(uploadedLogoUrl);
              res.status(403).json({
                error: 'Primary administrator accounts cannot be converted to a department desk account.',
              });
              return;
            }
            if (matched.role === 'department' && matched.departmentId) {
              deleteOldLogoFile(uploadedLogoUrl);
              res.status(409).json({
                error: 'Your account already manages an existing department desk.',
              });
              return;
            }
            existingUserRow = matched;
            usedCurrentSession = true;
          } else {
            const ident = (body.existingIdentifier || '').trim();
            const pass = body.existingPassword || '';
            const rawPasscode = (body.existingPasscode || '').trim();
            if (!ident || (!pass && !rawPasscode)) {
              deleteOldLogoFile(uploadedLogoUrl);
              res.status(400).json({
                error:
                  'Sign in or enter your existing email, phone, or National ID and password or passcode.',
              });
              return;
            }
            const throttleKey = `dept-verify:${req.ip || 'unknown'}:${ident.toLowerCase()}`;
            if (rawPasscode) {
              const waitMs = getPasscodeThrottleRemainingMs(throttleKey);
              if (waitMs > 0) {
                deleteOldLogoFile(uploadedLogoUrl);
                const waitMinutes = Math.max(1, Math.ceil(waitMs / 60000));
                res.status(429).json({
                  error: `Too many failed passcode attempts. Try again in ${waitMinutes} minute${waitMinutes === 1 ? '' : 's'} or verify with your account password.`,
                });
                return;
              }
            }
            const matched = await findUserByIdentifier(ident);
            const candidateHash = rawPasscode
              ? matched?.passcodeHash || DUMMY_PASSWORD_HASH
              : matched?.passwordHash || DUMMY_PASSWORD_HASH;
            const hashMatched = await verifyPassword(rawPasscode || pass, candidateHash);
            const valid = Boolean(matched && (!rawPasscode || matched.passcodeHash) && hashMatched);
            if (!valid || !matched) {
              if (rawPasscode) recordPasscodeFailure(throttleKey);
              if (matched && !matched.isBlocked) {
                await recordFailedLoginAttempt(matched);
              }
              deleteOldLogoFile(uploadedLogoUrl);
              res.status(401).json({error: 'Invalid account credentials.'});
              return;
            }
            if (matched.isBlocked) {
              deleteOldLogoFile(uploadedLogoUrl);
              res.status(403).json({
                error: 'Your account has been blocked by the centre administrator.',
              });
              return;
            }
            if (isUserAccountLocked(matched)) {
              deleteOldLogoFile(uploadedLogoUrl);
              await sendAccountLockedResponse(res, matched);
              return;
            }
            if (matched.role === 'admin') {
              deleteOldLogoFile(uploadedLogoUrl);
              res.status(403).json({
                error: 'Primary administrator accounts cannot be converted to a department desk account.',
              });
              return;
            }
            if (matched.role === 'department' && matched.departmentId) {
              deleteOldLogoFile(uploadedLogoUrl);
              res.status(409).json({
                error: 'This user account already manages an existing department desk.',
              });
              return;
            }
            if (rawPasscode) clearPasscodeFailures(throttleKey);
            if (!matched.emailVerified) {
              deleteOldLogoFile(uploadedLogoUrl);
              await sendSignupVerificationChallenge(res, {
                userRow: matched,
                branding,
                statusCode: 403,
              });
              return;
            }
            if (matched.face2faEnabled && matched.faceReferenceUrl) {
              deleteOldLogoFile(uploadedLogoUrl);
              const challengeToken = createFaceTwoFactorToken({
                purpose: 'dept_link_2fa',
                uid: matched.id,
              });
              res.status(409).json({
                error:
                  'This account has two-factor face verification enabled. Complete a live face check to pull its details.',
                requiresFace2fa: true,
                challengeToken,
                context: 'dept_link',
                userName: matched.name,
              });
              return;
            }
            if (matched.email2faEnabled) {
              deleteOldLogoFile(uploadedLogoUrl);
              await sendEmailTwoFactorChallenge(res, {
                userRow: matched,
                context: 'dept_link',
              });
              return;
            }
            existingUserRow = matched;
            if (currentSessionPayload && currentSessionPayload.uid === matched.id) {
              usedCurrentSession = true;
            }
          }
        } else {
          const enforceSignupIdVerification = await getEnforceSignupIdVerification();
          const hasOfficerIdCardUpload =
            typeof body.idCardDataUrl === 'string' && body.idCardDataUrl.trim().length > 0;
          const officerName = (body.name || '').trim();
          const officerEmail = (body.email || '').trim().toLowerCase();
          const recoveryEmail = (body.recoveryEmail || '').trim().toLowerCase() || officerEmail;
          const rawOfficerPhone = (body.phone || '').trim();
          const officerNationalId = (body.nationalId || '').trim();
          const password = body.password || '';

          if (
            !officerName ||
            !officerEmail.includes('@') ||
            !recoveryEmail.includes('@') ||
            !rawOfficerPhone ||
            (!enforceSignupIdVerification && !officerNationalId) ||
            !password
          ) {
            deleteOldLogoFile(uploadedLogoUrl);
            res.status(400).json({
              error: enforceSignupIdVerification
                ? 'Officer full name, login email, valid recovery email, phone, password, and front ID card verification are required.'
                : 'Officer full name, login email, valid recovery email, phone, National ID, and password are required.',
            });
            return;
          }

          if (enforceSignupIdVerification && !hasOfficerIdCardUpload) {
            deleteOldLogoFile(uploadedLogoUrl);
            res.status(400).json({
              error:
                'Uploading or capturing the front of the officer’s National ID or Maisha card is required to sign up.',
            });
            return;
          }

          const officerPhoneCheck = validateKenyanPhone(rawOfficerPhone);
          if (!officerPhoneCheck.valid) {
            deleteOldLogoFile(uploadedLogoUrl);
            res.status(400).json({error: `Officer phone: ${officerPhoneCheck.error}`});
            return;
          }

          let officerIdCheck: ReturnType<typeof validateKenyanNationalId> = {
            valid: false,
            normalized: '',
            kind: null,
            label: '',
            error: 'Officer National ID is required.',
          };

          if (!enforceSignupIdVerification) {
            officerIdCheck = validateKenyanNationalId(officerNationalId);
            if (!officerIdCheck.valid) {
              deleteOldLogoFile(uploadedLogoUrl);
              res.status(400).json({error: `Officer National ID: ${officerIdCheck.error}`});
              return;
            }
          }

          const strength = evaluatePasswordStrength(password);
          if (!strength.valid) {
            deleteOldLogoFile(uploadedLogoUrl);
            res.status(400).json({error: strength.error});
            return;
          }

          const cleanOfficerPasscode = (body.passcode || '').trim();
          if (
            cleanOfficerPasscode &&
            (cleanOfficerPasscode.length < 4 || cleanOfficerPasscode.length > 12)
          ) {
            deleteOldLogoFile(uploadedLogoUrl);
            res.status(400).json({
              error: 'Quick-login passcode must be between 4 and 12 characters or digits.',
            });
            return;
          }

          let officerIdCardUrl: string | null = null;
          let officerIdStatus: NationalIdStatus = 'unverified';
          let officerIdVerifRecord: {
            status: 'verified' | 'pending_review';
            decisionMode: 'auto_verified' | 'auto_queued';
            idFaceDetected: boolean;
            summary: string;
          } | null = null;

          if (hasOfficerIdCardUpload) {
            try {
              const parsedIdCard = parseIdCardImageDataUrl(body.idCardDataUrl);
              const frontDetails = await extractFrontIdDetails({idCardDataUrl: body.idCardDataUrl});
              if (enforceSignupIdVerification) {
                const extractedRaw = frontDetails.extractedIdNumber || '';
                const extractedCheck = extractedRaw ? validateKenyanNationalId(extractedRaw) : null;
                if (!extractedCheck || !extractedCheck.valid) {
                  deleteOldLogoFile(uploadedLogoUrl);
                  res.status(400).json({
                    error:
                      'Could not capture a valid Kenyan National ID or Maisha Namba from the front of the officer ID card. Upload or capture a clearer, glare-free photo.',
                  });
                  return;
                }
                officerIdCheck = extractedCheck;
              }
              const idCardName = `idcard-${crypto.randomUUID()}${parsedIdCard.ext}`;
              await putStoredFile('id_docs', idCardName, parsedIdCard.buffer, parsedIdCard.mimeType);
              officerIdCardUrl = `/api/id-docs/${encodeURIComponent(idCardName)}`;
              savedOfficerIdDocUrls.push(officerIdCardUrl);

              const ocrMatches =
                !frontDetails.extractedIdNumber ||
                frontDetails.extractedIdNumber === officerIdCheck.normalized;
              const verifiedFromFront = Boolean(
                ocrMatches &&
                  (frontDetails.portraitDetected ||
                    frontDetails.extractedIdNumber === officerIdCheck.normalized),
              );
              officerIdVerifRecord = verifiedFromFront
                ? {
                    status: 'verified',
                    decisionMode: 'auto_verified',
                    idFaceDetected: frontDetails.portraitDetected,
                    summary:
                      'Officer Kenyan National ID verified during registration from uploaded front ID card photo.',
                  }
                : {
                    status: 'pending_review',
                    decisionMode: 'auto_queued',
                    idFaceDetected: frontDetails.portraitDetected,
                    summary:
                      frontDetails.extractedIdNumber &&
                      frontDetails.extractedIdNumber !== officerIdCheck.normalized
                        ? 'Uploaded ID card number differed from entered ID number; queued for administrator review.'
                        : 'Uploaded ID card photo stored securely and queued for administrator confirmation.',
                  };
              officerIdStatus = officerIdVerifRecord.status;
            } catch (idErr) {
              deleteOldLogoFile(uploadedLogoUrl);
              const statusCode = idErr instanceof FaceVerificationError ? idErr.statusCode : 400;
              res.status(statusCode).json({
                error: idErr instanceof Error ? idErr.message : 'Invalid officer National ID photo.',
              });
              return;
            }
          }

          const officerDuplicate = await findDuplicateUser(
            officerEmail,
            officerPhoneCheck.normalized,
            officerIdCheck.normalized,
          );
          if (officerDuplicate) {
            deleteOldLogoFile(uploadedLogoUrl);
            if (savedOfficerIdDocUrls.length > 0) {
              await deleteIdDocFiles(savedOfficerIdDocUrls);
              savedOfficerIdDocUrls = [];
            }
            res.status(409).json({
              error: 'An account already exists with those details. Sign in or link your existing account instead.',
            });
            return;
          }

          let officerFaceRefUrl: string | null = null;
          let officerPreparedFace: Awaited<ReturnType<typeof prepareEnrolledFaceSamples>> | null =
            null;
          if (typeof body.faceCaptureDataUrl === 'string' && body.faceCaptureDataUrl.trim()) {
            if ((body as {source?: string})?.source === 'upload') {
              deleteOldLogoFile(uploadedLogoUrl);
              if (savedOfficerIdDocUrls.length > 0) {
                await deleteIdDocFiles(savedOfficerIdDocUrls);
                savedOfficerIdDocUrls = [];
              }
              res.status(400).json({
                error: 'Live camera capture is required. Uploaded portrait photos are not accepted.',
              });
              return;
            }
            try {
              officerPreparedFace = await prepareEnrolledFaceSamples(
                body.faceCaptureDataUrl,
                body.faceExtraSamples,
              );
              officerFaceRefUrl = officerPreparedFace.primaryUrl;
            } catch (faceErr) {
              deleteOldLogoFile(uploadedLogoUrl);
              if (savedOfficerIdDocUrls.length > 0) {
                await deleteIdDocFiles(savedOfficerIdDocUrls);
                savedOfficerIdDocUrls = [];
              }
              const statusCode = faceErr instanceof FaceVerificationError ? faceErr.statusCode : 400;
              res.status(statusCode).json({
                error:
                  faceErr instanceof Error ? faceErr.message : 'Invalid officer face reference snapshot.',
              });
              return;
            }
          }

          newOfficerValues = {
            name: officerName,
            email: officerEmail,
            recoveryEmail,
            phone: officerPhoneCheck.normalized,
            nationalId: officerIdCheck.normalized,
            nationalIdKind: officerIdCheck.kind ?? '',
            nationalIdStatus: officerIdStatus,
            nationalIdCardUrl: officerIdStatus === 'verified' ? officerIdCardUrl : null,
            passwordHash: await hashPassword(password),
            passcodeHash: cleanOfficerPasscode ? await hashPassword(cleanOfficerPasscode) : null,
            faceReferenceUrl: officerFaceRefUrl,
            preparedFace: officerPreparedFace,
            idVerifRecord: officerIdVerifRecord,
          };
        }

        const now = new Date().toISOString();

        const requireOfficerEmailVerification =
          !existingUserRow && (await isEmailConfigured()) && (await isSmtpTested());

        let createdDept: typeof departments.$inferSelect;
        let attachedOfficer: typeof users.$inferSelect;
        try {
          const txRes = await runTransaction(async (tx) => {
            const insertedDept = (await tx
              .insert(departments)
              .values({
                slug: baseSlug,
                name: deptName,
                shortCode,
                description,
                companyEmail,
                companyPhone,
                registrationNumber: null,
                officeLocation,
                counterNumber,
                floorWing,
                serviceHours,
                servicesOffered,
                logoUrl: uploadedLogoUrl,
                iconName: 'building',
                accentColor,
                isGeneral: false,
                isApproved: false,
                requiresFaceVerification:
                  req.body?.requiresFaceVerification === true ||
                  req.body?.requiresFaceVerification === 'true' ||
                  req.body?.requiresFaceVerification === '1',
                createdAt: now,
              })
              .returning())[0];

            let officerRow: typeof users.$inferSelect;
            if (existingUserRow) {
              officerRow = (await tx
                .update(users)
                .set({
                  role: 'department',
                  departmentId: insertedDept.id,
                  pendingRestoreRole: existingUserRow.role,
                  avatarColor: accentColor,
                  termsAcceptedAt: existingUserRow.termsAcceptedAt || now,
                  privacyAcceptedAt: existingUserRow.privacyAcceptedAt || now,
                  consentVersion: CONSENT_POLICY_VERSION,
                  ...(existingUserRow.faceReferenceUrl && !existingUserRow.biometricConsentAt
                    ? {biometricConsentAt: now}
                    : {}),
                })
                .where(eq(users.id, existingUserRow.id))
                .returning())[0];
            } else {
              officerRow = (await tx
                .insert(users)
                .values({
                  name: newOfficerValues!.name,
                  email: newOfficerValues!.email,
                  recoveryEmail: newOfficerValues!.recoveryEmail,
                  phone: newOfficerValues!.phone,
                  nationalId: newOfficerValues!.nationalId,
                  nationalIdKind: newOfficerValues!.nationalIdKind,
                  nationalIdStatus: newOfficerValues!.nationalIdStatus,
                  nationalIdVerifiedAt:
                    newOfficerValues!.nationalIdStatus === 'verified' ? now : null,
                  nationalIdVerifiedMethod:
                    newOfficerValues!.nationalIdStatus === 'verified' ? 'auto_biometric' : null,
                  nationalIdCardUrl: newOfficerValues!.nationalIdCardUrl,
                  location: officeLocation,
                  passwordHash: newOfficerValues!.passwordHash,
                  passcodeHash: newOfficerValues!.passcodeHash,
                  faceReferenceUrl: newOfficerValues!.faceReferenceUrl,
                  faceCapturedAt: newOfficerValues!.faceReferenceUrl ? now : null,
                  role: 'department',
                  departmentId: insertedDept.id,
                  avatarColor: accentColor,
                  emailVerified: !requireOfficerEmailVerification,
                  emailNotifications: true,
                  pushNotifications: true,
                  termsAcceptedAt: now,
                  privacyAcceptedAt: now,
                  biometricConsentAt:
                    newOfficerValues!.faceReferenceUrl || newOfficerValues!.idVerifRecord
                      ? now
                      : null,
                  consentVersion: CONSENT_POLICY_VERSION,
                  createdAt: now,
                })
                .returning())[0];

              if (newOfficerValues!.preparedFace && newOfficerValues!.preparedFace.samples.length > 0) {
                for (const s of newOfficerValues!.preparedFace.samples) {
                  await tx.insert(userFaceReferences).values({
                    userId: officerRow.id,
                    angleKey: s.angleKey,
                    imageUrl: s.imageUrl,
                    embeddingJson: JSON.stringify(s.embedding),
                    yawDeg: s.yawDeg,
                    pitchDeg: s.pitchDeg,
                    rollDeg: s.rollDeg,
                    meanLuma: s.meanLuma,
                    createdAt: now,
                  });
                }
              }

              if (newOfficerValues!.idVerifRecord && savedOfficerIdDocUrls[0]) {
                const isPendingReview = newOfficerValues!.idVerifRecord.status === 'pending_review';
                await tx.insert(nationalIdVerifications).values({
                  userId: officerRow.id,
                  nationalIdNumber: newOfficerValues!.nationalId,
                  idKind: newOfficerValues!.nationalIdKind || 'national_id',
                  idCardImageUrl: savedOfficerIdDocUrls[0],
                  selfieSnapshotUrl: null,
                  status: newOfficerValues!.idVerifRecord.status,
                  decisionMode: newOfficerValues!.idVerifRecord.decisionMode,
                  matchConfidence: null,
                  idFaceDetected: newOfficerValues!.idVerifRecord.idFaceDetected,
                  livenessPassed: false,
                  summary: newOfficerValues!.idVerifRecord.summary,
                  consentAcceptedAt: now,
                  photoDeletedAt: null,
                  photoDeletionReason: null,
                  reviewedById: null,
                  reviewNote: '',
                  reviewedAt: null,
                  expiresAt: now,
                  createdAt: now,
                  completedAt: isPendingReview ? null : now,
                });
              }
            }

            return {createdDept: insertedDept, attachedOfficer: officerRow};
          });
          createdDept = txRes.createdDept;
          attachedOfficer = txRes.attachedOfficer;
          savedOfficerIdDocUrls = [];
        } catch (txErr) {
          deleteOldLogoFile(uploadedLogoUrl);
          if (newOfficerValues?.preparedFace?.urlsToRollback.length) {
            for (const u of newOfficerValues.preparedFace.urlsToRollback) {
              await deleteFaceFile(u).catch(() => {});
            }
          } else if (newOfficerValues?.faceReferenceUrl) {
            await deleteFaceFile(newOfficerValues.faceReferenceUrl);
          }
          if (savedOfficerIdDocUrls.length > 0) {
            await deleteIdDocFiles(savedOfficerIdDocUrls);
          }
          throw txErr;
        }

        broadcastDepartmentUpdated(createdDept.id);
        broadcastAdminAttentionUpdated('department_registered');
        void recordComplianceAudit({
          req,
          actorUserId: attachedOfficer.id,
          targetUserId: attachedOfficer.id,
          category: 'consent',
          action: 'department_registered',
          summary: `Department desk "${createdDept.name}" registered with Terms & Privacy Notice consent (${CONSENT_POLICY_VERSION})${requireOfficerEmailVerification ? ' (pending email verification)' : ''}.`,
        });

        const reviewers = await getStaffUsersByRight('canManageDepartments', attachedOfficer.id);
        if (reviewers.length > 0) {
          void sendPushToUsers(
            reviewers.map((r) => r.id),
            {
              title: `Department Approval Needed: ${createdDept.shortCode}`,
              body: `${createdDept.name} registered at ${officeLocation} and awaits your review.`,
              url: '/admin/departments',
              tag: 'admin-departments',
            },
          );
        }
        if (newOfficerValues?.idVerifRecord?.status === 'pending_review') {
          void getStaffUsersByRight('canManageUsers', attachedOfficer.id)
            .then((idReviewers) => {
              if (idReviewers.length === 0) return;
              return sendPushToUsers(
                idReviewers.map((r) => r.id),
                {
                  title: 'Officer ID Verification Needed',
                  body: `${attachedOfficer.name} (${createdDept.shortCode}) submitted a National ID for visual review.`,
                  url: '/admin/verifications',
                  tag: 'admin-verifications',
                },
              );
            })
            .catch(() => {});
        }
        for (const rev of reviewers) {
          if (rev.emailNotifications) {
            void sendEmailNotification({
              to: rev.email,
              subject: `[${branding.appName}] Department Approval Needed: ${createdDept.name}`,
              text: `A new department desk (${createdDept.name} / ${createdDept.shortCode}) registered at ${officeLocation} and awaits your approval in the Admin Console.`,
              html: `<p>Hello <strong>${escapeHtml(rev.name)}</strong>,</p><p><strong>${escapeHtml(createdDept.name)} (${escapeHtml(createdDept.shortCode)})</strong> registered as a department desk and requires approval or denial in the Admin Console.</p>`,
            });
          }
        }

        if (usedCurrentSession && currentReqToken) {
          await revokeAccessToken(currentReqToken);
          clearSessionCookie(res);
        }

        if (requireOfficerEmailVerification) {
          await sendSignupVerificationChallenge(res, {
            userRow: attachedOfficer,
            branding,
            pendingApproval: true,
            department: createdDept,
            statusCode: 201,
          });
          return;
        }

        const generatedRecoveryCodes = existingUserRow
          ? undefined
          : await generateRecoveryCodesForUser(attachedOfficer.id, 6);

        void sendEmailNotification({
          to: attachedOfficer.email,
          subject: `Department Registration Pending Approval: ${createdDept.name}`,
          text: `Hello ${attachedOfficer.name}, your registration for ${createdDept.name} (${createdDept.shortCode}) has been received and is pending approval by the Huduma Centre Administrator or Manager.`,
          html: `<p>Hello <strong>${escapeHtml(attachedOfficer.name)}</strong>,</p><p>Your registration for <strong>${escapeHtml(createdDept.name)} (${escapeHtml(createdDept.shortCode)})</strong> has been submitted at <strong>${escapeHtml(officeLocation)}</strong>. An Administrator or Manager will review and approve it before your room goes live.</p>`,
        });

        res.status(201).json({
          pendingApproval: true,
          message: `${createdDept.name} registration submitted. It will go live once approved by the centre Administrator or Manager.`,
          user: await serializeUser(attachedOfficer),
          department: createdDept,
          ...(generatedRecoveryCodes ? {recoveryCodes: generatedRecoveryCodes} : {}),
        });
      } catch (err) {
        if (req.file) {
          deleteOldLogoFile(`/api/logos/${encodeURIComponent(req.file.filename)}`);
        }
        console.error('Department registration failed:', err);
        res.status(500).json({error: 'Department registration failed.'});
      }
    },
  );

  // Login (Password — accepts email, phone number, or National ID)
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const {identifier, email, password, acceptedTerms, deviceId} = req.body as {
        identifier?: string;
        email?: string;
        password?: string;
        acceptedTerms?: boolean;
        deviceId?: string;
      };
      if (!isAcceptedTerms(acceptedTerms)) {
        res.status(400).json({error: 'You must accept the Terms & Conditions to sign in.'});
        return;
      }
      const rawIdentifier = (identifier || email || '').trim();
      if (!rawIdentifier || !password) {
        res.status(400).json({error: 'Email, phone number, or ID number and password are required.'});
        return;
      }

      const userRow = await findUserByIdentifier(rawIdentifier);
      const valid = await verifyPassword(password, userRow ? userRow.passwordHash : DUMMY_PASSWORD_HASH);
      if (!userRow || !valid) {
        if (userRow && !userRow.isBlocked) {
          await recordFailedLoginAttempt(userRow);
        }
        res.status(401).json({error: 'Invalid credentials.'});
        return;
      }

      if (userRow.isBlocked) {
        res.status(403).json({
          error: 'Your account has been blocked by the centre administrator.',
        });
        return;
      }

      if (isUserAccountLocked(userRow)) {
        await sendAccountLockedResponse(res, userRow);
        return;
      }

      if (!userRow.emailVerified) {
        await sendSignupVerificationChallenge(res, {
          userRow,
          branding: await getBrandingPayload(),
          statusCode: 403,
        });
        return;
      }

      if (!await isDepartmentApprovedForUser(userRow)) {
        res.status(403).json({
          error:
            'Your department desk registration is pending approval by the centre administrator or manager.',
        });
        return;
      }

      if (userRow.face2faEnabled && userRow.faceReferenceUrl) {
        const device = extractDeviceMetadata(req, deviceId);
        const challengeToken = createFaceTwoFactorToken({
          purpose: 'login_face_2fa',
          uid: userRow.id,
          authMethod: 'password',
          deviceId: device.deviceId,
        });
        res.status(409).json({
          error:
            'Two-factor face verification is enabled on this account. Verify your face to complete sign-in.',
          requiresFace2fa: true,
          challengeToken,
          context: 'login',
          authMethod: 'password',
        });
        return;
      }

      if (userRow.email2faEnabled) {
        const device = extractDeviceMetadata(req, deviceId);
        await sendEmailTwoFactorChallenge(res, {
          userRow,
          context: 'login',
          authMethod: 'password',
          deviceId: device.deviceId,
        });
        return;
      }

      await completeLoginWithSingleDeviceCheck({
        req,
        res,
        userRow,
        authMethod: 'password',
        explicitDeviceId: deviceId,
      });
    } catch (err) {
      console.error('Login failed:', err);
      res.status(500).json({error: 'Login failed.'});
    }
  });

  // Quick-Login Passcode Authentication for All User Roles (Email, Phone, or National ID + Passcode)
  app.post('/api/auth/login-passcode', async (req: Request, res: Response) => {
    try {
      const {identifier, passcode, acceptedTerms, deviceId} = req.body as {
        identifier?: string;
        passcode?: string;
        acceptedTerms?: boolean;
        deviceId?: string;
      };
      if (!isAcceptedTerms(acceptedTerms)) {
        res.status(400).json({error: 'You must accept the Terms & Conditions to sign in.'});
        return;
      }
      const rawIdentifier = (identifier || '').trim();
      const rawPasscode = (passcode || '').trim();

      if (!rawIdentifier || !rawPasscode) {
        res.status(400).json({
          error: 'Enter your email, phone number, or National ID along with your passcode.',
        });
        return;
      }

      const throttleKey = `${req.ip || 'unknown'}:${rawIdentifier.toLowerCase()}`;
      const waitMs = getPasscodeThrottleRemainingMs(throttleKey);
      if (waitMs > 0) {
        const waitMinutes = Math.max(1, Math.ceil(waitMs / 60000));
        res.status(429).json({
          error: `Too many failed passcode attempts. Try again in ${waitMinutes} minute${waitMinutes === 1 ? '' : 's'} or sign in with your password.`,
        });
        return;
      }

      const userRow = await findUserByIdentifier(rawIdentifier);
      const hashMatched = await verifyPassword(rawPasscode, userRow?.passcodeHash || DUMMY_PASSWORD_HASH);
      const valid = Boolean(userRow && userRow.passcodeHash && hashMatched);

      if (!valid || !userRow) {
        recordPasscodeFailure(throttleKey);
        if (userRow && !userRow.isBlocked) {
          await recordFailedLoginAttempt(userRow);
        }
        res.status(401).json({error: 'Invalid account credentials.'});
        return;
      }

      if (userRow.isBlocked) {
        res.status(403).json({
          error: 'Your account has been blocked by the centre administrator.',
        });
        return;
      }

      if (isUserAccountLocked(userRow)) {
        await sendAccountLockedResponse(res, userRow);
        return;
      }

      clearPasscodeFailures(throttleKey);

      if (!userRow.emailVerified) {
        await sendSignupVerificationChallenge(res, {
          userRow,
          branding: await getBrandingPayload(),
          statusCode: 403,
        });
        return;
      }

      if (!await isDepartmentApprovedForUser(userRow)) {
        res.status(403).json({
          error:
            'Your department desk registration is pending approval by the centre administrator or manager.',
        });
        return;
      }

      if (userRow.face2faEnabled && userRow.faceReferenceUrl) {
        const device = extractDeviceMetadata(req, deviceId);
        const challengeToken = createFaceTwoFactorToken({
          purpose: 'login_face_2fa',
          uid: userRow.id,
          authMethod: 'passcode',
          deviceId: device.deviceId,
        });
        res.status(409).json({
          error:
            'Two-factor face verification is enabled on this account. Verify your face to complete sign-in.',
          requiresFace2fa: true,
          challengeToken,
          context: 'login',
          authMethod: 'passcode',
        });
        return;
      }

      if (userRow.email2faEnabled) {
        const device = extractDeviceMetadata(req, deviceId);
        await sendEmailTwoFactorChallenge(res, {
          userRow,
          context: 'login',
          authMethod: 'passcode',
          deviceId: device.deviceId,
        });
        return;
      }

      await completeLoginWithSingleDeviceCheck({
        req,
        res,
        userRow,
        authMethod: 'passcode',
        explicitDeviceId: deviceId,
      });
    } catch (err) {
      console.error('Passcode login failed:', err);
      res.status(500).json({error: 'Passcode login failed.'});
    }
  });

  // Pre-check whether live face authentication is available without leaking account existence/status
  app.post('/api/auth/face-check', async (req: Request, res: Response) => {
    try {
      const {identifier, purpose} = (req.body || {}) as {
        identifier?: string;
        purpose?: 'login' | 'unlock' | 'recovery';
      };
      const checkPurpose: 'login' | 'unlock' | 'recovery' =
        purpose === 'unlock' || purpose === 'recovery' ? purpose : 'login';

      if (!await getFaceAuthEnabled()) {
        res.status(403).json({
          error:
            checkPurpose === 'unlock'
              ? 'Face verification unlocking is currently disabled by the centre administrator.'
              : checkPurpose === 'recovery'
                ? 'Face account recovery is currently disabled by the centre administrator.'
                : 'Face verification login is currently disabled by the centre administrator.',
        });
        return;
      }

      const rawIdentifier = (identifier || '').trim();
      if (!rawIdentifier) {
        res.status(400).json({
          error: 'Enter your email, phone number, or National ID first.',
        });
        return;
      }

      res.json({eligible: true});
    } catch (err) {
      console.error('Face eligibility check failed:', err);
      res.status(500).json({error: 'Unable to check face verification status.'});
    }
  });

  // Live Face Verification Sign-In (when admin enables face auth & user enrolled a face reference)
  app.post('/api/auth/login-face', async (req: Request, res: Response) => {
    try {
      if (!await getFaceAuthEnabled()) {
        res.status(403).json({
          error: 'Face verification login is currently disabled by the centre administrator.',
        });
        return;
      }
      const {identifier, imageDataUrl, acceptedTerms, source, deviceId} = req.body as {
        identifier?: string;
        imageDataUrl?: string;
        acceptedTerms?: boolean;
        source?: 'camera' | 'upload';
        deviceId?: string;
      };
      if (!isAcceptedTerms(acceptedTerms)) {
        res.status(400).json({error: 'You must accept the Terms & Conditions to sign in.'});
        return;
      }
      if (source === 'upload') {
        res.status(400).json({
          error: 'Live camera capture is required. Uploaded portrait photos are not accepted.',
        });
        return;
      }
      const rawIdentifier = (identifier || '').trim();
      if (!rawIdentifier || !imageDataUrl) {
        res.status(400).json({
          error: 'Enter your email, phone number, or National ID and capture your face.',
        });
        return;
      }

      let saved: Awaited<ReturnType<typeof storeFaceSnapshotDataUrl>>;
      try {
        saved = await storeFaceSnapshotDataUrl(imageDataUrl, {
          source: 'camera',
          targetPose: 'flexible',
        });
      } catch (faceErr) {
        const statusCode = faceErr instanceof FaceVerificationError ? faceErr.statusCode : 400;
        res.status(statusCode).json({
          error: faceErr instanceof Error ? faceErr.message : 'Invalid live face capture.',
        });
        return;
      }

      const userRow = await findUserByIdentifier(rawIdentifier);
      if (!userRow || !userRow.faceReferenceUrl) {
        await deleteFaceFile(saved.url);
        res.status(401).json({
          error: 'Face verification could not be matched to an active enrolled account.',
        });
        return;
      }

      let assessment: Awaited<ReturnType<typeof verifyLiveFaceAgainstReference>>;
      try {
        assessment = await verifyLiveFaceAgainstReference({
          referenceUrl: userRow.faceReferenceUrl,
          referenceEmbeddings: await loadUserFaceEmbeddings(userRow.id),
          liveBuffer: saved.buffer,
          liveMimeType: saved.mimeType,
          mode: 'auto',
          preAnalyzedLive: saved.analyzed,
        });
      } catch (verifyErr) {
        await deleteFaceFile(saved.url);
        const statusCode = verifyErr instanceof FaceVerificationError ? verifyErr.statusCode : 502;
        res.status(statusCode).json({
          error: verifyErr instanceof Error ? verifyErr.message : 'Face verification check failed.',
        });
        return;
      }

      const now = new Date().toISOString();
      await db.insert(faceVerifications).values({
        userId: userRow.id,
        purpose: 'face_login',
        channelId: null,
        requestedById: null,
        snapshotUrl: saved.url,
        status: assessment.status,
        confidence: assessment.confidence,
        method: assessment.method,
        summary: assessment.summary,
        reviewedAt: assessment.status === 'verified' ? now : null,
        reviewNote:
          assessment.status === 'verified'
            ? 'Verified for face sign-in'
            : 'Denied on face sign-in',
        completedAt: now,
        createdAt: now,
      });
      void emitUserFaceVerificationUpdated(userRow.id);

      if (assessment.status !== 'verified') {
        if (!userRow.isBlocked) {
          await recordFailedLoginAttempt(userRow);
        }
        res.status(401).json({
          error:
            (assessment.summary && stripBiometricPercentageText(assessment.summary)) ||
            'Face verification did not match your enrolled reference.',
        });
        return;
      }

      if (userRow.isBlocked) {
        res.status(403).json({
          error: 'Your account has been blocked by the centre administrator.',
        });
        return;
      }
      if (isUserAccountLocked(userRow)) {
        await sendAccountLockedResponse(res, userRow);
        return;
      }
      if (!userRow.emailVerified) {
        await sendSignupVerificationChallenge(res, {
          userRow,
          branding: await getBrandingPayload(),
          statusCode: 403,
        });
        return;
      }
      if (!await isDepartmentApprovedForUser(userRow)) {
        res.status(403).json({
          error:
            'Your department desk registration is pending approval by the centre administrator or manager.',
        });
        return;
      }

      await completeLoginWithSingleDeviceCheck({
        req,
        res,
        userRow,
        authMethod: 'face',
        faceVerified: true,
        explicitDeviceId: deviceId,
      });
    } catch (err) {
      console.error('Face sign-in failed:', err);
      res.status(500).json({error: 'Face sign-in failed.'});
    }
  });

  // Two-Factor Face Verification Challenge during Password/Passcode Sign-In
  app.post('/api/auth/verify-face-2fa', async (req: Request, res: Response) => {
    try {
      const {challengeToken, imageDataUrl, source, deviceId} = (req.body || {}) as {
        challengeToken?: string;
        imageDataUrl?: string;
        source?: 'camera' | 'upload';
        deviceId?: string;
      };

      if (source === 'upload') {
        res.status(400).json({
          error: 'Live camera capture is required. Uploaded portrait photos are not accepted.',
        });
        return;
      }

      const rawChallenge = (challengeToken || '').trim();
      const challenge = verifyFaceTwoFactorToken(rawChallenge, 'login_face_2fa');
      if (!challenge) {
        res.status(401).json({
          error: 'Two-factor face verification challenge expired. Please sign in again.',
        });
        return;
      }
      if (isFaceTwoFactorChallengeConsumed(challenge.jti)) {
        res.status(401).json({
          error: 'This verification challenge has already been used. Please sign in again.',
        });
        return;
      }
      if (isFaceTwoFactorChallengeBlocked(rawChallenge)) {
        res.status(429).json({
          error: 'Too many failed two-factor verification attempts. Start a fresh sign-in.',
        });
        return;
      }

      const device = extractDeviceMetadata(req, deviceId || challenge.deviceId);
      if (device.deviceId !== challenge.deviceId) {
        res.status(403).json({
          error: 'Two-factor verification must be completed on the same browser where sign-in started.',
        });
        return;
      }

      const userRow = (await db.select().from(users).where(eq(users.id, challenge.uid)))[0];
      if (!userRow || userRow.isBlocked) {
        res.status(403).json({error: 'Account unavailable or blocked.'});
        return;
      }
      if (isUserAccountLocked(userRow)) {
        await sendAccountLockedResponse(res, userRow);
        return;
      }
      if (!await isDepartmentApprovedForUser(userRow)) {
        res.status(403).json({
          error: 'Your department desk registration is pending approval by the administrator.',
        });
        return;
      }
      if (!userRow.faceReferenceUrl) {
        res.status(400).json({
          error: 'No face reference is enrolled on this account.',
        });
        return;
      }

      let saved: Awaited<ReturnType<typeof storeFaceSnapshotDataUrl>>;
      try {
        saved = await storeFaceSnapshotDataUrl(imageDataUrl, {
          source: 'camera',
          targetPose: 'flexible',
        });
      } catch (faceErr) {
        const statusCode = faceErr instanceof FaceVerificationError ? faceErr.statusCode : 400;
        res.status(statusCode).json({
          error: faceErr instanceof Error ? faceErr.message : 'Invalid live face capture.',
        });
        return;
      }

      let assessment: Awaited<ReturnType<typeof verifyLiveFaceAgainstReference>>;
      try {
        assessment = await verifyLiveFaceAgainstReference({
          referenceUrl: userRow.faceReferenceUrl,
          referenceEmbeddings: await loadUserFaceEmbeddings(userRow.id),
          liveBuffer: saved.buffer,
          liveMimeType: saved.mimeType,
          mode: 'auto',
          preAnalyzedLive: saved.analyzed,
        });
      } catch (verifyErr) {
        await deleteFaceFile(saved.url);
        const statusCode = verifyErr instanceof FaceVerificationError ? verifyErr.statusCode : 502;
        res.status(statusCode).json({
          error: verifyErr instanceof Error ? verifyErr.message : 'Face verification check failed.',
        });
        return;
      }

      const now = new Date().toISOString();
      await db.insert(faceVerifications).values({
        userId: userRow.id,
        purpose: 'face_2fa_login',
        channelId: null,
        requestedById: null,
        snapshotUrl: saved.url,
        status: assessment.status,
        confidence: assessment.confidence,
        method: assessment.method,
        summary: assessment.summary,
        reviewedAt: assessment.status === 'verified' ? now : null,
        reviewNote:
          assessment.status === 'verified'
            ? 'Verified for two-factor sign-in'
            : 'Denied on two-factor sign-in',
        completedAt: now,
        createdAt: now,
      });
      void emitUserFaceVerificationUpdated(userRow.id);

      if (assessment.status !== 'verified') {
        recordFaceTwoFactorChallengeFailure(rawChallenge);
        const failRes = await recordFailedLoginAttempt(userRow);
        if (failRes.lockedNow) {
          const lockedRow = (await db.select().from(users).where(eq(users.id, userRow.id)))[0] ?? userRow;
          await sendAccountLockedResponse(res, lockedRow);
          return;
        }
        res.status(401).json({
          error:
            (assessment.summary && stripBiometricPercentageText(assessment.summary)) ||
            'Two-factor face verification did not match your enrolled reference.',
        });
        return;
      }

      consumeFaceTwoFactorChallenge(challenge.jti, challenge.exp);
      void recordComplianceAudit({
        req,
        actorUserId: userRow.id,
        targetUserId: userRow.id,
        category: 'security',
        action: 'face_2fa_login_verified',
        summary: `Completed two-factor face verification after ${challenge.authMethod || 'password'} login.`,
      });

      await completeLoginWithSingleDeviceCheck({
        req,
        res,
        userRow,
        authMethod: challenge.authMethod || 'password',
        faceVerified: true,
        explicitDeviceId: device.deviceId,
      });
    } catch (err) {
      console.error('Two-factor face login verification failed:', err);
      res.status(500).json({error: 'Two-factor face verification failed.'});
    }
  });

  // Verify Sign-up Email Address via 6-digit OTP
  app.post('/api/auth/verify-email', async (req: Request, res: Response) => {
    try {
      const {verificationToken, code, deviceId} = (req.body || {}) as {
        verificationToken?: string;
        code?: string;
        deviceId?: string;
      };
      const rawToken = (verificationToken || '').trim();
      const rawCode = (code || '').trim();
      if (!rawToken || !rawCode) {
        res.status(400).json({
          error: 'Verification session and 6-digit code are required.',
        });
        return;
      }

      const otpCheck = await verifyAndConsumeEmailOtpCode({
        challengeToken: rawToken,
        expectedPurpose: 'signup_verify',
        code: rawCode,
      });
      if (!otpCheck.ok) {
        if (otpCheck.reason === 'max_attempts') {
          res.status(429).json({
            error: 'Too many invalid attempts. Request a new verification code below.',
          });
          return;
        }
        if (otpCheck.reason === 'expired' || otpCheck.reason === 'used' || otpCheck.reason === 'invalid_token') {
          res.status(401).json({
            error: 'Verification code expired or invalid. Click "Resend code" to get a fresh one.',
          });
          return;
        }
        res.status(401).json({
          error: `Invalid verification code${typeof otpCheck.attemptsRemaining === 'number' ? ` (${otpCheck.attemptsRemaining} attempt${otpCheck.attemptsRemaining === 1 ? '' : 's'} remaining)` : ''}.`,
        });
        return;
      }

      const existingRow = (await db.select().from(users).where(eq(users.id, otpCheck.userId)))[0];
      if (!existingRow || existingRow.isBlocked) {
        res.status(403).json({error: 'Account unavailable or blocked.'});
        return;
      }
      if (isUserAccountLocked(existingRow)) {
        await sendAccountLockedResponse(res, existingRow);
        return;
      }

      const wasUnverified = !existingRow.emailVerified;
      const freshRow = wasUnverified
        ? (
            await db
              .update(users)
              .set({emailVerified: true})
              .where(eq(users.id, existingRow.id))
              .returning()
          )[0] ?? existingRow
        : existingRow;
      invalidateAuthUserCache(freshRow.id);

      const existingCodeCount =
        (
          await db
            .select({count: sql<number>`cast(count(*) as integer)`})
            .from(recoveryCodes)
            .where(eq(recoveryCodes.userId, freshRow.id))
        )[0]?.count || 0;
      const generatedRecoveryCodes =
        existingCodeCount === 0 ? await generateRecoveryCodesForUser(freshRow.id, 6) : undefined;

      const branding = await getBrandingPayload();
      void recordComplianceAudit({
        req,
        actorUserId: freshRow.id,
        targetUserId: freshRow.id,
        category: 'security',
        action: 'signup_email_verified',
        summary: `Verified account email address (${freshRow.email}).`,
      });

      if (!(await isDepartmentApprovedForUser(freshRow))) {
        let deptRow: typeof departments.$inferSelect | undefined;
        if (freshRow.departmentId) {
          deptRow = (
            await db
              .select()
              .from(departments)
              .where(eq(departments.id, freshRow.departmentId))
              .limit(1)
          )[0];
        }
        if (wasUnverified && deptRow) {
          void sendEmailNotification({
            to: freshRow.email,
            subject: `Department Registration Pending Approval: ${deptRow.name}`,
            text: `Hello ${freshRow.name}, your email is verified and your registration for ${deptRow.name} (${deptRow.shortCode}) is pending approval by the Huduma Centre Administrator or Manager.`,
            html: `<p>Hello <strong>${escapeHtml(freshRow.name)}</strong>,</p><p>Your email address is verified. Your registration for <strong>${escapeHtml(deptRow.name)} (${escapeHtml(deptRow.shortCode)})</strong> is pending review by an Administrator or Manager before your room goes live.</p>`,
          });
        }
        res.json({
          ok: true,
          verified: true,
          pendingApproval: true,
          message:
            'Email verified! Your department desk registration is awaiting approval by the centre Administrator or Manager.',
          user: await serializeUser(freshRow),
          ...(deptRow ? {department: deptRow} : {}),
          ...(generatedRecoveryCodes ? {recoveryCodes: generatedRecoveryCodes} : {}),
        });
        return;
      }

      if (wasUnverified && freshRow.role === 'citizen') {
        void sendEmailNotification({
          to: freshRow.email,
          subject: `Welcome to ${branding.appName}`,
          text: `Hello ${freshRow.name}, your email is verified and your citizen account is active on ${branding.appName}.`,
          html: `<p>Hello <strong>${escapeHtml(freshRow.name)}</strong>,</p><p>Your email address is verified and your citizen account is now active on <strong>${escapeHtml(branding.appName)}</strong>. Join #general or select any registered department room to begin a private inquiry.</p>`,
        });
      }

      await completeLoginWithSingleDeviceCheck({
        req,
        res,
        userRow: freshRow,
        authMethod: 'password',
        explicitDeviceId: deviceId,
        extraPayload: {
          ok: true,
          verified: true,
          ...(generatedRecoveryCodes ? {recoveryCodes: generatedRecoveryCodes} : {}),
        },
      });
    } catch (err) {
      console.error('Signup email verification failed:', err);
      res.status(500).json({error: 'Failed to verify email code.'});
    }
  });

  // Resend Sign-up Email Verification Code
  app.post('/api/auth/verify-email/resend', async (req: Request, res: Response) => {
    try {
      const {verificationToken, identifier} = (req.body || {}) as {
        verificationToken?: string;
        identifier?: string;
      };
      if (!(await isEmailConfigured())) {
        res.status(503).json({error: 'Email verification is currently unavailable.'});
        return;
      }

      let userRow: typeof users.$inferSelect | null = null;
      let hasValidToken = false;
      const rawToken = (verificationToken || '').trim();
      if (rawToken) {
        const parsed = verifySignedEmailOtpChallengeToken(rawToken, 'signup_verify');
        if (parsed) {
          hasValidToken = true;
          userRow = (await db.select().from(users).where(eq(users.id, parsed.uid)))[0] ?? null;
        }
      }
      if (!userRow && typeof identifier === 'string' && identifier.trim()) {
        userRow = await findUserByIdentifier(identifier.trim());
      }

      const neutralResendResponse = {
        ok: true,
        message: 'If a pending unverified account matches those details, a new verification code has been sent.',
      };

      if (!userRow || userRow.isBlocked) {
        if (!hasValidToken) {
          res.json(neutralResendResponse);
          return;
        }
        res.status(400).json({
          error: 'Could not locate an unverified pending account. Try registering or signing in again.',
        });
        return;
      }
      if (userRow.emailVerified) {
        if (!hasValidToken) {
          res.json(neutralResendResponse);
          return;
        }
        res.status(400).json({error: 'This email address is already verified. You can sign in now.'});
        return;
      }

      const waitSeconds = await getEmailOtpResendCooldownRemaining(userRow.id, 'signup_verify', 45);
      if (waitSeconds > 0) {
        if (!hasValidToken) {
          res.json(neutralResendResponse);
          return;
        }
        res.status(429).json({
          error: `Please wait ${waitSeconds}s before requesting another verification code.`,
          retryAfterSeconds: waitSeconds,
        });
        return;
      }

      const branding = await getBrandingPayload();
      const challenge = await createEmailOtpChallenge({
        userId: userRow.id,
        purpose: 'signup_verify',
        ttlSeconds: 900,
      });

      await sendEmailNotification({
        to: userRow.email,
        subject: `[${branding.appName}] Your new email verification code`,
        text: `Hello ${userRow.name}, your new email verification code for ${branding.appName} is ${challenge.code}. It expires in 15 minutes.`,
        html: buildOtpVerificationEmailHtml({
          branding,
          badgeLabel: 'Email verification',
          badgeTone: 'amber',
          title: 'Your new verification code',
          recipientName: userRow.name,
          introText: `Use this fresh 6-digit verification code to confirm your email address on ${branding.appName}. Any earlier verification code has been replaced.`,
          code: challenge.code,
          expiresInMinutes: 15,
          detailRows: [{label: 'Account email', value: userRow.email}],
          securityNote:
            'If you did not request a new verification code, you can safely ignore this email.',
        }),
      });

      if (!hasValidToken) {
        res.json(neutralResendResponse);
        return;
      }

      res.json({
        ok: true,
        verificationToken: challenge.challengeToken,
        emailMasked: maskEmailAddress(userRow.email),
        expiresAt: challenge.expiresAt,
        resendCooldownSeconds: 45,
      });
    } catch (err) {
      console.error('Resend verification email failed:', err);
      res.status(500).json({error: 'Failed to resend verification email.'});
    }
  });

  // Two-Factor Email OTP Verification Challenge during Password/Passcode Sign-In
  app.post('/api/auth/verify-email-2fa', async (req: Request, res: Response) => {
    try {
      const {challengeToken, code, recoveryCode, deviceId} = (req.body || {}) as {
        challengeToken?: string;
        code?: string;
        recoveryCode?: string;
        deviceId?: string;
      };
      const rawChallenge = (challengeToken || '').trim();
      const rawCode = (code || '').trim();
      const rawRecovery = (recoveryCode || '').trim().toUpperCase();

      if (!rawChallenge || (!rawCode && !rawRecovery)) {
        res.status(400).json({
          error: 'Enter the 6-digit verification code from your email (or a backup recovery code).',
        });
        return;
      }

      const parsedToken = verifySignedEmailOtpChallengeToken(rawChallenge, 'login_email_2fa');
      if (!parsedToken) {
        res.status(401).json({
          error: 'Two-factor email verification challenge expired. Please sign in again.',
        });
        return;
      }

      const device = extractDeviceMetadata(req, deviceId || parsedToken.deviceId);
      if (device.deviceId !== parsedToken.deviceId) {
        res.status(403).json({
          error: 'Two-factor verification must be completed on the same browser where sign-in started.',
        });
        return;
      }

      let verifiedMethodLabel: 'otp' | 'recovery_code' = 'otp';
      if (rawRecovery) {
        const consumed = await consumeEmailOtpChallengeForRecovery({
          challengeToken: rawChallenge,
          expectedPurpose: 'login_email_2fa',
        });
        if (!consumed.ok) {
          res.status(401).json({
            error: 'Two-factor verification challenge expired or already used. Please sign in again.',
          });
          return;
        }
        const okRecovery = await verifyAndConsumeRecoveryCode(consumed.userId, rawRecovery);
        if (!okRecovery) {
          res.status(401).json({error: 'Invalid or already used backup recovery code.'});
          return;
        }
        verifiedMethodLabel = 'recovery_code';
      } else {
        const otpCheck = await verifyAndConsumeEmailOtpCode({
          challengeToken: rawChallenge,
          expectedPurpose: 'login_email_2fa',
          code: rawCode,
        });
        if (!otpCheck.ok) {
          if (otpCheck.reason === 'max_attempts') {
            res.status(429).json({
              error: 'Too many invalid codes entered. Please sign in again to receive a fresh code.',
            });
            return;
          }
          if (otpCheck.reason === 'expired' || otpCheck.reason === 'used' || otpCheck.reason === 'invalid_token') {
            res.status(401).json({
              error: 'Two-factor email code expired or already used. Request a new code or sign in again.',
            });
            return;
          }
          res.status(401).json({
            error: `Invalid verification code${typeof otpCheck.attemptsRemaining === 'number' ? ` (${otpCheck.attemptsRemaining} attempt${otpCheck.attemptsRemaining === 1 ? '' : 's'} remaining)` : ''}.`,
          });
          return;
        }
      }

      const userRow = (await db.select().from(users).where(eq(users.id, parsedToken.uid)))[0];
      if (!userRow || userRow.isBlocked) {
        res.status(403).json({error: 'Account unavailable or blocked.'});
        return;
      }
      if (isUserAccountLocked(userRow)) {
        await sendAccountLockedResponse(res, userRow);
        return;
      }
      if (!await isDepartmentApprovedForUser(userRow)) {
        res.status(403).json({
          error: 'Your department desk registration is pending approval by the administrator.',
        });
        return;
      }

      void recordComplianceAudit({
        req,
        actorUserId: userRow.id,
        targetUserId: userRow.id,
        category: 'security',
        action: 'email_2fa_login_verified',
        summary: `Completed two-factor email verification (${verifiedMethodLabel}) after ${parsedToken.authMethod || 'password'} login.`,
      });

      await completeLoginWithSingleDeviceCheck({
        req,
        res,
        userRow,
        authMethod: parsedToken.authMethod || 'password',
        explicitDeviceId: device.deviceId,
      });
    } catch (err) {
      console.error('Two-factor email login verification failed:', err);
      res.status(500).json({error: 'Two-factor email verification failed.'});
    }
  });

  // Resend Two-Factor Email OTP code for Sign-In or Department Account Linking
  app.post('/api/auth/verify-email-2fa/resend', async (req: Request, res: Response) => {
    try {
      const {challengeToken} = (req.body || {}) as {challengeToken?: string};
      const rawChallenge = (challengeToken || '').trim();
      if (!rawChallenge) {
        res.status(400).json({error: 'Verification challenge token is required.'});
        return;
      }
      if (!(await isEmailConfigured())) {
        res.status(503).json({error: 'Email verification is currently unavailable.'});
        return;
      }

      const parsed = verifySignedEmailOtpChallengeToken(rawChallenge);
      if (!parsed || (parsed.purpose !== 'login_email_2fa' && parsed.purpose !== 'dept_link_email_2fa')) {
        res.status(401).json({
          error: 'Two-factor verification session expired. Please sign in again.',
        });
        return;
      }

      const userRow = (await db.select().from(users).where(eq(users.id, parsed.uid)))[0];
      if (!userRow || userRow.isBlocked || !userRow.email2faEnabled) {
        res.status(403).json({error: 'Account unavailable for email OTP verification.'});
        return;
      }
      if (isUserAccountLocked(userRow)) {
        await sendAccountLockedResponse(res, userRow);
        return;
      }

      const waitSeconds = await getEmailOtpResendCooldownRemaining(userRow.id, parsed.purpose, 45);
      if (waitSeconds > 0) {
        res.status(429).json({
          error: `Please wait ${waitSeconds}s before requesting another code.`,
          retryAfterSeconds: waitSeconds,
        });
        return;
      }

      const branding = await getBrandingPayload();
      const challenge = await createEmailOtpChallenge({
        userId: userRow.id,
        purpose: parsed.purpose,
        authMethod: parsed.authMethod,
        deviceId: parsed.deviceId,
        ttlSeconds: 600,
      });

      await sendEmailNotification({
        to: userRow.email,
        subject: `[${branding.appName}] Your two-factor sign-in code`,
        text: `Hello ${userRow.name}, your new two-factor verification code for ${branding.appName} is ${challenge.code}. It expires in 10 minutes.`,
        html: buildOtpVerificationEmailHtml({
          branding,
          badgeLabel: 'Two-factor email OTP',
          badgeTone: 'red',
          title: 'Your new two-factor code',
          recipientName: userRow.name,
          introText: `Use this fresh 6-digit verification code to complete your ${parsed.purpose === 'dept_link_email_2fa' ? 'department account verification' : 'sign-in'} on ${branding.appName}.`,
          code: challenge.code,
          expiresInMinutes: 10,
          securityNote:
            'If you did not request a new sign-in code, secure your account and change your password immediately.',
        }),
      });

      res.json({
        ok: true,
        challengeToken: challenge.challengeToken,
        emailMasked: maskEmailAddress(userRow.email),
        expiresAt: challenge.expiresAt,
        resendCooldownSeconds: 45,
      });
    } catch (err) {
      console.error('Resend 2FA email OTP failed:', err);
      res.status(500).json({error: 'Failed to resend two-factor verification email.'});
    }
  });

  // Single-Device Challenge: Dispatch 6-digit email verification code to link a new/second device
  app.post('/api/auth/verify-device/email-code', async (req: Request, res: Response) => {
    try {
      const {challengeToken} = (req.body || {}) as {challengeToken?: string};
      const challenge = verifyDeviceChallengeToken(challengeToken || '');
      if (!challenge) {
        res.status(401).json({error: 'Device verification challenge expired. Please sign in again.'});
        return;
      }
      if (!await isEmailConfigured()) {
        res.status(503).json({error: 'Email verification is currently unavailable.'});
        return;
      }

      const userRow = (await db.select().from(users).where(eq(users.id, challenge.uid)))[0];
      if (!userRow || userRow.isBlocked || isUserAccountLocked(userRow)) {
        res.status(403).json({error: 'Account cannot verify a new device right now.'});
        return;
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
      const verifyCode = String(crypto.randomInt(100000, 999999));
      await db.insert(passwordResetTokens).values({
        userId: userRow.id,
        tokenHash: hashResetToken(`dvc:${challenge.deviceId}:${verifyCode}`),
        expiresAt,
        usedAt: null,
        createdAt: now.toISOString(),
      });

      const device = extractDeviceMetadata(req, challenge.deviceId);
      const branding = await getBrandingPayload();
      void sendEmailNotification({
        to: userRow.recoveryEmail || userRow.email,
        subject: `${branding.appName}: Verify New Device Sign-In`,
        text: `Hello ${userRow.name}, your 6-digit device verification code for ${device.deviceName} is ${verifyCode}. It expires in 10 minutes.`,
        html: buildOtpVerificationEmailHtml({
          branding,
          badgeLabel: 'Single-device protection',
          badgeTone: 'amber',
          title: 'Verify & link this device',
          recipientName: userRow.name,
          introText: `Enter this 6-digit code to approve signing in on a new browser or device and disconnect any previous active session on ${branding.appName}.`,
          code: verifyCode,
          expiresInMinutes: 10,
          detailRows: [
            {label: 'Device', value: device.deviceName},
            ...(device.ipAddress ? [{label: 'IP address', value: device.ipAddress}] : []),
          ],
          securityNote:
            'If you did not try to link a new device, do not share this code and reset your password immediately.',
        }),
      });

      res.json({
        ok: true,
        message: 'A 6-digit device verification code has been sent to your recovery email.',
      });
    } catch (err) {
      console.error('Device verification email failed:', err);
      res.status(500).json({error: 'Unable to send device verification code.'});
    }
  });

  // Single-Device Challenge: Complete verification and link new device (revoking previous active session)
  app.post('/api/auth/verify-device', async (req: Request, res: Response) => {
    try {
      const {
        challengeToken,
        method,
        imageDataUrl,
        source,
        password,
        passcode,
        recoveryCode,
        emailCode,
        deviceId,
      } = (req.body || {}) as {
        challengeToken?: string;
        method?: 'face' | 'face_confirm' | 'password' | 'passcode' | 'recovery_code' | 'email_code';
        imageDataUrl?: string;
        source?: 'camera' | 'upload';
        password?: string;
        passcode?: string;
        recoveryCode?: string;
        emailCode?: string;
        deviceId?: string;
      };

      const rawChallenge = challengeToken || '';
      const challenge = verifyDeviceChallengeToken(rawChallenge);
      if (!challenge) {
        res.status(401).json({error: 'Device verification challenge expired. Sign in again.'});
        return;
      }

      if (isDeviceChallengeBlocked(rawChallenge)) {
        res.status(429).json({
          error: 'Too many failed device verification attempts. Start a fresh sign-in to try again.',
        });
        return;
      }

      const device = extractDeviceMetadata(req, deviceId || challenge.deviceId);
      if (device.deviceId !== challenge.deviceId) {
        res.status(403).json({
          error: 'Device verification must be completed on the same browser where sign-in started.',
        });
        return;
      }

      const userRow = (await db.select().from(users).where(eq(users.id, challenge.uid)))[0];
      if (!userRow || userRow.isBlocked) {
        res.status(403).json({error: 'Account unavailable or blocked.'});
        return;
      }
      if (isUserAccountLocked(userRow)) {
        await sendAccountLockedResponse(res, userRow);
        return;
      }
      if (!await isDepartmentApprovedForUser(userRow)) {
        res.status(403).json({
          error: 'Your department desk registration is pending approval by the administrator.',
        });
        return;
      }

      let verifiedVia: DeviceVerificationMethodUsed;

      if (method === 'face_confirm') {
        if (!challenge.faceVerified) {
          res.status(400).json({error: 'Choose a live verification factor for this device.'});
          return;
        }
        if (!userRow.faceReferenceUrl) {
          res.status(403).json({error: 'Face verification is not enrolled.'});
          return;
        }
        verifiedVia = 'face_verification';
      } else if (method === 'face') {
        if (source === 'upload') {
          res.status(400).json({
            error: 'Live camera capture is required. Uploaded portrait photos are not accepted.',
          });
          return;
        }
        if (!await getFaceAuthEnabled()) {
          res.status(403).json({error: 'Face verification is disabled by the administrator.'});
          return;
        }
        if (!userRow.faceReferenceUrl) {
          res.status(400).json({error: 'No face reference is enrolled on this account.'});
          return;
        }
        let saved: Awaited<ReturnType<typeof storeFaceSnapshotDataUrl>>;
        try {
          saved = await storeFaceSnapshotDataUrl(imageDataUrl, {
            source: 'camera',
            targetPose: 'flexible',
          });
        } catch (faceErr) {
          const statusCode = faceErr instanceof FaceVerificationError ? faceErr.statusCode : 400;
          res.status(statusCode).json({
            error: faceErr instanceof Error ? faceErr.message : 'Invalid live face capture.',
          });
          return;
        }

        let assessment: Awaited<ReturnType<typeof verifyLiveFaceAgainstReference>>;
        try {
          assessment = await verifyLiveFaceAgainstReference({
            referenceUrl: userRow.faceReferenceUrl,
            referenceEmbeddings: await loadUserFaceEmbeddings(userRow.id),
            liveBuffer: saved.buffer,
            liveMimeType: saved.mimeType,
            mode: 'auto',
            preAnalyzedLive: saved.analyzed,
          });
        } catch (verifyErr) {
          await deleteFaceFile(saved.url);
          const statusCode = verifyErr instanceof FaceVerificationError ? verifyErr.statusCode : 502;
          res.status(statusCode).json({
            error: verifyErr instanceof Error ? verifyErr.message : 'Face verification check failed.',
          });
          return;
        }

        const now = new Date().toISOString();
        await db.insert(faceVerifications).values({
          userId: userRow.id,
          purpose: 'device_link',
          channelId: null,
          requestedById: null,
          snapshotUrl: saved.url,
          status: assessment.status,
          confidence: assessment.confidence,
          method: assessment.method,
          summary: assessment.summary,
          reviewedAt: assessment.status === 'verified' ? now : null,
          reviewNote:
            assessment.status === 'verified'
              ? 'Verified for device linking'
              : 'Rejected for device linking',
          completedAt: now,
          createdAt: now,
        });
        void emitUserFaceVerificationUpdated(userRow.id);

        if (assessment.status !== 'verified') {
          recordDeviceChallengeFailure(rawChallenge);
          res.status(401).json({
            error:
              (assessment.summary && stripBiometricPercentageText(assessment.summary)) ||
              'Face verification failed. Retake a clear live portrait.',
          });
          return;
        }
        verifiedVia = 'face_verification';
      } else if (method === 'password') {
        if (challenge.authMethod === 'password') {
          res.status(400).json({
            error: 'Verify with Face Verification, Passcode, Email Code, or a Recovery Code.',
          });
          return;
        }
        if (!password || !await verifyPassword(password, userRow.passwordHash)) {
          recordDeviceChallengeFailure(rawChallenge);
          res.status(401).json({error: 'Account password verification failed.'});
          return;
        }
        verifiedVia = 'credential_confirm';
      } else if (method === 'passcode') {
        if (challenge.authMethod === 'passcode') {
          res.status(400).json({
            error: 'Verify with Face Verification, Password, Email Code, or a Recovery Code.',
          });
          return;
        }
        const cleanPasscode = (passcode || '').trim();
        if (
          !userRow.passcodeHash ||
          !cleanPasscode ||
          !await verifyPassword(cleanPasscode, userRow.passcodeHash)
        ) {
          recordDeviceChallengeFailure(rawChallenge);
          res.status(401).json({error: 'Invalid quick-login passcode.'});
          return;
        }
        verifiedVia = 'credential_confirm';
      } else if (method === 'recovery_code') {
        const cleanCode = (recoveryCode || '').trim().toUpperCase();
        if (!cleanCode || !await verifyAndConsumeRecoveryCode(userRow.id, cleanCode)) {
          recordDeviceChallengeFailure(rawChallenge);
          res.status(401).json({error: 'Invalid or already used recovery code.'});
          return;
        }
        verifiedVia = 'recovery_code';
      } else if (method === 'email_code') {
        if (!await isEmailConfigured()) {
          res.status(503).json({error: 'Email delivery is not configured.'});
          return;
        }
        const cleanEmailCode = (emailCode || '').trim();
        if (!cleanEmailCode) {
          res.status(400).json({error: 'Enter the 6-digit verification code from your email.'});
          return;
        }
        const digest = hashResetToken(`dvc:${challenge.deviceId}:${cleanEmailCode}`);
        const tokenRow = (
          await db
            .select()
            .from(passwordResetTokens)
            .where(
              and(
                eq(passwordResetTokens.userId, userRow.id),
                eq(passwordResetTokens.tokenHash, digest),
                isNull(passwordResetTokens.usedAt),
              ),
            )
            .limit(1)
        )[0];
        if (!tokenRow || new Date(tokenRow.expiresAt).getTime() < Date.now()) {
          recordDeviceChallengeFailure(rawChallenge);
          res.status(401).json({error: 'Invalid or expired device verification code.'});
          return;
        }
        await db
          .update(passwordResetTokens)
          .set({usedAt: new Date().toISOString()})
          .where(eq(passwordResetTokens.id, tokenRow.id));
        verifiedVia = 'email_code';
      } else {
        res.status(400).json({error: 'Choose a supported verification method.'});
        return;
      }

      clearDeviceChallengeFailures(rawChallenge);

      const {token, tokenHash, revokedOtherDevice} = await issueSingleDeviceSession({
        userId: userRow.id,
        device,
        verifiedVia,
      });
      disconnectUserSockets(userRow.id, 'Signed in on another verified device', {
        exceptTokenHash: tokenHash,
      });
      setSessionCookie(res, token);

      if (userRow.emailNotifications && await isEmailConfigured()) {
        const branding = await getBrandingPayload();
        void sendEmailNotification({
          to: userRow.recoveryEmail || userRow.email,
          subject: `${branding.appName}: New Device Linked`,
          text: `Your account signed in on ${device.deviceName}${device.ipAddress ? ` (${device.ipAddress})` : ''} using ${verifiedVia.replace(/_/g, ' ')}. Any previous session was signed out.`,
          html: `<p>Hello <strong>${escapeHtml(userRow.name)}</strong>,</p><p>Your account was just verified and signed in on <strong>${escapeHtml(device.deviceName)}</strong>${device.ipAddress ? ` (${escapeHtml(device.ipAddress)})` : ''}. Any previous active session on another device was signed out.</p>`,
        });
      }

      res.json({
        token,
        user: await serializeUser(userRow),
        revokedOtherDevice,
        currentDeviceId: device.deviceId,
      });
    } catch (err) {
      console.error('Device verification failed:', err);
      res.status(500).json({error: 'Device verification failed.'});
    }
  });

  // Unlock Locked Account via Face Verification or Single-Use Recovery Code
  app.post('/api/auth/unlock', async (req: Request, res: Response) => {
    try {
      const {identifier, method, imageDataUrl, recoveryCode, source} = (req.body || {}) as {
        identifier?: string;
        method?: 'face' | 'recovery_code';
        imageDataUrl?: string;
        recoveryCode?: string;
        source?: 'camera' | 'upload';
      };

      const rawIdentifier = (identifier || '').trim();
      if (!rawIdentifier) {
        res.status(400).json({error: 'Enter your email, phone number, or National ID.'});
        return;
      }

      const userRow = await findUserByIdentifier(rawIdentifier);

      if (method === 'face') {
        if (source === 'upload') {
          res.status(400).json({
            error: 'Live camera capture is required. Uploaded portrait photos are not accepted.',
          });
          return;
        }
        if (!await getFaceAuthEnabled()) {
          res.status(403).json({
            error: 'Face verification unlocking is disabled by the centre administrator.',
          });
          return;
        }
        let saved: Awaited<ReturnType<typeof storeFaceSnapshotDataUrl>>;
        try {
          saved = await storeFaceSnapshotDataUrl(imageDataUrl, {
            source: 'camera',
            targetPose: 'flexible',
          });
        } catch (faceErr) {
          const statusCode = faceErr instanceof FaceVerificationError ? faceErr.statusCode : 400;
          res.status(statusCode).json({
            error: faceErr instanceof Error ? faceErr.message : 'Invalid live face capture.',
          });
          return;
        }

        if (!userRow || !userRow.faceReferenceUrl) {
          await deleteFaceFile(saved.url);
          res.status(401).json({
            error: 'Verification did not match an active enrolled account.',
          });
          return;
        }

        let assessment: Awaited<ReturnType<typeof verifyLiveFaceAgainstReference>>;
        try {
          assessment = await verifyLiveFaceAgainstReference({
            referenceUrl: userRow.faceReferenceUrl,
            referenceEmbeddings: await loadUserFaceEmbeddings(userRow.id),
            liveBuffer: saved.buffer,
            liveMimeType: saved.mimeType,
            mode: 'auto',
            preAnalyzedLive: saved.analyzed,
          });
        } catch (verifyErr) {
          await deleteFaceFile(saved.url);
          const statusCode = verifyErr instanceof FaceVerificationError ? verifyErr.statusCode : 502;
          res.status(statusCode).json({
            error: verifyErr instanceof Error ? verifyErr.message : 'Face verification failed.',
          });
          return;
        }

        const now = new Date().toISOString();
        await db.insert(faceVerifications).values({
          userId: userRow.id,
          purpose: 'account_unlock',
          channelId: null,
          requestedById: null,
          snapshotUrl: saved.url,
          status: assessment.status,
          confidence: assessment.confidence,
          method: assessment.method,
          summary: assessment.summary,
          reviewedAt: assessment.status === 'verified' ? now : null,
          reviewNote:
            assessment.status === 'verified' ? 'Account unlocked via face verification' : 'Unlock rejected',
          completedAt: now,
          createdAt: now,
        });
        void emitUserFaceVerificationUpdated(userRow.id);

        if (assessment.status !== 'verified') {
          res.status(401).json({
            error:
              (assessment.summary && stripBiometricPercentageText(assessment.summary)) ||
              'Face verification did not match. Account remains locked.',
          });
          return;
        }
        if (userRow.isBlocked) {
          res.status(403).json({
            error: 'Your account is blocked by the centre administrator and cannot self-unlock.',
          });
          return;
        }
      } else if (method === 'recovery_code') {
        const cleanCode = (recoveryCode || '').trim().toUpperCase();
        if (!userRow || userRow.isBlocked || !cleanCode || !await verifyAndConsumeRecoveryCode(userRow.id, cleanCode)) {
          res.status(401).json({error: 'Invalid identifier or recovery code.'});
          return;
        }
      } else {
        res.status(400).json({error: 'Select Face Verification or Recovery Code to unlock.'});
        return;
      }

      if (!isUserAccountLocked(userRow)) {
        res.json({ok: true, message: 'This account is already unlocked. You can sign in normally.'});
        return;
      }

      await clearLoginFailuresAndLocks(userRow.id);
      broadcastAdminAttentionUpdated('account_unlocked');
      if (userRow.emailNotifications && await isEmailConfigured()) {
        const branding = await getBrandingPayload();
        void sendEmailNotification({
          to: userRow.recoveryEmail || userRow.email,
          subject: `${branding.appName}: Account Unlocked`,
          text: `Your account was unlocked via ${method === 'face' ? 'face verification' : 'a backup recovery code'}.`,
          html: `<p>Hello <strong>${escapeHtml(userRow.name)}</strong>,</p><p>Your account on <strong>${escapeHtml(branding.appName)}</strong> was just unlocked via <strong>${method === 'face' ? 'face verification' : 'backup recovery code'}</strong>.</p>`,
        });
      }

      res.json({
        ok: true,
        message: 'Account unlocked. You can now sign in.',
      });
    } catch (err) {
      console.error('Account unlock failed:', err);
      res.status(500).json({error: 'Account unlock failed.'});
    }
  });

  // Account Recovery Step 1 (Face): Verify live face and issue short-lived password reset token
  app.post('/api/auth/forgot-password/face', async (req: Request, res: Response) => {
    try {
      if (!await getFaceAuthEnabled()) {
        res.status(403).json({
          error: 'Face account recovery is currently disabled by the centre administrator.',
        });
        return;
      }
      const {identifier, imageDataUrl, source} = (req.body || {}) as {
        identifier?: string;
        imageDataUrl?: string;
        source?: 'camera' | 'upload';
      };
      if (source === 'upload') {
        res.status(400).json({
          error: 'Live camera capture is required. Uploaded portrait photos are not accepted.',
        });
        return;
      }

      const rawIdentifier = (identifier || '').trim();
      if (!rawIdentifier || !imageDataUrl) {
        res.status(400).json({
          error: 'Enter your email, phone number, or National ID and capture your face.',
        });
        return;
      }

      let saved: Awaited<ReturnType<typeof storeFaceSnapshotDataUrl>>;
      try {
        saved = await storeFaceSnapshotDataUrl(imageDataUrl, {
          source: 'camera',
          targetPose: 'flexible',
        });
      } catch (faceErr) {
        const statusCode = faceErr instanceof FaceVerificationError ? faceErr.statusCode : 400;
        res.status(statusCode).json({
          error: faceErr instanceof Error ? faceErr.message : 'Invalid live face capture.',
        });
        return;
      }

      const userRow = await findUserByIdentifier(rawIdentifier);
      if (!userRow || userRow.isBlocked || !userRow.faceReferenceUrl) {
        await deleteFaceFile(saved.url);
        res.status(401).json({
          error: 'Face verification could not be matched to an active enrolled account.',
        });
        return;
      }

      let assessment: Awaited<ReturnType<typeof verifyLiveFaceAgainstReference>>;
      try {
        assessment = await verifyLiveFaceAgainstReference({
          referenceUrl: userRow.faceReferenceUrl,
          referenceEmbeddings: await loadUserFaceEmbeddings(userRow.id),
          liveBuffer: saved.buffer,
          liveMimeType: saved.mimeType,
          mode: 'auto',
          preAnalyzedLive: saved.analyzed,
        });
      } catch (verifyErr) {
        await deleteFaceFile(saved.url);
        const statusCode = verifyErr instanceof FaceVerificationError ? verifyErr.statusCode : 502;
        res.status(statusCode).json({
          error: verifyErr instanceof Error ? verifyErr.message : 'Face verification failed.',
        });
        return;
      }

      const now = new Date();
      const nowIso = now.toISOString();
      await db.insert(faceVerifications).values({
        userId: userRow.id,
        purpose: 'account_recovery',
        channelId: null,
        requestedById: null,
        snapshotUrl: saved.url,
        status: assessment.status,
        confidence: assessment.confidence,
        method: assessment.method,
        summary: assessment.summary,
        reviewedAt: assessment.status === 'verified' ? nowIso : null,
        reviewNote:
          assessment.status === 'verified'
            ? 'Verified for face account recovery'
            : 'Denied on face account recovery',
        completedAt: nowIso,
        createdAt: nowIso,
      });
      void emitUserFaceVerificationUpdated(userRow.id);

      if (assessment.status !== 'verified') {
        res.status(401).json({
          error:
            (assessment.summary && stripBiometricPercentageText(assessment.summary)) ||
            'Face verification did not match your enrolled reference.',
        });
        return;
      }

      const resetToken = `frec_${crypto.randomBytes(24).toString('base64url')}`;
      await db.insert(passwordResetTokens).values({
        userId: userRow.id,
        tokenHash: hashResetToken(resetToken),
        expiresAt: new Date(now.getTime() + 15 * 60 * 1000).toISOString(),
        usedAt: null,
        createdAt: nowIso,
      });

      res.json({
        ok: true,
        resetToken,
        email: userRow.email,
        message: 'Identity verified via face match. Set your new password below.',
      });
    } catch (err) {
      console.error('Face recovery check failed:', err);
      res.status(500).json({error: 'Face recovery check failed.'});
    }
  });

  // Account Recovery Step 2C: Reset Password using Face Recovery Token (clears locks too)
  app.post('/api/auth/reset-password/face', async (req: Request, res: Response) => {
    try {
      if (!await getFaceAuthEnabled()) {
        res.status(403).json({
          error: 'Face account recovery is currently disabled by the centre administrator.',
        });
        return;
      }
      const {identifier, resetToken, newPassword} = (req.body || {}) as {
        identifier?: string;
        resetToken?: string;
        newPassword?: string;
      };
      const rawIdentifier = (identifier || '').trim();
      const rawToken = (resetToken || '').trim();
      const nextPassword = newPassword || '';

      if (!rawIdentifier || !rawToken.startsWith('frec_') || !nextPassword) {
        res.status(400).json({
          error: 'Account identifier, verified face recovery token, and a new password are required.',
        });
        return;
      }

      const strength = evaluatePasswordStrength(nextPassword);
      if (!strength.valid) {
        res.status(400).json({error: strength.error});
        return;
      }

      const userRow = await findUserByIdentifier(rawIdentifier);
      if (!userRow || userRow.isBlocked) {
        res.status(400).json({error: 'Invalid or expired face recovery session.'});
        return;
      }

      const digest = hashResetToken(rawToken);
      const tokenRow = (
        await db
          .select()
          .from(passwordResetTokens)
          .where(
            and(
              eq(passwordResetTokens.userId, userRow.id),
              eq(passwordResetTokens.tokenHash, digest),
              isNull(passwordResetTokens.usedAt),
            ),
          )
          .limit(1)
      )[0];

      if (!tokenRow || new Date(tokenRow.expiresAt).getTime() < Date.now()) {
        res.status(400).json({error: 'Face recovery verification expired. Verify your face again.'});
        return;
      }

      const nextHash = await hashPassword(nextPassword);
      const nowIso = new Date().toISOString();
      await db
        .update(users)
        .set({
          passwordHash: nextHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
          lockReason: '',
        })
        .where(eq(users.id, userRow.id));
      await db
        .update(passwordResetTokens)
        .set({usedAt: nowIso})
        .where(and(eq(passwordResetTokens.userId, userRow.id), isNull(passwordResetTokens.usedAt)));

      await revokeAllUserSessions(userRow.id, 'password_reset');
      disconnectUserSockets(userRow.id, 'Password reset via face verification');

      const branding = await getBrandingPayload();
      void sendEmailNotification({
        to: userRow.recoveryEmail || userRow.email,
        subject: `${branding.appName}: Password Reset via Face Verification`,
        text: `Your account password was reset using face verification recovery.`,
        html: `<p>Hello <strong>${escapeHtml(userRow.name)}</strong>,</p><p>Your password on <strong>${escapeHtml(branding.appName)}</strong> was just reset after live face verification recovery. Active sessions were signed out.</p>`,
      });

      res.json({
        ok: true,
        message: 'Password updated and any account locks cleared. You can now sign in.',
      });
    } catch (err) {
      console.error('Face password reset failed:', err);
      res.status(500).json({error: 'Face password reset failed.'});
    }
  });

  // Forgot Password Step 1: Request 6-digit recovery email code (all account types)
  app.post('/api/auth/forgot-password/email', async (req: Request, res: Response) => {
    try {
      if (!await isEmailConfigured()) {
        res.status(503).json({
          error: 'Email password reset is currently unavailable. Use a recovery code instead.',
        });
        return;
      }
      const {email} = req.body as {email?: string};
      const cleanEmail = (email || '').trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        res.status(400).json({error: 'Enter a valid account or recovery email address.'});
        return;
      }

      const userRow = (await db
        .select()
        .from(users)
        .where(
          or(eq(users.email, cleanEmail), eq(users.recoveryEmail, cleanEmail)),
        ))[0];

      if (userRow && !userRow.isBlocked) {
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
        const resetCode = String(crypto.randomInt(100000, 999999));

        (await db.update(passwordResetTokens)
          .set({usedAt: now.toISOString()})
          .where(and(eq(passwordResetTokens.userId, userRow.id), isNull(passwordResetTokens.usedAt))));

        (await db.insert(passwordResetTokens)
          .values({
            userId: userRow.id,
            tokenHash: hashResetToken(resetCode),
            expiresAt,
            usedAt: null,
            createdAt: now.toISOString(),
          }));

        const targetEmail = userRow.recoveryEmail || userRow.email;
        const branding = await getBrandingPayload();
        void sendEmailNotification({
          to: targetEmail,
          subject: `${branding.appName}: Password Reset Code`,
          text: `Hello ${userRow.name}, your password reset code is ${resetCode}. It expires in 15 minutes.`,
          html: buildOtpVerificationEmailHtml({
            branding,
            badgeLabel: 'Account recovery',
            badgeTone: 'red',
            title: 'Reset your password',
            recipientName: userRow.name,
            introText: `Use the 6-digit verification code below to choose a new password for your ${userRow.role} account on ${branding.appName}.`,
            code: resetCode,
            expiresInMinutes: 15,
            detailRows: [{label: 'Account role', value: userRow.role}],
            securityNote:
              'If you did not request a password reset, ignore this email or lock your account using your backup recovery codes.',
          }),
        });
      }

      res.json({
        ok: true,
        message:
          'If a matching account exists, a 6-digit reset code has been dispatched to its recovery email.',
      });
    } catch (err) {
      console.error('Forgot password request failed:', err);
      res.status(500).json({error: 'Unable to process password reset request.'});
    }
  });

  // Forgot Password Step 2A: Reset Password using 6-digit Recovery Email code (all account types)
  app.post('/api/auth/reset-password/email', async (req: Request, res: Response) => {
    try {
      if (!await isEmailConfigured()) {
        res.status(503).json({
          error: 'Email password reset is currently unavailable. Use a recovery code instead.',
        });
        return;
      }
      const {email, resetCode, newPassword} = req.body as {
        email?: string;
        resetCode?: string;
        newPassword?: string;
      };
      const cleanEmail = (email || '').trim().toLowerCase();
      const cleanCode = (resetCode || '').trim();
      const nextPassword = newPassword || '';

      if (!cleanEmail || !cleanCode || !nextPassword) {
        res.status(400).json({
          error: 'Account email, 6-digit reset code, and a new password are required.',
        });
        return;
      }

      const strength = evaluatePasswordStrength(nextPassword);
      if (!strength.valid) {
        res.status(400).json({error: strength.error});
        return;
      }

      const userRow = (await db
        .select()
        .from(users)
        .where(
          or(eq(users.email, cleanEmail), eq(users.recoveryEmail, cleanEmail)),
        ))[0];

      if (!userRow || userRow.isBlocked) {
        res.status(400).json({error: 'Invalid or expired password reset code.'});
        return;
      }

      const digest = hashResetToken(cleanCode);
      const tokenRow = (await db
        .select()
        .from(passwordResetTokens)
        .where(
          and(
            eq(passwordResetTokens.userId, userRow.id),
            eq(passwordResetTokens.tokenHash, digest),
            isNull(passwordResetTokens.usedAt),
          ),
        ))[0];

      if (!tokenRow || new Date(tokenRow.expiresAt).getTime() < Date.now()) {
        res.status(400).json({error: 'Invalid or expired password reset code.'});
        return;
      }

      const nextHash = await hashPassword(nextPassword);
      const nowIso = new Date().toISOString();
      (await db
        .update(users)
        .set({
          passwordHash: nextHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
          lockReason: '',
        })
        .where(eq(users.id, userRow.id)));
      invalidateAuthUserCache(userRow.id);
      (await db.update(passwordResetTokens)
        .set({usedAt: nowIso})
        .where(and(eq(passwordResetTokens.userId, userRow.id), isNull(passwordResetTokens.usedAt))));

      await revokeAllUserSessions(userRow.id, 'password_reset');
      disconnectUserSockets(userRow.id, 'Password reset');

      const branding = await getBrandingPayload();
      void sendEmailNotification({
        to: userRow.recoveryEmail || userRow.email,
        subject: `${branding.appName}: Password Changed`,
        text: `Your ${userRow.role} account password was reset via recovery email verification.`,
        html: `<p>Hello <strong>${escapeHtml(userRow.name)}</strong>,</p><p>Your ${escapeHtml(userRow.role)} password on <strong>${escapeHtml(branding.appName)}</strong> was just reset using recovery email verification. Active sessions were signed out.</p>`,
      });

      res.json({ok: true, message: 'Password updated. You can now sign in with your new password.'});
    } catch (err) {
      console.error('Email password reset failed:', err);
      res.status(500).json({error: 'Password reset failed.'});
    }
  });

  // Forgot Password Step 2B: Reset Password using Single-Use Recovery Code (all account types)
  app.post('/api/auth/reset-password/recovery-code', async (req: Request, res: Response) => {
    try {
      const {email, recoveryCode, newPassword} = req.body as {
        email?: string;
        recoveryCode?: string;
        newPassword?: string;
      };
      const cleanEmail = (email || '').trim().toLowerCase();
      const cleanRecoveryCode = (recoveryCode || '').trim().toUpperCase();
      const nextPassword = newPassword || '';

      if (!cleanEmail || !cleanRecoveryCode || !nextPassword) {
        res.status(400).json({
          error: 'Account email, recovery code, and a new password are required.',
        });
        return;
      }

      const strength = evaluatePasswordStrength(nextPassword);
      if (!strength.valid) {
        res.status(400).json({error: strength.error});
        return;
      }

      const userRow = (await db
        .select()
        .from(users)
        .where(
          or(eq(users.email, cleanEmail), eq(users.recoveryEmail, cleanEmail)),
        ))[0];

      if (!userRow || userRow.isBlocked) {
        res.status(401).json({error: 'Invalid email or recovery code.'});
        return;
      }

      const consumed = await verifyAndConsumeRecoveryCode(userRow.id, cleanRecoveryCode);
      if (!consumed) {
        res.status(401).json({error: 'Invalid or already used recovery code.'});
        return;
      }

      const nextHash = await hashPassword(nextPassword);
      const nowIso = new Date().toISOString();
      (await db
        .update(users)
        .set({
          passwordHash: nextHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
          lockReason: '',
        })
        .where(eq(users.id, userRow.id)));
      invalidateAuthUserCache(userRow.id);
      (await db.update(passwordResetTokens)
        .set({usedAt: nowIso})
        .where(and(eq(passwordResetTokens.userId, userRow.id), isNull(passwordResetTokens.usedAt))));

      await revokeAllUserSessions(userRow.id, 'password_reset');
      disconnectUserSockets(userRow.id, 'Password reset via recovery code');

      const branding = await getBrandingPayload();
      void sendEmailNotification({
        to: userRow.recoveryEmail || userRow.email,
        subject: `${branding.appName}: Security Alert — Recovery Code Used`,
        text: `A single-use recovery code was used to reset the password for ${userRow.email}.`,
        html: `<p>Hello <strong>${escapeHtml(userRow.name)}</strong>,</p><p>A single-use recovery code was just used to reset your password on <strong>${escapeHtml(branding.appName)}</strong>. Active sessions were signed out. Consider rotating recovery codes in Settings if you have few remaining.</p>`,
      });

      res.json({
        ok: true,
        message: 'Recovery code verified and password reset. You can now sign in.',
      });
    } catch (err) {
      console.error('Recovery code password reset failed:', err);
      res.status(500).json({error: 'Recovery code reset failed.'});
    }
  });

  app.get('/api/auth/session', async (req: Request, res: Response) => {
    const {token, source} = extractRequestToken(req);
    if (!token) {
      res.json({authenticated: false, user: null});
      return;
    }

    const payload = await verifyAccessToken(token);
    if (!payload) {
      if (source === 'cookie') {
        clearSessionCookie(res);
      }
      res.json({authenticated: false, user: null});
      return;
    }

    const row = (await db.select().from(users).where(eq(users.id, payload.uid)))[0];
    if (!row || row.isBlocked || isUserAccountLocked(row) || !await isDepartmentApprovedForUser(row)) {
      await revokeAccessToken(token);
      if (source === 'cookie') {
        clearSessionCookie(res);
      }
      res.json({
        authenticated: false,
        user: null,
        accountLocked: Boolean(row && isUserAccountLocked(row)),
      });
      return;
    }

    res.json({
      authenticated: true,
      token,
      user: await serializeUser(row),
      currentDeviceId: extractDeviceMetadata(req).deviceId,
    });
  });

  app.post('/api/auth/logout', async (req: Request, res: Response) => {
    const {token, source} = extractRequestToken(req);
    if (source === 'cookie' && !isSameOriginSafeForCookieMutation(req)) {
      res.status(403).json({error: 'Cross-site request blocked.'});
      return;
    }

    if (token) {
      await revokeAccessToken(token);
    }
    clearSessionCookie(res);
    res.json({ok: true});
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    res.json({user: req.user});
  });

  // Link preview (requires auth so it can't be used as an open proxy; resolves same-host Huduma Hub links directly from DB/SEO)
  app.get(
    '/api/link-preview',
    requireAuth,
    createLinkPreviewHandler(async (targetUrl, req) => {
      const targetHost = targetUrl.host.toLowerCase();
      if (!targetHost) {
        return null;
      }

      const ownHosts = new Set<string>();
      const addHostCandidate = (raw: string | undefined | null) => {
        const clean = (raw || '').trim().toLowerCase();
        if (clean) ownHosts.add(clean);
      };

      const forwardedHost = (req.get('x-forwarded-host') || '').split(',')[0];
      addHostCandidate(forwardedHost);
      addHostCandidate(req.get('host'));
      addHostCandidate(`localhost:${PORT}`);
      addHostCandidate(`127.0.0.1:${PORT}`);

      for (const allowed of (process.env.NG_ALLOWED_HOSTS || '').split(',')) {
        addHostCandidate(allowed);
      }

      const envAppUrl = process.env.APP_URL?.trim();
      if (envAppUrl && /^https?:\/\//i.test(envAppUrl)) {
        try {
          const appHost = new URL(envAppUrl).host.toLowerCase();
          addHostCandidate(appHost);
          if (appHost.startsWith('ais-dev-')) {
            addHostCandidate(`ais-pre-${appHost.slice('ais-dev-'.length)}`);
          } else if (appHost.startsWith('ais-pre-')) {
            addHostCandidate(`ais-dev-${appHost.slice('ais-pre-'.length)}`);
          }
        } catch {
          // ignore invalid APP_URL
        }
      }

      if (!ownHosts.has(targetHost)) {
        return null;
      }

      const branding = await getBrandingPayload();
      const deptMatch = targetUrl.pathname.match(/^\/(?:departments|channels)\/([^/?#]+)\/?$/i);
      if (deptMatch) {
        const slug = decodeURIComponent(deptMatch[1]);
        const dept = await getDepartmentBySlug(slug);
        if (dept && !dept.isBlocked) {
          const rt = getDeptRoomType(dept);
          const isPublicPreviewable =
            (rt === 'department' && Boolean(dept.isApproved) && Boolean(dept.isPublic)) ||
            ((rt === 'general' || rt === 'custom') && Boolean(dept.isPublic));
          if (isPublicPreviewable) {
            const rawImg = dept.logoUrl || branding.heroImageUrl || branding.logoUrl || null;
            const resolvedImg =
              rawImg && rawImg.startsWith('/') ? `${targetUrl.origin}${rawImg}` : rawImg;
            return {
              url: targetUrl.href,
              title: dept.isGeneral
                ? `#general — ${branding.centerName}`
                : `${dept.name} (${dept.shortCode})`,
              description: dept.description || branding.centerDescription,
              siteName: branding.centerName,
              imageUrl: resolvedImg,
            };
          }
        }
        return {skipExternalFetch: true};
      }

      const isPublicSeoRoute =
        targetUrl.pathname === '/' ||
        targetUrl.pathname === '/centre' ||
        targetUrl.pathname === '/info' ||
        targetUrl.pathname === '/privacy' ||
        targetUrl.pathname === '/terms' ||
        targetUrl.pathname === '/login' ||
        targetUrl.pathname === '/register' ||
        targetUrl.pathname === '/events' ||
        /^\/events\/\d+\/?$/i.test(targetUrl.pathname);

      if (!isPublicSeoRoute) {
        return {skipExternalFetch: true};
      }

      const syntheticReq = {
        path: targetUrl.pathname,
        query: Object.fromEntries(targetUrl.searchParams.entries()),
        headers: {
          'x-forwarded-host': targetUrl.host,
          'x-forwarded-proto': targetUrl.protocol.replace(/:$/, ''),
        },
        protocol: targetUrl.protocol.replace(/:$/, ''),
        get(headerName: string) {
          return headerName.toLowerCase() === 'host' ? targetUrl.host : undefined;
        },
      } as unknown as Request;

      const seo = await resolveServerSeo(syntheticReq, branding);
      if (/^\/events\/\d+\/?$/i.test(targetUrl.pathname) && seo.noindex) {
        return {skipExternalFetch: true};
      }

      let imageUrl: string | null = seo.imageUrl || null;
      if (imageUrl) {
        try {
          const parsedImg = new URL(imageUrl, targetUrl.origin);
          if (ownHosts.has(parsedImg.host.toLowerCase())) {
            imageUrl = `${targetUrl.origin}${parsedImg.pathname}${parsedImg.search}`;
          }
        } catch {
          // keep as-is
        }
      }

      return {
        url: targetUrl.href,
        title: seo.title,
        description: seo.description,
        siteName: seo.siteName || branding.centerName,
        imageUrl,
      };
    }),
  );

  // Upload or replace profile photo (all authenticated users; deletes old avatar file cleanly)
  app.post(
    '/api/auth/avatar',
    requireAuth,
    avatarUpload.single('avatar'),
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (!req.file) {
        res.status(400).json({error: 'Please select an image file (PNG, JPG, WEBP, GIF, or ICO).'});
        return;
      }

      const existing = (await db.select().from(users).where(eq(users.id, user.id)))[0];
      if (!existing) {
        res.status(404).json({error: 'Account not found'});
        return;
      }

      const nextAvatarUrl = `/api/avatars/${encodeURIComponent(req.file.filename)}`;
      (await db.update(users).set({avatarUrl: nextAvatarUrl}).where(eq(users.id, user.id)));
      invalidateAuthUserCache(user.id);

      deleteOldAvatarFile(existing.avatarUrl);

      const updated = (await db.select().from(users).where(eq(users.id, user.id)))[0]!;
      res.json({
        user: await serializeUser(updated),
        avatarUrl: nextAvatarUrl,
      });
    },
  );

  // Remove profile photo (all authenticated users; deletes old avatar file from disk)
  app.delete('/api/auth/avatar', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const existing = (await db.select().from(users).where(eq(users.id, user.id)))[0];
    if (!existing) {
      res.status(404).json({error: 'Account not found'});
      return;
    }

    deleteOldAvatarFile(existing.avatarUrl);
    (await db.update(users).set({avatarUrl: null}).where(eq(users.id, user.id)));
    invalidateAuthUserCache(user.id);
    const updated = (await db.select().from(users).where(eq(users.id, user.id)))[0]!;
    res.json({user: await serializeUser(updated)});
  });

  // Pre-validate captured live camera portrait for pose, position, focus clarity, and lighting
  app.post('/api/auth/face-quality', async (req: Request, res: Response) => {
    const {imageDataUrl, source, targetPose} = (req.body || {}) as {
      imageDataUrl?: string;
      source?: 'camera' | 'upload';
      targetPose?: string;
    };
    if (source === 'upload') {
      res.status(400).json({
        error: 'Live camera capture is required. Uploaded portrait photos are not accepted.',
      });
      return;
    }
    const allowedPoses: FaceTargetPose[] = ['front', 'left', 'right', 'up', 'down', 'flexible'];
    const resolvedPose: FaceTargetPose = allowedPoses.includes(targetPose as FaceTargetPose)
      ? (targetPose as FaceTargetPose)
      : 'front';
    try {
      const parsed = parseBase64ImageDataUrl(imageDataUrl);
      const analyzed = await validateAndAnalyzeFaceBuffer(parsed.buffer, 'camera', resolvedPose);
      res.json({quality: analyzed.quality});
    } catch (err) {
      const statusCode = err instanceof FaceVerificationError ? err.statusCode : 400;
      res.status(statusCode).json({
        error: err instanceof Error ? err.message : 'Failed to inspect face image quality.',
      });
    }
  });

  // Enroll or incrementally update face reference angles for multi-angle verification
  app.post('/api/auth/face-reference', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const {imageDataUrl, extraSamples, source} = req.body as {
      imageDataUrl?: string;
      extraSamples?: Array<{angleKey?: string; imageDataUrl?: string}>;
      source?: 'camera' | 'upload';
    };
    if (source === 'upload') {
      res.status(400).json({
        error: 'Live camera capture is required. Uploaded portrait photos are not accepted.',
      });
      return;
    }

    const existingAccount = (await db.select().from(users).where(eq(users.id, user.id)))[0];
    if (!existingAccount) {
      res.status(404).json({error: 'Account not found'});
      return;
    }
    const existingAngleSummary = await loadUserFaceAngleSummary(
      user.id,
      Boolean(existingAccount.faceReferenceUrl),
    );
    if (existingAngleSummary.allAnglesEnrolled) {
      res.status(403).json({
        error:
          'All 6 face angles are already set up. Remove your face verification first if you want to re-enroll.',
      });
      return;
    }

    const existingRefs = await db
      .select({
        angleKey: userFaceReferences.angleKey,
        imageUrl: userFaceReferences.imageUrl,
        embeddingJson: userFaceReferences.embeddingJson,
      })
      .from(userFaceReferences)
      .where(eq(userFaceReferences.userId, user.id));

    const hasFrontCapture = typeof imageDataUrl === 'string' && imageDataUrl.trim().length > 0;
    const savedUrlsToRollback: string[] = [];
    const rollbackNewFiles = async () => {
      for (const u of savedUrlsToRollback) {
        await deleteFaceFile(u).catch(() => {});
      }
    };

    let nextPrimaryUrl = existingAccount.faceReferenceUrl || null;
    let processedSamples: ProcessedFaceReferenceSample[] = [];
    let backfillFrontSample: ProcessedFaceReferenceSample | null = null;

    if (hasFrontCapture) {
      let preparedFace: Awaited<ReturnType<typeof prepareEnrolledFaceSamples>>;
      try {
        preparedFace = await prepareEnrolledFaceSamples(imageDataUrl, extraSamples);
      } catch (err) {
        const statusCode = err instanceof FaceVerificationError ? err.statusCode : 400;
        res.status(statusCode).json({
          error: err instanceof Error ? err.message : 'Invalid face capture snapshot.',
        });
        return;
      }
      savedUrlsToRollback.push(...preparedFace.urlsToRollback);
      nextPrimaryUrl = preparedFace.primaryUrl;
      processedSamples = preparedFace.samples;
    } else {
      if (!existingAccount.faceReferenceUrl) {
        res.status(400).json({
          error: 'Capture your front-facing photo first to set up face verification.',
        });
        return;
      }

      const frontRefRow = existingRefs.find((r) => r.angleKey === 'front') || existingRefs[0];
      let referenceEmbedding = frontRefRow ? parseEmbeddingJson(frontRefRow.embeddingJson) : null;

      if (!referenceEmbedding) {
        const legacyFilename = extractFaceFilename(existingAccount.faceReferenceUrl);
        if (legacyFilename) {
          try {
            const refBuffer = await readStoredFileBuffer('faces', legacyFilename);
            if (refBuffer && refBuffer.length > 0) {
              const analyzedLegacy = await validateAndAnalyzeFaceBuffer(
                refBuffer,
                'camera',
                'flexible',
              );
              if (analyzedLegacy.face) {
                referenceEmbedding = analyzedLegacy.face.embedding;
                if (existingRefs.length === 0) {
                  backfillFrontSample = {
                    angleKey: 'front',
                    imageUrl: existingAccount.faceReferenceUrl,
                    embedding: analyzedLegacy.face.embedding,
                    yawDeg: Math.round(analyzedLegacy.face.poseDeg.yaw),
                    pitchDeg: Math.round(analyzedLegacy.face.poseDeg.pitch),
                    rollDeg: Math.round(analyzedLegacy.face.poseDeg.roll),
                    meanLuma: Math.round(analyzedLegacy.quality.metrics.meanLuma),
                  };
                }
              }
            }
          } catch {
            // Fall through to ask user for front recapture if legacy file cannot be analyzed
          }
        }
      }

      if (!referenceEmbedding) {
        res.status(400).json({
          error: 'Capture your front-facing photo together with your new angles.',
        });
        return;
      }

      try {
        processedSamples = await prepareExtraFaceSamples(
          referenceEmbedding,
          extraSamples,
          savedUrlsToRollback,
        );
      } catch (err) {
        const statusCode = err instanceof FaceVerificationError ? err.statusCode : 400;
        res.status(statusCode).json({
          error: err instanceof Error ? err.message : 'Invalid face angle capture.',
        });
        return;
      }

      if (processedSamples.length === 0) {
        res.status(400).json({
          error: 'Capture at least one new face angle to save.',
        });
        return;
      }
    }

    const newAngleKeys = processedSamples.map((s) => s.angleKey);
    const newEmbeddingByAngle = new Map(processedSamples.map((s) => [s.angleKey, s.embedding]));
    const newFrontEmbedding = newEmbeddingByAngle.get('front') || null;

    // Determine which existing reference rows should be preserved vs replaced/removed
    const preservedExistingAngles = new Set<string>();
    if (hasFrontCapture && newFrontEmbedding) {
      for (const prev of existingRefs) {
        if (newAngleKeys.includes(prev.angleKey as FaceReferenceAngleKey)) continue;
        const prevEmb = parseEmbeddingJson(prev.embeddingJson);
        if (prevEmb && cosineSimilarity(newFrontEmbedding, prevEmb) >= 0.65) {
          preservedExistingAngles.add(prev.angleKey);
        }
      }
    } else if (!hasFrontCapture) {
      for (const prev of existingRefs) {
        if (!newAngleKeys.includes(prev.angleKey as FaceReferenceAngleKey)) {
          preservedExistingAngles.add(prev.angleKey);
        }
      }
    }

    const now = new Date().toISOString();
    let updated: typeof users.$inferSelect;
    try {
      updated = await runTransaction(async (tx) => {
        const u = (await tx
          .update(users)
          .set({
            faceReferenceUrl: nextPrimaryUrl,
            faceCapturedAt: now,
            biometricConsentAt: existingAccount.biometricConsentAt || now,
            consentVersion: existingAccount.consentVersion || CONSENT_POLICY_VERSION,
          })
          .where(eq(users.id, user.id))
          .returning())[0];

        if (hasFrontCapture) {
          const toDeleteAngles = existingRefs
            .filter((r) => !preservedExistingAngles.has(r.angleKey))
            .map((r) => r.angleKey);
          if (toDeleteAngles.length > 0) {
            await tx
              .delete(userFaceReferences)
              .where(
                and(
                  eq(userFaceReferences.userId, user.id),
                  inArray(userFaceReferences.angleKey, toDeleteAngles),
                ),
              );
          }
        } else {
          await tx
            .delete(userFaceReferences)
            .where(
              and(
                eq(userFaceReferences.userId, user.id),
                inArray(userFaceReferences.angleKey, newAngleKeys),
              ),
            );
          if (backfillFrontSample) {
            await tx.insert(userFaceReferences).values({
              userId: user.id,
              angleKey: backfillFrontSample.angleKey,
              imageUrl: backfillFrontSample.imageUrl,
              embeddingJson: JSON.stringify(backfillFrontSample.embedding),
              yawDeg: backfillFrontSample.yawDeg,
              pitchDeg: backfillFrontSample.pitchDeg,
              rollDeg: backfillFrontSample.rollDeg,
              meanLuma: backfillFrontSample.meanLuma,
              createdAt: existingAccount.faceCapturedAt || now,
            });
          }
        }

        for (const s of processedSamples) {
          await tx.insert(userFaceReferences).values({
            userId: user.id,
            angleKey: s.angleKey,
            imageUrl: s.imageUrl,
            embeddingJson: JSON.stringify(s.embedding),
            yawDeg: s.yawDeg,
            pitchDeg: s.pitchDeg,
            rollDeg: s.rollDeg,
            meanLuma: s.meanLuma,
            createdAt: now,
          });
        }
        return u;
      });
    } catch (err) {
      await rollbackNewFiles();
      throw err;
    }

    invalidateAuthUserCache(user.id);
    const activeUrlSet = new Set([
      ...processedSamples.map((s) => s.imageUrl),
      ...(nextPrimaryUrl ? [nextPrimaryUrl] : []),
      ...existingRefs
        .filter((r) => preservedExistingAngles.has(r.angleKey))
        .map((r) => r.imageUrl),
    ]);
    if (existingAccount.faceReferenceUrl && !activeUrlSet.has(existingAccount.faceReferenceUrl)) {
      await deleteFaceFile(existingAccount.faceReferenceUrl);
    }
    for (const prev of existingRefs) {
      if (prev.imageUrl && !activeUrlSet.has(prev.imageUrl)) {
        await deleteFaceFile(prev.imageUrl);
      }
    }

    const serialized = await serializeUser(updated);
    const totalAngles = serialized.faceSampleCount || processedSamples.length;
    void recordComplianceAudit({
      req,
      actorUserId: user.id,
      targetUserId: user.id,
      category: 'consent',
      action: 'biometric_face_enrolled',
      summary: `${existingAccount.faceReferenceUrl ? 'Updated' : 'Saved'} encrypted Face ID profile (${totalAngles} ${totalAngles === 1 ? 'angle' : 'angles'} active) with user consent.`,
    });

    void emitUserFaceVerificationUpdated(user.id);
    res.json({user: serialized});
  });

  // Remove face reference snapshots (requires current password confirmation)
  app.delete('/api/auth/face-reference', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const {currentPassword} = (req.body || {}) as {currentPassword?: string};
    if (!currentPassword) {
      res.status(400).json({error: 'Enter your current password to remove your enrolled face reference.'});
      return;
    }
    const existing = (await db.select().from(users).where(eq(users.id, user.id)))[0];
    if (!existing) {
      res.status(404).json({error: 'Account not found'});
      return;
    }
    const valid = await verifyPassword(currentPassword, existing.passwordHash);
    if (!valid) {
      res.status(401).json({error: 'Current password is incorrect.'});
      return;
    }



    await cleanupUserFaceFiles(user.id, existing.faceReferenceUrl);
    await db.delete(userFaceReferences).where(eq(userFaceReferences.userId, user.id));
    const updated = (await db
      .update(users)
      .set({
        faceReferenceUrl: null,
        faceCapturedAt: null,
        biometricConsentAt: null,
        face2faEnabled: false,
      })
      .where(eq(users.id, user.id))
      .returning())[0];
    invalidateAuthUserCache(user.id);
    void recordComplianceAudit({
      req,
      actorUserId: user.id,
      targetUserId: user.id,
      category: 'erasure',
      action: 'biometric_face_removed',
      summary: 'Account holder withdrew Face ID consent and deleted their saved photos.',
    });
    void emitUserFaceVerificationUpdated(user.id);
    res.json({user: await serializeUser(updated)});
  });

  // List recent face verifications for the authenticated account
  app.get('/api/auth/face-verifications', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const [rows, accountRow, latestMatchedSelfCheck] = await Promise.all([
      db
        .select()
        .from(faceVerifications)
        .where(eq(faceVerifications.userId, req.user!.id))
        .orderBy(desc(faceVerifications.id))
        .limit(20),
      db
        .select({
          faceReferenceUrl: users.faceReferenceUrl,
          faceCapturedAt: users.faceCapturedAt,
        })
        .from(users)
        .where(eq(users.id, req.user!.id))
        .limit(1)
        .then((r) => r[0]),
      db
        .select({
          createdAt: faceVerifications.createdAt,
          completedAt: faceVerifications.completedAt,
        })
        .from(faceVerifications)
        .where(
          and(
            eq(faceVerifications.userId, req.user!.id),
            eq(faceVerifications.purpose, 'self_check'),
            eq(faceVerifications.status, 'verified'),
          ),
        )
        .orderBy(desc(faceVerifications.id))
        .limit(1)
        .then((r) => r[0]),
    ]);

    let hasMatchedFaceTest = false;
    if (accountRow?.faceReferenceUrl && latestMatchedSelfCheck) {
      if (!accountRow.faceCapturedAt) {
        hasMatchedFaceTest = true;
      } else {
        const capturedMs = new Date(accountRow.faceCapturedAt).getTime();
        const checkedMs = new Date(
          latestMatchedSelfCheck.completedAt || latestMatchedSelfCheck.createdAt,
        ).getTime();
        hasMatchedFaceTest =
          !Number.isFinite(capturedMs) ||
          !Number.isFinite(checkedMs) ||
          checkedMs >= capturedMs - 2000;
      }
    }

    const isCitizenUser = req.user!.role === 'citizen';
    res.json({
      verifications: isCitizenUser ? rows.map((r) => redactFaceVerificationForCitizen(r)) : rows,
      hasMatchedFaceTest,
    });
  });

  // Submit a live face verification check (self-check, phone change proof, etc.)
  app.post('/api/auth/verify-face', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const {imageDataUrl, purpose, source} = req.body as {
      imageDataUrl?: string;
      purpose?: string;
      source?: 'camera' | 'upload';
    };
    if (source === 'upload') {
      res.status(400).json({
        error: 'Live camera capture is required. Uploaded portrait photos are not accepted.',
      });
      return;
    }

    const allowedPurposes: ReadonlyArray<FaceVerificationPurpose> = [
      'self_check',
      'phone_change',
      'passcode_setup',
      'inquiry_check',
    ];
    const resolvedPurpose: FaceVerificationPurpose = allowedPurposes.includes(
      purpose as FaceVerificationPurpose,
    )
      ? (purpose as FaceVerificationPurpose)
      : 'self_check';

    let saved: Awaited<ReturnType<typeof storeFaceSnapshotDataUrl>>;
    try {
      saved = await storeFaceSnapshotDataUrl(imageDataUrl, {
        source: 'camera',
        targetPose: 'flexible',
      });
    } catch (err) {
      const statusCode = err instanceof FaceVerificationError ? err.statusCode : 400;
      res.status(statusCode).json({
        error: err instanceof Error ? err.message : 'Invalid live face capture snapshot.',
      });
      return;
    }

    const row = (await db.select().from(users).where(eq(users.id, user.id)))[0];
    if (!row) {
      await deleteFaceFile(saved.url);
      res.status(404).json({error: 'Account not found'});
      return;
    }

    if (resolvedPurpose === 'self_check' && row.faceReferenceUrl) {
      const existingMatch = (await db
        .select({
          completedAt: faceVerifications.completedAt,
          reviewedAt: faceVerifications.reviewedAt,
          createdAt: faceVerifications.createdAt,
        })
        .from(faceVerifications)
        .where(
          and(
            eq(faceVerifications.userId, user.id),
            eq(faceVerifications.purpose, 'self_check'),
            eq(faceVerifications.status, 'verified'),
          ),
        )
        .orderBy(desc(faceVerifications.id))
        .limit(1))[0];
      if (existingMatch) {
        const capturedMs = row.faceCapturedAt ? new Date(row.faceCapturedAt).getTime() : NaN;
        const checkedMs = new Date(
          existingMatch.completedAt || existingMatch.reviewedAt || existingMatch.createdAt,
        ).getTime();
        const isCurrentMatch =
          !row.faceCapturedAt ||
          !Number.isFinite(capturedMs) ||
          !Number.isFinite(checkedMs) ||
          checkedMs >= capturedMs - 2000;
        if (isCurrentMatch) {
          await deleteFaceFile(saved.url);
          res.status(409).json({
            error: 'Your enrolled face photo is already matched and locked.',
          });
          return;
        }
      }
    }

    const mode = await getFaceVerificationMode();
    let assessment: Awaited<ReturnType<typeof verifyLiveFaceAgainstReference>>;
    try {
      assessment = await verifyLiveFaceAgainstReference({
        referenceUrl: row.faceReferenceUrl,
        referenceEmbeddings: await loadUserFaceEmbeddings(row.id),
        liveBuffer: saved.buffer,
        liveMimeType: saved.mimeType,
        mode,
        preAnalyzedLive: saved.analyzed,
      });
    } catch (err) {
      await deleteFaceFile(saved.url);
      const statusCode = err instanceof FaceVerificationError ? err.statusCode : 502;
      res.status(statusCode).json({
        error: err instanceof Error ? err.message : 'Automated face verification failed.',
      });
      return;
    }

    const now = new Date().toISOString();
    const isAutoVerified = mode === 'auto' && assessment.status === 'verified';
    const inserted = (await db
      .insert(faceVerifications)
      .values({
        userId: user.id,
        purpose: resolvedPurpose,
        channelId: null,
        requestedById: null,
        snapshotUrl: saved.url,
        status: assessment.status,
        confidence: assessment.confidence,
        method: assessment.method,
        summary: assessment.summary,
        reviewedAt: isAutoVerified ? now : null,
        reviewNote: isAutoVerified ? 'Automatically verified via face match' : '',
        completedAt: isAutoVerified ? now : null,
        createdAt: now,
      })
      .returning())[0];

    void emitUserFaceVerificationUpdated(user.id, inserted.id);

    res.status(201).json({
      verification:
        user.role === 'citizen' ? redactFaceVerificationForCitizen(inserted) : inserted,
      mode,
    });
  });

  // Security & Account Recovery Status (authenticated)
  app.get('/api/auth/security', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const remainingRecoveryCodes =
      (await db
        .select({count: sql<number>`cast(count(*) as integer)`})
        .from(recoveryCodes)
        .where(and(eq(recoveryCodes.userId, user.id), isNull(recoveryCodes.usedAt))))[0]?.count || 0;

    res.json({
      recoveryEmail: user.recoveryEmail,
      remainingRecoveryCodes,
      hasPasscode: user.hasPasscode,
      face2faEnabled: user.face2faEnabled,
      email2faEnabled: user.email2faEnabled,
    });
  });

  // Session & Linked Devices Manager (authenticated)
  app.get('/api/auth/sessions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const currentDevice = extractDeviceMetadata(req);
    const currentHash = req.authTokenHash || (req.authToken ? hashSessionToken(req.authToken) : '');
    const nowSec = Math.floor(Date.now() / 1000);

    const [sessionRows, deviceRows] = await Promise.all([
      db
        .select()
        .from(userSessions)
        .where(eq(userSessions.userId, user.id))
        .orderBy(desc(userSessions.id))
        .limit(25),
      db
        .select()
        .from(userDevices)
        .where(eq(userDevices.userId, user.id))
        .orderBy(desc(userDevices.lastSeenAt))
        .limit(25),
    ]);

    res.json({
      currentDeviceId: currentDevice.deviceId,
      sessions: sessionRows.map((s) => ({
        id: s.id,
        deviceId: s.deviceId,
        deviceName: s.deviceName,
        browser: s.browser,
        os: s.os,
        ipAddress: s.ipAddress,
        lastActiveAt: s.lastActiveAt,
        createdAt: s.createdAt,
        expiresAt: Number(s.expiresAt),
        revokedAt: s.revokedAt,
        revokedReason: s.revokedReason,
        isCurrent: Boolean(currentHash && s.tokenHash === currentHash),
        isActive: !s.revokedAt && Number(s.expiresAt) > nowSec,
      })),
      devices: deviceRows.map((d) => ({
        id: d.id,
        deviceId: d.deviceId,
        deviceName: d.deviceName,
        browser: d.browser,
        os: d.os,
        ipAddress: d.ipAddress,
        verifiedVia: d.verifiedVia,
        firstSeenAt: d.firstSeenAt,
        lastSeenAt: d.lastSeenAt,
        lastVerifiedAt: d.lastVerifiedAt,
        revokedAt: d.revokedAt,
        isCurrent: d.deviceId === currentDevice.deviceId,
        isLinked: !d.revokedAt,
      })),
    });
  });

  // Explicitly verify and link the current device using live Face Verification or Password
  app.post('/api/auth/devices/link', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const {method, imageDataUrl, currentPassword, source} = (req.body || {}) as {
      method?: 'face' | 'password';
      imageDataUrl?: string;
      currentPassword?: string;
      source?: 'camera' | 'upload';
    };

    const userRow = (await db.select().from(users).where(eq(users.id, user.id)))[0];
    if (!userRow) {
      res.status(404).json({error: 'Account not found'});
      return;
    }

    let verifiedVia: DeviceVerificationMethodUsed;
    if (method === 'face') {
      if (source === 'upload') {
        res.status(400).json({
          error: 'Live camera capture is required. Uploaded portrait photos are not accepted.',
        });
        return;
      }
      if (!await getFaceAuthEnabled()) {
        res.status(403).json({
          error: 'Face verification device linking is disabled by the centre administrator.',
        });
        return;
      }
      if (!userRow.faceReferenceUrl) {
        res.status(400).json({error: 'Enroll a face reference photo first before linking with face.'});
        return;
      }
      let saved: Awaited<ReturnType<typeof storeFaceSnapshotDataUrl>>;
      try {
        saved = await storeFaceSnapshotDataUrl(imageDataUrl, {
          source: 'camera',
          targetPose: 'flexible',
        });
      } catch (faceErr) {
        const statusCode = faceErr instanceof FaceVerificationError ? faceErr.statusCode : 400;
        res.status(statusCode).json({
          error: faceErr instanceof Error ? faceErr.message : 'Invalid live face capture.',
        });
        return;
      }

      let assessment: Awaited<ReturnType<typeof verifyLiveFaceAgainstReference>>;
      try {
        assessment = await verifyLiveFaceAgainstReference({
          referenceUrl: userRow.faceReferenceUrl,
          referenceEmbeddings: await loadUserFaceEmbeddings(userRow.id),
          liveBuffer: saved.buffer,
          liveMimeType: saved.mimeType,
          mode: 'auto',
          preAnalyzedLive: saved.analyzed,
        });
      } catch (verifyErr) {
        await deleteFaceFile(saved.url);
        const statusCode = verifyErr instanceof FaceVerificationError ? verifyErr.statusCode : 502;
        res.status(statusCode).json({
          error: verifyErr instanceof Error ? verifyErr.message : 'Face verification check failed.',
        });
        return;
      }

      const now = new Date().toISOString();
      await db.insert(faceVerifications).values({
        userId: user.id,
        purpose: 'device_link',
        channelId: null,
        requestedById: null,
        snapshotUrl: saved.url,
        status: assessment.status,
        confidence: assessment.confidence,
        method: assessment.method,
        summary: assessment.summary,
        reviewedAt: assessment.status === 'verified' ? now : null,
        reviewNote:
          assessment.status === 'verified' ? 'Linked current device via face' : 'Device link failed',
        completedAt: now,
        createdAt: now,
      });
      void emitUserFaceVerificationUpdated(user.id);

      if (assessment.status !== 'verified') {
        res.status(401).json({
          error:
            (assessment.summary && stripBiometricPercentageText(assessment.summary)) ||
            'Face verification failed. Retake a clear live portrait.',
        });
        return;
      }
      verifiedVia = 'face_verification';
    } else if (method === 'password') {
      if (!currentPassword || !await verifyPassword(currentPassword, userRow.passwordHash)) {
        res.status(401).json({error: 'Current password is incorrect.'});
        return;
      }
      verifiedVia = 'credential_confirm';
    } else {
      res.status(400).json({error: 'Select Face Verification or password to verify this device.'});
      return;
    }

    const device = extractDeviceMetadata(req);
    await upsertUserDevice({userId: user.id, device, verifiedVia});
    if (req.authTokenHash) {
      await db
        .update(userSessions)
        .set({
          deviceId: device.deviceId,
          deviceName: device.deviceName,
          browser: device.browser,
          os: device.os,
          ipAddress: device.ipAddress,
          lastActiveAt: new Date().toISOString(),
        })
        .where(eq(userSessions.tokenHash, req.authTokenHash));
    }

    res.json({
      ok: true,
      currentDeviceId: device.deviceId,
      message: `${device.deviceName} is now verified and linked to your account.`,
    });
  });

  // Revoke a specific session
  app.delete('/api/auth/sessions/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({error: 'Invalid session ID'});
      return;
    }

    const row = (
      await db
        .select()
        .from(userSessions)
        .where(and(eq(userSessions.id, sessionId), eq(userSessions.userId, user.id)))
        .limit(1)
    )[0];
    if (!row) {
      res.status(404).json({error: 'Session not found'});
      return;
    }

    const nowIso = new Date().toISOString();
    if (!row.revokedAt) {
      await db
        .update(userSessions)
        .set({revokedAt: nowIso, revokedReason: 'user_revoked'})
        .where(eq(userSessions.id, row.id));
    }
    invalidateAuthUserCache(user.id);
    disconnectUserSockets(user.id, 'Session signed out', {onlyTokenHash: row.tokenHash});
    const revokedCurrent = Boolean(req.authTokenHash && row.tokenHash === req.authTokenHash);
    if (revokedCurrent) {
      clearSessionCookie(res);
    }
    res.json({ok: true, revokedCurrent});
  });

  // Revoke all other sessions except the current one
  app.post('/api/auth/sessions/revoke-others', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const nowIso = new Date().toISOString();
    await db
      .update(userSessions)
      .set({revokedAt: nowIso, revokedReason: 'user_revoked_others'})
      .where(
        and(
          eq(userSessions.userId, user.id),
          isNull(userSessions.revokedAt),
          ...(req.authTokenHash ? [ne(userSessions.tokenHash, req.authTokenHash)] : []),
        ),
      );
    invalidateAuthUserCache(user.id);
    disconnectUserSockets(
      user.id,
      'Signed out from another device',
      req.authTokenHash ? {exceptTokenHash: req.authTokenHash} : undefined,
    );
    res.json({ok: true});
  });

  // Unlink a device and revoke its sessions
  app.delete('/api/auth/devices/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const deviceRowId = Number(req.params.id);
    if (!Number.isInteger(deviceRowId) || deviceRowId <= 0) {
      res.status(400).json({error: 'Invalid device ID'});
      return;
    }

    const deviceRow = (
      await db
        .select()
        .from(userDevices)
        .where(and(eq(userDevices.id, deviceRowId), eq(userDevices.userId, user.id)))
        .limit(1)
    )[0];
    if (!deviceRow) {
      res.status(404).json({error: 'Linked device not found'});
      return;
    }

    const nowIso = new Date().toISOString();
    await db
      .update(userDevices)
      .set({revokedAt: nowIso})
      .where(eq(userDevices.id, deviceRow.id));

    const matchingSessions = await db
      .select({id: userSessions.id, tokenHash: userSessions.tokenHash})
      .from(userSessions)
      .where(
        and(
          eq(userSessions.userId, user.id),
          eq(userSessions.deviceId, deviceRow.deviceId),
          isNull(userSessions.revokedAt),
        ),
      );

    if (matchingSessions.length > 0) {
      await db
        .update(userSessions)
        .set({revokedAt: nowIso, revokedReason: 'device_unlinked'})
        .where(
          and(
            eq(userSessions.userId, user.id),
            eq(userSessions.deviceId, deviceRow.deviceId),
            isNull(userSessions.revokedAt),
          ),
        );
    }

    invalidateAuthUserCache(user.id);
    let unlinkedCurrent = false;
    for (const ms of matchingSessions) {
      if (req.authTokenHash && ms.tokenHash === req.authTokenHash) {
        unlinkedCurrent = true;
      }
      disconnectUserSockets(user.id, 'Device unlinked', {onlyTokenHash: ms.tokenHash});
    }
    if (unlinkedCurrent || deviceRow.deviceId === extractDeviceMetadata(req).deviceId) {
      clearSessionCookie(res);
    }
    res.json({ok: true, unlinkedCurrent});
  });

  // Panic lock: user immediately locks their own account and signs out everywhere
  app.post('/api/auth/account/lock', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const {reason} = (req.body || {}) as {reason?: string};
    const lockUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const cleanReason =
      typeof reason === 'string' && reason.trim()
        ? reason.trim().slice(0, 120)
        : 'Locked manually by account owner';

    await db
      .update(users)
      .set({
        lockedUntil: lockUntil,
        lockReason: cleanReason,
      })
      .where(eq(users.id, user.id));

    await revokeAllUserSessions(user.id, 'account_locked');
    clearSessionCookie(res);
    disconnectUserSockets(user.id, 'Account locked by user');
    void recordComplianceAudit({
      req,
      actorUserId: user.id,
      targetUserId: user.id,
      category: 'security',
      action: 'account_locked',
      summary: `Account holder triggered emergency security lock (${cleanReason}).`,
    });
    res.json({ok: true, lockedUntil: lockUntil});
  });

  // Update Recovery Email (all account types)
  app.patch(
    '/api/auth/security/recovery-email',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !Object.values(user.permissions).some(Boolean)) {
        res.status(403).json({
          error: 'Read-only monitor accounts cannot modify security settings.',
        });
        return;
      }
      const {recoveryEmail, currentPassword} = req.body as {
        recoveryEmail?: string;
        currentPassword?: string;
      };
      const cleanRecovery = (recoveryEmail || '').trim().toLowerCase();
      if (!cleanRecovery.includes('@') || !currentPassword) {
        res.status(400).json({
          error: 'Valid recovery email and your current password are required.',
        });
        return;
      }

      const row = (await db.select().from(users).where(eq(users.id, user.id)))[0]!;
      const valid = await verifyPassword(currentPassword, row.passwordHash);
      if (!valid) {
        res.status(401).json({error: 'Current password is incorrect.'});
        return;
      }

      (await db.update(users).set({recoveryEmail: cleanRecovery}).where(eq(users.id, user.id)));
      invalidateAuthUserCache(user.id);
      const updated = (await db.select().from(users).where(eq(users.id, user.id)))[0]!;
      res.json({user: await serializeUser(updated), recoveryEmail: cleanRecovery});
    },
  );

  // Regenerate Single-Use Recovery Codes (all account types)
  app.post(
    '/api/auth/security/recovery-codes',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !Object.values(user.permissions).some(Boolean)) {
        res.status(403).json({
          error: 'Read-only monitor accounts cannot modify security settings.',
        });
        return;
      }
      const {currentPassword} = req.body as {currentPassword?: string};
      if (!currentPassword) {
        res.status(400).json({error: 'Enter your current password to rotate recovery codes.'});
        return;
      }

      const row = (await db.select().from(users).where(eq(users.id, user.id)))[0]!;
      const valid = await verifyPassword(currentPassword, row.passwordHash);
      if (!valid) {
        res.status(401).json({error: 'Current password is incorrect.'});
        return;
      }

      const freshCodes = await generateRecoveryCodesForUser(user.id, 6);
      const branding = await getBrandingPayload();
      void sendEmailNotification({
        to: row.recoveryEmail || row.email,
        subject: `${branding.appName}: Recovery Codes Rotated`,
        text: `New account recovery codes were generated for ${row.email}. Any previous codes have been invalidated.`,
        html: `<p>Hello <strong>${escapeHtml(row.name)}</strong>,</p><p>New account recovery codes were just generated for your account on <strong>${escapeHtml(branding.appName)}</strong>. Any previously issued recovery codes are now invalid.</p>`,
      });

      res.json({recoveryCodes: freshCodes, remainingRecoveryCodes: freshCodes.length});
    },
  );

  // Change Password (All non-readonly accounts)
  app.post(
    '/api/auth/security/change-password',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !Object.values(user.permissions).some(Boolean)) {
        res.status(403).json({
          error: 'Read-only monitor accounts cannot modify security settings.',
        });
        return;
      }
      const {currentPassword, newPassword} = req.body as {
        currentPassword?: string;
        newPassword?: string;
      };
      if (!currentPassword || !newPassword) {
        res.status(400).json({
          error: 'Current password and a new password are required.',
        });
        return;
      }

      const strength = evaluatePasswordStrength(newPassword);
      if (!strength.valid) {
        res.status(400).json({error: strength.error});
        return;
      }

      const row = (await db.select().from(users).where(eq(users.id, user.id)))[0]!;
      const valid = await verifyPassword(currentPassword, row.passwordHash);
      if (!valid) {
        res.status(401).json({error: 'Current password is incorrect.'});
        return;
      }

      const nextHash = await hashPassword(newPassword);
      (await db.update(users).set({passwordHash: nextHash}).where(eq(users.id, user.id)));
      res.json({ok: true, message: 'Password updated successfully.'});
    },
  );

  // Set, Update, or Clear Quick-Login Passcode (all signed-in user accounts)
  app.patch(
    '/api/auth/security/passcode',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const {currentPassword, passcode} = req.body as {
        currentPassword?: string;
        passcode?: string;
      };
      if (!currentPassword) {
        res.status(400).json({error: 'Enter your current password to update passcode settings.'});
        return;
      }

      const cleanPasscode = typeof passcode === 'string' ? passcode.trim() : '';
      if (cleanPasscode && (cleanPasscode.length < 4 || cleanPasscode.length > 12)) {
        res.status(400).json({
          error: 'Quick-login passcode must be between 4 and 12 characters or digits.',
        });
        return;
      }

      const row = (await db.select().from(users).where(eq(users.id, user.id)))[0]!;
      const valid = await verifyPassword(currentPassword, row.passwordHash);
      if (!valid) {
        res.status(401).json({error: 'Current password is incorrect.'});
        return;
      }

      const nextPasscodeHash = cleanPasscode ? await hashPassword(cleanPasscode) : null;
      (await db.update(users).set({passcodeHash: nextPasscodeHash}).where(eq(users.id, user.id)));
      invalidateAuthUserCache(user.id);
      const updated = (await db.select().from(users).where(eq(users.id, user.id)))[0]!;
      res.json({user: await serializeUser(updated), hasPasscode: Boolean(updated.passcodeHash)});
    },
  );

  // Enable or disable per-account Two-Factor Face Verification (2FA)
  const handleFaceTwoFactorUpdate = async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const {enabled, currentPassword} = (req.body || {}) as {
      enabled?: boolean;
      currentPassword?: string;
    };
    if (typeof enabled !== 'boolean') {
      res.status(400).json({error: 'Specify whether two-factor face verification should be enabled.'});
      return;
    }

    const row = (await db.select().from(users).where(eq(users.id, user.id)))[0];
    if (!row) {
      res.status(404).json({error: 'Account not found'});
      return;
    }

    if (enabled) {
      if (!(await getFaceAuthEnabled())) {
        res.status(403).json({
          error: 'Face verification sign-in is disabled by the centre administrator.',
        });
        return;
      }
      if (row.email2faEnabled) {
        res.status(409).json({
          error:
            'Email OTP two-factor verification is currently enabled. Turn it off before enabling Face Verification 2FA.',
        });
        return;
      }
      if (!row.faceReferenceUrl) {
        res.status(400).json({
          error: 'Enroll a face verification reference photo before enabling two-factor face verification.',
        });
        return;
      }
    } else {
      if (!currentPassword) {
        res.status(400).json({
          error: 'Enter your current password to disable two-factor face verification.',
        });
        return;
      }
      const valid = await verifyPassword(currentPassword, row.passwordHash);
      if (!valid) {
        res.status(401).json({error: 'Current password is incorrect.'});
        return;
      }
    }

    const updated = (await db
      .update(users)
      .set({face2faEnabled: enabled})
      .where(eq(users.id, user.id))
      .returning())[0];
    invalidateAuthUserCache(user.id);
    void recordComplianceAudit({
      req,
      actorUserId: user.id,
      targetUserId: user.id,
      category: 'security',
      action: enabled ? 'face_2fa_enabled' : 'face_2fa_disabled',
      summary: enabled
        ? 'Enabled two-factor face verification for sign-in and department desk linking.'
        : 'Disabled two-factor face verification on account.',
    });
    void emitUserFaceVerificationUpdated(user.id);
    res.json({
      user: await serializeUser(updated),
      face2faEnabled: Boolean(updated.face2faEnabled),
    });
  };

  app.patch('/api/auth/security/face-2fa', requireAuth, handleFaceTwoFactorUpdate);
  app.post('/api/auth/security/face-2fa', requireAuth, handleFaceTwoFactorUpdate);

  // Enable or disable per-account Two-Factor Email OTP Verification (2FA)
  const handleEmailTwoFactorUpdate = async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    if (user.role === 'manager' && !Object.values(user.permissions).some(Boolean)) {
      res.status(403).json({
        error: 'Read-only monitor accounts cannot modify security settings.',
      });
      return;
    }
    const {enabled, currentPassword} = (req.body || {}) as {
      enabled?: boolean;
      currentPassword?: string;
    };
    if (typeof enabled !== 'boolean') {
      res.status(400).json({error: 'Specify whether Email OTP two-factor verification should be enabled.'});
      return;
    }

    const row = (await db.select().from(users).where(eq(users.id, user.id)))[0];
    if (!row) {
      res.status(404).json({error: 'Account not found'});
      return;
    }

    if (enabled) {
      if (!(await isEmailConfigured())) {
        res.status(503).json({
          error:
            'Email OTP two-factor verification requires SMTP email delivery to be configured by the administrator.',
        });
        return;
      }
      if (!row.email) {
        res.status(400).json({error: 'Your account must have an email address to enable Email OTP 2FA.'});
        return;
      }
      if (row.face2faEnabled) {
        res.status(409).json({
          error:
            'Face Verification 2FA is currently enabled. Turn it off before enabling Email OTP two-factor verification.',
        });
        return;
      }
    } else {
      if (!currentPassword) {
        res.status(400).json({
          error: 'Enter your current password to disable Email OTP two-factor verification.',
        });
        return;
      }
      const valid = await verifyPassword(currentPassword, row.passwordHash);
      if (!valid) {
        res.status(401).json({error: 'Current password is incorrect.'});
        return;
      }
    }

    const updated = (await db
      .update(users)
      .set({email2faEnabled: enabled})
      .where(eq(users.id, user.id))
      .returning())[0];
    invalidateAuthUserCache(user.id);
    void recordComplianceAudit({
      req,
      actorUserId: user.id,
      targetUserId: user.id,
      category: 'security',
      action: enabled ? 'email_2fa_enabled' : 'email_2fa_disabled',
      summary: enabled
        ? 'Enabled Email OTP two-factor verification for sign-in and department desk linking.'
        : 'Disabled Email OTP two-factor verification on account.',
    });
    res.json({
      user: await serializeUser(updated),
      email2faEnabled: Boolean(updated.email2faEnabled),
    });
  };

  app.patch('/api/auth/security/email-2fa', requireAuth, handleEmailTwoFactorUpdate);
  app.post('/api/auth/security/email-2fa', requireAuth, handleEmailTwoFactorUpdate);

  app.patch(
    '/api/auth/preferences',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !Object.values(user.permissions).some(Boolean)) {
        res.status(403).json({
          error: 'Read-only monitor accounts cannot modify profile or preference settings.',
        });
        return;
      }
      const {
        name,
        phone,
        nationalId,
        location,
        locationSource,
        emailNotifications,
        pushNotifications,
        avatarColor,
      } = req.body as {
        name?: string;
        phone?: string;
        nationalId?: string;
        location?: string;
        locationSource?: LocationSource;
        emailNotifications?: boolean;
        pushNotifications?: boolean;
        avatarColor?: string;
      };

      const existingNationalId = (user.nationalId || '').trim();
      const existingPhone = (user.phone || '').trim();

      const updates: Partial<typeof users.$inferInsert> = {};
      const prefCheck = validateCleanFields([
        {label: 'Full name', value: typeof name === 'string' ? name.trim() : undefined, isPersonName: true},
        {label: 'Residency location', value: typeof location === 'string' ? location.trim() : undefined},
      ]);
      if (!prefCheck.allowed) {
        res.status(400).json({error: prefCheck.reason});
        return;
      }
      if (typeof name === 'string' && name.trim().length > 0) {
        updates.name = name.trim().slice(0, 80);
      }

      if (typeof phone === 'string') {
        const rawPhone = phone.trim();
        if (rawPhone) {
          const phoneCheck = validateKenyanPhone(rawPhone);
          if (!phoneCheck.valid) {
            res.status(400).json({error: phoneCheck.error});
            return;
          }
          if (user.role === 'citizen' && existingPhone && phoneCheck.normalized !== existingPhone) {
            res.status(403).json({
              error: 'Citizens must submit a phone number change request for administrator approval.',
            });
            return;
          }
          if (!existingPhone || user.role !== 'citizen') {
            updates.phone = phoneCheck.normalized;
          }
        } else if (user.role === 'citizen' && existingPhone) {
          res.status(403).json({
            error: 'Citizen phone numbers cannot be cleared directly.',
          });
          return;
        }
      }

      if (typeof nationalId === 'string') {
        const rawNextId = nationalId.trim().slice(0, 40);
        if (existingNationalId && rawNextId.replace(/[\s,-]/g, '') !== existingNationalId) {
          res.status(403).json({
            error: 'National ID is locked once set and cannot be changed.',
          });
          return;
        }
        if (!existingNationalId && rawNextId) {
          const idCheck = validateKenyanNationalId(rawNextId);
          if (!idCheck.valid) {
            res.status(400).json({error: idCheck.error});
            return;
          }
          updates.nationalId = idCheck.normalized;
          updates.nationalIdKind = idCheck.kind ?? '';
        }
      }

      if (typeof location === 'string' && location.trim().length > 0) {
        updates.location = location.trim().slice(0, 80);
        updates.locationSource = locationSource === 'gps' ? 'gps' : 'self_declared';
      } else if (locationSource === 'gps' || locationSource === 'self_declared') {
        updates.locationSource = locationSource;
      }
      if (typeof emailNotifications === 'boolean') {
        updates.emailNotifications = emailNotifications;
      }
      if (typeof pushNotifications === 'boolean') {
        updates.pushNotifications = pushNotifications;
      }
      if (typeof avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(avatarColor)) {
        updates.avatarColor = avatarColor;
      }

      const dup = await findDuplicateUser('', updates.phone || '', updates.nationalId || '', user.id);
      if (dup) {
        res.status(409).json({error: `An account with this ${dup} already exists.`});
        return;
      }

      if (Object.keys(updates).length > 0) {
        (await db.update(users).set(updates).where(eq(users.id, user.id)));
        invalidateAuthUserCache(user.id);
      }

      const refreshed = (await db.select().from(users).where(eq(users.id, user.id)))[0]!;
      res.json({user: await serializeUser(refreshed)});
    },
  );

  // Citizen: List own phone number change requests
  app.get(
    '/api/auth/phone-change-requests',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const rows = (await db
        .select()
        .from(phoneChangeRequests)
        .where(eq(phoneChangeRequests.userId, req.user!.id))
        .orderBy(desc(phoneChangeRequests.id))
        .limit(10));
      res.json({requests: rows});
    },
  );

  // Citizen: Request a phone number change (requires admin approval)
  app.post(
    '/api/auth/phone-change-request',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role !== 'citizen') {
        res.status(403).json({
          error: 'Phone number change requests apply to citizen accounts.',
        });
        return;
      }

      const {newPhone, reason, faceVerificationId} = req.body as {
        newPhone?: string;
        reason?: string;
        faceVerificationId?: number | null;
      };
      const phoneCheck = validateKenyanPhone(newPhone || '');
      if (!phoneCheck.valid) {
        res.status(400).json({error: phoneCheck.error || 'Enter a valid Kenyan phone number.'});
        return;
      }

      if (phoneCheck.normalized === (user.phone || '').trim()) {
        res.status(400).json({error: 'New phone number must differ from your current number.'});
        return;
      }

      const existingPendingSelf = (await db
        .select({id: phoneChangeRequests.id})
        .from(phoneChangeRequests)
        .where(
          and(
            eq(phoneChangeRequests.userId, user.id),
            eq(phoneChangeRequests.status, 'pending'),
          ),
        ))[0];
      if (existingPendingSelf) {
        res.status(409).json({
          error: 'You already have a pending phone number change request awaiting admin review. Cancel it first to submit another.',
        });
        return;
      }

      const dup = await findDuplicateUser('', phoneCheck.normalized, '', user.id);
      if (dup) {
        res.status(409).json({error: `An account with this ${dup} already exists.`});
        return;
      }

      const pendingOtherClaim = (await db
        .select({id: phoneChangeRequests.id})
        .from(phoneChangeRequests)
        .where(
          and(
            eq(phoneChangeRequests.newPhone, phoneCheck.normalized),
            eq(phoneChangeRequests.status, 'pending'),
          ),
        ))[0];
      if (pendingOtherClaim) {
        res.status(409).json({
          error: 'This phone number is already pending verification on another account.',
        });
        return;
      }

      let resolvedFaceVerificationId: number | null = null;
      if (faceVerificationId !== undefined && faceVerificationId !== null) {
        const parsedFvId = Number(faceVerificationId);
        if (!Number.isFinite(parsedFvId)) {
          res.status(400).json({error: 'Invalid face verification attachment ID.'});
          return;
        }
        const fvRow = (await db
          .select()
          .from(faceVerifications)
          .where(and(eq(faceVerifications.id, parsedFvId), eq(faceVerifications.userId, user.id))))[0];
        if (!fvRow) {
          res.status(400).json({error: 'Attached face verification was not found on your account.'});
          return;
        }
        resolvedFaceVerificationId = fvRow.id;
      }

      const now = new Date().toISOString();
      const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 240) : '';
      const reasonCheck = checkTextAppropriateness(cleanReason, {fieldLabel: 'Reason'});
      if (!reasonCheck.allowed) {
        res.status(400).json({error: reasonCheck.reason});
        return;
      }
      const created = (await db
        .insert(phoneChangeRequests)
        .values({
          userId: user.id,
          currentPhone: user.phone || '',
          newPhone: phoneCheck.normalized,
          reason: cleanReason,
          faceVerificationId: resolvedFaceVerificationId,
          status: 'pending',
          createdAt: now,
        })
        .returning())[0];

      broadcastPhoneChangeUpdated(user.id);

      const branding = await getBrandingPayload();
      const reviewers = await getStaffUsersByRight('canManageUsers', user.id);
      if (reviewers.length > 0) {
        void sendPushToUsers(
          reviewers.map((r) => r.id),
          {
            title: `Phone Change Request: ${user.name}`,
            body: `${user.name} requested to change their phone number to ${phoneCheck.normalized}.`,
            url: '/admin/verifications',
            tag: 'admin-verifications',
          },
        );
      }
      const escape = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      for (const adm of reviewers) {
        if (adm.emailNotifications) {
          void sendEmailNotification({
            to: adm.email,
            subject: `[${branding.appName}] Phone change request from ${user.name}`,
            text: `${user.name} requested a phone number change from ${user.phone || 'Not set'} to ${phoneCheck.normalized}. Review it in Admin Console -> Verifications.`,
            html: `<p>Hello <strong>${escape(adm.name)}</strong>,</p><p>Citizen <strong>${escape(user.name)}</strong> requested to change their phone number from <code>${escape(user.phone || 'Not set')}</code> to <code>${escape(phoneCheck.normalized)}</code>.</p><p>Review this request in the Admin Console under Verifications.</p>`,
          });
        }
      }

      res.status(201).json({request: created});
    },
  );

  // Citizen: Cancel own pending phone number change request
  app.delete(
    '/api/auth/phone-change-requests/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const requestId = Number(req.params.id);
      if (!Number.isFinite(requestId)) {
        res.status(400).json({error: 'Invalid request ID'});
        return;
      }
      const existing = (await db
        .select()
        .from(phoneChangeRequests)
        .where(eq(phoneChangeRequests.id, requestId)))[0];
      if (!existing || existing.userId !== req.user!.id) {
        res.status(404).json({error: 'Phone change request not found.'});
        return;
      }
      if (existing.status !== 'pending') {
        res.status(400).json({error: 'Only pending requests can be cancelled.'});
        return;
      }
      (await db.delete(phoneChangeRequests).where(eq(phoneChangeRequests.id, requestId)));
      broadcastPhoneChangeUpdated(req.user!.id);
      res.json({ok: true});
    },
  );

  // User: View Kenyan National ID / Maisha Namba verification status & audit history
  app.get(
    '/api/auth/national-id/status',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const rows = await db
        .select()
        .from(nationalIdVerifications)
        .where(eq(nationalIdVerifications.userId, user.id))
        .orderBy(desc(nationalIdVerifications.id))
        .limit(10);

      const reviewerIds = Array.from(
        new Set(rows.map((r) => r.reviewedById).filter((id): id is number => Boolean(id))),
      );
      const reviewerRows =
        reviewerIds.length > 0
          ? await db
              .select({id: users.id, name: users.name})
              .from(users)
              .where(inArray(users.id, reviewerIds))
          : [];
      const reviewerMap = new Map(reviewerRows.map((u) => [u.id, u.name]));

      res.json({
        nationalId: user.nationalId,
        nationalIdStatus: user.nationalIdStatus || 'unverified',
        nationalIdKind: user.nationalIdKind || '',
        nationalIdVerifiedAt: user.nationalIdVerifiedAt || null,
        nationalIdVerifiedMethod: user.nationalIdVerifiedMethod || null,
        nationalIdCardUrl: user.nationalIdCardUrl || null,
        requests: rows.map((r) => ({
          ...r,
          matchConfidence: null,
          summary: r.summary ? stripBiometricPercentageText(r.summary) : r.summary,
          reviewerName: r.reviewedById ? reviewerMap.get(r.reviewedById) || null : null,
        })),
      });
    },
  );

  // User: Fast local OCR extraction of Kenyan National ID (7-8 digits) or Maisha Namba (9 digits) + portrait check from front ID photo
  app.post(
    '/api/auth/national-id/extract',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const {idCardDataUrl} = (req.body || {}) as {idCardDataUrl?: unknown};
      try {
        const extracted = await extractFrontIdDetails({idCardDataUrl});
        res.json(extracted);
      } catch (err) {
        const statusCode = err instanceof FaceVerificationError ? err.statusCode : 400;
        res.status(statusCode).json({
          error:
            err instanceof Error
              ? err.message
              : 'Could not read details from the uploaded front ID photo.',
        });
      }
    },
  );

  // User: Fast Kenyan National ID / Maisha Namba verification (OCR + portrait match + permanent AES-256 encrypted storage for future requests)
  app.post(
    '/api/auth/national-id/verify',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !Object.values(user.permissions).some(Boolean)) {
        res.status(403).json({
          error: 'Read-only monitor accounts cannot submit identity verifications.',
        });
        return;
      }

      if (user.nationalIdStatus === 'verified') {
        res.status(409).json({
          error: 'Your Kenyan National ID / Maisha Namba is already verified.',
        });
        return;
      }

      const pendingExisting = (await db
        .select({id: nationalIdVerifications.id})
        .from(nationalIdVerifications)
        .where(
          and(
            eq(nationalIdVerifications.userId, user.id),
            eq(nationalIdVerifications.status, 'pending_review'),
          ),
        )
        .limit(1))[0];
      if (pendingExisting) {
        res.status(409).json({
          error:
            'You already have a National ID verification in the admin review queue. Cancel the pending submission first if you want to submit new photos.',
        });
        return;
      }

      const {nationalId, idCardDataUrl, selfieDataUrl, consentAccepted, source, selfieSource} = (req.body || {}) as {
        nationalId?: string;
        idCardDataUrl?: unknown;
        selfieDataUrl?: unknown;
        consentAccepted?: boolean;
        source?: string;
        selfieSource?: string;
      };

      if (source === 'upload' || selfieSource === 'upload') {
        res.status(400).json({
          error: 'Live selfie verification requires your live camera. Uploading a saved selfie photo is not permitted.',
        });
        return;
      }

      if (consentAccepted !== true) {
        res.status(400).json({
          error:
            'You must confirm consent for automated ID matching and encrypted storage of your ID photos for future service activities.',
        });
        return;
      }

      const existingId = (user.nationalId || '').trim();
      const rawSubmittedId = typeof nationalId === 'string' ? nationalId.trim() : '';

      if (
        existingId &&
        rawSubmittedId &&
        rawSubmittedId.replace(/[\s,-]/g, '') !== existingId
      ) {
        res.status(403).json({
          error: 'National ID is locked once set and must match the ID registered on your account.',
        });
        return;
      }

      if (existingId || rawSubmittedId) {
        const preCheck = validateKenyanNationalId(existingId || rawSubmittedId);
        if (!preCheck.valid) {
          res.status(400).json({error: preCheck.error});
          return;
        }
        const preDup = await findDuplicateUser('', '', preCheck.normalized, user.id);
        if (preDup) {
          res.status(409).json({error: `An account with this ${preDup} already exists.`});
          return;
        }
      }

      const hasSelfie = typeof selfieDataUrl === 'string' && selfieDataUrl.trim().length > 0;
      let storedUrls: {idCardUrl: string; selfieUrl: string | null} | null = null;
      try {
        let matchStatus: NationalIdVerificationRecordStatus;
        let decisionMode: NationalIdDecisionMode;
        let matchConfidence: number | null = null;
        let idFaceDetected = false;
        let livenessPassed = false;
        let summary = '';
        let extractedOcrId: string | null = null;
        let idCardParsedForStore: ReturnType<typeof parseIdCardImageDataUrl> | null = null;
        let selfieParsedForStore: Awaited<ReturnType<typeof verifyIdCardAgainstSelfie>>['selfieParsed'] | null = null;

        if (hasSelfie) {
          const match = await verifyIdCardAgainstSelfie({
            idCardDataUrl,
            selfieDataUrl,
            mode: 'auto',
          });
          matchStatus = match.status;
          decisionMode = match.decisionMode;
          matchConfidence = match.confidence;
          idFaceDetected = match.idFaceDetected;
          livenessPassed = match.livenessPassed;
          summary = match.summary;
          extractedOcrId = match.ocrExtraction.extractedIdNumber;
          idCardParsedForStore = match.idCardParsed;
          selfieParsedForStore = match.selfieParsed;
        } else {
          idCardParsedForStore = parseIdCardImageDataUrl(idCardDataUrl);
          const frontDetails = await extractFrontIdDetails({idCardDataUrl});
          extractedOcrId = frontDetails.extractedIdNumber;
          idFaceDetected = frontDetails.portraitDetected;
          if (!frontDetails.portraitDetected && !frontDetails.extractedIdNumber && !existingId && !rawSubmittedId) {
            throw new FaceVerificationError(
              frontDetails.issueSummary ||
                'Could not read the ID number or portrait on the front of the ID card. Upload a clear, glare-free photo of the card front.',
              400,
            );
          }
          // Evaluate after checking candidate ID below
          matchStatus = 'pending_review';
          decisionMode = 'auto_queued';
        }

        const candidateId = existingId || rawSubmittedId || extractedOcrId || '';
        const idCheck = validateKenyanNationalId(candidateId);
        if (!idCheck.valid || !idCheck.kind) {
          res.status(400).json({
            error:
              'Could not extract a valid Kenyan National ID or Maisha Namba from the front ID photo. Upload a clearer photo of the front of the card or enter the ID number manually.',
          });
          return;
        }

        const dup = await findDuplicateUser('', '', idCheck.normalized, user.id);
        if (dup) {
          res.status(409).json({error: `An account with this ${dup} already exists.`});
          return;
        }

        if (!hasSelfie) {
          const ocrMatches = !extractedOcrId || extractedOcrId === idCheck.normalized;
          const verifiedFromFrontPhoto = Boolean(
            ocrMatches && (idFaceDetected || extractedOcrId === idCheck.normalized),
          );
          if (verifiedFromFrontPhoto) {
            matchStatus = 'verified';
            decisionMode = 'auto_verified';
            summary =
              'Kenyan National ID verified automatically from your uploaded front ID card photo. Your encrypted ID photo is retained securely for future requests.';
          } else {
            matchStatus = 'pending_review';
            decisionMode = 'auto_queued';
            summary =
              extractedOcrId && extractedOcrId !== idCheck.normalized
                ? 'Uploaded ID card number differed from the entered ID number; queued for administrator review.'
                : 'Uploaded ID card photo stored securely and queued for administrator confirmation.';
          }
        }

        const now = new Date().toISOString();
        const expiresAt = now;
        const isPendingReview = matchStatus === 'pending_review';

        // Always encrypt and retain uploaded ID photos securely at rest for future requests and audit
        if (selfieParsedForStore) {
          storedUrls = await storeEncryptedIdDocPair({
            idCard: idCardParsedForStore!,
            selfie: selfieParsedForStore,
          });
        } else {
          const idCardName = `idcard-${crypto.randomUUID()}${idCardParsedForStore!.ext}`;
          await putStoredFile(
            'id_docs',
            idCardName,
            idCardParsedForStore!.buffer,
            idCardParsedForStore!.mimeType,
          );
          storedUrls = {
            idCardUrl: `/api/id-docs/${encodeURIComponent(idCardName)}`,
            selfieUrl: null,
          };
        }

        const {record, refreshedUser} = await runTransaction(async (tx) => {
          const inserted = (await tx
            .insert(nationalIdVerifications)
            .values({
              userId: user.id,
              nationalIdNumber: idCheck.normalized,
              idKind: idCheck.kind!,
              idCardImageUrl: storedUrls!.idCardUrl,
              selfieSnapshotUrl: storedUrls!.selfieUrl,
              status: matchStatus,
              decisionMode,
              matchConfidence,
              idFaceDetected,
              livenessPassed,
              summary,
              consentAcceptedAt: now,
              photoDeletedAt: null,
              photoDeletionReason: null,
              reviewedById: null,
              reviewNote: '',
              reviewedAt: null,
              expiresAt,
              createdAt: now,
              completedAt: isPendingReview ? null : now,
            })
            .returning())[0];

          const nextStatus: NationalIdStatus =
            matchStatus === 'verified'
              ? 'verified'
              : matchStatus === 'rejected'
                ? 'rejected'
                : 'pending_review';

          const updatedUser = (await tx
            .update(users)
            .set({
              nationalId: idCheck.normalized,
              nationalIdKind: idCheck.kind!,
              nationalIdStatus: nextStatus,
              nationalIdVerifiedAt: nextStatus === 'verified' ? now : null,
              nationalIdVerifiedMethod: nextStatus === 'verified' ? 'auto_biometric' : null,
              biometricConsentAt: now,
              consentVersion: user.consentVersion || CONSENT_POLICY_VERSION,
              ...(nextStatus === 'verified' ? {nationalIdCardUrl: storedUrls!.idCardUrl} : {}),
            })
            .where(eq(users.id, user.id))
            .returning())[0];

          return {record: inserted, refreshedUser: updatedUser};
        });

        storedUrls = null; // committed
        invalidateAuthUserCache(user.id);
        broadcastNationalIdVerificationUpdated(user.id);
        void recordComplianceAudit({
          req,
          actorUserId: user.id,
          targetUserId: user.id,
          category: 'consent',
          action: 'national_id_submitted',
          summary: `Submitted ${formatKenyanNationalIdKind(idCheck.kind)} verification with consent and encrypted storage (status: ${record.status}).`,
        });

        if (isPendingReview) {
          const branding = await getBrandingPayload();
          const reviewers = await getStaffUsersByRight('canManageUsers', user.id);
          if (reviewers.length > 0) {
            void sendPushToUsers(
              reviewers.map((r) => r.id),
              {
                title: `ID Review Queued: ${user.name}`,
                body: `${user.name} submitted a ${formatKenyanNationalIdKind(idCheck.kind)} requiring visual review.`,
                url: '/admin/verifications',
                tag: 'admin-verifications',
              },
            );
          }
          for (const adm of reviewers) {
            if (adm.emailNotifications) {
              void sendEmailNotification({
                to: adm.email,
                subject: `[${branding.appName}] National ID Review Queued: ${user.name}`,
                text: `${user.name} submitted a ${formatKenyanNationalIdKind(idCheck.kind)} verification that was routed to the Admin review queue. Encrypted ID photos remain securely retained for service requests.`,
                html: `<p>Hello <strong>${escapeHtml(adm.name)}</strong>,</p><p><strong>${escapeHtml(user.name)}</strong> submitted a ${escapeHtml(formatKenyanNationalIdKind(idCheck.kind))} verification that requires visual review under <strong>Admin Console &rarr; Verifications</strong>.</p><p>Uploaded ID photos stay encrypted and saved securely for future centre requests.</p>`,
              });
            }
          }
        }

        res.status(201).json({
          verification: {
            ...record,
            matchConfidence: null,
            summary: record.summary ? stripBiometricPercentageText(record.summary) : record.summary,
          },
          user: await serializeUser(refreshedUser),
        });
      } catch (err) {
        if (storedUrls) {
          await deleteIdDocFiles([storedUrls.idCardUrl, storedUrls.selfieUrl]);
        }
        const statusCode = err instanceof FaceVerificationError ? err.statusCode : 400;
        if (!(err instanceof FaceVerificationError)) {
          console.error('National ID verification error:', err);
        }
        res.status(statusCode).json({
          error:
            err instanceof FaceVerificationError
              ? err.message
              : 'National ID verification failed. Please retry in clear, even lighting.',
        });
      }
    },
  );

  // User: Cancel own pending National ID verification and immediately delete temporary ID & selfie photos
  app.delete(
    '/api/auth/national-id/requests/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const requestId = Number(req.params.id);
      if (!Number.isFinite(requestId)) {
        res.status(400).json({error: 'Invalid verification request ID'});
        return;
      }

      const existing = (await db
        .select()
        .from(nationalIdVerifications)
        .where(eq(nationalIdVerifications.id, requestId)))[0];
      if (!existing || existing.userId !== req.user!.id) {
        res.status(404).json({error: 'National ID verification request not found.'});
        return;
      }
      if (existing.status !== 'pending_review') {
        res.status(400).json({error: 'Only pending review requests can be cancelled.'});
        return;
      }

      await deleteIdDocFiles([existing.idCardImageUrl, existing.selfieSnapshotUrl]);
      const now = new Date().toISOString();

      const updatedUser = await runTransaction(async (tx) => {
        await tx
          .update(nationalIdVerifications)
          .set({
            status: 'cancelled',
            decisionMode: 'cancelled',
            idCardImageUrl: null,
            selfieSnapshotUrl: null,
            photoDeletedAt: existing.photoDeletedAt || now,
            photoDeletionReason: 'cancelled',
            completedAt: now,
          })
          .where(eq(nationalIdVerifications.id, requestId));

        if (req.user!.nationalIdStatus === 'pending_review') {
          return (await tx
            .update(users)
            .set({nationalIdStatus: 'unverified'})
            .where(eq(users.id, req.user!.id))
            .returning())[0];
        }
        return (await tx.select().from(users).where(eq(users.id, req.user!.id)))[0]!;
      });

      invalidateAuthUserCache(req.user!.id);
      broadcastNationalIdVerificationUpdated(req.user!.id);
      void recordComplianceAudit({
        req,
        actorUserId: req.user!.id,
        targetUserId: req.user!.id,
        category: 'erasure',
        action: 'national_id_request_cancelled',
        summary: `Cancelled pending National ID submission #${requestId} and erased its encrypted photos.`,
      });
      res.json({ok: true, user: await serializeUser(updatedUser)});
    },
  );

  // Public Department Profile Page Data (no auth required; checks optional token for isJoined)
  app.get('/api/public/departments/:slug', async (req: Request, res: Response) => {
    const dept = await getDepartmentBySlug(String(req.params.slug));
    if (!dept || dept.isGeneral || getDeptRoomType(dept) === 'custom' || !dept.isApproved) {
      res.status(404).json({error: 'Department not found'});
      return;
    }

    const joinedCount =
      (await db
        .select({count: sql<number>`cast(count(*) as integer)`})
        .from(userDepartments)
        .where(eq(userDepartments.departmentId, dept.id)))[0]?.count || 0;

    let isJoined = false;
    const {token: viewerToken} = extractRequestToken(req);
    if (viewerToken) {
      const payload = await verifyAccessToken(viewerToken);
      if (payload) {
        const viewer = await loadUserById(payload.uid);
        if (viewer) {
          const link = (await db
            .select()
            .from(userDepartments)
            .where(
              and(
                eq(userDepartments.userId, viewer.id),
                eq(userDepartments.departmentId, dept.id),
              ),
            ))[0];
          isJoined = Boolean(link);
        }
      }
    }

    const otherDepartments = (await db
      .select()
      .from(departments))
      .filter(
        (d) =>
          !d.isGeneral &&
          getDeptRoomType(d) === 'department' &&
          !d.isBlocked &&
          Boolean(d.isApproved) &&
          Boolean(d.isPublic) &&
          d.id !== dept.id,
      )
      .map((d) => ({
        id: d.id,
        slug: d.slug,
        name: d.name,
        shortCode: d.shortCode,
        logoUrl: d.logoUrl,
        counterNumber: d.counterNumber,
        officeLocation: d.officeLocation,
      }));

    res.json({
      department: {
        id: dept.id,
        slug: dept.slug,
        name: dept.name,
        shortCode: dept.shortCode,
        description: dept.description,
        rules: dept.rules,
        companyEmail: dept.companyEmail,
        companyPhone: dept.companyPhone,
        registrationNumber: dept.registrationNumber,
        officeLocation: dept.officeLocation,
        counterNumber: dept.counterNumber,
        floorWing: dept.floorWing,
        serviceHours: dept.serviceHours,
        servicesOffered: dept.servicesOffered,
        logoUrl: dept.logoUrl,
        accentColor: dept.accentColor,
        isPublic: Boolean(dept.isPublic),
        isBlocked: Boolean(dept.isBlocked),
        requiresFaceVerification: Boolean(dept.requiresFaceVerification),
      },
      joinedCount,
      isJoined,
      otherDepartments,
      branding: await getBrandingPayload(),
    });
  });

  const departmentLiveGuideLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 20,
    keyPrefix: 'dept-live-guide',
    keyGenerator: (req) => String((req as AuthenticatedRequest).user?.id || getClientIp(req)),
  });

  // Live Official Guide for Public Department Page (async scrape from official site/Wikidata, strictly DB-derived)
  app.get(
    '/api/public/departments/:slug/live-guide',
    departmentLiveGuideLimiter,
    async (req: Request, res: Response) => {
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept || dept.isGeneral || getDeptRoomType(dept) === 'custom' || !dept.isApproved) {
        res.status(404).json({error: 'Department not found'});
        return;
      }
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      try {
        const guide = await fetchDepartmentLiveGuide({
          name: dept.name,
          shortCode: dept.shortCode,
          companyEmail: dept.companyEmail,
          forceRefresh,
        });
        res.setHeader('Cache-Control', forceRefresh ? 'no-store' : 'public, max-age=180');
        res.json(guide);
      } catch {
        res.json({
          found: false,
          fetchedAt: new Date().toISOString(),
          contactEmails: [],
          contactPhones: [],
          services: [],
          requirements: [],
          updates: [],
          faqs: [],
          helpfulLinks: [],
        });
      }
    },
  );

  // Channels visible to current user (citizens see #general + joined departments + invited custom rooms)
  app.get('/api/channels', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const allDepts = (await db
      .select()
      .from(departments))
      .filter((d) => d.isGeneral || Boolean(d.isApproved));

    const customMembershipRows = (await db
      .select({channelId: roomMembers.channelId})
      .from(roomMembers)
      .where(eq(roomMembers.userId, user.id)));
    const myCustomRoomIds = new Set(customMembershipRows.map((r) => r.channelId));

    let joinedDeptIds = new Set<number>();
    if (user.role === 'citizen') {
      const subRows = (await db
        .select({departmentId: userDepartments.departmentId})
        .from(userDepartments)
        .where(eq(userDepartments.userId, user.id)));
      joinedDeptIds = new Set(subRows.map((r) => r.departmentId));

      // Also keep any department where the citizen already has conversation messages
      const msgDepts = (await db
        .select({channelId: messages.channelId})
        .from(messages)
        .where(eq(messages.citizenId, user.id)));
      for (const m of msgDepts) {
        joinedDeptIds.add(m.channelId);
      }
    }

    // Centre chatrooms (#general + custom): admin sees all; others see unblocked rooms that are public or where they are a member.
    // Department desks: officers see ONLY their own room; citizens see joined departments; managers/admins see all approved.
    const visibleDepts = allDepts.filter((d) => {
      const rt = getDeptRoomType(d);
      if (rt === 'general' || rt === 'custom') {
        if (user.role === 'admin' || hasAdminRight(user, 'canManageChatrooms')) return true;
        if (d.isBlocked) return false;
        return Boolean(d.isPublic) || myCustomRoomIds.has(d.id);
      }
      if (user.role === 'department') return d.id === user.departmentId;
      if (user.role === 'citizen') return joinedDeptIds.has(d.id);
      return true;
    });

    const visibleRoomIds = visibleDepts.map((d) => d.id);
    const roomChannelIds = visibleDepts
      .filter((d) => {
        const rt = getDeptRoomType(d);
        return rt === 'general' || rt === 'custom';
      })
      .map((d) => d.id);
    const deptChannelIds = visibleDepts
      .filter((d) => getDeptRoomType(d) === 'department')
      .map((d) => d.id);

    const [
      channelMsgCountRows,
      roomMemberCountRows,
      citizenMsgCountRows,
      staffThreadRows,
      joinedClientRows,
    ] = await Promise.all([
      visibleRoomIds.length > 0
        ? db
            .select({
              channelId: messages.channelId,
              count: sql<number>`cast(count(*) as integer)`,
            })
            .from(messages)
            .where(inArray(messages.channelId, visibleRoomIds))
            .groupBy(messages.channelId)
        : Promise.resolve([]),
      roomChannelIds.length > 0
        ? db
            .select({
              channelId: roomMembers.channelId,
              count: sql<number>`cast(count(*) as integer)`,
            })
            .from(roomMembers)
            .where(inArray(roomMembers.channelId, roomChannelIds))
            .groupBy(roomMembers.channelId)
        : Promise.resolve([]),
      user.role === 'citizen' && deptChannelIds.length > 0
        ? db
            .select({
              channelId: messages.channelId,
              count: sql<number>`cast(count(*) as integer)`,
            })
            .from(messages)
            .where(and(inArray(messages.channelId, deptChannelIds), eq(messages.citizenId, user.id)))
            .groupBy(messages.channelId)
        : Promise.resolve([]),
      user.role !== 'citizen' && deptChannelIds.length > 0
        ? db
            .select({
              channelId: messages.channelId,
              citizenId: messages.citizenId,
              hasOpen: sql<number>`max(case when ${messages.status} = 'open' then 1 else 0 end)`,
            })
            .from(messages)
            .where(and(inArray(messages.channelId, deptChannelIds), isNotNull(messages.citizenId)))
            .groupBy(messages.channelId, messages.citizenId)
        : Promise.resolve([]),
      user.role !== 'citizen' && deptChannelIds.length > 0
        ? db
            .select({
              departmentId: userDepartments.departmentId,
              userId: userDepartments.userId,
            })
            .from(userDepartments)
            .where(inArray(userDepartments.departmentId, deptChannelIds))
        : Promise.resolve([]),
    ]);

    const channelMsgCountMap = new Map(channelMsgCountRows.map((r) => [r.channelId, r.count]));
    const roomMemberCountMap = new Map(roomMemberCountRows.map((r) => [r.channelId, r.count]));
    const citizenMsgCountMap = new Map(citizenMsgCountRows.map((r) => [r.channelId, r.count]));

    const openThreadsByDept = new Map<number, Set<number>>();
    const clientsByDept = new Map<number, Set<number>>();
    for (const j of joinedClientRows) {
      let set = clientsByDept.get(j.departmentId);
      if (!set) {
        set = new Set();
        clientsByDept.set(j.departmentId, set);
      }
      set.add(j.userId);
    }
    for (const row of staffThreadRows) {
      if (!row.citizenId) continue;
      let clientSet = clientsByDept.get(row.channelId);
      if (!clientSet) {
        clientSet = new Set();
        clientsByDept.set(row.channelId, clientSet);
      }
      clientSet.add(row.citizenId);
      if (Number(row.hasOpen) === 1) {
        let openSet = openThreadsByDept.get(row.channelId);
        if (!openSet) {
          openSet = new Set();
          openThreadsByDept.set(row.channelId, openSet);
        }
        openSet.add(row.citizenId);
      }
    }

    const enriched = visibleDepts.map((dept) => {
      const roomType = getDeptRoomType(dept);
      const isPublic = Boolean(dept.isPublic);
      let messageCount = 0;
      let openInquiries = 0;
      let clientCount = 0;
      let memberCount = 0;

      if (roomType === 'general' || roomType === 'custom') {
        messageCount = channelMsgCountMap.get(dept.id) || 0;
        memberCount = roomMemberCountMap.get(dept.id) || 0;
        clientCount = memberCount;
      } else if (user.role === 'citizen') {
        messageCount = citizenMsgCountMap.get(dept.id) || 0;
      } else {
        messageCount = channelMsgCountMap.get(dept.id) || 0;
        openInquiries = openThreadsByDept.get(dept.id)?.size || 0;
        clientCount = clientsByDept.get(dept.id)?.size || 0;
      }

      return {
        ...dept,
        roomType,
        isPublic,
        isBlocked: Boolean(dept.isBlocked),
        requiresFaceVerification: Boolean(dept.requiresFaceVerification),
        messageCount,
        openInquiries,
        clientCount,
        memberCount,
      };
    });

    const availableDepartments =
      user.role === 'citizen'
        ? allDepts
            .filter(
              (d) =>
                !d.isGeneral &&
                getDeptRoomType(d) === 'department' &&
                !d.isBlocked &&
                Boolean(d.isPublic),
            )
            .map((d) => ({
              ...d,
              roomType: 'department' as const,
              isPublic: Boolean(d.isPublic),
              isBlocked: false,
              requiresFaceVerification: Boolean(d.requiresFaceVerification),
              isJoined: joinedDeptIds.has(d.id),
            }))
        : [];

    res.json({
      channels: enriched,
      availableDepartments,
      branding: await getBrandingPayload(),
      onlineUserIds: getOnlineUserIds(),
    });
  });

  // Bulk save citizen department subscriptions (onboarding & discover picker)
  app.post(
    '/api/channels/subscriptions',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role !== 'citizen') {
        res.status(403).json({
          error: 'Department subscriptions apply to citizen accounts.',
        });
        return;
      }
      const {departmentIds, replace} = req.body as {
        departmentIds?: number[];
        replace?: boolean;
      };
      const requestedIds = Array.isArray(departmentIds)
        ? departmentIds.filter((id) => Number.isFinite(Number(id))).map((id) => Number(id))
        : [];

      const validDepts =
        requestedIds.length > 0
          ? (await db
              .select({id: departments.id})
              .from(departments)
              .where(
                and(
                  inArray(departments.id, requestedIds),
                  eq(departments.isGeneral, false),
                  eq(departments.roomType, 'department'),
                  eq(departments.isApproved, true),
                  eq(departments.isBlocked, false),
                ),
              ))
          : [];

      const now = new Date().toISOString();
      if (replace) {
        (await db.delete(userDepartments).where(eq(userDepartments.userId, user.id)));
      }
      for (const d of validDepts) {
        (await db.insert(userDepartments)
          .values({
            userId: user.id,
            departmentId: d.id,
            createdAt: now,
          })
          .onConflictDoNothing());
        broadcastDepartmentUpdated(d.id);
      }

      res.json({ok: true, subscribedDepartmentIds: validDepts.map((d) => d.id)});
    },
  );

  // Join a department (adds department to citizen's personal chats)
  app.post(
    '/api/departments/:slug/join',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept || dept.isGeneral || getDeptRoomType(dept) === 'custom' || !dept.isApproved) {
        res.status(404).json({error: 'Department not found or pending approval.'});
        return;
      }
      if (user.role !== 'citizen') {
        res.status(403).json({
          error: 'Only citizen accounts join department chats.',
        });
        return;
      }
      if (dept.isBlocked) {
        res.status(403).json({
          error: 'This department room is currently blocked by the centre administrator.',
        });
        return;
      }

      (await db.insert(userDepartments)
        .values({
          userId: user.id,
          departmentId: dept.id,
          createdAt: new Date().toISOString(),
        })
        .onConflictDoNothing());

      broadcastDepartmentUpdated(dept.id);
      res.json({ok: true, joined: true, department: dept});
    },
  );

  // Leave / remove a department from citizen sidebar list and delete their personal messages
  app.delete(
    '/api/departments/:slug/join',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role !== 'citizen') {
        res.status(403).json({error: 'Only citizen accounts manage department memberships.'});
        return;
      }
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept || dept.isGeneral || getDeptRoomType(dept) === 'custom') {
        res.status(404).json({error: 'Department not found'});
        return;
      }

      const personalMsgs = (await db
        .select({id: messages.id})
        .from(messages)
        .where(and(eq(messages.channelId, dept.id), eq(messages.citizenId, user.id))));

      for (const m of personalMsgs) {
        await unlinkMediaForMessage(m.id);
      }

      await runTransaction(async (tx) => {
        (await tx.delete(messages)
          .where(and(eq(messages.channelId, dept.id), eq(messages.citizenId, user.id))));
        (await tx.delete(userDepartments)
          .where(
            and(eq(userDepartments.userId, user.id), eq(userDepartments.departmentId, dept.id)),
          ));
      });

      for (const m of personalMsgs) {
        await broadcastMessageDeleted({
          messageId: m.id,
          channelId: dept.id,
          channelIsGeneral: false,
          citizenId: user.id,
        });
      }
      broadcastDepartmentUpdated(dept.id);

      res.json({ok: true, joined: false, deletedMessages: personalMsgs.length});
    },
  );

  // Delete citizen's personal chats inside a department room while keeping membership
  app.delete(
    '/api/departments/:slug/my-chats',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role !== 'citizen') {
        res.status(403).json({error: 'Only citizen accounts can clear personal inquiry threads.'});
        return;
      }
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept || dept.isGeneral) {
        res.status(404).json({error: 'Department not found'});
        return;
      }

      const personalMsgs = (await db
        .select({id: messages.id})
        .from(messages)
        .where(and(eq(messages.channelId, dept.id), eq(messages.citizenId, user.id))));

      for (const m of personalMsgs) {
        await unlinkMediaForMessage(m.id);
      }

      (await db.delete(messages)
        .where(and(eq(messages.channelId, dept.id), eq(messages.citizenId, user.id))));

      for (const m of personalMsgs) {
        await broadcastMessageDeleted({
          messageId: m.id,
          channelId: dept.id,
          channelIsGeneral: false,
          citizenId: user.id,
        });
      }
      broadcastDepartmentUpdated(dept.id);

      res.json({ok: true, deletedMessages: personalMsgs.length});
    },
  );

  // Department Settings: Fetch assigned department details (department officer or primary admin)
  app.get(
    '/api/departments/:slug/settings',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept || dept.isGeneral) {
        res.status(404).json({error: 'Department not found'});
        return;
      }

      const canManageDepts = hasAdminRight(user, 'canManageDepartments');
      if (
        !canManageDepts &&
        (user.role !== 'department' || user.departmentId !== dept.id)
      ) {
        res.status(403).json({
          error: 'Only assigned department officers or authorized centre managers can view desk settings.',
        });
        return;
      }

      res.json({
        department: {
          ...dept,
          requiresFaceVerification: Boolean(dept.requiresFaceVerification),
        },
      });
    },
  );

  // Department Settings: Update counter number, location, hours, services, contact & logo
  app.patch(
    '/api/departments/:slug/settings',
    requireAuth,
    logoUpload.single('logo'),
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept || dept.isGeneral) {
        res.status(404).json({error: 'Department not found'});
        return;
      }
      const canManageDepts = hasAdminRight(user, 'canManageDepartments');
      if (!dept.isApproved && !canManageDepts) {
        res.status(403).json({
          error: 'This department desk is pending approval by the centre administrator or manager.',
        });
        return;
      }

      if (
        !canManageDepts &&
        (user.role !== 'department' || user.departmentId !== dept.id)
      ) {
        res.status(403).json({
          error: 'Only assigned department officers or authorized centre managers can update this department.',
        });
        return;
      }
      if (dept.isBlocked && !canManageDepts) {
        res.status(403).json({
          error: 'This department desk is currently blocked by the centre administrator.',
        });
        return;
      }

      const body = req.body as {
        name?: string;
        shortCode?: string;
        description?: string;
        rules?: string;
        companyEmail?: string;
        companyPhone?: string;
        officeLocation?: string;
        counterNumber?: string;
        floorWing?: string;
        serviceHours?: string;
        servicesOffered?: string;
        accentColor?: string;
        requiresFaceVerification?: boolean | string;
      };

      const deptSettingsCheck = validateCleanFields([
        {label: 'Department name', value: body.name},
        {label: 'Short code', value: body.shortCode},
        {label: 'Description', value: body.description},
        {label: 'Room rules', value: body.rules},
        {label: 'Counter number', value: body.counterNumber},
        {label: 'Floor or wing', value: body.floorWing},
        {label: 'Service hours', value: body.serviceHours},
        {label: 'Services offered', value: body.servicesOffered},
      ]);
      if (!deptSettingsCheck.allowed) {
        res.status(400).json({error: deptSettingsCheck.reason});
        return;
      }

      const updates: Partial<typeof departments.$inferInsert> = {};
      if (typeof body.name === 'string' && body.name.trim()) {
        updates.name = body.name.trim().slice(0, 100);
      }
      if (typeof body.shortCode === 'string' && body.shortCode.trim()) {
        updates.shortCode = body.shortCode.trim().toUpperCase().slice(0, 6);
      }
      if (typeof body.description === 'string' && body.description.trim()) {
        updates.description = body.description.trim().slice(0, 600);
      }
      if (typeof body.rules === 'string') {
        updates.rules = body.rules.replace(/\r\n/g, '\n').trim().slice(0, 6000);
      }
      if (typeof body.companyEmail === 'string') {
        const clean = body.companyEmail.trim().toLowerCase();
        if (clean && !clean.includes('@')) {
          res.status(400).json({error: 'Enter a valid official department email address.'});
          return;
        }
        updates.companyEmail = clean || null;
      }
      if (typeof body.companyPhone === 'string') {
        const rawPhone = body.companyPhone.trim();
        if (rawPhone) {
          const phoneCheck = validateKenyanSupportPhone(rawPhone);
          if (!phoneCheck.valid) {
            res.status(400).json({error: phoneCheck.error});
            return;
          }
          updates.companyPhone = phoneCheck.normalized;
        } else {
          updates.companyPhone = null;
        }
      }
      const centerBranding = await getBrandingPayload();
      const configuredCenterLoc = centerBranding.centerLocation.trim();
      if (configuredCenterLoc) {
        updates.officeLocation = configuredCenterLoc;
      } else if (typeof body.officeLocation === 'string') {
        updates.officeLocation = body.officeLocation.trim().slice(0, 120) || null;
      }
      if (typeof body.counterNumber === 'string') {
        updates.counterNumber = body.counterNumber.trim().slice(0, 40);
      }
      if (typeof body.floorWing === 'string') {
        updates.floorWing = body.floorWing.trim().slice(0, 80);
      }
      if (typeof body.serviceHours === 'string') {
        updates.serviceHours = body.serviceHours.trim().slice(0, 100);
      }
      if (typeof body.servicesOffered === 'string') {
        updates.servicesOffered = body.servicesOffered.trim().slice(0, 1200);
      }
      if (typeof body.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)) {
        updates.accentColor = body.accentColor;
      }
      if (body.requiresFaceVerification !== undefined) {
        const rawReq = body.requiresFaceVerification;
        if (rawReq === true || rawReq === 'true' || rawReq === '1') {
          updates.requiresFaceVerification = true;
        } else if (rawReq === false || rawReq === 'false' || rawReq === '0' || rawReq === '') {
          updates.requiresFaceVerification = false;
        }
      }
      if (req.file) {
        updates.logoUrl = `/api/logos/${encodeURIComponent(req.file.filename)}`;
      }

      if (Object.keys(updates).length > 0) {
        (await db.update(departments).set(updates).where(eq(departments.id, dept.id)));
        broadcastDepartmentUpdated(dept.id);
      }

      const updated = (await db.select().from(departments).where(eq(departments.id, dept.id)))[0]!;
      res.json({
        department: {
          ...updated,
          requiresFaceVerification: Boolean(updated.requiresFaceVerification),
        },
      });
    },
  );

  // Fetch room rules & description for #general, department room, or custom chatroom
  app.get(
    '/api/channels/:slug/rules',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      const roomType = dept ? getDeptRoomType(dept) : 'department';
      const canManageDepts = hasAdminRight(user, 'canManageDepartments');
      if (!dept || (!dept.isGeneral && !dept.isApproved && !canManageDepts)) {
        res.status(404).json({error: 'Room not found'});
        return;
      }
      if (roomType === 'general' || roomType === 'custom') {
        if (!await canUserAccessCentreRoom(dept, user)) {
          res.status(403).json({error: 'You do not have access to this chatroom.'});
          return;
        }
      } else if (user.role === 'department' && user.departmentId !== dept.id) {
        res.status(403).json({
          error: 'Department officers can only view their own department room or accessible centre chatrooms.',
        });
        return;
      }

      const memberCount =
        roomType === 'general' || roomType === 'custom'
          ? (await db
              .select({count: sql<number>`cast(count(*) as integer)`})
              .from(roomMembers)
              .where(eq(roomMembers.channelId, dept.id)))[0]?.count || 0
          : 0;

      res.json({
        channel: {
          ...dept,
          roomType,
          isPublic: Boolean(dept.isPublic),
          isBlocked: Boolean(dept.isBlocked),
          memberCount,
        },
      });
    },
  );

  // Update room rules, description & access visibility
  app.patch(
    '/api/channels/:slug/rules',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept) {
        res.status(404).json({error: 'Room not found'});
        return;
      }
      const roomType = getDeptRoomType(dept);
      const canManageChatrooms = hasAdminRight(user, 'canManageChatrooms');
      const canManageDepartments = hasAdminRight(user, 'canManageDepartments');

      if (dept.isGeneral || roomType === 'custom') {
        if (!canManageChatrooms) {
          res.status(403).json({
            error: 'Only administrators or managers with Centre chatrooms rights can update this chatroom.',
          });
          return;
        }
      } else {
        const isAssignedOfficer = user.role === 'department' && user.departmentId === dept.id;
        if (!canManageDepartments && !isAssignedOfficer) {
          res.status(403).json({
            error: 'Only authorized managers or assigned department desk officers can edit this department room.',
          });
          return;
        }
        if (!dept.isApproved && !canManageDepartments) {
          res.status(403).json({
            error: 'This department desk is awaiting approval by centre management.',
          });
          return;
        }
        if (dept.isBlocked && !canManageDepartments) {
          res.status(403).json({
            error: 'This department room is currently blocked by centre management.',
          });
          return;
        }
      }

      const body = req.body as {
        name?: unknown;
        description?: unknown;
        rules?: unknown;
        isPublic?: unknown;
      };
      if (typeof body.description !== 'string' || typeof body.rules !== 'string') {
        res.status(400).json({error: 'Both description and rules text fields are required.'});
        return;
      }

      const rulesCheck = validateCleanFields([
        {label: 'Room name', value: typeof body.name === 'string' ? body.name : undefined},
        {label: 'Description', value: body.description},
        {label: 'Room rules', value: body.rules},
      ]);
      if (!rulesCheck.allowed) {
        res.status(400).json({error: rulesCheck.reason});
        return;
      }

      const updates: {name?: string; description: string; rules: string; isPublic?: boolean} = {
        description: body.description.trim().slice(0, 600),
        rules: body.rules.replace(/\r\n/g, '\n').trim().slice(0, 6000),
      };

      const canRenameRoom =
        dept.isGeneral || roomType === 'custom' ? canManageChatrooms : canManageDepartments;
      if (typeof body.name === 'string') {
        const cleanName = body.name.trim().replace(/^#+/, '').trim().slice(0, 120);
        if (canRenameRoom) {
          if (!cleanName) {
            res.status(400).json({error: 'Chatroom name cannot be empty.'});
            return;
          }
          updates.name = cleanName;
        } else if (cleanName && cleanName !== dept.name) {
          res.status(403).json({error: 'Only centre administrators or authorized managers can rename a room.'});
          return;
        }
      }

      if (typeof body.isPublic === 'boolean') {
        updates.isPublic = body.isPublic;
      }

      (await db.update(departments)
        .set(updates)
        .where(eq(departments.id, dept.id)));

      broadcastDepartmentUpdated(dept.id);

      const updated = (await db.select().from(departments).where(eq(departments.id, dept.id)))[0]!;
      const updatedRoomType = getDeptRoomType(updated);
      const memberCount =
        updatedRoomType === 'general' || updatedRoomType === 'custom'
          ? (await db
              .select({count: sql<number>`cast(count(*) as integer)`})
              .from(roomMembers)
              .where(eq(roomMembers.channelId, updated.id)))[0]?.count || 0
          : 0;
      res.json({
        channel: {
          ...updated,
          roomType: updatedRoomType,
          isPublic: Boolean(updated.isPublic),
          isBlocked: Boolean(updated.isBlocked),
          memberCount,
        },
      });
    },
  );

  // Inquiries summary inside a department channel (includes citizen phone & national ID for verification)
  type InquiryAccessState = 'oversight' | 'own' | 'unassigned' | 'assigned_other';
  type InquiryAccessDecision =
    | {
        allowed: true;
        state: 'oversight' | 'own';
        assignedOfficerId: number | null;
        ticket: typeof inquiryTickets.$inferSelect | null;
      }
    | {
        allowed: false;
        status: 403;
        code:
          | 'INQUIRY_DIFFERENT_DEPARTMENT'
          | 'INQUIRY_UNASSIGNED'
          | 'INQUIRY_ASSIGNED_OTHER';
        error: string;
        assignedOfficerId: number | null;
        ticket: typeof inquiryTickets.$inferSelect | null;
      };

  async function checkDepartmentInquiryAccess(
    user: NonNullable<AuthenticatedRequest['user']>,
    dept: typeof departments.$inferSelect,
    citizenId: number,
    preloadedTicket?: typeof inquiryTickets.$inferSelect | null,
  ): Promise<InquiryAccessDecision> {
    const ticket =
      preloadedTicket !== undefined
        ? preloadedTicket
        : ((
            await db
              .select()
              .from(inquiryTickets)
              .where(
                and(
                  eq(inquiryTickets.channelId, dept.id),
                  eq(inquiryTickets.citizenId, citizenId),
                ),
              )
              .limit(1)
          )[0] ?? null);
    const assignedOfficerId = ticket?.assignedOfficerId ?? null;

    if (user.role === 'admin' || user.role === 'manager') {
      return {allowed: true, state: 'oversight', assignedOfficerId, ticket};
    }
    if (user.role === 'department' && user.departmentId !== dept.id) {
      return {
        allowed: false,
        status: 403,
        code: 'INQUIRY_DIFFERENT_DEPARTMENT',
        error: 'You can only access inquiries in your assigned department.',
        assignedOfficerId,
        ticket,
      };
    }
    if (!assignedOfficerId) {
      return {
        allowed: false,
        status: 403,
        code: 'INQUIRY_UNASSIGNED',
        error: 'Claim this unassigned inquiry before opening or managing it.',
        assignedOfficerId: null,
        ticket,
      };
    }
    if (assignedOfficerId === user.id) {
      return {allowed: true, state: 'own', assignedOfficerId: user.id, ticket};
    }
    return {
      allowed: false,
      status: 403,
      code: 'INQUIRY_ASSIGNED_OTHER',
      error: 'This inquiry is assigned to another officer.',
      assignedOfficerId,
      ticket,
    };
  }

  app.get(
    '/api/channels/:slug/inquiries',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept) {
        res.status(404).json({error: 'Channel not found'});
        return;
      }
      if (dept.isGeneral || getDeptRoomType(dept) === 'custom') {
        res.json({inquiries: []});
        return;
      }
      if (!dept.isApproved) {
        res.status(403).json({error: 'Department desk is pending approval.'});
        return;
      }
      if (user.role === 'citizen') {
        res.status(403).json({error: 'Access denied'});
        return;
      }
      if (user.role === 'department' && user.departmentId !== dept.id) {
        res.status(403).json({error: 'You can only view inquiries in your assigned department'});
        return;
      }

      const threadAggregates = (await db
        .select({
          citizenId: messages.citizenId,
          messageCount: sql<number>`cast(count(*) as integer)`,
          latestId: sql<number>`cast(max(${messages.id}) as integer)`,
        })
        .from(messages)
        .where(and(eq(messages.channelId, dept.id), isNotNull(messages.citizenId)))
        .groupBy(messages.citizenId));

      const latestIds = threadAggregates
        .map((r) => r.latestId)
        .filter((id): id is number => typeof id === 'number' && id > 0);
      const latestMsgRows =
        latestIds.length > 0
          ? await db
              .select({
                id: messages.id,
                citizenId: messages.citizenId,
                content: messages.content,
                attachmentName: messages.attachmentName,
                createdAt: messages.createdAt,
                status: messages.status,
              })
              .from(messages)
              .where(inArray(messages.id, latestIds))
          : [];
      const latestMsgMap = new Map(latestMsgRows.map((m) => [m.id, m]));

      const citizenMap = new Map<
        number,
        {
          citizenId: number;
          lastMessage: string;
          lastMessageAt: string;
          messageCount: number;
          status: 'open' | 'resolved';
        }
      >();

      threadAggregates.sort((a, b) => (b.latestId || 0) - (a.latestId || 0));
      for (const agg of threadAggregates) {
        if (!agg.citizenId) continue;
        const latest = latestMsgMap.get(agg.latestId);
        if (!latest) continue;
        citizenMap.set(agg.citizenId, {
          citizenId: agg.citizenId,
          lastMessage: latest.content || latest.attachmentName || 'Attachment',
          lastMessageAt: latest.createdAt,
          messageCount: agg.messageCount,
          status: latest.status,
        });
      }

      // Also include joined clients who have not sent a message yet so Admin/Manager sees all clients
      const joinedRows = (await db
        .select({
          userId: userDepartments.userId,
          createdAt: userDepartments.createdAt,
        })
        .from(userDepartments)
        .where(eq(userDepartments.departmentId, dept.id)));

      for (const jr of joinedRows) {
        if (!citizenMap.has(jr.userId)) {
          citizenMap.set(jr.userId, {
            citizenId: jr.userId,
            lastMessage: 'Joined service desk (no messages yet)',
            lastMessageAt: jr.createdAt,
            messageCount: 0,
            status: 'open',
          });
        }
      }

      // Include any tickets transferred or created directly before a message exists
      const ticketRows = (await db
        .select()
        .from(inquiryTickets)
        .where(eq(inquiryTickets.channelId, dept.id)));
      const ticketMap = new Map(ticketRows.map((t) => [t.citizenId, t]));

      for (const tk of ticketRows) {
        if (!citizenMap.has(tk.citizenId)) {
          citizenMap.set(tk.citizenId, {
            citizenId: tk.citizenId,
            lastMessage: tk.escalationNote || 'Transferred service inquiry',
            lastMessageAt: tk.updatedAt || tk.createdAt,
            messageCount: 0,
            status: tk.status === 'resolved' ? 'resolved' : 'open',
          });
        }
      }

      const citizenIds = Array.from(citizenMap.keys());
      if (citizenIds.length === 0) {
        res.json({inquiries: []});
        return;
      }

      const [citizenUsers, faceRows, verifiedAccountRows, idVerifRows, faceAngleRows] =
        await Promise.all([
          db
            .select({
              id: users.id,
              name: users.name,
              email: users.email,
              phone: users.phone,
              nationalId: users.nationalId,
              nationalIdStatus: users.nationalIdStatus,
              nationalIdKind: users.nationalIdKind,
              nationalIdCardUrl: users.nationalIdCardUrl,
              location: users.location,
              avatarColor: users.avatarColor,
              avatarUrl: users.avatarUrl,
              faceReferenceUrl: users.faceReferenceUrl,
              faceCapturedAt: users.faceCapturedAt,
              isBlocked: users.isBlocked,
            })
            .from(users)
            .where(inArray(users.id, citizenIds)),
          db
            .select()
            .from(faceVerifications)
            .where(
              and(
                eq(faceVerifications.channelId, dept.id),
                inArray(faceVerifications.userId, citizenIds),
              ),
            )
            .orderBy(desc(faceVerifications.id)),
          db
            .select({
              userId: faceVerifications.userId,
              verifiedAt: sql<string>`max(coalesce(${faceVerifications.completedAt}, ${faceVerifications.reviewedAt}, ${faceVerifications.createdAt}))`,
            })
            .from(faceVerifications)
            .where(
              and(
                inArray(faceVerifications.userId, citizenIds),
                eq(faceVerifications.status, 'verified'),
              ),
            )
            .groupBy(faceVerifications.userId),
          db
            .select({
              userId: nationalIdVerifications.userId,
              idCardImageUrl: nationalIdVerifications.idCardImageUrl,
              selfieSnapshotUrl: nationalIdVerifications.selfieSnapshotUrl,
              idKind: nationalIdVerifications.idKind,
              status: nationalIdVerifications.status,
              photoDeletedAt: nationalIdVerifications.photoDeletedAt,
            })
            .from(nationalIdVerifications)
            .where(inArray(nationalIdVerifications.userId, citizenIds))
            .orderBy(desc(nationalIdVerifications.id)),
          db
            .select({
              userId: userFaceReferences.userId,
              angleKey: userFaceReferences.angleKey,
              imageUrl: userFaceReferences.imageUrl,
            })
            .from(userFaceReferences)
            .where(inArray(userFaceReferences.userId, citizenIds))
            .orderBy(asc(userFaceReferences.id)),
        ]);
      const profileMap = new Map(citizenUsers.map((u) => [u.id, u]));
      const verifiedAccountMap = new Map(verifiedAccountRows.map((r) => [r.userId, r.verifiedAt]));

      const latestIdVerifMap = new Map<
        number,
        {
          idCardImageUrl: string | null;
          selfieSnapshotUrl: string | null;
          idKind: NationalIdKind | '';
          status: string;
        }
      >();
      for (const row of idVerifRows) {
        const existing = latestIdVerifMap.get(row.userId);
        const cardUrl = !row.photoDeletedAt ? row.idCardImageUrl || null : null;
        const selfieUrl = !row.photoDeletedAt ? row.selfieSnapshotUrl || null : null;
        if (!existing) {
          latestIdVerifMap.set(row.userId, {
            idCardImageUrl: cardUrl,
            selfieSnapshotUrl: selfieUrl,
            idKind: row.idKind || '',
            status: row.status,
          });
        } else {
          if (!existing.idCardImageUrl && cardUrl) existing.idCardImageUrl = cardUrl;
          if (!existing.selfieSnapshotUrl && selfieUrl) existing.selfieSnapshotUrl = selfieUrl;
        }
      }

      const faceAnglesMap = new Map<number, Array<{angleKey: string; imageUrl: string}>>();
      for (const ref of faceAngleRows) {
        if (!ref.imageUrl) continue;
        const list = faceAnglesMap.get(ref.userId) || [];
        if (!list.some((item) => item.imageUrl === ref.imageUrl)) {
          list.push({angleKey: ref.angleKey, imageUrl: ref.imageUrl});
        }
        faceAnglesMap.set(ref.userId, list);
      }

      const staffIds = Array.from(
        new Set(
          [
            ...ticketRows.map((t) => t.assignedOfficerId).filter((id): id is number => Boolean(id)),
            ...faceRows.map((f) => f.requestedById).filter((id): id is number => Boolean(id)),
            ...faceRows.map((f) => f.reviewedById).filter((id): id is number => Boolean(id)),
          ],
        ),
      );
      const staffUsers =
        staffIds.length > 0
          ? await db
              .select({id: users.id, name: users.name})
              .from(users)
              .where(inArray(users.id, staffIds))
          : [];
      const staffNameMap = new Map(staffUsers.map((s) => [s.id, s.name]));

      const latestFaceMap = new Map<number, typeof faceVerifications.$inferSelect>();
      for (const fv of faceRows) {
        if (!latestFaceMap.has(fv.userId)) {
          latestFaceMap.set(fv.userId, fv);
        }
      }

      const callerHasFullAccess = hasFullCitizenDataAccess(user);
      const [activeAccessMap, cooldownMap] = await Promise.all([
        getActiveDepartmentDataAccessMap(dept.id, citizenIds),
        callerHasFullAccess
          ? Promise.resolve(new Map<number, {nextRequestAllowedAt: string; lastRequestedAt: string}>())
          : getDepartmentDataAccessCooldownMap(dept.id, citizenIds),
      ]);

      const priorityRank: Record<InquiryPriority, number> = {
        urgent: 4,
        high: 3,
        normal: 2,
        low: 1,
      };

      const inquiries = Array.from(citizenMap.values()).map((item) => {
        const profile = profileMap.get(item.citizenId);
        const ticket = ticketMap.get(item.citizenId);
        const latestFv = latestFaceMap.get(item.citizenId);
        const latestIdVerif = latestIdVerifMap.get(item.citizenId);
        const userFaceAngles = faceAnglesMap.get(item.citizenId) || [];
        const resolvedIdCardUrl =
          profile?.nationalIdCardUrl || latestIdVerif?.idCardImageUrl || null;
        const resolvedIdSelfieUrl = latestIdVerif?.selfieSnapshotUrl || null;
        const resolvedFaceReferenceUrl =
          profile?.faceReferenceUrl || userFaceAngles[0]?.imageUrl || null;
        const resolvedFaceAngles =
          userFaceAngles.length > 0
            ? userFaceAngles
            : resolvedFaceReferenceUrl
              ? [{angleKey: 'front', imageUrl: resolvedFaceReferenceUrl}]
              : [];
        const grantEntry = activeAccessMap.get(item.citizenId);
        const assignedOfficerId = ticket?.assignedOfficerId ?? null;
        const accessState: InquiryAccessState =
          user.role === 'admin' || user.role === 'manager'
            ? 'oversight'
            : !assignedOfficerId
              ? 'unassigned'
              : assignedOfficerId === user.id
                ? 'own'
                : 'assigned_other';
        const canOpen = accessState === 'oversight' || accessState === 'own';
        const canClaim =
          accessState === 'unassigned' ||
          (accessState === 'oversight' && assignedOfficerId !== user.id);
        const canRelease =
          assignedOfficerId !== null &&
          (accessState === 'own' || accessState === 'oversight');
        const redactThreadDetails = user.role === 'department' && !canOpen;

        const hasNationalIdAccess =
          !redactThreadDetails &&
          (callerHasFullAccess || Boolean(grantEntry?.hasNationalIdAccess));
        const hasFaceAccess =
          !redactThreadDetails &&
          (callerHasFullAccess || Boolean(grantEntry?.hasFaceAccess));
        const hasContactAccess =
          !redactThreadDetails &&
          (callerHasFullAccess || Boolean(grantEntry?.hasContactAccess));
        const effectiveStatus: 'open' | 'resolved' =
          ticket?.status === 'resolved' || item.status === 'resolved' ? 'resolved' : 'open';
        const priority: InquiryPriority = ticket?.priority ?? 'normal';
        const queueLane: InquiryQueueLane = ticket?.queueLane ?? 'intake';
        const ticketStatus: TicketStatus =
          ticket?.status ?? (effectiveStatus === 'resolved' ? 'resolved' : 'open');

        return {
          ...item,
          lastMessage: redactThreadDetails ? '' : item.lastMessage,
          status: effectiveStatus,
          citizenName: profile?.name || 'Citizen',
          citizenEmail: hasContactAccess ? profile?.email || '' : '',
          citizenPhone: hasContactAccess ? profile?.phone || '' : '',
          citizenNationalId: hasNationalIdAccess ? profile?.nationalId || '' : '',
          citizenEmailMasked:
            !redactThreadDetails && profile?.email ? maskPiiValue(profile.email, 'email') : '',
          citizenPhoneMasked:
            !redactThreadDetails && profile?.phone ? maskPiiValue(profile.phone, 'phone') : '',
          citizenNationalIdMasked:
            !redactThreadDetails && profile?.nationalId
              ? maskPiiValue(profile.nationalId, 'id')
              : '',
          citizenHasNationalId: !redactThreadDetails && Boolean(profile?.nationalId),
          citizenHasNationalIdCard: !redactThreadDetails && Boolean(resolvedIdCardUrl),
          citizenHasNationalIdSelfie: !redactThreadDetails && Boolean(resolvedIdSelfieUrl),
          citizenNationalIdStatus: redactThreadDetails
            ? ('unverified' as NationalIdStatus)
            : (((profile?.nationalIdStatus && profile.nationalIdStatus !== 'unverified'
                ? profile.nationalIdStatus
                : latestIdVerif?.status) || 'unverified') as NationalIdStatus),
          citizenNationalIdKind: redactThreadDetails
            ? ('' as NationalIdKind | '')
            : ((profile?.nationalIdKind || latestIdVerif?.idKind || '') as NationalIdKind | ''),
          citizenNationalIdCardUrl: hasNationalIdAccess ? resolvedIdCardUrl : null,
          citizenNationalIdSelfieUrl:
            hasNationalIdAccess || hasFaceAccess ? resolvedIdSelfieUrl : null,
          citizenLocation: hasContactAccess ? profile?.location || '' : '',
          avatarColor: profile?.avatarColor || '#0284C7',
          avatarUrl: profile?.avatarUrl || null,
          citizenHasFaceReference: !redactThreadDetails && Boolean(resolvedFaceReferenceUrl),
          citizenFaceReferenceUrl: hasFaceAccess ? resolvedFaceReferenceUrl : null,
          citizenFaceReferenceAngles: hasFaceAccess ? resolvedFaceAngles : [],
          citizenFaceCapturedAt: redactThreadDetails ? null : profile?.faceCapturedAt || null,
          citizenHasVerifiedFaceCheck:
            !redactThreadDetails && verifiedAccountMap.has(item.citizenId),
          citizenLatestVerifiedFaceAt: redactThreadDetails
            ? null
            : verifiedAccountMap.get(item.citizenId) || null,
          citizenDataAccess: redactThreadDetails
            ? {
                mode: 'request_required' as const,
                hasNationalIdAccess: false,
                hasFaceAccess: false,
                hasContactAccess: false,
                grantedScopes: [],
                activeGrants: [],
                nextRequestAllowedAt: null,
              }
            : {
                mode: callerHasFullAccess ? ('admin_full' as const) : ('request_required' as const),
                hasNationalIdAccess,
                hasFaceAccess,
                hasContactAccess,
                grantedScopes: grantEntry?.grantedScopes || [],
                activeGrants: grantEntry?.activeGrants || [],
                nextRequestAllowedAt: callerHasFullAccess
                  ? null
                  : cooldownMap.get(item.citizenId)?.nextRequestAllowedAt || null,
              },
          citizenBlocked: Boolean(profile?.isBlocked),
          priority,
          priorityOrder: ticket?.priorityOrder ?? 0,
          queueLane,
          ticketStatus,
          assignedOfficerId,
          assignedOfficerName: assignedOfficerId
            ? staffNameMap.get(assignedOfficerId) || null
            : null,
          assignedAt: ticket?.assignedAt || null,
          accessState,
          canOpen,
          canClaim,
          canRelease,
          internalNotes: redactThreadDetails ? '' : ticket?.internalNotes || '',
          escalatedToChannelId: ticket?.escalatedToChannelId ?? null,
          escalationNote: redactThreadDetails ? '' : ticket?.escalationNote || '',
          ticketUpdatedAt: ticket?.updatedAt || null,
          latestFaceVerification:
            !redactThreadDetails && latestFv
              ? {
                  ...latestFv,
                  snapshotUrl: hasFaceAccess ? latestFv.snapshotUrl : null,
                  requestedByName: latestFv.requestedById
                    ? staffNameMap.get(latestFv.requestedById) || null
                    : null,
                  reviewedByName: latestFv.reviewedById
                    ? staffNameMap.get(latestFv.reviewedById) || null
                    : null,
                }
              : null,
        };
      });

      inquiries.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
        const pDiff = (priorityRank[b.priority] || 2) - (priorityRank[a.priority] || 2);
        if (pDiff !== 0) return pDiff;
        const orderDiff = (b.priorityOrder || 0) - (a.priorityOrder || 0);
        if (orderDiff !== 0) return orderDiff;
        return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
      });

      res.json({inquiries});
    },
  );

  // List participants in a chatroom for @ mentions (strictly privacy-scoped)
  app.get(
    '/api/channels/:slug/participants',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept || (!dept.isGeneral && !dept.isApproved)) {
        res.status(404).json({error: 'Channel not found'});
        return;
      }
      const roomType = getDeptRoomType(dept);

      if (roomType === 'general' || roomType === 'custom') {
        if (!await canUserAccessCentreRoom(dept, user)) {
          res.status(403).json({error: 'You do not have access to this chatroom.'});
          return;
        }
      } else if (
        user.role === 'department' &&
        user.departmentId !== dept.id
      ) {
        res.status(403).json({
          error: 'Department staff can only view participants in their own department room or accessible centre chatrooms.',
        });
        return;
      }

      const onlineSet = new Set(getOnlineUserIds());
      const requestedCitizenId = req.query.citizenId ? Number(req.query.citizenId) : null;

      let participantRows: Array<{
        id: number;
        name: string;
        role: UserRole;
        avatarColor: string;
        avatarUrl: string | null;
        departmentId: number | null;
      }> = [];

      if (roomType === 'general' || roomType === 'custom') {
        if (Boolean(dept.isPublic)) {
          participantRows = (await db
            .select({
              id: users.id,
              name: users.name,
              role: users.role,
              avatarColor: users.avatarColor,
              avatarUrl: users.avatarUrl,
              departmentId: users.departmentId,
            })
            .from(users)
            .where(eq(users.isBlocked, false)));
        } else {
          const memberUserIds = (await db
            .select({userId: roomMembers.userId})
            .from(roomMembers)
            .where(eq(roomMembers.channelId, dept.id)))
            .map((m) => m.userId);
          participantRows = (await db
            .select({
              id: users.id,
              name: users.name,
              role: users.role,
              avatarColor: users.avatarColor,
              avatarUrl: users.avatarUrl,
              departmentId: users.departmentId,
            })
            .from(users)
            .where(
              and(
                eq(users.isBlocked, false),
                memberUserIds.length > 0
                  ? or(eq(users.role, 'admin'), inArray(users.id, memberUserIds))
                  : eq(users.role, 'admin'),
              ),
            ));
        }
      } else {
        const staffAndAdmins = (await db
          .select({
            id: users.id,
            name: users.name,
            role: users.role,
            avatarColor: users.avatarColor,
            avatarUrl: users.avatarUrl,
            departmentId: users.departmentId,
          })
          .from(users)
          .where(
            and(
              eq(users.isBlocked, false),
              or(
                eq(users.role, 'admin'),
                and(eq(users.role, 'department'), eq(users.departmentId, dept.id)),
              ),
            ),
          ));

        let citizenIdsToInclude: number[] = [];
        if (user.role === 'citizen') {
          citizenIdsToInclude = [user.id];
        } else if (requestedCitizenId && Number.isFinite(requestedCitizenId)) {
          if (user.role === 'department') {
            const access = await checkDepartmentInquiryAccess(user, dept, requestedCitizenId);
            if (!access.allowed) {
              res.status(access.status).json({
                error: access.error,
                code: access.code,
                assignedOfficerId: access.assignedOfficerId,
              });
              return;
            }
          }
          citizenIdsToInclude = [requestedCitizenId];
        } else if (user.role === 'department') {
          const assignedTickets = await db
            .select({citizenId: inquiryTickets.citizenId})
            .from(inquiryTickets)
            .where(
              and(
                eq(inquiryTickets.channelId, dept.id),
                eq(inquiryTickets.assignedOfficerId, user.id),
              ),
            );
          citizenIdsToInclude = assignedTickets.map((r) => r.citizenId);
        } else {
          const joined = (await db
            .select({userId: userDepartments.userId})
            .from(userDepartments)
            .where(eq(userDepartments.departmentId, dept.id)))
            .map((r) => r.userId);
          const messaged = (await db
            .select({citizenId: messages.citizenId})
            .from(messages)
            .where(eq(messages.channelId, dept.id)))
            .map((r) => r.citizenId)
            .filter((id): id is number => typeof id === 'number');
          citizenIdsToInclude = Array.from(new Set([...joined, ...messaged]));
        }

        const citizenRows =
          citizenIdsToInclude.length > 0
            ? (await db
                .select({
                  id: users.id,
                  name: users.name,
                  role: users.role,
                  avatarColor: users.avatarColor,
                  avatarUrl: users.avatarUrl,
                  departmentId: users.departmentId,
                })
                .from(users)
                .where(
                  and(eq(users.isBlocked, false), inArray(users.id, citizenIdsToInclude)),
                ))
            : [];

        const dedup = new Map<number, (typeof staffAndAdmins)[number]>();
        for (const p of [...staffAndAdmins, ...citizenRows]) {
          dedup.set(p.id, p);
        }
        participantRows = Array.from(dedup.values());
      }

      const allMentionDepts =
        dept.isGeneral || roomType === 'custom'
          ? (await db
              .select({
                id: departments.id,
                slug: departments.slug,
                name: departments.name,
                shortCode: departments.shortCode,
                logoUrl: departments.logoUrl,
                accentColor: departments.accentColor,
              })
              .from(departments)
              .where(
                and(
                  eq(departments.isGeneral, false),
                  eq(departments.roomType, 'department'),
                  eq(departments.isApproved, true),
                  eq(departments.isBlocked, false),
                ),
              )
              .orderBy(departments.name))
          : dept.isApproved && !dept.isBlocked
            ? [
                {
                  id: dept.id,
                  slug: dept.slug,
                  name: dept.name,
                  shortCode: dept.shortCode,
                  logoUrl: dept.logoUrl || null,
                  accentColor: dept.accentColor,
                },
              ]
            : [];

      const deptCodeMap = new Map(allMentionDepts.map((d) => [d.id, d.shortCode]));

      const participants = participantRows
        .map((p) => ({
          id: p.id,
          name: p.name,
          role: p.role,
          avatarColor: p.avatarColor,
          avatarUrl: p.avatarUrl || null,
          isOnline: onlineSet.has(p.id),
          departmentId: p.departmentId ?? null,
          departmentShortCode: p.departmentId ? deptCodeMap.get(p.departmentId) || null : null,
        }))
        .sort((a, b) => {
          if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
          return a.name.localeCompare(b.name);
        });

      res.json({participants, departmentMentions: allMentionDepts});
    },
  );

  // Get messages in a channel
  app.get(
    '/api/channels/:slug/messages',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept || (!dept.isGeneral && !dept.isApproved)) {
        res.status(404).json({error: 'Channel not found'});
        return;
      }
      const roomType = getDeptRoomType(dept);

      if (roomType === 'general' || roomType === 'custom') {
        if (!await canUserAccessCentreRoom(dept, user)) {
          res.status(403).json({
            error: 'You do not have access to this chatroom.',
          });
          return;
        }
      } else if (
        user.role === 'department' &&
        user.departmentId !== dept.id
      ) {
        res.status(403).json({
          error: 'Department staff can only access their own department room or accessible centre chatrooms.',
        });
        return;
      }

      const requestedCitizenId = req.query.citizenId
        ? Number(req.query.citizenId)
        : null;
      const rawLimit = Number(req.query.limit);
      const pageLimit =
        Number.isFinite(rawLimit) && rawLimit > 0
          ? Math.min(150, Math.max(1, Math.floor(rawLimit)))
          : 60;
      const rawBefore = req.query.before ? Number(req.query.before) : null;
      const beforeId =
        rawBefore !== null && Number.isFinite(rawBefore) && rawBefore > 0
          ? Math.floor(rawBefore)
          : null;

      let scopeFilter;
      if (roomType === 'general' || roomType === 'custom') {
        scopeFilter = eq(messages.channelId, dept.id);
      } else if (user.role === 'citizen') {
        scopeFilter = and(eq(messages.channelId, dept.id), eq(messages.citizenId, user.id));
      } else if (user.role === 'department') {
        if (!requestedCitizenId || !Number.isFinite(requestedCitizenId) || requestedCitizenId <= 0) {
          res.status(403).json({
            error: 'Select an inquiry assigned to you to view messages.',
            code: 'INQUIRY_REQUIRED',
          });
          return;
        }
        const access = await checkDepartmentInquiryAccess(user, dept, requestedCitizenId);
        if (!access.allowed) {
          res.status(access.status).json({
            error: access.error,
            code: access.code,
            assignedOfficerId: access.assignedOfficerId,
          });
          return;
        }
        scopeFilter = and(
          eq(messages.channelId, dept.id),
          eq(messages.citizenId, requestedCitizenId),
        );
      } else if (requestedCitizenId && Number.isFinite(requestedCitizenId)) {
        scopeFilter = and(
          eq(messages.channelId, dept.id),
          eq(messages.citizenId, requestedCitizenId),
        );
      } else {
        scopeFilter = eq(messages.channelId, dept.id);
      }

      const pagedFilter = beforeId
        ? and(scopeFilter, lt(messages.id, beforeId))
        : scopeFilter;

      const [descRows, pinnedRows] = await Promise.all([
        db
          .select()
          .from(messages)
          .where(pagedFilter)
          .orderBy(desc(messages.id))
          .limit(pageLimit + 1),
        beforeId === null
          ? db
              .select()
              .from(messages)
              .where(and(scopeFilter, eq(messages.isPinned, true)))
              .orderBy(desc(messages.pinnedAt), desc(messages.id))
              .limit(20)
          : Promise.resolve([] as Array<typeof messages.$inferSelect>),
      ]);

      const hasMore = descRows.length > pageLimit;
      const pageRows = (hasMore ? descRows.slice(0, pageLimit) : descRows).reverse();

      const [hydratedMessages, hydratedPinned] = await Promise.all([
        hydrateMessages(pageRows, dept.slug, user.id),
        beforeId === null && pinnedRows.length > 0
          ? hydrateMessages(pinnedRows, dept.slug, user.id)
          : Promise.resolve([] as HydratedMessage[]),
      ]);

      res.json({
        channel: {
          ...dept,
          roomType,
          isPublic: Boolean(dept.isPublic),
          isBlocked: Boolean(dept.isBlocked),
          requiresFaceVerification: Boolean(dept.requiresFaceVerification),
        },
        messages: hydratedMessages,
        pinnedMessages: beforeId === null ? hydratedPinned : undefined,
        pagination: {
          hasMore,
          nextBeforeId: hydratedMessages[0]?.id ?? null,
          limit: pageLimit,
        },
      });
    },
  );

  // Post a message (supports text, replyToMessageId, recipientId, and multiple attachments under configurable MB limit)
  const uploadChannelAttachments = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) => {
    let limitMb: number;
    try {
      limitMb = await getMessageMediaLimitMb();
    } catch (err) {
      next(err);
      return;
    }
    const limitBytes = limitMb * 1024 * 1024;
    const dynamicUpload = multer({
      storage: multer.memoryStorage(),
      limits: {
        fileSize: limitBytes - 1,
        files: 10,
      },
      fileFilter: messageUploadFileFilter,
    });
    dynamicUpload.fields([
      {name: 'attachments', maxCount: 10},
      {name: 'attachment', maxCount: 1},
    ])(req, res, async (err: unknown) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            res.status(400).json({error: `Total media upload size must be less than ${limitMb} MB.`});
            return;
          }
          if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
            res.status(400).json({
              error: `You can upload up to 10 files per message (under ${limitMb} MB total).`,
            });
            return;
          }
        }
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to process uploaded files.',
        });
        return;
      }

      const fileMap = (req.files as Record<string, Express.Multer.File[]> | undefined) || {};
      const incomingFiles = [
        ...(fileMap.attachments || []),
        ...(fileMap.attachment || []),
      ];
      const totalBytes = incomingFiles.reduce((sum, f) => sum + (f.size || 0), 0);
      if (totalBytes >= limitBytes) {
        res.status(400).json({error: `Total media upload size must be less than ${limitMb} MB.`});
        return;
      }

      const persistedNames: string[] = [];
      try {
        await Promise.all(
          incomingFiles.map(async (f) => {
            const ext = path.extname(f.originalname || '').toLowerCase();
            const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
            const filename = `${crypto.randomUUID()}${safeExt}`;
            await putStoredFile(
              'uploads',
              filename,
              f.buffer,
              f.mimetype || 'application/octet-stream',
            );
            f.filename = filename;
            f.buffer = Buffer.alloc(0);
            persistedNames.push(filename);
          }),
        );
        next();
      } catch (storageErr) {
        console.error('Upload storage failure:', storageErr);
        await Promise.allSettled(
          persistedNames.map((name) => deleteStoredFile('uploads', name)),
        );
        res.status(500).json({
          error: 'Unable to store uploaded files.',
        });
      }
    });
  };

  app.post(
    '/api/channels/:slug/messages',
    requireAuth,
    uploadChannelAttachments,
    async (req: AuthenticatedRequest, res: Response) => {
      const fileMap = (req.files as Record<string, Express.Multer.File[]> | undefined) || {};
      const uploadedFiles: Express.Multer.File[] = [
        ...(fileMap.attachments || []),
        ...(fileMap.attachment || []),
      ];
      const cleanupUploadedFiles = () => {
        const names = uploadedFiles
          .map((f) => path.basename(f.filename || ''))
          .filter(Boolean);
        if (names.length > 0) {
          void Promise.allSettled(names.map((name) => deleteStoredFile('uploads', name)));
        }
      };

      try {
        const user = req.user!;
        const dept = await getDepartmentBySlug(String(req.params.slug));
        if (!dept) {
          cleanupUploadedFiles();
          res.status(404).json({error: 'Channel not found'});
          return;
        }

        if (!dept.isGeneral && !dept.isApproved) {
          cleanupUploadedFiles();
          res.status(403).json({
            error:
              'This department desk is awaiting approval by the centre administrator or manager.',
          });
          return;
        }

        if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
          cleanupUploadedFiles();
          res.status(403).json({
            error: 'Read-only manager accounts do not have permission to send messages.',
          });
          return;
        }

        if (dept.isBlocked) {
          cleanupUploadedFiles();
          res.status(403).json({
            error: 'This room is currently blocked by the centre administrator.',
          });
          return;
        }

        const roomType = getDeptRoomType(dept);

        if (roomType === 'general' || roomType === 'custom') {
          if (!await canUserAccessCentreRoom(dept, user)) {
            cleanupUploadedFiles();
            res.status(403).json({
              error: 'You are not a member of this private centre chatroom.',
            });
            return;
          }
        } else if (
          user.role === 'department' &&
          user.departmentId !== dept.id
        ) {
          cleanupUploadedFiles();
          res.status(403).json({
            error: 'Department officers can only post in their own department room or accessible centre chatrooms.',
          });
          return;
        }

        if (
          !dept.isGeneral &&
          roomType === 'department' &&
          user.role === 'citizen' &&
          Boolean(dept.requiresFaceVerification)
        ) {
          const citizenDeptChecks = await db
            .select({
              id: faceVerifications.id,
              status: faceVerifications.status,
            })
            .from(faceVerifications)
            .where(
              and(
                eq(faceVerifications.channelId, dept.id),
                eq(faceVerifications.userId, user.id),
              ),
            )
            .orderBy(desc(faceVerifications.id))
            .limit(10);
          const fvMode = await getFaceVerificationMode();
          const hasVerifiedCheck = citizenDeptChecks.some((r) => r.status === 'verified');
          const hasManualSubmission =
            fvMode === 'manual' && citizenDeptChecks[0]?.status === 'review_required';
          if (!hasVerifiedCheck && !hasManualSubmission) {
            cleanupUploadedFiles();
            res.status(403).json({
              error: `${dept.name} requires face verification before messaging this desk.`,
              requiresFaceVerification: true,
            });
            return;
          }
        }

        const limitMb = await getMessageMediaLimitMb();
        const limitBytes = await getMessageMediaLimitBytes();
        const totalUploadedBytes = uploadedFiles.reduce((sum, f) => sum + (f.size || 0), 0);
        if (totalUploadedBytes >= limitBytes) {
          cleanupUploadedFiles();
          res.status(400).json({
            error: `Total media upload size must be less than ${limitMb} MB.`,
          });
          return;
        }

        const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
        const clientTempId =
          typeof req.body.clientTempId === 'string' && req.body.clientTempId.trim()
            ? req.body.clientTempId.trim()
            : null;

        if (!content && uploadedFiles.length === 0) {
          cleanupUploadedFiles();
          res.status(400).json({error: 'Message text or attachment is required.'});
          return;
        }

        if (content) {
          const reqHost = (req.get('x-forwarded-host') || req.get('host') || '')
            .split(',')[0]
            ?.trim();
          const contentCheck = checkTextAppropriateness(content, {
            fieldLabel: 'Message',
            allowHost: reqHost || undefined,
          });
          if (!contentCheck.allowed) {
            cleanupUploadedFiles();
            res.status(400).json({error: contentCheck.reason});
            return;
          }
        }
        for (const f of uploadedFiles) {
          const fileNameCheck = checkTextAppropriateness(
            path.basename(f.originalname || '', path.extname(f.originalname || '')).replace(/[_-]+/g, ' '),
            {fieldLabel: 'Attachment filename'},
          );
          if (!fileNameCheck.allowed) {
            cleanupUploadedFiles();
            res.status(400).json({error: fileNameCheck.reason});
            return;
          }
        }

        if (clientTempId) {
          const existing = (await db
            .select()
            .from(messages)
            .where(
              and(
                eq(messages.senderId, user.id),
                eq(messages.clientTempId, clientTempId),
              ),
            ))[0];
          if (existing) {
            cleanupUploadedFiles();
            const [hydrated] = await hydrateMessages([existing], dept.slug);
            res.status(200).json({message: hydrated, deduplicated: true});
            return;
          }
        }

        let targetCitizenId: number | null = null;
        if (!dept.isGeneral && roomType === 'department') {
          if (user.role === 'citizen') {
            targetCitizenId = user.id;
          } else {
            const rawCitizenId = Number(req.body.citizenId);
            if (!Number.isFinite(rawCitizenId) || rawCitizenId <= 0) {
              cleanupUploadedFiles();
              res.status(400).json({
                error: 'Select a citizen inquiry thread to reply in a private department room.',
              });
              return;
            }
            const targetCitizen = (await db
              .select()
              .from(users)
              .where(eq(users.id, rawCitizenId)))[0];
            if (!targetCitizen) {
              cleanupUploadedFiles();
              res.status(404).json({error: 'Selected citizen was not found.'});
              return;
            }
            if (user.role === 'department') {
              const access = await checkDepartmentInquiryAccess(user, dept, targetCitizen.id);
              if (!access.allowed) {
                cleanupUploadedFiles();
                res.status(access.status).json({
                  error: access.error,
                  code: access.code,
                  assignedOfficerId: access.assignedOfficerId,
                });
                return;
              }
            }
            targetCitizenId = targetCitizen.id;
          }
        }

        // Validate optional replyToMessageId within channel & thread scope
        let validReplyToMessageId: number | null = null;
        let replyParentSenderId: number | null = null;
        if (req.body.replyToMessageId !== undefined && req.body.replyToMessageId !== '') {
          const rawReplyId = Number(req.body.replyToMessageId);
          if (Number.isFinite(rawReplyId) && rawReplyId > 0) {
            const parentMsg = (await db
              .select()
              .from(messages)
              .where(eq(messages.id, rawReplyId)))[0];
            if (
              parentMsg &&
              parentMsg.channelId === dept.id &&
              (dept.isGeneral || roomType === 'custom' || parentMsg.citizenId === targetCitizenId)
            ) {
              validReplyToMessageId = parentMsg.id;
              replyParentSenderId = parentMsg.senderId;
            }
          }
        }

        // Resolve linked recipientId for message & media_assets
        let resolvedRecipientId: number | null = null;
        if (req.body.recipientId !== undefined && req.body.recipientId !== '') {
          const rawRecipientId = Number(req.body.recipientId);
          if (Number.isFinite(rawRecipientId) && rawRecipientId > 0) {
            const recUser = (await db
              .select({id: users.id})
              .from(users)
              .where(eq(users.id, rawRecipientId)))[0];
            if (recUser) {
              resolvedRecipientId = recUser.id;
            }
          }
        }

        if (!resolvedRecipientId && replyParentSenderId && replyParentSenderId !== user.id) {
          resolvedRecipientId = replyParentSenderId;
        }

        if (!resolvedRecipientId && !dept.isGeneral && roomType === 'department') {
          if (user.role === 'citizen') {
            const primaryStaff = (await db
              .select({id: users.id})
              .from(users)
              .where(
                and(
                  eq(users.role, 'department'),
                  eq(users.departmentId, dept.id),
                  eq(users.isBlocked, false),
                ),
              ))[0];
            const fallbackAdmin = !primaryStaff
              ? (await db
                  .select({id: users.id})
                  .from(users)
                  .where(and(eq(users.role, 'admin'), eq(users.isBlocked, false))))[0]
              : null;
            resolvedRecipientId = primaryStaff?.id ?? fallbackAdmin?.id ?? null;
          } else if (targetCitizenId) {
            resolvedRecipientId = targetCitizenId;
          }
        }

        // Validate department identity sending strictly server-side:
        // - In their own department's private chats, department managers ALWAYS send as the department handle.
        // - In #general or centre chatrooms, department managers may toggle between department handle and personal handle.
        let senderDeptRow: typeof departments.$inferSelect | null = null;
        if (user.role === 'department' && user.departmentId) {
          senderDeptRow =
            (await db
              .select()
              .from(departments)
              .where(eq(departments.id, user.departmentId)))[0] || null;
        }
        const hasActiveManagedDept = Boolean(
          senderDeptRow && senderDeptRow.isApproved && !senderDeptRow.isBlocked,
        );
        const requestedAsDept =
          req.body.sendAsDepartment === true || req.body.sendAsDepartment === 'true';
        const sendAsDepartment = hasActiveManagedDept
          ? roomType === 'department' && senderDeptRow!.id === dept.id
            ? true
            : roomType === 'general' || roomType === 'custom'
              ? requestedAsDept
              : false
          : false;

        const primaryFile = uploadedFiles[0];
        const attachmentUrl = primaryFile ? signUploadFilename(primaryFile.filename) : null;
        const attachmentName = primaryFile ? primaryFile.originalname : null;
        const attachmentType = primaryFile
          ? inferAttachmentKind(primaryFile.mimetype, primaryFile.originalname)
          : null;
        const attachmentSize = primaryFile ? primaryFile.size : null;

        const now = new Date().toISOString();
        const inserted = (await db
          .insert(messages)
          .values({
            channelId: dept.id,
            senderId: user.id,
            recipientId: resolvedRecipientId,
            citizenId: targetCitizenId,
            replyToMessageId: validReplyToMessageId,
            sendAsDepartment,
            content,
            attachmentUrl,
            attachmentName,
            attachmentType,
            attachmentSize,
            clientTempId,
            status: 'open',
            createdAt: now,
          })
          .returning())[0];

        for (const uploaded of uploadedFiles) {
          const mediaKind = inferAttachmentKind(uploaded.mimetype, uploaded.originalname);
          (await db.insert(mediaAssets)
            .values({
              messageId: inserted.id,
              channelId: dept.id,
              senderId: user.id,
              recipientId: resolvedRecipientId,
              citizenId: targetCitizenId,
              mediaKind,
              storageFilename: uploaded.filename,
              originalName: uploaded.originalname,
              mimeType: uploaded.mimetype || 'application/octet-stream',
              sizeBytes: uploaded.size,
              createdAt: now,
            }));
        }

        let didReopenTicket = false;
        if (!dept.isGeneral && roomType === 'department' && targetCitizenId && user.role === 'citizen') {
          (await db.insert(userDepartments)
            .values({
              userId: user.id,
              departmentId: dept.id,
              createdAt: now,
            })
            .onConflictDoNothing());

          (await db.update(messages)
            .set({status: 'open'})
            .where(
              and(
                eq(messages.channelId, dept.id),
                eq(messages.citizenId, targetCitizenId),
              ),
            ));

          const reopenedTickets = (await db
            .update(inquiryTickets)
            .set({status: 'open', resolvedAt: null, updatedAt: now})
            .where(
              and(
                eq(inquiryTickets.channelId, dept.id),
                eq(inquiryTickets.citizenId, targetCitizenId),
                eq(inquiryTickets.status, 'resolved'),
              ),
            )
            .returning({id: inquiryTickets.id}));
          didReopenTicket = reopenedTickets.length > 0;
        }

        const [hydrated] = await hydrateMessages([inserted], dept.slug);
        await broadcastNewMessage(hydrated, dept.isGeneral);
        if (didReopenTicket && targetCitizenId) {
          await broadcastInquiryStatus({
            channelId: dept.id,
            citizenId: targetCitizenId,
            status: 'open',
          });
        }

        void (async () => {
          const previewText =
            content ||
            (uploadedFiles.length > 1
              ? `Sent ${uploadedFiles.length} attachments`
              : `Sent attachment: ${attachmentName}`);
          const senderDisplayName =
            sendAsDepartment && senderDeptRow
              ? `${senderDeptRow.name} (${senderDeptRow.shortCode})`
              : user.name;

          if (roomType === 'general' || roomType === 'custom') {
            const roomLabel = dept.isGeneral ? '#general' : dept.name;
            const isPublicRoom = Boolean(dept.isPublic);
            let allowedNotifyIdSet: Set<number> | null = null;
            if (!isPublicRoom) {
              const memberIds = (await db
                .select({userId: roomMembers.userId})
                .from(roomMembers)
                .where(eq(roomMembers.channelId, dept.id)))
                .map((m) => m.userId);
              const staffRoomManagers = (await getStaffUsersByRight('canManageChatrooms')).map(
                (u) => u.id,
              );
              allowedNotifyIdSet = new Set([...memberIds, ...staffRoomManagers]);
            }

            const matchesToken = (textBody: string, token: string): boolean => {
              const clean = token.trim();
              if (!clean) return false;
              const esc = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              return new RegExp(`(?:^|\\s)@${esc}(?=$|\\s|[.,!?:;)])`, 'i').test(textBody);
            };

            const approvedDepts = (await db
              .select()
              .from(departments)
              .where(
                and(
                  eq(departments.isGeneral, false),
                  eq(departments.roomType, 'department'),
                  eq(departments.isApproved, true),
                  eq(departments.isBlocked, false),
                ),
              ));

            const mentionedDepts = content
              ? approvedDepts.filter(
                  (d) => matchesToken(content, d.shortCode) || matchesToken(content, d.name),
                )
              : [];

            const mentionedDeptIds = new Set(mentionedDepts.map((d) => d.id));
            const mentionedDeptOfficers =
              mentionedDeptIds.size > 0
                ? (await db
                    .select({
                      id: users.id,
                      email: users.email,
                      name: users.name,
                      departmentId: users.departmentId,
                      emailNotifications: users.emailNotifications,
                    })
                    .from(users)
                    .where(
                      and(
                        eq(users.role, 'department'),
                        eq(users.isBlocked, false),
                        inArray(users.departmentId, Array.from(mentionedDeptIds)),
                      ),
                    ))
                    .filter(
                      (u) =>
                        u.id !== user.id &&
                        (!allowedNotifyIdSet || allowedNotifyIdSet.has(u.id)),
                    )
                : [];

            const mentionedOfficerIdSet = new Set(mentionedDeptOfficers.map((u) => u.id));
            const deptById = new Map(mentionedDepts.map((d) => [d.id, d]));

            let personalRecipient: typeof users.$inferSelect | null = null;
            if (resolvedRecipientId && resolvedRecipientId !== user.id) {
              const candidate = (await db
                .select()
                .from(users)
                .where(and(eq(users.id, resolvedRecipientId), eq(users.isBlocked, false))))[0];
              if (
                candidate &&
                (!allowedNotifyIdSet || allowedNotifyIdSet.has(candidate.id)) &&
                (!content || matchesToken(content, candidate.name))
              ) {
                personalRecipient = candidate;
              }
            }
            if (!personalRecipient && content) {
              const allActiveUsers = (await db
                .select()
                .from(users)
                .where(eq(users.isBlocked, false)));
              personalRecipient =
                allActiveUsers.find(
                  (u) =>
                    u.id !== user.id &&
                    (!allowedNotifyIdSet || allowedNotifyIdSet.has(u.id)) &&
                    matchesToken(content, u.name),
                ) || null;
            }

            if (mentionedDeptOfficers.length > 0) {
              await sendPushToUsers(
                mentionedDeptOfficers.map((o) => o.id),
                {
                  title: `Department mentioned in ${roomLabel}`,
                  body: `${senderDisplayName}: ${previewText.slice(0, 110)}`,
                  url: `/channels/${dept.slug}#msg-${inserted.id}`,
                  channelSlug: dept.slug,
                },
              );
              for (const officer of mentionedDeptOfficers) {
                const targetDept = officer.departmentId ? deptById.get(officer.departmentId) : undefined;
                if (officer.emailNotifications && targetDept) {
                  await sendEmailNotification({
                    to: officer.email,
                    subject: `[${targetDept.shortCode}] Mentioned in ${roomLabel} by ${senderDisplayName}`,
                    text: `Hello ${officer.name},\n\n${senderDisplayName} mentioned @${targetDept.shortCode} (${targetDept.name}) in ${roomLabel}:\n"${previewText}"`,
                    html: `<p>Hello <strong>${escapeHtml(officer.name)}</strong>,</p><p><strong>${escapeHtml(senderDisplayName)}</strong> mentioned <strong>@${escapeHtml(targetDept.shortCode)}</strong> (${escapeHtml(targetDept.name)}) in <strong>${escapeHtml(roomLabel)}</strong>:</p><blockquote>${escapeHtml(previewText)}</blockquote>`,
                  });
                }
              }
            }

            if (personalRecipient && !mentionedOfficerIdSet.has(personalRecipient.id)) {
              await sendPushToUsers([personalRecipient.id], {
                title: `${senderDisplayName} mentioned you personally`,
                body: previewText.slice(0, 120),
                url: `/channels/${dept.slug}#msg-${inserted.id}`,
                channelSlug: dept.slug,
              });
              if (personalRecipient.emailNotifications) {
                await sendEmailNotification({
                  to: personalRecipient.email,
                  subject: `You were personally mentioned in ${roomLabel}`,
                  text: `Hello ${personalRecipient.name},\n\n${senderDisplayName} mentioned you personally in ${roomLabel}:\n"${previewText}"`,
                  html: `<p>Hello <strong>${escapeHtml(personalRecipient.name)}</strong>,</p><p><strong>${escapeHtml(senderDisplayName)}</strong> mentioned you personally in <strong>${escapeHtml(roomLabel)}</strong>:</p><blockquote>${escapeHtml(previewText)}</blockquote>`,
                });
              }
            }

            const alreadyAlerted = new Set<number>([
              user.id,
              ...mentionedDeptOfficers.map((o) => o.id),
              ...(personalRecipient ? [personalRecipient.id] : []),
            ]);
            const remainingUserIds = (
              allowedNotifyIdSet
                ? Array.from(allowedNotifyIdSet)
                : (await db
                    .select({id: users.id})
                    .from(users)
                    .where(eq(users.isBlocked, false)))
                    .map((u) => u.id)
            ).filter((id) => !alreadyAlerted.has(id));
            if (remainingUserIds.length > 0) {
              await sendPushToUsers(remainingUserIds, {
                title: `${roomLabel} — ${senderDisplayName}`,
                body: previewText.slice(0, 120),
                url: `/channels/${dept.slug}#msg-${inserted.id}`,
                channelSlug: dept.slug,
              });
            }
          } else {
            if (user.role === 'citizen') {
              const deptStaff = (await db
                .select({
                  id: users.id,
                  email: users.email,
                  name: users.name,
                  emailNotifications: users.emailNotifications,
                })
                .from(users)
                .where(and(eq(users.departmentId, dept.id), eq(users.isBlocked, false))));

              const ticketRow = (await db
                .select({priority: inquiryTickets.priority, status: inquiryTickets.status})
                .from(inquiryTickets)
                .where(
                  and(
                    eq(inquiryTickets.channelId, dept.id),
                    eq(inquiryTickets.citizenId, user.id),
                  ),
                )
                .limit(1))[0];
              const isUrgentOrEscalated =
                ticketRow?.priority === 'urgent' || ticketRow?.status === 'escalated';

              const chatManagers = await getStaffUsersByRight('canParticipateInChat', user.id);
              const recipients =
                deptStaff.length > 0
                  ? deptStaff
                  : chatManagers;
              const pushRecipientIds = Array.from(
                new Set([
                  ...recipients.map((r) => r.id),
                  ...(isUrgentOrEscalated ? chatManagers.map((m) => m.id) : []),
                ]),
              ).filter((id) => id !== user.id);

              await sendPushToUsers(pushRecipientIds, {
                title: isUrgentOrEscalated
                  ? `Urgent Inquiry · ${dept.name}`
                  : `New Inquiry · ${dept.name}`,
                body: `${user.name}: ${previewText.slice(0, 100)}`,
                url: `/channels/${dept.slug}?citizenId=${user.id}#msg-${inserted.id}`,
                channelSlug: dept.slug,
                tag: `inquiry-${dept.id}-${user.id}`,
              });

              for (const staff of recipients) {
                if (staff.emailNotifications) {
                  await sendEmailNotification({
                    to: staff.email,
                    subject: `[${dept.shortCode}] New Citizen Inquiry Waiting`,
                    text: `Hello ${staff.name},\n\nA new private citizen inquiry has arrived in ${dept.name}. Sign in to the desk workspace to claim and review it securely.`,
                    html: `<p>Hello <strong>${escapeHtml(staff.name)}</strong>,</p><p>A new private citizen inquiry has arrived in <strong>${escapeHtml(dept.name)}</strong>. Please sign in to the desk workspace to claim and review it securely.</p>`,
                  });
                }
              }
            } else if (targetCitizenId) {
              const citizen = (await db
                .select()
                .from(users)
                .where(eq(users.id, targetCitizenId)))[0];
              if (citizen && !citizen.isBlocked) {
                await sendPushToUsers([citizen.id], {
                  title: sendAsDepartment
                    ? `${dept.name} (${dept.shortCode}) Replied`
                    : `${dept.name} Officer Replied`,
                  body: sendAsDepartment
                    ? previewText.slice(0, 110)
                    : `${user.name}: ${previewText.slice(0, 100)}`,
                  url: `/channels/${dept.slug}#msg-${inserted.id}`,
                  channelSlug: dept.slug,
                });
                if (citizen.emailNotifications) {
                  await sendEmailNotification({
                    to: citizen.email,
                    subject: `[${dept.shortCode}] Reply from ${senderDisplayName}`,
                    text: `Hello ${citizen.name},\n\n${senderDisplayName} replied to your inquiry in ${dept.name}:\n"${previewText}"`,
                    html: `<p>Hello <strong>${escapeHtml(citizen.name)}</strong>,</p><p><strong>${escapeHtml(senderDisplayName)}</strong> replied to your inquiry in <strong>${escapeHtml(dept.name)}</strong>:</p><blockquote>${escapeHtml(previewText)}</blockquote>`,
                  });
                }
              }
            }
          }
        })();

        res.status(201).json({message: hydrated});
      } catch (err) {
        cleanupUploadedFiles();
        console.error('Failed to send message:', err);
        res.status(500).json({
          error: 'Failed to send message',
        });
      }
    },
  );

  // Signed attachment download & bounded byte-range streaming with strict confinement & sandboxing
  const handleSignedUploadRequest = async (req: Request, res: Response) => {
    const filename = path.basename(String(req.params.filename || ''));
    const exp = typeof req.query.exp === 'string' ? req.query.exp : '';
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';

    if (!filename || !verifyUploadSignature(filename, exp, sig)) {
      res.status(403).json({error: 'Invalid or expired attachment link'});
      return;
    }

    let asset = (await db
      .select({mimeType: mediaAssets.mimeType, mediaKind: mediaAssets.mediaKind})
      .from(mediaAssets)
      .where(eq(mediaAssets.storageFilename, filename)))[0];
    if (!asset) {
      asset = (await db
        .select({mimeType: directMediaAssets.mimeType, mediaKind: directMediaAssets.mediaKind})
        .from(directMediaAssets)
        .where(eq(directMediaAssets.storageFilename, filename)))[0];
    }

    let contentType: string | undefined;
    if (asset?.mimeType && asset.mimeType !== 'application/octet-stream') {
      contentType = asset.mimeType.split(';')[0]?.trim() || undefined;
    } else if (asset?.mediaKind === 'audio' && filename.toLowerCase().endsWith('.webm')) {
      contentType = 'audio/webm';
    }

    const isDangerousInlineMime = Boolean(
      contentType && /(svg|html|javascript|ecmascript|xml)/i.test(contentType),
    );
    const forceDownload =
      isDangerousInlineMime ||
      !contentType ||
      !(
        contentType.startsWith('image/') ||
        contentType.startsWith('audio/') ||
        contentType.startsWith('video/')
      );

    if (isDangerousInlineMime) {
      contentType = 'application/octet-stream';
    }

    const isVideoStream =
      asset?.mediaKind === 'video' || Boolean(contentType && contentType.startsWith('video/'));
    const isAudioStream =
      asset?.mediaKind === 'audio' || Boolean(contentType && contentType.startsWith('audio/'));

    const configuredMaxMb = await getMessageMediaLimitMb();
    const maxAllowedStreamMb = Math.min(16, Math.max(2, configuredMaxMb));
    const rawStreamMb =
      typeof req.query.streamMb === 'string' ? Number(req.query.streamMb) : NaN;
    const defaultStreamMb = isVideoStream
      ? Math.min(2, maxAllowedStreamMb)
      : isAudioStream
        ? Math.min(1, maxAllowedStreamMb)
        : Math.min(2, maxAllowedStreamMb);
    const effectiveStreamMb = Number.isFinite(rawStreamMb)
      ? Math.min(maxAllowedStreamMb, Math.max(0.25, rawStreamMb))
      : defaultStreamMb;
    const maxChunkBytes = Math.round(effectiveStreamMb * 1024 * 1024);

    const securityHeaders: Record<string, string> = {
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    };
    if (forceDownload) {
      const safeDownloadName = filename.replace(/["\\\r\n]/g, '_');
      securityHeaders['Content-Disposition'] = `attachment; filename="${safeDownloadName}"`;
    }

    const served = await sendStoredFile(res, 'uploads', filename, {
      contentType,
      cacheControl: 'private, max-age=86400',
      securityHeaders,
      maxChunkBytes,
      headOnly: req.method === 'HEAD',
    });
    if (!served) {
      res.status(404).json({error: 'Attachment not found'});
    }
  };

  app.get('/api/uploads/:filename', handleSignedUploadRequest);
  app.head('/api/uploads/:filename', handleSignedUploadRequest);

  // Reactions
  app.post(
    '/api/messages/:id/reactions',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
        res.status(403).json({
          error: 'Read-only manager accounts do not have permission to react to messages.',
        });
        return;
      }
      const messageId = Number(req.params.id);
      const emoji = typeof req.body.emoji === 'string' ? req.body.emoji.trim() : '';

      if (!Number.isFinite(messageId) || !emoji || emoji.length > 16) {
        res.status(400).json({error: 'Invalid reaction payload'});
        return;
      }

      const msg = (await db.select().from(messages).where(eq(messages.id, messageId)))[0];
      if (!msg) {
        res.status(404).json({error: 'Message not found'});
        return;
      }

      const dept = (await db.select().from(departments).where(eq(departments.id, msg.channelId)))[0];
      if (!dept) {
        res.status(404).json({error: 'Channel not found'});
        return;
      }
      if (!dept.isGeneral && dept.isBlocked) {
        res.status(403).json({error: 'This department room is currently blocked.'});
        return;
      }

      if (!await canUserReceiveChannelMessage(user, dept.isGeneral, dept.id, msg.citizenId, getDeptRoomType(dept))) {
        res.status(403).json({error: 'You do not have access to this message'});
        return;
      }

      const existing = (await db
        .select()
        .from(reactions)
        .where(
          and(
            eq(reactions.messageId, messageId),
            eq(reactions.userId, user.id),
            eq(reactions.emoji, emoji),
          ),
        ))[0];

      if (existing) {
        (await db.delete(reactions).where(eq(reactions.id, existing.id)));
      } else {
        (await db.insert(reactions)
          .values({
            messageId,
            userId: user.id,
            emoji,
            createdAt: new Date().toISOString(),
          }));
      }

      const updatedReactions = await getReactionsForMessage(messageId);
      await broadcastReactionUpdate({
        messageId,
        channelId: dept.id,
        channelIsGeneral: dept.isGeneral,
        citizenId: msg.citizenId,
        reactions: updatedReactions,
      });

      res.json({messageId, reactions: updatedReactions});
    },
  );

  const maybeUploadChannelAttachments = (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) => {
    if (req.is('multipart/form-data')) {
      void uploadChannelAttachments(req, res, next);
      return;
    }
    next();
  };

  // Create an interactive poll message in a channel (supports JSON or multipart/form-data with media)
  app.post(
    '/api/channels/:slug/polls',
    requireAuth,
    maybeUploadChannelAttachments,
    async (req: AuthenticatedRequest, res: Response) => {
      const fileMap = (req.files as Record<string, Express.Multer.File[]> | undefined) || {};
      const uploadedFiles: Express.Multer.File[] = [
        ...(fileMap.attachments || []),
        ...(fileMap.attachment || []),
      ];
      const cleanupUploadedFiles = () => {
        const names = uploadedFiles
          .map((f) => path.basename(f.filename || ''))
          .filter(Boolean);
        if (names.length > 0) {
          void Promise.allSettled(names.map((name) => deleteStoredFile('uploads', name)));
        }
      };

      try {
        const user = req.user!;
        const dept = await getDepartmentBySlug(String(req.params.slug));
        if (!dept) {
          cleanupUploadedFiles();
          res.status(404).json({error: 'Channel not found'});
          return;
        }
        if (!dept.isGeneral && !dept.isApproved) {
          cleanupUploadedFiles();
          res.status(403).json({
            error:
              'This department desk is awaiting approval by the centre administrator or manager.',
          });
          return;
        }
        if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
          cleanupUploadedFiles();
          res.status(403).json({
            error: 'Read-only manager accounts do not have permission to create polls.',
          });
          return;
        }
        if (dept.isBlocked) {
          cleanupUploadedFiles();
          res.status(403).json({
            error: 'This room is currently blocked by the centre administrator.',
          });
          return;
        }

        const roomType = getDeptRoomType(dept);
        if (roomType === 'department') {
          cleanupUploadedFiles();
          res.status(403).json({
            error: 'Polls are only available in #general and centre chatrooms, not department chats.',
          });
          return;
        }
        if (!await canUserAccessCentreRoom(dept, user)) {
          cleanupUploadedFiles();
          res.status(403).json({
            error: 'You are not a member of this private centre chatroom.',
          });
          return;
        }

        if (uploadedFiles.length > 0) {
          const limitMb = await getMessageMediaLimitMb();
          const limitBytes = await getMessageMediaLimitBytes();
          const totalUploadedBytes = uploadedFiles.reduce((sum, f) => sum + (f.size || 0), 0);
          if (totalUploadedBytes >= limitBytes) {
            cleanupUploadedFiles();
            res.status(400).json({
              error: `Total media upload size must be less than ${limitMb} MB.`,
            });
            return;
          }
          for (const f of uploadedFiles) {
            const fileNameCheck = checkTextAppropriateness(
              path
                .basename(f.originalname || '', path.extname(f.originalname || ''))
                .replace(/[_-]+/g, ' '),
              {fieldLabel: 'Attachment filename'},
            );
            if (!fileNameCheck.allowed) {
              cleanupUploadedFiles();
              res.status(400).json({error: fileNameCheck.reason});
              return;
            }
          }
        }

        const body = (req.body || {}) as {
          question?: unknown;
          options?: unknown;
          allowMultiple?: unknown;
          isAnonymous?: unknown;
          durationHours?: unknown;
          closesAt?: unknown;
          citizenId?: unknown;
          replyToMessageId?: unknown;
          sendAsDepartment?: unknown;
        };

        const question = typeof body.question === 'string' ? body.question.trim() : '';
        if (!question || question.length > 240) {
          cleanupUploadedFiles();
          res.status(400).json({
            error: 'Poll question is required and must be 240 characters or fewer.',
          });
          return;
        }
        const reqHost = (req.get('x-forwarded-host') || req.get('host') || '')
          .split(',')[0]
          ?.trim();
        const questionCheck = checkTextAppropriateness(question, {
          fieldLabel: 'Poll question',
          allowHost: reqHost || undefined,
        });
        if (!questionCheck.allowed) {
          cleanupUploadedFiles();
          res.status(400).json({error: questionCheck.reason});
          return;
        }

        let rawOptions: unknown = body.options;
        if (typeof rawOptions === 'string') {
          try {
            rawOptions = JSON.parse(rawOptions);
          } catch {
            cleanupUploadedFiles();
            res.status(400).json({error: 'Poll options must be an array.'});
            return;
          }
        }
        if (!Array.isArray(rawOptions)) {
          cleanupUploadedFiles();
          res.status(400).json({error: 'Poll options must be an array.'});
          return;
        }
        const cleanedOptions = rawOptions
          .map((opt) => (typeof opt === 'string' ? opt.trim() : ''))
          .filter(Boolean);
        if (cleanedOptions.length < 2 || cleanedOptions.length > 10) {
          cleanupUploadedFiles();
          res.status(400).json({
            error: 'Provide between 2 and 10 non-empty poll options.',
          });
          return;
        }
        const seenLabels = new Set<string>();
        for (const opt of cleanedOptions) {
          if (opt.length > 120) {
            cleanupUploadedFiles();
            res.status(400).json({
              error: 'Each poll option must be 120 characters or fewer.',
            });
            return;
          }
          const normalized = opt.toLowerCase();
          if (seenLabels.has(normalized)) {
            cleanupUploadedFiles();
            res.status(400).json({
              error: `Duplicate poll option "${opt}". Each option must be unique.`,
            });
            return;
          }
          seenLabels.add(normalized);
          const optCheck = checkTextAppropriateness(opt, {
            fieldLabel: 'Poll option',
            allowHost: reqHost || undefined,
          });
          if (!optCheck.allowed) {
            cleanupUploadedFiles();
            res.status(400).json({error: optCheck.reason});
            return;
          }
        }

        let closesAt: string | null = null;
        if (body.durationHours !== undefined && body.durationHours !== null && body.durationHours !== '') {
          const parsedHours = Number(body.durationHours);
          if (!Number.isFinite(parsedHours) || parsedHours <= 0 || parsedHours > 720) {
            cleanupUploadedFiles();
            res.status(400).json({
              error: 'Poll duration must be between 1 hour and 30 days (720 hours).',
            });
            return;
          }
          closesAt = new Date(Date.now() + parsedHours * 3600_000).toISOString();
        } else if (typeof body.closesAt === 'string' && body.closesAt.trim()) {
          const parsedMs = Date.parse(body.closesAt.trim());
          const nowMs = Date.now();
          if (!Number.isFinite(parsedMs) || parsedMs <= nowMs) {
            cleanupUploadedFiles();
            res.status(400).json({
              error: 'Custom poll closing time must be in the future.',
            });
            return;
          }
          if (parsedMs > nowMs + 365 * 24 * 3600_000) {
            cleanupUploadedFiles();
            res.status(400).json({
              error: 'Poll closing time cannot be more than 1 year in the future.',
            });
            return;
          }
          closesAt = new Date(parsedMs).toISOString();
        }

        const targetCitizenId: number | null = null;

        let validReplyToMessageId: number | null = null;
        let replyParentSenderId: number | null = null;
        if (body.replyToMessageId !== undefined && body.replyToMessageId !== null && body.replyToMessageId !== '') {
          const rawReplyId = Number(body.replyToMessageId);
          if (Number.isFinite(rawReplyId) && rawReplyId > 0) {
            const parentMsg = (
              await db.select().from(messages).where(eq(messages.id, rawReplyId))
            )[0];
            if (parentMsg && parentMsg.channelId === dept.id) {
              validReplyToMessageId = parentMsg.id;
              replyParentSenderId = parentMsg.senderId;
            }
          }
        }

        const resolvedRecipientId: number | null =
          replyParentSenderId && replyParentSenderId !== user.id ? replyParentSenderId : null;

        let senderDeptRow: typeof departments.$inferSelect | null = null;
        if (user.role === 'department' && user.departmentId) {
          senderDeptRow =
            (await db
              .select()
              .from(departments)
              .where(eq(departments.id, user.departmentId)))[0] || null;
        }
        const hasActiveManagedDept = Boolean(
          senderDeptRow && senderDeptRow.isApproved && !senderDeptRow.isBlocked,
        );
        const requestedAsDept = body.sendAsDepartment === true || body.sendAsDepartment === 'true';
        const sendAsDepartment = hasActiveManagedDept ? requestedAsDept : false;

        const now = new Date().toISOString();
        const allowMultiple = body.allowMultiple === true || body.allowMultiple === 'true';
        const isAnonymous = body.isAnonymous === true || body.isAnonymous === 'true';

        const primaryFile = uploadedFiles[0];
        const attachmentUrl = primaryFile ? signUploadFilename(primaryFile.filename) : null;
        const attachmentName = primaryFile ? primaryFile.originalname : null;
        const attachmentType = primaryFile
          ? inferAttachmentKind(primaryFile.mimetype, primaryFile.originalname)
          : null;
        const attachmentSize = primaryFile ? primaryFile.size : null;

        const insertedMessage = await runTransaction(async (tx) => {
          const msgRow = (
            await tx
              .insert(messages)
              .values({
                channelId: dept.id,
                senderId: user.id,
                recipientId: resolvedRecipientId,
                citizenId: targetCitizenId,
                replyToMessageId: validReplyToMessageId,
                sendAsDepartment,
                content: '',
                attachmentUrl,
                attachmentName,
                attachmentType,
                attachmentSize,
                clientTempId: null,
                status: 'open',
                createdAt: now,
              })
              .returning()
          )[0];

          for (const uploaded of uploadedFiles) {
            const mediaKind = inferAttachmentKind(uploaded.mimetype, uploaded.originalname);
            await tx.insert(mediaAssets).values({
              messageId: msgRow.id,
              channelId: dept.id,
              senderId: user.id,
              recipientId: resolvedRecipientId,
              citizenId: targetCitizenId,
              mediaKind,
              storageFilename: uploaded.filename,
              originalName: uploaded.originalname,
              mimeType: uploaded.mimetype || 'application/octet-stream',
              sizeBytes: uploaded.size,
              createdAt: now,
            });
          }

          const pollRow = (
            await tx
              .insert(polls)
              .values({
                messageId: msgRow.id,
                channelId: dept.id,
                creatorId: user.id,
                question,
                allowMultiple,
                isAnonymous,
                isClosed: false,
                closesAt,
                closedAt: null,
                createdAt: now,
              })
              .returning()
          )[0];

          for (let i = 0; i < cleanedOptions.length; i += 1) {
            await tx.insert(pollOptions).values({
              pollId: pollRow.id,
              label: cleanedOptions[i],
              sortOrder: i,
            });
          }

          return msgRow;
        });

        const [hydrated] = await hydrateMessages([insertedMessage], dept.slug, user.id);
        await broadcastNewMessage(hydrated, dept.isGeneral);

        void (async () => {
          const senderDisplayName =
            sendAsDepartment && senderDeptRow
              ? `${senderDeptRow.name} (${senderDeptRow.shortCode})`
              : user.name;
          const previewText = `Poll: ${question}`;
          const roomLabel = dept.isGeneral ? '#general' : dept.name;
          let targetIds: number[];
          if (!dept.isPublic) {
            const memberIds = (
              await db
                .select({userId: roomMembers.userId})
                .from(roomMembers)
                .where(eq(roomMembers.channelId, dept.id))
            ).map((m) => m.userId);
            const staffRoomManagers = (await getStaffUsersByRight('canManageChatrooms')).map(
              (u) => u.id,
            );
            targetIds = Array.from(new Set([...memberIds, ...staffRoomManagers])).filter(
              (id) => id !== user.id,
            );
          } else {
            targetIds = (
              await db
                .select({id: users.id})
                .from(users)
                .where(eq(users.isBlocked, false))
            )
              .map((u) => u.id)
              .filter((id) => id !== user.id);
          }
          if (targetIds.length > 0) {
            await sendPushToUsers(targetIds, {
              title: `${roomLabel} — ${senderDisplayName}`,
              body: previewText.slice(0, 120),
              url: `/channels/${dept.slug}#msg-${insertedMessage.id}`,
              channelSlug: dept.slug,
            });
          }
        })();

        res.status(201).json({message: hydrated});
      } catch (err) {
        cleanupUploadedFiles();
        console.error('Failed to create poll:', err);
        res.status(500).json({error: 'Failed to create poll'});
      }
    },
  );

  // Vote or change/clear vote on an interactive poll
  app.post(
    '/api/polls/:id/vote',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = req.user!;
        if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
          res.status(403).json({
            error: 'Read-only manager accounts do not have permission to vote in polls.',
          });
          return;
        }
        if (user.isBlocked) {
          res.status(403).json({error: 'Blocked accounts cannot vote in polls.'});
          return;
        }

        const pollId = Number(req.params.id);
        if (!Number.isFinite(pollId) || pollId <= 0) {
          res.status(400).json({error: 'Invalid poll ID'});
          return;
        }

        const pollRow = (await db.select().from(polls).where(eq(polls.id, pollId)))[0];
        if (!pollRow) {
          res.status(404).json({error: 'Poll not found'});
          return;
        }

        const msg = (
          await db.select().from(messages).where(eq(messages.id, pollRow.messageId))
        )[0];
        const dept = (
          await db.select().from(departments).where(eq(departments.id, pollRow.channelId))
        )[0];
        if (!msg || !dept) {
          res.status(404).json({error: 'Poll channel not found'});
          return;
        }

        if (!dept.isGeneral && (!dept.isApproved || dept.isBlocked)) {
          res.status(403).json({error: 'This room is currently inactive or blocked.'});
          return;
        }

        if (
          !(await canUserReceiveChannelMessage(
            user,
            dept.isGeneral,
            dept.id,
            msg.citizenId,
            getDeptRoomType(dept),
          ))
        ) {
          res.status(403).json({error: 'You do not have access to vote in this poll.'});
          return;
        }

        const closesAtMs = pollRow.closesAt ? Date.parse(pollRow.closesAt) : NaN;
        if (
          pollRow.isClosed ||
          pollRow.closedAt ||
          (Number.isFinite(closesAtMs) && closesAtMs <= Date.now())
        ) {
          res.status(400).json({error: 'This poll is closed and no longer accepts votes.'});
          return;
        }

        const rawOptionIds = (req.body as {optionIds?: unknown})?.optionIds;
        if (!Array.isArray(rawOptionIds)) {
          res.status(400).json({error: 'optionIds must be an array.'});
          return;
        }

        const parsedOptionIds = Array.from(
          new Set(
            rawOptionIds
              .map((val) => Number(val))
              .filter((val) => Number.isInteger(val) && val > 0),
          ),
        );

        if (!pollRow.allowMultiple && parsedOptionIds.length > 1) {
          res.status(400).json({error: 'This poll allows only one selected option.'});
          return;
        }

        const validOptions = await db
          .select({id: pollOptions.id})
          .from(pollOptions)
          .where(eq(pollOptions.pollId, pollRow.id));
        const validOptionIdSet = new Set(validOptions.map((o) => o.id));
        for (const optId of parsedOptionIds) {
          if (!validOptionIdSet.has(optId)) {
            res.status(400).json({error: 'Selected option does not belong to this poll.'});
            return;
          }
        }

        const now = new Date().toISOString();
        await runTransaction(async (tx) => {
          await tx
            .delete(pollVotes)
            .where(and(eq(pollVotes.pollId, pollRow.id), eq(pollVotes.userId, user.id)));

          for (const optId of parsedOptionIds) {
            await tx.insert(pollVotes).values({
              pollId: pollRow.id,
              optionId: optId,
              userId: user.id,
              createdAt: now,
            });
          }
        });

        const pollMap = await hydratePollsByMessageIds([msg.id], user.id);
        const hydratedPoll = pollMap.get(msg.id);
        if (!hydratedPoll) {
          res.status(500).json({error: 'Unable to load updated poll state'});
          return;
        }

        await broadcastPollUpdated({
          channelId: dept.id,
          channelIsGeneral: dept.isGeneral,
          citizenId: msg.citizenId,
          poll: hydratedPoll,
          actorUserId: user.id,
          actorOptionIds: parsedOptionIds,
        });

        res.json({ok: true, poll: hydratedPoll});
      } catch (err) {
        console.error('Failed to cast poll vote:', err);
        res.status(500).json({error: 'Failed to submit vote'});
      }
    },
  );

  // Close or reopen a poll (creator, moderator/admin, or assigned department officer)
  app.patch(
    '/api/polls/:id/status',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = req.user!;
        if (user.isBlocked) {
          res.status(403).json({error: 'Blocked accounts cannot modify poll status.'});
          return;
        }

        const pollId = Number(req.params.id);
        if (!Number.isFinite(pollId) || pollId <= 0) {
          res.status(400).json({error: 'Invalid poll ID'});
          return;
        }

        const pollRow = (await db.select().from(polls).where(eq(polls.id, pollId)))[0];
        if (!pollRow) {
          res.status(404).json({error: 'Poll not found'});
          return;
        }

        const msg = (
          await db.select().from(messages).where(eq(messages.id, pollRow.messageId))
        )[0];
        const dept = (
          await db.select().from(departments).where(eq(departments.id, pollRow.channelId))
        )[0];
        if (!msg || !dept) {
          res.status(404).json({error: 'Poll channel not found'});
          return;
        }

        if (
          !(await canUserReceiveChannelMessage(
            user,
            dept.isGeneral,
            dept.id,
            msg.citizenId,
            getDeptRoomType(dept),
          ))
        ) {
          res.status(403).json({error: 'You do not have access to this poll.'});
          return;
        }

        const isCreator =
          pollRow.creatorId === user.id &&
          !(user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat'));
        const isModerator =
          user.role === 'admin' || hasAdminRight(user, 'canModerateMessages');
        const isDeptOfficer =
          !dept.isGeneral &&
          getDeptRoomType(dept) === 'department' &&
          user.role === 'department' &&
          user.departmentId === dept.id;

        if (!isCreator && !isModerator && !isDeptOfficer) {
          res.status(403).json({
            error: 'Only the poll creator, department officer, or moderator can close or reopen this poll.',
          });
          return;
        }

        const closed = Boolean((req.body as {closed?: unknown})?.closed);
        const now = new Date().toISOString();
        const closesAtMs = pollRow.closesAt ? Date.parse(pollRow.closesAt) : NaN;
        const shouldClearExpiredDeadline =
          !closed && Number.isFinite(closesAtMs) && closesAtMs <= Date.now();

        await db
          .update(polls)
          .set({
            isClosed: closed,
            closedAt: closed ? now : null,
            ...(shouldClearExpiredDeadline ? {closesAt: null} : {}),
          })
          .where(eq(polls.id, pollRow.id));

        const pollMap = await hydratePollsByMessageIds([msg.id], user.id);
        const hydratedPoll = pollMap.get(msg.id);
        if (!hydratedPoll) {
          res.status(500).json({error: 'Unable to load updated poll state'});
          return;
        }

        await broadcastPollUpdated({
          channelId: dept.id,
          channelIsGeneral: dept.isGeneral,
          citizenId: msg.citizenId,
          poll: hydratedPoll,
        });

        res.json({ok: true, poll: hydratedPoll});
      } catch (err) {
        console.error('Failed to update poll status:', err);
        res.status(500).json({error: 'Failed to update poll status'});
      }
    },
  );

  // Creator-only full poll editing (question, media/images, choices, deadline, settings, and status)
  app.patch(
    '/api/polls/:id',
    requireAuth,
    maybeUploadChannelAttachments,
    async (req: AuthenticatedRequest, res: Response) => {
      const fileMap = (req.files as Record<string, Express.Multer.File[]> | undefined) || {};
      const uploadedFiles: Express.Multer.File[] = [
        ...(fileMap.attachments || []),
        ...(fileMap.attachment || []),
      ];
      const cleanupUploadedFiles = () => {
        const names = uploadedFiles
          .map((f) => path.basename(f.filename || ''))
          .filter(Boolean);
        if (names.length > 0) {
          void Promise.allSettled(names.map((name) => deleteStoredFile('uploads', name)));
        }
      };

      try {
        const user = req.user!;
        if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
          cleanupUploadedFiles();
          res.status(403).json({
            error: 'Read-only manager accounts do not have permission to edit polls.',
          });
          return;
        }
        if (user.isBlocked) {
          cleanupUploadedFiles();
          res.status(403).json({error: 'Blocked accounts cannot edit polls.'});
          return;
        }

        const pollId = Number(req.params.id);
        if (!Number.isFinite(pollId) || pollId <= 0) {
          cleanupUploadedFiles();
          res.status(400).json({error: 'Invalid poll ID'});
          return;
        }

        const pollRow = (await db.select().from(polls).where(eq(polls.id, pollId)))[0];
        if (!pollRow) {
          cleanupUploadedFiles();
          res.status(404).json({error: 'Poll not found'});
          return;
        }

        const msg = (
          await db.select().from(messages).where(eq(messages.id, pollRow.messageId))
        )[0];
        const dept = (
          await db.select().from(departments).where(eq(departments.id, pollRow.channelId))
        )[0];
        if (!msg || !dept) {
          cleanupUploadedFiles();
          res.status(404).json({error: 'Poll channel not found'});
          return;
        }

        if (!dept.isGeneral && (!dept.isApproved || dept.isBlocked)) {
          cleanupUploadedFiles();
          res.status(403).json({error: 'This room is currently inactive or blocked.'});
          return;
        }

        if (
          !(await canUserReceiveChannelMessage(
            user,
            dept.isGeneral,
            dept.id,
            msg.citizenId,
            getDeptRoomType(dept),
          ))
        ) {
          cleanupUploadedFiles();
          res.status(403).json({error: 'You do not have access to this poll.'});
          return;
        }

        if (pollRow.creatorId !== user.id) {
          cleanupUploadedFiles();
          res.status(403).json({
            error: 'Only the poll creator can edit this poll.',
          });
          return;
        }

        const body = (req.body || {}) as {
          question?: unknown;
          options?: unknown;
          allowMultiple?: unknown;
          isAnonymous?: unknown;
          isClosed?: unknown;
          durationHours?: unknown;
          closesAt?: unknown;
          keepAssetIds?: unknown;
          keepLegacyAttachment?: unknown;
        };

        const nextQuestion = typeof body.question === 'string' ? body.question.trim() : '';
        if (!nextQuestion || nextQuestion.length > 240) {
          cleanupUploadedFiles();
          res.status(400).json({
            error: 'Poll question is required and must be 240 characters or fewer.',
          });
          return;
        }

        const reqHost = (req.get('x-forwarded-host') || req.get('host') || '')
          .split(',')[0]
          ?.trim();
        const questionCheck = checkTextAppropriateness(nextQuestion, {
          fieldLabel: 'Poll question',
          allowHost: reqHost || undefined,
        });
        if (!questionCheck.allowed) {
          cleanupUploadedFiles();
          res.status(400).json({error: questionCheck.reason});
          return;
        }

        // Validate optional updated choices
        let parsedOptions: Array<{id: number | null; label: string}> | null = null;
        if (body.options !== undefined) {
          let rawOptions: unknown = body.options;
          if (typeof rawOptions === 'string') {
            try {
              rawOptions = JSON.parse(rawOptions);
            } catch {
              cleanupUploadedFiles();
              res.status(400).json({error: 'Poll options must be a valid array.'});
              return;
            }
          }
          if (!Array.isArray(rawOptions)) {
            cleanupUploadedFiles();
            res.status(400).json({error: 'Poll options must be an array.'});
            return;
          }

          const existingOptions = await db
            .select()
            .from(pollOptions)
            .where(eq(pollOptions.pollId, pollRow.id));
          const existingOptionIdSet = new Set(existingOptions.map((o) => o.id));
          const seenOptionIds = new Set<number>();
          const normalizedOptions: Array<{id: number | null; label: string}> = [];

          for (const rawOpt of rawOptions) {
            let optId: number | null = null;
            let rawLabel = '';
            if (typeof rawOpt === 'string') {
              rawLabel = rawOpt;
            } else if (rawOpt && typeof rawOpt === 'object') {
              const obj = rawOpt as {id?: unknown; label?: unknown};
              rawLabel = typeof obj.label === 'string' ? obj.label : '';
              if (obj.id !== undefined && obj.id !== null && obj.id !== '') {
                const candidateId = Number(obj.id);
                if (
                  !Number.isInteger(candidateId) ||
                  candidateId <= 0 ||
                  !existingOptionIdSet.has(candidateId) ||
                  seenOptionIds.has(candidateId)
                ) {
                  cleanupUploadedFiles();
                  res.status(400).json({error: 'Invalid or duplicate poll option identifier.'});
                  return;
                }
                optId = candidateId;
                seenOptionIds.add(candidateId);
              }
            } else {
              cleanupUploadedFiles();
              res.status(400).json({error: 'Each poll option must be text or an option object.'});
              return;
            }

            const label = rawLabel.trim();
            if (!label) continue;
            if (label.length > 120) {
              cleanupUploadedFiles();
              res.status(400).json({
                error: 'Each poll option must be 120 characters or fewer.',
              });
              return;
            }
            normalizedOptions.push({id: optId, label});
          }

          if (normalizedOptions.length < 2 || normalizedOptions.length > 10) {
            cleanupUploadedFiles();
            res.status(400).json({
              error: 'Provide between 2 and 10 non-empty poll options.',
            });
            return;
          }

          const seenLabels = new Set<string>();
          for (const opt of normalizedOptions) {
            const normalized = opt.label.toLowerCase();
            if (seenLabels.has(normalized)) {
              cleanupUploadedFiles();
              res.status(400).json({
                error: `Duplicate poll option "${opt.label}". Each option must be unique.`,
              });
              return;
            }
            seenLabels.add(normalized);
            const optCheck = checkTextAppropriateness(opt.label, {
              fieldLabel: 'Poll option',
              allowHost: reqHost || undefined,
            });
            if (!optCheck.allowed) {
              cleanupUploadedFiles();
              res.status(400).json({error: optCheck.reason});
              return;
            }
          }
          parsedOptions = normalizedOptions;
        }

        const parseOptionalBool = (val: unknown): boolean | undefined => {
          if (typeof val === 'boolean') return val;
          if (val === 'true') return true;
          if (val === 'false') return false;
          return undefined;
        };

        const parsedAllowMultiple = parseOptionalBool(body.allowMultiple);
        const nextAllowMultiple =
          parsedAllowMultiple !== undefined ? parsedAllowMultiple : Boolean(pollRow.allowMultiple);

        const parsedIsAnonymous = parseOptionalBool(body.isAnonymous);
        const nextIsAnonymous =
          parsedIsAnonymous !== undefined ? parsedIsAnonymous : Boolean(pollRow.isAnonymous);

        const parsedIsClosed = parseOptionalBool(body.isClosed);

        // Validate optional deadline updates
        let nextClosesAt: string | null = pollRow.closesAt ?? null;
        let deadlineExplicitlyUpdated = false;
        if (body.durationHours !== undefined) {
          deadlineExplicitlyUpdated = true;
          if (body.durationHours === null || body.durationHours === '') {
            nextClosesAt = null;
          } else {
            const parsedHours = Number(body.durationHours);
            if (!Number.isFinite(parsedHours) || parsedHours <= 0 || parsedHours > 720) {
              cleanupUploadedFiles();
              res.status(400).json({
                error: 'Poll duration must be between 1 hour and 30 days (720 hours).',
              });
              return;
            }
            nextClosesAt = new Date(Date.now() + parsedHours * 3600_000).toISOString();
          }
        } else if (body.closesAt !== undefined) {
          deadlineExplicitlyUpdated = true;
          if (body.closesAt === null || body.closesAt === '') {
            nextClosesAt = null;
          } else if (typeof body.closesAt === 'string') {
            const trimmedClosesAt = body.closesAt.trim();
            if (!trimmedClosesAt) {
              nextClosesAt = null;
            } else if (trimmedClosesAt === (pollRow.closesAt ?? '')) {
              nextClosesAt = pollRow.closesAt ?? null;
              deadlineExplicitlyUpdated = false;
            } else {
              const parsedMs = Date.parse(trimmedClosesAt);
              const nowMs = Date.now();
              if (!Number.isFinite(parsedMs) || parsedMs <= nowMs) {
                cleanupUploadedFiles();
                res.status(400).json({
                  error: 'Poll closing time must be in the future.',
                });
                return;
              }
              if (parsedMs > nowMs + 365 * 24 * 3600_000) {
                cleanupUploadedFiles();
                res.status(400).json({
                  error: 'Poll closing time cannot be more than 1 year in the future.',
                });
                return;
              }
              nextClosesAt = new Date(parsedMs).toISOString();
            }
          } else {
            cleanupUploadedFiles();
            res.status(400).json({error: 'Invalid poll closing time.'});
            return;
          }
        }

        const now = new Date().toISOString();
        let nextIsClosed = Boolean(pollRow.isClosed);
        let nextClosedAt = pollRow.closedAt ?? null;

        if (parsedIsClosed === true) {
          nextIsClosed = true;
          nextClosedAt = pollRow.closedAt || now;
        } else if (parsedIsClosed === false) {
          nextIsClosed = false;
          nextClosedAt = null;
          const nextClosesMs = nextClosesAt ? Date.parse(nextClosesAt) : NaN;
          if (!deadlineExplicitlyUpdated && Number.isFinite(nextClosesMs) && nextClosesMs <= Date.now()) {
            nextClosesAt = null;
          }
        }

        // Validate optional media updates
        const existingAssets = (
          await db.select().from(mediaAssets).where(eq(mediaAssets.messageId, msg.id))
        ).sort((a, b) => a.id - b.id);

        const mediaModified =
          body.keepAssetIds !== undefined ||
          body.keepLegacyAttachment !== undefined ||
          uploadedFiles.length > 0;

        let keptAssets = existingAssets;
        let removedAssets: Array<typeof mediaAssets.$inferSelect> = [];
        const clearLegacyAttachment =
          existingAssets.length === 0 &&
          Boolean(msg.attachmentUrl) &&
          (body.keepLegacyAttachment === false || body.keepLegacyAttachment === 'false');

        if (mediaModified) {
          if (body.keepAssetIds !== undefined) {
            let rawKeepIds: unknown = body.keepAssetIds;
            if (typeof rawKeepIds === 'string') {
              try {
                rawKeepIds = JSON.parse(rawKeepIds);
              } catch {
                cleanupUploadedFiles();
                res.status(400).json({error: 'keepAssetIds must be a valid array.'});
                return;
              }
            }
            if (!Array.isArray(rawKeepIds)) {
              cleanupUploadedFiles();
              res.status(400).json({error: 'keepAssetIds must be an array.'});
              return;
            }
            const keepIdSet = new Set(
              rawKeepIds
                .map((id) => Number(id))
                .filter((id) => Number.isInteger(id) && id > 0),
            );
            keptAssets = existingAssets.filter((asset) => keepIdSet.has(asset.id));
            removedAssets = existingAssets.filter((asset) => !keepIdSet.has(asset.id));
          }

          if (keptAssets.length + uploadedFiles.length > 10) {
            cleanupUploadedFiles();
            res.status(400).json({
              error: 'You can attach up to 10 media files per poll.',
            });
            return;
          }

          if (uploadedFiles.length > 0) {
            const limitMb = await getMessageMediaLimitMb();
            const limitBytes = await getMessageMediaLimitBytes();
            const keptBytes = keptAssets.reduce((sum, a) => sum + (a.sizeBytes || 0), 0);
            const newBytes = uploadedFiles.reduce((sum, f) => sum + (f.size || 0), 0);
            if (keptBytes + newBytes >= limitBytes) {
              cleanupUploadedFiles();
              res.status(400).json({
                error: `Total poll media size must be less than ${limitMb} MB.`,
              });
              return;
            }
            for (const f of uploadedFiles) {
              const fileNameCheck = checkTextAppropriateness(
                path
                  .basename(f.originalname || '', path.extname(f.originalname || ''))
                  .replace(/[_-]+/g, ' '),
                {fieldLabel: 'Attachment filename'},
              );
              if (!fileNameCheck.allowed) {
                cleanupUploadedFiles();
                res.status(400).json({error: fileNameCheck.reason});
                return;
              }
            }
          }
        }

        const updatedMsgRow = await runTransaction(async (tx) => {
          await tx
            .update(polls)
            .set({
              question: nextQuestion,
              allowMultiple: nextAllowMultiple,
              isAnonymous: nextIsAnonymous,
              isClosed: nextIsClosed,
              closedAt: nextClosedAt,
              closesAt: nextClosesAt,
            })
            .where(eq(polls.id, pollRow.id));

          // Update poll options if provided
          if (parsedOptions) {
            const existingRows = await tx
              .select()
              .from(pollOptions)
              .where(eq(pollOptions.pollId, pollRow.id));
            const keptIdSet = new Set(
              parsedOptions.map((o) => o.id).filter((id): id is number => id !== null),
            );
            const removedOptionIds = existingRows
              .map((o) => o.id)
              .filter((id) => !keptIdSet.has(id));

            if (removedOptionIds.length > 0) {
              await tx
                .delete(pollVotes)
                .where(inArray(pollVotes.optionId, removedOptionIds));
              await tx
                .delete(pollOptions)
                .where(inArray(pollOptions.id, removedOptionIds));
            }

            for (let i = 0; i < parsedOptions.length; i += 1) {
              const item = parsedOptions[i];
              if (item.id !== null) {
                await tx
                  .update(pollOptions)
                  .set({label: item.label, sortOrder: i})
                  .where(eq(pollOptions.id, item.id));
              } else {
                await tx.insert(pollOptions).values({
                  pollId: pollRow.id,
                  label: item.label,
                  sortOrder: i,
                });
              }
            }
          }

          // If switching from multiple-choice to single-choice, retain at most one vote per user
          if (Boolean(pollRow.allowMultiple) && !nextAllowMultiple) {
            const allVotes = (
              await tx.select().from(pollVotes).where(eq(pollVotes.pollId, pollRow.id))
            ).sort((a, b) => a.id - b.id);
            const seenVoters = new Set<number>();
            const extraVoteIds: number[] = [];
            for (const v of allVotes) {
              if (seenVoters.has(v.userId)) {
                extraVoteIds.push(v.id);
              } else {
                seenVoters.add(v.userId);
              }
            }
            if (extraVoteIds.length > 0) {
              await tx.delete(pollVotes).where(inArray(pollVotes.id, extraVoteIds));
            }
          }

          // Update media assets and message attachment metadata if modified
          let nextAttachmentPatch: Partial<typeof messages.$inferInsert> = {};
          if (mediaModified) {
            if (removedAssets.length > 0) {
              await tx
                .delete(mediaAssets)
                .where(inArray(mediaAssets.id, removedAssets.map((a) => a.id)));
            }

            const insertedAssets: Array<typeof mediaAssets.$inferSelect> = [];
            for (const uploaded of uploadedFiles) {
              const mediaKind = inferAttachmentKind(uploaded.mimetype, uploaded.originalname);
              const [inserted] = await tx
                .insert(mediaAssets)
                .values({
                  messageId: msg.id,
                  channelId: dept.id,
                  senderId: msg.senderId,
                  recipientId: msg.recipientId,
                  citizenId: msg.citizenId,
                  mediaKind,
                  storageFilename: uploaded.filename,
                  originalName: uploaded.originalname,
                  mimeType: uploaded.mimetype || 'application/octet-stream',
                  sizeBytes: uploaded.size,
                  createdAt: now,
                })
                .returning();
              if (inserted) insertedAssets.push(inserted);
            }

            const combinedAssets = [...keptAssets, ...insertedAssets];
            if (combinedAssets.length > 0) {
              const primary = combinedAssets[0];
              nextAttachmentPatch = {
                attachmentUrl: signUploadFilename(primary.storageFilename),
                attachmentName: primary.originalName,
                attachmentType: primary.mediaKind,
                attachmentSize: primary.sizeBytes,
              };
            } else if (existingAssets.length > 0 || clearLegacyAttachment) {
              nextAttachmentPatch = {
                attachmentUrl: null,
                attachmentName: null,
                attachmentType: null,
                attachmentSize: null,
              };
            }
          }

          const [updated] = await tx
            .update(messages)
            .set({
              editedAt: now,
              ...nextAttachmentPatch,
            })
            .where(eq(messages.id, msg.id))
            .returning();
          return updated;
        });

        if (removedAssets.length > 0) {
          await Promise.allSettled(
            removedAssets
              .map((a) => path.basename(a.storageFilename || ''))
              .filter(Boolean)
              .map((safeName) => deleteStoredFile('uploads', safeName)),
          );
        }

        const [hydratedMessage] = await hydrateMessages([updatedMsgRow], dept.slug, user.id);
        if (!hydratedMessage || !hydratedMessage.poll) {
          res.status(500).json({error: 'Unable to load updated poll state'});
          return;
        }

        await broadcastMessageUpdated(hydratedMessage, dept.isGeneral, {
          actorUserId: user.id,
        });

        res.json({ok: true, poll: hydratedMessage.poll, message: hydratedMessage});
      } catch (err) {
        cleanupUploadedFiles();
        console.error('Failed to edit poll:', err);
        res.status(500).json({error: 'Failed to update poll'});
      }
    },
  );

  // Sender-only multimedia deletion (supports deleting a single ?assetId=... or all media on a message)
  app.delete(
    '/api/messages/:id/media',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
        res.status(403).json({
          error: 'Read-only manager accounts do not have permission to delete messages or media.',
        });
        return;
      }

      const msgId = Number(req.params.id);
      if (!Number.isFinite(msgId)) {
        res.status(400).json({error: 'Invalid message ID'});
        return;
      }

      const msg = (await db.select().from(messages).where(eq(messages.id, msgId)))[0];
      if (!msg) {
        res.status(404).json({error: 'Message not found'});
        return;
      }

      if (msg.senderId !== user.id) {
        res.status(403).json({
          error: 'Only the original sender can delete uploaded media.',
        });
        return;
      }

      const dept = (await db.select().from(departments).where(eq(departments.id, msg.channelId)))[0];
      const rawAssetId = req.query.assetId ? Number(req.query.assetId) : null;

      if (rawAssetId && Number.isFinite(rawAssetId)) {
        const targetAsset = (await db
          .select()
          .from(mediaAssets)
          .where(and(eq(mediaAssets.id, rawAssetId), eq(mediaAssets.messageId, msg.id))))[0];
        if (!targetAsset) {
          res.status(404).json({error: 'Attachment not found on this message.'});
          return;
        }
        const safeName = path.basename(targetAsset.storageFilename || '');
        if (safeName) {
          await deleteStoredFile('uploads', safeName);
        }
        (await db.delete(mediaAssets).where(eq(mediaAssets.id, targetAsset.id)));

        const remaining = (await db
          .select()
          .from(mediaAssets)
          .where(eq(mediaAssets.messageId, msg.id)))
          .sort((a, b) => a.id - b.id);

        if (remaining.length > 0) {
          const nextPrimary = remaining[0];
          const updated = (await db
            .update(messages)
            .set({
              attachmentUrl: signUploadFilename(nextPrimary.storageFilename),
              attachmentName: nextPrimary.originalName,
              attachmentType: nextPrimary.mediaKind,
              attachmentSize: nextPrimary.sizeBytes,
            })
            .where(eq(messages.id, msg.id))
            .returning())[0];
          const [hydrated] = await hydrateMessages([updated], dept?.slug, user.id);
          if (dept && hydrated) {
            await broadcastMessageUpdated(hydrated, dept.isGeneral);
          }
          res.json({ok: true, deletedMessage: false, message: hydrated});
          return;
        }
      } else {
        await unlinkMediaForMessage(msg.id);
      }

      const hasLinkedPoll = Boolean(
        (await db.select({id: polls.id}).from(polls).where(eq(polls.messageId, msg.id)))[0],
      );

      if (msg.content.trim().length > 0 || hasLinkedPoll) {
        const updated = (await db
          .update(messages)
          .set({
            attachmentUrl: null,
            attachmentName: null,
            attachmentType: null,
            attachmentSize: null,
          })
          .where(eq(messages.id, msg.id))
          .returning())[0];

        const [hydrated] = await hydrateMessages([updated], dept?.slug, user.id);
        if (dept && hydrated) {
          await broadcastMessageUpdated(hydrated, dept.isGeneral);
        }
        res.json({ok: true, deletedMessage: false, message: hydrated});
        return;
      }

      (await db.delete(messages).where(eq(messages.id, msg.id)));
      if (dept) {
        await broadcastMessageDeleted({
          messageId: msg.id,
          channelId: dept.id,
          channelIsGeneral: dept.isGeneral,
          citizenId: msg.citizenId,
        });
      }
      res.json({ok: true, deletedMessage: true});
    },
  );

  // Sender-only message text editing
  app.patch(
    '/api/messages/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
        res.status(403).json({
          error: 'Read-only manager accounts do not have permission to edit messages.',
        });
        return;
      }
      if (user.isBlocked) {
        res.status(403).json({error: 'Your account is blocked from sending or editing messages.'});
        return;
      }

      const msgId = Number(req.params.id);
      if (!Number.isFinite(msgId) || msgId <= 0) {
        res.status(400).json({error: 'Invalid message ID'});
        return;
      }

      const msg = (await db.select().from(messages).where(eq(messages.id, msgId)))[0];
      if (!msg) {
        res.status(404).json({error: 'Message not found'});
        return;
      }

      if (msg.senderId !== user.id) {
        res.status(403).json({
          error: 'Only the original sender can edit this message.',
        });
        return;
      }

      const dept = (await db.select().from(departments).where(eq(departments.id, msg.channelId)))[0];
      if (!dept) {
        res.status(404).json({error: 'Channel not found'});
        return;
      }
      if (!dept.isGeneral && (!dept.isApproved || dept.isBlocked)) {
        res.status(403).json({
          error: 'Messages cannot be edited while this department room is inactive or blocked.',
        });
        return;
      }

      const rawContent = (req.body as {content?: unknown})?.content;
      if (typeof rawContent !== 'string') {
        res.status(400).json({error: 'Message text must be a string.'});
        return;
      }
      const nextContent = rawContent.trim();
      if (nextContent.length > 4000) {
        res.status(400).json({error: 'Message text cannot exceed 4,000 characters.'});
        return;
      }
      const hasLinkedPoll = Boolean(
        (await db
          .select({id: polls.id})
          .from(polls)
          .where(eq(polls.messageId, msg.id)))[0],
      );
      if (hasLinkedPoll) {
        res.status(400).json({
          error: 'Polls cannot be edited as text messages. Close or delete the poll instead.',
        });
        return;
      }

      const hasLinkedMedia =
        Boolean(msg.attachmentUrl) ||
        Boolean(
          (await db
            .select({id: mediaAssets.id})
            .from(mediaAssets)
            .where(eq(mediaAssets.messageId, msg.id)))[0],
        );
      if (!nextContent && !hasLinkedMedia) {
        res.status(400).json({
          error: 'Message text cannot be empty. Delete the message instead.',
        });
        return;
      }

      if (nextContent) {
        const reqHost = (req.get('x-forwarded-host') || req.get('host') || '')
          .split(',')[0]
          ?.trim();
        const editCheck = checkTextAppropriateness(nextContent, {
          fieldLabel: 'Message',
          allowHost: reqHost || undefined,
        });
        if (!editCheck.allowed) {
          res.status(400).json({error: editCheck.reason});
          return;
        }
      }

      if (nextContent === msg.content) {
        const [hydrated] = await hydrateMessages([msg], dept.slug);
        res.json({message: hydrated});
        return;
      }

      const editedAt = new Date().toISOString();
      const updated = (await db
        .update(messages)
        .set({content: nextContent, editedAt})
        .where(eq(messages.id, msg.id))
        .returning())[0];

      const [hydrated] = await hydrateMessages([updated], dept.slug);
      if (hydrated) {
        await broadcastMessageUpdated(hydrated, dept.isGeneral);
      }
      res.json({message: hydrated});
    },
  );

  // Sender-only message deletion (also unlinks any attached media)
  app.delete(
    '/api/messages/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
        res.status(403).json({
          error: 'Read-only manager accounts do not have permission to delete messages.',
        });
        return;
      }

      const msgId = Number(req.params.id);
      if (!Number.isFinite(msgId)) {
        res.status(400).json({error: 'Invalid message ID'});
        return;
      }

      const msg = (await db.select().from(messages).where(eq(messages.id, msgId)))[0];
      if (!msg) {
        res.status(404).json({error: 'Message not found'});
        return;
      }

      if (msg.senderId !== user.id) {
        res.status(403).json({
          error: 'Only the sender of a message can delete it and its media.',
        });
        return;
      }

      const dept = (await db.select().from(departments).where(eq(departments.id, msg.channelId)))[0];
      await unlinkMediaForMessage(msg.id);
      (await db.delete(messages).where(eq(messages.id, msg.id)));
      if (dept) {
        await broadcastMessageDeleted({
          messageId: msg.id,
          channelId: dept.id,
          channelIsGeneral: dept.isGeneral,
          citizenId: msg.citizenId,
        });
      }
      res.json({ok: true});
    },
  );

  // Pin or unpin a message (administrators or managers with moderation rights)
  app.patch(
    '/api/messages/:id/pin',
    requireAuth,
    requireRight('canModerateMessages'),
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const msgId = Number(req.params.id);
      if (!Number.isFinite(msgId) || msgId <= 0) {
        res.status(400).json({error: 'Invalid message ID'});
        return;
      }

      const msg = (await db.select().from(messages).where(eq(messages.id, msgId)))[0];
      if (!msg) {
        res.status(404).json({error: 'Message not found'});
        return;
      }

      const dept = (await db.select().from(departments).where(eq(departments.id, msg.channelId)))[0];
      if (!dept) {
        res.status(404).json({error: 'Channel not found'});
        return;
      }

      const body = (req.body || {}) as {pinned?: unknown};
      const nextPinned =
        typeof body.pinned === 'boolean' ? body.pinned : !Boolean(msg.isPinned);

      const updated = (await db
        .update(messages)
        .set({
          isPinned: nextPinned,
          pinnedAt: nextPinned ? new Date().toISOString() : null,
          pinnedById: nextPinned ? user.id : null,
        })
        .where(eq(messages.id, msg.id))
        .returning())[0];

      const [hydrated] = await hydrateMessages([updated], dept.slug, user.id);
      if (hydrated) {
        await broadcastMessageUpdated(hydrated, dept.isGeneral);
      }
      res.json({message: hydrated});
    },
  );

  // Inquiry status update
  app.patch(
    '/api/channels/:slug/inquiries/:citizenId/status',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      const citizenId = Number(req.params.citizenId);
      const status = req.body.status === 'resolved' ? 'resolved' : 'open';

      if (!dept || dept.isGeneral || !dept.isApproved || !Number.isFinite(citizenId)) {
        res.status(400).json({error: 'Invalid or unapproved department inquiry parameters'});
        return;
      }

      const canReplyInquiry =
        user.role === 'admin' ||
        hasAdminRight(user, 'canParticipateInChat') ||
        (user.role === 'department' && user.departmentId === dept.id);
      if (!canReplyInquiry) {
        res.status(403).json({
          error: 'Only assigned department officers or authorized centre managers can update inquiry status.',
        });
        return;
      }

      if (user.role === 'department') {
        const access = await checkDepartmentInquiryAccess(user, dept, citizenId);
        if (!access.allowed) {
          res.status(access.status).json({
            error: access.error,
            code: access.code,
            assignedOfficerId: access.assignedOfficerId,
          });
          return;
        }
      }

      (await db.update(messages)
        .set({status})
        .where(and(eq(messages.channelId, dept.id), eq(messages.citizenId, citizenId))));

      const now = new Date().toISOString();
      const existingTicket = (await db
        .select()
        .from(inquiryTickets)
        .where(and(eq(inquiryTickets.channelId, dept.id), eq(inquiryTickets.citizenId, citizenId))))[0];
      if (existingTicket) {
        (await db
          .update(inquiryTickets)
          .set({
            status: status === 'resolved' ? 'resolved' : 'open',
            resolvedAt: status === 'resolved' ? now : null,
            updatedAt: now,
          })
          .where(eq(inquiryTickets.id, existingTicket.id)));
      } else {
        (await db.insert(inquiryTickets).values({
          channelId: dept.id,
          citizenId,
          priority: 'normal',
          priorityOrder: 0,
          queueLane: 'intake',
          status: status === 'resolved' ? 'resolved' : 'open',
          resolvedAt: status === 'resolved' ? now : null,
          createdAt: now,
          updatedAt: now,
        }));
      }

      await broadcastInquiryStatus({
        channelId: dept.id,
        citizenId,
        status,
      });

      if (status === 'resolved') {
        await revokeInquiryDepartmentDataAccessGrants({
          channelId: dept.id,
          citizenId,
          revokedById: user.id,
          reasonLabel: 'inquiry resolved',
          req,
        });
        const citizen = (await db.select().from(users).where(eq(users.id, citizenId)))[0];
        if (citizen && !citizen.isBlocked && citizen.emailNotifications) {
          void sendEmailNotification({
            to: citizen.email,
            subject: `[${dept.shortCode}] Your Inquiry Has Been Marked Resolved`,
            text: `Hello ${citizen.name}, your inquiry with ${dept.name} was marked as resolved by ${user.name}.`,
            html: `<p>Hello <strong>${escapeHtml(citizen.name)}</strong>,</p><p>Your inquiry with <strong>${escapeHtml(dept.name)}</strong> has been marked <strong>Resolved</strong> by ${escapeHtml(user.name)}.</p>`,
          });
        }
      }

      res.json({ok: true, status});
    },
  );

  // Post-resolution citizen satisfaction feedback
  app.get(
    '/api/channels/:slug/inquiry-feedback',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = req.user!;
        const dept = await getDepartmentBySlug(String(req.params.slug));
        if (!dept || dept.isGeneral || getDeptRoomType(dept) === 'custom' || !dept.isApproved) {
          res.status(404).json({error: 'Department not found'});
          return;
        }
        const rows = await db
          .select({
            rating: inquiryFeedback.rating,
            comment: inquiryFeedback.comment,
            createdAt: inquiryFeedback.createdAt,
            updatedAt: inquiryFeedback.updatedAt,
          })
          .from(inquiryFeedback)
          .where(
            and(eq(inquiryFeedback.channelId, dept.id), eq(inquiryFeedback.citizenId, user.id)),
          )
          .limit(1);
        res.json({feedback: rows[0] ?? null});
      } catch (err) {
        console.error('Failed to load inquiry feedback:', err);
        res.status(500).json({error: 'Unable to load feedback right now.'});
      }
    },
  );

  app.put(
    '/api/channels/:slug/inquiry-feedback',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = req.user!;
        if (user.role !== 'citizen') {
          res.status(403).json({error: 'Only citizens can rate their resolved inquiries.'});
          return;
        }
        const dept = await getDepartmentBySlug(String(req.params.slug));
        if (!dept || dept.isGeneral || getDeptRoomType(dept) === 'custom' || !dept.isApproved) {
          res.status(404).json({error: 'Department not found'});
          return;
        }

        const ratingRaw = String(req.body?.rating || '').trim();
        if (ratingRaw !== 'helpful' && ratingRaw !== 'needs_help') {
          res.status(400).json({error: 'Please select Helpful or Needs more help.'});
          return;
        }
        const rating: 'helpful' | 'needs_help' = ratingRaw;
        const comment =
          typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, 500) : '';

        // Ensure the citizen actually has a resolved inquiry in this department.
        const [ticketRow] = await db
          .select({status: inquiryTickets.status})
          .from(inquiryTickets)
          .where(and(eq(inquiryTickets.channelId, dept.id), eq(inquiryTickets.citizenId, user.id)))
          .limit(1);

        let isResolved = ticketRow?.status === 'resolved';
        if (!isResolved) {
          const [lastMsg] = await db
            .select({status: messages.status})
            .from(messages)
            .where(and(eq(messages.channelId, dept.id), eq(messages.citizenId, user.id)))
            .orderBy(desc(messages.id))
            .limit(1);
          isResolved = lastMsg?.status === 'resolved';
        }

        if (!isResolved) {
          res.status(400).json({error: 'Feedback is available once your inquiry is marked resolved.'});
          return;
        }

        const now = new Date().toISOString();
        const [existing] = await db
          .select({id: inquiryFeedback.id, createdAt: inquiryFeedback.createdAt})
          .from(inquiryFeedback)
          .where(
            and(eq(inquiryFeedback.channelId, dept.id), eq(inquiryFeedback.citizenId, user.id)),
          )
          .limit(1);

        if (existing) {
          await db
            .update(inquiryFeedback)
            .set({rating, comment, updatedAt: now})
            .where(eq(inquiryFeedback.id, existing.id));
          res.json({
            ok: true,
            feedback: {rating, comment, createdAt: existing.createdAt, updatedAt: now},
          });
          return;
        }

        await db.insert(inquiryFeedback).values({
          channelId: dept.id,
          citizenId: user.id,
          rating,
          comment,
          createdAt: now,
          updatedAt: now,
        });
        res.json({
          ok: true,
          feedback: {rating, comment, createdAt: now, updatedAt: now},
        });
      } catch (err) {
        console.error('Failed to save inquiry feedback:', err);
        res.status(500).json({error: 'Unable to save feedback right now.'});
      }
    },
  );

  app.get(
    '/api/admin/inquiry-feedback/summary',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = req.user!;
        if (user.role !== 'admin' && user.role !== 'manager') {
          res.status(403).json({error: 'Admin or manager access required.'});
          return;
        }

        const rows = await db
          .select({
            id: inquiryFeedback.id,
            rating: inquiryFeedback.rating,
            comment: inquiryFeedback.comment,
            createdAt: inquiryFeedback.updatedAt,
            departmentName: departments.name,
          })
          .from(inquiryFeedback)
          .innerJoin(departments, eq(departments.id, inquiryFeedback.channelId))
          .orderBy(desc(inquiryFeedback.updatedAt));

        let helpfulCount = 0;
        let needsHelpCount = 0;
        for (const row of rows) {
          if (row.rating === 'helpful') helpfulCount += 1;
          else needsHelpCount += 1;
        }
        const totalCount = helpfulCount + needsHelpCount;
        const satisfactionRate =
          totalCount > 0 ? Math.round((helpfulCount / totalCount) * 100) : null;
        const recent = rows
          .filter((r) => Boolean(r.comment && r.comment.trim()))
          .slice(0, 5)
          .map((r) => ({
            id: r.id,
            departmentName: r.departmentName,
            rating: r.rating,
            comment: r.comment,
            createdAt: r.createdAt,
          }));

        res.json({helpfulCount, needsHelpCount, totalCount, satisfactionRate, recent});
      } catch (err) {
        console.error('Failed to load feedback summary:', err);
        res.status(500).json({error: 'Unable to load citizen feedback summary.'});
      }
    },
  );

  // Officers eligible for inquiry assignment & task delegation inside a department desk
  app.get(
    '/api/channels/:slug/officers',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept || dept.isGeneral || getDeptRoomType(dept) === 'custom' || !dept.isApproved) {
        res.status(404).json({error: 'Department not found'});
        return;
      }
      const canView =
        user.role === 'admin' ||
        user.role === 'manager' ||
        (user.role === 'department' && user.departmentId === dept.id);
      if (!canView) {
        res.status(403).json({error: 'Only desk officers or centre managers can list desk officers.'});
        return;
      }

      const officers = (await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          departmentId: users.departmentId,
          avatarColor: users.avatarColor,
          avatarUrl: users.avatarUrl,
        })
        .from(users)
        .where(
          and(
            eq(users.isBlocked, false),
            or(
              and(eq(users.role, 'department'), eq(users.departmentId, dept.id)),
              eq(users.role, 'admin'),
              eq(users.role, 'manager'),
            ),
          ),
        ));

      officers.sort((a, b) => {
        const aOwn = a.departmentId === dept.id ? 0 : 1;
        const bOwn = b.departmentId === dept.id ? 0 : 1;
        if (aOwn !== bOwn) return aOwn - bOwn;
        return a.name.localeCompare(b.name);
      });

      res.json({officers});
    },
  );

  // Triage an inquiry: assign officer, change priority / bump up/down, move queue lane, save officer notes, or transfer chat to another desk
  app.patch(
    '/api/channels/:slug/inquiries/:citizenId/triage',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      const citizenId = Number(req.params.citizenId);
      if (!dept || dept.isGeneral || getDeptRoomType(dept) === 'custom' || !dept.isApproved || !Number.isFinite(citizenId)) {
        res.status(400).json({error: 'Invalid or unapproved department inquiry parameters'});
        return;
      }

      const canTriage =
        user.role === 'admin' ||
        hasAdminRight(user, 'canParticipateInChat') ||
        (user.role === 'department' && user.departmentId === dept.id);
      if (!canTriage) {
        res.status(403).json({error: 'Only assigned desk officers or authorized centre managers can manage inquiry queues.'});
        return;
      }

      const citizen = (await db.select().from(users).where(eq(users.id, citizenId)))[0];
      if (!citizen) {
        res.status(404).json({error: 'Citizen account not found'});
        return;
      }

      const body = (req.body || {}) as {
        assignedOfficerId?: number | null;
        claimForSelf?: boolean;
        handoffNote?: string;
        priority?: InquiryPriority;
        moveDirection?: 'up' | 'down';
        queueLane?: InquiryQueueLane;
        ticketStatus?: TicketStatus;
        internalNotes?: string;
        transferToChannelSlug?: string;
        transferNote?: string;
      };

      const validPriorities: ReadonlyArray<InquiryPriority> = ['urgent', 'high', 'normal', 'low'];
      const validLanes: ReadonlyArray<InquiryQueueLane> = [
        'intake',
        'triage',
        'processing',
        'ready_collection',
        'escalated',
      ];
      const validStatuses: ReadonlyArray<TicketStatus> = [
        'open',
        'in_progress',
        'waiting_citizen',
        'escalated',
        'resolved',
      ];

      const now = new Date().toISOString();
      await db
        .insert(inquiryTickets)
        .values({
          channelId: dept.id,
          citizenId,
          priority: 'normal',
          priorityOrder: 0,
          queueLane: 'intake',
          status: 'open',
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing();

      let ticket = (await db
        .select()
        .from(inquiryTickets)
        .where(and(eq(inquiryTickets.channelId, dept.id), eq(inquiryTickets.citizenId, citizenId))))[0];

      if (!ticket) {
        res.status(500).json({error: 'Unable to load inquiry ticket.'});
        return;
      }

      const previousAssignedOfficerId = ticket.assignedOfficerId;
      let claimedAtomically = false;
      const updates: Partial<typeof inquiryTickets.$inferInsert> = {
        updatedAt: now,
      };

      if (body.claimForSelf) {
        if (user.role === 'department') {
          const claimedRows = await db
            .update(inquiryTickets)
            .set({
              assignedOfficerId: user.id,
              assignedById: user.id,
              assignedAt: now,
              ...(ticket.status === 'open' ? {status: 'in_progress' as TicketStatus} : {}),
              updatedAt: now,
            })
            .where(
              and(
                eq(inquiryTickets.channelId, dept.id),
                eq(inquiryTickets.citizenId, citizenId),
                isNull(inquiryTickets.assignedOfficerId),
              ),
            )
            .returning();

          if (claimedRows.length > 0) {
            ticket = claimedRows[0];
            claimedAtomically = true;
          } else {
            const latestTicket = (
              await db
                .select()
                .from(inquiryTickets)
                .where(
                  and(
                    eq(inquiryTickets.channelId, dept.id),
                    eq(inquiryTickets.citizenId, citizenId),
                  ),
                )
            )[0];
            if (!latestTicket || latestTicket.assignedOfficerId !== user.id) {
              res.status(409).json({
                error: 'This inquiry was already claimed by another officer.',
                code: 'INQUIRY_ALREADY_CLAIMED',
                assignedOfficerId: latestTicket?.assignedOfficerId ?? null,
              });
              return;
            }
            ticket = latestTicket;
          }
        } else {
          updates.assignedOfficerId = user.id;
          updates.assignedById = user.id;
          updates.assignedAt = now;
          if (ticket.status === 'open') {
            updates.status = 'in_progress';
          }
        }
      } else if (user.role === 'department') {
        const access = await checkDepartmentInquiryAccess(user, dept, citizenId, ticket);
        if (!access.allowed) {
          res.status(access.status).json({
            error: access.error,
            code: access.code,
            assignedOfficerId: access.assignedOfficerId,
          });
          return;
        }
      }

      if (!body.claimForSelf && body.assignedOfficerId !== undefined) {
        if (body.assignedOfficerId === null) {
          updates.assignedOfficerId = null;
          updates.assignedById = user.id;
          updates.assignedAt = null;
          if (ticket.status === 'in_progress') {
            updates.status = 'open';
          }
          if (typeof body.handoffNote === 'string' && body.handoffNote.trim()) {
            const cleanHandoff = body.handoffNote.trim().slice(0, 300);
            const noteCheck = checkTextAppropriateness(cleanHandoff, {fieldLabel: 'Handoff note'});
            if (!noteCheck.allowed) {
              res.status(400).json({error: noteCheck.reason});
              return;
            }
            const stamp = `[Released to queue by ${user.name}] ${cleanHandoff}`;
            updates.internalNotes = [ticket.internalNotes?.trim(), stamp]
              .filter(Boolean)
              .join('\n')
              .slice(-2000);
          }
        } else {
          const targetOfficerId = Number(body.assignedOfficerId);
          const officer = (await db.select().from(users).where(eq(users.id, targetOfficerId)))[0];
          if (
            !officer ||
            officer.isBlocked ||
            (officer.role !== 'admin' &&
              officer.role !== 'manager' &&
              !(officer.role === 'department' && officer.departmentId === dept.id))
          ) {
            res.status(400).json({error: 'Selected assignee must be an active officer in this desk or a centre manager.'});
            return;
          }
          updates.assignedOfficerId = officer.id;
          updates.assignedById = user.id;
          updates.assignedAt = now;
          if (ticket.status === 'open') {
            updates.status = 'in_progress';
          }
          if (typeof body.handoffNote === 'string' && body.handoffNote.trim()) {
            const cleanHandoff = body.handoffNote.trim().slice(0, 300);
            const noteCheck = checkTextAppropriateness(cleanHandoff, {fieldLabel: 'Handoff note'});
            if (!noteCheck.allowed) {
              res.status(400).json({error: noteCheck.reason});
              return;
            }
            const stamp = `[Handed off by ${user.name} to ${officer.name}] ${cleanHandoff}`;
            updates.internalNotes = [ticket.internalNotes?.trim(), stamp]
              .filter(Boolean)
              .join('\n')
              .slice(-2000);
          }
        }
      }

      let nextPriority: InquiryPriority = ticket.priority;
      if (body.priority && validPriorities.includes(body.priority)) {
        nextPriority = body.priority;
        updates.priority = body.priority;
      }

      if (body.moveDirection === 'up' || body.moveDirection === 'down') {
        const siblings = (await db
          .select({priorityOrder: inquiryTickets.priorityOrder})
          .from(inquiryTickets)
          .where(
            and(
              eq(inquiryTickets.channelId, dept.id),
              eq(inquiryTickets.priority, nextPriority),
              sql`${inquiryTickets.citizenId} != ${citizenId}`,
            ),
          ));
        if (body.moveDirection === 'up') {
          const maxOrder = siblings.reduce((m, s) => Math.max(m, s.priorityOrder), ticket.priorityOrder);
          updates.priorityOrder = maxOrder + 1;
        } else {
          const minOrder = siblings.reduce((m, s) => Math.min(m, s.priorityOrder), ticket.priorityOrder);
          updates.priorityOrder = minOrder - 1;
        }
      }

      if (body.queueLane && validLanes.includes(body.queueLane)) {
        updates.queueLane = body.queueLane;
      }

      if (body.ticketStatus && validStatuses.includes(body.ticketStatus)) {
        updates.status = body.ticketStatus;
        updates.resolvedAt = body.ticketStatus === 'resolved' ? now : null;
        const msgStatus = body.ticketStatus === 'resolved' ? 'resolved' : 'open';
        (await db
          .update(messages)
          .set({status: msgStatus})
          .where(and(eq(messages.channelId, dept.id), eq(messages.citizenId, citizenId))));
        await broadcastInquiryStatus({
          channelId: dept.id,
          citizenId,
          status: msgStatus,
        });
      }

      if (typeof body.internalNotes === 'string') {
        const notesCheck = checkTextAppropriateness(body.internalNotes, {fieldLabel: 'Internal notes'});
        if (!notesCheck.allowed) {
          res.status(400).json({error: notesCheck.reason});
          return;
        }
        updates.internalNotes = body.internalNotes.trim().slice(0, 2000);
      }

      let transferredToDepartment: typeof departments.$inferSelect | null = null;
      if (typeof body.transferToChannelSlug === 'string' && body.transferToChannelSlug.trim()) {
        const targetDept = await getDepartmentBySlug(body.transferToChannelSlug.trim());
        if (
          !targetDept ||
          targetDept.id === dept.id ||
          targetDept.isGeneral ||
          getDeptRoomType(targetDept) !== 'department' ||
          !targetDept.isApproved ||
          targetDept.isBlocked
        ) {
          res.status(400).json({error: 'Select another active, approved service desk to transfer this chat.'});
          return;
        }

        const cleanTransferNote =
          typeof body.transferNote === 'string' && body.transferNote.trim()
            ? body.transferNote.trim().slice(0, 400)
            : 'Escalated / transferred for specialist desk handling.';
        const transferCheck = checkTextAppropriateness(cleanTransferNote, {fieldLabel: 'Transfer note'});
        if (!transferCheck.allowed) {
          res.status(400).json({error: transferCheck.reason});
          return;
        }

        updates.queueLane = 'escalated';
        updates.status = 'escalated';
        updates.escalatedToChannelId = targetDept.id;
        updates.escalationNote = cleanTransferNote;

        await db
          .insert(userDepartments)
          .values({
            userId: citizenId,
            departmentId: targetDept.id,
            createdAt: now,
          })
          .onConflictDoNothing();

        const targetTicket = (await db
          .select()
          .from(inquiryTickets)
          .where(and(eq(inquiryTickets.channelId, targetDept.id), eq(inquiryTickets.citizenId, citizenId))))[0];
        if (targetTicket) {
          (await db
            .update(inquiryTickets)
            .set({
              priority: nextPriority,
              queueLane: 'intake',
              status: 'open',
              escalationNote: `Transferred from ${dept.name} (${dept.shortCode}): ${cleanTransferNote}`,
              updatedAt: now,
            })
            .where(eq(inquiryTickets.id, targetTicket.id)));
        } else {
          (await db.insert(inquiryTickets).values({
            channelId: targetDept.id,
            citizenId,
            priority: nextPriority,
            priorityOrder: 1,
            queueLane: 'intake',
            status: 'open',
            escalationNote: `Transferred from ${dept.name} (${dept.shortCode}): ${cleanTransferNote}`,
            createdAt: now,
            updatedAt: now,
          }));
        }

        const [sourceNotice] = await db
          .insert(messages)
          .values({
            channelId: dept.id,
            senderId: user.id,
            citizenId,
            sendAsDepartment: user.role === 'department',
            content: `Transferred inquiry to ${targetDept.name} (${targetDept.shortCode}). Reason: ${cleanTransferNote}`,
            status: 'open',
            createdAt: now,
          })
          .returning();

        const [targetNotice] = await db
          .insert(messages)
          .values({
            channelId: targetDept.id,
            senderId: user.id,
            citizenId,
            sendAsDepartment: false,
            content: `Incoming inquiry transferred from ${dept.name} (${dept.shortCode}) by ${user.name}. Reason: ${cleanTransferNote}`,
            status: 'open',
            createdAt: now,
          })
          .returning();

        const [hydratedSource] = await hydrateMessages([sourceNotice], dept.slug);
        const [hydratedTarget] = await hydrateMessages([targetNotice], targetDept.slug);
        if (hydratedSource) await broadcastNewMessage(hydratedSource, false);
        if (hydratedTarget) await broadcastNewMessage(hydratedTarget, false);

        await broadcastInquiryTriage({
          channelId: targetDept.id,
          citizenId,
          priority: nextPriority,
          queueLane: 'intake',
          ticketStatus: 'open',
          assignedOfficerId: null,
        });

        transferredToDepartment = targetDept;
      }

      const updatedTicket =
        Object.keys(updates).length > 1
          ? (
              await db
                .update(inquiryTickets)
                .set(updates)
                .where(eq(inquiryTickets.id, ticket.id))
                .returning()
            )[0]
          : ticket;

      if (claimedAtomically || updates.assignedOfficerId !== undefined) {
        const assignmentAction = claimedAtomically
          ? 'inquiry_claimed'
          : updates.assignedOfficerId === null
            ? 'inquiry_released'
            : 'inquiry_assigned';
        void recordComplianceAudit({
          req,
          actorUserId: user.id,
          targetUserId: citizenId,
          category: 'governance',
          action: assignmentAction,
          summary:
            assignmentAction === 'inquiry_claimed'
              ? `${user.name} claimed inquiry #${citizenId} in ${dept.name}.`
              : assignmentAction === 'inquiry_released'
                ? `${user.name} released inquiry #${citizenId} back to the unassigned queue in ${dept.name}.`
                : `${user.name} assigned inquiry #${citizenId} in ${dept.name} to officer #${updates.assignedOfficerId}.`,
        });
      }

      if (transferredToDepartment) {
        await revokeInquiryDepartmentDataAccessGrants({
          channelId: dept.id,
          citizenId,
          revokedById: user.id,
          reasonLabel: `inquiry transferred to ${transferredToDepartment.name}`,
          req,
        });
      } else if (body.ticketStatus === 'resolved') {
        await revokeInquiryDepartmentDataAccessGrants({
          channelId: dept.id,
          citizenId,
          revokedById: user.id,
          reasonLabel: 'inquiry resolved',
          req,
        });
      } else if (!body.claimForSelf && body.assignedOfficerId === null && previousAssignedOfficerId !== null) {
        await revokeInquiryDepartmentDataAccessGrants({
          channelId: dept.id,
          citizenId,
          revokedById: user.id,
          reasonLabel: 'inquiry released back to queue',
          req,
        });
      } else if (
        !body.claimForSelf &&
        body.assignedOfficerId !== undefined &&
        body.assignedOfficerId !== null &&
        Number(body.assignedOfficerId) !== previousAssignedOfficerId
      ) {
        await revokeInquiryDepartmentDataAccessGrants({
          channelId: dept.id,
          citizenId,
          revokedById: user.id,
          reasonLabel: 'inquiry reassigned to another officer',
          req,
        });
      }

      await broadcastInquiryTriage({
        channelId: dept.id,
        citizenId,
        priority: updatedTicket.priority,
        queueLane: updatedTicket.queueLane,
        ticketStatus: updatedTicket.status,
        assignedOfficerId: updatedTicket.assignedOfficerId,
      });

      void (async () => {
        const citizenRow = (
          await db
            .select({name: users.name})
            .from(users)
            .where(eq(users.id, citizenId))
            .limit(1)
        )[0];
        const citizenName = citizenRow?.name || `Citizen #${citizenId}`;
        const assignedTargetId =
          typeof updates.assignedOfficerId === 'number' &&
          updates.assignedOfficerId !== ticket.assignedOfficerId &&
          updates.assignedOfficerId !== user.id
            ? updates.assignedOfficerId
            : null;

        if (transferredToDepartment) {
          const targetOfficers = await getDepartmentOfficerIds(
            transferredToDepartment.id,
            user.id,
          );
          const fallbackManagers = await getStaffUsersByRight('canParticipateInChat', user.id);
          const transferTargets =
            targetOfficers.length > 0
              ? targetOfficers
              : fallbackManagers.map((m) => m.id);
          if (transferTargets.length > 0) {
            await sendPushToUsers(transferTargets, {
              title: `Inquiry Transferred · ${transferredToDepartment.shortCode}`,
              body: `${user.name} transferred ${citizenName}'s inquiry from ${dept.name}.`,
              url: `/channels/${transferredToDepartment.slug}?citizenId=${citizenId}`,
              channelSlug: transferredToDepartment.slug,
              tag: `inquiry-transfer-${transferredToDepartment.id}-${citizenId}`,
            });
          }
        }

        if (assignedTargetId) {
          await sendPushToUsers([assignedTargetId], {
            title: `Inquiry Assigned · ${dept.shortCode}`,
            body: `${user.name} assigned ${citizenName}'s inquiry in ${dept.name} to you.`,
            url: `/channels/${dept.slug}?citizenId=${citizenId}`,
            channelSlug: dept.slug,
            tag: `inquiry-assign-${dept.id}-${citizenId}`,
          });
        }

        const markedUrgent = nextPriority === 'urgent' && ticket.priority !== 'urgent';
        const markedEscalated =
          body.ticketStatus === 'escalated' &&
          ticket.status !== 'escalated' &&
          !transferredToDepartment;
        if (markedUrgent || markedEscalated) {
          const [managers, deptOfficers] = await Promise.all([
            getStaffUsersByRight('canParticipateInChat', user.id),
            getDepartmentOfficerIds(dept.id, user.id),
          ]);
          const urgentTargets = Array.from(
            new Set([...managers.map((m) => m.id), ...deptOfficers]),
          ).filter((id) => id !== assignedTargetId);
          if (urgentTargets.length > 0) {
            await sendPushToUsers(urgentTargets, {
              title: markedEscalated
                ? `Inquiry Escalated · ${dept.shortCode}`
                : `Urgent Inquiry · ${dept.shortCode}`,
              body: `${citizenName}'s inquiry in ${dept.name} was marked ${markedEscalated ? 'escalated' : 'urgent'} by ${user.name}.`,
              url: `/channels/${dept.slug}?citizenId=${citizenId}`,
              channelSlug: dept.slug,
              tag: `inquiry-urgent-${dept.id}-${citizenId}`,
            });
          }
        }
      })().catch(() => {});

      res.json({
        ticket: updatedTicket,
        transferredTo: transferredToDepartment
          ? {id: transferredToDepartment.id, slug: transferredToDepartment.slug, name: transferredToDepartment.name}
          : null,
      });
    },
  );

  // Inquiry face verification: list checks for a citizen thread
  app.get(
    '/api/channels/:slug/inquiries/:citizenId/face-verifications',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      const citizenId = Number(req.params.citizenId);
      if (!dept || dept.isGeneral || getDeptRoomType(dept) === 'custom' || !dept.isApproved || !Number.isFinite(citizenId)) {
        res.status(400).json({error: 'Invalid department inquiry parameters'});
        return;
      }

      const isSelfCitizen = user.role === 'citizen' && user.id === citizenId;
      const isStaff =
        user.role === 'admin' ||
        user.role === 'manager' ||
        (user.role === 'department' && user.departmentId === dept.id);
      if (!isSelfCitizen && !isStaff) {
        res.status(403).json({error: 'Access denied'});
        return;
      }
      if (!isSelfCitizen && user.role === 'department') {
        const access = await checkDepartmentInquiryAccess(user, dept, citizenId);
        if (!access.allowed) {
          res.status(access.status).json({
            error: access.error,
            code: access.code,
            assignedOfficerId: access.assignedOfficerId,
          });
          return;
        }
      }

      const rows = (await db
        .select()
        .from(faceVerifications)
        .where(and(eq(faceVerifications.channelId, dept.id), eq(faceVerifications.userId, citizenId)))
        .orderBy(desc(faceVerifications.id))
        .limit(15));

      const staffIds = Array.from(
        new Set(
          rows
            .flatMap((r) => [r.requestedById, r.reviewedById])
            .filter((id): id is number => typeof id === 'number'),
        ),
      );
      const staffRows =
        staffIds.length > 0
          ? await db.select({id: users.id, name: users.name}).from(users).where(inArray(users.id, staffIds))
          : [];
      const staffMap = new Map(staffRows.map((s) => [s.id, s.name]));

      const [citizen, latestVerifiedAccountRow, faceAngleRows, latestIdVerifRows] = await Promise.all([
        db
          .select({faceReferenceUrl: users.faceReferenceUrl, faceCapturedAt: users.faceCapturedAt})
          .from(users)
          .where(eq(users.id, citizenId))
          .then((r) => r[0]),
        db
          .select({
            completedAt: faceVerifications.completedAt,
            reviewedAt: faceVerifications.reviewedAt,
            createdAt: faceVerifications.createdAt,
          })
          .from(faceVerifications)
          .where(
            and(
              eq(faceVerifications.userId, citizenId),
              eq(faceVerifications.status, 'verified'),
            ),
          )
          .orderBy(desc(faceVerifications.id))
          .limit(1)
          .then((r) => r[0]),
        db
          .select({
            angleKey: userFaceReferences.angleKey,
            imageUrl: userFaceReferences.imageUrl,
          })
          .from(userFaceReferences)
          .where(eq(userFaceReferences.userId, citizenId))
          .orderBy(asc(userFaceReferences.id)),
        db
          .select({
            selfieSnapshotUrl: nationalIdVerifications.selfieSnapshotUrl,
            photoDeletedAt: nationalIdVerifications.photoDeletedAt,
          })
          .from(nationalIdVerifications)
          .where(eq(nationalIdVerifications.userId, citizenId))
          .orderBy(desc(nationalIdVerifications.id))
          .limit(5),
      ]);

      const resolvedFaceRefUrl =
        citizen?.faceReferenceUrl || faceAngleRows[0]?.imageUrl || null;
      const resolvedFaceAngles =
        faceAngleRows.length > 0
          ? faceAngleRows.filter((r) => Boolean(r.imageUrl))
          : resolvedFaceRefUrl
            ? [{angleKey: 'front', imageUrl: resolvedFaceRefUrl}]
            : [];
      const resolvedIdSelfieUrl =
        latestIdVerifRows.find((r) => !r.photoDeletedAt && r.selfieSnapshotUrl)
          ?.selfieSnapshotUrl || null;

      const hasFaceGrant =
        isSelfCitizen ||
        hasFullCitizenDataAccess(user) ||
        Boolean(await findActiveDepartmentDataAccessGrant(dept.id, citizenId, 'face'));
      const hasNationalIdGrant =
        isSelfCitizen ||
        hasFullCitizenDataAccess(user) ||
        Boolean(await findActiveDepartmentDataAccessGrant(dept.id, citizenId, 'national_id'));

      res.json({
        departmentRequiresFaceVerification: Boolean(dept.requiresFaceVerification),
        citizenHasFaceReference: Boolean(resolvedFaceRefUrl),
        citizenFaceReferenceUrl: hasFaceGrant ? resolvedFaceRefUrl : null,
        citizenFaceReferenceAngles: hasFaceGrant ? resolvedFaceAngles : [],
        citizenHasNationalIdSelfie: Boolean(resolvedIdSelfieUrl),
        citizenNationalIdSelfieUrl:
          hasFaceGrant || hasNationalIdGrant ? resolvedIdSelfieUrl : null,
        citizenFaceCapturedAt: citizen?.faceCapturedAt || null,
        citizenHasVerifiedFaceCheck: Boolean(latestVerifiedAccountRow),
        citizenLatestVerifiedFaceAt: latestVerifiedAccountRow
          ? (latestVerifiedAccountRow.completedAt ||
              latestVerifiedAccountRow.reviewedAt ||
              latestVerifiedAccountRow.createdAt)
          : null,
        verifications: rows.map((r) => {
          const item = {
            ...r,
            snapshotUrl: hasFaceGrant ? r.snapshotUrl : null,
            requestedByName: r.requestedById ? staffMap.get(r.requestedById) || null : null,
            reviewedByName: r.reviewedById ? staffMap.get(r.reviewedById) || null : null,
          };
          return isStaff ? item : redactFaceVerificationForCitizen(item);
        }),
      });
    },
  );

  // Department officer: Request temporary access to sensitive citizen data (handled automatically & recorded in audit log)
  app.post(
    '/api/channels/:slug/inquiries/:citizenId/data-access/request',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      const citizenId = Number(req.params.citizenId);
      if (
        !dept ||
        dept.isGeneral ||
        getDeptRoomType(dept) === 'custom' ||
        !dept.isApproved ||
        !Number.isFinite(citizenId)
      ) {
        res.status(400).json({error: 'Invalid department inquiry parameters.'});
        return;
      }

      const canRequestFromDesk =
        user.role === 'admin' ||
        hasAdminRight(user, 'canManageUsers') ||
        (user.role === 'department' && user.departmentId === dept.id);
      if (!canRequestFromDesk) {
        res.status(403).json({
          error: 'Only assigned department officers can submit citizen data access requests for this desk.',
        });
        return;
      }
      if (user.role === 'department') {
        const access = await checkDepartmentInquiryAccess(user, dept, citizenId);
        if (!access.allowed) {
          res.status(access.status).json({
            error: access.error,
            code: access.code,
            assignedOfficerId: access.assignedOfficerId,
          });
          return;
        }
      }

      const body = (req.body || {}) as {
        scope?: DataAccessScope;
        purpose?: DataAccessPurpose;
        reason?: string;
      };
      const requestedScope: DataAccessScope = VALID_DATA_ACCESS_SCOPES.has(body.scope as DataAccessScope)
        ? (body.scope as DataAccessScope)
        : 'national_id';
      const requestedPurpose: DataAccessPurpose = VALID_DATA_ACCESS_PURPOSES.has(
        body.purpose as DataAccessPurpose,
      )
        ? (body.purpose as DataAccessPurpose)
        : 'other';
      const cleanReason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';
      if (cleanReason.length < 3) {
        res.status(400).json({
          error: 'Please enter a brief, specific reason for requesting citizen data.',
        });
        return;
      }

      const targetCitizen = (await db
        .select()
        .from(users)
        .where(eq(users.id, citizenId))
        .limit(1))[0];
      if (!targetCitizen) {
        res.status(404).json({error: 'Citizen account not found.'});
        return;
      }

      const lockKey = `${dept.id}:${citizenId}`;
      if (dataAccessRequestInFlight.has(lockKey)) {
        res.status(429).json({
          error: 'A data access request for this citizen is already being processed.',
          code: 'DATA_ACCESS_COOLDOWN',
        });
        return;
      }
      dataAccessRequestInFlight.add(lockKey);
      try {
        await revokeExpiredDepartmentDataAccessGrants(true);
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const cooldownCutoffIso = new Date(
          nowMs - DEPARTMENT_DATA_ACCESS_COOLDOWN_MS,
        ).toISOString();

        const recentRequest = (
          await db
            .select({
              id: departmentDataAccessRequests.id,
              createdAt: departmentDataAccessRequests.createdAt,
            })
            .from(departmentDataAccessRequests)
            .where(
              and(
                eq(departmentDataAccessRequests.channelId, dept.id),
                eq(departmentDataAccessRequests.citizenId, citizenId),
                inArray(departmentDataAccessRequests.status, ['approved', 'revoked']),
                gt(departmentDataAccessRequests.createdAt, cooldownCutoffIso),
              ),
            )
            .orderBy(desc(departmentDataAccessRequests.id))
            .limit(1)
        )[0];

        if (recentRequest) {
          const createdMs = new Date(recentRequest.createdAt).getTime();
          const nextAllowedMs = Number.isFinite(createdMs)
            ? createdMs + DEPARTMENT_DATA_ACCESS_COOLDOWN_MS
            : nowMs + DEPARTMENT_DATA_ACCESS_COOLDOWN_MS;
          const remainingMs = Math.max(1000, nextAllowedMs - nowMs);
          res.status(429).json({
            error: `A data access request for this citizen was already approved recently. Please wait ${formatCooldownRemaining(remainingMs)} (4-hour timeout between requests).`,
            code: 'DATA_ACCESS_COOLDOWN',
            nextRequestAllowedAt: new Date(nextAllowedMs).toISOString(),
            retryAfterSeconds: Math.ceil(remainingMs / 1000),
          });
          return;
        }

        const associated = await isCitizenAssociatedWithDepartment(dept.id, citizenId);

        let denialReason = '';
        if (targetCitizen.isBlocked) {
          denialReason = 'Denied automatically: target citizen account is currently suspended.';
        } else if (targetCitizen.role === 'admin') {
          denialReason = 'Denied automatically: administrator accounts cannot be accessed by department requests.';
        } else if (!associated) {
          denialReason = 'Denied automatically: citizen has no active inquiry, ticket, or desk membership with this department.';
        }

        if (denialReason) {
          const deniedRow = (await db
            .insert(departmentDataAccessRequests)
            .values({
              channelId: dept.id,
              requestedById: user.id,
              citizenId,
              scope: requestedScope,
              purpose: requestedPurpose,
              reason: cleanReason,
              status: 'denied',
              decisionMode: 'auto_denied',
              decisionNote: denialReason,
              expiresAt: nowIso,
              revokedAt: null,
              revokedById: null,
              accessCount: 0,
              lastAccessedAt: null,
              createdAt: nowIso,
            })
            .returning())[0];

          void recordComplianceAudit({
            req,
            actorUserId: user.id,
            targetUserId: citizenId,
            category: 'identity_access',
            action: 'department_data_access_auto_denied',
            summary: `Department ${dept.name} (${dept.shortCode}) request for ${requestedScope} access on account #${citizenId} was auto-denied (${denialReason}). Reason stated: "${cleanReason}".`,
          });

          broadcastDepartmentDataAccessUpdated({
            channelId: dept.id,
            citizenId,
            requestId: deniedRow.id,
          });

          res.status(403).json({
            error: denialReason,
            request: deniedRow,
          });
          return;
        }

        const expiresAtIso = new Date(nowMs + DEPARTMENT_DATA_ACCESS_TTL_MS).toISOString();
        const decisionNote =
          requestedScope === 'face'
            ? `Automatically approved for ${dept.name} (${dept.shortCode}): single-use access (automatically revokes immediately after 1 face photo view, or after 30 minutes). Next request allowed in 4 hours.`
            : requestedScope === 'all'
              ? `Automatically approved for ${dept.name} (${dept.shortCode}): active citizen desk association verified (automatically revokes after 30 minutes; face photo access revokes immediately after 1 view). Next request allowed in 4 hours.`
              : `Automatically approved for ${dept.name} (${dept.shortCode}): active citizen desk association verified (automatically revokes after 30 minutes). Next request allowed in 4 hours.`;

        const approvedRow = (await db
          .insert(departmentDataAccessRequests)
          .values({
            channelId: dept.id,
            requestedById: user.id,
            citizenId,
            scope: requestedScope,
            purpose: requestedPurpose,
            reason: cleanReason,
            status: 'approved',
            decisionMode: 'auto_approved',
            decisionNote,
            expiresAt: expiresAtIso,
            revokedAt: null,
            revokedById: null,
            accessCount: 0,
            lastAccessedAt: null,
            createdAt: nowIso,
          })
          .returning())[0];

        void recordComplianceAudit({
          req,
          actorUserId: user.id,
          targetUserId: citizenId,
          category: 'identity_access',
          action: 'department_data_access_auto_approved',
          summary: `Department ${dept.name} (${dept.shortCode}) auto-approved for ${requestedScope} access on ${targetCitizen.name} (#${citizenId}) for "${cleanReason}" (request #${approvedRow.id}).`,
        });

        broadcastDepartmentDataAccessUpdated({
          channelId: dept.id,
          citizenId,
          requestId: approvedRow.id,
        });

        const scopeLabel =
          requestedScope === 'national_id'
            ? 'National ID verification details'
            : requestedScope === 'face'
              ? 'Face ID photo (1-time view)'
              : requestedScope === 'contact'
                ? 'contact details'
                : 'identity and contact profile';
        const expiryHint =
          requestedScope === 'face'
            ? 'Expires after 1 view or 30m. Revoke anytime in Settings → Privacy.'
            : 'Auto-revokes in 30m. Revoke anytime in Settings → Privacy.';
        void sendPushToUsers(
          [citizenId],
          {
            title:
              requestedScope === 'national_id' || requestedPurpose === 'verify_identity'
                ? `${dept.name}: ID Verification Requested`
                : `${dept.name}: Identity Access Notice`,
            body: `${dept.name} (${dept.shortCode}) opened temporary ${scopeLabel} access (${cleanReason}). ${expiryHint}`.slice(
              0,
              220,
            ),
            url: `/channels/${dept.slug}`,
            channelSlug: dept.slug,
            tag: `dept-id-access-${dept.id}-${citizenId}`,
          },
          {skipIfActive: false, alwaysShow: true},
        );

        res.status(201).json({
          ok: true,
          request: {
            ...approvedRow,
            channelName: dept.name,
            channelShortCode: dept.shortCode,
            requestedByName: user.name,
            citizenName: targetCitizen.name,
            isActive: true,
          },
        });
      } finally {
        dataAccessRequestInFlight.delete(lockKey);
      }
    },
  );

  // Department officer or Admin: Revoke an active department citizen data access grant early
  app.post(
    '/api/channels/:slug/inquiries/:citizenId/data-access/:requestId/revoke',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      const citizenId = Number(req.params.citizenId);
      const requestId = Number(req.params.requestId);
      if (!dept || !Number.isFinite(citizenId) || !Number.isFinite(requestId)) {
        res.status(400).json({error: 'Invalid access grant parameters.'});
        return;
      }

      const canRevoke =
        hasFullCitizenDataAccess(user) ||
        (user.role === 'department' && user.departmentId === dept.id);
      if (!canRevoke) {
        res.status(403).json({error: 'You do not have permission to revoke this access grant.'});
        return;
      }
      if (user.role === 'department') {
        const access = await checkDepartmentInquiryAccess(user, dept, citizenId);
        if (!access.allowed) {
          res.status(access.status).json({
            error: access.error,
            code: access.code,
            assignedOfficerId: access.assignedOfficerId,
          });
          return;
        }
      }

      const existing = (await db
        .select()
        .from(departmentDataAccessRequests)
        .where(
          and(
            eq(departmentDataAccessRequests.id, requestId),
            eq(departmentDataAccessRequests.channelId, dept.id),
            eq(departmentDataAccessRequests.citizenId, citizenId),
          ),
        ))[0];
      if (!existing) {
        res.status(404).json({error: 'Access grant record not found.'});
        return;
      }
      if (existing.status !== 'approved' || existing.revokedAt) {
        res.json({ok: true, request: existing});
        return;
      }

      const nowIso = new Date().toISOString();
      const updated = (await db
        .update(departmentDataAccessRequests)
        .set({
          status: 'revoked',
          revokedAt: nowIso,
          revokedById: user.id,
        })
        .where(eq(departmentDataAccessRequests.id, requestId))
        .returning())[0];

      void recordComplianceAudit({
        req,
        actorUserId: user.id,
        targetUserId: citizenId,
        category: 'identity_access',
        action: 'department_data_access_revoked',
        summary: `${user.name} (${user.role}) closed/revoked department ${dept.name} access grant #${requestId} for account #${citizenId}.`,
      });

      broadcastDepartmentDataAccessUpdated({
        channelId: dept.id,
        citizenId,
        requestId,
      });

      res.json({ok: true, request: updated});
    },
  );

  // Desk officer or Admin: Record an immutable compliance log entry when protected PII is unmasked in Client Profile
  app.post(
    '/api/channels/:slug/inquiries/:citizenId/pii-reveal',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      const citizenId = Number(req.params.citizenId);
      if (!dept || dept.isGeneral || getDeptRoomType(dept) === 'custom' || !dept.isApproved || !Number.isFinite(citizenId)) {
        res.status(400).json({error: 'Invalid department inquiry parameters.'});
        return;
      }

      const canAccessDesk =
        hasFullCitizenDataAccess(user) ||
        (user.role === 'department' && user.departmentId === dept.id);
      if (!canAccessDesk) {
        res.status(403).json({error: 'Access denied.'});
        return;
      }
      if (user.role === 'department') {
        const access = await checkDepartmentInquiryAccess(user, dept, citizenId);
        if (!access.allowed) {
          res.status(access.status).json({
            error: access.error,
            code: access.code,
            assignedOfficerId: access.assignedOfficerId,
          });
          return;
        }
        const [contactGrant, nationalIdGrant] = await Promise.all([
          findActiveDepartmentDataAccessGrant(dept.id, citizenId, 'contact'),
          findActiveDepartmentDataAccessGrant(dept.id, citizenId, 'national_id'),
        ]);
        if (!contactGrant && !nationalIdGrant) {
          res.status(403).json({error: 'No active temporary PII access grant.'});
          return;
        }
      }

      void recordComplianceAudit({
        req,
        actorUserId: user.id,
        targetUserId: citizenId,
        category: 'identity_access',
        action: 'citizen_pii_revealed',
        summary: `${user.name} (${user.role}) unmasked protected contact / National ID fields on account #${citizenId} in ${dept.name} (${dept.shortCode}).`,
      });

      res.json({ok: true});
    },
  );

  // Officer/Manager: request a live face verification capture from a citizen inside a desk inquiry
  app.post(
    '/api/channels/:slug/inquiries/:citizenId/face-verification/request',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      const citizenId = Number(req.params.citizenId);
      if (!dept || dept.isGeneral || getDeptRoomType(dept) === 'custom' || !dept.isApproved || !Number.isFinite(citizenId)) {
        res.status(400).json({error: 'Invalid department inquiry parameters'});
        return;
      }

      const canRequest =
        user.role === 'admin' ||
        hasAdminRight(user, 'canParticipateInChat') ||
        (user.role === 'department' && user.departmentId === dept.id);
      if (!canRequest) {
        res.status(403).json({error: 'Only desk officers or authorized centre managers can request face verification.'});
        return;
      }
      if (user.role === 'department') {
        const access = await checkDepartmentInquiryAccess(user, dept, citizenId);
        if (!access.allowed) {
          res.status(access.status).json({
            error: access.error,
            code: access.code,
            assignedOfficerId: access.assignedOfficerId,
          });
          return;
        }
      }

      const citizen = (await db.select().from(users).where(eq(users.id, citizenId)))[0];
      if (!citizen) {
        res.status(404).json({error: 'Citizen account not found'});
        return;
      }

      const latestDeptCheck = (await db
        .select()
        .from(faceVerifications)
        .where(and(eq(faceVerifications.channelId, dept.id), eq(faceVerifications.userId, citizenId)))
        .orderBy(desc(faceVerifications.id))
        .limit(1))[0];
      if (latestDeptCheck?.status === 'verified') {
        const capturedMs = citizen.faceCapturedAt ? new Date(citizen.faceCapturedAt).getTime() : NaN;
        const checkedMs = new Date(
          latestDeptCheck.completedAt || latestDeptCheck.reviewedAt || latestDeptCheck.createdAt,
        ).getTime();
        const stillCurrent =
          !citizen.faceCapturedAt ||
          !Number.isFinite(capturedMs) ||
          !Number.isFinite(checkedMs) ||
          checkedMs >= capturedMs - 2000;
        if (stillCurrent) {
          res.status(409).json({
            error: 'Face verification is already matched for this inquiry.',
          });
          return;
        }
      }

      const cleanNote =
        typeof req.body?.note === 'string' && req.body.note.trim()
          ? req.body.note.trim().slice(0, 240)
          : 'Desk officer requested a live face check to verify account ownership for this inquiry.';
      const now = new Date().toISOString();

      const inserted = (await db
        .insert(faceVerifications)
        .values({
          userId: citizenId,
          purpose: 'inquiry_check',
          channelId: dept.id,
          requestedById: user.id,
          snapshotUrl: null,
          status: 'pending',
          confidence: null,
          method: 'device_capture',
          summary: cleanNote,
          createdAt: now,
        })
        .returning())[0];

      broadcastFaceVerificationUpdated({
        userId: citizenId,
        channelId: dept.id,
        verificationId: inserted.id,
      });

      if (!citizen.isBlocked) {
        void sendPushToUsers(
          [citizen.id],
          {
            title: `${dept.name}: Identity Face Check Requested`,
            body: cleanNote,
            url: `/channels/${dept.slug}`,
            channelSlug: dept.slug,
            tag: `face-verify-req-${dept.id}-${citizen.id}`,
          },
          {skipIfActive: false, alwaysShow: true},
        );
      }

      res.status(201).json({
        verification: {
          ...inserted,
          requestedByName: user.name,
          reviewedByName: null,
        },
      });
    },
  );

  // Citizen (or counter operator): submit a live camera capture for an inquiry face verification check
  app.post(
    '/api/channels/:slug/inquiries/:citizenId/face-verification/submit',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      const citizenId = Number(req.params.citizenId);
      if (!dept || dept.isGeneral || getDeptRoomType(dept) === 'custom' || !dept.isApproved || !Number.isFinite(citizenId)) {
        res.status(400).json({error: 'Invalid department inquiry parameters'});
        return;
      }

      const isSelfCitizen = user.role === 'citizen' && user.id === citizenId;
      const isStaff =
        user.role === 'admin' ||
        hasAdminRight(user, 'canParticipateInChat') ||
        (user.role === 'department' && user.departmentId === dept.id);
      if (!isSelfCitizen && !isStaff) {
        res.status(403).json({error: 'You do not have permission to submit verification for this inquiry.'});
        return;
      }

      const {imageDataUrl, verificationId, enrollIfMissing, source} = req.body as {
        imageDataUrl?: string;
        verificationId?: number;
        enrollIfMissing?: boolean;
        source?: string;
      };

      if (source === 'upload') {
        res.status(400).json({
          error: 'Live face verification requires your live camera. Photo uploads are disabled.',
        });
        return;
      }

      let saved: Awaited<ReturnType<typeof storeFaceSnapshotDataUrl>>;
      try {
        saved = await storeFaceSnapshotDataUrl(imageDataUrl, {
          source: 'camera',
          targetPose: 'flexible',
        });
      } catch (err) {
        const statusCode = err instanceof FaceVerificationError ? err.statusCode : 400;
        res.status(statusCode).json({
          error: err instanceof Error ? err.message : 'Invalid live face capture snapshot.',
        });
        return;
      }

      const citizen = (await db.select().from(users).where(eq(users.id, citizenId)))[0];
      if (!citizen) {
        await deleteFaceFile(saved.url);
        res.status(404).json({error: 'Citizen account not found'});
        return;
      }

      const latestDeptCheck = (await db
        .select()
        .from(faceVerifications)
        .where(and(eq(faceVerifications.channelId, dept.id), eq(faceVerifications.userId, citizenId)))
        .orderBy(desc(faceVerifications.id))
        .limit(1))[0];
      if (latestDeptCheck?.status === 'verified') {
        const capturedMs = citizen.faceCapturedAt ? new Date(citizen.faceCapturedAt).getTime() : NaN;
        const checkedMs = new Date(
          latestDeptCheck.completedAt || latestDeptCheck.reviewedAt || latestDeptCheck.createdAt,
        ).getTime();
        const stillCurrent =
          !citizen.faceCapturedAt ||
          !Number.isFinite(capturedMs) ||
          !Number.isFinite(checkedMs) ||
          checkedMs >= capturedMs - 2000;
        if (stillCurrent) {
          await deleteFaceFile(saved.url);
          res.status(409).json({
            error: 'Identity is already matched for this inquiry.',
          });
          return;
        }
      }

      const mode = await getFaceVerificationMode();
      const now = new Date().toISOString();
      const shouldEnrollOnSubmit = Boolean(
        enrollIfMissing && isSelfCitizen && !citizen.faceReferenceUrl,
      );

      let assessment: Awaited<ReturnType<typeof verifyLiveFaceAgainstReference>>;
      let enrolledUserRow: typeof users.$inferSelect | null = null;

      if (shouldEnrollOnSubmit) {
        const liveFace = saved.analyzed.face;
        const suspectedSpoof = Boolean(
          liveFace &&
            ((liveFace.real > 0 && liveFace.real < 0.18) ||
              (liveFace.real > 0 &&
                liveFace.real < 0.28 &&
                liveFace.live > 0 &&
                liveFace.live < 0.45)),
        );

        if (mode === 'auto' && suspectedSpoof) {
          assessment = {
            status: 'mismatch',
            confidence: 0,
            method: 'local_biometric',
            summary:
              'Live capture failed liveness verification and appears to be a screen or printed photo. Please capture a live camera portrait.',
          };
        } else {
          const ext = path.extname(saved.filename) || '.jpg';
          const refFilename = `face-ref-${crypto.randomUUID()}${ext}`;
          await putStoredFile('faces', refFilename, saved.buffer, saved.mimeType);
          const refUrl = `/api/faces/${encodeURIComponent(refFilename)}`;

          await runTransaction(async (tx) => {
            enrolledUserRow =
              (await tx
                .update(users)
                .set({
                  faceReferenceUrl: refUrl,
                  faceCapturedAt: now,
                  biometricConsentAt: citizen.biometricConsentAt || now,
                })
                .where(eq(users.id, citizen.id))
                .returning())[0] || null;
            await tx.delete(userFaceReferences).where(eq(userFaceReferences.userId, citizen.id));
            if (liveFace) {
              await tx.insert(userFaceReferences).values({
                userId: citizen.id,
                angleKey: 'front',
                imageUrl: refUrl,
                embeddingJson: JSON.stringify(liveFace.embedding),
                yawDeg: Math.round(liveFace.poseDeg.yaw),
                pitchDeg: Math.round(liveFace.poseDeg.pitch),
                rollDeg: Math.round(liveFace.poseDeg.roll),
                meanLuma: Math.round(saved.analyzed.quality.metrics.meanLuma),
                createdAt: now,
              });
            }
          });
          invalidateAuthUserCache(citizen.id);

          assessment =
            mode === 'manual'
              ? {
                  status: 'review_required',
                  confidence: null,
                  method: 'manual_review',
                  summary: `Face ID saved to your account. Live capture queued for ${dept.name} confirmation.`,
                }
              : {
                  status: 'verified',
                  confidence: 100,
                  method: 'local_biometric',
                  summary: `Face ID set up on your account and verified for ${dept.name}.`,
                };
        }
      } else {
        try {
          assessment = await verifyLiveFaceAgainstReference({
            referenceUrl: citizen.faceReferenceUrl,
            referenceEmbeddings: await loadUserFaceEmbeddings(citizen.id),
            liveBuffer: saved.buffer,
            liveMimeType: saved.mimeType,
            mode,
            preAnalyzedLive: saved.analyzed,
          });
        } catch (err) {
          await deleteFaceFile(saved.url);
          const statusCode = err instanceof FaceVerificationError ? err.statusCode : 502;
          if (!(err instanceof FaceVerificationError)) {
            console.error('Automated face verification failure:', err);
          }
          res.status(statusCode).json({
            error: err instanceof FaceVerificationError ? err.message : 'Automated face verification failed.',
          });
          return;
        }
      }

      const isAutoVerified = mode === 'auto' && assessment.status === 'verified';
      let targetVerification: typeof faceVerifications.$inferSelect | undefined;
      if (verificationId && Number.isFinite(Number(verificationId))) {
        targetVerification = (await db
          .select()
          .from(faceVerifications)
          .where(
            and(
              eq(faceVerifications.id, Number(verificationId)),
              eq(faceVerifications.channelId, dept.id),
              eq(faceVerifications.userId, citizenId),
            ),
          ))[0];
      } else {
        targetVerification = (await db
          .select()
          .from(faceVerifications)
          .where(
            and(
              eq(faceVerifications.channelId, dept.id),
              eq(faceVerifications.userId, citizenId),
              eq(faceVerifications.status, 'pending'),
            ),
          )
          .orderBy(desc(faceVerifications.id)))[0];
      }

      let savedRow: typeof faceVerifications.$inferSelect;
      if (targetVerification) {
        if (targetVerification.snapshotUrl) {
          await deleteFaceFile(targetVerification.snapshotUrl);
        }
        savedRow = (await db
          .update(faceVerifications)
          .set({
            snapshotUrl: saved.url,
            status: assessment.status,
            confidence: assessment.confidence,
            method: assessment.method,
            summary: assessment.summary,
            reviewedById: null,
            reviewedAt: isAutoVerified ? now : null,
            reviewNote: isAutoVerified
              ? enrolledUserRow
                ? 'Enrolled face ID and verified for desk'
                : 'Automatically verified via face match'
              : '',
            completedAt: isAutoVerified ? now : null,
          })
          .where(eq(faceVerifications.id, targetVerification.id))
          .returning())[0];
      } else {
        savedRow = (await db
          .insert(faceVerifications)
          .values({
            userId: citizenId,
            purpose: 'inquiry_check',
            channelId: dept.id,
            requestedById: isStaff ? user.id : null,
            snapshotUrl: saved.url,
            status: assessment.status,
            confidence: assessment.confidence,
            method: assessment.method,
            summary: assessment.summary,
            reviewedById: null,
            reviewedAt: isAutoVerified ? now : null,
            reviewNote: isAutoVerified
              ? enrolledUserRow
                ? 'Enrolled face ID and verified for desk'
                : 'Automatically verified via face match'
              : '',
            completedAt: isAutoVerified ? now : null,
            createdAt: now,
          })
          .returning())[0];
      }

      broadcastFaceVerificationUpdated({
        userId: citizenId,
        channelId: dept.id,
        verificationId: savedRow.id,
      });

      if (isSelfCitizen) {
        void (async () => {
          const officerIds = await getDepartmentOfficerIds(dept.id);
          const targets =
            officerIds.length > 0
              ? officerIds
              : (await getStaffUsersByRight('canParticipateInChat')).map((m) => m.id);
          if (targets.length === 0) return;
          await sendPushToUsers(targets, {
            title: `Face Verification Submitted · ${dept.shortCode}`,
            body: `${user.name} submitted a live face check for ${dept.name}${savedRow.status === 'verified' ? ' (matched).' : ' (review needed).'}`,
            url: `/channels/${dept.slug}?citizenId=${citizenId}`,
            channelSlug: dept.slug,
            tag: `face-check-${dept.id}-${citizenId}`,
          });
        })().catch(() => {});
      }

      res.status(201).json({
        verification: isStaff ? savedRow : redactFaceVerificationForCitizen(savedRow),
        mode,
        ...(enrolledUserRow ? {user: await serializeUser(enrolledUserRow)} : {}),
      });
    },
  );

  // Officer/Manager: confirm or flag a citizen's submitted inquiry face check
  app.patch(
    '/api/channels/:slug/inquiries/:citizenId/face-verification/:verificationId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      const citizenId = Number(req.params.citizenId);
      const verificationId = Number(req.params.verificationId);
      if (
        !dept ||
        dept.isGeneral ||
        getDeptRoomType(dept) === 'custom' ||
        !dept.isApproved ||
        !Number.isFinite(citizenId) ||
        !Number.isFinite(verificationId)
      ) {
        res.status(400).json({error: 'Invalid verification review parameters'});
        return;
      }

      const canReview =
        user.role === 'admin' ||
        hasAdminRight(user, 'canParticipateInChat') ||
        (user.role === 'department' && user.departmentId === dept.id);
      if (!canReview) {
        res.status(403).json({error: 'Only desk officers or authorized centre managers can review face verifications.'});
        return;
      }
      if (user.role === 'department') {
        const access = await checkDepartmentInquiryAccess(user, dept, citizenId);
        if (!access.allowed) {
          res.status(access.status).json({
            error: access.error,
            code: access.code,
            assignedOfficerId: access.assignedOfficerId,
          });
          return;
        }
      }

      const row = (await db
        .select()
        .from(faceVerifications)
        .where(
          and(
            eq(faceVerifications.id, verificationId),
            eq(faceVerifications.channelId, dept.id),
            eq(faceVerifications.userId, citizenId),
          ),
        ))[0];
      if (!row) {
        res.status(404).json({error: 'Face verification check not found'});
        return;
      }
      if (row.status === 'verified') {
        res.status(409).json({error: 'This face verification is already matched and locked.'});
        return;
      }

      const nextStatus: FaceVerificationStatus =
        req.body?.status === 'verified'
          ? 'verified'
          : req.body?.status === 'mismatch'
            ? 'mismatch'
            : req.body?.status === 'declined'
              ? 'declined'
              : 'review_required';
      const reviewNote =
        typeof req.body?.reviewNote === 'string' ? req.body.reviewNote.trim().slice(0, 240) : '';
      const now = new Date().toISOString();

      const updated = (await db
        .update(faceVerifications)
        .set({
          status: nextStatus,
          reviewedById: user.id,
          reviewedAt: now,
          completedAt: nextStatus === 'verified' ? now : row.completedAt,
          reviewNote: reviewNote || row.reviewNote,
          summary:
            nextStatus === 'verified'
              ? `Confirmed by ${user.name}${reviewNote ? `: ${reviewNote}` : '.'}`
              : nextStatus === 'mismatch'
                ? `Flagged as mismatch by ${user.name}${reviewNote ? `: ${reviewNote}` : '.'}`
                : row.summary,
        })
        .where(eq(faceVerifications.id, row.id))
        .returning())[0];

      broadcastFaceVerificationUpdated({
        userId: citizenId,
        channelId: dept.id,
        verificationId: updated.id,
      });

      if (nextStatus === 'verified' || nextStatus === 'mismatch' || nextStatus === 'declined') {
        void sendPushToUsers(
          [citizenId],
          {
            title:
              nextStatus === 'verified'
                ? `${dept.name}: Identity Check Confirmed`
                : `${dept.name}: Identity Check Needs Retake`,
            body:
              nextStatus === 'verified'
                ? `${user.name} confirmed your live face verification for ${dept.name}.`
                : nextStatus === 'mismatch'
                  ? `Your live face check was flagged as a mismatch by ${dept.name}${reviewNote ? `: ${reviewNote}` : '. Please retake in clearer light.'}`.slice(
                      0,
                      160,
                    )
                  : `Your identity verification was declined by ${dept.name}${reviewNote ? `: ${reviewNote}` : '.'}`.slice(
                      0,
                      160,
                    ),
            url: `/channels/${dept.slug}`,
            channelSlug: dept.slug,
            tag: `face-verify-review-${dept.id}-${updated.id}`,
          },
          {skipIfActive: false, alwaysShow: true},
        );
      }

      res.json({
        verification: {
          ...updated,
          reviewedByName: user.name,
        },
      });
    },
  );

  // Web Push endpoints (gated by isWebPushConfigured)
  app.get('/api/push/vapid-public-key', async (_req, res) => {
    if (!await isWebPushConfigured()) {
      res.status(503).json({error: 'Web Push notifications are not configured.'});
      return;
    }
    const publicKey = await initWebPush();
    if (!publicKey) {
      res.status(503).json({error: 'Web Push notifications are not configured.'});
      return;
    }
    res.json({publicKey});
  });

  app.post(
    '/api/push/subscribe',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!await isWebPushConfigured()) {
        res.status(503).json({error: 'Web Push notifications are not configured by the administrator.'});
        return;
      }
      const user = req.user!;
      const sub = req.body as {
        endpoint?: string;
        keys?: {p256dh?: string; auth?: string};
      };
      if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
        res.status(400).json({error: 'Invalid push subscription object'});
        return;
      }
      try {
        const parsedEndpoint = new URL(sub.endpoint);
        if (parsedEndpoint.protocol !== 'https:' || !parsedEndpoint.hostname) {
          res.status(400).json({error: 'Invalid push subscription endpoint URL'});
          return;
        }
      } catch {
        res.status(400).json({error: 'Invalid push subscription endpoint URL'});
        return;
      }

      const existing = (await db
        .select()
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.endpoint, sub.endpoint)))[0];

      if (existing) {
        (await db.update(pushSubscriptions)
          .set({
            userId: user.id,
            p256dh: sub.keys.p256dh,
            auth: sub.keys.auth,
          })
          .where(eq(pushSubscriptions.id, existing.id)));
      } else {
        (await db.insert(pushSubscriptions)
          .values({
            userId: user.id,
            endpoint: sub.endpoint,
            p256dh: sub.keys.p256dh,
            auth: sub.keys.auth,
            createdAt: new Date().toISOString(),
          }));
      }

      (await db.update(users)
        .set({pushNotifications: true})
        .where(eq(users.id, user.id)));
      invalidateAuthUserCache(user.id);

      res.json({ok: true});
    },
  );

  app.post(
    '/api/push/unsubscribe',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const endpoint = typeof req.body.endpoint === 'string' ? req.body.endpoint : '';
      if (endpoint) {
        (await db.delete(pushSubscriptions)
          .where(
            and(
              eq(pushSubscriptions.endpoint, endpoint),
              eq(pushSubscriptions.userId, user.id),
            ),
          ));
      }
      res.json({ok: true});
    },
  );

  app.post('/api/push/test', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!await isWebPushConfigured()) {
      res.status(503).json({error: 'Web Push notifications are not configured by the administrator.'});
      return;
    }
    const branding = await getBrandingPayload();
    const report = await sendPushToUsersWithReport(
      [req.user!.id],
      {
        title: `${branding.appName} Alerts Active`,
        body: 'Real-time service desk notifications are active for your account.',
        url: '/channels/general',
        tag: `huduma-test-${Date.now()}`,
      },
      {skipIfActive: false, alwaysShow: true},
    );
    res.json({
      sent: report.sent,
      attempted: report.attempted,
      failed: report.failed,
      error: report.lastError,
    });
  });

  // Admin & Read-Only Manager Overview
  app.get(
    '/api/admin/overview',
    requireAuth,
    requireMonitorAccess,
    async (req: AuthenticatedRequest, res: Response) => {
      const caller = req.user!;
      const allDepts = (await db.select().from(departments));
      const deptMap = new Map(allDepts.map((d) => [d.id, d]));

      const primaryAdminId = await getPrimaryAdminId();
      const allUsers = (await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          phone: users.phone,
          nationalId: users.nationalId,
          nationalIdStatus: users.nationalIdStatus,
          nationalIdKind: users.nationalIdKind,
          nationalIdVerifiedAt: users.nationalIdVerifiedAt,
          nationalIdVerifiedMethod: users.nationalIdVerifiedMethod,
          location: users.location,
          role: users.role,
          departmentId: users.departmentId,
          permissions: users.permissions,
          avatarColor: users.avatarColor,
          avatarUrl: users.avatarUrl,
          faceReferenceUrl: users.faceReferenceUrl,
          emailNotifications: users.emailNotifications,
          pushNotifications: users.pushNotifications,
          isBlocked: users.isBlocked,
          lockedUntil: users.lockedUntil,
          lockReason: users.lockReason,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.id)));
      const userMap = new Map(allUsers.map((u) => [u.id, u]));

      const allRoomMembers = (await db.select().from(roomMembers));
      const membersByChannel = new Map<
        number,
        Array<{
          id: number;
          name: string;
          email: string;
          phone: string;
          role: UserRole;
          avatarColor: string;
          avatarUrl: string | null;
          addedAt: string;
        }>
      >();
      const callerCustomIds = new Set<number>();
      for (const rm of allRoomMembers) {
        if (rm.userId === caller.id) callerCustomIds.add(rm.channelId);
        const memberUser = userMap.get(rm.userId);
        if (!memberUser) continue;
        let list = membersByChannel.get(rm.channelId);
        if (!list) {
          list = [];
          membersByChannel.set(rm.channelId, list);
        }
        list.push({
          id: memberUser.id,
          name: memberUser.name,
          email: memberUser.email,
          phone: memberUser.phone,
          role: memberUser.role,
          avatarColor: memberUser.avatarColor,
          avatarUrl: memberUser.avatarUrl,
          addedAt: rm.createdAt,
        });
      }

      const allMessages = (await db
        .select()
        .from(messages)
        .orderBy(desc(messages.id))
        .limit(250));

      const allMessageCounts = (await db
        .select({
          channelId: messages.channelId,
          citizenId: messages.citizenId,
          status: messages.status,
        })
        .from(messages));

      const allJoins = (await db
        .select({
          departmentId: userDepartments.departmentId,
          userId: userDepartments.userId,
        })
        .from(userDepartments));

      const deptStatsMap = new Map<
        number,
        {messageCount: number; clientIds: Set<number>; openClients: Set<number>}
      >();
      for (const d of allDepts) {
        deptStatsMap.set(d.id, {
          messageCount: 0,
          clientIds: new Set<number>(),
          openClients: new Set<number>(),
        });
      }
      for (const j of allJoins) {
        const entry = deptStatsMap.get(j.departmentId);
        if (entry) entry.clientIds.add(j.userId);
      }

      const totalMessagesCount = allMessageCounts.length;
      const openInquiriesSet = new Set<string>();
      const resolvedInquiriesSet = new Set<string>();
      for (const m of allMessageCounts) {
        const ds = deptStatsMap.get(m.channelId);
        if (ds) {
          ds.messageCount += 1;
          if (m.citizenId) ds.clientIds.add(m.citizenId);
        }
        if (!m.citizenId) continue;
        const key = `${m.channelId}:${m.citizenId}`;
        if (m.status === 'resolved') {
          resolvedInquiriesSet.add(key);
        } else {
          openInquiriesSet.add(key);
          if (ds) ds.openClients.add(m.citizenId);
        }
      }

      const enrichedDepartments = allDepts
        .filter((d) => getDeptRoomType(d) === 'department')
        .map((d) => {
          const ds = deptStatsMap.get(d.id);
          return {
            ...d,
            roomType: getDeptRoomType(d),
            isPublic: Boolean(d.isPublic),
            isApproved: Boolean(d.isApproved),
            isBlocked: Boolean(d.isBlocked),
            requiresFaceVerification: Boolean(d.requiresFaceVerification),
            messageCount: ds?.messageCount || 0,
            clientCount: ds?.clientIds.size || 0,
            openInquiries: ds?.openClients.size || 0,
          };
        });

      const customChatrooms = allDepts
        .filter((d) => {
          const rt = getDeptRoomType(d);
          return rt === 'general' || rt === 'custom';
        })
        .filter(
          (d) =>
            caller.role === 'admin' ||
            hasAdminRight(caller, 'canManageChatrooms') ||
            Boolean(d.isPublic) ||
            callerCustomIds.has(d.id),
        )
        .sort((a, b) => {
          if (Boolean(a.isGeneral) !== Boolean(b.isGeneral)) return a.isGeneral ? -1 : 1;
          return b.id - a.id;
        })
        .map((d) => {
          const ds = deptStatsMap.get(d.id);
          const members = membersByChannel.get(d.id) || [];
          const rt = getDeptRoomType(d) as 'general' | 'custom';
          return {
            ...d,
            roomType: rt,
            isGeneral: Boolean(d.isGeneral),
            isPublic: Boolean(d.isPublic),
            isApproved: Boolean(d.isApproved),
            isBlocked: Boolean(d.isBlocked),
            messageCount: ds?.messageCount || 0,
            clientCount: members.length,
            openInquiries: 0,
            memberCount: members.length,
            members,
          };
        });

      const pushSubsCount =
        (await db.select({count: sql<number>`cast(count(*) as integer)`}).from(pushSubscriptions))[0]?.count || 0;

      const recentEmails = (await db
        .select()
        .from(emailLogs)
        .orderBy(desc(emailLogs.id))
        .limit(50));

      const emailsSentCount =
        (await db.select({count: sql<number>`cast(count(*) as integer)`}).from(emailLogs))[0]?.count || 0;

      const communications = allMessages
        .filter((m) => {
          const dept = deptMap.get(m.channelId);
          if (!dept) return false;
          const rt = getDeptRoomType(dept);
          if (rt === 'custom' || (rt === 'general' && !dept.isPublic)) {
            return (
              caller.role === 'admin' ||
              hasAdminRight(caller, 'canManageChatrooms') ||
              callerCustomIds.has(dept.id)
            );
          }
          return true;
        })
        .map((m) => {
          const dept = deptMap.get(m.channelId);
          const sender = userMap.get(m.senderId);
          const senderDept =
            sender?.role === 'department' && sender.departmentId ? deptMap.get(sender.departmentId) : null;
          const citizen = m.citizenId ? userMap.get(m.citizenId) : null;
          return {
            id: m.id,
            channelId: m.channelId,
            channelSlug: dept?.slug || 'general',
            channelName: dept?.name || 'Unknown',
            channelCode: dept?.shortCode || 'GEN',
            isGeneral: dept?.isGeneral || false,
            senderId: m.senderId,
            senderName: sender?.name || 'Unknown',
            senderRole: sender?.role || 'citizen',
            sendAsDepartment: Boolean(m.sendAsDepartment && senderDept),
            senderDepartmentName: senderDept?.name || null,
            senderDepartmentShortCode: senderDept?.shortCode || null,
            citizenId: m.citizenId,
            citizenName: citizen?.name || null,
            citizenPhone: citizen?.phone || null,
            content: m.content,
            attachmentName: m.attachmentName,
            attachmentType: m.attachmentType,
            attachmentUrl: m.attachmentUrl,
            status: m.status,
            createdAt: m.createdAt,
          };
        });

      const rawPhoneRequests = (await db
        .select()
        .from(phoneChangeRequests)
        .orderBy(desc(phoneChangeRequests.id))
        .limit(100));

      const fvIds = Array.from(
        new Set(
          rawPhoneRequests
            .map((r) => r.faceVerificationId)
            .filter((id): id is number => typeof id === 'number'),
        ),
      );
      const fvRows =
        fvIds.length > 0
          ? await db.select().from(faceVerifications).where(inArray(faceVerifications.id, fvIds))
          : [];
      const fvMap = new Map(fvRows.map((f) => [f.id, f]));

      const enrichedPhoneRequests = rawPhoneRequests.map((r) => {
        const requester = userMap.get(r.userId);
        const reviewer = r.reviewedById ? userMap.get(r.reviewedById) : null;
        const fv = r.faceVerificationId ? fvMap.get(r.faceVerificationId) : null;
        return {
          ...r,
          userName: requester?.name || 'Citizen',
          userEmail: requester?.email || '',
          userNationalId: requester?.nationalId || '',
          userAvatarColor: requester?.avatarColor || '#059669',
          userAvatarUrl: requester?.avatarUrl || null,
          userHasFaceReference: Boolean(requester?.faceReferenceUrl),
          userFaceReferenceUrl: requester?.faceReferenceUrl || null,
          faceVerificationStatus: fv?.status || null,
          faceVerificationConfidence: fv?.confidence ?? null,
          faceVerificationSnapshotUrl: fv?.snapshotUrl || null,
          faceVerificationSummary: fv?.summary || null,
          reviewerName: reviewer?.name || null,
        };
      });

      const rawNationalIdVerifications = await db
        .select()
        .from(nationalIdVerifications)
        .orderBy(desc(nationalIdVerifications.id))
        .limit(100);

      const enrichedNationalIdVerifications = rawNationalIdVerifications.map((r) => {
        const owner = userMap.get(r.userId);
        const reviewer = r.reviewedById ? userMap.get(r.reviewedById) : null;
        return {
          ...r,
          matchConfidence: null,
          summary: r.summary ? stripBiometricPercentageText(r.summary) : r.summary,
          userName: owner?.name || 'Citizen',
          userEmail: owner?.email || '',
          userPhone: owner?.phone || '',
          userRole: owner?.role || 'citizen',
          userAvatarColor: owner?.avatarColor || '#059669',
          userAvatarUrl: owner?.avatarUrl || null,
          reviewerName: reviewer?.name || null,
        };
      });

      const rawDataExportRequests = await db
        .select()
        .from(dataExportRequests)
        .orderBy(desc(dataExportRequests.id))
        .limit(100);

      const enrichedDataExports = rawDataExportRequests.map((r) => {
        const requester = userMap.get(r.userId);
        const reviewer = r.reviewedById ? userMap.get(r.reviewedById) : null;
        return {
          ...r,
          userName: requester?.name || 'User',
          userEmail: requester?.email || '',
          userRole: requester?.role || 'citizen',
          userAvatarColor: requester?.avatarColor || '#059669',
          userAvatarUrl: requester?.avatarUrl || null,
          reviewerName: reviewer?.name || null,
        };
      });

      await revokeExpiredDepartmentDataAccessGrants();
      const rawDeptDataAccess = await db
        .select()
        .from(departmentDataAccessRequests)
        .orderBy(desc(departmentDataAccessRequests.id))
        .limit(120);

      const overviewNowIso = new Date().toISOString();
      const enrichedDeptDataAccess = rawDeptDataAccess.map((r) => {
        const deptRow = deptMap.get(r.channelId);
        const officer = userMap.get(r.requestedById);
        const citizen = userMap.get(r.citizenId);
        const revoker = r.revokedById ? userMap.get(r.revokedById) : null;
        const isActive =
          r.status === 'approved' && !r.revokedAt && r.expiresAt > overviewNowIso;
        return {
          ...r,
          channelSlug: deptRow?.slug || '',
          channelName: deptRow?.name || 'Department',
          channelShortCode: deptRow?.shortCode || 'DEPT',
          requestedByName: officer?.name || `Officer #${r.requestedById}`,
          citizenName: citizen?.name || `Citizen #${r.citizenId}`,
          citizenAvatarColor: citizen?.avatarColor || '#0284C7',
          citizenAvatarUrl: citizen?.avatarUrl || null,
          revokedByName: revoker?.name || null,
          isActive,
        };
      });

      const canSeeUsers = caller.role === 'admin' || hasAdminRight(caller, 'canManageUsers');
      const canSeeSettings = caller.role === 'admin' || hasAdminRight(caller, 'canManageSettings');
      const canSeeEmailLogs = canSeeSettings || canSeeUsers;

      const signupPolicy = await getDepartmentSignupPolicy();
      const totalEvents =
        (await db.select({count: sql<number>`cast(count(*) as integer)`}).from(centreEvents))[0]?.count || 0;

      res.json({
        branding: await getBrandingPayload(),
        departmentSignupMode: signupPolicy.mode,
        departmentSignupCode: canSeeSettings ? signupPolicy.code : '',
        maxMessageMediaMb: await getMessageMediaLimitMb(),
        kpis: {
          totalMessages: totalMessagesCount,
          openInquiries: openInquiriesSet.size,
          resolvedInquiries: resolvedInquiriesSet.size,
          totalUsers: allUsers.length,
          totalDepartments: allDepts.filter(
            (d) => !d.isGeneral && getDeptRoomType(d) === 'department' && Boolean(d.isApproved),
          ).length,
          totalCustomChatrooms: customChatrooms.length,
          totalEvents,
          pendingDepartments: allDepts.filter(
            (d) => !d.isGeneral && getDeptRoomType(d) === 'department' && !d.isApproved,
          ).length,
          pendingPhoneChanges: rawPhoneRequests.filter((r) => r.status === 'pending').length,
          pendingNationalIdVerifications: rawNationalIdVerifications.filter(
            (r) => r.status === 'pending_review',
          ).length,
          pendingDataExports: rawDataExportRequests.filter((r) => r.status === 'pending').length,
          emailsSent: emailsSentCount,
          pushSubscribers: pushSubsCount,
          onlineNow: getOnlineUserIds().length,
        },
        communications: communications.map((c) => ({
          ...c,
          citizenPhone: c.citizenPhone
            ? canSeeUsers
              ? c.citizenPhone
              : maskPiiValue(c.citizenPhone, 'phone')
            : null,
        })),
        users: allUsers.map((u) => ({
          ...u,
          phone: canSeeUsers ? u.phone : maskPiiValue(u.phone, 'phone'),
          nationalId: canSeeUsers ? u.nationalId : maskPiiValue(u.nationalId, 'id'),
          permissions: parsePermissions(u.permissions),
          isPrimaryAdmin: primaryAdminId !== null && u.id === primaryAdminId,
          isBlocked: Boolean(u.isBlocked),
          isLocked: isUserAccountLocked(u),
          lockedUntil: u.lockedUntil || null,
          lockReason: u.lockReason || '',
        })),
        departments: enrichedDepartments,
        customChatrooms: customChatrooms.map((room) => ({
          ...room,
          members: room.members.map((m) => ({
            ...m,
            phone: canSeeUsers ? m.phone : maskPiiValue(m.phone, 'phone'),
          })),
        })),
        phoneChangeRequests: canSeeUsers ? enrichedPhoneRequests : [],
        nationalIdVerifications: canSeeUsers ? enrichedNationalIdVerifications : [],
        dataExportRequests: canSeeUsers ? enrichedDataExports : [],
        departmentDataAccessRequests: canSeeUsers ? enrichedDeptDataAccess : [],
        emailLogs: canSeeEmailLogs ? recentEmails : [],
      });
    },
  );

  // Admin & Manager Login Briefing / Attention Summary (strictly filtered by caller rights)
  app.get(
    '/api/admin/attention',
    requireAuth,
    requireMonitorAccess,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const caller = req.user!;
        const canManageDepartments =
          caller.role === 'admin' || hasAdminRight(caller, 'canManageDepartments');
        const canManageUsers =
          caller.role === 'admin' || hasAdminRight(caller, 'canManageUsers');
        const canManageSettings =
          caller.role === 'admin' || hasAdminRight(caller, 'canManageSettings');
        const canReadAudit = caller.role === 'admin' || canManageUsers || canManageSettings;

        const ADMIN_INACTIVITY_THRESHOLD_MS = 30 * 60 * 1000;
        const cfg = await getAppConfigMap();
        const storedSeenRaw = (cfg[`admin_briefing_seen:${caller.id}`] || '').trim();
        const storedSeenValid =
          storedSeenRaw && Number.isFinite(Date.parse(storedSeenRaw)) ? storedSeenRaw : null;

        const recentSessions = await db
          .select({
            createdAt: userSessions.createdAt,
            lastActiveAt: userSessions.lastActiveAt,
          })
          .from(userSessions)
          .where(eq(userSessions.userId, caller.id))
          .orderBy(desc(userSessions.createdAt))
          .limit(2);

        const currentSessionCreatedAt = recentSessions[0]?.createdAt || null;
        const previousSessionActivityAt =
          recentSessions[1]?.lastActiveAt || recentSessions[1]?.createdAt || null;

        const currentLoginTs = currentSessionCreatedAt ? Date.parse(currentSessionCreatedAt) : NaN;
        const prevActivityTs = previousSessionActivityAt
          ? Date.parse(previousSessionActivityAt)
          : storedSeenValid
            ? Date.parse(storedSeenValid)
            : NaN;
        const storedSeenTs = storedSeenValid ? Date.parse(storedSeenValid) : NaN;

        const alreadyAckedThisSession =
          Number.isFinite(storedSeenTs) &&
          Number.isFinite(currentLoginTs) &&
          storedSeenTs >= currentLoginTs;

        // Trigger the reminder only when the admin logged in after being inactive for a while
        // and hasn't already acknowledged updates during this login session.
        const inactiveGapMs =
          Number.isFinite(currentLoginTs) && Number.isFinite(prevActivityTs)
            ? currentLoginTs - prevActivityTs
            : 0;
        const wasInactiveOnLogin =
          !alreadyAckedThisSession && inactiveGapMs >= ADMIN_INACTIVITY_THRESHOLD_MS;

        const sinceAt =
          storedSeenValid ||
          previousSessionActivityAt ||
          new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const nowIso = new Date().toISOString();

        const allDepts = await db.select().from(departments).orderBy(desc(departments.id));
        const pendingDeptRows = canManageDepartments
          ? allDepts.filter(
              (d) =>
                !d.isGeneral &&
                getDeptRoomType(d) === 'department' &&
                !d.isApproved &&
                d.createdById !== caller.id,
            )
          : [];
        const pendingDepartmentItems = pendingDeptRows.slice(0, 10).map((d) => ({
          id: d.id,
          name: d.name,
          shortCode: d.shortCode,
          officeLocation: d.officeLocation || '',
          createdAt: d.createdAt,
        }));

        let pendingNationalIdVerifications = 0;
        let pendingPhoneChanges = 0;
        let pendingDataExports = 0;
        let lockedUsers = 0;
        let newMembers = 0;
        let newMemberItems: Array<{
          id: number;
          name: string;
          role: UserRole;
          createdAt: string;
        }> = [];

        if (canManageUsers) {
          pendingNationalIdVerifications =
            (
              await db
                .select({count: sql<number>`cast(count(*) as integer)`})
                .from(nationalIdVerifications)
                .where(
                  and(
                    eq(nationalIdVerifications.status, 'pending_review'),
                    ne(nationalIdVerifications.userId, caller.id),
                  ),
                )
            )[0]?.count || 0;

          pendingPhoneChanges =
            (
              await db
                .select({count: sql<number>`cast(count(*) as integer)`})
                .from(phoneChangeRequests)
                .where(
                  and(
                    eq(phoneChangeRequests.status, 'pending'),
                    ne(phoneChangeRequests.userId, caller.id),
                  ),
                )
            )[0]?.count || 0;

          pendingDataExports =
            (
              await db
                .select({count: sql<number>`cast(count(*) as integer)`})
                .from(dataExportRequests)
                .where(
                  and(
                    eq(dataExportRequests.status, 'pending'),
                    ne(dataExportRequests.userId, caller.id),
                  ),
                )
            )[0]?.count || 0;

          lockedUsers =
            (
              await db
                .select({count: sql<number>`cast(count(*) as integer)`})
                .from(users)
                .where(
                  and(
                    eq(users.isBlocked, false),
                    ne(users.id, caller.id),
                    isNotNull(users.lockedUntil),
                    gt(users.lockedUntil, nowIso),
                  ),
                )
            )[0]?.count || 0;

          const newMemberRows = await db
            .select({
              id: users.id,
              name: users.name,
              role: users.role,
              createdAt: users.createdAt,
            })
            .from(users)
            .where(and(gt(users.createdAt, sinceAt), ne(users.id, caller.id)))
            .orderBy(desc(users.id))
            .limit(200);
          newMembers = newMemberRows.length;
          newMemberItems = newMemberRows.slice(0, 10);
        }

        let recentHighlights: Array<{
          id: number;
          category: ComplianceAuditCategory;
          action: string;
          summary: string;
          createdAt: string;
        }> = [];
        let recentNotableEventsCount = 0;

        if (canReadAudit) {
          const notableActions = new Set([
            'department_registered',
            'citizen_registered',
            'account_locked',
            'face_2fa_enabled',
            'face_2fa_disabled',
            'phone_change_requested',
            'data_export_requested',
            'account_erased',
          ]);
          const auditRows = await db
            .select({
              id: complianceAuditLogs.id,
              actorUserId: complianceAuditLogs.actorUserId,
              targetUserId: complianceAuditLogs.targetUserId,
              category: complianceAuditLogs.category,
              action: complianceAuditLogs.action,
              summary: complianceAuditLogs.summary,
              createdAt: complianceAuditLogs.createdAt,
            })
            .from(complianceAuditLogs)
            .where(gt(complianceAuditLogs.createdAt, sinceAt))
            .orderBy(desc(complianceAuditLogs.id))
            .limit(80);

          const filteredHighlights = auditRows.filter((row) => {
            if (row.action === 'department_registered' && !canManageDepartments) return false;
            if (row.action === 'citizen_registered' && !canManageUsers) return false;
            // Never remind the admin about actions they performed themselves.
            if (row.actorUserId === caller.id) return false;
            // Never remind the admin about self-account changes with no external actor.
            if (row.targetUserId === caller.id && row.actorUserId === null) return false;
            return (
              row.category === 'security' ||
              row.category === 'erasure' ||
              notableActions.has(row.action)
            );
          });

          recentHighlights = filteredHighlights.slice(0, 8).map((row) => ({
            id: row.id,
            category: row.category,
            action: row.action,
            summary: row.summary,
            createdAt: row.createdAt,
          }));

          recentNotableEventsCount = filteredHighlights.filter(
            (row) => row.action !== 'department_registered' && row.action !== 'citizen_registered',
          ).length;
        }

        const approvedDeptIds = new Set(
          allDepts
            .filter((d) => !d.isGeneral && getDeptRoomType(d) === 'department' && d.isApproved)
            .map((d) => d.id),
        );
        const openInquiryRows =
          approvedDeptIds.size > 0
            ? await db
                .select({
                  channelId: messages.channelId,
                  citizenId: messages.citizenId,
                  status: messages.status,
                })
                .from(messages)
            : [];
        const openInquiryKeys = new Set<string>();
        for (const m of openInquiryRows) {
          if (m.citizenId && m.status !== 'resolved' && approvedDeptIds.has(m.channelId)) {
            openInquiryKeys.add(`${m.channelId}:${m.citizenId}`);
          }
        }

        const pendingDepartments = pendingDeptRows.length;
        const pendingCount =
          pendingDepartments +
          pendingNationalIdVerifications +
          pendingPhoneChanges +
          pendingDataExports +
          lockedUsers;
        const unseenCount = newMembers + recentNotableEventsCount;
        const attentionCount = pendingCount + unseenCount;

        const shouldShowReminder = wasInactiveOnLogin && attentionCount > 0;

        res.json({
          hasAttention: attentionCount > 0,
          attentionCount,
          pendingCount,
          unseenCount,
          sinceAt,
          lastAckAt: storedSeenValid,
          wasInactiveOnLogin,
          shouldShowReminder,
          counts: {
            pendingDepartments,
            pendingNationalIdVerifications,
            pendingPhoneChanges,
            pendingDataExports,
            lockedUsers,
            newMembers,
            recentSecurityEvents: recentNotableEventsCount,
            openInquiries: openInquiryKeys.size,
          },
          pendingDepartmentItems,
          newMemberItems,
          recentHighlights,
        });
      } catch (err) {
        console.error('Failed to compute admin attention summary:', err);
        res.status(500).json({error: 'Failed to load admin briefing summary.'});
      }
    },
  );

  app.post(
    '/api/admin/attention/ack',
    requireAuth,
    requireMonitorAccess,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const caller = req.user!;
        const ackAt = new Date().toISOString();
        await setAppConfigValue(`admin_briefing_seen:${caller.id}`, ackAt);
        res.json({ok: true, ackAt});
      } catch (err) {
        console.error('Failed to acknowledge admin briefing:', err);
        res.status(500).json({error: 'Failed to mark admin updates as reviewed.'});
      }
    },
  );

  // Admin & authorized Manager: Restrict, disable, or enable Department desk self-sign-up
  app.patch(
    '/api/admin/department-signup',
    requireAuth,
    requireRight('canManageSettings'),
    async (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as {mode?: string; signupCode?: string};
      const rawMode = (body.mode || '').trim();
      if (rawMode !== 'open' && rawMode !== 'restricted' && rawMode !== 'disabled') {
        res.status(400).json({
          error: 'Department signup mode must be open, restricted, or disabled.',
        });
        return;
      }

      const mode: DepartmentSignupMode = rawMode;
      let nextCode = (body.signupCode || '').trim();
      if (mode === 'restricted') {
        if (!nextCode) {
          const existingPolicy = await getDepartmentSignupPolicy();
          nextCode =
            existingPolicy.code ||
            `HUDUMA-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        }
        if (nextCode.length < 4 || nextCode.length > 40) {
          res.status(400).json({
            error: 'Authorization code must be between 4 and 40 characters.',
          });
          return;
        }
        await setAppConfigValue('department_signup_code', nextCode);
      } else if (typeof body.signupCode === 'string') {
        await setAppConfigValue('department_signup_code', nextCode);
      }

      await setAppConfigValue('department_signup_mode', mode);
      const updated = await getDepartmentSignupPolicy();
      res.json({
        departmentSignupMode: updated.mode,
        departmentSignupCode: updated.code,
      });
    },
  );

  // Admin & authorized Manager: Configure multi-media chat upload size limit (MB, default 5 MB)
  app.patch(
    '/api/admin/media-limit',
    requireAuth,
    requireRight('canManageSettings'),
    async (req: AuthenticatedRequest, res: Response) => {
      const raw = (req.body as {maxMessageMediaMb?: unknown})?.maxMessageMediaMb;
      const parsed = Number(raw);
      if (
        !Number.isInteger(parsed) ||
        parsed < MIN_MAX_MESSAGE_MEDIA_MB ||
        parsed > MAX_CONFIGURABLE_MESSAGE_MEDIA_MB
      ) {
        res.status(400).json({
          error: `Media upload limit must be a whole number between ${MIN_MAX_MESSAGE_MEDIA_MB} and ${MAX_CONFIGURABLE_MESSAGE_MEDIA_MB} MB.`,
        });
        return;
      }
      await setAppConfigValue('max_message_media_mb', String(parsed));
      broadcastConfigUpdated();
      res.json({maxMessageMediaMb: parsed});
    },
  );

  // Admin & authorized Manager: Update dedicated Huduma Centre profile (centerLocation is locked once set)
  app.patch(
    '/api/admin/centre',
    requireAuth,
    requireRight('canManageSettings'),
    async (req: AuthenticatedRequest, res: Response) => {
      const cfg = await getAppConfigMap();
      const existingLocation = (cfg.center_location || '').trim();
      const body = req.body as {
        centerName?: string;
        centerLocation?: string;
        supportEmail?: string;
        supportPhone?: string;
        centerDescription?: string;
        serviceHours?: string;
      };
      if (typeof body.centerLocation === 'string') {
        const nextLocation = body.centerLocation.trim().slice(0, 160);
        if (existingLocation && nextLocation !== existingLocation) {
          res.status(403).json({
            error: 'Huduma Centre location is locked once set and cannot be changed.',
          });
          return;
        }
        if (!existingLocation && nextLocation) {
          await setAppConfigValue('center_location', nextLocation);
        }
      }
      if (typeof body.centerName === 'string' && body.centerName.trim()) {
        await setAppConfigValue('center_name', body.centerName.trim().slice(0, 120));
      }
      if (typeof body.supportEmail === 'string') {
        const clean = body.supportEmail.trim().toLowerCase();
        if (clean && !clean.includes('@')) {
          res.status(400).json({error: 'Enter a valid official support email.'});
          return;
        }
        await setAppConfigValue('support_email', clean);
      }
      if (typeof body.supportPhone === 'string') {
        const rawPhone = body.supportPhone.trim();
        if (rawPhone) {
          const phoneCheck = validateKenyanSupportPhone(rawPhone);
          if (!phoneCheck.valid) {
            res.status(400).json({error: phoneCheck.error});
            return;
          }
          await setAppConfigValue('support_phone', phoneCheck.normalized);
        } else {
          await setAppConfigValue('support_phone', '');
        }
      }
      if (typeof body.centerDescription === 'string') {
        await setAppConfigValue('center_description', body.centerDescription.trim().slice(0, 400));
      }
      if (typeof body.serviceHours === 'string') {
        await setAppConfigValue('center_service_hours', body.serviceHours.trim().slice(0, 120));
      }
      broadcastConfigUpdated();
      res.json({branding: await getBrandingPayload()});
    },
  );

  // Admin & authorized Manager: Upload or replace the Huduma Centre logo (also powers #general chatroom logo)
  app.post(
    '/api/admin/centre/logo',
    requireAuth,
    requireRight('canManageSettings'),
    logoUpload.single('logo'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!req.file) {
          res.status(400).json({error: 'Please provide a logo image file to upload.'});
          return;
        }
        const cfg = await getAppConfigMap();
        const previousLogoUrl = cfg.app_logo_url || null;
        const newLogoUrl = `/api/logos/${encodeURIComponent(req.file.filename)}`;
        if (previousLogoUrl && previousLogoUrl !== newLogoUrl) {
          deleteOldLogoFile(previousLogoUrl);
        }
        await setAppConfigValue('app_logo_url', newLogoUrl);
        const generalDept = await getDepartmentBySlug('general');
        if (generalDept) {
          (await db.update(departments)
            .set({logoUrl: newLogoUrl})
            .where(eq(departments.id, generalDept.id)));
          broadcastDepartmentUpdated(generalDept.id);
        }
        broadcastConfigUpdated();
        res.json({branding: await getBrandingPayload(), logoUrl: newLogoUrl});
      } catch (err) {
        if (req.file) {
          deleteOldLogoFile(`/api/logos/${encodeURIComponent(req.file.filename)}`);
        }
        console.error('Failed to upload centre logo:', err);
        res.status(500).json({
          error: 'Failed to upload centre logo',
        });
      }
    },
  );

  // Admin & authorized Manager: Remove the custom Huduma Centre logo
  app.delete(
    '/api/admin/centre/logo',
    requireAuth,
    requireRight('canManageSettings'),
    async (_req: AuthenticatedRequest, res: Response) => {
      const cfg = await getAppConfigMap();
      const previousLogoUrl = cfg.app_logo_url || null;
      if (previousLogoUrl) {
        deleteOldLogoFile(previousLogoUrl);
        await setAppConfigValue('app_logo_url', '');
      }
      const generalDept = await getDepartmentBySlug('general');
      if (generalDept) {
        (await db.update(departments)
          .set({logoUrl: null})
          .where(eq(departments.id, generalDept.id)));
        broadcastDepartmentUpdated(generalDept.id);
      }
      broadcastConfigUpdated();
      res.json({branding: await getBrandingPayload(), logoUrl: null});
    },
  );

  // Admin & authorized Manager: Approve citizen phone number change request
  app.post(
    '/api/admin/phone-change-requests/:id/approve',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const requestId = Number(req.params.id);
      if (!Number.isFinite(requestId)) {
        res.status(400).json({error: 'Invalid request ID'});
        return;
      }
      const existing = (await db
        .select()
        .from(phoneChangeRequests)
        .where(eq(phoneChangeRequests.id, requestId)))[0];
      if (!existing) {
        res.status(404).json({error: 'Phone change request not found.'});
        return;
      }
      if (existing.status !== 'pending') {
        res.status(400).json({error: 'This phone change request has already been reviewed.'});
        return;
      }

      const targetUser = (await db.select().from(users).where(eq(users.id, existing.userId)))[0];
      if (!targetUser) {
        res.status(404).json({error: 'Citizen account no longer exists.'});
        return;
      }

      const dup = await findDuplicateUser('', existing.newPhone, '', existing.userId);
      if (dup) {
        res.status(409).json({
          error: `Cannot approve: an account with this ${dup} already exists.`,
        });
        return;
      }

      const now = new Date().toISOString();
      const {reviewNote} = (req.body || {}) as {reviewNote?: string};
      const cleanNote = typeof reviewNote === 'string' ? reviewNote.trim().slice(0, 240) : '';

      const updatedRequest = await runTransaction(async (tx) => {
        (await tx.update(users)
          .set({phone: existing.newPhone})
          .where(eq(users.id, existing.userId)));
        return (await tx
          .update(phoneChangeRequests)
          .set({
            status: 'approved',
            reviewedById: req.user!.id,
            reviewNote: cleanNote,
            reviewedAt: now,
          })
          .where(eq(phoneChangeRequests.id, requestId))
          .returning())[0];
      });

      invalidateAuthUserCache(existing.userId);
      broadcastPhoneChangeUpdated(existing.userId);
      void recordComplianceAudit({
        req,
        actorUserId: req.user!.id,
        targetUserId: existing.userId,
        category: 'governance',
        action: 'phone_change_approved',
        summary: `Approved locked phone update request #${requestId} for account #${existing.userId}.`,
      });

      const branding = await getBrandingPayload();
      void sendPushToUsers(
        [targetUser.id],
        {
          title: `${branding.appName}: Phone Number Approved`,
          body: `Your phone number change request to ${existing.newPhone} has been approved.`,
          url: '/settings',
          tag: `phone-change-${targetUser.id}`,
        },
        {skipIfActive: false, alwaysShow: true},
      );
      if (targetUser.emailNotifications) {
        const escape = (s: string) =>
          s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        void sendEmailNotification({
          to: targetUser.email,
          subject: `[${branding.appName}] Phone number change approved`,
          text: `Hello ${targetUser.name}, your request to update your phone number to ${existing.newPhone} has been approved by the Huduma Centre Administrator.`,
          html: `<p>Hello <strong>${escape(targetUser.name)}</strong>,</p><p>Your request to change your phone number to <code>${escape(existing.newPhone)}</code> has been approved by your Huduma Centre Administrator.</p>`,
        });
      }

      res.json({ok: true, request: updatedRequest});
    },
  );

  // Admin & authorized Manager: Deny citizen phone number change request
  app.post(
    '/api/admin/phone-change-requests/:id/deny',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const requestId = Number(req.params.id);
      if (!Number.isFinite(requestId)) {
        res.status(400).json({error: 'Invalid request ID'});
        return;
      }
      const existing = (await db
        .select()
        .from(phoneChangeRequests)
        .where(eq(phoneChangeRequests.id, requestId)))[0];
      if (!existing) {
        res.status(404).json({error: 'Phone change request not found.'});
        return;
      }
      if (existing.status !== 'pending') {
        res.status(400).json({error: 'This phone change request has already been reviewed.'});
        return;
      }

      const now = new Date().toISOString();
      const {reviewNote} = (req.body || {}) as {reviewNote?: string};
      const cleanNote = typeof reviewNote === 'string' ? reviewNote.trim().slice(0, 240) : '';

      const updatedRequest = (await db
        .update(phoneChangeRequests)
        .set({
          status: 'rejected',
          reviewedById: req.user!.id,
          reviewNote: cleanNote,
          reviewedAt: now,
        })
        .where(eq(phoneChangeRequests.id, requestId))
        .returning())[0];

      broadcastPhoneChangeUpdated(existing.userId);
      void recordComplianceAudit({
        req,
        actorUserId: req.user!.id,
        targetUserId: existing.userId,
        category: 'governance',
        action: 'phone_change_denied',
        summary: `Denied phone update request #${requestId} for account #${existing.userId}.`,
      });
      void getBrandingPayload()
        .then((branding) =>
          sendPushToUsers(
            [existing.userId],
            {
              title: `${branding.appName}: Phone Change Declined`,
              body: cleanNote
                ? `Your phone number change request was declined: ${cleanNote}`
                : 'Your phone number change request was declined by centre administration.',
              url: '/settings',
              tag: `phone-change-${existing.userId}`,
            },
            {skipIfActive: false, alwaysShow: true},
          ),
        )
        .catch(() => {});
      res.json({ok: true, request: updatedRequest});
    },
  );

  // Admin & authorized Manager: Approve pending Kenyan National ID verification (retains encrypted photos for ongoing activities)
  app.post(
    '/api/admin/national-id-verifications/:id/approve',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const verificationId = Number(req.params.id);
      if (!Number.isFinite(verificationId)) {
        res.status(400).json({error: 'Invalid verification ID'});
        return;
      }
      const existing = (await db
        .select()
        .from(nationalIdVerifications)
        .where(eq(nationalIdVerifications.id, verificationId)))[0];
      if (!existing) {
        res.status(404).json({error: 'National ID verification request not found.'});
        return;
      }
      if (existing.status !== 'pending_review') {
        res.status(400).json({error: 'Only pending National ID submissions can be approved.'});
        return;
      }

      const targetUser = (await db.select().from(users).where(eq(users.id, existing.userId)))[0];
      if (!targetUser) {
        res.status(404).json({error: 'User account no longer exists.'});
        return;
      }

      const dup = await findDuplicateUser('', '', existing.nationalIdNumber, existing.userId);
      if (dup) {
        res.status(409).json({
          error: `Cannot approve: an account with this ${dup} already exists.`,
        });
        return;
      }

      const now = new Date().toISOString();
      const {reviewNote} = (req.body || {}) as {reviewNote?: string};
      const cleanNote = typeof reviewNote === 'string' ? reviewNote.trim().slice(0, 240) : '';

      const updatedVerification = await runTransaction(async (tx) => {
        await tx
          .update(users)
          .set({
            nationalId: existing.nationalIdNumber,
            nationalIdKind: existing.idKind,
            nationalIdStatus: 'verified',
            nationalIdVerifiedAt: now,
            nationalIdVerifiedMethod: 'admin_review',
            nationalIdCardUrl: existing.idCardImageUrl || targetUser.nationalIdCardUrl || null,
          })
          .where(eq(users.id, existing.userId));

        return (await tx
          .update(nationalIdVerifications)
          .set({
            status: 'verified',
            decisionMode: 'admin_approved',
            reviewedById: req.user!.id,
            reviewNote: cleanNote,
            reviewedAt: now,
            completedAt: now,
          })
          .where(eq(nationalIdVerifications.id, verificationId))
          .returning())[0];
      });

      invalidateAuthUserCache(existing.userId);
      broadcastNationalIdVerificationUpdated(existing.userId);
      void recordComplianceAudit({
        req,
        actorUserId: req.user!.id,
        targetUserId: existing.userId,
        category: 'identity_access',
        action: 'national_id_approved',
        summary: `Approved ${formatKenyanNationalIdKind(existing.idKind)} verification #${verificationId} for account #${existing.userId}.`,
      });

      const branding = await getBrandingPayload();
      void sendPushToUsers(
        [targetUser.id],
        {
          title: `${branding.appName}: ${formatKenyanNationalIdKind(existing.idKind)} Approved`,
          body: `Your ${formatKenyanNationalIdKind(existing.idKind)} verification was approved by centre administration.`,
          url: '/settings',
          tag: `national-id-${targetUser.id}`,
        },
        {skipIfActive: false, alwaysShow: true},
      );
      if (targetUser.emailNotifications) {
        void sendEmailNotification({
          to: targetUser.email,
          subject: `[${branding.appName}] ${formatKenyanNationalIdKind(existing.idKind)} Verified`,
          text: `Hello ${targetUser.name}, your ${formatKenyanNationalIdKind(existing.idKind)} has been approved and verified. Your encrypted ID photos remain securely stored on your profile for future service activities and requests.`,
          html: `<p>Hello <strong>${escapeHtml(targetUser.name)}</strong>,</p><p>Your <strong>${escapeHtml(formatKenyanNationalIdKind(existing.idKind))}</strong> verification has been approved.</p><p>Your encrypted ID photos remain securely stored on your verified profile for future centre activities and requests.</p>`,
        });
      }

      res.json({ok: true, verification: updatedVerification});
    },
  );

  // Admin & authorized Manager: Reject pending Kenyan National ID verification (retains encrypted submission audit photos)
  app.post(
    '/api/admin/national-id-verifications/:id/reject',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const verificationId = Number(req.params.id);
      if (!Number.isFinite(verificationId)) {
        res.status(400).json({error: 'Invalid verification ID'});
        return;
      }
      const existing = (await db
        .select()
        .from(nationalIdVerifications)
        .where(eq(nationalIdVerifications.id, verificationId)))[0];
      if (!existing) {
        res.status(404).json({error: 'National ID verification request not found.'});
        return;
      }
      if (existing.status !== 'pending_review') {
        res.status(400).json({error: 'Only pending National ID submissions can be rejected.'});
        return;
      }

      const targetUser = (await db.select().from(users).where(eq(users.id, existing.userId)))[0];
      const now = new Date().toISOString();
      const {reviewNote} = (req.body || {}) as {reviewNote?: string};
      const cleanNote = typeof reviewNote === 'string' ? reviewNote.trim().slice(0, 240) : '';

      const updatedVerification = await runTransaction(async (tx) => {
        if (targetUser && targetUser.nationalIdStatus !== 'verified') {
          await tx
            .update(users)
            .set({
              nationalIdStatus: 'rejected',
              nationalIdVerifiedAt: null,
              nationalIdVerifiedMethod: null,
            })
            .where(eq(users.id, existing.userId));
        }
        return (await tx
          .update(nationalIdVerifications)
          .set({
            status: 'rejected',
            decisionMode: 'admin_rejected',
            reviewedById: req.user!.id,
            reviewNote: cleanNote,
            reviewedAt: now,
            completedAt: now,
          })
          .where(eq(nationalIdVerifications.id, verificationId))
          .returning())[0];
      });

      invalidateAuthUserCache(existing.userId);
      broadcastNationalIdVerificationUpdated(existing.userId);
      void recordComplianceAudit({
        req,
        actorUserId: req.user!.id,
        targetUserId: existing.userId,
        category: 'identity_access',
        action: 'national_id_rejected',
        summary: `Rejected ${formatKenyanNationalIdKind(existing.idKind)} verification #${verificationId} for account #${existing.userId}.`,
      });

      const branding = await getBrandingPayload();
      if (targetUser) {
        void sendPushToUsers(
          [targetUser.id],
          {
            title: `${branding.appName}: Identity Verification Update`,
            body: cleanNote
              ? `Your ${formatKenyanNationalIdKind(existing.idKind)} submission was declined: ${cleanNote}`
              : `Your ${formatKenyanNationalIdKind(existing.idKind)} submission could not be approved. Please retake clearer photos in Settings.`,
            url: '/settings',
            tag: `national-id-${targetUser.id}`,
          },
          {skipIfActive: false, alwaysShow: true},
        );
      }
      if (targetUser?.emailNotifications) {
        void sendEmailNotification({
          to: targetUser.email,
          subject: `[${branding.appName}] National ID Verification Update`,
          text: `Hello ${targetUser.name}, your ${formatKenyanNationalIdKind(existing.idKind)} verification could not be approved.${cleanNote ? ` Note: ${cleanNote}` : ''} You can submit a clearer front ID photo and live selfie in Settings.`,
          html: `<p>Hello <strong>${escapeHtml(targetUser.name)}</strong>,</p><p>Your <strong>${escapeHtml(formatKenyanNationalIdKind(existing.idKind))}</strong> verification could not be approved.${cleanNote ? ` Note: <em>${escapeHtml(cleanNote)}</em>` : ''}</p><p>You may retake a clearer front ID photo and live selfie in Settings.</p>`,
        });
      }

      res.json({ok: true, verification: updatedVerification});
    },
  );

  // Admin & authorized Manager: Approve personal data download request (grants a single one-time download)
  app.post(
    '/api/admin/data-export-requests/:id/approve',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const requestId = Number(req.params.id);
      if (!Number.isFinite(requestId)) {
        res.status(400).json({error: 'Invalid data export request ID.'});
        return;
      }

      const existing = (await db
        .select()
        .from(dataExportRequests)
        .where(eq(dataExportRequests.id, requestId)))[0];
      if (!existing) {
        res.status(404).json({error: 'Data export request not found.'});
        return;
      }
      if (existing.status !== 'pending') {
        res.status(400).json({error: 'This data export request has already been reviewed.'});
        return;
      }

      const targetUser = (await db.select().from(users).where(eq(users.id, existing.userId)))[0];
      if (!targetUser) {
        res.status(404).json({error: 'Requester account no longer exists.'});
        return;
      }

      const now = new Date().toISOString();
      const {reviewNote} = (req.body || {}) as {reviewNote?: string};
      const cleanNote = typeof reviewNote === 'string' ? reviewNote.trim().slice(0, 240) : '';

      const updatedRequest = (await db
        .update(dataExportRequests)
        .set({
          status: 'approved',
          reviewedById: req.user!.id,
          reviewNote: cleanNote,
          reviewedAt: now,
        })
        .where(eq(dataExportRequests.id, requestId))
        .returning())[0];

      broadcastDataExportUpdated(existing.userId);
      void recordComplianceAudit({
        req,
        actorUserId: req.user!.id,
        targetUserId: existing.userId,
        category: 'data_export',
        action: 'personal_data_export_approved',
        summary: `Approved one-time personal data download request #${requestId} for account #${existing.userId}.`,
      });

      const branding = await getBrandingPayload();
      void sendPushToUsers(
        [targetUser.id],
        {
          title: `${branding.appName}: Data Download Approved`,
          body: 'Your request to download your personal data has been approved for a single download in Settings.',
          url: '/settings#privacy',
          tag: `data-export-${targetUser.id}`,
        },
        {skipIfActive: false, alwaysShow: true},
      );
      if (targetUser.emailNotifications) {
        void sendEmailNotification({
          to: targetUser.email,
          subject: `[${branding.appName}] Personal Data Download Approved`,
          text: `Hello ${targetUser.name}, your request to download your personal data has been approved.${cleanNote ? ` Note: ${cleanNote}` : ''} Open Account Settings -> Data protection & privacy rights to download your copy once.`,
          html: `<p>Hello <strong>${escapeHtml(targetUser.name)}</strong>,</p><p>Your request to download your personal data has been <strong>approved</strong>.${cleanNote ? ` Note: <em>${escapeHtml(cleanNote)}</em>` : ''}</p><p>Open <strong>Account Settings &rarr; Data protection &amp; privacy rights</strong> to download your archive once.</p>`,
        });
      }

      res.json({ok: true, request: updatedRequest});
    },
  );

  // Admin & authorized Manager: Reject personal data download request
  app.post(
    '/api/admin/data-export-requests/:id/reject',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const requestId = Number(req.params.id);
      if (!Number.isFinite(requestId)) {
        res.status(400).json({error: 'Invalid data export request ID.'});
        return;
      }

      const existing = (await db
        .select()
        .from(dataExportRequests)
        .where(eq(dataExportRequests.id, requestId)))[0];
      if (!existing) {
        res.status(404).json({error: 'Data export request not found.'});
        return;
      }
      if (existing.status !== 'pending') {
        res.status(400).json({error: 'This data export request has already been reviewed.'});
        return;
      }

      const targetUser = (await db.select().from(users).where(eq(users.id, existing.userId)))[0];
      const now = new Date().toISOString();
      const {reviewNote} = (req.body || {}) as {reviewNote?: string};
      const cleanNote = typeof reviewNote === 'string' ? reviewNote.trim().slice(0, 240) : '';

      const updatedRequest = (await db
        .update(dataExportRequests)
        .set({
          status: 'rejected',
          reviewedById: req.user!.id,
          reviewNote: cleanNote,
          reviewedAt: now,
        })
        .where(eq(dataExportRequests.id, requestId))
        .returning())[0];

      broadcastDataExportUpdated(existing.userId);
      void recordComplianceAudit({
        req,
        actorUserId: req.user!.id,
        targetUserId: existing.userId,
        category: 'data_export',
        action: 'personal_data_export_rejected',
        summary: `Declined personal data download request #${requestId} for account #${existing.userId}.`,
      });

      const branding = await getBrandingPayload();
      if (targetUser) {
        void sendPushToUsers(
          [targetUser.id],
          {
            title: `${branding.appName}: Data Download Request Update`,
            body: cleanNote
              ? `Your data download request was declined: ${cleanNote}`
              : 'Your personal data download request was declined by centre administration.',
            url: '/settings#privacy',
            tag: `data-export-${targetUser.id}`,
          },
          {skipIfActive: false, alwaysShow: true},
        );
        if (targetUser.emailNotifications) {
          void sendEmailNotification({
            to: targetUser.email,
            subject: `[${branding.appName}] Personal Data Download Request Update`,
            text: `Hello ${targetUser.name}, your personal data download request was declined.${cleanNote ? ` Note: ${cleanNote}` : ''}`,
            html: `<p>Hello <strong>${escapeHtml(targetUser.name)}</strong>,</p><p>Your personal data download request was declined by centre administration.${cleanNote ? ` Note: <em>${escapeHtml(cleanNote)}</em>` : ''}</p>`,
          });
        }
      }

      res.json({ok: true, request: updatedRequest});
    },
  );

  // Admin & authorized Manager: Revoke an active automated department citizen data access grant
  app.post(
    '/api/admin/department-data-access/:id/revoke',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const requestId = Number(req.params.id);
      if (!Number.isFinite(requestId)) {
        res.status(400).json({error: 'Invalid department access request ID.'});
        return;
      }

      const existing = (await db
        .select()
        .from(departmentDataAccessRequests)
        .where(eq(departmentDataAccessRequests.id, requestId)))[0];
      if (!existing) {
        res.status(404).json({error: 'Department data access record not found.'});
        return;
      }
      if (existing.status !== 'approved' || existing.revokedAt) {
        res.json({ok: true, request: existing});
        return;
      }

      const nowIso = new Date().toISOString();
      const updated = (await db
        .update(departmentDataAccessRequests)
        .set({
          status: 'revoked',
          revokedAt: nowIso,
          revokedById: req.user!.id,
        })
        .where(eq(departmentDataAccessRequests.id, requestId))
        .returning())[0];

      void recordComplianceAudit({
        req,
        actorUserId: req.user!.id,
        targetUserId: existing.citizenId,
        category: 'identity_access',
        action: 'department_data_access_revoked',
        summary: `Admin/Manager ${req.user!.name} revoked department data access grant #${requestId} (${existing.scope}) on account #${existing.citizenId}.`,
      });

      broadcastDepartmentDataAccessUpdated({
        channelId: existing.channelId,
        citizenId: existing.citizenId,
        requestId,
      });

      void sendPushToUsers(
        [existing.citizenId],
        {
          title: 'Department Data Access Revoked',
          body: `An administrator ended a department desk's temporary ${existing.scope.replace(/_/g, ' ')} access on your account.`,
          url: '/settings#privacy',
          tag: `dept-data-revoke-${existing.id}`,
        },
        {skipIfActive: false, alwaysShow: true},
      );

      res.json({ok: true, request: updated});
    },
  );

  // Admin & authorized Manager: Upload a centre landing hero image (drag-and-drop on the public page)
  app.post(
    '/api/admin/centre/hero-image',
    requireAuth,
    requireRight('canManageSettings'),
    logoUpload.single('hero'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!req.file) {
          res.status(400).json({error: 'Please provide an image file to upload.'});
          return;
        }
        const cfg = await getAppConfigMap();
        const previousHeroUrl = cfg.center_hero_image_url || null;
        const newHeroUrl = `/api/logos/${encodeURIComponent(req.file.filename)}`;
        if (previousHeroUrl && previousHeroUrl !== newHeroUrl) {
          deleteOldLogoFile(previousHeroUrl);
        }
        await setAppConfigValue('center_hero_image_url', newHeroUrl);
        res.json({branding: await getBrandingPayload(), heroImageUrl: newHeroUrl});
      } catch (err) {
        if (req.file) {
          deleteOldLogoFile(`/api/logos/${encodeURIComponent(req.file.filename)}`);
        }
        console.error('Failed to upload hero image:', err);
        res.status(500).json({
          error: 'Failed to upload hero image',
        });
      }
    },
  );

  // Admin & authorized Manager: Remove the centre landing hero image
  app.delete(
    '/api/admin/centre/hero-image',
    requireAuth,
    requireRight('canManageSettings'),
    async (_req: AuthenticatedRequest, res: Response) => {
      const cfg = await getAppConfigMap();
      const previousHeroUrl = cfg.center_hero_image_url || null;
      if (previousHeroUrl) {
        deleteOldLogoFile(previousHeroUrl);
        await setAppConfigValue('center_hero_image_url', '');
      }
      res.json({branding: await getBrandingPayload(), heroImageUrl: null});
    },
  );

  // Admin, Authorized Managers & Department Officers: Lookup an existing user by email, phone, or national ID
  app.get('/api/users/lookup', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    if (
      user.role !== 'admin' &&
      user.role !== 'department' &&
      !hasAdminRight(user, 'canManageDepartments') &&
      !hasAdminRight(user, 'canManageUsers')
    ) {
      res.status(403).json({error: 'Only administrators, authorized managers, or department officers can look up accounts.'});
      return;
    }
    const identifier = String(req.query.identifier || '').trim();
    if (!identifier) {
      res.status(400).json({error: 'Enter an email, phone number, or National ID.'});
      return;
    }
    const target = await findUserByIdentifier(identifier);
    if (!target || target.isBlocked) {
      res.status(404).json({error: 'No active account found with that email, phone, or ID.'});
      return;
    }
    if (target.role === 'admin' && user.role !== 'admin') {
      res.status(403).json({error: 'Primary administrator accounts cannot be assigned to a desk.'});
      return;
    }
    const assignedDept = target.departmentId
      ? (await db
          .select({name: departments.name})
          .from(departments)
          .where(eq(departments.id, target.departmentId)))[0]
      : null;
    const showUnmaskedEmail = hasFullCitizenDataAccess(user);
    res.json({
      user: {
        id: target.id,
        name: target.name,
        email: showUnmaskedEmail ? target.email : maskPiiValue(target.email, 'email'),
        phone: maskPiiValue(target.phone, 'phone'),
        nationalId: maskPiiValue(target.nationalId, 'id'),
        role: target.role,
        departmentId: target.departmentId,
        departmentName: assignedDept?.name || null,
      },
    });
  });

  const departmentHintLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 20,
    keyPrefix: 'dept-hint',
    keyGenerator: (req) => String((req as AuthenticatedRequest).user?.id || getClientIp(req)),
  });

  const departmentAssetLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 30,
    keyPrefix: 'dept-asset',
    keyGenerator: (req) => String((req as AuthenticatedRequest).user?.id || getClientIp(req)),
  });

  const requireDepartmentLookupAccess: RequestHandler = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const viewer = await readOptionalAuthUser(req);
      if (viewer) {
        req.user = viewer;
        if (hasAdminRight(viewer, 'canManageDepartments') || viewer.role === 'department') {
          next();
          return;
        }
      }
      const signupPolicy = await getDepartmentSignupPolicy();
      if (signupPolicy.mode === 'disabled') {
        res.status(403).json({error: 'Access denied'});
        return;
      }
      if (signupPolicy.mode === 'restricted' && !viewer) {
        res.status(403).json({error: 'Access denied'});
        return;
      }
      next();
    } catch {
      res.status(403).json({error: 'Access denied'});
    }
  };

  app.post(
    '/api/departments/details-hint',
    requireDepartmentLookupAccess,
    departmentHintLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      if (rawQuery.length < 2 || rawQuery.length > 140) {
        res.json({found: false});
        return;
      }
      try {
        const result = await lookupDepartmentProfile(rawQuery);
        res.json(result);
      } catch {
        res.json({found: false});
      }
    },
  );

  app.get(
    '/api/departments/details-asset',
    requireDepartmentLookupAccess,
    departmentAssetLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
      if (!rawUrl || rawUrl.length > 600) {
        res.status(404).end();
        return;
      }
      try {
        const asset = await fetchSafeLogoAsset(rawUrl);
        if (!asset) {
          res.status(404).end();
          return;
        }
        res.setHeader('Content-Type', asset.contentType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, max-age=3600');
        res.setHeader('Content-Length', String(asset.bytes.length));
        res.end(asset.bytes);
      } catch {
        res.status(404).end();
      }
    },
  );

  // Admin & authorized Manager: Create department channel (with optional logo upload & attached officer)
  app.post(
    '/api/admin/departments',
    requireAuth,
    requireRight('canManageDepartments'),
    logoUpload.single('logo'),
    async (req: AuthenticatedRequest, res: Response) => {
      const cleanupLogo = () => {
        if (req.file) {
          deleteOldLogoFile(`/api/logos/${encodeURIComponent(req.file.filename)}`);
        }
      };

      try {
        const body = req.body as {
          name?: string;
          shortCode?: string;
          description?: string;
          rules?: string;
          companyEmail?: string;
          companyPhone?: string;
          officeLocation?: string;
          counterNumber?: string;
          floorWing?: string;
          serviceHours?: string;
          servicesOffered?: string;
          accentColor?: string;
          requiresFaceVerification?: boolean | string;
          managerMode?: string;
          managerUserId?: string;
          managerIdentifier?: string;
          managerName?: string;
          managerEmail?: string;
          managerPhone?: string;
          managerNationalId?: string;
          managerPassword?: string;
        };

        const cleanName = (body.name || '').trim().slice(0, 120);
        const cleanCode =
          (body.shortCode || '')
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9-]/g, '')
            .slice(0, 6) || deriveDepartmentShortCode(cleanName);
        const cleanDesc = (body.description || '').trim().slice(0, 600);
        const cleanRules = (body.rules || '').replace(/\r\n/g, '\n').trim().slice(0, 6000);
        if (!cleanName || !cleanCode || !cleanDesc) {
          cleanupLogo();
          res.status(400).json({error: 'Department name, short code, and description are required.'});
          return;
        }
        if (cleanCode === 'GEN') {
          cleanupLogo();
          res.status(400).json({error: 'Short code GEN is reserved for the #general lobby.'});
          return;
        }

        const adminDeptCheck = validateCleanFields([
          {label: 'Department name', value: cleanName},
          {label: 'Short code', value: cleanCode},
          {label: 'Description', value: cleanDesc},
          {label: 'Room rules', value: cleanRules},
          {label: 'Services offered', value: body.servicesOffered},
          {label: 'Manager name', value: body.managerName, isPersonName: true},
        ]);
        if (!adminDeptCheck.allowed) {
          cleanupLogo();
          res.status(400).json({error: adminDeptCheck.reason});
          return;
        }

        const slug = cleanName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '');
        if (!slug || slug === 'general') {
          cleanupLogo();
          res.status(400).json({error: 'Choose a valid, unique department name.'});
          return;
        }

        const existing = await getDepartmentBySlug(slug);
        if (existing) {
          cleanupLogo();
          res.status(409).json({
            error: `A department room named "${existing.name}" already uses "${slug}". Choose a different name.`,
          });
          return;
        }

        const cleanCompanyEmail = (body.companyEmail || '').trim().toLowerCase();
        if (cleanCompanyEmail && (!cleanCompanyEmail.includes('@') || cleanCompanyEmail.length > 160)) {
          cleanupLogo();
          res.status(400).json({error: 'Enter a valid official department email address.'});
          return;
        }

        const rawCompanyPhone = (body.companyPhone || '').trim();
        let normalizedCompanyPhone: string | null = null;
        if (rawCompanyPhone) {
          const phoneCheck = validateKenyanSupportPhone(rawCompanyPhone);
          if (!phoneCheck.valid) {
            cleanupLogo();
            res.status(400).json({error: phoneCheck.error});
            return;
          }
          normalizedCompanyPhone = phoneCheck.normalized;
        }

        const accentColor =
          body.accentColor && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)
            ? body.accentColor
            : '#059669';

        const managerMode =
          body.managerMode === 'existing' || body.managerMode === 'new' ? body.managerMode : null;
        if (!managerMode) {
          cleanupLogo();
          res.status(400).json({
            error:
              'Every department desk must be linked to a registered manager account (existing user or new officer).',
          });
          return;
        }

        let existingManagerRow: typeof users.$inferSelect | null = null;
        let newManagerValues: {
          name: string;
          email: string;
          phone: string;
          nationalId: string;
          passwordHash: string;
        } | null = null;

        if (managerMode === 'existing') {
          const rawUserId = Number(body.managerUserId);
          const ident = (body.managerIdentifier || '').trim();
          let matched: typeof users.$inferSelect | null = null;
          if (Number.isInteger(rawUserId) && rawUserId > 0) {
            matched = (await db.select().from(users).where(eq(users.id, rawUserId)))[0] ?? null;
          }
          if (!matched && ident) {
            matched = await findUserByIdentifier(ident);
          }
          if (!matched && !ident && !(Number.isInteger(rawUserId) && rawUserId > 0)) {
            cleanupLogo();
            res.status(400).json({error: 'Select an existing user or enter their email, phone, or ID.'});
            return;
          }
          if (!matched || matched.isBlocked) {
            cleanupLogo();
            res.status(404).json({error: 'No active user account matches that selection.'});
            return;
          }
          if (matched.role === 'admin') {
            cleanupLogo();
            res.status(400).json({error: 'Primary administrator accounts cannot be reassigned as desk officers.'});
            return;
          }
          existingManagerRow = matched;
        } else if (managerMode === 'new') {
          const mName = (body.managerName || '').trim().slice(0, 80);
          const mEmail = (body.managerEmail || '').trim().toLowerCase();
          const rawMPhone = (body.managerPhone || '').trim();
          const mId = (body.managerNationalId || '').trim().slice(0, 40);
          const mPass = body.managerPassword || '';

          if (!mName || !mEmail.includes('@') || !rawMPhone || !mId || !mPass) {
            cleanupLogo();
            res.status(400).json({
              error: 'Desk manager name, email, phone, National ID, and password are required.',
            });
            return;
          }
          const mPhoneCheck = validateKenyanPhone(rawMPhone);
          if (!mPhoneCheck.valid) {
            cleanupLogo();
            res.status(400).json({error: `Manager phone: ${mPhoneCheck.error}`});
            return;
          }
          const strength = evaluatePasswordStrength(mPass);
          if (!strength.valid) {
            cleanupLogo();
            res.status(400).json({error: strength.error});
            return;
          }
          const dup = await findDuplicateUser(mEmail, mPhoneCheck.normalized, mId);
          if (dup) {
            cleanupLogo();
            res.status(409).json({error: `An account with this ${dup} already exists.`});
            return;
          }
          newManagerValues = {
            name: mName,
            email: mEmail,
            phone: mPhoneCheck.normalized,
            nationalId: mId,
            passwordHash: await hashPassword(mPass),
          };
        }

        const branding = await getBrandingPayload();
        const resolvedOfficeLocation =
          branding.centerLocation.trim() || (body.officeLocation || '').trim().slice(0, 160) || null;
        const resolvedServiceHours =
          (body.serviceHours || '').trim().slice(0, 120) || branding.serviceHours || '';
        const logoUrl = req.file ? `/api/logos/${encodeURIComponent(req.file.filename)}` : null;
        const now = new Date().toISOString();

        const {createdDept, createdUser} = await runTransaction(async (tx) => {
          const deptRow = (await tx
            .insert(departments)
            .values({
              slug,
              name: cleanName,
              shortCode: cleanCode,
              description: cleanDesc,
              rules: cleanRules,
              companyEmail: cleanCompanyEmail || null,
              companyPhone: normalizedCompanyPhone,
              registrationNumber: null,
              officeLocation: resolvedOfficeLocation,
              counterNumber: (body.counterNumber || '').trim().slice(0, 80),
              floorWing: (body.floorWing || '').trim().slice(0, 80),
              serviceHours: resolvedServiceHours,
              servicesOffered: (body.servicesOffered || '').trim().slice(0, 1200),
              logoUrl,
              iconName: 'building',
              accentColor,
              isGeneral: false,
              isApproved: true,
              isBlocked: false,
              requiresFaceVerification:
                body.requiresFaceVerification === true ||
                body.requiresFaceVerification === 'true' ||
                body.requiresFaceVerification === '1',
              createdAt: now,
            })
            .returning())[0];

          let insertedOfficer: typeof users.$inferSelect | null = null;
          if (existingManagerRow) {
            (await tx.update(users)
              .set({
                role: 'department',
                departmentId: deptRow.id,
                avatarColor: accentColor,
              })
              .where(eq(users.id, existingManagerRow.id)));
          } else if (newManagerValues) {
            insertedOfficer = (await tx
              .insert(users)
              .values({
                name: newManagerValues.name,
                email: newManagerValues.email,
                recoveryEmail: newManagerValues.email,
                phone: newManagerValues.phone,
                nationalId: newManagerValues.nationalId,
                location: resolvedOfficeLocation || '',
                passwordHash: newManagerValues.passwordHash,
                role: 'department',
                departmentId: deptRow.id,
                avatarColor: accentColor,
                emailVerified: true,
                emailNotifications: true,
                pushNotifications: true,
                createdAt: now,
              })
              .returning())[0];
          }

          return {createdDept: deptRow, createdUser: insertedOfficer};
        });

        let recoveryCodes: string[] | undefined;
        if (createdUser) {
          recoveryCodes = await generateRecoveryCodesForUser(createdUser.id, 6);
          void sendEmailNotification({
            to: createdUser.email,
            subject: `[${branding.appName}] Assigned as Desk Officer: ${createdDept.name}`,
            text: `Hello ${createdUser.name}, an administrator created the ${createdDept.name} (${createdDept.shortCode}) desk and assigned you as its officer on ${branding.appName}.`,
            html: `<p>Hello <strong>${escapeHtml(createdUser.name)}</strong>,</p><p>An administrator created the <strong>${escapeHtml(createdDept.name)} (${escapeHtml(createdDept.shortCode)})</strong> desk and assigned you as its department officer on <strong>${escapeHtml(branding.appName)}</strong>.</p>`,
          });
        } else if (existingManagerRow) {
          void sendPushToUsers([existingManagerRow.id], {
            title: `Assigned to ${createdDept.name}`,
            body: `An administrator assigned you as desk officer for ${createdDept.name} (${createdDept.shortCode}).`,
            url: `/channels/${createdDept.slug}`,
            channelSlug: createdDept.slug,
          });
          void sendEmailNotification({
            to: existingManagerRow.email,
            subject: `[${branding.appName}] Assigned to Department Desk: ${createdDept.name}`,
            text: `Hello ${existingManagerRow.name}, an administrator assigned your account to manage ${createdDept.name} (${createdDept.shortCode}) on ${branding.appName}.`,
            html: `<p>Hello <strong>${escapeHtml(existingManagerRow.name)}</strong>,</p><p>An administrator assigned your account as desk officer for <strong>${escapeHtml(createdDept.name)} (${escapeHtml(createdDept.shortCode)})</strong> on <strong>${escapeHtml(branding.appName)}</strong>.</p>`,
          });
        }

        broadcastDepartmentUpdated(createdDept.id);
        res.status(201).json({
          department: createdDept,
          ...(recoveryCodes ? {recoveryCodes} : {}),
        });
      } catch (err) {
        cleanupLogo();
        const message = err instanceof Error ? err.message : '';
        if (/UNIQUE constraint failed/i.test(message)) {
          res.status(409).json({
            error: 'A department or officer account with those unique details already exists.',
          });
          return;
        }
        console.error('Failed to create department:', err);
        res.status(500).json({error: 'Failed to create department'});
      }
    },
  );

  // Admin & authorized Manager: Approve a pending self-registered department desk
  app.post(
    '/api/admin/departments/:id/approve',
    requireAuth,
    requireRight('canManageDepartments'),
    async (req: AuthenticatedRequest, res: Response) => {
      const deptId = Number(req.params.id);
      if (!Number.isFinite(deptId)) {
        res.status(400).json({error: 'Invalid department ID'});
        return;
      }
      const dept = (await db.select().from(departments).where(eq(departments.id, deptId)))[0];
      if (!dept || dept.isGeneral) {
        res.status(404).json({error: 'Department not found'});
        return;
      }

      const updated = (await db
        .update(departments)
        .set({isApproved: true})
        .where(eq(departments.id, deptId))
        .returning())[0];

      (await db.update(users)
        .set({pendingRestoreRole: null})
        .where(and(eq(users.departmentId, deptId), eq(users.role, 'department'))));

      const assignedOfficers = (await db
        .select()
        .from(users)
        .where(and(eq(users.departmentId, deptId), eq(users.role, 'department'))));

      const branding = await getBrandingPayload();
      const notifiedEmails = new Set<string>();
      for (const officer of assignedOfficers) {
        notifiedEmails.add(officer.email);
        void sendEmailNotification({
          to: officer.email,
          subject: `[${branding.appName}] Department Desk Approved: ${dept.name}`,
          text: `Hello ${officer.name}, your department desk ${dept.name} (${dept.shortCode}) has been approved by ${req.user!.name} and is now active on ${branding.appName}. You may now sign in.`,
          html: `<p>Hello <strong>${escapeHtml(officer.name)}</strong>,</p><p>Your department desk <strong>${escapeHtml(dept.name)} (${escapeHtml(dept.shortCode)})</strong> has been approved and is now active on <strong>${escapeHtml(branding.appName)}</strong>. You can now sign in to your desk workspace.</p>`,
        });
      }
      if (dept.companyEmail && !notifiedEmails.has(dept.companyEmail)) {
        void sendEmailNotification({
          to: dept.companyEmail,
          subject: `[${branding.appName}] Department Desk Approved: ${dept.name}`,
          text: `Your department desk ${dept.name} (${dept.shortCode}) has been approved and is now active on ${branding.appName}.`,
          html: `<p>Your department desk <strong>${escapeHtml(dept.name)} (${escapeHtml(dept.shortCode)})</strong> has been approved and is now active on <strong>${escapeHtml(branding.appName)}</strong>.</p>`,
        });
      }

      invalidateDeptApprovalCache(deptId);
      for (const officer of assignedOfficers) {
        invalidateAuthUserCache(officer.id);
      }
      if (assignedOfficers.length > 0) {
        void sendPushToUsers(
          assignedOfficers.map((o) => o.id),
          {
            title: `Department Desk Approved: ${dept.shortCode}`,
            body: `${dept.name} was approved by ${req.user!.name} and is now live.`,
            url: `/channels/${dept.slug}`,
            channelSlug: dept.slug,
            tag: `dept-approve-${dept.id}`,
          },
          {skipIfActive: false, alwaysShow: true},
        );
      }
      broadcastDepartmentUpdated(deptId);
      res.json({ok: true, department: updated});
    },
  );

  // Admin & authorized Manager: Deny and remove a pending self-registered department desk
  app.post(
    '/api/admin/departments/:id/deny',
    requireAuth,
    requireRight('canManageDepartments'),
    async (req: AuthenticatedRequest, res: Response) => {
      const deptId = Number(req.params.id);
      if (!Number.isFinite(deptId)) {
        res.status(400).json({error: 'Invalid department ID'});
        return;
      }
      const dept = (await db.select().from(departments).where(eq(departments.id, deptId)))[0];
      if (!dept || dept.isGeneral) {
        res.status(404).json({error: 'Department not found'});
        return;
      }
      if (dept.isApproved) {
        res.status(400).json({
          error:
            'Active approved departments cannot be denied here. Use Remove as primary administrator instead.',
        });
        return;
      }

      disconnectDepartmentSockets(deptId, 'Department registration denied');

      const pendingOfficers = (await db
        .select()
        .from(users)
        .where(and(eq(users.departmentId, deptId), eq(users.role, 'department'))));

      const branding = await getBrandingPayload();
      for (const officer of pendingOfficers) {
        if (officer.pendingRestoreRole === 'citizen' || officer.pendingRestoreRole === 'manager') {
          (await db.update(users)
            .set({
              role: officer.pendingRestoreRole,
              departmentId: null,
              pendingRestoreRole: null,
            })
            .where(eq(users.id, officer.id)));
          invalidateAuthUserCache(officer.id);
          disconnectUserSockets(officer.id, 'Pending department registration declined');
          void sendPushToUsers(
            [officer.id],
            {
              title: `Department Desk Declined: ${dept.shortCode}`,
              body: `Your registration for ${dept.name} was declined. Your previous ${officer.pendingRestoreRole} account remains active.`,
              url: '/channels/general',
              tag: `dept-deny-${dept.id}-${officer.id}`,
            },
            {skipIfActive: false, alwaysShow: true},
          );
          void sendEmailNotification({
            to: officer.email,
            subject: `[${branding.appName}] Department Desk Registration Declined: ${dept.name}`,
            text: `Hello ${officer.name}, your registration for ${dept.name} (${dept.shortCode}) was declined by centre administration. Your previous ${officer.pendingRestoreRole} account remains active.`,
            html: `<p>Hello <strong>${escapeHtml(officer.name)}</strong>,</p><p>Your registration for <strong>${escapeHtml(dept.name)} (${escapeHtml(dept.shortCode)})</strong> was not approved by centre administration. Your previous account access remains active.</p>`,
          });
        } else {
          void sendEmailNotification({
            to: officer.email,
            subject: `[${branding.appName}] Department Desk Registration Declined: ${dept.name}`,
            text: `Hello ${officer.name}, your registration for ${dept.name} (${dept.shortCode}) was declined by centre administration and the pending desk has been removed.`,
            html: `<p>Hello <strong>${escapeHtml(officer.name)}</strong>,</p><p>Your registration for <strong>${escapeHtml(dept.name)} (${escapeHtml(dept.shortCode)})</strong> was not approved by centre administration and the pending desk record has been removed.</p>`,
          });
          deleteOldAvatarFile(officer.avatarUrl);
          await cleanupUserFaceFiles(officer.id, officer.faceReferenceUrl);
          await cleanupUserIdDocFiles(officer.id);
          (await db.delete(users).where(eq(users.id, officer.id)));
        }
      }

      deleteOldLogoFile(dept.logoUrl);
      (await db.delete(departments).where(eq(departments.id, deptId)));
      broadcastDepartmentUpdated(deptId);
      res.json({ok: true});
    },
  );

  // Admin & authorized Manager: Block or unblock a department room
  app.patch(
    '/api/admin/departments/:id',
    requireAuth,
    requireRight('canManageDepartments'),
    async (req: AuthenticatedRequest, res: Response) => {
      const deptId = Number(req.params.id);
      if (!Number.isFinite(deptId)) {
        res.status(400).json({error: 'Invalid department ID'});
        return;
      }
      const dept = (await db.select().from(departments).where(eq(departments.id, deptId)))[0];
      if (!dept) {
        res.status(404).json({error: 'Department not found'});
        return;
      }
      if (dept.isGeneral) {
        res.status(400).json({error: 'The #general public reception room cannot be blocked.'});
        return;
      }

      const deptUpdates: Partial<typeof departments.$inferInsert> = {};
      if (typeof req.body?.isBlocked === 'boolean') {
        deptUpdates.isBlocked = req.body.isBlocked;
      }
      if (typeof req.body?.requiresFaceVerification === 'boolean') {
        deptUpdates.requiresFaceVerification = req.body.requiresFaceVerification;
      }
      if (Object.keys(deptUpdates).length === 0) {
        res.status(400).json({error: 'Specify a valid department setting update.'});
        return;
      }

      const updated = (await db
        .update(departments)
        .set(deptUpdates)
        .where(eq(departments.id, deptId))
        .returning())[0];

      if (
        typeof req.body?.isBlocked === 'boolean' &&
        req.body.isBlocked !== Boolean(dept.isBlocked)
      ) {
        void getDepartmentOfficerIds(deptId, req.user!.id)
          .then((officerIds) => {
            if (officerIds.length === 0) return;
            return sendPushToUsers(
              officerIds,
              {
                title: updated.isBlocked
                  ? `Desk Paused: ${dept.shortCode}`
                  : `Desk Restored: ${dept.shortCode}`,
                body: updated.isBlocked
                  ? `${dept.name} was paused by ${req.user!.name}.`
                  : `${dept.name} is active again for citizen inquiries.`,
                url: `/channels/${dept.slug}`,
                channelSlug: dept.slug,
                tag: `dept-status-${dept.id}`,
              },
              {skipIfActive: false, alwaysShow: true},
            );
          })
          .catch(() => {});
      }

      broadcastDepartmentUpdated(deptId);
      res.json({
        department: {
          ...updated,
          requiresFaceVerification: Boolean(updated.requiresFaceVerification),
        },
      });
    },
  );

  // Admin & authorized Manager: Remove (delete) a department room and demote its managing officers to citizens
  app.delete(
    '/api/admin/departments/:id',
    requireAuth,
    requireRight('canManageDepartments'),
    async (req: AuthenticatedRequest, res: Response) => {
      const deptId = Number(req.params.id);
      if (!Number.isFinite(deptId)) {
        res.status(400).json({error: 'Invalid department ID'});
        return;
      }
      const dept = (await db.select().from(departments).where(eq(departments.id, deptId)))[0];
      if (!dept) {
        res.status(404).json({error: 'Department not found'});
        return;
      }
      if (dept.isGeneral) {
        res.status(400).json({error: 'Cannot remove the #general public reception room.'});
        return;
      }

      disconnectDepartmentSockets(
        deptId,
        'Department removed — managing officer accounts have been moved to citizen access',
      );

      const deptMsgs = await db
        .select({id: messages.id})
        .from(messages)
        .where(eq(messages.channelId, deptId));
      for (const m of deptMsgs) {
        await unlinkMediaForMessage(m.id);
      }

      const demotedOfficers = await runTransaction(async (tx) => {
        const officers = await tx
          .update(users)
          .set({
            role: 'citizen',
            departmentId: null,
            pendingRestoreRole: null,
            permissions: '{}',
          })
          .where(and(eq(users.departmentId, deptId), eq(users.role, 'department')))
          .returning({
            id: users.id,
            name: users.name,
            email: users.email,
            emailNotifications: users.emailNotifications,
          });

        await tx
          .update(users)
          .set({
            departmentId: null,
            pendingRestoreRole: null,
          })
          .where(eq(users.departmentId, deptId));

        await tx.delete(departments).where(eq(departments.id, deptId));
        return officers;
      });

      invalidateDeptApprovalCache(deptId);
      deleteOldLogoFile(dept.logoUrl);

      for (const officer of demotedOfficers) {
        invalidateAuthUserCache(officer.id);
        disconnectUserSockets(
          officer.id,
          `Department ${dept.name} was deleted. Your account is now a citizen account.`,
        );
      }

      await recordComplianceAudit({
        req,
        actorUserId: req.user!.id,
        category: 'governance',
        action: 'department_deleted',
        summary: `${req.user!.name} deleted department "${dept.name}" (${dept.shortCode}) and automatically demoted ${demotedOfficers.length} managing officer account(s) to citizen.`,
      });

      for (const officer of demotedOfficers) {
        await recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId: officer.id,
          category: 'governance',
          action: 'department_officer_demoted',
          summary: `${officer.name} (${officer.email}) was automatically demoted from department officer to citizen after "${dept.name}" (${dept.shortCode}) was deleted.`,
        });
      }

      if (demotedOfficers.length > 0) {
        const branding = await getBrandingPayload();
        void (async () => {
          await sendPushToUsers(
            demotedOfficers.map((o) => o.id),
            {
              title: `${dept.name} removed`,
              body: 'The department was deleted. Your account has been converted to a citizen account.',
              url: '/channels/general',
              tag: `dept-delete-${dept.id}`,
            },
            {skipIfActive: false, alwaysShow: true},
          );
          for (const officer of demotedOfficers) {
            if (officer.emailNotifications && officer.email) {
              await sendEmailNotification({
                to: officer.email,
                subject: `[${branding.appName}] Department Removed: Account Converted to Citizen`,
                text: `Hello ${officer.name},\n\nThe department "${dept.name}" (${dept.shortCode}) has been deleted by centre administration. Your managing officer account has been automatically converted to a standard citizen account on ${branding.appName}.`,
                html: `<p>Hello <strong>${escapeHtml(officer.name)}</strong>,</p><p>The department <strong>${escapeHtml(dept.name)} (${escapeHtml(dept.shortCode)})</strong> has been deleted by centre administration. Your managing officer account has been automatically converted to a standard citizen account on <strong>${escapeHtml(branding.appName)}</strong>.</p>`,
              });
            }
          }
        })();
      }

      broadcastDepartmentUpdated(deptId);
      res.json({
        ok: true,
        demotedCount: demotedOfficers.length,
        demotedUserIds: demotedOfficers.map((o) => o.id),
      });
    },
  );

  // Admin & authorized Manager: Create user / department officer / centre manager / admin
  app.post(
    '/api/admin/users',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const actor = req.user!;
        const {
          name,
          email,
          phone,
          nationalId,
          location,
          password,
          passcode,
          role,
          departmentId,
          permissions,
        } = req.body as {
          name?: string;
          email?: string;
          phone?: string;
          nationalId?: string;
          location?: string;
          password?: string;
          passcode?: string;
          role?: UserRole;
          departmentId?: number | null;
          permissions?: Partial<ManagerPermissions>;
        };

        const cleanName = (name || '').trim().slice(0, 80);
        const cleanEmail = (email || '').trim().toLowerCase();
        const rawPhone = (phone || '').trim();
        const cleanNationalId = (nationalId || '').trim().slice(0, 40);
        const cleanLocation = (location || '').trim().slice(0, 80);
        const cleanPasscode = typeof passcode === 'string' ? passcode.trim() : '';

        if (cleanPasscode && (cleanPasscode.length < 4 || cleanPasscode.length > 12)) {
          res.status(400).json({
            error: 'Quick-login passcode must be between 4 and 12 characters or digits.',
          });
          return;
        }

        let cleanPhone = '';
        if (rawPhone) {
          const phoneCheck = validateKenyanPhone(rawPhone);
          if (!phoneCheck.valid) {
            res.status(400).json({error: phoneCheck.error});
            return;
          }
          cleanPhone = phoneCheck.normalized;
        }

        const validRole: UserRole =
          role === 'admin' || role === 'manager' || role === 'department' || role === 'citizen'
            ? role
            : 'citizen';

        if ((validRole === 'admin' || validRole === 'manager' || permissions !== undefined) && actor.role !== 'admin') {
          res.status(403).json({
            error: 'Only administrators can create administrator or centre manager accounts.',
          });
          return;
        }

        if (!cleanName || !cleanEmail.includes('@') || !cleanNationalId || !password) {
          res.status(400).json({error: 'Valid name, email, National ID, and strong password are required.'});
          return;
        }

        const adminCreateUserCheck = validateCleanFields([
          {label: 'Full name', value: cleanName, isPersonName: true},
          {label: 'Residency location', value: cleanLocation},
        ]);
        if (!adminCreateUserCheck.allowed) {
          res.status(400).json({error: adminCreateUserCheck.reason});
          return;
        }

        const idCheck = validateKenyanNationalId(cleanNationalId);
        if (!idCheck.valid) {
          res.status(400).json({error: idCheck.error});
          return;
        }
        const normalizedNationalId = idCheck.normalized;

        const strength = evaluatePasswordStrength(password);
        if (!strength.valid) {
          res.status(400).json({error: strength.error});
          return;
        }

        let resolvedDeptId: number | null = null;
        if (validRole === 'department') {
          const parsedDeptId = Number(departmentId);
          if (!Number.isInteger(parsedDeptId) || parsedDeptId <= 0) {
            res.status(400).json({error: 'Department officers must be assigned to a department.'});
            return;
          }
          const deptRow = (await db
            .select({id: departments.id, isGeneral: departments.isGeneral, roomType: departments.roomType})
            .from(departments)
            .where(eq(departments.id, parsedDeptId)))[0];
          if (!deptRow || deptRow.isGeneral || getDeptRoomType(deptRow) !== 'department') {
            res.status(400).json({error: 'Select a valid service department for this officer.'});
            return;
          }
          resolvedDeptId = deptRow.id;
        }

        const duplicate = await findDuplicateUser(cleanEmail, cleanPhone, normalizedNationalId);
        if (duplicate) {
          res.status(409).json({error: `An account with this ${duplicate} already exists.`});
          return;
        }

        const branding = await getBrandingPayload();
        const resolvedUserLocation =
          cleanLocation || (validRole !== 'citizen' ? branding.centerLocation.trim() : '');
        const serializedPermissions =
          validRole === 'manager' ? serializePermissions(permissions) : '{}';
        const passwordHash = await hashPassword(password);
        const passcodeHash = cleanPasscode ? await hashPassword(cleanPasscode) : null;
        const created = (await db
          .insert(users)
          .values({
            name: cleanName,
            email: cleanEmail,
            recoveryEmail: cleanEmail,
            phone: cleanPhone,
            nationalId: normalizedNationalId,
            nationalIdKind: idCheck.kind ?? '',
            location: resolvedUserLocation,
            passwordHash,
            passcodeHash,
            role: validRole,
            departmentId: resolvedDeptId,
            permissions: serializedPermissions,
            avatarColor: pickAvatarColor(cleanEmail),
            emailVerified: true,
            emailNotifications: true,
            pushNotifications: true,
            isBlocked: false,
            createdAt: new Date().toISOString(),
          })
          .returning())[0];

        const roleDescription =
          validRole === 'admin'
            ? 'administrator'
            : validRole === 'manager'
              ? 'centre manager'
              : validRole === 'department'
                ? 'department officer'
                : 'citizen';
        void sendEmailNotification({
          to: created.email,
          subject: `Your ${branding.appName} Account Credentials`,
          text: `Hello ${created.name}, an administrator created your ${roleDescription} account on ${branding.appName}.`,
          html: `<p>Hello <strong>${escapeHtml(created.name)}</strong>,</p><p>An administrator created your <strong>${escapeHtml(roleDescription)}</strong> account on ${escapeHtml(branding.appName)}.</p>`,
        });

        broadcastAdminAttentionUpdated('user_created');
        res.status(201).json({user: await serializeUser(created)});
      } catch (err) {
        console.error('Failed to create user:', err);
        res.status(500).json({
          error: 'Failed to create user',
        });
      }
    },
  );

  // Admin & authorized Manager: Update user rights, role, profile details, security credentials, or block status
  app.patch(
    '/api/admin/users/:id',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const actor = req.user!;
        const targetId = Number(req.params.id);
        if (!Number.isFinite(targetId)) {
          res.status(400).json({error: 'Invalid user ID'});
          return;
        }

        const target = (await db.select().from(users).where(eq(users.id, targetId)))[0];
        if (!target) {
          res.status(404).json({error: 'User not found'});
          return;
        }

        const primaryAdminId = await getPrimaryAdminId();
        if (primaryAdminId !== null && target.id === primaryAdminId) {
          res.status(403).json({
            error: 'The primary centre administrator account cannot be modified or blocked.',
          });
          return;
        }

        const {
          name,
          email,
          phone,
          nationalId,
          location,
          role,
          departmentId,
          permissions,
          isBlocked,
          password,
          passcode,
          clearPasscode,
          revokeSessions,
          unlockAccount,
        } = req.body as {
          name?: string;
          email?: string;
          phone?: string;
          nationalId?: string;
          location?: string;
          role?: UserRole;
          departmentId?: number | null;
          permissions?: Partial<ManagerPermissions>;
          isBlocked?: boolean;
          password?: string;
          passcode?: string;
          clearPasscode?: boolean;
          revokeSessions?: boolean;
          unlockAccount?: boolean;
        };

        if (actor.role !== 'admin') {
          if (target.role === 'admin' || target.role === 'manager') {
            res.status(403).json({
              error: 'Only administrators can modify administrator or centre manager accounts.',
            });
            return;
          }
          if (role === 'admin' || role === 'manager' || permissions !== undefined) {
            res.status(403).json({
              error: 'Only administrators can assign manager/administrator roles or configure manager rights.',
            });
            return;
          }
        }

        const nextRole: UserRole =
          role === 'admin' || role === 'manager' || role === 'department' || role === 'citizen'
            ? role
            : target.role;

        if (target.id === actor.id && (nextRole !== 'admin' || isBlocked === true)) {
          res.status(400).json({
            error: 'You cannot demote or block your own administrator account.',
          });
          return;
        }

        const updates: Partial<typeof users.$inferInsert> = {};

        if (typeof name === 'string') {
          const cleanName = name.trim().slice(0, 80);
          if (!cleanName) {
            res.status(400).json({error: 'Full name cannot be empty.'});
            return;
          }
          const nameCheck = checkTextAppropriateness(cleanName, {
            fieldLabel: 'Full name',
            isPersonName: true,
          });
          if (!nameCheck.allowed) {
            res.status(400).json({error: nameCheck.reason});
            return;
          }
          updates.name = cleanName;
        }
        if (typeof location === 'string' && location.trim()) {
          const locCheck = checkTextAppropriateness(location.trim(), {
            fieldLabel: 'Residency location',
          });
          if (!locCheck.allowed) {
            res.status(400).json({error: locCheck.reason});
            return;
          }
        }

        let checkEmail = '';
        if (typeof email === 'string') {
          const cleanEmail = email.trim().toLowerCase();
          if (!cleanEmail || !cleanEmail.includes('@') || cleanEmail.length > 160) {
            res.status(400).json({error: 'Enter a valid email address.'});
            return;
          }
          if (cleanEmail !== target.email) {
            checkEmail = cleanEmail;
            updates.email = cleanEmail;
          }
        }

        let checkPhone = '';
        if (typeof phone === 'string') {
          const rawPhone = phone.trim();
          if (rawPhone) {
            const phoneCheck = validateKenyanPhone(rawPhone);
            if (!phoneCheck.valid) {
              res.status(400).json({error: phoneCheck.error});
              return;
            }
            if (phoneCheck.normalized !== target.phone) {
              checkPhone = phoneCheck.normalized;
              updates.phone = phoneCheck.normalized;
            }
          } else if (target.phone !== '') {
            updates.phone = '';
          }
        }

        let checkNationalId = '';
        let nationalIdChanged = false;
        if (typeof nationalId === 'string') {
          const rawNextId = nationalId.trim().slice(0, 40);
          if (rawNextId) {
            const idCheck = validateKenyanNationalId(rawNextId);
            if (!idCheck.valid) {
              res.status(400).json({error: idCheck.error});
              return;
            }
            if (idCheck.normalized !== target.nationalId) {
              checkNationalId = idCheck.normalized;
              updates.nationalId = idCheck.normalized;
              updates.nationalIdKind = idCheck.kind ?? '';
              updates.nationalIdStatus = 'unverified';
              updates.nationalIdVerifiedAt = null;
              updates.nationalIdVerifiedMethod = null;
              updates.nationalIdCardUrl = null;
              nationalIdChanged = true;
            }
          } else if (target.nationalId !== '') {
            updates.nationalId = '';
            updates.nationalIdKind = '';
            updates.nationalIdStatus = 'unverified';
            updates.nationalIdVerifiedAt = null;
            updates.nationalIdVerifiedMethod = null;
            updates.nationalIdCardUrl = null;
            nationalIdChanged = true;
          }
        }

        if (checkEmail || checkPhone || checkNationalId) {
          const dup = await findDuplicateUser(checkEmail, checkPhone, checkNationalId, targetId);
          if (dup) {
            res.status(409).json({error: `An account with this ${dup} already exists.`});
            return;
          }
        }

        if (typeof location === 'string') {
          updates.location = location.trim().slice(0, 80);
        }

        let resolvedDeptId: number | null = null;
        if (nextRole === 'department') {
          const rawDeptId =
            departmentId !== undefined ? Number(departmentId) : Number(target.departmentId);
          if (!Number.isInteger(rawDeptId) || rawDeptId <= 0) {
            res.status(400).json({error: 'Select a department when assigning Department Officer role.'});
            return;
          }
          const deptRow = (await db
            .select({id: departments.id, isGeneral: departments.isGeneral, roomType: departments.roomType})
            .from(departments)
            .where(eq(departments.id, rawDeptId)))[0];
          if (!deptRow || deptRow.isGeneral || getDeptRoomType(deptRow) !== 'department') {
            res.status(400).json({error: 'Select a valid service department for this officer.'});
            return;
          }
          resolvedDeptId = deptRow.id;
        }

        updates.role = nextRole;
        updates.departmentId = resolvedDeptId;
        if (nextRole === 'manager') {
          updates.permissions = serializePermissions(
            permissions !== undefined ? permissions : parsePermissions(target.permissions),
          );
        } else {
          updates.permissions = '{}';
        }

        const nextBlocked = typeof isBlocked === 'boolean' ? isBlocked : Boolean(target.isBlocked);
        updates.isBlocked = nextBlocked;

        let shouldForceSessionReset = Boolean(revokeSessions) || nextBlocked;
        if (typeof password === 'string' && password.length > 0) {
          const strength = evaluatePasswordStrength(password);
          if (!strength.valid) {
            res.status(400).json({error: strength.error});
            return;
          }
          updates.passwordHash = await hashPassword(password);
          shouldForceSessionReset = true;
        }

        if (clearPasscode === true) {
          updates.passcodeHash = null;
        } else if (typeof passcode === 'string' && passcode.trim().length > 0) {
          const cleanPasscode = passcode.trim();
          if (cleanPasscode.length < 4 || cleanPasscode.length > 12) {
            res.status(400).json({
              error: 'Quick-login passcode must be between 4 and 12 characters or digits.',
            });
            return;
          }
          updates.passcodeHash = await hashPassword(cleanPasscode);
        }

        if (unlockAccount === true) {
          updates.failedLoginAttempts = 0;
          updates.lockedUntil = null;
          updates.lockReason = '';
        }

        const updated = (await db
          .update(users)
          .set(updates)
          .where(eq(users.id, targetId))
          .returning())[0];

        invalidateAuthUserCache(targetId);

        if (shouldForceSessionReset && targetId !== actor.id) {
          await revokeAllUserSessions(targetId);
          disconnectUserSockets(
            targetId,
            nextBlocked
              ? 'Account blocked by administrator'
              : 'Your account sessions were reset by an administrator',
          );
        } else if (nextRole !== target.role) {
          disconnectUserSockets(targetId, 'Account role updated by administrator');
        }

        if (nationalIdChanged) {
          await cleanupUserIdDocFiles(targetId);
          await db
            .update(nationalIdVerifications)
            .set({
              status: 'cancelled',
              decisionMode: 'cancelled',
              idCardImageUrl: null,
              selfieSnapshotUrl: null,
              photoDeletedAt: new Date().toISOString(),
              photoDeletionReason: 'cancelled',
              completedAt: new Date().toISOString(),
            })
            .where(
              and(
                eq(nationalIdVerifications.userId, targetId),
                eq(nationalIdVerifications.status, 'pending_review'),
              ),
            );
          broadcastNationalIdVerificationUpdated(targetId);
        }

        if (target.departmentId !== resolvedDeptId) {
          if (target.departmentId) broadcastDepartmentUpdated(target.departmentId);
          if (resolvedDeptId) broadcastDepartmentUpdated(resolvedDeptId);
        }

        const changedSummaryParts: string[] = [];
        if (nextRole !== target.role) changedSummaryParts.push(`role ${target.role} -> ${nextRole}`);
        if (resolvedDeptId !== target.departmentId && nextRole === 'department') {
          changedSummaryParts.push('department assigned');
        }
        if (permissions !== undefined) changedSummaryParts.push('rights updated');
        if (typeof isBlocked === 'boolean' && isBlocked !== Boolean(target.isBlocked)) {
          changedSummaryParts.push(isBlocked ? 'account blocked' : 'account unblocked');
        }
        if (unlockAccount === true) changedSummaryParts.push('account unlocked');
        if (nationalIdChanged) changedSummaryParts.push('National ID updated');
        if (updates.passwordHash) changedSummaryParts.push('password reset');
        if (clearPasscode === true) {
          changedSummaryParts.push('quick-login passcode removed');
        } else if (updates.passcodeHash) {
          changedSummaryParts.push('quick-login passcode updated');
        }
        if (revokeSessions) changedSummaryParts.push('sessions signed out');
        const profileDetailsChanged =
          (updates.name !== undefined && updates.name !== target.name) ||
          (updates.email !== undefined && updates.email !== target.email) ||
          (updates.phone !== undefined && updates.phone !== target.phone) ||
          (updates.location !== undefined && updates.location !== target.location);
        if (profileDetailsChanged) {
          changedSummaryParts.push('profile details updated');
        }
        if (changedSummaryParts.length === 0) changedSummaryParts.push('account settings updated');
        void recordComplianceAudit({
          req,
          actorUserId: actor.id,
          targetUserId: targetId,
          category: 'governance',
          action: 'admin_user_updated',
          summary: `Updated account #${targetId} (${changedSummaryParts.join(', ')}).`,
        });

        if (targetId !== actor.id) {
          const blockedNow = typeof isBlocked === 'boolean' && isBlocked && !target.isBlocked;
          const unblockedNow = typeof isBlocked === 'boolean' && !isBlocked && Boolean(target.isBlocked);
          const pushTitle = blockedNow
            ? 'Account Suspended'
            : unblockedNow
              ? 'Account Reinstated'
              : updates.passwordHash || revokeSessions
                ? 'Account Security Updated'
                : 'Account Updated by Administrator';
          const pushUrl = blockedNow
            ? '/login'
            : nextRole === 'admin' || nextRole === 'manager'
              ? '/admin'
              : nextRole === 'department'
                ? '/department-settings'
                : '/settings';
          void sendPushToUsers(
            [targetId],
            {
              title: pushTitle,
              body: `An administrator updated your account (${changedSummaryParts.join(', ')}).`.slice(
                0,
                160,
              ),
              url: pushUrl,
              tag: `account-admin-update-${targetId}`,
            },
            {
              skipIfActive: false,
              alwaysShow: true,
              allowBlocked: nextBlocked,
            },
          );
        }

        res.json({ok: true, user: await serializeUser(updated)});
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/UNIQUE constraint failed/i.test(msg)) {
          res.status(409).json({error: 'An account with those unique contact/ID details already exists.'});
          return;
        }
        console.error('Failed to update user account:', err);
        res.status(500).json({error: 'Failed to update user account'});
      }
    },
  );

  // Helper to verify admin/manager hierarchy for user verification inspection & mutation routes
  const resolveAdminVerificationTarget = async (
    req: AuthenticatedRequest,
    res: Response,
    mode: 'read' | 'mutate',
  ): Promise<{actor: NonNullable<AuthenticatedRequest['user']>; target: typeof users.$inferSelect} | null> => {
    const actor = req.user!;
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({error: 'Invalid user ID'});
      return null;
    }
    const target = (await db.select().from(users).where(eq(users.id, targetId)).limit(1))[0];
    if (!target) {
      res.status(404).json({error: 'User not found'});
      return null;
    }
    const primaryAdminId = await getPrimaryAdminId();
    if (mode === 'mutate' && primaryAdminId !== null && target.id === primaryAdminId) {
      res.status(403).json({
        error: 'The primary centre administrator account cannot be modified here.',
      });
      return null;
    }
    if (mode === 'mutate' && target.id === actor.id) {
      res.status(403).json({
        error: 'Manage your own verifications and security settings in Account Settings.',
      });
      return null;
    }
    if (actor.role !== 'admin' && (target.role === 'admin' || target.role === 'manager')) {
      res.status(403).json({
        error: 'Only administrators can access or modify administrator or centre manager verifications.',
      });
      return null;
    }
    return {actor, target};
  };

  // Admin & authorized Manager: Fetch all verification records, photos, devices, sessions, data-access grants & audit history for a user
  app.get(
    '/api/admin/users/:id/verifications',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const ctx = await resolveAdminVerificationTarget(req, res, 'read');
      if (!ctx) return;
      const {actor, target} = ctx;
      const targetId = target.id;
      res.setHeader('Cache-Control', 'private, no-store');

      try {
        const [
          nidRows,
          faceRefRows,
          faceCheckRows,
          deviceRows,
          sessionRows,
          grantRows,
          auditRows,
        ] = await Promise.all([
          db
            .select({
              id: nationalIdVerifications.id,
              userId: nationalIdVerifications.userId,
              nationalIdNumber: nationalIdVerifications.nationalIdNumber,
              idKind: nationalIdVerifications.idKind,
              idCardImageUrl: nationalIdVerifications.idCardImageUrl,
              selfieSnapshotUrl: nationalIdVerifications.selfieSnapshotUrl,
              status: nationalIdVerifications.status,
              decisionMode: nationalIdVerifications.decisionMode,
              matchConfidence: nationalIdVerifications.matchConfidence,
              idFaceDetected: nationalIdVerifications.idFaceDetected,
              livenessPassed: nationalIdVerifications.livenessPassed,
              summary: nationalIdVerifications.summary,
              consentAcceptedAt: nationalIdVerifications.consentAcceptedAt,
              photoDeletedAt: nationalIdVerifications.photoDeletedAt,
              photoDeletionReason: nationalIdVerifications.photoDeletionReason,
              reviewedById: nationalIdVerifications.reviewedById,
              reviewNote: nationalIdVerifications.reviewNote,
              reviewedAt: nationalIdVerifications.reviewedAt,
              expiresAt: nationalIdVerifications.expiresAt,
              createdAt: nationalIdVerifications.createdAt,
              completedAt: nationalIdVerifications.completedAt,
            })
            .from(nationalIdVerifications)
            .where(eq(nationalIdVerifications.userId, targetId))
            .orderBy(desc(nationalIdVerifications.id)),
          db
            .select({
              id: userFaceReferences.id,
              angleKey: userFaceReferences.angleKey,
              imageUrl: userFaceReferences.imageUrl,
              yawDeg: userFaceReferences.yawDeg,
              pitchDeg: userFaceReferences.pitchDeg,
              rollDeg: userFaceReferences.rollDeg,
              meanLuma: userFaceReferences.meanLuma,
              createdAt: userFaceReferences.createdAt,
            })
            .from(userFaceReferences)
            .where(eq(userFaceReferences.userId, targetId))
            .orderBy(asc(userFaceReferences.id)),
          db
            .select({
              id: faceVerifications.id,
              userId: faceVerifications.userId,
              channelId: faceVerifications.channelId,
              requestedById: faceVerifications.requestedById,
              purpose: faceVerifications.purpose,
              snapshotUrl: faceVerifications.snapshotUrl,
              status: faceVerifications.status,
              confidence: faceVerifications.confidence,
              summary: faceVerifications.summary,
              method: faceVerifications.method,
              reviewedById: faceVerifications.reviewedById,
              reviewedAt: faceVerifications.reviewedAt,
              reviewNote: faceVerifications.reviewNote,
              createdAt: faceVerifications.createdAt,
              completedAt: faceVerifications.completedAt,
            })
            .from(faceVerifications)
            .where(eq(faceVerifications.userId, targetId))
            .orderBy(desc(faceVerifications.id)),
          db
            .select({
              id: userDevices.id,
              deviceName: userDevices.deviceName,
              browser: userDevices.browser,
              os: userDevices.os,
              ipAddress: userDevices.ipAddress,
              verifiedVia: userDevices.verifiedVia,
              firstSeenAt: userDevices.firstSeenAt,
              lastSeenAt: userDevices.lastSeenAt,
              lastVerifiedAt: userDevices.lastVerifiedAt,
              revokedAt: userDevices.revokedAt,
            })
            .from(userDevices)
            .where(eq(userDevices.userId, targetId))
            .orderBy(desc(userDevices.lastSeenAt)),
          db
            .select({
              id: userSessions.id,
              deviceName: userSessions.deviceName,
              browser: userSessions.browser,
              os: userSessions.os,
              ipAddress: userSessions.ipAddress,
              lastActiveAt: userSessions.lastActiveAt,
              revokedReason: userSessions.revokedReason,
              expiresAt: userSessions.expiresAt,
              revokedAt: userSessions.revokedAt,
              createdAt: userSessions.createdAt,
            })
            .from(userSessions)
            .where(eq(userSessions.userId, targetId))
            .orderBy(desc(userSessions.id))
            .limit(30),
          db
            .select({
              id: departmentDataAccessRequests.id,
              channelId: departmentDataAccessRequests.channelId,
              requestedById: departmentDataAccessRequests.requestedById,
              scope: departmentDataAccessRequests.scope,
              purpose: departmentDataAccessRequests.purpose,
              reason: departmentDataAccessRequests.reason,
              status: departmentDataAccessRequests.status,
              decisionMode: departmentDataAccessRequests.decisionMode,
              expiresAt: departmentDataAccessRequests.expiresAt,
              revokedAt: departmentDataAccessRequests.revokedAt,
              revokedById: departmentDataAccessRequests.revokedById,
              accessCount: departmentDataAccessRequests.accessCount,
              lastAccessedAt: departmentDataAccessRequests.lastAccessedAt,
              createdAt: departmentDataAccessRequests.createdAt,
            })
            .from(departmentDataAccessRequests)
            .where(eq(departmentDataAccessRequests.citizenId, targetId))
            .orderBy(desc(departmentDataAccessRequests.id))
            .limit(30),
          db
            .select({
              id: complianceAuditLogs.id,
              actorUserId: complianceAuditLogs.actorUserId,
              category: complianceAuditLogs.category,
              action: complianceAuditLogs.action,
              summary: complianceAuditLogs.summary,
              ipAddress: complianceAuditLogs.ipAddress,
              createdAt: complianceAuditLogs.createdAt,
            })
            .from(complianceAuditLogs)
            .where(eq(complianceAuditLogs.targetUserId, targetId))
            .orderBy(desc(complianceAuditLogs.id))
            .limit(30),
        ]);

        const staffIds = new Set<number>();
        for (const r of nidRows) if (r.reviewedById) staffIds.add(r.reviewedById);
        for (const r of faceCheckRows) {
          if (r.requestedById) staffIds.add(r.requestedById);
          if (r.reviewedById) staffIds.add(r.reviewedById);
        }
        for (const r of grantRows) {
          if (r.requestedById) staffIds.add(r.requestedById);
          if (r.revokedById) staffIds.add(r.revokedById);
        }
        for (const r of auditRows) if (r.actorUserId) staffIds.add(r.actorUserId);

        const channelIds = new Set<number>();
        for (const r of faceCheckRows) if (r.channelId) channelIds.add(r.channelId);
        for (const r of grantRows) if (r.channelId) channelIds.add(r.channelId);

        const [staffRows, channelRows] = await Promise.all([
          staffIds.size > 0
            ? db
                .select({id: users.id, name: users.name, role: users.role})
                .from(users)
                .where(inArray(users.id, Array.from(staffIds)))
            : Promise.resolve([]),
          channelIds.size > 0
            ? db
                .select({id: departments.id, name: departments.name, shortCode: departments.shortCode})
                .from(departments)
                .where(inArray(departments.id, Array.from(channelIds)))
            : Promise.resolve([]),
        ]);

        const staffNameMap = new Map<number, string>();
        for (const s of staffRows) staffNameMap.set(s.id, s.name);
        const channelNameMap = new Map<number, string>();
        for (const c of channelRows) channelNameMap.set(c.id, c.name);

        void recordComplianceAudit({
          req,
          actorUserId: actor.id,
          targetUserId: targetId,
          category: 'identity_access',
          action: 'admin_verifications_viewed',
          summary: `Staff (${actor.role}) opened verification records and identity photos for account #${targetId}.`,
        });

        res.json({
          summary: {
            emailVerified: Boolean(target.emailVerified),
            email2faEnabled: Boolean(target.email2faEnabled),
            face2faEnabled: Boolean(target.face2faEnabled),
            nationalId: target.nationalId || '',
            nationalIdKind: target.nationalIdKind || '',
            nationalIdStatus: target.nationalIdStatus || 'unverified',
            nationalIdVerifiedAt: target.nationalIdVerifiedAt || null,
            nationalIdVerifiedMethod: target.nationalIdVerifiedMethod || null,
            nationalIdCardUrl: target.nationalIdCardUrl || null,
            faceReferenceUrl: target.faceReferenceUrl || null,
            faceCapturedAt: target.faceCapturedAt || null,
            location: target.location || '',
            locationSource: target.locationSource || 'self_declared',
            termsAcceptedAt: target.termsAcceptedAt || null,
            privacyAcceptedAt: target.privacyAcceptedAt || null,
            biometricConsentAt: target.biometricConsentAt || null,
            consentVersion: target.consentVersion || '',
            avatarUrl: target.avatarUrl || null,
          },
          nationalIdVerifications: nidRows.map((r) => ({
            ...r,
            reviewedByName: r.reviewedById ? staffNameMap.get(r.reviewedById) || null : null,
          })),
          faceReferences: faceRefRows,
          faceVerifications: faceCheckRows.map((r) => ({
            ...r,
            channelName: r.channelId ? channelNameMap.get(r.channelId) || null : null,
            requestedByName: r.requestedById ? staffNameMap.get(r.requestedById) || null : null,
            reviewedByName: r.reviewedById ? staffNameMap.get(r.reviewedById) || null : null,
          })),
          devices: deviceRows,
          sessions: sessionRows,
          dataAccessRequests: grantRows.map((r) => ({
            ...r,
            channelName: channelNameMap.get(r.channelId) || null,
            requestedByName: staffNameMap.get(r.requestedById) || null,
            revokedByName: r.revokedById ? staffNameMap.get(r.revokedById) || null : null,
          })),
          auditLogs: auditRows.map((r) => ({
            ...r,
            actorName: r.actorUserId ? staffNameMap.get(r.actorUserId) || null : null,
          })),
        });
      } catch (err) {
        console.error('Failed to load admin user verifications:', err);
        res.status(500).json({error: 'Failed to load user verification records.'});
      }
    },
  );

  // Admin & authorized Manager: Alter or revoke user-level National ID verification status & retained ID photos
  app.patch(
    '/api/admin/users/:id/verifications/national-id',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const ctx = await resolveAdminVerificationTarget(req, res, 'mutate');
      if (!ctx) return;
      const {actor, target} = ctx;
      const targetId = target.id;
      const {status, idKind, nationalIdNumber, reviewNote, revokePhotos} = (req.body || {}) as {
        status?: NationalIdStatus;
        idKind?: NationalIdKind | '';
        nationalIdNumber?: string;
        reviewNote?: string;
        revokePhotos?: boolean;
      };

      const validStatuses: NationalIdStatus[] = ['verified', 'pending_review', 'rejected', 'unverified'];
      if (status !== undefined && !validStatuses.includes(status)) {
        res.status(400).json({error: 'Invalid National ID status.'});
        return;
      }

      const now = new Date().toISOString();
      const updates: Partial<typeof users.$inferInsert> = {};
      const changes: string[] = [];

      let nextIdNumber = target.nationalId || '';
      if (typeof nationalIdNumber === 'string') {
        const cleanNum = nationalIdNumber.trim().slice(0, 40);
        if (cleanNum) {
          const check = validateKenyanNationalId(cleanNum);
          if (!check.valid) {
            res.status(400).json({error: check.error});
            return;
          }
          if (check.normalized !== target.nationalId) {
            const dup = await findDuplicateUser('', '', check.normalized, targetId);
            if (dup) {
              res.status(409).json({error: `An account with this ${dup} already exists.`});
              return;
            }
            nextIdNumber = check.normalized;
            updates.nationalId = check.normalized;
            updates.nationalIdKind = check.kind ?? target.nationalIdKind ?? '';
            changes.push('ID number updated');
          }
        } else {
          nextIdNumber = '';
          updates.nationalId = '';
          updates.nationalIdKind = '';
          changes.push('ID number cleared');
        }
      }

      if (idKind === 'national_id' || idKind === 'maisha_namba' || idKind === '') {
        updates.nationalIdKind = idKind;
        if (idKind !== target.nationalIdKind) changes.push(`ID kind set to ${idKind || 'none'}`);
      }

      if (status !== undefined) {
        if (status === 'verified' && !nextIdNumber) {
          res.status(400).json({error: 'Enter a valid National ID or Maisha Namba before marking verified.'});
          return;
        }
        updates.nationalIdStatus = status;
        if (status === 'verified') {
          updates.nationalIdVerifiedAt = now;
          updates.nationalIdVerifiedMethod = 'admin_review';
        } else {
          updates.nationalIdVerifiedAt = null;
          updates.nationalIdVerifiedMethod = null;
        }
        changes.push(`ID status set to ${status}`);
      }

      if (revokePhotos === true) {
        await cleanupUserIdDocFiles(targetId);
        updates.nationalIdCardUrl = null;
        await db
          .update(nationalIdVerifications)
          .set({
            idCardImageUrl: null,
            selfieSnapshotUrl: null,
            photoDeletedAt: now,
            photoDeletionReason: 'cancelled',
            ...(typeof reviewNote === 'string' && reviewNote.trim()
              ? {reviewNote: reviewNote.trim().slice(0, 240)}
              : {}),
          })
          .where(eq(nationalIdVerifications.userId, targetId));
        changes.push('ID photos permanently deleted');
      }

      if (Object.keys(updates).length > 0) {
        await db.update(users).set(updates).where(eq(users.id, targetId));
      }

      invalidateAuthUserCache(targetId);
      broadcastNationalIdVerificationUpdated(targetId);

      const cleanNote = typeof reviewNote === 'string' ? reviewNote.trim().slice(0, 240) : '';
      void recordComplianceAudit({
        req,
        actorUserId: actor.id,
        targetUserId: targetId,
        category: 'identity_access',
        action: revokePhotos ? 'national_id_photos_revoked' : 'national_id_status_altered',
        summary: `Staff (${actor.role}) updated National ID verification for account #${targetId}: ${changes.join(', ') || 'no changes'}${cleanNote ? ` (${cleanNote})` : ''}.`,
      });

      res.json({ok: true});
    },
  );

  // Admin & authorized Manager: Alter or revoke a specific National ID submission record
  app.patch(
    '/api/admin/users/:id/verifications/national-id/:verificationId',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const ctx = await resolveAdminVerificationTarget(req, res, 'mutate');
      if (!ctx) return;
      const {actor, target} = ctx;
      const targetId = target.id;
      const verificationId = Number(req.params.verificationId);
      if (!Number.isInteger(verificationId) || verificationId <= 0) {
        res.status(400).json({error: 'Invalid verification ID.'});
        return;
      }

      const existing = (
        await db
          .select()
          .from(nationalIdVerifications)
          .where(
            and(
              eq(nationalIdVerifications.id, verificationId),
              eq(nationalIdVerifications.userId, targetId),
            ),
          )
          .limit(1)
      )[0];
      if (!existing) {
        res.status(404).json({error: 'National ID verification record not found.'});
        return;
      }

      const {status, reviewNote, deletePhotos, syncProfile} = (req.body || {}) as {
        status?: NationalIdVerificationRecordStatus;
        reviewNote?: string;
        deletePhotos?: boolean;
        syncProfile?: boolean;
      };
      const validStatuses: NationalIdVerificationRecordStatus[] = [
        'pending_review',
        'verified',
        'rejected',
        'cancelled',
      ];
      if (status !== undefined && !validStatuses.includes(status)) {
        res.status(400).json({error: 'Invalid verification record status.'});
        return;
      }

      if (status === 'verified') {
        const dup = await findDuplicateUser('', '', existing.nationalIdNumber, targetId);
        if (dup) {
          res.status(409).json({
            error: `Cannot verify: an account with this ${dup} already exists.`,
          });
          return;
        }
      }

      const now = new Date().toISOString();
      const recordUpdates: Partial<typeof nationalIdVerifications.$inferInsert> = {};
      const cleanNote = typeof reviewNote === 'string' ? reviewNote.trim().slice(0, 240) : undefined;
      if (cleanNote !== undefined) recordUpdates.reviewNote = cleanNote;

      if (status !== undefined) {
        recordUpdates.status = status;
        recordUpdates.reviewedById = actor.id;
        recordUpdates.reviewedAt = now;
        recordUpdates.completedAt = status === 'pending_review' ? null : now;
        recordUpdates.decisionMode =
          status === 'verified'
            ? 'admin_approved'
            : status === 'rejected'
              ? 'admin_rejected'
              : status === 'cancelled'
                ? 'cancelled'
                : 'auto_queued';
      }

      let removedUrls: string[] = [];
      if (deletePhotos === true) {
        removedUrls = [existing.idCardImageUrl, existing.selfieSnapshotUrl].filter(
          (u): u is string => Boolean(u),
        );
        if (removedUrls.length > 0) {
          await deleteIdDocFiles(removedUrls);
        }
        recordUpdates.idCardImageUrl = null;
        recordUpdates.selfieSnapshotUrl = null;
        recordUpdates.photoDeletedAt = now;
        recordUpdates.photoDeletionReason = 'cancelled';
      }

      const updatedRecord = await runTransaction(async (tx) => {
        const row =
          Object.keys(recordUpdates).length > 0
            ? (
                await tx
                  .update(nationalIdVerifications)
                  .set(recordUpdates)
                  .where(eq(nationalIdVerifications.id, verificationId))
                  .returning()
              )[0]
            : existing;

        const userUpdates: Partial<typeof users.$inferInsert> = {};
        if (deletePhotos === true && removedUrls.includes(target.nationalIdCardUrl || '')) {
          userUpdates.nationalIdCardUrl = null;
        }
        if (syncProfile !== false && status !== undefined) {
          if (status === 'verified') {
            userUpdates.nationalId = existing.nationalIdNumber;
            userUpdates.nationalIdKind = existing.idKind;
            userUpdates.nationalIdStatus = 'verified';
            userUpdates.nationalIdVerifiedAt = now;
            userUpdates.nationalIdVerifiedMethod = 'admin_review';
            if (deletePhotos !== true && existing.idCardImageUrl) {
              userUpdates.nationalIdCardUrl = existing.idCardImageUrl;
            }
          } else if (status === 'rejected') {
            userUpdates.nationalIdStatus = 'rejected';
            userUpdates.nationalIdVerifiedAt = null;
            userUpdates.nationalIdVerifiedMethod = null;
          } else if (status === 'cancelled') {
            userUpdates.nationalIdStatus = 'unverified';
            userUpdates.nationalIdVerifiedAt = null;
            userUpdates.nationalIdVerifiedMethod = null;
          } else if (status === 'pending_review') {
            userUpdates.nationalIdStatus = 'pending_review';
            userUpdates.nationalIdVerifiedAt = null;
            userUpdates.nationalIdVerifiedMethod = null;
          }
        }
        if (Object.keys(userUpdates).length > 0) {
          await tx.update(users).set(userUpdates).where(eq(users.id, targetId));
        }
        return row;
      });

      invalidateAuthUserCache(targetId);
      broadcastNationalIdVerificationUpdated(targetId);

      void recordComplianceAudit({
        req,
        actorUserId: actor.id,
        targetUserId: targetId,
        category: 'identity_access',
        action: 'national_id_record_altered',
        summary: `Staff (${actor.role}) altered ID verification #${verificationId} for account #${targetId}${status ? ` -> ${status}` : ''}${deletePhotos ? ' (photos deleted)' : ''}.`,
      });

      res.json({ok: true, verification: updatedRecord});
    },
  );

  // Admin & authorized Manager: Alter or revoke Face ID, 2FA flags, email verification, or profile avatar
  app.patch(
    '/api/admin/users/:id/verifications/face',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const ctx = await resolveAdminVerificationTarget(req, res, 'mutate');
      if (!ctx) return;
      const {actor, target} = ctx;
      const targetId = target.id;
      const {action} = (req.body || {}) as {
        action?:
          | 'revoke_face_id'
          | 'delete_all_face_photos'
          | 'enable_face_2fa'
          | 'disable_face_2fa'
          | 'verify_email'
          | 'unverify_email'
          | 'enable_email_2fa'
          | 'disable_email_2fa'
          | 'remove_avatar';
      };

      const now = new Date().toISOString();
      let summary = '';
      switch (action) {
        case 'revoke_face_id': {
          if (target.faceReferenceUrl) await deleteFaceFile(target.faceReferenceUrl);
          const refs = await db
            .select({imageUrl: userFaceReferences.imageUrl})
            .from(userFaceReferences)
            .where(eq(userFaceReferences.userId, targetId));
          for (const r of refs) {
            if (r.imageUrl && r.imageUrl !== target.faceReferenceUrl) {
              await deleteFaceFile(r.imageUrl);
            }
          }
          await db.delete(userFaceReferences).where(eq(userFaceReferences.userId, targetId));
          await db
            .update(users)
            .set({
              faceReferenceUrl: null,
              faceCapturedAt: null,
              face2faEnabled: false,
              biometricConsentAt: null,
            })
            .where(eq(users.id, targetId));
          summary = 'revoked enrolled Face ID and disabled Face 2FA';
          break;
        }
        case 'delete_all_face_photos': {
          await cleanupUserFaceFiles(targetId, target.faceReferenceUrl);
          await db.delete(userFaceReferences).where(eq(userFaceReferences.userId, targetId));
          await db
            .update(faceVerifications)
            .set({snapshotUrl: null})
            .where(eq(faceVerifications.userId, targetId));
          await db
            .update(users)
            .set({
              faceReferenceUrl: null,
              faceCapturedAt: null,
              face2faEnabled: false,
              biometricConsentAt: null,
            })
            .where(eq(users.id, targetId));
          summary = 'permanently deleted all enrolled face portraits and verification snapshots';
          break;
        }
        case 'enable_face_2fa': {
          if (!target.faceReferenceUrl) {
            res.status(400).json({error: 'User must have an enrolled Face ID before enabling Face 2FA.'});
            return;
          }
          await db.update(users).set({face2faEnabled: true}).where(eq(users.id, targetId));
          summary = 'enabled Face 2FA';
          break;
        }
        case 'disable_face_2fa': {
          await db.update(users).set({face2faEnabled: false}).where(eq(users.id, targetId));
          summary = 'disabled Face 2FA';
          break;
        }
        case 'verify_email': {
          await db.update(users).set({emailVerified: true}).where(eq(users.id, targetId));
          summary = 'marked email as verified';
          break;
        }
        case 'unverify_email': {
          await db
            .update(users)
            .set({emailVerified: false, email2faEnabled: false})
            .where(eq(users.id, targetId));
          summary = 'revoked email verification and disabled Email 2FA';
          break;
        }
        case 'enable_email_2fa': {
          if (!target.emailVerified) {
            res.status(400).json({error: 'Email address must be verified before enabling Email 2FA.'});
            return;
          }
          await db.update(users).set({email2faEnabled: true}).where(eq(users.id, targetId));
          summary = 'enabled Email 2FA';
          break;
        }
        case 'disable_email_2fa': {
          await db.update(users).set({email2faEnabled: false}).where(eq(users.id, targetId));
          summary = 'disabled Email 2FA';
          break;
        }
        case 'remove_avatar': {
          if (target.avatarUrl) await deleteOldAvatarFile(target.avatarUrl);
          await db.update(users).set({avatarUrl: null}).where(eq(users.id, targetId));
          summary = 'removed profile avatar photo';
          break;
        }
        default: {
          res.status(400).json({error: 'Invalid verification action.'});
          return;
        }
      }

      invalidateAuthUserCache(targetId);
      if (action.includes('face')) {
        void emitUserFaceVerificationUpdated(targetId);
      }

      void recordComplianceAudit({
        req,
        actorUserId: actor.id,
        targetUserId: targetId,
        category: 'security',
        action: `admin_${action}`,
        summary: `Staff (${actor.role}) ${summary} for account #${targetId} at ${now}.`,
      });

      res.json({ok: true});
    },
  );

  // Admin & authorized Manager: Delete a single enrolled face reference angle photo
  app.delete(
    '/api/admin/users/:id/verifications/face-references/:refId',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const ctx = await resolveAdminVerificationTarget(req, res, 'mutate');
      if (!ctx) return;
      const {actor, target} = ctx;
      const targetId = target.id;
      const refId = Number(req.params.refId);
      if (!Number.isInteger(refId) || refId <= 0) {
        res.status(400).json({error: 'Invalid face reference ID.'});
        return;
      }

      const existing = (
        await db
          .select()
          .from(userFaceReferences)
          .where(and(eq(userFaceReferences.id, refId), eq(userFaceReferences.userId, targetId)))
          .limit(1)
      )[0];
      if (!existing) {
        res.status(404).json({error: 'Enrolled face angle not found.'});
        return;
      }

      await deleteFaceFile(existing.imageUrl);
      await db.delete(userFaceReferences).where(eq(userFaceReferences.id, refId));

      if (target.faceReferenceUrl === existing.imageUrl) {
        const remaining = await db
          .select({imageUrl: userFaceReferences.imageUrl, createdAt: userFaceReferences.createdAt})
          .from(userFaceReferences)
          .where(eq(userFaceReferences.userId, targetId))
          .orderBy(asc(userFaceReferences.id))
          .limit(1);
        const replacement = remaining[0];
        await db
          .update(users)
          .set(
            replacement
              ? {faceReferenceUrl: replacement.imageUrl, faceCapturedAt: replacement.createdAt}
              : {faceReferenceUrl: null, faceCapturedAt: null, face2faEnabled: false},
          )
          .where(eq(users.id, targetId));
      }

      invalidateAuthUserCache(targetId);
      void emitUserFaceVerificationUpdated(targetId);
      void recordComplianceAudit({
        req,
        actorUserId: actor.id,
        targetUserId: targetId,
        category: 'identity_access',
        action: 'face_reference_deleted',
        summary: `Staff (${actor.role}) deleted enrolled face angle (${existing.angleKey}) #${refId} for account #${targetId}.`,
      });

      res.json({ok: true});
    },
  );

  // Admin & authorized Manager: Alter, delete snapshot, or remove a specific face verification check
  app.patch(
    '/api/admin/users/:id/verifications/face-checks/:verificationId',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const ctx = await resolveAdminVerificationTarget(req, res, 'mutate');
      if (!ctx) return;
      const {actor, target} = ctx;
      const targetId = target.id;
      const verificationId = Number(req.params.verificationId);
      if (!Number.isInteger(verificationId) || verificationId <= 0) {
        res.status(400).json({error: 'Invalid face check ID.'});
        return;
      }

      const existing = (
        await db
          .select()
          .from(faceVerifications)
          .where(
            and(
              eq(faceVerifications.id, verificationId),
              eq(faceVerifications.userId, targetId),
            ),
          )
          .limit(1)
      )[0];
      if (!existing) {
        res.status(404).json({error: 'Face verification check not found.'});
        return;
      }

      const {status, reviewNote, deleteSnapshot, removeRecord} = (req.body || {}) as {
        status?: FaceVerificationStatus;
        reviewNote?: string;
        deleteSnapshot?: boolean;
        removeRecord?: boolean;
      };
      const validStatuses: FaceVerificationStatus[] = [
        'pending',
        'verified',
        'mismatch',
        'review_required',
        'declined',
      ];
      if (status !== undefined && !validStatuses.includes(status)) {
        res.status(400).json({error: 'Invalid face verification status.'});
        return;
      }

      if (removeRecord === true) {
        if (existing.snapshotUrl) await deleteFaceFile(existing.snapshotUrl);
        await db.delete(faceVerifications).where(eq(faceVerifications.id, verificationId));
        void emitUserFaceVerificationUpdated(targetId, verificationId);
        void recordComplianceAudit({
          req,
          actorUserId: actor.id,
          targetUserId: targetId,
          category: 'identity_access',
          action: 'face_check_deleted',
          summary: `Staff (${actor.role}) removed face verification check #${verificationId} for account #${targetId}.`,
        });
        res.json({ok: true, deleted: true});
        return;
      }

      const now = new Date().toISOString();
      const updates: Partial<typeof faceVerifications.$inferInsert> = {};
      if (deleteSnapshot === true) {
        if (existing.snapshotUrl) await deleteFaceFile(existing.snapshotUrl);
        updates.snapshotUrl = null;
      }
      if (status !== undefined) {
        updates.status = status;
        updates.reviewedById = actor.id;
        updates.reviewedAt = now;
        updates.completedAt = status === 'pending' ? null : now;
      }
      if (typeof reviewNote === 'string') {
        updates.reviewNote = reviewNote.trim().slice(0, 240);
      }

      const updated =
        Object.keys(updates).length > 0
          ? (
              await db
                .update(faceVerifications)
                .set(updates)
                .where(eq(faceVerifications.id, verificationId))
                .returning()
            )[0]
          : existing;

      void emitUserFaceVerificationUpdated(targetId, verificationId);
      void recordComplianceAudit({
        req,
        actorUserId: actor.id,
        targetUserId: targetId,
        category: 'identity_access',
        action: 'face_check_altered',
        summary: `Staff (${actor.role}) altered face verification check #${verificationId} for account #${targetId}${status ? ` -> ${status}` : ''}${deleteSnapshot ? ' (snapshot deleted)' : ''}.`,
      });

      res.json({ok: true, verification: updated});
    },
  );

  // Admin & authorized Manager: Revoke a trusted device for a user
  app.post(
    '/api/admin/users/:id/devices/:deviceId/revoke',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const ctx = await resolveAdminVerificationTarget(req, res, 'mutate');
      if (!ctx) return;
      const {actor, target} = ctx;
      const deviceRowId = Number(req.params.deviceId);
      if (!Number.isInteger(deviceRowId) || deviceRowId <= 0) {
        res.status(400).json({error: 'Invalid device ID.'});
        return;
      }
      const existing = (
        await db
          .select()
          .from(userDevices)
          .where(and(eq(userDevices.id, deviceRowId), eq(userDevices.userId, target.id)))
          .limit(1)
      )[0];
      if (!existing) {
        res.status(404).json({error: 'Trusted device not found.'});
        return;
      }
      const now = new Date().toISOString();
      await db
        .update(userDevices)
        .set({revokedAt: now})
        .where(eq(userDevices.id, deviceRowId));
      await db
        .update(userSessions)
        .set({revokedAt: now, revokedReason: 'Trusted device revoked by administrator'})
        .where(
          and(
            eq(userSessions.userId, target.id),
            eq(userSessions.deviceId, existing.deviceId),
            isNull(userSessions.revokedAt),
          ),
        );
      disconnectUserSockets(target.id, 'Trusted device revoked by administrator');
      void recordComplianceAudit({
        req,
        actorUserId: actor.id,
        targetUserId: target.id,
        category: 'security',
        action: 'admin_device_revoked',
        summary: `Staff (${actor.role}) revoked trusted device "${existing.deviceName}" (#${deviceRowId}) for account #${target.id}.`,
      });
      res.json({ok: true});
    },
  );

  // Admin & authorized Manager: Revoke a specific active session for a user
  app.post(
    '/api/admin/users/:id/sessions/:sessionId/revoke',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const ctx = await resolveAdminVerificationTarget(req, res, 'mutate');
      if (!ctx) return;
      const {actor, target} = ctx;
      const sessionId = Number(req.params.sessionId);
      if (!Number.isInteger(sessionId) || sessionId <= 0) {
        res.status(400).json({error: 'Invalid session ID.'});
        return;
      }
      const existing = (
        await db
          .select({id: userSessions.id, deviceName: userSessions.deviceName})
          .from(userSessions)
          .where(and(eq(userSessions.id, sessionId), eq(userSessions.userId, target.id)))
          .limit(1)
      )[0];
      if (!existing) {
        res.status(404).json({error: 'Session not found.'});
        return;
      }
      const now = new Date().toISOString();
      await db
        .update(userSessions)
        .set({revokedAt: now, revokedReason: 'Signed out by administrator'})
        .where(eq(userSessions.id, sessionId));
      disconnectUserSockets(target.id, 'Session ended by administrator');
      void recordComplianceAudit({
        req,
        actorUserId: actor.id,
        targetUserId: target.id,
        category: 'security',
        action: 'admin_session_revoked',
        summary: `Staff (${actor.role}) ended session #${sessionId} (${existing.deviceName}) for account #${target.id}.`,
      });
      res.json({ok: true});
    },
  );

  // Admin & authorized Manager: Immediately revoke a department temporary data-access grant for a user
  app.post(
    '/api/admin/users/:id/data-access/:grantId/revoke',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const ctx = await resolveAdminVerificationTarget(req, res, 'mutate');
      if (!ctx) return;
      const {actor, target} = ctx;
      const grantId = Number(req.params.grantId);
      if (!Number.isInteger(grantId) || grantId <= 0) {
        res.status(400).json({error: 'Invalid access grant ID.'});
        return;
      }
      const existing = (
        await db
          .select({
            id: departmentDataAccessRequests.id,
            channelId: departmentDataAccessRequests.channelId,
            scope: departmentDataAccessRequests.scope,
          })
          .from(departmentDataAccessRequests)
          .where(
            and(
              eq(departmentDataAccessRequests.id, grantId),
              eq(departmentDataAccessRequests.citizenId, target.id),
            ),
          )
          .limit(1)
      )[0];
      if (!existing) {
        res.status(404).json({error: 'Department data access grant not found.'});
        return;
      }
      const now = new Date().toISOString();
      await db
        .update(departmentDataAccessRequests)
        .set({status: 'revoked', revokedAt: now, revokedById: actor.id})
        .where(eq(departmentDataAccessRequests.id, grantId));
      void recordComplianceAudit({
        req,
        actorUserId: actor.id,
        targetUserId: target.id,
        category: 'identity_access',
        action: 'admin_data_access_revoked',
        summary: `Staff (${actor.role}) revoked department data access grant #${grantId} (${existing.scope}) for account #${target.id}.`,
      });
      res.json({ok: true});
    },
  );

  // Admin & authorized Manager: Delete a user account
  app.delete(
    '/api/admin/users/:id',
    requireAuth,
    requireRight('canManageUsers'),
    async (req: AuthenticatedRequest, res: Response) => {
      const actor = req.user!;
      const targetId = Number(req.params.id);
      if (!Number.isFinite(targetId)) {
        res.status(400).json({error: 'Invalid user ID'});
        return;
      }

      const target = (await db.select().from(users).where(eq(users.id, targetId)))[0];
      if (!target) {
        res.status(404).json({error: 'User not found'});
        return;
      }
      const primaryAdminId = await getPrimaryAdminId();
      if (targetId === actor.id || (primaryAdminId !== null && target.id === primaryAdminId)) {
        res.status(403).json({
          error: 'The primary centre administrator or your currently signed-in account cannot be deleted here.',
        });
        return;
      }
      if (actor.role !== 'admin' && (target.role === 'admin' || target.role === 'manager')) {
        res.status(403).json({
          error: 'Only administrators can delete administrator or centre manager accounts.',
        });
        return;
      }

      await Promise.race([
        sendPushToUsers(
          [targetId],
          {
            title: 'Account Removed',
            body: 'Your account has been removed by a centre administrator.',
            url: '/',
            tag: `account-deleted-${targetId}`,
          },
          {skipIfActive: false, alwaysShow: true, allowBlocked: true},
        ).catch(() => 0),
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
      await revokeAllUserSessions(targetId);
      disconnectUserSockets(targetId, 'Account removed by administrator');
      deleteOldAvatarFile(target.avatarUrl);
      await cleanupUserFaceFiles(targetId, target.faceReferenceUrl);
      await cleanupUserIdDocFiles(targetId);
      (await db.delete(users).where(eq(users.id, targetId)));
      void recordComplianceAudit({
        req,
        actorUserId: actor.id,
        targetUserId: null,
        category: 'erasure',
        action: 'admin_user_deleted',
        summary: `Permanently erased ${target.role} account #${targetId} and its saved face and ID photos.`,
      });
      res.json({ok: true});
    },
  );

  // Admin & authorized Manager: Delete text message (messages with uploaded media can only be deleted by the sender)
  app.delete(
    '/api/admin/messages/:id',
    requireAuth,
    requireRight('canModerateMessages'),
    async (req: AuthenticatedRequest, res: Response) => {
      const msgId = Number(req.params.id);
      const msg = (await db.select().from(messages).where(eq(messages.id, msgId)))[0];
      if (!msg) {
        res.status(404).json({error: 'Message not found'});
        return;
      }
      const linkedMedia = (await db
        .select({id: mediaAssets.id})
        .from(mediaAssets)
        .where(eq(mediaAssets.messageId, msg.id)))[0];
      if ((linkedMedia || msg.attachmentUrl) && msg.senderId !== req.user!.id) {
        res.status(403).json({
          error: 'Uploaded multimedia can only be deleted by the original sender.',
        });
        return;
      }
      const dept = (await db.select().from(departments).where(eq(departments.id, msg.channelId)))[0];
      await unlinkMediaForMessage(msg.id);
      (await db.delete(messages).where(eq(messages.id, msgId)));
      if (dept) {
        await broadcastMessageDeleted({
          messageId: msg.id,
          channelId: dept.id,
          channelIsGeneral: dept.isGeneral,
          citizenId: msg.citizenId,
        });
      }
      res.json({ok: true});
    },
  );

  // Admin & authorized Manager: Broadcast Announcement to #general (if created) + Web Push + Email
  app.post(
    '/api/admin/broadcast',
    requireAuth,
    requireRight('canSendBroadcasts'),
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const {title, content, sendEmail} = req.body as {
        title?: string;
        content?: string;
        sendEmail?: boolean;
      };

      const branding = await getBrandingPayload();
      const cleanTitle = (title || '').trim() || `${branding.appName} Announcement`;
      const cleanContent = (content || '').trim();
      if (!cleanContent) {
        res.status(400).json({error: 'Announcement message is required.'});
        return;
      }

      const broadcastCheck = validateCleanFields([
        {label: 'Announcement title', value: cleanTitle},
        {label: 'Announcement message', value: cleanContent},
      ]);
      if (!broadcastCheck.allowed) {
        res.status(400).json({error: broadcastCheck.reason});
        return;
      }

      const general = await getDepartmentBySlug('general');
      if (!general && !await isWebPushConfigured() && !(sendEmail && await isEmailConfigured())) {
        res.status(400).json({
          error:
            'No #general chatroom exists yet. Create #general under Centre Chatrooms first, or enable Web Push / SMTP.',
        });
        return;
      }

      let hydrated: HydratedMessage | null = null;
      if (general) {
        const inserted = (await db
          .insert(messages)
          .values({
            channelId: general.id,
            senderId: user.id,
            citizenId: null,
            content: `${cleanTitle}\n${cleanContent}`,
            status: 'open',
            createdAt: new Date().toISOString(),
          })
          .returning())[0];

        [hydrated] = await hydrateMessages([inserted], general.slug);
        if (hydrated) {
          await broadcastNewMessage(hydrated, true);
        }
      }

      const allUsers = (await db.select().from(users).where(eq(users.isBlocked, false)));
      let pushTargetIds = allUsers.map((u) => u.id);
      if (general && !general.isPublic) {
        const memberIds = (await db
          .select({userId: roomMembers.userId})
          .from(roomMembers)
          .where(eq(roomMembers.channelId, general.id)))
          .map((m) => m.userId);
        const adminIds = allUsers.filter((u) => u.role === 'admin').map((u) => u.id);
        pushTargetIds = Array.from(new Set([...memberIds, ...adminIds]));
      }
      const pushSent = await sendPushToUsers(pushTargetIds, {
        title: cleanTitle,
        body: cleanContent.slice(0, 120),
        url: general ? '/channels/general' : '/centre',
        channelSlug: general ? 'general' : undefined,
      });

      let emailsQueued = 0;
      if (sendEmail) {
        for (const recipient of allUsers) {
          if (recipient.emailNotifications) {
            emailsQueued += 1;
            void sendEmailNotification({
              to: recipient.email,
              subject: `[${branding.appName}] ${cleanTitle}`,
              text: cleanContent,
              html: `<h3>${escapeHtml(cleanTitle)}</h3><p>${escapeHtml(cleanContent)}</p>`,
            });
          }
        }
      }

      res.status(201).json({
        message: hydrated,
        pushSent,
        emailsQueued,
      });
    },
  );

  // Self-service account deletion: list eligible role-transfer candidates (or resolve identifier)
  app.get(
    '/api/auth/transfer-candidates',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role !== 'admin' && user.role !== 'department') {
        res.status(403).json({error: 'Only administrators or department officers can view role handover candidates.'});
        return;
      }
      const identifier = String(req.query.identifier || '').trim();

      if (identifier) {
        const target = await findUserByIdentifier(identifier);
        if (!target || target.isBlocked || target.id === user.id) {
          res.status(404).json({error: 'No active other user account matches that identifier.'});
          return;
        }
        if (user.role === 'department' && target.role === 'admin') {
          res.status(403).json({error: 'Cannot transfer department role to the primary administrator.'});
          return;
        }
        res.json({
          candidate: {
            id: target.id,
            name: target.name,
            email: target.email,
            phone: maskPiiValue(target.phone, 'phone'),
            nationalId: maskPiiValue(target.nationalId, 'id'),
            role: target.role,
            departmentId: target.departmentId,
          },
        });
        return;
      }

      if (user.role === 'admin') {
        const rows = (await db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            phone: users.phone,
            nationalId: users.nationalId,
            role: users.role,
            departmentId: users.departmentId,
          })
          .from(users)
          .where(and(sql`${users.id} != ${user.id}`, eq(users.isBlocked, false))));
        const otherAdmins = rows.filter((r) => r.role === 'admin').length;
        res.json({
          candidates: rows.map((r) => ({
            ...r,
            phone: maskPiiValue(r.phone, 'phone'),
            nationalId: maskPiiValue(r.nationalId, 'id'),
          })),
          otherManagersCount: otherAdmins,
        });
        return;
      }

      if (user.role === 'department' && user.departmentId) {
        const rows = (await db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            phone: users.phone,
            nationalId: users.nationalId,
            role: users.role,
            departmentId: users.departmentId,
          })
          .from(users)
          .where(
            and(
              sql`${users.id} != ${user.id}`,
              eq(users.isBlocked, false),
              eq(users.role, 'department'),
              eq(users.departmentId, user.departmentId),
            ),
          ));
        res.json({
          candidates: rows.map((r) => ({
            ...r,
            phone: maskPiiValue(r.phone, 'phone'),
            nationalId: maskPiiValue(r.nationalId, 'id'),
          })),
          otherManagersCount: rows.length,
        });
        return;
      }

      res.json({candidates: [], otherManagersCount: 0});
    },
  );

  // Self-service account deletion with transactional role transfer logic
  app.delete(
    '/api/auth/account',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const {currentPassword, transferToUserId, transferToIdentifier} = req.body as {
        currentPassword?: string;
        transferToUserId?: number;
        transferToIdentifier?: string;
      };

      if (!currentPassword) {
        res.status(400).json({error: 'Enter your current password to delete your account.'});
        return;
      }

      const row = (await db.select().from(users).where(eq(users.id, user.id)))[0];
      if (!row) {
        res.status(404).json({error: 'Account not found.'});
        return;
      }

      const valid = await verifyPassword(currentPassword, row.passwordHash);
      if (!valid) {
        res.status(401).json({error: 'Current password is incorrect.'});
        return;
      }

      let resolvedTarget: typeof users.$inferSelect | null = null;
      if (transferToUserId) {
        resolvedTarget = (await db.select().from(users).where(eq(users.id, Number(transferToUserId))))[0] ?? null;
      } else if (transferToIdentifier && transferToIdentifier.trim()) {
        resolvedTarget = await findUserByIdentifier(transferToIdentifier.trim());
      }

      if ((transferToUserId || transferToIdentifier?.trim()) && (!resolvedTarget || resolvedTarget.isBlocked || resolvedTarget.id === user.id)) {
        res.status(400).json({error: 'Selected transfer user is invalid, blocked, or matches your own account.'});
        return;
      }

      if (user.role === 'admin') {
        const otherAdmins = (await db
          .select({id: users.id})
          .from(users)
          .where(and(eq(users.role, 'admin'), sql`${users.id} != ${user.id}`, eq(users.isBlocked, false))));
        if (otherAdmins.length === 0 && !resolvedTarget) {
          res.status(400).json({
            error: 'No other administrator exists. Transfer the administrator role to another active user before deleting this account.',
          });
          return;
        }
      }

      if (user.role === 'department') {
        if (!user.departmentId) {
          res.status(400).json({error: 'No assigned department found on this account.'});
          return;
        }
        const otherOfficers = (await db
          .select({id: users.id})
          .from(users)
          .where(
            and(
              eq(users.role, 'department'),
              eq(users.departmentId, user.departmentId),
              sql`${users.id} != ${user.id}`,
              eq(users.isBlocked, false),
            ),
          ));
        if (resolvedTarget && resolvedTarget.role === 'admin') {
          res.status(400).json({error: 'Cannot transfer department role to the primary administrator.'});
          return;
        }
        if (otherOfficers.length === 0 && !resolvedTarget) {
          res.status(400).json({
            error: 'No other officer manages this desk. Transfer your department role to another active user before deleting this account.',
          });
          return;
        }
      }

      // Clean up uploaded media files attached to messages that will cascade-delete
      const userMsgs = (await db
        .select({id: messages.id})
        .from(messages)
        .where(or(eq(messages.senderId, user.id), eq(messages.citizenId, user.id))));
      for (const m of userMsgs) {
        await unlinkMediaForMessage(m.id);
      }

      const faceSnapshotsToDelete = (await db
        .select({snapshotUrl: faceVerifications.snapshotUrl})
        .from(faceVerifications)
        .where(eq(faceVerifications.userId, user.id)))
        .map((f) => f.snapshotUrl)
        .filter((u): u is string => Boolean(u));

      const idDocRowsToDelete = await db
        .select({
          idCardImageUrl: nationalIdVerifications.idCardImageUrl,
          selfieSnapshotUrl: nationalIdVerifications.selfieSnapshotUrl,
        })
        .from(nationalIdVerifications)
        .where(eq(nationalIdVerifications.userId, user.id));
      const idDocsToDelete = [
        ...idDocRowsToDelete.flatMap((r) => [r.idCardImageUrl, r.selfieSnapshotUrl]),
        row.nationalIdCardUrl,
      ];

      await runTransaction(async (tx) => {
        if (user.role === 'admin' && resolvedTarget) {
          (await tx.update(users)
            .set({role: 'admin', departmentId: null})
            .where(eq(users.id, resolvedTarget.id)));
        } else if (user.role === 'department' && user.departmentId && resolvedTarget) {
          (await tx.update(users)
            .set({role: 'department', departmentId: user.departmentId})
            .where(eq(users.id, resolvedTarget.id)));
        }
        (await tx.delete(users).where(eq(users.id, user.id)));
      });

      if (req.authToken) {
        await revokeAccessToken(req.authToken);
      }
      clearSessionCookie(res);
      disconnectUserSockets(user.id, 'Account deleted');
      deleteOldAvatarFile(row.avatarUrl);
      if (row.faceReferenceUrl) {
        await deleteFaceFile(row.faceReferenceUrl);
      }
      for (const snapUrl of faceSnapshotsToDelete) {
        await deleteFaceFile(snapUrl);
      }
      await deleteIdDocFiles(idDocsToDelete);
      if (user.departmentId) {
        broadcastDepartmentUpdated(user.departmentId);
      }
      void recordComplianceAudit({
        req,
        actorUserId: null,
        targetUserId: null,
        category: 'erasure',
        action: 'self_account_deleted',
        summary: `Account holder completed permanent self-service erasure for ${user.role} account #${user.id}${resolvedTarget ? ` (transferred role to #${resolvedTarget.id})` : ''}.`,
      });
      res.json({ok: true, transferredTo: resolvedTarget ? resolvedTarget.name : null});
    },
  );

  // Signed-in user: list personal data download requests & one-time download state
  app.get(
    '/api/auth/data-export-requests',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const rows = await db
        .select()
        .from(dataExportRequests)
        .where(eq(dataExportRequests.userId, req.user!.id))
        .orderBy(desc(dataExportRequests.id))
        .limit(20);

      const reviewerIds = Array.from(
        new Set(rows.map((r) => r.reviewedById).filter((id): id is number => Boolean(id))),
      );
      const reviewerRows =
        reviewerIds.length > 0
          ? await db
              .select({id: users.id, name: users.name})
              .from(users)
              .where(inArray(users.id, reviewerIds))
          : [];
      const reviewerMap = new Map(reviewerRows.map((r) => [r.id, r.name]));

      res.json({
        requests: rows.map((r) => ({
          ...r,
          reviewerName: r.reviewedById ? reviewerMap.get(r.reviewedById) || null : null,
        })),
      });
    },
  );

  // Signed-in user: submit a request to download personal data (must be approved before one-time download)
  app.post(
    '/api/auth/data-export-requests',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const existingActive = (await db
        .select({id: dataExportRequests.id, status: dataExportRequests.status})
        .from(dataExportRequests)
        .where(
          and(
            eq(dataExportRequests.userId, user.id),
            inArray(dataExportRequests.status, ['pending', 'approved']),
          ),
        )
        .orderBy(desc(dataExportRequests.id))
        .limit(1))[0];

      if (existingActive?.status === 'pending') {
        res.status(409).json({
          error: 'You already have a pending request to download your data awaiting admin or manager approval.',
        });
        return;
      }
      if (existingActive?.status === 'approved') {
        res.status(409).json({
          error: 'Your data download request is already approved. Use your one-time download button below.',
        });
        return;
      }

      const {reason} = (req.body || {}) as {reason?: string};
      const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 240) : '';
      const now = new Date().toISOString();

      const created = (await db
        .insert(dataExportRequests)
        .values({
          userId: user.id,
          reason: cleanReason,
          status: 'pending',
          reviewNote: '',
          createdAt: now,
          downloadCount: 0,
        })
        .returning())[0];

      broadcastDataExportUpdated(user.id);
      void recordComplianceAudit({
        req,
        actorUserId: user.id,
        targetUserId: user.id,
        category: 'data_export',
        action: 'personal_data_export_requested',
        summary: `Account holder submitted personal data download request #${created.id} for admin/manager approval.`,
      });

      const branding = await getBrandingPayload();
      const reviewers = (await db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          role: users.role,
          permissions: users.permissions,
          emailNotifications: users.emailNotifications,
        })
        .from(users)
        .where(and(eq(users.isBlocked, false), inArray(users.role, ['admin', 'manager']))))
        .filter((r) => r.role === 'admin' || parsePermissions(r.permissions).canManageUsers);

      const notifyIds = reviewers.map((r) => r.id).filter((id) => id !== user.id);
      if (notifyIds.length > 0) {
        void sendPushToUsers(notifyIds, {
          title: `${branding.appName}: Data Download Request`,
          body: `${user.name} requested to download their personal data.`,
          url: '/admin/verifications',
          tag: 'admin-verifications',
        });
      }
      for (const reviewer of reviewers) {
        if (reviewer.id !== user.id && reviewer.emailNotifications) {
          void sendEmailNotification({
            to: reviewer.email,
            subject: `[${branding.appName}] Personal Data Download Request from ${user.name}`,
            text: `Hello ${reviewer.name},\n\n${user.name} requested approval to download their personal data once.${cleanReason ? ` Note: ${cleanReason}` : ''} Review this request in Admin Console -> Users.`,
            html: `<p>Hello <strong>${escapeHtml(reviewer.name)}</strong>,</p><p><strong>${escapeHtml(user.name)}</strong> submitted a request to download their personal data once.${cleanReason ? ` Reason: <em>${escapeHtml(cleanReason)}</em>` : ''}</p><p>Review this request in <strong>Admin Console &rarr; Users</strong>.</p>`,
          });
        }
      }

      res.status(201).json({request: created});
    },
  );

  // Signed-in user: cancel own pending data download request
  app.delete(
    '/api/auth/data-export-requests/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const requestId = Number(req.params.id);
      if (!Number.isFinite(requestId)) {
        res.status(400).json({error: 'Invalid request ID.'});
        return;
      }

      const existing = (await db
        .select()
        .from(dataExportRequests)
        .where(eq(dataExportRequests.id, requestId)))[0];
      if (!existing || existing.userId !== req.user!.id) {
        res.status(404).json({error: 'Data export request not found.'});
        return;
      }
      if (existing.status !== 'pending') {
        res.status(400).json({error: 'Only pending requests can be cancelled.'});
        return;
      }

      await db.delete(dataExportRequests).where(eq(dataExportRequests.id, requestId));
      broadcastDataExportUpdated(req.user!.id);
      res.json({ok: true});
    },
  );

  // Account holder: inspect recent/active department data access grants on their account
  app.get('/api/auth/me/data-access', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    await revokeExpiredDepartmentDataAccessGrants();
    const nowIso = new Date().toISOString();
    const rows = await db
      .select({
        id: departmentDataAccessRequests.id,
        channelId: departmentDataAccessRequests.channelId,
        requestedById: departmentDataAccessRequests.requestedById,
        citizenId: departmentDataAccessRequests.citizenId,
        scope: departmentDataAccessRequests.scope,
        purpose: departmentDataAccessRequests.purpose,
        reason: departmentDataAccessRequests.reason,
        status: departmentDataAccessRequests.status,
        decisionMode: departmentDataAccessRequests.decisionMode,
        decisionNote: departmentDataAccessRequests.decisionNote,
        expiresAt: departmentDataAccessRequests.expiresAt,
        revokedAt: departmentDataAccessRequests.revokedAt,
        revokedById: departmentDataAccessRequests.revokedById,
        accessCount: departmentDataAccessRequests.accessCount,
        lastAccessedAt: departmentDataAccessRequests.lastAccessedAt,
        createdAt: departmentDataAccessRequests.createdAt,
        channelSlug: departments.slug,
        channelName: departments.name,
        channelShortCode: departments.shortCode,
      })
      .from(departmentDataAccessRequests)
      .innerJoin(departments, eq(departmentDataAccessRequests.channelId, departments.id))
      .where(eq(departmentDataAccessRequests.citizenId, user.id))
      .orderBy(desc(departmentDataAccessRequests.id))
      .limit(40);

    const requesterIds = Array.from(new Set(rows.map((r) => r.requestedById)));
    const requesterRows =
      requesterIds.length > 0
        ? await db.select({id: users.id, name: users.name}).from(users).where(inArray(users.id, requesterIds))
        : [];
    const requesterMap = new Map(requesterRows.map((u) => [u.id, u.name]));

    res.json({
      grants: rows.map((r) => ({
        ...r,
        requestedByName: requesterMap.get(r.requestedById) || null,
        isActive: r.status === 'approved' && !r.revokedAt && r.expiresAt > nowIso,
      })),
    });
  });

  // Account holder: immediately revoke an active department temporary data access grant on their own account
  app.post(
    '/api/auth/me/data-access/:grantId/revoke',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const grantId = Number(req.params.grantId);
      if (!Number.isFinite(grantId)) {
        res.status(400).json({error: 'Invalid access grant ID.'});
        return;
      }

      const existing = (await db
        .select()
        .from(departmentDataAccessRequests)
        .where(
          and(
            eq(departmentDataAccessRequests.id, grantId),
            eq(departmentDataAccessRequests.citizenId, user.id),
          ),
        )
        .limit(1))[0];
      if (!existing) {
        res.status(404).json({error: 'Department data access record not found.'});
        return;
      }
      if (existing.status !== 'approved' || existing.revokedAt) {
        res.json({ok: true, grant: existing});
        return;
      }

      const nowIso = new Date().toISOString();
      const updated = (await db
        .update(departmentDataAccessRequests)
        .set({
          status: 'revoked',
          revokedAt: nowIso,
          revokedById: user.id,
        })
        .where(
          and(
            eq(departmentDataAccessRequests.id, grantId),
            eq(departmentDataAccessRequests.citizenId, user.id),
          ),
        )
        .returning())[0];

      void recordComplianceAudit({
        req,
        actorUserId: user.id,
        targetUserId: user.id,
        category: 'identity_access',
        action: 'department_data_access_revoked',
        summary: `Account holder ${user.name} (#${user.id}) revoked temporary ${existing.scope} data access grant #${grantId} for department #${existing.channelId}.`,
      });

      broadcastDepartmentDataAccessUpdated({
        channelId: existing.channelId,
        citizenId: user.id,
        requestId: grantId,
      });

      res.json({ok: true, grant: updated});
    },
  );

  // Data subject access & portability export (requires admin/manager approval; strictly one download per approval)
  app.get('/api/auth/my-data-export', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const rawRequestId = Number(req.query.requestId);
    const requestedId = Number.isFinite(rawRequestId) && rawRequestId > 0 ? rawRequestId : null;
    const now = new Date().toISOString();

    const claimResult = await runTransaction(async (tx) => {
      const [row] = await tx.select().from(users).where(eq(users.id, user.id)).limit(1);
      if (!row) {
        return {status: 'no_user' as const};
      }

      const targetReq = requestedId
        ? (await tx
            .select()
            .from(dataExportRequests)
            .where(and(eq(dataExportRequests.id, requestedId), eq(dataExportRequests.userId, user.id)))
            .limit(1))[0]
        : (await tx
            .select()
            .from(dataExportRequests)
            .where(and(eq(dataExportRequests.userId, user.id), eq(dataExportRequests.status, 'approved')))
            .orderBy(desc(dataExportRequests.id))
            .limit(1))[0];

      if (!targetReq) {
        const latestReq = (await tx
          .select({status: dataExportRequests.status})
          .from(dataExportRequests)
          .where(eq(dataExportRequests.userId, user.id))
          .orderBy(desc(dataExportRequests.id))
          .limit(1))[0];
        return {
          status: latestReq?.status === 'downloaded' ? ('already_downloaded' as const) : ('not_approved' as const),
        };
      }

      if (targetReq.status === 'downloaded' || targetReq.downloadCount > 0 || targetReq.downloadedAt) {
        return {status: 'already_downloaded' as const};
      }
      if (targetReq.status !== 'approved') {
        return {status: 'not_approved' as const};
      }

      const claimed = (await tx
        .update(dataExportRequests)
        .set({
          status: 'downloaded',
          downloadedAt: now,
          downloadCount: sql`${dataExportRequests.downloadCount} + 1`,
        })
        .where(
          and(
            eq(dataExportRequests.id, targetReq.id),
            eq(dataExportRequests.userId, user.id),
            eq(dataExportRequests.status, 'approved'),
            eq(dataExportRequests.downloadCount, 0),
          ),
        )
        .returning())[0];

      if (!claimed) {
        return {status: 'already_downloaded' as const};
      }

      return {status: 'claimed' as const, row, claimed};
    });

    if (claimResult.status === 'no_user') {
      res.status(404).json({error: 'Account not found.'});
      return;
    }
    if (claimResult.status === 'already_downloaded') {
      res.status(403).json({
        error: 'Your approved personal data download can only be used once. Submit a new request if you need another copy.',
      });
      return;
    }
    if (claimResult.status !== 'claimed' || !claimResult.row || !claimResult.claimed) {
      res.status(403).json({
        error: 'Your data export must be approved by an administrator or centre manager before downloading.',
      });
      return;
    }

    const row = claimResult.row;
    const claimed = claimResult.claimed;

    const [
      joinedDepts,
      devices,
      sessions,
      phoneReqs,
      nidVerifs,
      faceVerifs,
      rsvps,
      userMessages,
      userMedia,
      exportReqHistory,
      deptAccessHistory,
    ] = await Promise.all([
      db
        .select({
          departmentId: departments.id,
          departmentName: departments.name,
          departmentSlug: departments.slug,
          shortCode: departments.shortCode,
          joinedAt: userDepartments.createdAt,
        })
        .from(userDepartments)
        .innerJoin(departments, eq(userDepartments.departmentId, departments.id))
        .where(eq(userDepartments.userId, user.id)),
      db
        .select({
          id: userDevices.id,
          deviceName: userDevices.deviceName,
          browser: userDevices.browser,
          os: userDevices.os,
          verifiedVia: userDevices.verifiedVia,
          firstSeenAt: userDevices.firstSeenAt,
          lastSeenAt: userDevices.lastSeenAt,
          lastVerifiedAt: userDevices.lastVerifiedAt,
          revokedAt: userDevices.revokedAt,
        })
        .from(userDevices)
        .where(eq(userDevices.userId, user.id))
        .orderBy(desc(userDevices.lastSeenAt)),
      db
        .select({
          id: userSessions.id,
          deviceName: userSessions.deviceName,
          browser: userSessions.browser,
          os: userSessions.os,
          ipAddress: userSessions.ipAddress,
          lastActiveAt: userSessions.lastActiveAt,
          revokedAt: userSessions.revokedAt,
          revokedReason: userSessions.revokedReason,
          createdAt: userSessions.createdAt,
        })
        .from(userSessions)
        .where(eq(userSessions.userId, user.id))
        .orderBy(desc(userSessions.id)),
      db
        .select({
          id: phoneChangeRequests.id,
          currentPhone: phoneChangeRequests.currentPhone,
          newPhone: phoneChangeRequests.newPhone,
          reason: phoneChangeRequests.reason,
          status: phoneChangeRequests.status,
          reviewNote: phoneChangeRequests.reviewNote,
          createdAt: phoneChangeRequests.createdAt,
          reviewedAt: phoneChangeRequests.reviewedAt,
        })
        .from(phoneChangeRequests)
        .where(eq(phoneChangeRequests.userId, user.id))
        .orderBy(desc(phoneChangeRequests.id)),
      db
        .select({
          id: nationalIdVerifications.id,
          nationalIdNumber: nationalIdVerifications.nationalIdNumber,
          idKind: nationalIdVerifications.idKind,
          status: nationalIdVerifications.status,
          decisionMode: nationalIdVerifications.decisionMode,
          summary: nationalIdVerifications.summary,
          consentAcceptedAt: nationalIdVerifications.consentAcceptedAt,
          photoDeletedAt: nationalIdVerifications.photoDeletedAt,
          photoDeletionReason: nationalIdVerifications.photoDeletionReason,
          reviewNote: nationalIdVerifications.reviewNote,
          createdAt: nationalIdVerifications.createdAt,
          reviewedAt: nationalIdVerifications.reviewedAt,
          completedAt: nationalIdVerifications.completedAt,
        })
        .from(nationalIdVerifications)
        .where(eq(nationalIdVerifications.userId, user.id))
        .orderBy(desc(nationalIdVerifications.id)),
      db
        .select({
          id: faceVerifications.id,
          purpose: faceVerifications.purpose,
          status: faceVerifications.status,
          method: faceVerifications.method,
          summary: faceVerifications.summary,
          reviewNote: faceVerifications.reviewNote,
          createdAt: faceVerifications.createdAt,
          reviewedAt: faceVerifications.reviewedAt,
          completedAt: faceVerifications.completedAt,
        })
        .from(faceVerifications)
        .where(eq(faceVerifications.userId, user.id))
        .orderBy(desc(faceVerifications.id)),
      db
        .select({
          eventId: centreEvents.id,
          title: centreEvents.title,
          eventDate: centreEvents.eventDate,
          location: centreEvents.location,
          rsvpAt: eventRsvps.createdAt,
        })
        .from(eventRsvps)
        .innerJoin(centreEvents, eq(eventRsvps.eventId, centreEvents.id))
        .where(eq(eventRsvps.userId, user.id)),
      db
        .select({
          id: messages.id,
          channelId: messages.channelId,
          channelName: departments.name,
          channelSlug: departments.slug,
          senderId: messages.senderId,
          citizenId: messages.citizenId,
          content: messages.content,
          attachmentType: messages.attachmentType,
          attachmentName: messages.attachmentName,
          attachmentSize: messages.attachmentSize,
          status: messages.status,
          createdAt: messages.createdAt,
          editedAt: messages.editedAt,
        })
        .from(messages)
        .innerJoin(departments, eq(messages.channelId, departments.id))
        .where(or(eq(messages.senderId, user.id), eq(messages.citizenId, user.id)))
        .orderBy(desc(messages.id))
        .limit(1000),
      db
        .select({
          id: mediaAssets.id,
          messageId: mediaAssets.messageId,
          mediaKind: mediaAssets.mediaKind,
          originalName: mediaAssets.originalName,
          mimeType: mediaAssets.mimeType,
          sizeBytes: mediaAssets.sizeBytes,
          createdAt: mediaAssets.createdAt,
        })
        .from(mediaAssets)
        .where(or(eq(mediaAssets.senderId, user.id), eq(mediaAssets.citizenId, user.id)))
        .orderBy(desc(mediaAssets.id))
        .limit(500),
      db
        .select({
          id: dataExportRequests.id,
          status: dataExportRequests.status,
          reason: dataExportRequests.reason,
          reviewNote: dataExportRequests.reviewNote,
          createdAt: dataExportRequests.createdAt,
          reviewedAt: dataExportRequests.reviewedAt,
          downloadedAt: dataExportRequests.downloadedAt,
          downloadCount: dataExportRequests.downloadCount,
        })
        .from(dataExportRequests)
        .where(eq(dataExportRequests.userId, user.id))
        .orderBy(desc(dataExportRequests.id))
        .limit(20),
      db
        .select({
          id: departmentDataAccessRequests.id,
          departmentName: departments.name,
          departmentShortCode: departments.shortCode,
          scope: departmentDataAccessRequests.scope,
          purpose: departmentDataAccessRequests.purpose,
          reason: departmentDataAccessRequests.reason,
          status: departmentDataAccessRequests.status,
          decisionMode: departmentDataAccessRequests.decisionMode,
          createdAt: departmentDataAccessRequests.createdAt,
          expiresAt: departmentDataAccessRequests.expiresAt,
          revokedAt: departmentDataAccessRequests.revokedAt,
          accessCount: departmentDataAccessRequests.accessCount,
        })
        .from(departmentDataAccessRequests)
        .innerJoin(departments, eq(departmentDataAccessRequests.channelId, departments.id))
        .where(eq(departmentDataAccessRequests.citizenId, user.id))
        .orderBy(desc(departmentDataAccessRequests.id))
        .limit(50),
    ]);

    const branding = await getBrandingPayload();
    const profile = await serializeUser(row);

    broadcastDataExportUpdated(user.id);
    void recordComplianceAudit({
      req,
      actorUserId: user.id,
      targetUserId: user.id,
      category: 'data_export',
      action: 'personal_data_exported',
      summary: `Account holder completed one-time personal data export for approved request #${claimed.id} (${userMessages.length} messages, ${nidVerifs.length} ID records).`,
    });

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', 'attachment; filename="huduma-hub-personal-data.json"');
    res.json({
      exportedAt: now,
      exportRequestId: claimed.id,
      legalBasis: 'Kenya Data Protection Act, 2019 — Section 26 (Right of Access) & Section 38 (Data Portability)',
      centre: {
        name: branding.centerName,
        location: branding.centerLocation,
        dpoName: branding.dpoName,
        dpoEmail: branding.dpoEmail,
        dpoPhone: branding.dpoPhone,
        odpcRegistrationNumber: branding.odpcRegistrationNumber,
      },
      profile,
      consents: {
        consentVersion: profile.consentVersion || null,
        termsAcceptedAt: profile.termsAcceptedAt,
        privacyAcceptedAt: profile.privacyAcceptedAt,
        biometricConsentAt: profile.biometricConsentAt,
      },
      joinedDepartments: joinedDepts,
      linkedDevices: devices,
      sessions,
      phoneChangeRequests: phoneReqs,
      nationalIdVerifications: nidVerifs.map((v) => ({
        ...v,
        summary: v.summary ? stripBiometricPercentageText(v.summary) : v.summary,
      })),
      faceVerifications: faceVerifs.map((v) => ({
        ...v,
        summary: v.summary ? stripBiometricPercentageText(v.summary) : v.summary,
      })),
      dataExportRequests: exportReqHistory,
      departmentDataAccessLogs: deptAccessHistory,
      eventRsvps: rsvps,
      messages: userMessages,
      uploadedAttachmentsMetadata: userMedia,
    });
  });

  // Admin & authorized Manager: Read immutable Kenya DPA compliance & identity access audit trail
  app.get('/api/admin/compliance-audit', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.user!;
    if (!hasAdminRight(actor, 'canManageUsers') && !hasAdminRight(actor, 'canManageSettings')) {
      res.status(403).json({error: 'You do not have permission to view the compliance audit log.'});
      return;
    }
    const rawLimit = Number(req.query.limit || 80);
    const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(10, Math.floor(rawLimit))) : 80;
    const rows = await db
      .select()
      .from(complianceAuditLogs)
      .orderBy(desc(complianceAuditLogs.id))
      .limit(limit);

    const userIds = Array.from(
      new Set(
        rows
          .flatMap((r) => [r.actorUserId, r.targetUserId])
          .filter((id): id is number => typeof id === 'number' && id > 0),
      ),
    );
    const userMap = new Map<number, {name: string; role: UserRole}>();
    if (userIds.length > 0) {
      const userRows = await db
        .select({id: users.id, name: users.name, role: users.role})
        .from(users)
        .where(inArray(users.id, userIds));
      for (const u of userRows) {
        userMap.set(u.id, {name: u.name, role: u.role});
      }
    }

    res.json({
      logs: rows.map((r) => {
        const actorInfo = r.actorUserId ? userMap.get(r.actorUserId) : undefined;
        const targetInfo = r.targetUserId ? userMap.get(r.targetUserId) : undefined;
        return {
          id: r.id,
          category: r.category,
          action: r.action,
          summary: r.summary,
          ipAddress: r.ipAddress,
          createdAt: r.createdAt,
          actorUserId: r.actorUserId,
          actorName: actorInfo?.name || (r.actorUserId ? `Deleted user #${r.actorUserId}` : 'System'),
          actorRole: actorInfo?.role || null,
          targetUserId: r.targetUserId,
          targetName: targetInfo?.name || (r.targetUserId ? `User #${r.targetUserId}` : null),
        };
      }),
    });
  });

  // Admin & authorized Manager: Configure app settings (SMTP, webpush, theme, face verification, DPO & ODPC compliance)
  app.get('/api/admin/config', requireAuth, requireRight('canManageSettings'), async (_req: AuthenticatedRequest, res: Response) => {
    if (await isWebPushConfigured()) {
      await initWebPush();
    }
    const cfg = await getAppConfigMap();
    const theme = await getThemePayload();
    const faceVerificationMode = await getFaceVerificationMode();
    const faceAuthEnabled = await getFaceAuthEnabled();
    const enforceSignupIdVerification = await getEnforceSignupIdVerification();
    const citizenToCitizenDmEnabled = await getCitizenToCitizenDmEnabled();
    const webpushStatus = await getWebPushAdminStatus();
    const emailSupported = await isEmailConfigured();
    const smtpTestStatus = await getSmtpTestStatus();
    res.json({
      smtpHost: cfg.smtp_host || '',
      smtpPort: cfg.smtp_port || '587',
      smtpUser: cfg.smtp_user || '',
      hasSmtpPassword: Boolean((decryptText(cfg.smtp_pass || '') || process.env.SMTP_PASS || '').trim()),
      smtpFrom: cfg.smtp_from || '',
      smtpSecure: cfg.smtp_secure === 'true',
      emailEnabled: cfg.email_enabled !== undefined ? cfg.email_enabled === 'true' : Boolean(process.env.SMTP_HOST?.trim()),
      webpushEnabled: cfg.webpush_enabled !== undefined ? cfg.webpush_enabled === 'true' : true,
      vapidSubject: cfg.vapid_subject || process.env.VAPID_SUBJECT || '',
      themeMode: theme.mode,
      themeForced: theme.forced,
      faceVerificationMode,
      faceAuthEnabled,
      enforceSignupIdVerification,
      citizenToCitizenDmEnabled,
      faceVerificationAutoSupported: isAutomatedFaceVerificationConfigured(),
      emailSupported,
      ...smtpTestStatus,
      signupEmailVerificationEnabled: emailSupported && smtpTestStatus.smtpTested,
      webpushSupported: await isWebPushConfigured(),
      dpoName: cfg.dpo_name || '',
      dpoEmail: cfg.dpo_email || '',
      dpoPhone: cfg.dpo_phone || '',
      odpcRegistrationNumber: cfg.odpc_registration_number || '',
      ...webpushStatus,
    });
  });

  app.patch(
    '/api/admin/config',
    requireAuth,
    requireRight('canManageSettings'),
    async (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as {
        smtpHost?: string;
        smtpPort?: string;
        smtpUser?: string;
        smtpPass?: string;
        clearSmtpPass?: boolean;
        smtpFrom?: string;
        smtpSecure?: boolean;
        emailEnabled?: boolean;
        webpushEnabled?: boolean;
        vapidSubject?: string;
        themeMode?: string;
        themeForced?: boolean;
        faceVerificationMode?: string;
        faceAuthEnabled?: boolean;
        enforceSignupIdVerification?: boolean;
        citizenToCitizenDmEnabled?: boolean;
        dpoName?: string;
        dpoEmail?: string;
        dpoPhone?: string;
        odpcRegistrationNumber?: string;
      };

      const existingCfg = await getAppConfigMap();

      if (typeof body.smtpPort === 'string' && body.smtpPort.trim()) {
        const portNum = Number(body.smtpPort.trim());
        if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
          res.status(400).json({error: 'SMTP port must be a number between 1 and 65535.'});
          return;
        }
      }

      if (typeof body.dpoEmail === 'string' && body.dpoEmail.trim()) {
        const cleanDpoEmail = body.dpoEmail.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanDpoEmail)) {
          res.status(400).json({error: 'Enter a valid Data Protection Officer (DPO) email address.'});
          return;
        }
      }
      let normalizedDpoPhone: string | undefined;
      if (typeof body.dpoPhone === 'string') {
        const rawDpoPhone = body.dpoPhone.trim();
        if (rawDpoPhone) {
          const check = validateKenyanSupportPhone(rawDpoPhone);
          if (!check.valid) {
            res.status(400).json({error: `DPO phone: ${check.error}`});
            return;
          }
          normalizedDpoPhone = check.normalized;
        } else {
          normalizedDpoPhone = '';
        }
      }

      const nextSubject =
        typeof body.vapidSubject === 'string'
          ? body.vapidSubject.trim()
          : (existingCfg.vapid_subject || process.env.VAPID_SUBJECT || '').trim();
      const nextWebpushEnabled =
        typeof body.webpushEnabled === 'boolean'
          ? body.webpushEnabled
          : existingCfg.webpush_enabled !== undefined
            ? existingCfg.webpush_enabled === 'true'
            : true;

      if (nextSubject && !isValidVapidSubject(nextSubject)) {
        res.status(400).json({
          error: 'Notification contact must be a valid mailto:email@domain or https:// link.',
        });
        return;
      }

      if (typeof body.smtpPort === 'string' && body.smtpPort.trim()) {
        await setAppConfigValue('smtp_port', String(Number(body.smtpPort.trim())));
      }
      if (typeof body.smtpHost === 'string') await setAppConfigValue('smtp_host', body.smtpHost.trim());
      if (typeof body.smtpUser === 'string') await setAppConfigValue('smtp_user', body.smtpUser.trim());
      if (body.clearSmtpPass) {
        await setAppConfigValue('smtp_pass', '');
      } else if (typeof body.smtpPass === 'string' && body.smtpPass.length > 0) {
        await setAppConfigValue('smtp_pass', encryptText(body.smtpPass));
      }
      if (typeof body.smtpFrom === 'string') await setAppConfigValue('smtp_from', body.smtpFrom.trim());
      if (typeof body.smtpSecure === 'boolean') await setAppConfigValue('smtp_secure', body.smtpSecure ? 'true' : 'false');
      if (typeof body.emailEnabled === 'boolean') await setAppConfigValue('email_enabled', body.emailEnabled ? 'true' : 'false');
      if (typeof body.vapidSubject === 'string') {
        await setAppConfigValue('vapid_subject', nextSubject);
      }
      if (typeof body.webpushEnabled === 'boolean') {
        await setAppConfigValue('webpush_enabled', body.webpushEnabled ? 'true' : 'false');
      }
      if (typeof body.themeMode === 'string' && ['light', 'dark', 'system'].includes(body.themeMode)) {
        await setAppConfigValue('theme_mode', body.themeMode);
      }
      if (typeof body.themeForced === 'boolean') await setAppConfigValue('theme_forced', body.themeForced ? 'true' : 'false');
      if (
        typeof body.faceVerificationMode === 'string' &&
        (body.faceVerificationMode === 'auto' || body.faceVerificationMode === 'manual')
      ) {
        await setAppConfigValue('face_verification_mode', body.faceVerificationMode);
      }
      if (typeof body.faceAuthEnabled === 'boolean') {
        await setAppConfigValue('face_auth_enabled', body.faceAuthEnabled ? 'true' : 'false');
      }
      if (typeof body.enforceSignupIdVerification === 'boolean') {
        await setAppConfigValue(
          'enforce_signup_id_verification',
          body.enforceSignupIdVerification ? 'true' : 'false',
        );
      }
      if (typeof body.citizenToCitizenDmEnabled === 'boolean') {
        await setAppConfigValue(
          'citizen_to_citizen_dm_enabled',
          body.citizenToCitizenDmEnabled ? 'true' : 'false',
        );
      }
      if (typeof body.dpoName === 'string') {
        await setAppConfigValue('dpo_name', body.dpoName.trim().slice(0, 120));
      }
      if (typeof body.dpoEmail === 'string') {
        await setAppConfigValue('dpo_email', body.dpoEmail.trim().toLowerCase().slice(0, 160));
      }
      if (normalizedDpoPhone !== undefined) {
        await setAppConfigValue('dpo_phone', normalizedDpoPhone);
      }
      if (typeof body.odpcRegistrationNumber === 'string') {
        await setAppConfigValue(
          'odpc_registration_number',
          body.odpcRegistrationNumber.trim().slice(0, 80),
        );
      }

      resetNotificationTransporter();
      if (nextWebpushEnabled) {
        await initWebPush();
      }
      broadcastConfigUpdated();
      void recordComplianceAudit({
        req,
        actorUserId: req.user!.id,
        targetUserId: null,
        category: 'governance',
        action: 'platform_config_updated',
        summary: 'Updated platform configuration and Kenya Data Protection governance settings.',
      });

      const cfg = await getAppConfigMap();
      const theme = await getThemePayload();
      const faceVerificationMode = await getFaceVerificationMode();
      const faceAuthEnabled = await getFaceAuthEnabled();
      const enforceSignupIdVerification = await getEnforceSignupIdVerification();
      const citizenToCitizenDmEnabled = await getCitizenToCitizenDmEnabled();
      const webpushStatus = await getWebPushAdminStatus();
      const emailSupported = await isEmailConfigured();
      const smtpTestStatus = await getSmtpTestStatus();
      res.json({
        smtpHost: cfg.smtp_host || '',
        smtpPort: cfg.smtp_port || '587',
        smtpUser: cfg.smtp_user || '',
        hasSmtpPassword: Boolean((decryptText(cfg.smtp_pass || '') || process.env.SMTP_PASS || '').trim()),
        smtpFrom: cfg.smtp_from || '',
        smtpSecure: cfg.smtp_secure === 'true',
        emailEnabled: cfg.email_enabled !== undefined ? cfg.email_enabled === 'true' : Boolean(process.env.SMTP_HOST?.trim()),
        webpushEnabled: cfg.webpush_enabled !== undefined ? cfg.webpush_enabled === 'true' : true,
        vapidSubject: cfg.vapid_subject || process.env.VAPID_SUBJECT || '',
        themeMode: theme.mode,
        themeForced: theme.forced,
        faceVerificationMode,
        faceAuthEnabled,
        enforceSignupIdVerification,
        citizenToCitizenDmEnabled,
        faceVerificationAutoSupported: isAutomatedFaceVerificationConfigured(),
        emailSupported,
        ...smtpTestStatus,
        signupEmailVerificationEnabled: emailSupported && smtpTestStatus.smtpTested,
        webpushSupported: await isWebPushConfigured(),
        dpoName: cfg.dpo_name || '',
        dpoEmail: cfg.dpo_email || '',
        dpoPhone: cfg.dpo_phone || '',
        odpcRegistrationNumber: cfg.odpc_registration_number || '',
        ...webpushStatus,
      });
    },
  );

  // Admin & authorized Manager: Verify saved SMTP configuration by sending a live test email
  app.post(
    '/api/admin/config/test-email',
    requireAuth,
    requireRight('canManageSettings'),
    async (req: AuthenticatedRequest, res: Response) => {
      const {recipientEmail} = (req.body || {}) as {recipientEmail?: string};
      const targetEmail = (recipientEmail || req.user!.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
        res.status(400).json({error: 'Enter a valid recipient email address for the SMTP test.'});
        return;
      }

      const branding = await getBrandingPayload();
      const result = await sendSmtpTestEmail({
        to: targetEmail,
        appName: branding.appName,
        branding,
        subject: `[${branding.appName}] SMTP Configuration Test`,
        text: `Your SMTP configuration for ${branding.appName} is verified and working. Sign-up email verification and Email OTP 2FA can now deliver messages.`,
      });

      broadcastConfigUpdated();

      if (!result.ok) {
        res.status(400).json({
          error: result.error || 'SMTP test failed.',
          smtpTested: false,
          emailSupported: await isEmailConfigured(),
          signupEmailVerificationEnabled: false,
        });
        return;
      }

      void recordComplianceAudit({
        req,
        actorUserId: req.user!.id,
        targetUserId: null,
        category: 'governance',
        action: 'smtp_tested',
        summary: `Verified SMTP configuration by sending a test email to ${targetEmail}.`,
      });

      res.json({
        ok: true,
        smtpTested: true,
        smtpTestedAt: result.smtpTestedAt || new Date().toISOString(),
        smtpTestedRecipient: result.smtpTestedRecipient || targetEmail,
        emailSupported: await isEmailConfigured(),
        signupEmailVerificationEnabled: true,
      });
    },
  );

  const adminDbLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 15,
    keyPrefix: 'admin-db',
    keyGenerator: getRateLimitKey,
  });

  // Full Admin only: inspect current database driver, connection summary, migration status, & table counts
  app.get(
    '/api/admin/database',
    requireAuth,
    requireAdmin,
    async (_req: AuthenticatedRequest, res: Response) => {
      try {
        const status = await getDatabaseRuntimeStatus();
        res.json(status);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to inspect database status.',
        });
      }
    },
  );

  // Full Admin only: apply any pending SQL migrations on the active database
  app.post(
    '/api/admin/database/run-migrations',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const migrationRunResult = await runPendingMigrations();
        const status = await getDatabaseRuntimeStatus();
        void recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId: null,
          category: 'governance',
          action: 'database_migrations_executed',
          summary: `Verified & ran database migrations on ${status.driver} (${migrationRunResult.applied.length} applied).`,
        });
        res.json({ok: true, migrationRunResult, status});
      } catch (err) {
        res.status(400).json({error: sanitizePgErrorMessage(err)});
      }
    },
  );

  // Full Admin only: test an external PostgreSQL link without modifying active data
  app.post(
    '/api/admin/database/test',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      const {databaseUrl, sslMode} = (req.body || {}) as {
        databaseUrl?: string;
        sslMode?: string;
      };
      if (typeof databaseUrl !== 'string' || !databaseUrl.trim()) {
        res.status(400).json({error: 'Provide an external PostgreSQL connection URL.'});
        return;
      }
      try {
        const [probe, currentStatus] = await Promise.all([
          testExternalPostgresConnection({
            databaseUrl,
            sslMode: normalizeSslMode(sslMode),
          }),
          getDatabaseRuntimeStatus(),
        ]);
        res.json({
          ...probe,
          sourceDriver: currentStatus.driver,
          sourceTables: currentStatus.summary.totalTables,
          sourceRows: currentStatus.summary.totalRows,
        });
      } catch (err) {
        res.status(400).json({error: sanitizePgErrorMessage(err)});
      }
    },
  );

  // Full Admin only: auto-create DB if absent, run all schema migrations, copy ALL data, and cut over live to PostgreSQL
  app.post(
    '/api/admin/database/migrate-postgres',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      const {databaseUrl, sslMode, autoCreateDatabase, overwriteExisting} = (req.body || {}) as {
        databaseUrl?: string;
        sslMode?: string;
        autoCreateDatabase?: boolean;
        overwriteExisting?: boolean;
      };
      if (typeof databaseUrl !== 'string' || !databaseUrl.trim()) {
        res.status(400).json({error: 'Provide an external PostgreSQL connection URL.'});
        return;
      }
      try {
        const previousDriver = getActiveDbDriver();
        const report = await migrateDatabaseToExternalPostgres({
          databaseUrl,
          sslMode: normalizeSslMode(sslMode),
          autoCreateDatabase: autoCreateDatabase !== false,
          overwriteExisting: Boolean(overwriteExisting),
        });
        await refreshRuntimeCachesAfterDbCutover();
        broadcastConfigUpdated();
        const status = await getDatabaseRuntimeStatus();

        void recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId: null,
          category: 'governance',
          action: 'database_migrated_postgres',
          summary: `Migrated from ${previousDriver} to PostgreSQL (${report.target.host}:${report.target.port}/${report.target.database}${report.createdDatabase ? ', database created automatically' : ''}); copied ${report.totalRowsCopied} rows across ${report.tablesMigrated.length} tables.`,
        });

        res.json({
          ok: true,
          report,
          status,
        });
      } catch (err) {
        if (err instanceof TargetPostgresNotEmptyError) {
          res.status(409).json({
            error: err.message,
            code: 'TARGET_NOT_EMPTY',
            existingTablesCount: err.existingTablesCount,
            existingUsersCount: err.existingUsersCount,
          });
          return;
        }
        res.status(400).json({error: sanitizePgErrorMessage(err)});
      }
    },
  );

  // Full Admin only: back up active PostgreSQL database into the built-in local SQLite file
  app.post(
    '/api/admin/database/backup-to-sqlite',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await backupActivePostgresToLocalSqlite();
        const status = await getDatabaseRuntimeStatus();
        void recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId: null,
          category: 'governance',
          action: 'database_sqlite_backup_created',
          summary: `Backed up active PostgreSQL data into local SQLite (${result.totalRowsCopied} rows across ${result.tablesBackedUp.length} tables).`,
        });
        res.json({
          ok: true,
          report: {
            tablesBackedUp: result.tablesBackedUp,
            totalRowsCopied: result.totalRowsCopied,
            durationMs: result.durationMs,
          },
          status,
        });
      } catch (err) {
        res.status(400).json({error: sanitizePgErrorMessage(err)});
      }
    },
  );

  // Full Admin only: restore the built-in local SQLite backup snapshot back into active PostgreSQL
  app.post(
    '/api/admin/database/restore-from-sqlite',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      if (req.body?.confirm !== true) {
        res.status(400).json({
          error: 'Confirm overwrite before restoring local SQLite backup into PostgreSQL.',
        });
        return;
      }
      try {
        const result = await restoreLocalSqliteBackupToActivePostgres();
        await refreshRuntimeCachesAfterDbCutover();
        broadcastConfigUpdated();
        const status = await getDatabaseRuntimeStatus();
        void recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId: null,
          category: 'governance',
          action: 'database_restored_from_sqlite',
          summary: `Restored local SQLite backup snapshot into active PostgreSQL (${result.totalRowsCopied} rows across ${result.tablesMigrated.length} tables).`,
        });
        res.json({
          ok: true,
          report: {
            tablesMigrated: result.tablesMigrated,
            totalRowsCopied: result.totalRowsCopied,
            durationMs: result.durationMs,
            migrationRunResult: result.migrationRunResult,
          },
          status,
        });
      } catch (err) {
        res.status(400).json({error: sanitizePgErrorMessage(err)});
      }
    },
  );

  // Full Admin only: inspect automatic 24-hour database backup schedule and stored snapshots
  app.get(
    '/api/admin/database/auto-backups',
    requireAuth,
    requireAdmin,
    (_req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(getAutoDbBackupStatus());
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to inspect automatic backups.',
        });
      }
    },
  );

  // Full Admin only: trigger an immediate backup snapshot into the rolling backup directory
  app.post(
    '/api/admin/database/auto-backups/run',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const {entry, status} = await runDatabaseBackupSnapshot('manual');
        void recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId: null,
          category: 'governance',
          action: 'database_auto_backup_created',
          summary: `Created database backup snapshot ${entry.filename} (${entry.driver}, ${entry.sizeBytes} bytes).`,
        });
        res.json({ok: true, entry, status});
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to create database backup snapshot.',
        });
      }
    },
  );

  // Full Admin only: download a validated backup snapshot file
  app.get(
    '/api/admin/database/auto-backups/:filename/download',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    (req: AuthenticatedRequest, res: Response) => {
      const filename = String(req.params.filename || '');
      const resolved = getValidatedBackupFilePath(filename);
      if (!resolved) {
        res.status(404).json({error: 'Backup snapshot not found.'});
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.download(resolved, filename, (err) => {
        if (err && !res.headersSent) {
          res.status(500).json({error: 'Failed to download backup snapshot.'});
        }
      });
    },
  );

  // Full Admin only: delete a validated backup snapshot file
  app.delete(
    '/api/admin/database/auto-backups/:filename',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    (req: AuthenticatedRequest, res: Response) => {
      const filename = String(req.params.filename || '');
      try {
        const deleted = deleteDatabaseBackup(filename);
        if (!deleted) {
          res.status(404).json({error: 'Backup snapshot not found.'});
          return;
        }
        void recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId: null,
          category: 'governance',
          action: 'database_auto_backup_deleted',
          summary: `Deleted database backup snapshot ${filename}.`,
        });
        res.json({ok: true, status: getAutoDbBackupStatus()});
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to delete backup snapshot.',
        });
      }
    },
  );

  // Full Admin only: switch active runtime database back to local SQLite
  app.post(
    '/api/admin/database/switch-sqlite',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const current = await getDatabaseRuntimeStatus();
        if (current.envConfigured) {
          res.status(409).json({
            error:
              'Database engine is pinned via server environment variables (DATABASE_URL / PGHOST / DB_DRIVER). Remove those environment overrides to switch back to local SQLite.',
          });
          return;
        }
        const syncFromPostgresFirst = req.body?.syncFromPostgresFirst !== false;
        const switchRes = await switchDatabaseToLocalSqlite({syncFromPostgresFirst});
        await refreshRuntimeCachesAfterDbCutover();
        broadcastConfigUpdated();
        const status = await getDatabaseRuntimeStatus();
        void recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId: null,
          category: 'governance',
          action: 'database_switched_sqlite',
          summary: switchRes.syncedBeforeSwitch
            ? `Synced ${switchRes.syncedRows} rows from PostgreSQL and switched runtime storage to local SQLite.`
            : 'Switched active runtime database connection to local SQLite storage.',
        });
        res.json({
          ok: true,
          syncedBeforeSwitch: switchRes.syncedBeforeSwitch,
          syncedRows: switchRes.syncedRows,
          status,
        });
      } catch (err) {
        res.status(500).json({
          error: sanitizePgErrorMessage(err),
        });
      }
    },
  );

  // Full Admin only: inspect masked project environment variables and active storage status
  app.get(
    '/api/admin/database/environment',
    requireAuth,
    requireAdmin,
    async (_req: AuthenticatedRequest, res: Response) => {
      try {
        const hydrated = await hydrateEnvironmentFromDatabaseAppConfig({refresh: true});
        if (hydrated.hydratedKeys.length > 0) {
          broadcastConfigUpdated();
        }
        const status = await getEnvironmentConfigurationStatus();
        res.json(status);
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Failed to load environment configuration.',
        });
      }
    },
  );

  // Full Admin only: import, encrypt, persist, sync to database, and apply full project environment variables
  app.post(
    '/api/admin/database/environment/apply',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      const {environmentText, variables, syncToDatabase} = (req.body || {}) as {
        environmentText?: string;
        variables?: Record<string, string>;
        syncToDatabase?: boolean;
      };
      if (
        (typeof environmentText !== 'string' || !environmentText.trim()) &&
        (!variables || typeof variables !== 'object' || Object.keys(variables).length === 0)
      ) {
        res.status(400).json({error: 'Provide environment variables or paste a .env configuration before applying.'});
        return;
      }

      try {
        const shouldSyncToDb = syncToDatabase !== false;
        const result = await saveAndApplyEnvironmentConfiguration({
          environmentText,
          variables,
          persistDatabaseConnectionKeys: false,
          syncToDatabase: shouldSyncToDb,
        });
        await refreshRuntimeCachesAfterDbCutover();
        broadcastConfigUpdated();
        const environmentStatus = await getEnvironmentConfigurationStatus();

        void recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId: null,
          category: 'governance',
          action: 'environment_configuration_applied',
          summary: `Applied ${result.appliedKeys.length} project environment variable(s) (${result.appliedKeys.join(', ')}) and synced ${result.syncedDatabaseKeys.length} portable setting(s) to database.`,
        });

        res.json({
          ok: true,
          ...result,
          databaseConnected: false,
          environmentStatus,
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to apply environment configuration.',
        });
      }
    },
  );

  // Full Admin only: test a section of environment variables (including optional unsaved draft values)
  app.post(
    '/api/admin/database/environment/test',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      const {category, variables} = (req.body || {}) as {
        category?: string;
        variables?: Record<string, string>;
      };
      const cleanCategory = String(category || '').trim() as EnvironmentVariableCategory;
      if (!ENVIRONMENT_CATEGORY_ORDER.includes(cleanCategory)) {
        res.status(400).json({error: 'Select a valid environment section to test.'});
        return;
      }

      try {
        const safeVars: Record<string, string> = {};
        if (variables && typeof variables === 'object') {
          for (const [key, value] of Object.entries(variables)) {
            if (typeof value === 'string') {
              safeVars[key] = value;
            }
          }
        }
        const testResult = await testEnvironmentSection({
          category: cleanCategory,
          variables: safeVars,
        });
        res.json(testResult);
      } catch (err) {
        res.status(500).json({
          ok: false,
          category: cleanCategory,
          summary: 'Environment test failed',
          detail: err instanceof Error ? err.message : 'Unable to test this environment section.',
          latencyMs: 0,
        });
      }
    },
  );

  // Full Admin only: explicitly import all active portable environment variables into the database for portability
  app.post(
    '/api/admin/database/environment/sync-db',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const synced = await syncAllAppliedEnvironmentToDatabase();
        await refreshRuntimeCachesAfterDbCutover();
        broadcastConfigUpdated();
        const environmentStatus = await getEnvironmentConfigurationStatus();

        void recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId: null,
          category: 'governance',
          action: 'environment_synced_to_database',
          summary: `Synced ${synced.syncedKeys.length} portable environment variable(s) into database app_config (${synced.syncedKeys.join(', ') || 'none'}).`,
        });

        res.json({
          ok: true,
          ...synced,
          environmentStatus,
        });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to sync environment variables into database.',
        });
      }
    },
  );

  // Full Admin only: remove a saved runtime environment variable override
  app.delete(
    '/api/admin/database/environment/:key',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      const rawKey = String(req.params.key || '').trim();
      if (!rawKey) {
        res.status(400).json({error: 'Specify an environment variable key to remove.'});
        return;
      }
      try {
        const removed = await removeSavedEnvironmentVariable(rawKey);
        await refreshRuntimeCachesAfterDbCutover();
        broadcastConfigUpdated();
        const environmentStatus = await getEnvironmentConfigurationStatus();

        void recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId: null,
          category: 'governance',
          action: 'environment_variable_removed',
          summary: `Removed saved runtime environment override: ${rawKey}.`,
        });

        res.json({
          ok: true,
          ...removed,
          environmentStatus,
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to remove environment variable.',
        });
      }
    },
  );

  // Full Admin only: clear all saved runtime environment variable overrides
  app.delete(
    '/api/admin/database/environment',
    requireAuth,
    requireAdmin,
    adminDbLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const cleared = await clearAllSavedEnvironmentVariables();
        await refreshRuntimeCachesAfterDbCutover();
        broadcastConfigUpdated();
        const environmentStatus = await getEnvironmentConfigurationStatus();

        void recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId: null,
          category: 'governance',
          action: 'environment_configuration_cleared',
          summary: `Cleared ${cleared.removedCount} saved runtime environment variable override(s).`,
        });

        res.json({
          ok: true,
          ...cleared,
          environmentStatus,
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to clear saved environment variables.',
        });
      }
    },
  );

  // Department settings: list, add (existing user by identifier OR new officer), and remove department managers
  app.post(
    '/api/departments/:slug/managers',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept || dept.isGeneral) {
        res.status(404).json({error: 'Department not found'});
        return;
      }
      const canManage =
        hasAdminRight(user, 'canManageDepartments') ||
        (user.role === 'department' && user.departmentId === dept.id);
      if (!canManage) {
        res.status(403).json({error: 'Only department officers or authorized centre managers can add managers.'});
        return;
      }
      const {mode, identifier, email, phone, nationalId, name, password} = req.body as {
        mode?: 'existing' | 'new';
        identifier?: string;
        email?: string;
        phone?: string;
        nationalId?: string;
        name?: string;
        password?: string;
      };

      if (mode === 'existing' || identifier) {
        const ident = (identifier || '').trim();
        if (!ident) {
          res.status(400).json({error: 'Enter the user email, phone number, or National ID.'});
          return;
        }
        const target = await findUserByIdentifier(ident);
        if (!target || target.isBlocked) {
          res.status(404).json({error: 'No active user account matches that identifier.'});
          return;
        }
        if (target.role === 'admin') {
          res.status(400).json({error: 'The primary centre administrator cannot be reassigned as a desk officer.'});
          return;
        }
        if (target.role === 'department' && target.departmentId === dept.id) {
          res.status(409).json({error: 'This user is already a manager for this department desk.'});
          return;
        }
        if (target.role === 'department' && target.departmentId && target.departmentId !== dept.id) {
          res.status(409).json({error: 'This user already manages another department desk.'});
          return;
        }

        const updated = (await db
          .update(users)
          .set({
            role: 'department',
            departmentId: dept.id,
            avatarColor: dept.accentColor,
          })
          .where(eq(users.id, target.id))
          .returning())[0];

        invalidateAuthUserCache(target.id);
        broadcastDepartmentUpdated(dept.id);
        res.status(200).json({user: await serializeUser(updated)});
        return;
      }

      const cleanEmail = (email || '').trim().toLowerCase();
      const rawPhone = (phone || '').trim();
      const cleanNationalId = (nationalId || '').trim();
      const cleanName = (name || '').trim();

      if (!cleanName || !cleanEmail.includes('@') || !rawPhone || !cleanNationalId || !password) {
        res.status(400).json({error: 'Name, email, phone, ID, and password are required.'});
        return;
      }
      const phoneCheck = validateKenyanPhone(rawPhone);
      if (!phoneCheck.valid) {
        res.status(400).json({error: phoneCheck.error});
        return;
      }
      const idCheck = validateKenyanNationalId(cleanNationalId);
      if (!idCheck.valid) {
        res.status(400).json({error: idCheck.error});
        return;
      }
      const dup = await findDuplicateUser(cleanEmail, phoneCheck.normalized, idCheck.normalized);
      if (dup) {
        res.status(409).json({error: `An account with this ${dup} already exists.`});
        return;
      }
      const strength = evaluatePasswordStrength(password);
      if (!strength.valid) {
        res.status(400).json({error: strength.error});
        return;
      }

      const passwordHash = await hashPassword(password);
      const created = (await db
        .insert(users)
        .values({
          name: cleanName,
          email: cleanEmail,
          recoveryEmail: cleanEmail,
          phone: phoneCheck.normalized,
          nationalId: idCheck.normalized,
          nationalIdKind: idCheck.kind ?? '',
          location: dept.officeLocation || '',
          passwordHash,
          role: 'department',
          departmentId: dept.id,
          avatarColor: dept.accentColor,
          emailVerified: true,
          emailNotifications: true,
          pushNotifications: true,
          createdAt: new Date().toISOString(),
        })
        .returning())[0];

      broadcastDepartmentUpdated(dept.id);
      res.status(201).json({user: await serializeUser(created)});
    },
  );

  app.get(
    '/api/departments/:slug/managers',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept || dept.isGeneral) {
        res.status(404).json({error: 'Department not found'});
        return;
      }
      const canView =
        user.role === 'admin' ||
        user.role === 'manager' ||
        (user.role === 'department' && user.departmentId === dept.id);
      if (!canView) {
        res.status(403).json({error: 'Access denied'});
        return;
      }
      const officers = (await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          phone: users.phone,
          nationalId: users.nationalId,
          role: users.role,
          avatarColor: users.avatarColor,
          avatarUrl: users.avatarUrl,
          isBlocked: users.isBlocked,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(and(eq(users.role, 'department'), eq(users.departmentId, dept.id))));
      res.json({managers: officers});
    },
  );

  app.delete(
    '/api/departments/:slug/managers/:userId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const dept = await getDepartmentBySlug(String(req.params.slug));
      if (!dept || dept.isGeneral) {
        res.status(404).json({error: 'Department not found'});
        return;
      }
      const canManage =
        hasAdminRight(user, 'canManageDepartments') ||
        (user.role === 'department' && user.departmentId === dept.id);
      if (!canManage) {
        res.status(403).json({error: 'Only department officers or authorized centre managers can remove managers.'});
        return;
      }

      const targetId = Number(req.params.userId);
      if (!Number.isFinite(targetId)) {
        res.status(400).json({error: 'Invalid user ID'});
        return;
      }

      const target = (await db.select().from(users).where(eq(users.id, targetId)))[0];
      if (!target || target.role !== 'department' || target.departmentId !== dept.id) {
        res.status(404).json({error: 'Manager not found in this department.'});
        return;
      }

      const activeOfficers = (await db
        .select({id: users.id})
        .from(users)
        .where(and(eq(users.role, 'department'), eq(users.departmentId, dept.id), eq(users.isBlocked, false))));

      if (activeOfficers.length <= 1) {
        res.status(400).json({
          error: 'At least one active officer must remain assigned to this department desk.',
        });
        return;
      }

      (await db.update(users)
        .set({role: 'citizen', departmentId: null})
        .where(eq(users.id, targetId)));

      invalidateAuthUserCache(targetId);
      disconnectUserSockets(targetId, 'Department manager role removed');
      broadcastDepartmentUpdated(dept.id);
      res.json({ok: true});
    },
  );

  // Poster Studio saved configurations (centre or department)
  app.get('/api/posters/config', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const rawTarget = String(req.query.target || 'centre').trim();
    const matchDept = /^dept:(\d+)$/.exec(rawTarget);
    if (rawTarget !== 'centre' && !matchDept) {
      res.status(400).json({error: 'Invalid poster target.'});
      return;
    }
    const key = rawTarget === 'centre' ? 'poster_centre' : `poster_dept_${matchDept![1]}`;
    const cfg = await getAppConfigMap();
    const raw = cfg[key];
    if (!raw) {
      res.json({config: null});
      return;
    }
    try {
      res.json({config: JSON.parse(raw)});
    } catch {
      res.json({config: null});
    }
  });

  app.patch('/api/posters/config', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const body = req.body as {
      target?: string;
      headline?: string;
      briefInfo?: string;
      placementSubtitle?: string;
      showContactFooter?: boolean;
    };
    const rawTarget = (body.target || 'centre').trim();
    const matchDept = /^dept:(\d+)$/.exec(rawTarget);

    if (rawTarget === 'centre') {
      if (!hasAdminRight(user, 'canManageSettings')) {
        res.status(403).json({error: 'Only administrators or managers with Centre settings rights can save the centre poster.'});
        return;
      }
    } else if (matchDept) {
      const deptId = Number(matchDept[1]);
      if (
        !hasAdminRight(user, 'canManageSettings') &&
        !hasAdminRight(user, 'canManageDepartments') &&
        !(user.role === 'department' && user.departmentId === deptId)
      ) {
        res.status(403).json({error: 'You can only customize posters for your assigned department.'});
        return;
      }
    } else {
      res.status(400).json({error: 'Invalid poster target.'});
      return;
    }

    const sanitized = {
      headline: typeof body.headline === 'string' ? body.headline.trim().slice(0, 140) : '',
      briefInfo: typeof body.briefInfo === 'string' ? body.briefInfo.trim().slice(0, 500) : '',
      placementSubtitle:
        typeof body.placementSubtitle === 'string' ? body.placementSubtitle.trim().slice(0, 160) : '',
      showContactFooter: typeof body.showContactFooter === 'boolean' ? body.showContactFooter : true,
      updatedAt: new Date().toISOString(),
    };
    const posterCheck = validateCleanFields([
      {label: 'Poster headline', value: sanitized.headline},
      {label: 'Brief info', value: sanitized.briefInfo},
      {label: 'Placement subtitle', value: sanitized.placementSubtitle},
    ]);
    if (!posterCheck.allowed) {
      res.status(400).json({error: posterCheck.reason});
      return;
    }

    const key = rawTarget === 'centre' ? 'poster_centre' : `poster_dept_${matchDept![1]}`;
    await setAppConfigValue(key, JSON.stringify(sanitized));
    res.json({config: sanitized});
  });

  app.delete('/api/posters/config', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const rawTarget = String(req.query.target || 'centre').trim();
    const matchDept = /^dept:(\d+)$/.exec(rawTarget);

    if (rawTarget === 'centre') {
      if (!hasAdminRight(user, 'canManageSettings')) {
        res.status(403).json({error: 'Forbidden'});
        return;
      }
    } else if (matchDept) {
      const deptId = Number(matchDept[1]);
      if (
        !hasAdminRight(user, 'canManageSettings') &&
        !hasAdminRight(user, 'canManageDepartments') &&
        !(user.role === 'department' && user.departmentId === deptId)
      ) {
        res.status(403).json({error: 'Forbidden'});
        return;
      }
    } else {
      res.status(400).json({error: 'Invalid poster target.'});
      return;
    }

    const key = rawTarget === 'centre' ? 'poster_centre' : `poster_dept_${matchDept![1]}`;
    await setAppConfigValue(key, '');
    res.json({ok: true});
  });

  // =========================================================================
  // Admin Centre Chatrooms & Member Management (#general + Custom Chatrooms)
  // =========================================================================

  app.post(
    '/api/admin/chatrooms',
    requireAuth,
    requireRight('canManageChatrooms'),
    logoUpload.single('logo'),
    async (req: AuthenticatedRequest, res: Response) => {
      const cleanupLogo = () => {
        if (req.file) {
          deleteOldLogoFile(`/api/logos/${encodeURIComponent(req.file.filename)}`);
        }
      };

      try {
        const body = req.body as {
          name?: string;
          shortCode?: string;
          description?: string;
          rules?: string;
          accentColor?: string;
          isGeneral?: boolean | string;
          isPublic?: boolean | string;
          memberIds?: unknown;
        };

        const createAsGeneral =
          body.isGeneral === true || body.isGeneral === 'true';
        const isPublic =
          body.isPublic === undefined
            ? createAsGeneral
            : body.isPublic === true || body.isPublic === 'true';

        const cleanName = (body.name || (createAsGeneral ? 'General Lobby' : ''))
          .trim()
          .slice(0, 120);
        const cleanDesc = (
          body.description ||
          (createAsGeneral ? 'Centre reception lobby for citizens, department officers, and administrators.' : '')
        )
          .trim()
          .slice(0, 600);
        const cleanRules = (body.rules || '').replace(/\r\n/g, '\n').trim().slice(0, 6000);
        if (!cleanName || !cleanDesc) {
          cleanupLogo();
          res.status(400).json({error: 'Chatroom name and description are required.'});
          return;
        }
        const chatroomCreateCheck = validateCleanFields([
          {label: 'Chatroom name', value: cleanName},
          {label: 'Short code', value: body.shortCode},
          {label: 'Description', value: cleanDesc},
          {label: 'Room rules', value: cleanRules},
        ]);
        if (!chatroomCreateCheck.allowed) {
          cleanupLogo();
          res.status(400).json({error: chatroomCreateCheck.reason});
          return;
        }

        const rawCode = (body.shortCode || '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, '')
          .slice(0, 6);
        const derivedCode = createAsGeneral
          ? rawCode || 'GEN'
          : rawCode ||
            cleanName
              .toUpperCase()
              .replace(/[^A-Z0-9]+/g, '')
              .slice(0, 5) ||
            'ROOM';

        if (!createAsGeneral && derivedCode === 'GEN') {
          cleanupLogo();
          res.status(400).json({error: 'Short code GEN is reserved for the #general chatroom.'});
          return;
        }

        const baseSlug = createAsGeneral
          ? 'general'
          : cleanName
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/(^-|-$)/g, '');
        if (!baseSlug || (!createAsGeneral && baseSlug === 'general')) {
          cleanupLogo();
          res.status(400).json({
            error: 'Choose a valid, unique chatroom name (or create #general using the General option).',
          });
          return;
        }

        const existing = await getDepartmentBySlug(baseSlug);
        if (existing) {
          cleanupLogo();
          res.status(409).json({
            error: createAsGeneral
              ? 'The #general chatroom already exists. Edit or delete the existing #general room instead.'
              : `A room named "${existing.name}" already uses "${baseSlug}". Choose a different name.`,
          });
          return;
        }

        const accentColor =
          body.accentColor && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)
            ? body.accentColor
            : createAsGeneral
              ? '#059669'
              : '#DC2626';

        let parsedMemberIds: number[] = [];
        if (Array.isArray(body.memberIds)) {
          parsedMemberIds = body.memberIds
            .map((id) => Number(id))
            .filter((id) => Number.isInteger(id) && id > 0);
        } else if (typeof body.memberIds === 'string' && body.memberIds.trim()) {
          try {
            const parsed = JSON.parse(body.memberIds) as unknown;
            if (Array.isArray(parsed)) {
              parsedMemberIds = parsed
                .map((id) => Number(id))
                .filter((id) => Number.isInteger(id) && id > 0);
            }
          } catch {
            parsedMemberIds = body.memberIds
              .split(',')
              .map((s) => Number(s.trim()))
              .filter((id) => Number.isInteger(id) && id > 0);
          }
        }

        const validMemberUsers =
          !isPublic && parsedMemberIds.length > 0
            ? (await db
                .select({
                  id: users.id,
                  name: users.name,
                  email: users.email,
                  phone: users.phone,
                  role: users.role,
                  avatarColor: users.avatarColor,
                  avatarUrl: users.avatarUrl,
                })
                .from(users)
                .where(and(inArray(users.id, parsedMemberIds), eq(users.isBlocked, false))))
            : [];

        const branding = await getBrandingPayload();
        const logoUrl = req.file
          ? `/api/logos/${encodeURIComponent(req.file.filename)}`
          : createAsGeneral
            ? branding.logoUrl || null
            : null;
        const now = new Date().toISOString();

        const createdRoom = await runTransaction(async (tx) => {
          const roomRow = (await tx
            .insert(departments)
            .values({
              slug: baseSlug,
              name: cleanName,
              shortCode: derivedCode,
              description: cleanDesc,
              rules: cleanRules,
              companyEmail: createAsGeneral ? branding.supportEmail || null : null,
              companyPhone: createAsGeneral ? branding.supportPhone || null : null,
              officeLocation: branding.centerLocation || null,
              logoUrl,
              iconName: createAsGeneral ? 'hash' : 'messages-square',
              accentColor,
              roomType: createAsGeneral ? 'general' : 'custom',
              createdById: req.user!.id,
              isGeneral: createAsGeneral,
              isPublic,
              isApproved: true,
              isBlocked: false,
              createdAt: now,
            })
            .returning())[0];

          for (const member of validMemberUsers) {
            (await tx.insert(roomMembers)
              .values({
                channelId: roomRow.id,
                userId: member.id,
                addedById: req.user!.id,
                createdAt: now,
              })
              .onConflictDoNothing());
          }

          return roomRow;
        });

        broadcastDepartmentUpdated(createdRoom.id);
        res.status(201).json({
          chatroom: {
            ...createdRoom,
            roomType: createAsGeneral ? ('general' as const) : ('custom' as const),
            isGeneral: createAsGeneral,
            isPublic,
            isApproved: true,
            isBlocked: false,
            messageCount: 0,
            openInquiries: 0,
            clientCount: validMemberUsers.length,
            memberCount: validMemberUsers.length,
            members: validMemberUsers.map((m) => ({...m, addedAt: now})),
          },
        });
      } catch (err) {
        cleanupLogo();
        console.error('Failed to create chatroom:', err);
        res.status(500).json({
          error: 'Failed to create chatroom',
        });
      }
    },
  );

  app.patch(
    '/api/admin/chatrooms/:id',
    requireAuth,
    requireRight('canManageChatrooms'),
    logoUpload.single('logo'),
    async (req: AuthenticatedRequest, res: Response) => {
      const cleanupLogo = () => {
        if (req.file) {
          deleteOldLogoFile(`/api/logos/${encodeURIComponent(req.file.filename)}`);
        }
      };

      const roomId = Number(req.params.id);
      if (!Number.isFinite(roomId)) {
        cleanupLogo();
        res.status(400).json({error: 'Invalid chatroom ID'});
        return;
      }

      const room = (await db.select().from(departments).where(eq(departments.id, roomId)))[0];
      const rt = room ? getDeptRoomType(room) : null;
      if (!room || (rt !== 'custom' && rt !== 'general')) {
        cleanupLogo();
        res.status(404).json({error: 'Centre chatroom not found'});
        return;
      }

      const body = req.body as {
        name?: string;
        shortCode?: string;
        description?: string;
        rules?: string;
        accentColor?: string;
        isPublic?: boolean | string;
        isBlocked?: boolean | string;
        removeLogo?: boolean | string;
      };

      const chatroomPatchCheck = validateCleanFields([
        {label: 'Chatroom name', value: body.name},
        {label: 'Short code', value: body.shortCode},
        {label: 'Description', value: body.description},
        {label: 'Room rules', value: body.rules},
      ]);
      if (!chatroomPatchCheck.allowed) {
        cleanupLogo();
        res.status(400).json({error: chatroomPatchCheck.reason});
        return;
      }

      const updates: Partial<typeof departments.$inferInsert> = {};
      if (typeof body.name === 'string' && body.name.trim()) {
        updates.name = body.name.trim().slice(0, 120);
      }
      if (typeof body.shortCode === 'string' && body.shortCode.trim()) {
        const code = body.shortCode
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, '')
          .slice(0, 6);
        if (code && (rt === 'general' || code !== 'GEN')) {
          updates.shortCode = code;
        }
      }
      if (typeof body.description === 'string' && body.description.trim()) {
        updates.description = body.description.trim().slice(0, 600);
      }
      if (typeof body.rules === 'string') {
        updates.rules = body.rules.replace(/\r\n/g, '\n').trim().slice(0, 6000);
      }
      if (typeof body.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)) {
        updates.accentColor = body.accentColor;
      }
      if (typeof body.isPublic === 'boolean') {
        updates.isPublic = body.isPublic;
      } else if (body.isPublic === 'true' || body.isPublic === 'false') {
        updates.isPublic = body.isPublic === 'true';
      }
      if (typeof body.isBlocked === 'boolean') {
        updates.isBlocked = body.isBlocked;
      } else if (body.isBlocked === 'true' || body.isBlocked === 'false') {
        updates.isBlocked = body.isBlocked === 'true';
      }

      if (req.file) {
        if (room.logoUrl && room.logoUrl !== (await getBrandingPayload()).logoUrl) {
          deleteOldLogoFile(room.logoUrl);
        }
        updates.logoUrl = `/api/logos/${encodeURIComponent(req.file.filename)}`;
      } else if (body.removeLogo === true || body.removeLogo === 'true') {
        if (room.logoUrl && room.logoUrl !== (await getBrandingPayload()).logoUrl) {
          deleteOldLogoFile(room.logoUrl);
        }
        updates.logoUrl = null;
      }

      const updated =
        Object.keys(updates).length > 0
          ? (await db.update(departments).set(updates).where(eq(departments.id, room.id)).returning())[0]
          : room;

      broadcastDepartmentUpdated(room.id);
      res.json({
        chatroom: {
          ...updated,
          roomType: rt as 'general' | 'custom',
          isGeneral: Boolean(updated.isGeneral),
          isPublic: Boolean(updated.isPublic),
          isBlocked: Boolean(updated.isBlocked),
        },
      });
    },
  );

  app.delete(
    '/api/admin/chatrooms/:id',
    requireAuth,
    requireRight('canManageChatrooms'),
    async (req: AuthenticatedRequest, res: Response) => {
      const roomId = Number(req.params.id);
      if (!Number.isFinite(roomId)) {
        res.status(400).json({error: 'Invalid chatroom ID'});
        return;
      }

      const room = (await db.select().from(departments).where(eq(departments.id, roomId)))[0];
      const rt = room ? getDeptRoomType(room) : null;
      if (!room || (rt !== 'custom' && rt !== 'general')) {
        res.status(404).json({error: 'Centre chatroom not found'});
        return;
      }

      const roomMsgs = (await db
        .select({id: messages.id})
        .from(messages)
        .where(eq(messages.channelId, room.id)));
      for (const m of roomMsgs) {
        await unlinkMediaForMessage(m.id);
      }

      if (room.logoUrl && room.logoUrl !== (await getBrandingPayload()).logoUrl) {
        deleteOldLogoFile(room.logoUrl);
      }
      (await db.delete(departments).where(eq(departments.id, room.id)));
      broadcastDepartmentUpdated(room.id);
      res.json({ok: true});
    },
  );

  app.get(
    '/api/admin/chatrooms/:id/members',
    requireAuth,
    requireRight('canManageChatrooms'),
    async (req: AuthenticatedRequest, res: Response) => {
      const roomId = Number(req.params.id);
      if (!Number.isFinite(roomId)) {
        res.status(400).json({error: 'Invalid chatroom ID'});
        return;
      }

      const room = (await db.select().from(departments).where(eq(departments.id, roomId)))[0];
      const rt = room ? getDeptRoomType(room) : null;
      if (!room || (rt !== 'custom' && rt !== 'general')) {
        res.status(404).json({error: 'Centre chatroom not found'});
        return;
      }

      const rows = (await db
        .select({
          userId: roomMembers.userId,
          addedAt: roomMembers.createdAt,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
          avatarColor: users.avatarColor,
          avatarUrl: users.avatarUrl,
        })
        .from(roomMembers)
        .innerJoin(users, eq(roomMembers.userId, users.id))
        .where(eq(roomMembers.channelId, roomId)));

      res.json({
        members: rows.map((r) => ({
          id: r.userId,
          name: r.name,
          email: r.email,
          phone: r.phone,
          role: r.role,
          avatarColor: r.avatarColor,
          avatarUrl: r.avatarUrl,
          addedAt: r.addedAt,
        })),
      });
    },
  );

  app.post(
    '/api/admin/chatrooms/:id/members',
    requireAuth,
    requireRight('canManageChatrooms'),
    async (req: AuthenticatedRequest, res: Response) => {
      const roomId = Number(req.params.id);
      if (!Number.isFinite(roomId)) {
        res.status(400).json({error: 'Invalid chatroom ID'});
        return;
      }

      const room = (await db.select().from(departments).where(eq(departments.id, roomId)))[0];
      const rt = room ? getDeptRoomType(room) : null;
      if (!room || (rt !== 'custom' && rt !== 'general')) {
        res.status(404).json({error: 'Centre chatroom not found'});
        return;
      }

      const body = req.body as {userId?: number; userIds?: number[]};
      const targetIds = Array.from(
        new Set(
          [
            ...(Array.isArray(body.userIds) ? body.userIds : []),
            ...(body.userId !== undefined ? [body.userId] : []),
          ]
            .map((id) => Number(id))
            .filter((id) => Number.isInteger(id) && id > 0),
        ),
      );

      if (targetIds.length === 0) {
        res.status(400).json({error: 'Select at least one user to add.'});
        return;
      }

      const validUsers = (await db
        .select({id: users.id})
        .from(users)
        .where(and(inArray(users.id, targetIds), eq(users.isBlocked, false))));

      if (validUsers.length === 0) {
        res.status(404).json({error: 'No eligible active users found.'});
        return;
      }

      const now = new Date().toISOString();
      for (const u of validUsers) {
        (await db.insert(roomMembers)
          .values({
            channelId: room.id,
            userId: u.id,
            addedById: req.user!.id,
            createdAt: now,
          })
          .onConflictDoNothing());
      }

      broadcastDepartmentUpdated(room.id);

      const addedNotifyIds = validUsers.map((u) => u.id).filter((id) => id !== req.user!.id);
      if (addedNotifyIds.length > 0) {
        void sendPushToUsers(
          addedNotifyIds,
          {
            title: `Added to #${room.slug}`,
            body: `An administrator added your account to ${room.name}.`,
            url: `/channels/${room.slug}`,
            channelSlug: room.slug,
            tag: `chatroom-add-${room.id}`,
          },
          {skipIfActive: false, alwaysShow: true},
        );
      }

      const updatedMembers = (await db
        .select({
          userId: roomMembers.userId,
          addedAt: roomMembers.createdAt,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
          avatarColor: users.avatarColor,
          avatarUrl: users.avatarUrl,
        })
        .from(roomMembers)
        .innerJoin(users, eq(roomMembers.userId, users.id))
        .where(eq(roomMembers.channelId, room.id)))
        .map((r) => ({
          id: r.userId,
          name: r.name,
          email: r.email,
          phone: r.phone,
          role: r.role,
          avatarColor: r.avatarColor,
          avatarUrl: r.avatarUrl,
          addedAt: r.addedAt,
        }));

      res.json({ok: true, members: updatedMembers});
    },
  );

  app.delete(
    '/api/admin/chatrooms/:id/members/:userId',
    requireAuth,
    requireRight('canManageChatrooms'),
    async (req: AuthenticatedRequest, res: Response) => {
      const roomId = Number(req.params.id);
      const targetUserId = Number(req.params.userId);
      if (!Number.isFinite(roomId) || !Number.isFinite(targetUserId)) {
        res.status(400).json({error: 'Invalid chatroom or user ID'});
        return;
      }

      const room = (await db.select().from(departments).where(eq(departments.id, roomId)))[0];
      const rt = room ? getDeptRoomType(room) : null;
      if (!room || (rt !== 'custom' && rt !== 'general')) {
        res.status(404).json({error: 'Centre chatroom not found'});
        return;
      }

      const deletedMemberRows = await db
        .delete(roomMembers)
        .where(and(eq(roomMembers.channelId, room.id), eq(roomMembers.userId, targetUserId)))
        .returning({userId: roomMembers.userId});

      broadcastDepartmentUpdated(room.id);
      if (deletedMemberRows.length > 0 && targetUserId !== req.user!.id) {
        void sendPushToUsers(
          [targetUserId],
          {
            title: `Removed from #${room.slug}`,
            body: `An administrator removed your account from ${room.name}.`,
            url: '/channels/general',
            tag: `chatroom-remove-${room.id}`,
          },
          {skipIfActive: false, alwaysShow: true},
        );
      }

      const updatedMembers = (await db
        .select({
          userId: roomMembers.userId,
          addedAt: roomMembers.createdAt,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
          avatarColor: users.avatarColor,
          avatarUrl: users.avatarUrl,
        })
        .from(roomMembers)
        .innerJoin(users, eq(roomMembers.userId, users.id))
        .where(eq(roomMembers.channelId, room.id)))
        .map((r) => ({
          id: r.userId,
          name: r.name,
          email: r.email,
          phone: r.phone,
          role: r.role,
          avatarColor: r.avatarColor,
          avatarUrl: r.avatarUrl,
          addedAt: r.addedAt,
        }));

      res.json({ok: true, members: updatedMembers});
    },
  );

  // =========================================================================
  // Huduma Centre Events (Public Feed, Citizen RSVP, Admin CRUD)
  // =========================================================================

  app.get('/api/events', async (req: Request, res: Response) => {
    const viewer = await readOptionalAuthUser(req);
    const rows = (await db
      .select()
      .from(centreEvents)
      .where(eq(centreEvents.isPublished, true)))
      .sort((a, b) => {
        const cmp = a.eventDate.localeCompare(b.eventDate);
        if (cmp !== 0) return cmp;
        return (a.startTime || '').localeCompare(b.startTime || '');
      });
    res.json({events: await serializeEventsList(rows, viewer)});
  });

  app.post(
    '/api/events/:id/rsvp',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const eventId = Number(req.params.id);
      if (!Number.isFinite(eventId)) {
        res.status(400).json({error: 'Invalid event ID'});
        return;
      }

      const ev = (await db.select().from(centreEvents).where(eq(centreEvents.id, eventId)))[0];
      if (!ev || !ev.isPublished) {
        res.status(404).json({error: 'Event not found'});
        return;
      }
      if (ev.isCancelled) {
        res.status(400).json({error: 'This event has been cancelled.'});
        return;
      }

      const existing = (await db
        .select()
        .from(eventRsvps)
        .where(and(eq(eventRsvps.eventId, ev.id), eq(eventRsvps.userId, req.user!.id))))[0];

      let isRsvped = false;
      if (existing) {
        (await db.delete(eventRsvps).where(eq(eventRsvps.id, existing.id)));
        isRsvped = false;
      } else {
        if (typeof ev.capacity === 'number' && ev.capacity > 0) {
          const currentCount =
            (await db
              .select({count: sql<number>`cast(count(*) as integer)`})
              .from(eventRsvps)
              .where(eq(eventRsvps.eventId, ev.id)))[0]?.count || 0;
          if (currentCount >= ev.capacity) {
            res.status(409).json({error: 'This event has reached full capacity.'});
            return;
          }
        }
        (await db.insert(eventRsvps)
          .values({
            eventId: ev.id,
            userId: req.user!.id,
            createdAt: new Date().toISOString(),
          })
          .onConflictDoNothing());
        isRsvped = true;
      }

      const rsvpCount =
        (await db
          .select({count: sql<number>`cast(count(*) as integer)`})
          .from(eventRsvps)
          .where(eq(eventRsvps.eventId, ev.id)))[0]?.count || 0;

      broadcastEventUpdated(ev.id);
      if (isRsvped && typeof ev.capacity === 'number' && ev.capacity > 0 && rsvpCount >= ev.capacity) {
        void getStaffUsersByRight('canManageEvents', req.user!.id)
          .then((eventManagers) => {
            if (eventManagers.length === 0) return;
            return sendPushToUsers(
              eventManagers.map((m) => m.id),
              {
                title: `Event Full: ${ev.title}`,
                body: `${ev.title} reached full capacity (${ev.capacity} RSVPs).`,
                url: `/admin/events/${ev.id}/rsvps`,
                tag: `event-full-${ev.id}`,
              },
            );
          })
          .catch(() => {});
      }
      res.json({ok: true, isRsvped, rsvpCount});
    },
  );

  app.get(
    '/api/admin/events/sponsor-options',
    requireAuth,
    requireRight('canManageEvents'),
    async (_req: AuthenticatedRequest, res: Response) => {
      const rows = await db
        .select({
          id: sponsors.id,
          slug: sponsors.slug,
          name: sponsors.name,
          category: sponsors.category,
          tier: sponsors.tier,
          logoUrl: sponsors.logoUrl,
          accentColor: sponsors.accentColor,
          isActive: sponsors.isActive,
          showOnCentrePage: sponsors.showOnCentrePage,
        })
        .from(sponsors)
        .orderBy(asc(sponsors.sortOrder), asc(sponsors.name));
      res.json({
        sponsors: rows.map((row) => ({
          ...row,
          isActive: Boolean(row.isActive),
          showOnCentrePage: Boolean(row.showOnCentrePage),
        })),
      });
    },
  );

  app.get(
    '/api/admin/events',
    requireAuth,
    requireMonitorAccess,
    async (req: AuthenticatedRequest, res: Response) => {
      const rows = (await db
        .select()
        .from(centreEvents))
        .sort((a, b) => {
          const cmp = b.eventDate.localeCompare(a.eventDate);
          if (cmp !== 0) return cmp;
          return (a.startTime || '').localeCompare(b.startTime || '');
        });
      res.json({
        events: await serializeEventsList(rows, req.user!, {includeInactiveSponsors: true}),
      });
    },
  );

  app.post(
    '/api/admin/events',
    requireAuth,
    requireRight('canManageEvents'),
    logoUpload.single('coverImage'),
    async (req: AuthenticatedRequest, res: Response) => {
      const cleanupCover = () => {
        if (req.file) {
          deleteOldLogoFile(`/api/logos/${encodeURIComponent(req.file.filename)}`);
        }
      };

      try {
        const body = req.body as {
          title?: string;
          summary?: string;
          category?: string;
          location?: string;
          eventDate?: string;
          startTime?: string;
          endTime?: string;
          isAllDay?: boolean | string;
          requirements?: string;
          accentColor?: string;
          capacity?: string | number;
          linkedChannelId?: string | number;
          isPublished?: boolean | string;
          announceInGeneral?: boolean | string;
          sponsorIds?: string | number[] | string[];
        };

        const title = (body.title || '').trim().slice(0, 140);
        const summary = (body.summary || '').trim().slice(0, 2000);
        const eventDate = (body.eventDate || '').trim();
        const branding = await getBrandingPayload();
        const location = (body.location || '').trim().slice(0, 180) || branding.centerLocation || branding.centerName;

        if (!title) {
          cleanupCover();
          res.status(400).json({error: 'Event title is required.'});
          return;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
          cleanupCover();
          res.status(400).json({error: 'Provide a valid event date (YYYY-MM-DD).'});
          return;
        }

        const eventCreateCheck = validateCleanFields([
          {label: 'Event title', value: title},
          {label: 'Event summary', value: summary},
          {label: 'Event venue', value: location},
          {label: 'Requirements', value: body.requirements},
        ]);
        if (!eventCreateCheck.allowed) {
          cleanupCover();
          res.status(400).json({error: eventCreateCheck.reason});
          return;
        }

        const isAllDay = body.isAllDay === true || body.isAllDay === 'true';
        const startTime = isAllDay ? '' : (body.startTime || '').trim().slice(0, 10);
        const endTime = isAllDay ? '' : (body.endTime || '').trim().slice(0, 10);
        const requirements = (body.requirements || '').trim().slice(0, 600);
        const category = normalizeEventCategory(body.category);
        const accentColor =
          body.accentColor && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)
            ? body.accentColor
            : '#DC2626';

        let capacity: number | null = null;
        if (body.capacity !== undefined && body.capacity !== '' && body.capacity !== null) {
          const cap = Number(body.capacity);
          if (!Number.isInteger(cap) || cap < 1 || cap > 50000) {
            cleanupCover();
            res.status(400).json({error: 'Capacity must be a positive whole number.'});
            return;
          }
          capacity = cap;
        }

        let linkedChannelId: number | null = null;
        if (body.linkedChannelId !== undefined && body.linkedChannelId !== '' && body.linkedChannelId !== null) {
          const rawCid = Number(body.linkedChannelId);
          if (Number.isInteger(rawCid) && rawCid > 0) {
            const exists = (await db.select({id: departments.id}).from(departments).where(eq(departments.id, rawCid)))[0];
            if (exists) linkedChannelId = exists.id;
          }
        }

        const isPublished =
          body.isPublished === undefined ? true : body.isPublished === true || body.isPublished === 'true';
        const coverImageUrl = req.file ? `/api/logos/${encodeURIComponent(req.file.filename)}` : null;
        const now = new Date().toISOString();

        const created = (await db
          .insert(centreEvents)
          .values({
            title,
            summary,
            category,
            location,
            eventDate,
            startTime,
            endTime,
            isAllDay,
            requirements,
            coverImageUrl,
            accentColor,
            capacity,
            linkedChannelId,
            isCancelled: false,
            isPublished,
            createdById: req.user!.id,
            createdAt: now,
            updatedAt: now,
          })
          .returning())[0];

        if (isPublished && (body.announceInGeneral === true || body.announceInGeneral === 'true')) {
          const general = await getDepartmentBySlug('general');
          if (general) {
            const timePart = isAllDay
              ? 'All day'
              : [startTime, endTime].filter(Boolean).join(' – ');
            const lines = [
              `Upcoming Event: ${title} (${category})`,
              `Date: ${eventDate}${timePart ? ` · ${timePart}` : ''}`,
              location ? `Venue: ${location}` : '',
              summary || '',
              requirements ? `What to bring: ${requirements}` : '',
            ].filter(Boolean);
            const msg = (await db
              .insert(messages)
              .values({
                channelId: general.id,
                senderId: req.user!.id,
                citizenId: null,
                content: lines.join('\n'),
                status: 'open',
                createdAt: now,
              })
              .returning())[0];
            const [hydrated] = await hydrateMessages([msg], general.slug);
            if (hydrated) {
              await broadcastNewMessage(hydrated, true);
            }
          }
        }

        const requestedSponsorIds = parseSponsorIdsInput(body.sponsorIds);
        if (requestedSponsorIds.length > 0) {
          await syncEventSponsors(created.id, requestedSponsorIds);
        }

        broadcastEventUpdated(created.id);
        const [serialized] = await serializeEventsList([created], req.user!, {
          includeInactiveSponsors: true,
        });
        res.status(201).json({event: serialized});
      } catch (err) {
        cleanupCover();
        console.error('Failed to create event:', err);
        res.status(500).json({
          error: 'Failed to create event',
        });
      }
    },
  );

  app.patch(
    '/api/admin/events/:id',
    requireAuth,
    requireRight('canManageEvents'),
    logoUpload.single('coverImage'),
    async (req: AuthenticatedRequest, res: Response) => {
      const cleanupCover = () => {
        if (req.file) {
          deleteOldLogoFile(`/api/logos/${encodeURIComponent(req.file.filename)}`);
        }
      };

      const eventId = Number(req.params.id);
      if (!Number.isFinite(eventId)) {
        cleanupCover();
        res.status(400).json({error: 'Invalid event ID'});
        return;
      }

      const existing = (await db.select().from(centreEvents).where(eq(centreEvents.id, eventId)))[0];
      if (!existing) {
        cleanupCover();
        res.status(404).json({error: 'Event not found'});
        return;
      }

      const body = req.body as {
        title?: string;
        summary?: string;
        category?: string;
        location?: string;
        eventDate?: string;
        startTime?: string;
        endTime?: string;
        isAllDay?: boolean | string;
        requirements?: string;
        accentColor?: string;
        capacity?: string | number | null;
        linkedChannelId?: string | number | null;
        isPublished?: boolean | string;
        isCancelled?: boolean | string;
        removeCoverImage?: boolean | string;
        sponsorIds?: string | number[] | string[];
      };

      const eventPatchCheck = validateCleanFields([
        {label: 'Event title', value: body.title},
        {label: 'Event summary', value: body.summary},
        {label: 'Event venue', value: body.location},
        {label: 'Requirements', value: body.requirements},
      ]);
      if (!eventPatchCheck.allowed) {
        cleanupCover();
        res.status(400).json({error: eventPatchCheck.reason});
        return;
      }

      const updates: Partial<typeof centreEvents.$inferInsert> = {
        updatedAt: new Date().toISOString(),
      };

      if (typeof body.title === 'string' && body.title.trim()) {
        updates.title = body.title.trim().slice(0, 140);
      }
      if (typeof body.summary === 'string') {
        updates.summary = body.summary.trim().slice(0, 2000);
      }
      if (typeof body.category === 'string') {
        updates.category = normalizeEventCategory(body.category);
      }
      if (typeof body.location === 'string' && body.location.trim()) {
        updates.location = body.location.trim().slice(0, 180);
      }
      if (typeof body.eventDate === 'string') {
        const cleanDate = body.eventDate.trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
          cleanupCover();
          res.status(400).json({error: 'Provide a valid event date (YYYY-MM-DD).'});
          return;
        }
        updates.eventDate = cleanDate;
      }
      if (body.isAllDay !== undefined) {
        const nextAllDay = body.isAllDay === true || body.isAllDay === 'true';
        updates.isAllDay = nextAllDay;
        if (nextAllDay) {
          updates.startTime = '';
          updates.endTime = '';
        }
      }
      if (typeof body.startTime === 'string' && !updates.isAllDay) {
        updates.startTime = body.startTime.trim().slice(0, 10);
      }
      if (typeof body.endTime === 'string' && !updates.isAllDay) {
        updates.endTime = body.endTime.trim().slice(0, 10);
      }
      if (typeof body.requirements === 'string') {
        updates.requirements = body.requirements.trim().slice(0, 600);
      }
      if (typeof body.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)) {
        updates.accentColor = body.accentColor;
      }
      if (body.capacity !== undefined) {
        if (body.capacity === '' || body.capacity === null) {
          updates.capacity = null;
        } else {
          const cap = Number(body.capacity);
          if (!Number.isInteger(cap) || cap < 1 || cap > 50000) {
            cleanupCover();
            res.status(400).json({error: 'Capacity must be a positive whole number.'});
            return;
          }
          updates.capacity = cap;
        }
      }
      if (body.linkedChannelId !== undefined) {
        if (body.linkedChannelId === '' || body.linkedChannelId === null) {
          updates.linkedChannelId = null;
        } else {
          const cid = Number(body.linkedChannelId);
          if (Number.isInteger(cid) && cid > 0) {
            const existsDept = (await db.select({id: departments.id}).from(departments).where(eq(departments.id, cid)))[0];
            updates.linkedChannelId = existsDept ? existsDept.id : null;
          }
        }
      }
      if (typeof body.isPublished === 'boolean' || body.isPublished === 'true' || body.isPublished === 'false') {
        updates.isPublished = body.isPublished === true || body.isPublished === 'true';
      }
      if (typeof body.isCancelled === 'boolean' || body.isCancelled === 'true' || body.isCancelled === 'false') {
        updates.isCancelled = body.isCancelled === true || body.isCancelled === 'true';
      }

      if (req.file) {
        if (existing.coverImageUrl) deleteOldLogoFile(existing.coverImageUrl);
        updates.coverImageUrl = `/api/logos/${encodeURIComponent(req.file.filename)}`;
      } else if (body.removeCoverImage === true || body.removeCoverImage === 'true') {
        if (existing.coverImageUrl) deleteOldLogoFile(existing.coverImageUrl);
        updates.coverImageUrl = null;
      }

      const updated = (await db
        .update(centreEvents)
        .set(updates)
        .where(eq(centreEvents.id, existing.id))
        .returning())[0];

      const scheduleChanged =
        updated.eventDate !== existing.eventDate ||
        updated.startTime !== existing.startTime ||
        updated.isAllDay !== existing.isAllDay;
      if (scheduleChanged) {
        await db
          .update(eventRsvps)
          .set({reminder3hSentAt: null, reminder3hForStart: null})
          .where(eq(eventRsvps.eventId, existing.id));
      }

      if (body.sponsorIds !== undefined) {
        await syncEventSponsors(existing.id, parseSponsorIdsInput(body.sponsorIds));
      }

      broadcastEventUpdated(updated.id);
      const [serialized] = await serializeEventsList([updated], req.user!, {
        includeInactiveSponsors: true,
      });
      res.json({event: serialized});
    },
  );

  app.delete(
    '/api/admin/events/:id',
    requireAuth,
    requireRight('canManageEvents'),
    async (req: AuthenticatedRequest, res: Response) => {
      const eventId = Number(req.params.id);
      if (!Number.isFinite(eventId)) {
        res.status(400).json({error: 'Invalid event ID'});
        return;
      }

      const existing = (await db.select().from(centreEvents).where(eq(centreEvents.id, eventId)))[0];
      if (!existing) {
        res.status(404).json({error: 'Event not found'});
        return;
      }

      const galleryRows = await db
        .select({
          filename: eventImages.filename,
          thumbFilename: eventImages.thumbFilename,
        })
        .from(eventImages)
        .where(eq(eventImages.eventId, existing.id));

      deleteOldLogoFile(existing.coverImageUrl);
      await db.delete(centreEvents).where(eq(centreEvents.id, existing.id));
      if (galleryRows.length > 0) {
        await deleteEventGalleryFiles(galleryRows);
      }
      broadcastEventUpdated(existing.id);
      res.json({ok: true});
    },
  );

  // Admin / Event creator: Upload one or more optimized WebP gallery images for an event
  app.post(
    '/api/admin/events/:id/gallery',
    requireAuth,
    requireRight('canManageEvents'),
    eventGalleryUpload.array('images', MAX_GALLERY_UPLOAD_BATCH),
    async (req: AuthenticatedRequest, res: Response) => {
      const eventId = Number(req.params.id);
      if (!Number.isFinite(eventId) || eventId <= 0) {
        res.status(400).json({error: 'Invalid event ID'});
        return;
      }

      const ev = (await db.select().from(centreEvents).where(eq(centreEvents.id, eventId)))[0];
      if (!ev) {
        res.status(404).json({error: 'Event not found'});
        return;
      }

      const files = Array.isArray(req.files) ? req.files : [];
      if (files.length === 0) {
        res.status(400).json({error: 'Select at least one image to upload.'});
        return;
      }

      const existingRows = await db
        .select({id: eventImages.id, position: eventImages.position})
        .from(eventImages)
        .where(eq(eventImages.eventId, ev.id));

      if (existingRows.length + files.length > MAX_EVENT_GALLERY_IMAGES) {
        const remaining = Math.max(0, MAX_EVENT_GALLERY_IMAGES - existingRows.length);
        res.status(400).json({
          error:
            remaining === 0
              ? `This event already has the maximum of ${MAX_EVENT_GALLERY_IMAGES} gallery photos.`
              : `You can add at most ${remaining} more ${remaining === 1 ? 'photo' : 'photos'} (limit ${MAX_EVENT_GALLERY_IMAGES} per event).`,
        });
        return;
      }

      let captions: string[] = [];
      const rawCaptions = (req.body as {captions?: string | string[]})?.captions;
      if (Array.isArray(rawCaptions)) {
        captions = rawCaptions.map((c) => String(c || '').trim().slice(0, MAX_GALLERY_CAPTION_LENGTH));
      } else if (typeof rawCaptions === 'string' && rawCaptions.trim()) {
        try {
          const parsed = JSON.parse(rawCaptions);
          if (Array.isArray(parsed)) {
            captions = parsed.map((c) => String(c || '').trim().slice(0, MAX_GALLERY_CAPTION_LENGTH));
          } else {
            captions = [rawCaptions.trim().slice(0, MAX_GALLERY_CAPTION_LENGTH)];
          }
        } catch {
          captions = [rawCaptions.trim().slice(0, MAX_GALLERY_CAPTION_LENGTH)];
        }
      }

      const captionCheck = validateCleanFields(
        captions.map((value, idx) => ({label: `Photo ${idx + 1} caption`, value})),
      );
      if (!captionCheck.allowed) {
        res.status(400).json({error: captionCheck.reason});
        return;
      }

      let nextPosition = existingRows.reduce((max, row) => Math.max(max, row.position + 1), 0);
      const storedFiles: Array<{filename: string; thumbFilename: string}> = [];
      const insertedRows: Array<typeof eventImages.$inferSelect> = [];
      const now = new Date().toISOString();

      try {
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const optimized = await optimizeEventGalleryImage(file.buffer);
          await storeEventGalleryAsset(optimized);
          storedFiles.push({
            filename: optimized.filename,
            thumbFilename: optimized.thumbFilename,
          });

          const inserted = (
            await db
              .insert(eventImages)
              .values({
                eventId: ev.id,
                filename: optimized.filename,
                thumbFilename: optimized.thumbFilename,
                originalName: sanitizeOriginalImageName(file.originalname),
                caption: captions[i] || '',
                width: optimized.width,
                height: optimized.height,
                sizeBytes: optimized.sizeBytes,
                thumbSizeBytes: optimized.thumbSizeBytes,
                position: nextPosition++,
                uploadedById: req.user!.id,
                createdAt: now,
              })
              .returning()
          )[0];
          insertedRows.push(inserted);
        }

        broadcastEventUpdated(ev.id);
        const [serializedEvent] = await serializeEventsList([ev], req.user!);
        res.status(201).json({
          images: insertedRows.map(serializeEventGalleryRow),
          event: serializedEvent,
        });
      } catch (err) {
        if (storedFiles.length > 0 && insertedRows.length < storedFiles.length) {
          const insertedNames = new Set(insertedRows.map((r) => r.filename));
          const orphanFiles = storedFiles.filter((f) => !insertedNames.has(f.filename));
          if (orphanFiles.length > 0) {
            await deleteEventGalleryFiles(orphanFiles);
          }
        }
        if (err instanceof EventGalleryImageError) {
          res.status(err.status).json({error: err.message});
          return;
        }
        console.error('Failed to upload event gallery images:', err);
        res.status(500).json({error: 'Failed to process gallery images.'});
      }
    },
  );

  // Admin / Event creator: Update gallery photo caption or position
  app.patch(
    '/api/admin/events/:id/gallery/:imageId',
    requireAuth,
    requireRight('canManageEvents'),
    async (req: AuthenticatedRequest, res: Response) => {
      const eventId = Number(req.params.id);
      const imageId = Number(req.params.imageId);
      if (!Number.isFinite(eventId) || !Number.isFinite(imageId)) {
        res.status(400).json({error: 'Invalid event or image ID'});
        return;
      }

      const existing = (
        await db
          .select()
          .from(eventImages)
          .where(and(eq(eventImages.id, imageId), eq(eventImages.eventId, eventId)))
      )[0];
      if (!existing) {
        res.status(404).json({error: 'Gallery image not found'});
        return;
      }

      const body = req.body as {caption?: string; position?: number};
      const updates: Partial<typeof eventImages.$inferInsert> = {};

      if (typeof body.caption === 'string') {
        const cleanCaption = body.caption.trim().slice(0, MAX_GALLERY_CAPTION_LENGTH);
        const check = validateCleanFields([{label: 'Photo caption', value: cleanCaption}]);
        if (!check.allowed) {
          res.status(400).json({error: check.reason});
          return;
        }
        updates.caption = cleanCaption;
      }

      if (body.position !== undefined) {
        const pos = Number(body.position);
        if (!Number.isInteger(pos) || pos < 0 || pos > 1000) {
          res.status(400).json({error: 'Position must be a valid non-negative integer.'});
          return;
        }
        updates.position = pos;
      }

      if (Object.keys(updates).length === 0) {
        res.json({image: serializeEventGalleryRow(existing)});
        return;
      }

      const updated = (
        await db
          .update(eventImages)
          .set(updates)
          .where(eq(eventImages.id, existing.id))
          .returning()
      )[0];

      broadcastEventUpdated(eventId);
      res.json({image: serializeEventGalleryRow(updated)});
    },
  );

  // Admin / Event creator: Reorder gallery images atomically
  app.post(
    '/api/admin/events/:id/gallery/reorder',
    requireAuth,
    requireRight('canManageEvents'),
    async (req: AuthenticatedRequest, res: Response) => {
      const eventId = Number(req.params.id);
      if (!Number.isFinite(eventId) || eventId <= 0) {
        res.status(400).json({error: 'Invalid event ID'});
        return;
      }

      const body = req.body as {imageIds?: unknown};
      if (!Array.isArray(body.imageIds)) {
        res.status(400).json({error: 'Provide an ordered list of image IDs.'});
        return;
      }

      const orderedIds = Array.from(
        new Set(
          body.imageIds
            .map((v) => Number(v))
            .filter((n) => Number.isInteger(n) && n > 0),
        ),
      );
      const currentRows = await db
        .select()
        .from(eventImages)
        .where(eq(eventImages.eventId, eventId))
        .orderBy(asc(eventImages.position), asc(eventImages.id));

      const validIdSet = new Set(currentRows.map((r) => r.id));
      const finalOrder = [
        ...orderedIds.filter((id) => validIdSet.has(id)),
        ...currentRows.map((r) => r.id).filter((id) => !orderedIds.includes(id)),
      ];

      await Promise.all(
        finalOrder.map((id, idx) =>
          db
            .update(eventImages)
            .set({position: idx})
            .where(and(eq(eventImages.id, id), eq(eventImages.eventId, eventId))),
        ),
      );

      broadcastEventUpdated(eventId);
      const refreshed = await db
        .select()
        .from(eventImages)
        .where(eq(eventImages.eventId, eventId))
        .orderBy(asc(eventImages.position), asc(eventImages.id));
      res.json({images: refreshed.map(serializeEventGalleryRow)});
    },
  );

  // Admin / Event creator: Delete a gallery image and remove stored WebP variants
  app.delete(
    '/api/admin/events/:id/gallery/:imageId',
    requireAuth,
    requireRight('canManageEvents'),
    async (req: AuthenticatedRequest, res: Response) => {
      const eventId = Number(req.params.id);
      const imageId = Number(req.params.imageId);
      if (!Number.isFinite(eventId) || !Number.isFinite(imageId)) {
        res.status(400).json({error: 'Invalid event or image ID'});
        return;
      }

      const existing = (
        await db
          .select()
          .from(eventImages)
          .where(and(eq(eventImages.id, imageId), eq(eventImages.eventId, eventId)))
      )[0];
      if (!existing) {
        res.status(404).json({error: 'Gallery image not found'});
        return;
      }

      await db.delete(eventImages).where(eq(eventImages.id, existing.id));
      await deleteEventGalleryFiles([
        {filename: existing.filename, thumbFilename: existing.thumbFilename},
      ]);
      broadcastEventUpdated(eventId);

      const ev = (await db.select().from(centreEvents).where(eq(centreEvents.id, eventId)))[0];
      const serializedEvent = ev ? (await serializeEventsList([ev], req.user!))[0] : null;
      res.json({ok: true, deletedId: existing.id, event: serializedEvent});
    },
  );

  // Admin / Manager: List all people who RSVPed to an event with contact/identity details
  app.get(
    '/api/admin/events/:id/rsvps',
    requireAuth,
    requireMonitorAccess,
    async (req: AuthenticatedRequest, res: Response) => {
      const eventId = Number(req.params.id);
      if (!Number.isFinite(eventId)) {
        res.status(400).json({error: 'Invalid event ID'});
        return;
      }

      const ev = (await db.select().from(centreEvents).where(eq(centreEvents.id, eventId)))[0];
      if (!ev) {
        res.status(404).json({error: 'Event not found'});
        return;
      }

      const rsvpRows = await db
        .select({
          rsvpId: eventRsvps.id,
          eventId: eventRsvps.eventId,
          userId: eventRsvps.userId,
          rsvpedAt: eventRsvps.createdAt,
          name: users.name,
          email: users.email,
          phone: users.phone,
          nationalId: users.nationalId,
          nationalIdStatus: users.nationalIdStatus,
          nationalIdKind: users.nationalIdKind,
          location: users.location,
          role: users.role,
          departmentId: users.departmentId,
          avatarUrl: users.avatarUrl,
          avatarColor: users.avatarColor,
          isBlocked: users.isBlocked,
          lockedUntil: users.lockedUntil,
          faceReferenceUrl: users.faceReferenceUrl,
        })
        .from(eventRsvps)
        .innerJoin(users, eq(eventRsvps.userId, users.id))
        .where(eq(eventRsvps.eventId, ev.id));

      const deptIds = Array.from(
        new Set(
          rsvpRows
            .map((r) => r.departmentId)
            .filter((id): id is number => typeof id === 'number' && id > 0),
        ),
      );
      const deptRows =
        deptIds.length > 0
          ? await db
              .select({
                id: departments.id,
                name: departments.name,
                shortCode: departments.shortCode,
              })
              .from(departments)
              .where(inArray(departments.id, deptIds))
          : [];
      const deptMap = new Map(deptRows.map((d) => [d.id, d]));

      const attendees = rsvpRows
        .sort((a, b) => b.rsvpedAt.localeCompare(a.rsvpedAt))
        .map((r) => {
          const dept = r.departmentId ? deptMap.get(r.departmentId) : undefined;
          return {
            rsvpId: r.rsvpId,
            eventId: r.eventId,
            userId: r.userId,
            rsvpedAt: r.rsvpedAt,
            name: r.name,
            email: r.email,
            phone: r.phone || '',
            nationalId: r.nationalId || '',
            nationalIdStatus: r.nationalIdStatus || 'unverified',
            nationalIdKind: r.nationalIdKind || '',
            location: r.location || '',
            role: r.role,
            departmentName: dept?.name || null,
            departmentShortCode: dept?.shortCode || null,
            avatarUrl: r.avatarUrl || null,
            avatarColor: r.avatarColor || '#DC2626',
            isBlocked: Boolean(r.isBlocked),
            isLocked: isUserAccountLocked({lockedUntil: r.lockedUntil}),
            hasFaceReference: Boolean(r.faceReferenceUrl),
          };
        });

      const [serializedEvent] = await serializeEventsList([ev], req.user!);
      res.json({event: serializedEvent, rsvps: attendees});
    },
  );

  // Admin / Manager: Directly invite/add a user to an event RSVP list
  app.post(
    '/api/admin/events/:id/rsvps',
    requireAuth,
    requireRight('canManageEvents'),
    async (req: AuthenticatedRequest, res: Response) => {
      const eventId = Number(req.params.id);
      if (!Number.isFinite(eventId)) {
        res.status(400).json({error: 'Invalid event ID'});
        return;
      }

      const ev = (await db.select().from(centreEvents).where(eq(centreEvents.id, eventId)))[0];
      if (!ev) {
        res.status(404).json({error: 'Event not found'});
        return;
      }
      if (ev.isCancelled) {
        res.status(400).json({error: 'Cannot add attendees to a cancelled event.'});
        return;
      }

      const body = (req.body || {}) as {
        userId?: number;
        notifyUser?: boolean;
      };
      const targetUserId = Number(body.userId);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        res.status(400).json({error: 'Select a valid user to invite.'});
        return;
      }

      const targetUser = (await db
        .select()
        .from(users)
        .where(eq(users.id, targetUserId)))[0];
      if (!targetUser) {
        res.status(404).json({error: 'User not found'});
        return;
      }
      if (targetUser.isBlocked) {
        res.status(400).json({error: 'Blocked accounts cannot be invited to events.'});
        return;
      }

      const existingRsvp = (await db
        .select()
        .from(eventRsvps)
        .where(and(eq(eventRsvps.eventId, ev.id), eq(eventRsvps.userId, targetUser.id))))[0];

      if (!existingRsvp) {
        if (typeof ev.capacity === 'number' && ev.capacity > 0) {
          const currentCount =
            (await db
              .select({count: sql<number>`cast(count(*) as integer)`})
              .from(eventRsvps)
              .where(eq(eventRsvps.eventId, ev.id)))[0]?.count || 0;
          if (currentCount >= ev.capacity) {
            res.status(409).json({error: 'This event has reached full capacity.'});
            return;
          }
        }
        await db
          .insert(eventRsvps)
          .values({
            eventId: ev.id,
            userId: targetUser.id,
            createdAt: new Date().toISOString(),
          })
          .onConflictDoNothing();
      }

      await recordComplianceAudit({
        req,
        actorUserId: req.user!.id,
        targetUserId: targetUser.id,
        category: 'governance',
        action: 'event_invite_added',
        summary: `${req.user!.name} added ${targetUser.name} (${targetUser.email}) to "${ev.title}" (${ev.eventDate}).`,
      });

      const shouldNotify = body.notifyUser !== false && !existingRsvp;
      if (shouldNotify) {
        void (async () => {
          await sendPushToUsers([targetUser.id], {
            title: `Invited: ${ev.title}`,
            body: `${ev.eventDate}${ev.location ? ` · ${ev.location}` : ''}`,
            url: '/centre',
          });
          if (targetUser.emailNotifications && targetUser.email) {
            await sendEmailNotification({
              to: targetUser.email,
              subject: `Event Invitation: ${ev.title}`,
              text: `Hello ${targetUser.name},\n\nYou have been added to the attendee list for "${ev.title}" on ${ev.eventDate}${ev.location ? ` at ${ev.location}` : ''}.`,
              html: `<p>Hello <strong>${escapeHtml(targetUser.name)}</strong>,</p><p>You have been added to the attendee list for <strong>${escapeHtml(ev.title)}</strong> on ${escapeHtml(ev.eventDate)}${ev.location ? ` at ${escapeHtml(ev.location)}` : ''}.</p>`,
            });
          }
        })();
      }

      const rsvpCount =
        (await db
          .select({count: sql<number>`cast(count(*) as integer)`})
          .from(eventRsvps)
          .where(eq(eventRsvps.eventId, ev.id)))[0]?.count || 0;

      broadcastEventUpdated(ev.id);
      res.status(201).json({ok: true, rsvpCount});
    },
  );

  // Admin / Manager: Revoke a single person's RSVP/invite for an event
  app.delete(
    '/api/admin/events/:id/rsvps/:userId',
    requireAuth,
    requireRight('canManageEvents'),
    async (req: AuthenticatedRequest, res: Response) => {
      const eventId = Number(req.params.id);
      const targetUserId = Number(req.params.userId);
      if (!Number.isFinite(eventId) || !Number.isFinite(targetUserId)) {
        res.status(400).json({error: 'Invalid event or user ID'});
        return;
      }

      const ev = (await db.select().from(centreEvents).where(eq(centreEvents.id, eventId)))[0];
      if (!ev) {
        res.status(404).json({error: 'Event not found'});
        return;
      }

      const existing = (await db
        .select()
        .from(eventRsvps)
        .where(and(eq(eventRsvps.eventId, ev.id), eq(eventRsvps.userId, targetUserId))))[0];
      if (!existing) {
        res.status(404).json({error: 'RSVP record not found'});
        return;
      }

      const body = (req.body || {}) as {reason?: string; notifyUser?: boolean};
      const rawReason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';
      if (rawReason) {
        const reasonCheck = validateCleanFields([{label: 'Reason', value: rawReason}]);
        if (!reasonCheck.allowed) {
          res.status(400).json({error: reasonCheck.reason});
          return;
        }
      }

      const targetUser = (await db
        .select()
        .from(users)
        .where(eq(users.id, targetUserId)))[0];

      await db.delete(eventRsvps).where(eq(eventRsvps.id, existing.id));

      await recordComplianceAudit({
        req,
        actorUserId: req.user!.id,
        targetUserId,
        category: 'governance',
        action: 'event_invite_revoked',
        summary: `${req.user!.name} revoked event RSVP/invite for ${targetUser ? `${targetUser.name} (${targetUser.email})` : `user #${targetUserId}`} on "${ev.title}"${rawReason ? ` — Reason: ${rawReason}` : ''}.`,
      });

      const shouldNotify = body.notifyUser !== false;
      if (shouldNotify && targetUser && !targetUser.isBlocked) {
        void (async () => {
          const reasonSuffix = rawReason ? ` Reason: ${rawReason}` : '';
          await sendPushToUsers([targetUser.id], {
            title: `Event invite updated: ${ev.title}`,
            body: `Your RSVP for ${ev.eventDate} was revoked.${reasonSuffix}`.slice(0, 140),
            url: '/centre',
          });
          if (targetUser.emailNotifications && targetUser.email) {
            await sendEmailNotification({
              to: targetUser.email,
              subject: `Update on ${ev.title}: Invitation Revoked`,
              text: `Hello ${targetUser.name},\n\nYour RSVP / invitation for "${ev.title}" (${ev.eventDate}) has been revoked by centre staff.${reasonSuffix}`,
              html: `<p>Hello <strong>${escapeHtml(targetUser.name)}</strong>,</p><p>Your RSVP / invitation for <strong>${escapeHtml(ev.title)}</strong> (${escapeHtml(ev.eventDate)}) has been revoked by centre staff.</p>${rawReason ? `<p><strong>Reason:</strong> ${escapeHtml(rawReason)}</p>` : ''}`,
            });
          }
        })();
      }

      const rsvpCount =
        (await db
          .select({count: sql<number>`cast(count(*) as integer)`})
          .from(eventRsvps)
          .where(eq(eventRsvps.eventId, ev.id)))[0]?.count || 0;

      broadcastEventUpdated(ev.id);
      res.json({ok: true, rsvpCount});
    },
  );

  // Admin / Manager: Bulk revoke multiple RSVPs/invites for an event
  app.post(
    '/api/admin/events/:id/rsvps/bulk-revoke',
    requireAuth,
    requireRight('canManageEvents'),
    async (req: AuthenticatedRequest, res: Response) => {
      const eventId = Number(req.params.id);
      if (!Number.isFinite(eventId)) {
        res.status(400).json({error: 'Invalid event ID'});
        return;
      }

      const ev = (await db.select().from(centreEvents).where(eq(centreEvents.id, eventId)))[0];
      if (!ev) {
        res.status(404).json({error: 'Event not found'});
        return;
      }

      const body = (req.body || {}) as {
        userIds?: unknown;
        reason?: string;
        notifyUsers?: boolean;
      };
      const rawIds = Array.isArray(body.userIds) ? body.userIds : [];
      const userIds = Array.from(
        new Set(
          rawIds
            .map((v) => Number(v))
            .filter((n) => Number.isInteger(n) && n > 0),
        ),
      ).slice(0, 500);

      if (userIds.length === 0) {
        res.status(400).json({error: 'Select at least one attendee to revoke.'});
        return;
      }

      const rawReason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';
      if (rawReason) {
        const reasonCheck = validateCleanFields([{label: 'Reason', value: rawReason}]);
        if (!reasonCheck.allowed) {
          res.status(400).json({error: reasonCheck.reason});
          return;
        }
      }

      const deletedRows = await db
        .delete(eventRsvps)
        .where(and(eq(eventRsvps.eventId, ev.id), inArray(eventRsvps.userId, userIds)))
        .returning({userId: eventRsvps.userId});

      const revokedUserIds = deletedRows.map((r) => r.userId);
      if (revokedUserIds.length > 0) {
        await recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          category: 'governance',
          action: 'event_invites_bulk_revoked',
          summary: `${req.user!.name} revoked ${revokedUserIds.length} event RSVP(s) on "${ev.title}"${rawReason ? ` — Reason: ${rawReason}` : ''}.`,
        });

        if (body.notifyUsers !== false) {
          const affectedUsers = await db
            .select()
            .from(users)
            .where(inArray(users.id, revokedUserIds));
          void (async () => {
            const activeUsers = affectedUsers.filter((u) => !u.isBlocked);
            const reasonSuffix = rawReason ? ` Reason: ${rawReason}` : '';
            if (activeUsers.length > 0) {
              await sendPushToUsers(
                activeUsers.map((u) => u.id),
                {
                  title: `Event invite updated: ${ev.title}`,
                  body: `Your RSVP for ${ev.eventDate} was revoked.${reasonSuffix}`.slice(0, 140),
                  url: '/centre',
                },
              );
              for (const u of activeUsers) {
                if (u.emailNotifications && u.email) {
                  await sendEmailNotification({
                    to: u.email,
                    subject: `Update on ${ev.title}: Invitation Revoked`,
                    text: `Hello ${u.name},\n\nYour RSVP / invitation for "${ev.title}" (${ev.eventDate}) has been revoked by centre staff.${reasonSuffix}`,
                    html: `<p>Hello <strong>${escapeHtml(u.name)}</strong>,</p><p>Your RSVP / invitation for <strong>${escapeHtml(ev.title)}</strong> (${escapeHtml(ev.eventDate)}) has been revoked by centre staff.</p>${rawReason ? `<p><strong>Reason:</strong> ${escapeHtml(rawReason)}</p>` : ''}`,
                  });
                }
              }
            }
          })();
        }
      }

      const rsvpCount =
        (await db
          .select({count: sql<number>`cast(count(*) as integer)`})
          .from(eventRsvps)
          .where(eq(eventRsvps.eventId, ev.id)))[0]?.count || 0;

      broadcastEventUpdated(ev.id);
      res.json({ok: true, revokedCount: revokedUserIds.length, rsvpCount});
    },
  );

  // =========================================================================
  // Direct Messaging (1-on-1 Private Chats)
  // =========================================================================

  // Block all 1-on-1 direct-message endpoints whenever private messaging is disabled
  app.use('/api/dm', requireAuth, requireDirectMessagingEnabled);

  // List active users eligible to start a private conversation with (non-PII fields only)
  app.get(
    '/api/dm/users',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
      const q = rawQuery.toLowerCase();
      const onlineSet = new Set(getOnlineUserIds());

      const [allUsers, activeDepts] = await Promise.all([
        db
          .select({
            id: users.id,
            name: users.name,
            role: users.role,
            avatarColor: users.avatarColor,
            avatarUrl: users.avatarUrl,
            departmentId: users.departmentId,
            isBlocked: users.isBlocked,
          })
          .from(users)
          .where(and(ne(users.id, user.id), eq(users.isBlocked, false))),
        db
          .select({
            id: departments.id,
            name: departments.name,
            shortCode: departments.shortCode,
            isApproved: departments.isApproved,
            isBlocked: departments.isBlocked,
            isGeneral: departments.isGeneral,
          })
          .from(departments)
          .where(eq(departments.isGeneral, false)),
      ]);

      const deptMap = new Map(activeDepts.map((d) => [d.id, d]));

      const filtered = allUsers
        .filter((u) => {
          if (u.isBlocked) return false;
          if (u.role === 'department') {
            if (!u.departmentId) return false;
            const dept = deptMap.get(u.departmentId);
            if (!dept || !dept.isApproved || dept.isBlocked) return false;
          }
          if (!q) return true;
          const dept = u.departmentId ? deptMap.get(u.departmentId) : undefined;
          return (
            u.name.toLowerCase().includes(q) ||
            (dept?.shortCode?.toLowerCase().includes(q) ?? false) ||
            (dept?.name?.toLowerCase().includes(q) ?? false)
          );
        })
        .map((u) => {
          const dept = u.role === 'department' && u.departmentId ? deptMap.get(u.departmentId) : undefined;
          return {
            id: u.id,
            name: u.name,
            role: u.role,
            avatarColor: u.avatarColor,
            avatarUrl: u.avatarUrl || null,
            isOnline: onlineSet.has(u.id),
            departmentId: u.departmentId ?? null,
            departmentShortCode: dept?.shortCode || null,
          };
        })
        .sort((a, b) => {
          if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
          return a.name.localeCompare(b.name);
        })
        .slice(0, 120);

      res.json({users: filtered});
    },
  );

  // List caller's 1-on-1 conversations ordered by latest activity
  app.get(
    '/api/dm/conversations',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const convRows = await db
        .select()
        .from(directConversations)
        .where(
          or(
            and(
              eq(directConversations.userOneId, user.id),
              isNull(directConversations.userOneHiddenAt),
            ),
            and(
              eq(directConversations.userTwoId, user.id),
              isNull(directConversations.userTwoHiddenAt),
            ),
          ),
        )
        .orderBy(
          desc(sql`COALESCE(${directConversations.lastMessageAt}, ${directConversations.createdAt})`),
          desc(directConversations.id),
        );

      const serialized = await serializeDirectConversations(convRows, user.id);
      res.json({conversations: serialized});
    },
  );

  // Find or create a canonical 1-on-1 conversation with peerUserId
  app.post(
    '/api/dm/conversations',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
        res.status(403).json({
          error: 'Read-only manager accounts cannot start private conversations.',
        });
        return;
      }

      const peerUserId = Number(req.body?.peerUserId);
      if (!Number.isFinite(peerUserId) || peerUserId <= 0 || !Number.isInteger(peerUserId)) {
        res.status(400).json({error: 'Invalid recipient user ID.'});
        return;
      }
      if (peerUserId === user.id) {
        res.status(400).json({error: 'You cannot start a private chat with yourself.'});
        return;
      }

      const peer = (
        await db
          .select({
            id: users.id,
            role: users.role,
            departmentId: users.departmentId,
            isBlocked: users.isBlocked,
          })
          .from(users)
          .where(eq(users.id, peerUserId))
      )[0];
      if (!peer || peer.isBlocked) {
        res.status(404).json({error: 'Recipient user is unavailable.'});
        return;
      }
      if (peer.role === 'department') {
        const peerDept = peer.departmentId
          ? (
              await db
                .select({isApproved: departments.isApproved, isBlocked: departments.isBlocked})
                .from(departments)
                .where(eq(departments.id, peer.departmentId))
            )[0]
          : null;
        if (!peerDept || !peerDept.isApproved || peerDept.isBlocked) {
          res.status(403).json({error: 'This department officer account is currently unavailable.'});
          return;
        }
      }

      const userOneId = Math.min(user.id, peer.id);
      const userTwoId = Math.max(user.id, peer.id);
      const now = new Date().toISOString();

      await db
        .insert(directConversations)
        .values({
          userOneId,
          userTwoId,
          createdAt: now,
        })
        .onConflictDoNothing();

      const conv = (
        await db
          .select()
          .from(directConversations)
          .where(
            and(
              eq(directConversations.userOneId, userOneId),
              eq(directConversations.userTwoId, userTwoId),
            ),
          )
      )[0];

      if (!conv) {
        res.status(500).json({error: 'Unable to open private conversation.'});
        return;
      }

      let activeConv = conv;
      const isUserOne = conv.userOneId === user.id;
      if ((isUserOne && conv.userOneHiddenAt) || (!isUserOne && conv.userTwoHiddenAt)) {
        const unhidePatch = isUserOne ? {userOneHiddenAt: null} : {userTwoHiddenAt: null};
        await db
          .update(directConversations)
          .set(unhidePatch)
          .where(eq(directConversations.id, conv.id));
        activeConv = {...conv, ...unhidePatch};
      }

      invalidateWsDmCache(activeConv.id);
      const [serialized] = await serializeDirectConversations([activeConv], user.id);
      res.json({conversation: serialized});
    },
  );

  // Fetch paginated messages for a direct conversation (participant-only)
  app.get(
    '/api/dm/conversations/:id/messages',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const convId = Number(req.params.id);
      if (!Number.isFinite(convId) || convId <= 0 || !Number.isInteger(convId)) {
        res.status(400).json({error: 'Invalid conversation ID.'});
        return;
      }

      const conv = (
        await db
          .select()
          .from(directConversations)
          .where(eq(directConversations.id, convId))
      )[0];
      if (!conv) {
        res.status(404).json({error: 'Conversation not found.'});
        return;
      }
      if (conv.userOneId !== user.id && conv.userTwoId !== user.id) {
        res.status(403).json({error: 'You do not have access to this private conversation.'});
        return;
      }

      const rawLimit = Number(req.query.limit);
      const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.trunc(rawLimit))) : 60;
      const rawBefore = Number(req.query.before);
      const beforeId = Number.isFinite(rawBefore) && rawBefore > 0 ? Math.trunc(rawBefore) : null;

      const clearedId =
        (conv.userOneId === user.id
          ? conv.userOneClearedBeforeMsgId
          : conv.userTwoClearedBeforeMsgId) || 0;
      const msgConditions = [eq(directMessages.conversationId, conv.id)];
      if (beforeId) msgConditions.push(lt(directMessages.id, beforeId));
      if (clearedId > 0) msgConditions.push(gt(directMessages.id, clearedId));

      const rowsDesc = await db
        .select()
        .from(directMessages)
        .where(and(...msgConditions))
        .orderBy(desc(directMessages.id))
        .limit(limit + 1);

      const hasMore = rowsDesc.length > limit;
      const sliced = hasMore ? rowsDesc.slice(0, limit) : rowsDesc;
      const chronological = sliced.reverse();
      const nextBeforeId = hasMore && chronological.length > 0 ? chronological[0].id : null;

      const [serializedConv] = await serializeDirectConversations([conv], user.id);
      const hydrated = await hydrateDirectMessages(chronological);

      res.json({
        conversation: serializedConv,
        messages: hydrated,
        pagination: {
          hasMore,
          nextBeforeId,
          limit,
        },
      });
    },
  );

  // Mark a direct conversation as read up to the latest message
  app.post(
    '/api/dm/conversations/:id/read',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const convId = Number(req.params.id);
      if (!Number.isFinite(convId) || convId <= 0 || !Number.isInteger(convId)) {
        res.status(400).json({error: 'Invalid conversation ID.'});
        return;
      }

      const conv = (
        await db
          .select()
          .from(directConversations)
          .where(eq(directConversations.id, convId))
      )[0];
      if (!conv) {
        res.status(404).json({error: 'Conversation not found.'});
        return;
      }
      if (conv.userOneId !== user.id && conv.userTwoId !== user.id) {
        res.status(403).json({error: 'You do not have access to this private conversation.'});
        return;
      }

      const latestRow = (
        await db
          .select({id: directMessages.id})
          .from(directMessages)
          .where(eq(directMessages.conversationId, conv.id))
          .orderBy(desc(directMessages.id))
          .limit(1)
      )[0];
      const latestId = latestRow?.id ?? null;

      if (latestId) {
        if (conv.userOneId === user.id) {
          const nextId = Math.max(conv.userOneLastReadMsgId || 0, latestId);
          await db
            .update(directConversations)
            .set({userOneLastReadMsgId: nextId})
            .where(eq(directConversations.id, conv.id));
        } else {
          const nextId = Math.max(conv.userTwoLastReadMsgId || 0, latestId);
          await db
            .update(directConversations)
            .set({userTwoLastReadMsgId: nextId})
            .where(eq(directConversations.id, conv.id));
        }
      }

      res.json({ok: true, lastReadMsgId: latestId});
    },
  );

  const loadParticipantDirectConversation = async (
    req: AuthenticatedRequest,
    res: Response,
  ) => {
    const user = req.user!;
    const convId = Number(req.params.id);
    if (!Number.isSafeInteger(convId) || convId <= 0) {
      res.status(400).json({error: 'Invalid conversation ID.'});
      return null;
    }
    const conv = (
      await db
        .select()
        .from(directConversations)
        .where(eq(directConversations.id, convId))
    )[0];
    if (!conv) {
      res.status(404).json({error: 'Conversation not found.'});
      return null;
    }
    if (conv.userOneId !== user.id && conv.userTwoId !== user.id) {
      res.status(403).json({error: 'You do not have access to this private conversation.'});
      return null;
    }
    return conv;
  };

  // Mark a direct conversation as unread from the latest visible incoming message (caller-only)
  app.post(
    '/api/dm/conversations/:id/unread',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const conv = await loadParticipantDirectConversation(req, res);
      if (!conv) return;

      const isUserOne = conv.userOneId === user.id;
      const clearedId =
        (isUserOne ? conv.userOneClearedBeforeMsgId : conv.userTwoClearedBeforeMsgId) || 0;

      const latestIncoming = (
        await db
          .select({id: directMessages.id})
          .from(directMessages)
          .where(
            and(
              eq(directMessages.conversationId, conv.id),
              ne(directMessages.senderId, user.id),
              clearedId > 0 ? gt(directMessages.id, clearedId) : sql`1 = 1`,
            ),
          )
          .orderBy(desc(directMessages.id))
          .limit(1)
      )[0];

      if (!latestIncoming) {
        res.status(400).json({error: 'There are no received messages to mark as unread.'});
        return;
      }

      const nextReadId = Math.max(clearedId, latestIncoming.id - 1);
      await db
        .update(directConversations)
        .set(isUserOne ? {userOneLastReadMsgId: nextReadId} : {userTwoLastReadMsgId: nextReadId})
        .where(eq(directConversations.id, conv.id));

      res.json({ok: true, unreadCount: 1, lastReadMsgId: nextReadId});
    },
  );

  // Update per-participant direct conversation preferences (mute / pin)
  app.patch(
    '/api/dm/conversations/:id/preferences',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const conv = await loadParticipantDirectConversation(req, res);
      if (!conv) return;

      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        res.status(400).json({error: 'Invalid preferences payload.'});
        return;
      }

      const hasMuted = Object.prototype.hasOwnProperty.call(body, 'muted');
      const hasPinned = Object.prototype.hasOwnProperty.call(body, 'pinned');
      if (!hasMuted && !hasPinned) {
        res.status(400).json({error: 'Provide muted or pinned preference to update.'});
        return;
      }
      if (hasMuted && typeof body.muted !== 'boolean') {
        res.status(400).json({error: 'Muted must be a boolean.'});
        return;
      }
      if (hasPinned && typeof body.pinned !== 'boolean') {
        res.status(400).json({error: 'Pinned must be a boolean.'});
        return;
      }

      const isUserOne = conv.userOneId === user.id;
      const patch: Partial<typeof directConversations.$inferInsert> = {};
      if (hasMuted) {
        if (isUserOne) patch.userOneMuted = body.muted;
        else patch.userTwoMuted = body.muted;
      }
      if (hasPinned) {
        if (isUserOne) patch.userOnePinned = body.pinned;
        else patch.userTwoPinned = body.pinned;
      }

      await db
        .update(directConversations)
        .set(patch)
        .where(eq(directConversations.id, conv.id));

      const updatedConv = {...conv, ...patch};
      const [serialized] = await serializeDirectConversations([updatedConv], user.id);
      res.json({ok: true, conversation: serialized});
    },
  );

  // Clear direct conversation message history for the caller only
  app.delete(
    '/api/dm/conversations/:id/messages',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const conv = await loadParticipantDirectConversation(req, res);
      if (!conv) return;

      const latestRow = (
        await db
          .select({id: directMessages.id})
          .from(directMessages)
          .where(eq(directMessages.conversationId, conv.id))
          .orderBy(desc(directMessages.id))
          .limit(1)
      )[0];
      const latestId = latestRow?.id ?? 0;

      const isUserOne = conv.userOneId === user.id;
      const prevClearedId =
        (isUserOne ? conv.userOneClearedBeforeMsgId : conv.userTwoClearedBeforeMsgId) || 0;
      const prevReadId = (isUserOne ? conv.userOneLastReadMsgId : conv.userTwoLastReadMsgId) || 0;
      const nextClearedId = Math.max(prevClearedId, latestId);
      const nextReadId = Math.max(prevReadId, nextClearedId);

      await db
        .update(directConversations)
        .set(
          isUserOne
            ? {userOneClearedBeforeMsgId: nextClearedId, userOneLastReadMsgId: nextReadId}
            : {userTwoClearedBeforeMsgId: nextClearedId, userTwoLastReadMsgId: nextReadId},
        )
        .where(eq(directConversations.id, conv.id));

      res.json({ok: true, clearedBeforeMsgId: nextClearedId});
    },
  );

  // Remove direct conversation from caller's list and clear caller's visible history
  app.delete(
    '/api/dm/conversations/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const conv = await loadParticipantDirectConversation(req, res);
      if (!conv) return;

      const latestRow = (
        await db
          .select({id: directMessages.id})
          .from(directMessages)
          .where(eq(directMessages.conversationId, conv.id))
          .orderBy(desc(directMessages.id))
          .limit(1)
      )[0];
      const latestId = latestRow?.id ?? 0;

      const isUserOne = conv.userOneId === user.id;
      const prevClearedId =
        (isUserOne ? conv.userOneClearedBeforeMsgId : conv.userTwoClearedBeforeMsgId) || 0;
      const prevReadId = (isUserOne ? conv.userOneLastReadMsgId : conv.userTwoLastReadMsgId) || 0;
      const nextClearedId = Math.max(prevClearedId, latestId);
      const nextReadId = Math.max(prevReadId, nextClearedId);
      const now = new Date().toISOString();

      await db
        .update(directConversations)
        .set(
          isUserOne
            ? {
                userOneHiddenAt: now,
                userOneClearedBeforeMsgId: nextClearedId,
                userOneLastReadMsgId: nextReadId,
                userOnePinned: false,
              }
            : {
                userTwoHiddenAt: now,
                userTwoClearedBeforeMsgId: nextClearedId,
                userTwoLastReadMsgId: nextReadId,
                userTwoPinned: false,
              },
        )
        .where(eq(directConversations.id, conv.id));

      invalidateWsDmCache(conv.id);
      res.json({ok: true});
    },
  );

  // Send a private direct message (supports text, replyToMessageId, quotedRoomMessageId, and up to 10 attachments)
  app.post(
    '/api/dm/conversations/:id/messages',
    requireAuth,
    uploadChannelAttachments,
    async (req: AuthenticatedRequest, res: Response) => {
      const fileMap = (req.files as Record<string, Express.Multer.File[]> | undefined) || {};
      const uploadedFiles: Express.Multer.File[] = [
        ...(fileMap.attachments || []),
        ...(fileMap.attachment || []),
      ];
      const cleanupUploadedFiles = () => {
        const names = uploadedFiles
          .map((f) => path.basename(f.filename || ''))
          .filter(Boolean);
        if (names.length > 0) {
          void Promise.allSettled(names.map((n) => deleteStoredFile('uploads', n)));
        }
      };

      try {
        const user = req.user!;
        if (user.isBlocked) {
          cleanupUploadedFiles();
          res.status(403).json({error: 'Your account is currently blocked.'});
          return;
        }
        if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
          cleanupUploadedFiles();
          res.status(403).json({
            error: 'Read-only manager accounts do not have permission to send private messages.',
          });
          return;
        }

        const convId = Number(req.params.id);
        if (!Number.isFinite(convId) || convId <= 0 || !Number.isInteger(convId)) {
          cleanupUploadedFiles();
          res.status(400).json({error: 'Invalid conversation ID.'});
          return;
        }

        const conv = (
          await db
            .select()
            .from(directConversations)
            .where(eq(directConversations.id, convId))
        )[0];
        if (!conv) {
          cleanupUploadedFiles();
          res.status(404).json({error: 'Conversation not found.'});
          return;
        }
        if (conv.userOneId !== user.id && conv.userTwoId !== user.id) {
          cleanupUploadedFiles();
          res.status(403).json({error: 'You do not have access to this private conversation.'});
          return;
        }

        const peerId = conv.userOneId === user.id ? conv.userTwoId : conv.userOneId;
        const peer = (
          await db
            .select({
              id: users.id,
              name: users.name,
              role: users.role,
              departmentId: users.departmentId,
              isBlocked: users.isBlocked,
            })
            .from(users)
            .where(eq(users.id, peerId))
        )[0];
        if (!peer || peer.isBlocked) {
          cleanupUploadedFiles();
          res.status(403).json({error: 'This recipient account is currently unavailable.'});
          return;
        }

        const rawTempId = typeof req.body.clientTempId === 'string' ? req.body.clientTempId.trim() : '';
        const clientTempId = rawTempId ? rawTempId.slice(0, 120) : null;
        if (clientTempId) {
          const existing = (
            await db
              .select()
              .from(directMessages)
              .where(
                and(
                  eq(directMessages.senderId, user.id),
                  eq(directMessages.clientTempId, clientTempId),
                ),
              )
          )[0];
          if (existing && existing.conversationId === conv.id) {
            cleanupUploadedFiles();
            const [hydrated] = await hydrateDirectMessages([existing]);
            res.status(200).json({message: hydrated, deduplicated: true});
            return;
          }
        }

        const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
        if (!content && uploadedFiles.length === 0) {
          cleanupUploadedFiles();
          res.status(400).json({error: 'Please enter a message or attach a file.'});
          return;
        }
        if (content.length > 4000) {
          cleanupUploadedFiles();
          res.status(400).json({error: 'Message is too long (maximum 4000 characters).'});
          return;
        }
        if (content) {
          const reqHost = (req.get('x-forwarded-host') || req.get('host') || '')
            .split(',')[0]
            ?.trim();
          const contentCheck = checkTextAppropriateness(content, {
            fieldLabel: 'Message',
            allowHost: reqHost || undefined,
          });
          if (!contentCheck.allowed) {
            cleanupUploadedFiles();
            res.status(400).json({error: contentCheck.reason});
            return;
          }
        }

        let validReplyToMessageId: number | null = null;
        if (req.body.replyToMessageId !== undefined && req.body.replyToMessageId !== '') {
          const rawReplyId = Number(req.body.replyToMessageId);
          if (!Number.isFinite(rawReplyId) || rawReplyId <= 0) {
            cleanupUploadedFiles();
            res.status(400).json({error: 'Invalid reply target message ID.'});
            return;
          }
          const parentMsg = (
            await db
              .select({id: directMessages.id, conversationId: directMessages.conversationId})
              .from(directMessages)
              .where(eq(directMessages.id, rawReplyId))
          )[0];
          if (!parentMsg || parentMsg.conversationId !== conv.id) {
            cleanupUploadedFiles();
            res.status(400).json({error: 'Reply target does not belong to this conversation.'});
            return;
          }
          validReplyToMessageId = parentMsg.id;
        }

        let quotedRoomMessageId: number | null = null;
        let quotedRoomSlug: string | null = null;
        let quotedRoomName: string | null = null;
        let quotedSenderName: string | null = null;
        let quotedContent = '';

        if (req.body.quotedRoomMessageId !== undefined && req.body.quotedRoomMessageId !== '') {
          const rawQuotedId = Number(req.body.quotedRoomMessageId);
          if (!Number.isFinite(rawQuotedId) || rawQuotedId <= 0) {
            cleanupUploadedFiles();
            res.status(400).json({error: 'Invalid quoted chatroom message ID.'});
            return;
          }
          const roomMsg = (
            await db
              .select()
              .from(messages)
              .where(eq(messages.id, rawQuotedId))
          )[0];
          if (!roomMsg) {
            cleanupUploadedFiles();
            res.status(404).json({error: 'Quoted chatroom message not found.'});
            return;
          }
          const roomDept = (
            await db
              .select()
              .from(departments)
              .where(eq(departments.id, roomMsg.channelId))
          )[0];
          if (!roomDept || (!roomDept.isGeneral && roomDept.isBlocked)) {
            cleanupUploadedFiles();
            res.status(403).json({error: 'Quoted chatroom is unavailable.'});
            return;
          }
          const roomType = getDeptRoomType(roomDept);
          const canAccessQuoted = await canUserReceiveChannelMessage(
            user,
            roomDept.isGeneral,
            roomDept.id,
            roomMsg.citizenId,
            roomType,
          );
          if (!canAccessQuoted) {
            cleanupUploadedFiles();
            res.status(403).json({error: 'You do not have access to the quoted chatroom message.'});
            return;
          }

          const roomSender = (
            await db
              .select({
                id: users.id,
                name: users.name,
                role: users.role,
                departmentId: users.departmentId,
              })
              .from(users)
              .where(eq(users.id, roomMsg.senderId))
          )[0];
          let resolvedQuotedSender = roomSender?.name || 'Member';
          if (roomMsg.sendAsDepartment && roomSender?.departmentId) {
            const senderDept = (
              await db
                .select({name: departments.name, shortCode: departments.shortCode})
                .from(departments)
                .where(eq(departments.id, roomSender.departmentId))
            )[0];
            if (senderDept) {
              resolvedQuotedSender = `${senderDept.name} (${senderDept.shortCode})`;
            }
          }

          const linkedPoll = (
            await db
              .select({question: polls.question})
              .from(polls)
              .where(eq(polls.messageId, roomMsg.id))
          )[0];
          const fallbackAttachmentLabel = roomMsg.attachmentName
            ? `Attachment: ${roomMsg.attachmentName}`
            : roomMsg.attachmentUrl
              ? 'Media attachment'
              : '';
          const rawQuotePreview =
            roomMsg.content?.trim() ||
            (linkedPoll ? `Poll: ${linkedPoll.question}` : fallbackAttachmentLabel);

          quotedRoomMessageId = roomMsg.id;
          quotedRoomSlug = roomDept.slug;
          quotedRoomName = roomDept.isGeneral ? '#general' : roomDept.name;
          quotedSenderName = resolvedQuotedSender.slice(0, 120);
          quotedContent = rawQuotePreview.slice(0, 500);
        }

        const primaryFile = uploadedFiles[0];
        const attachmentUrl = primaryFile ? signUploadFilename(primaryFile.filename) : null;
        const attachmentName = primaryFile ? primaryFile.originalname : null;
        const attachmentType = primaryFile
          ? inferAttachmentKind(primaryFile.mimetype, primaryFile.originalname)
          : null;
        const attachmentSize = primaryFile ? primaryFile.size : null;

        const now = new Date().toISOString();
        const inserted = (
          await db
            .insert(directMessages)
            .values({
              conversationId: conv.id,
              senderId: user.id,
              recipientId: peerId,
              replyToMessageId: validReplyToMessageId,
              quotedRoomMessageId,
              quotedRoomSlug,
              quotedRoomName,
              quotedSenderName,
              quotedContent,
              content,
              attachmentUrl,
              attachmentName,
              attachmentType,
              attachmentSize,
              clientTempId,
              createdAt: now,
            })
            .returning()
        )[0];

        for (const uploaded of uploadedFiles) {
          const mediaKind = inferAttachmentKind(uploaded.mimetype, uploaded.originalname);
          await db.insert(directMediaAssets).values({
            messageId: inserted.id,
            conversationId: conv.id,
            senderId: user.id,
            recipientId: peerId,
            mediaKind,
            storageFilename: uploaded.filename,
            originalName: uploaded.originalname,
            mimeType: uploaded.mimetype || 'application/octet-stream',
            sizeBytes: uploaded.size,
            createdAt: now,
          });
        }

        await db
          .update(directConversations)
          .set({
            lastMessageAt: now,
            userOneHiddenAt: null,
            userTwoHiddenAt: null,
            ...(conv.userOneId === user.id
              ? {userOneLastReadMsgId: inserted.id}
              : {userTwoLastReadMsgId: inserted.id}),
          })
          .where(eq(directConversations.id, conv.id));

        const [hydrated] = await hydrateDirectMessages([inserted]);
        invalidateWsDmCache(conv.id);
        await broadcastDirectMessageCreated(conv.userOneId, conv.userTwoId, hydrated);

        const peerMuted = Boolean(
          conv.userOneId === peerId ? conv.userOneMuted : conv.userTwoMuted,
        );
        if (!peerMuted) {
          void (async () => {
            const previewText =
              content ||
              (uploadedFiles.length > 1
                ? `Sent ${uploadedFiles.length} attachments`
                : `Sent attachment: ${attachmentName || 'file'}`);
            await sendPushToUsers([peerId], {
              title: user.name,
              body: previewText.slice(0, 140),
              url: `/dm/${conv.id}`,
              tag: `dm-${conv.id}`,
            });
          })();
        }

        res.status(201).json({message: hydrated});
      } catch (err) {
        cleanupUploadedFiles();
        console.error('Failed to send direct message:', err);
        res.status(500).json({error: 'Failed to send private message.'});
      }
    },
  );

  // Sender-only direct message edit
  app.patch(
    '/api/dm/messages/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
        res.status(403).json({
          error: 'Read-only manager accounts do not have permission to edit private messages.',
        });
        return;
      }

      const msgId = Number(req.params.id);
      if (!Number.isFinite(msgId) || msgId <= 0 || !Number.isInteger(msgId)) {
        res.status(400).json({error: 'Invalid message ID.'});
        return;
      }

      const msg = (
        await db.select().from(directMessages).where(eq(directMessages.id, msgId))
      )[0];
      if (!msg) {
        res.status(404).json({error: 'Message not found.'});
        return;
      }
      if (msg.senderId !== user.id) {
        res.status(403).json({error: 'Only the sender can edit this message.'});
        return;
      }

      const conv = (
        await db
          .select()
          .from(directConversations)
          .where(eq(directConversations.id, msg.conversationId))
      )[0];
      if (!conv || (conv.userOneId !== user.id && conv.userTwoId !== user.id)) {
        res.status(403).json({error: 'You do not have access to this private conversation.'});
        return;
      }

      const nextContent = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      if (nextContent.length > 4000) {
        res.status(400).json({error: 'Message is too long (maximum 4000 characters).'});
        return;
      }

      const hasLinkedMedia =
        Boolean(msg.attachmentUrl) ||
        Boolean(
          (
            await db
              .select({id: directMediaAssets.id})
              .from(directMediaAssets)
              .where(eq(directMediaAssets.messageId, msg.id))
          )[0],
        );
      if (!nextContent && !hasLinkedMedia) {
        res.status(400).json({
          error: 'Message text cannot be empty. Delete the message instead.',
        });
        return;
      }

      if (nextContent) {
        const reqHost = (req.get('x-forwarded-host') || req.get('host') || '')
          .split(',')[0]
          ?.trim();
        const editCheck = checkTextAppropriateness(nextContent, {
          fieldLabel: 'Message',
          allowHost: reqHost || undefined,
        });
        if (!editCheck.allowed) {
          res.status(400).json({error: editCheck.reason});
          return;
        }
      }

      if (nextContent === msg.content) {
        const [hydrated] = await hydrateDirectMessages([msg]);
        res.json({message: hydrated});
        return;
      }

      const editedAt = new Date().toISOString();
      const updated = (
        await db
          .update(directMessages)
          .set({content: nextContent, editedAt})
          .where(eq(directMessages.id, msg.id))
          .returning()
      )[0];

      const [hydrated] = await hydrateDirectMessages([updated]);
      if (hydrated) {
        await broadcastDirectMessageUpdated(conv.userOneId, conv.userTwoId, hydrated);
      }
      res.json({message: hydrated});
    },
  );

  // Sender-only direct message media deletion (single ?assetId=... or all attachments)
  app.delete(
    '/api/dm/messages/:id/media',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
        res.status(403).json({
          error: 'Read-only manager accounts do not have permission to delete media.',
        });
        return;
      }

      const msgId = Number(req.params.id);
      if (!Number.isFinite(msgId) || msgId <= 0 || !Number.isInteger(msgId)) {
        res.status(400).json({error: 'Invalid message ID.'});
        return;
      }

      const msg = (
        await db.select().from(directMessages).where(eq(directMessages.id, msgId))
      )[0];
      if (!msg) {
        res.status(404).json({error: 'Message not found.'});
        return;
      }
      if (msg.senderId !== user.id) {
        res.status(403).json({error: 'Only the original sender can delete uploaded media.'});
        return;
      }

      const conv = (
        await db
          .select()
          .from(directConversations)
          .where(eq(directConversations.id, msg.conversationId))
      )[0];
      if (!conv || (conv.userOneId !== user.id && conv.userTwoId !== user.id)) {
        res.status(403).json({error: 'You do not have access to this private conversation.'});
        return;
      }

      const rawAssetId = req.query.assetId ? Number(req.query.assetId) : null;
      if (rawAssetId && Number.isFinite(rawAssetId)) {
        const targetAsset = (
          await db
            .select()
            .from(directMediaAssets)
            .where(
              and(
                eq(directMediaAssets.id, rawAssetId),
                eq(directMediaAssets.messageId, msg.id),
              ),
            )
        )[0];
        if (!targetAsset) {
          res.status(404).json({error: 'Attachment not found on this message.'});
          return;
        }
        const safeName = path.basename(targetAsset.storageFilename || '');
        if (safeName) {
          await deleteStoredFile('uploads', safeName);
        }
        await db.delete(directMediaAssets).where(eq(directMediaAssets.id, targetAsset.id));

        const remaining = (
          await db
            .select()
            .from(directMediaAssets)
            .where(eq(directMediaAssets.messageId, msg.id))
        ).sort((a, b) => a.id - b.id);

        if (remaining.length > 0) {
          const nextPrimary = remaining[0];
          const updated = (
            await db
              .update(directMessages)
              .set({
                attachmentUrl: signUploadFilename(nextPrimary.storageFilename),
                attachmentName: nextPrimary.originalName,
                attachmentType: nextPrimary.mediaKind,
                attachmentSize: nextPrimary.sizeBytes,
              })
              .where(eq(directMessages.id, msg.id))
              .returning()
          )[0];
          const [hydrated] = await hydrateDirectMessages([updated]);
          if (hydrated) {
            await broadcastDirectMessageUpdated(conv.userOneId, conv.userTwoId, hydrated);
          }
          res.json({ok: true, deletedMessage: false, message: hydrated});
          return;
        }
      } else {
        await unlinkDirectMediaForMessage(msg.id);
      }

      if (msg.content.trim().length > 0) {
        const updated = (
          await db
            .update(directMessages)
            .set({
              attachmentUrl: null,
              attachmentName: null,
              attachmentType: null,
              attachmentSize: null,
            })
            .where(eq(directMessages.id, msg.id))
            .returning()
        )[0];
        const [hydrated] = await hydrateDirectMessages([updated]);
        if (hydrated) {
          await broadcastDirectMessageUpdated(conv.userOneId, conv.userTwoId, hydrated);
        }
        res.json({ok: true, deletedMessage: false, message: hydrated});
        return;
      }

      await db.delete(directMessages).where(eq(directMessages.id, msg.id));
      await broadcastDirectMessageDeleted(conv.userOneId, conv.userTwoId, conv.id, msg.id);
      res.json({ok: true, deletedMessage: true});
    },
  );

  // Sender-only direct message deletion
  app.delete(
    '/api/dm/messages/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
        res.status(403).json({
          error: 'Read-only manager accounts do not have permission to delete private messages.',
        });
        return;
      }

      const msgId = Number(req.params.id);
      if (!Number.isFinite(msgId) || msgId <= 0 || !Number.isInteger(msgId)) {
        res.status(400).json({error: 'Invalid message ID.'});
        return;
      }

      const msg = (
        await db.select().from(directMessages).where(eq(directMessages.id, msgId))
      )[0];
      if (!msg) {
        res.status(404).json({error: 'Message not found.'});
        return;
      }
      if (msg.senderId !== user.id) {
        res.status(403).json({error: 'Only the sender can delete this message and its media.'});
        return;
      }

      const conv = (
        await db
          .select()
          .from(directConversations)
          .where(eq(directConversations.id, msg.conversationId))
      )[0];
      if (!conv || (conv.userOneId !== user.id && conv.userTwoId !== user.id)) {
        res.status(403).json({error: 'You do not have access to this private conversation.'});
        return;
      }

      await unlinkDirectMediaForMessage(msg.id);
      await db.delete(directMessages).where(eq(directMessages.id, msg.id));
      await broadcastDirectMessageDeleted(conv.userOneId, conv.userTwoId, conv.id, msg.id);
      res.json({ok: true});
    },
  );

  // Toggle emoji reaction on a direct message (participant-only)
  app.post(
    '/api/dm/messages/:id/reactions',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      if (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')) {
        res.status(403).json({
          error: 'Read-only manager accounts do not have permission to react to messages.',
        });
        return;
      }

      const msgId = Number(req.params.id);
      const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim() : '';
      if (!Number.isFinite(msgId) || msgId <= 0 || !emoji || emoji.length > 16) {
        res.status(400).json({error: 'Invalid reaction payload.'});
        return;
      }

      const msg = (
        await db.select().from(directMessages).where(eq(directMessages.id, msgId))
      )[0];
      if (!msg) {
        res.status(404).json({error: 'Message not found.'});
        return;
      }

      const conv = (
        await db
          .select()
          .from(directConversations)
          .where(eq(directConversations.id, msg.conversationId))
      )[0];
      if (!conv || (conv.userOneId !== user.id && conv.userTwoId !== user.id)) {
        res.status(403).json({error: 'You do not have access to this private conversation.'});
        return;
      }

      const existing = (
        await db
          .select()
          .from(directReactions)
          .where(
            and(
              eq(directReactions.messageId, msg.id),
              eq(directReactions.userId, user.id),
              eq(directReactions.emoji, emoji),
            ),
          )
      )[0];

      if (existing) {
        await db.delete(directReactions).where(eq(directReactions.id, existing.id));
      } else {
        await db.insert(directReactions).values({
          messageId: msg.id,
          userId: user.id,
          emoji,
          createdAt: new Date().toISOString(),
        });
      }

      const updatedReactions = await getDirectReactionsForMessage(msg.id);
      await broadcastDirectReactionUpdate(
        conv.userOneId,
        conv.userTwoId,
        conv.id,
        msg.id,
        updatedReactions,
      );
      res.json({messageId: msg.id, reactions: updatedReactions});
    },
  );

  const httpServer = http.createServer(app);
  attachWebSocketServer(httpServer);

  app.get('/manifest.json', async (_req: Request, res: Response) => {
    try {
      const branding = await getBrandingPayload();
      const manifest = buildDynamicManifest(branding);
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.json(manifest);
    } catch {
      const fallbackPath = path.resolve(process.cwd(), 'public', 'manifest.json');
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(fallbackPath);
    }
  });

  app.post('/share-target', (_req: Request, res: Response) => {
    res.redirect(303, '/share-target?swFallback=1');
  });

  app.get('/robots.txt', (req: Request, res: Response) => {
    const origin = resolveRequestOrigin(req);
    const sitemapLine = origin ? `Sitemap: ${origin}/sitemap.xml\n` : '';
    res
      .status(200)
      .set({'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600'})
      .send(
        `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /settings\nDisallow: /channels/\nDisallow: /dm\nDisallow: /chatrooms/\nDisallow: /department-settings\nDisallow: /poster\nDisallow: /share-target\n${sitemapLine}`,
      );
  });

  registerDirectoryRoutes(app);

  registerSponsorRoutes({
    app,
    db,
    requireAuth,
    requireRight,
    readOptionalAuthUser,
    logoUpload,
    deleteOldLogoFile,
    recordComplianceAudit,
    validateCleanFields,
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      const msg =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'Uploaded file exceeds the maximum allowed size.'
          : err.code === 'LIMIT_FILE_COUNT'
            ? 'Too many files uploaded at once.'
            : err.code === 'LIMIT_UNEXPECTED_FILE'
              ? 'Unexpected upload field.'
              : 'File upload could not be accepted.';
      res.status(400).json({error: msg});
      return;
    }
    if (err instanceof SyntaxError && 'status' in err && (err as {status?: unknown}).status === 400) {
      res.status(400).json({error: 'Invalid request payload.'});
      return;
    }
    console.error('Unhandled request error:', err instanceof Error ? err.message : 'unknown');
    res.status(500).json({error: 'Request could not be processed.'});
  });

  app.get('/sitemap.xml', async (req: Request, res: Response) => {
    try {
      const xml = await buildSitemapXml(req);
      res
        .status(200)
        .set({'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300'})
        .send(xml);
    } catch {
      res.status(500).send('Unable to generate sitemap');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const devSwSourcePath = path.resolve(process.cwd(), 'src', 'sw.ts');
    let cachedDevSwCode: string | null = null;
    let cachedDevSwMtimeMs = -1;

    app.get('/sw.js', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const stat = await fsPromises.stat(devSwSourcePath);
        if (!cachedDevSwCode || stat.mtimeMs !== cachedDevSwMtimeMs) {
          const esbuild = await import('esbuild');
          const built = await esbuild.build({
            entryPoints: [devSwSourcePath],
            bundle: true,
            write: false,
            format: 'iife',
            platform: 'browser',
            target: ['chrome90', 'firefox90', 'safari15'],
            define: {
              'self.__WB_MANIFEST': '[]',
              'process.env.NODE_ENV': '"development"',
            },
          });
          cachedDevSwCode = built.outputFiles[0]?.text ?? '';
          cachedDevSwMtimeMs = stat.mtimeMs;
        }
        res
          .status(200)
          .set({
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Service-Worker-Allowed': '/',
          })
          .send(cachedDevSwCode);
      } catch (err) {
        next(err);
      }
    });

    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: {server: httpServer, path: '/__vite_hmr'},
      },
      appType: 'spa',
    });

    app.use('/docs', (_req: Request, res: Response) => {
      res.status(404).json({error: 'Not found'});
    });

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      const urlPath = req.path || '/';
      if (
        urlPath === '/api' ||
        urlPath.startsWith('/api/') ||
        urlPath.startsWith('/ws') ||
        urlPath.startsWith('/docs') ||
        urlPath.startsWith('/@') ||
        urlPath.startsWith('/__') ||
        urlPath.startsWith('/src/') ||
        urlPath.startsWith('/node_modules/') ||
        urlPath === '/manifest.json' ||
        urlPath === '/robots.txt' ||
        urlPath === '/sitemap.xml' ||
        /\.[a-z0-9]+$/i.test(urlPath)
      ) {
        next();
        return;
      }
      const accept = req.headers.accept || '';
      if (accept && !accept.includes('text/html') && !accept.includes('*/*')) {
        next();
        return;
      }
      try {
        const templatePath = path.resolve(process.cwd(), 'index.html');
        const rawHtml = await fsPromises.readFile(templatePath, 'utf-8');
        const branding = await getBrandingPayload();
        const seo = await resolveServerSeo(req, branding);
        const seoHtml = injectSeoIntoHtml(rawHtml, seo);
        const transformed = await vite.transformIndexHtml(req.originalUrl, seoHtml);
        res
          .status(200)
          .set({'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache'})
          .end(transformed);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.use('/api', (_req: Request, res: Response) => {
      res.status(404).json({error: 'API route not found'});
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexPath = path.join(distDir, 'index.html');
    let hasDistIndex = false;
    try {
      await fsPromises.access(indexPath);
      hasDistIndex = true;
    } catch {
      console.warn(
        'Warning: dist/index.html not found. Run "npm run build" (or "npm run start:prod") before serving in production.',
      );
    }
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.endsWith(`${path.sep}sw.js`) || filePath.endsWith(`${path.sep}index.html`)) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );
    app.use('/api', async (_req, res) => {
      res.status(404).json({error: 'API route not found'});
    });
    app.get('*', async (req, res) => {
      if (!hasDistIndex) {
        try {
          await fsPromises.access(indexPath);
          hasDistIndex = true;
        } catch {
          res
            .status(503)
            .send('Frontend build missing. Run "npm run build" and restart the server.');
          return;
        }
      }
      res.setHeader('Cache-Control', 'no-cache');
      try {
        const rawHtml = await fsPromises.readFile(indexPath, 'utf-8');
        const branding = await getBrandingPayload();
        const seo = await resolveServerSeo(req, branding);
        const seoHtml = injectSeoIntoHtml(rawHtml, seo);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(seoHtml);
      } catch {
        res.sendFile(indexPath);
      }
    });
  }

  const deptDataAccessSweepTimer = setInterval(() => {
    void revokeExpiredDepartmentDataAccessGrants(true);
  }, 60 * 1000);
  deptDataAccessSweepTimer.unref();

  let shuttingDown = false;
  const shutdown = async (signal: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(deptDataAccessSweepTimer);
    stopEventReminderScheduler();
    stopAutoDbBackupScheduler();
    console.log(`Received ${signal}, closing Huduma Hub server gracefully...`);
    try {
      await closeWebSocketServer();
    } catch {
      // ignore WS close error
    }
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
      setTimeout(resolve, 4000).unref();
    });
    try {
      await closeDatabase();
    } catch {
      // ignore DB close error
    }
    process.exit(exitCode);
  };
  process.once('SIGINT', () => void shutdown('SIGINT', 0));
  process.once('SIGTERM', () => void shutdown('SIGTERM', 0));

  httpServer.listen(PORT, HOST, () => {
    console.log(
      `Huduma Hub server running on http://${HOST}:${PORT} (${process.env.NODE_ENV || 'development'}, storage=${activeStorageDriver})`,
    );
    void revokeExpiredDepartmentDataAccessGrants(true);
    startEventReminderScheduler();
    startAutoDbBackupScheduler();
    void warmBiometricEngine().catch((err) => {
      console.warn('Biometric warmup skipped:', err instanceof Error ? err.message : err);
    });
    void warmOcrEngine().catch((err) => {
      console.warn('ID OCR warmup skipped:', err instanceof Error ? err.message : err);
    });
  });
}

startServer().catch((err) => {
  console.error('Failed to start Huduma Hub server:', err);
  process.exit(1);
});
