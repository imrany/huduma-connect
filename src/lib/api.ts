import type {
  EnvironmentApplyResult,
  EnvironmentSectionTestResult,
  EnvironmentStatusSnapshot,
  EnvironmentVariableCategory,
  StorageRuntimeStatus,
} from './environmentConfig.ts';
import type {FaceQualityReport, FaceTargetPose} from './faceQuality.ts';
import type {NationalIdKind, NationalIdVerificationStatus} from './nationalId.ts';
import type {
  CachedChannel,
  ChatMessage,
  ChatPoll,
  ChatPollOption,
  ChatReaction,
  DirectConversation,
  DirectMessage,
  DirectPeerSummary,
  DirectQuotedRoomPreview,
  DirectReplyPreview,
  PollVoterSummary,
} from './offlineDb.ts';
import type {ManagerPermissionKey, ManagerPermissions} from './permissions.ts';

export type {
  ChatPoll,
  ChatPollOption,
  DirectConversation,
  DirectMessage,
  DirectPeerSummary,
  DirectQuotedRoomPreview,
  DirectReplyPreview,
  ManagerPermissionKey,
  ManagerPermissions,
  PollVoterSummary,
};
export type AvailableDepartment = CachedChannel & {isJoined?: boolean};

export type UserRole = 'citizen' | 'department' | 'admin' | 'manager';

export interface ChatParticipant {
  id: number;
  name: string;
  role: UserRole;
  avatarColor: string;
  avatarUrl?: string | null;
  isOnline: boolean;
  departmentId?: number | null;
  departmentShortCode?: string | null;
}

export interface DepartmentMentionTarget {
  id: number;
  slug: string;
  name: string;
  shortCode: string;
  logoUrl: string | null;
  accentColor: string;
}

export type LocationSource = 'self_declared' | 'gps';

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  recoveryEmail?: string;
  hasPasscode?: boolean;
  hasFaceReference?: boolean;
  faceReferenceUrl?: string | null;
  faceCapturedAt?: string | null;
  faceSampleCount?: number;
  faceSampleAngles?: Array<'front' | 'left' | 'right' | 'up' | 'down' | 'alt_light'>;
  faceReferenceLocked?: boolean;
  face2faEnabled?: boolean;
  emailVerified?: boolean;
  email2faEnabled?: boolean;
  phone: string;
  nationalId: string;
  nationalIdStatus?: NationalIdVerificationStatus;
  nationalIdKind?: NationalIdKind | '';
  nationalIdVerifiedAt?: string | null;
  nationalIdVerifiedMethod?: 'auto_biometric' | 'admin_review' | null;
  nationalIdCardUrl?: string | null;
  location: string;
  locationSource?: LocationSource;
  role: UserRole;
  departmentId: number | null;
  permissions?: ManagerPermissions;
  isPrimaryAdmin?: boolean;
  avatarColor: string;
  avatarUrl?: string | null;
  emailNotifications: boolean;
  pushNotifications: boolean;
  isBlocked?: boolean;
  isLocked?: boolean;
  lockedUntil?: string | null;
  lockReason?: string;
  termsAcceptedAt?: string | null;
  privacyAcceptedAt?: string | null;
  biometricConsentAt?: string | null;
  consentVersion?: string;
  createdAt?: string;
}

export type DepartmentSignupMode = 'open' | 'restricted' | 'disabled';

export interface AppBranding {
  appName: string;
  centerName: string;
  centerLocation: string;
  supportEmail: string;
  supportPhone: string;
  centerDescription?: string;
  serviceHours?: string;
  dpoName?: string;
  dpoEmail?: string;
  dpoPhone?: string;
  odpcRegistrationNumber?: string;
  logoUrl: string | null;
  heroImageUrl?: string | null;
}

export type ThemeMode = 'light' | 'dark' | 'system';

export const DEVELOPER_CONTACT_EMAIL = 'imranmat254@gmail.com';

export type DbDriverType = 'sqlite' | 'postgres';
export type PgSslMode = 'auto' | 'require' | 'no-verify' | 'disable';

export interface MaskedPostgresTarget {
  host: string;
  port: number;
  database: string;
  sslMode: PgSslMode;
  hasPassword?: boolean;
}

export interface PostgresProbeResult {
  reachable: boolean;
  databaseExists: boolean;
  willAutoCreate: boolean;
  canCreateDb: boolean;
  serverVersion: string | null;
  latencyMs: number;
  target: MaskedPostgresTarget;
  existingTablesCount: number;
  hasExistingData: boolean;
  existingUsersCount: number;
  hasExistingAdmin: boolean;
  sourceDriver?: DbDriverType;
  sourceTables?: number;
  sourceRows?: number;
}

export interface DatabaseMigrationEntry {
  version: string;
  name: string;
  filename: string;
  checksum: string;
  status: 'applied' | 'pending' | 'checksum_mismatch';
  appliedAt: string | null;
  executionMs: number | null;
}

export interface DatabaseMigrationStatusReport {
  driver: DbDriverType;
  migrationsDir: string;
  appliedCount: number;
  pendingCount: number;
  entries: DatabaseMigrationEntry[];
}

export interface DatabaseTableStats {
  table: string;
  rowsCopied: number;
}

export interface LocalSqliteBackupStatus {
  exists: boolean;
  filename: string;
  sizeBytes: number;
  totalTables: number;
  totalRows: number;
  hasAdmin: boolean;
  lastBackupAt: string | null;
  sourceHost: string | null;
  sourceDatabase: string | null;
}

export interface DatabaseRuntimeStatus {
  driver: DbDriverType;
  source: 'env' | 'configured' | 'local';
  envConfigured: boolean;
  envDriverOverride: string | null;
  target: MaskedPostgresTarget | null;
  sqliteFilename: string | null;
  configuredAt: string | null;
  sqliteBackup: LocalSqliteBackupStatus;
  migrationStatus: DatabaseMigrationStatusReport;
  summary: {
    totalTables: number;
    totalRows: number;
    tables: DatabaseTableStats[];
  };
}

export interface BackupSnapshotEntry {
  filename: string;
  driver: DbDriverType;
  sizeBytes: number;
  createdAt: string;
  trigger: 'auto' | 'manual' | 'unknown';
}

export interface AutoDbBackupStatus {
  enabled: boolean;
  intervalHours: number;
  retentionCount: number;
  isRunning: boolean;
  lastRunAt: string | null;
  lastStatus: 'ok' | 'error' | null;
  lastError: string | null;
  lastFilename: string | null;
  lastSizeBytes: number | null;
  lastDriver: DbDriverType | null;
  lastTrigger: 'auto' | 'manual' | null;
  nextScheduledAt: string | null;
  totalSizeBytes: number;
  backups: BackupSnapshotEntry[];
}

export interface FullPostgresMigrationReport {
  createdDatabase: boolean;
  serverVersion: string | null;
  target: MaskedPostgresTarget;
  migrationRunResult: {
    driver: DbDriverType;
    applied: Array<{version: string; name: string; filename: string; executionMs: number}>;
    skipped: Array<{version: string; name: string; filename: string}>;
  };
  tablesMigrated: DatabaseTableStats[];
  totalRowsCopied: number;
  durationMs: number;
}

export interface BootstrapStatus {
  developerEmail?: string;
  hasAdmin: boolean;
  adminPasscodeRequired: boolean;
  database?: {
    driver: DbDriverType;
    target: MaskedPostgresTarget | null;
  };
  departmentSignupMode: DepartmentSignupMode;
  departmentSignupRestricted: boolean;
  branding: AppBranding;
  departments: CachedChannel[];
  publicChatrooms?: CachedChannel[];
  capabilities?: {
    emailSupported: boolean;
    smtpTested?: boolean;
    signupEmailVerificationEnabled?: boolean;
    webpushSupported: boolean;
    maxMessageMediaMb?: number;
    faceVerificationMode?: FaceVerificationMode;
    faceVerificationAutoSupported?: boolean;
    faceAuthEnabled?: boolean;
    enforceSignupIdVerification?: boolean;
    citizenToCitizenDmEnabled?: boolean;
  };
  theme?: {
    mode: ThemeMode;
    forced: boolean;
  };
  stats: {
    departmentCount: number;
    publicChatroomCount?: number;
    citizenCount: number;
    messageCount: number;
  };
}

export function maskValue(
  value: string | null | undefined,
  kind: 'email' | 'phone' | 'id',
): string {
  const raw = (value || '').trim();
  if (!raw) return 'Not set';
  if (kind === 'email') {
    const at = raw.indexOf('@');
    if (at <= 0) return '••••';
    const local = raw.slice(0, at);
    const domain = raw.slice(at);
    const prefix = local.slice(0, Math.min(2, local.length));
    return `${prefix}${'•'.repeat(Math.max(3, local.length - prefix.length))}${domain}`;
  }
  if (kind === 'phone') {
    if (raw.length <= 5) return '••••';
    return `${raw.slice(0, 4)}••••${raw.slice(-3)}`;
  }
  if (raw.length <= 4) return '••••';
  return `${raw.slice(0, 2)}${'•'.repeat(Math.max(4, raw.length - 4))}${raw.slice(-2)}`;
}

export type InquiryPriority = 'urgent' | 'high' | 'normal' | 'low';
export type InquiryQueueLane =
  | 'intake'
  | 'triage'
  | 'processing'
  | 'ready_collection'
  | 'escalated';
export type TicketStatus = 'open' | 'in_progress' | 'waiting_citizen' | 'escalated' | 'resolved';

export type FaceVerificationPurpose =
  | 'self_check'
  | 'phone_change'
  | 'inquiry_check'
  | 'passcode_setup'
  | 'face_login'
  | 'face_2fa_login'
  | 'dept_setup_2fa'
  | 'account_unlock'
  | 'device_link'
  | 'account_recovery';
export type FaceVerificationStatus =
  | 'pending'
  | 'verified'
  | 'mismatch'
  | 'review_required'
  | 'declined';
export type FaceVerificationMode = 'auto' | 'manual';
export type FaceVerificationMethod = 'local_biometric' | 'manual_review' | 'device_capture';

export interface FaceVerificationItem {
  id: number;
  userId: number;
  purpose: FaceVerificationPurpose;
  channelId: number | null;
  requestedById: number | null;
  requestedByName?: string | null;
  snapshotUrl: string | null;
  status: FaceVerificationStatus;
  confidence: number | null;
  method: FaceVerificationMethod;
  summary: string;
  reviewedById: number | null;
  reviewedByName?: string | null;
  reviewedAt: string | null;
  reviewNote: string;
  completedAt?: string | null;
  createdAt: string;
}

export interface DepartmentOfficerItem {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  departmentId: number | null;
  avatarColor: string;
  avatarUrl: string | null;
}

export type DataAccessScope = 'national_id' | 'face' | 'contact' | 'all';
export type DataAccessPurpose =
  | 'verify_identity'
  | 'process_application'
  | 'service_record'
  | 'other';
export type DepartmentDataAccessStatus = 'approved' | 'denied' | 'revoked';
export type DepartmentDataAccessDecisionMode = 'auto_approved' | 'auto_denied';

export interface DepartmentDataAccessGrantSummary {
  id: number;
  scope: DataAccessScope;
  purpose: DataAccessPurpose;
  reason: string;
  requestedById: number;
  requestedByName?: string | null;
  expiresAt: string;
  createdAt: string;
  accessCount: number;
}

export interface DepartmentDataAccessRequestItem {
  id: number;
  channelId: number;
  channelSlug?: string;
  channelName?: string;
  channelShortCode?: string;
  requestedById: number;
  requestedByName?: string;
  citizenId: number;
  citizenName?: string;
  citizenAvatarColor?: string;
  citizenAvatarUrl?: string | null;
  scope: DataAccessScope;
  purpose: DataAccessPurpose;
  reason: string;
  status: DepartmentDataAccessStatus;
  decisionMode: DepartmentDataAccessDecisionMode;
  decisionNote: string;
  expiresAt: string;
  revokedAt: string | null;
  revokedById: number | null;
  revokedByName?: string | null;
  accessCount: number;
  lastAccessedAt: string | null;
  createdAt: string;
  isActive?: boolean;
}

export interface InquirySummary {
  citizenId: number;
  citizenName: string;
  citizenEmail: string;
  citizenPhone: string;
  citizenNationalId: string;
  citizenEmailMasked?: string;
  citizenPhoneMasked?: string;
  citizenNationalIdMasked?: string;
  citizenHasNationalId?: boolean;
  citizenHasNationalIdCard?: boolean;
  citizenHasNationalIdSelfie?: boolean;
  citizenNationalIdStatus?: NationalIdVerificationStatus;
  citizenNationalIdKind?: NationalIdKind | '';
  citizenNationalIdCardUrl?: string | null;
  citizenNationalIdSelfieUrl?: string | null;
  citizenLocation: string;
  avatarColor: string;
  avatarUrl?: string | null;
  citizenHasFaceReference?: boolean;
  citizenFaceReferenceUrl?: string | null;
  citizenFaceReferenceAngles?: Array<{angleKey: string; imageUrl: string}>;
  citizenFaceCapturedAt?: string | null;
  citizenHasVerifiedFaceCheck?: boolean;
  citizenLatestVerifiedFaceAt?: string | null;
  citizenDataAccess?: {
    mode: 'admin_full' | 'request_required';
    hasNationalIdAccess: boolean;
    hasFaceAccess: boolean;
    hasContactAccess: boolean;
    grantedScopes: DataAccessScope[];
    activeGrants: DepartmentDataAccessGrantSummary[];
    nextRequestAllowedAt?: string | null;
  };
  lastMessage: string;
  lastMessageAt: string;
  messageCount: number;
  status: 'open' | 'resolved';
  citizenBlocked?: boolean;
  priority?: InquiryPriority;
  priorityOrder?: number;
  queueLane?: InquiryQueueLane;
  ticketStatus?: TicketStatus;
  assignedOfficerId?: number | null;
  assignedOfficerName?: string | null;
  assignedAt?: string | null;
  accessState?: 'oversight' | 'own' | 'unassigned' | 'assigned_other';
  canOpen?: boolean;
  canClaim?: boolean;
  canRelease?: boolean;
  internalNotes?: string;
  escalatedToChannelId?: number | null;
  escalationNote?: string;
  ticketUpdatedAt?: string | null;
  latestFaceVerification?: FaceVerificationItem | null;
}

export interface PhoneChangeRequestItem {
  id: number;
  userId: number;
  currentPhone: string;
  newPhone: string;
  reason: string;
  faceVerificationId?: number | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewedById: number | null;
  reviewNote: string;
  createdAt: string;
  reviewedAt: string | null;
  userName?: string;
  userEmail?: string;
  userNationalId?: string;
  userAvatarColor?: string;
  userAvatarUrl?: string | null;
  userHasFaceReference?: boolean;
  userFaceReferenceUrl?: string | null;
  faceVerificationStatus?: FaceVerificationStatus | null;
  faceVerificationConfidence?: number | null;
  faceVerificationSnapshotUrl?: string | null;
  faceVerificationSummary?: string | null;
  reviewerName?: string | null;
}

export type DataExportRequestStatus = 'pending' | 'approved' | 'rejected' | 'downloaded';

export interface DataExportRequestItem {
  id: number;
  userId: number;
  reason: string;
  status: DataExportRequestStatus;
  reviewedById: number | null;
  reviewNote: string;
  createdAt: string;
  reviewedAt: string | null;
  downloadedAt: string | null;
  downloadCount: number;
  reviewerName?: string | null;
  userName?: string;
  userEmail?: string;
  userRole?: UserRole;
  userAvatarColor?: string;
  userAvatarUrl?: string | null;
}

export type NationalIdRecordStatus = 'pending_review' | 'verified' | 'rejected' | 'cancelled';
export type NationalIdDecisionMode =
  | 'auto_verified'
  | 'auto_rejected'
  | 'auto_queued'
  | 'admin_approved'
  | 'admin_rejected'
  | 'cancelled';
export type NationalIdPhotoDeletionReason =
  | 'auto_resolved'
  | 'review_completed'
  | 'cancelled'
  | 'retention_expired'
  | 'account_deleted';

export interface NationalIdVerificationItem {
  id: number;
  userId: number;
  nationalIdNumber: string;
  idKind: NationalIdKind;
  idCardImageUrl: string | null;
  selfieSnapshotUrl: string | null;
  status: NationalIdRecordStatus;
  decisionMode: NationalIdDecisionMode;
  matchConfidence: number | null;
  idFaceDetected: boolean;
  livenessPassed: boolean;
  summary: string;
  consentAcceptedAt: string;
  photoDeletedAt: string | null;
  photoDeletionReason: NationalIdPhotoDeletionReason | null;
  reviewedById: number | null;
  reviewNote: string;
  reviewedAt: string | null;
  expiresAt: string;
  createdAt: string;
  completedAt: string | null;
  userName?: string;
  userEmail?: string;
  userPhone?: string;
  userRole?: UserRole;
  userAvatarColor?: string;
  userAvatarUrl?: string | null;
  reviewerName?: string | null;
}

export interface AdminUserVerificationsData {
  summary: {
    emailVerified: boolean;
    email2faEnabled: boolean;
    face2faEnabled: boolean;
    nationalId: string;
    nationalIdKind: NationalIdKind | '';
    nationalIdStatus: 'unverified' | 'pending_review' | 'verified' | 'rejected';
    nationalIdVerifiedAt: string | null;
    nationalIdVerifiedMethod: 'auto_biometric' | 'admin_review' | null;
    nationalIdCardUrl: string | null;
    faceReferenceUrl: string | null;
    faceCapturedAt: string | null;
    location: string;
    locationSource: 'self_declared' | 'gps';
    termsAcceptedAt: string | null;
    privacyAcceptedAt: string | null;
    biometricConsentAt: string | null;
    consentVersion: string;
    avatarUrl: string | null;
  };
  nationalIdVerifications: Array<
    NationalIdVerificationItem & {reviewedByName?: string | null}
  >;
  faceReferences: Array<{
    id: number;
    angleKey: 'front' | 'left' | 'right' | 'up' | 'down' | 'alt_light';
    imageUrl: string;
    yawDeg: number;
    pitchDeg: number;
    rollDeg: number;
    meanLuma: number;
    createdAt: string;
  }>;
  faceVerifications: Array<{
    id: number;
    userId: number;
    channelId: number | null;
    channelName: string | null;
    requestedById: number | null;
    requestedByName: string | null;
    purpose: FaceVerificationPurpose;
    snapshotUrl: string | null;
    status: FaceVerificationStatus;
    confidence: number | null;
    summary: string;
    method: FaceVerificationMethod;
    reviewedById: number | null;
    reviewedByName: string | null;
    reviewedAt: string | null;
    reviewNote: string;
    createdAt: string;
    completedAt: string | null;
  }>;
  devices: Array<{
    id: number;
    deviceName: string;
    browser: string;
    os: string;
    ipAddress: string;
    verifiedVia: string;
    firstSeenAt: string;
    lastSeenAt: string;
    lastVerifiedAt: string | null;
    revokedAt: string | null;
  }>;
  sessions: Array<{
    id: number;
    deviceName: string;
    browser: string;
    os: string;
    ipAddress: string;
    lastActiveAt: string | null;
    revokedReason: string;
    expiresAt: number;
    revokedAt: string | null;
    createdAt: string;
  }>;
  dataAccessRequests: Array<{
    id: number;
    channelId: number;
    channelName: string | null;
    requestedById: number;
    requestedByName: string | null;
    scope: string;
    purpose: string;
    reason: string;
    status: string;
    decisionMode: string;
    expiresAt: string;
    revokedAt: string | null;
    revokedById: number | null;
    revokedByName: string | null;
    accessCount: number;
    lastAccessedAt: string | null;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: number;
    actorUserId: number | null;
    actorName: string | null;
    category: string;
    action: string;
    summary: string;
    ipAddress: string;
    createdAt: string;
  }>;
}

export interface RoomMemberItem {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  avatarColor: string;
  avatarUrl: string | null;
  addedAt?: string;
}

export interface CustomChatroom extends CachedChannel {
  roomType: 'general' | 'custom';
  isPublic: boolean;
  createdById?: number | null;
  memberCount: number;
  members?: RoomMemberItem[];
}

export type EventCategory =
  | 'Service Clinic'
  | 'Outreach'
  | 'Town Hall'
  | 'Mobile Desk'
  | 'Announcement';

export interface EventGalleryImage {
  id: number;
  eventId: number;
  url: string;
  thumbUrl: string;
  downloadUrl: string;
  originalName: string;
  caption: string;
  width: number;
  height: number;
  sizeBytes: number;
  thumbSizeBytes: number;
  position: number;
  createdAt: string;
}

export interface CentreEvent {
  id: number;
  title: string;
  summary: string;
  category: EventCategory;
  location: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  isAllDay: boolean;
  requirements: string;
  coverImageUrl: string | null;
  accentColor: string;
  capacity: number | null;
  linkedChannelId: number | null;
  linkedChannelSlug: string | null;
  linkedChannelName: string | null;
  isCancelled: boolean;
  isPublished: boolean;
  rsvpCount: number;
  isRsvped: boolean;
  createdById: number | null;
  createdAt: string;
  updatedAt: string;
  galleryImages?: EventGalleryImage[];
  sponsors?: EventSponsorItem[];
}

export interface EventSponsorItem {
  id: number;
  slug: string;
  name: string;
  category: SponsorCategory;
  tier: SponsorTier;
  logoUrl: string | null;
  accentColor: string;
  isActive: boolean;
}

export interface EventSponsorOption extends EventSponsorItem {
  showOnCentrePage: boolean;
}

export interface EventRsvpAttendee {
  rsvpId: number;
  eventId: number;
  userId: number;
  rsvpedAt: string;
  name: string;
  email: string;
  phone: string;
  nationalId: string;
  nationalIdStatus: NationalIdVerificationStatus;
  nationalIdKind: NationalIdKind | '';
  location: string;
  role: UserRole;
  departmentName: string | null;
  departmentShortCode: string | null;
  avatarUrl: string | null;
  avatarColor: string;
  isBlocked: boolean;
  isLocked: boolean;
  hasFaceReference: boolean;
}

export interface AdminOverviewData {
  branding: AppBranding;
  departmentSignupMode: DepartmentSignupMode;
  departmentSignupCode: string;
  maxMessageMediaMb?: number;
  kpis: {
    totalMessages: number;
    openInquiries: number;
    resolvedInquiries: number;
    totalUsers: number;
    totalDepartments: number;
    totalCustomChatrooms?: number;
    totalEvents?: number;
    pendingDepartments?: number;
    pendingPhoneChanges?: number;
    pendingNationalIdVerifications?: number;
    pendingDataExports?: number;
    emailsSent: number;
    pushSubscribers: number;
    onlineNow: number;
  };
  communications: Array<{
    id: number;
    channelId: number;
    channelSlug: string;
    channelName: string;
    channelCode: string;
    isGeneral: boolean;
    senderId: number;
    senderName: string;
    senderRole: string;
    sendAsDepartment?: boolean;
    senderDepartmentName?: string | null;
    senderDepartmentShortCode?: string | null;
    citizenId: number | null;
    citizenName: string | null;
    citizenPhone: string | null;
    content: string;
    attachmentName: string | null;
    attachmentType: string | null;
    attachmentUrl: string | null;
    status: 'open' | 'resolved';
    createdAt: string;
  }>;
  users: UserProfile[];
  departments: CachedChannel[];
  customChatrooms?: CustomChatroom[];
  phoneChangeRequests?: PhoneChangeRequestItem[];
  nationalIdVerifications?: NationalIdVerificationItem[];
  dataExportRequests?: DataExportRequestItem[];
  departmentDataAccessRequests?: DepartmentDataAccessRequestItem[];
  emailLogs: Array<{
    id: number;
    recipientEmail: string;
    subject: string;
    bodyPreview: string;
    status: string;
    previewUrl: string | null;
    createdAt: string;
  }>;
}

export type DeviceChallengeMethod =
  | 'face'
  | 'face_confirm'
  | 'password'
  | 'passcode'
  | 'email_code'
  | 'recovery_code';

export interface DeviceChallengePayload {
  requiresDeviceVerification: true;
  challengeToken: string;
  reason: 'active_other_device' | 'unrecognized_device';
  activeDevice: {
    deviceName: string;
    browser: string;
    os: string;
    ipAddress: string;
    lastActiveAt: string;
  } | null;
  currentDevice: {
    deviceName: string;
    browser: string;
    os: string;
  };
  canUseFaceVerification: boolean;
  availableMethods: DeviceChallengeMethod[];
  hasPasscode: boolean;
  emailSupported: boolean;
}

export interface UserSessionItem {
  id: number;
  deviceId: string;
  deviceName: string;
  browser: string;
  os: string;
  ipAddress: string;
  lastActiveAt: string;
  createdAt: string;
  expiresAt: number;
  revokedAt: string | null;
  revokedReason: string | null;
  isCurrent: boolean;
  isActive: boolean;
}

export interface UserDeviceItem {
  id: number;
  deviceId: string;
  deviceName: string;
  browser: string;
  os: string;
  ipAddress: string;
  verifiedVia: string;
  firstSeenAt: string;
  lastSeenAt: string;
  lastVerifiedAt: string;
  revokedAt: string | null;
  isCurrent: boolean;
  isLinked: boolean;
}

export interface SessionsAndDevicesResponse {
  currentDeviceId: string;
  sessions: UserSessionItem[];
  devices: UserDeviceItem[];
}

export interface FaceTwoFactorChallengePayload {
  requiresFace2fa: true;
  challengeToken: string;
  context: 'login' | 'dept_link';
  authMethod?: 'password' | 'passcode';
  userName?: string;
}

export class FaceTwoFactorChallengeError extends Error {
  readonly challenge: FaceTwoFactorChallengePayload;

  constructor(payload: FaceTwoFactorChallengePayload & {error?: string}) {
    super(
      payload.error ||
        'Two-factor face verification is required. Complete a live face check to continue.',
    );
    this.name = 'FaceTwoFactorChallengeError';
    this.challenge = payload;
  }
}

export interface EmailTwoFactorChallengePayload {
  requiresEmail2fa: true;
  challengeToken: string;
  context: 'login' | 'dept_link';
  authMethod?: 'password' | 'passcode';
  userName?: string;
  emailMasked?: string;
  expiresAt?: string;
  resendCooldownSeconds?: number;
}

export class EmailTwoFactorChallengeError extends Error {
  readonly challenge: EmailTwoFactorChallengePayload;

  constructor(payload: EmailTwoFactorChallengePayload & {error?: string}) {
    super(
      payload.error ||
        'Two-factor email verification is required. Enter the 6-digit code sent to your email.',
    );
    this.name = 'EmailTwoFactorChallengeError';
    this.challenge = payload;
  }
}

export interface EmailVerificationChallengePayload {
  requiresEmailVerification: true;
  verificationToken: string;
  emailMasked?: string;
  email?: string;
  expiresAt?: string;
  resendCooldownSeconds?: number;
  pendingApproval?: boolean;
  user?: UserProfile;
  department?: CachedChannel;
  message?: string;
}

export class EmailVerificationRequiredError extends Error {
  readonly challenge: EmailVerificationChallengePayload;

  constructor(payload: EmailVerificationChallengePayload & {error?: string}) {
    super(
      payload.error ||
        'Please verify your email address before signing in.',
    );
    this.name = 'EmailVerificationRequiredError';
    this.challenge = payload;
  }
}

export class DeviceVerificationChallengeError extends Error {
  readonly challenge: DeviceChallengePayload;

  constructor(payload: DeviceChallengePayload & {error?: string}) {
    super(
      payload.error ||
        'Device verification is required before signing in on this browser or device.',
    );
    this.name = 'DeviceVerificationChallengeError';
    this.challenge = payload;
  }
}

export class AccountLockedError extends Error {
  readonly lockedUntil: string | null;
  readonly lockReason: string;
  readonly canUnlockWithFace: boolean;

  constructor(payload: {
    error?: string;
    lockedUntil?: string | null;
    lockReason?: string;
    canUnlockWithFace?: boolean;
  }) {
    super(
      payload.error ||
        'Your account is locked for security. Verify your identity to unlock access.',
    );
    this.name = 'AccountLockedError';
    this.lockedUntil = payload.lockedUntil ?? null;
    this.lockReason = payload.lockReason || '';
    this.canUnlockWithFace = Boolean(payload.canUnlockWithFace);
  }
}

const CLIENT_DEVICE_ID_KEY = 'huduma-device-id';
let fallbackDeviceId: string | null = null;

export function getClientDeviceId(): string {
  if (typeof window !== 'undefined') {
    try {
      const existing = window.localStorage.getItem(CLIENT_DEVICE_ID_KEY);
      if (existing && existing.length >= 12) {
        return existing;
      }
      const generated =
        typeof window.crypto?.randomUUID === 'function'
          ? `hd-${window.crypto.randomUUID().replace(/-/g, '')}`
          : `hd-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
      window.localStorage.setItem(CLIENT_DEVICE_ID_KEY, generated);
      return generated;
    } catch {
      // ignore storage failure
    }
  }
  if (!fallbackDeviceId) {
    fallbackDeviceId = `hd-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  }
  return fallbackDeviceId;
}

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

const RAW_API_BASE = (import.meta.env?.VITE_API_BASE_URL as string | undefined) || '';

export function getApiBaseUrl(): string {
  return RAW_API_BASE.trim().replace(/\/+$/, '');
}

export function isCrossOriginApi(): boolean {
  const base = getApiBaseUrl();
  if (!base || typeof window === 'undefined') return false;
  try {
    return new URL(base, window.location.origin).origin !== window.location.origin;
  } catch {
    return false;
  }
}

export function resolveApiUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return pathOrUrl;
  const base = getApiBaseUrl();
  if (!base) return pathOrUrl;
  if (/^https?:\/\//i.test(pathOrUrl) || pathOrUrl.startsWith('data:') || pathOrUrl.startsWith('blob:')) {
    return pathOrUrl;
  }
  if (pathOrUrl.startsWith('/api/') || pathOrUrl === '/api' || pathOrUrl.startsWith('/api?')) {
    return `${base}${pathOrUrl}`;
  }
  return pathOrUrl;
}

export function resolveWsUrl(
  path = '/ws',
  params?: Record<string, string | undefined>,
): string {
  const base = getApiBaseUrl();
  const originUrl =
    base && typeof window !== 'undefined'
      ? new URL(base, window.location.origin)
      : typeof window !== 'undefined'
        ? new URL(window.location.origin)
        : new URL('http://127.0.0.1:3000');
  const wsProtocol = originUrl.protocol === 'https:' ? 'wss:' : 'ws:';
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${wsProtocol}//${originUrl.host}${normalizedPath}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') {
        url.searchParams.set(key, value);
      }
    }
  }
  return url.toString();
}

function rewriteApiAssetUrls<V>(value: V): V {
  const base = getApiBaseUrl();
  if (!base || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (
      value.startsWith('/api/uploads/') ||
      value.startsWith('/api/logos/') ||
      value.startsWith('/api/avatars/') ||
      value.startsWith('/api/faces/') ||
      value.startsWith('/api/id-docs/') ||
      value.startsWith('/api/face-models/')
    ) {
      return `${base}${value}` as unknown as V;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => rewriteApiAssetUrls(item)) as unknown as V;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = rewriteApiAssetUrls(v);
    }
    return out as V;
  }
  return value;
}

async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  options: {allowNull?: boolean} = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  headers.set('X-Device-Id', getClientDeviceId());
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(resolveApiUrl(path), {
    ...init,
    credentials: isCrossOriginApi() ? 'include' : 'same-origin',
    headers,
  });

  if (res.status === 204) {
    return {} as T;
  }

  const rawText = await res.text();
  let data: ({error?: string} & T) | null = null;
  if (rawText.trim()) {
    try {
      data = rewriteApiAssetUrls(JSON.parse(rawText) as {error?: string} & T);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const rawObj = data as unknown as Record<string, unknown> | null;
    if (res.status === 409 && rawObj && rawObj.requiresFace2fa) {
      throw new FaceTwoFactorChallengeError(
        rawObj as unknown as FaceTwoFactorChallengePayload & {error?: string},
      );
    }
    if (res.status === 409 && rawObj && rawObj.requiresEmail2fa) {
      throw new EmailTwoFactorChallengeError(
        rawObj as unknown as EmailTwoFactorChallengePayload & {error?: string},
      );
    }
    if (res.status === 403 && rawObj && rawObj.requiresEmailVerification) {
      throw new EmailVerificationRequiredError(
        rawObj as unknown as EmailVerificationChallengePayload & {error?: string},
      );
    }
    if (res.status === 409 && rawObj && rawObj.requiresDeviceVerification) {
      throw new DeviceVerificationChallengeError(
        rawObj as unknown as DeviceChallengePayload & {error?: string},
      );
    }
    if (res.status === 423 && rawObj && rawObj.accountLocked) {
      throw new AccountLockedError(
        rawObj as {
          error?: string;
          lockedUntil?: string | null;
          lockReason?: string;
          canUnlockWithFace?: boolean;
        },
      );
    }
    if (
      res.status === 401 &&
      inMemoryToken &&
      typeof window !== 'undefined' &&
      !path.startsWith('/api/auth/login') &&
      !path.startsWith('/api/auth/verify-') &&
      !path.startsWith('/api/auth/unlock') &&
      !path.startsWith('/api/auth/reset-password')
    ) {
      window.dispatchEvent(
        new CustomEvent('huduma:session-revoked', {
          detail: data?.error || 'Your session ended or was replaced on another device.',
        }),
      );
    }
    const apiErr = new Error(data?.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      code?: string;
      assignedOfficerId?: number | null;
    };
    apiErr.status = res.status;
    if (rawObj && typeof rawObj.code === 'string') {
      apiErr.code = rawObj.code;
    }
    if (rawObj && ('assignedOfficerId' in rawObj)) {
      apiErr.assignedOfficerId =
        typeof rawObj.assignedOfficerId === 'number' ? rawObj.assignedOfficerId : null;
    }
    throw apiErr;
  }
  if (data === null && options.allowNull) {
    return null as T;
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Unexpected response from server. Please refresh and try again.');
  }
  return data;
}

export type AdminConfig = {
  smtpHost: string;
  smtpPort: string;
  smtpUser: string;
  smtpPass?: string;
  hasSmtpPassword?: boolean;
  clearSmtpPass?: boolean;
  smtpFrom: string;
  smtpSecure: boolean;
  emailEnabled: boolean;
  webpushEnabled: boolean;
  vapidSubject: string;
  themeMode: ThemeMode;
  themeForced: boolean;
  faceVerificationMode?: FaceVerificationMode;
  faceVerificationAutoSupported?: boolean;
  faceAuthEnabled?: boolean;
  enforceSignupIdVerification?: boolean;
  citizenToCitizenDmEnabled?: boolean;
  emailSupported?: boolean;
  smtpTested?: boolean;
  smtpTestedAt?: string | null;
  smtpTestedRecipient?: string;
  signupEmailVerificationEnabled?: boolean;
  webpushSupported?: boolean;
  vapidKeysConfigured?: boolean;
  vapidKeySource?: 'env' | 'generated' | 'none';
  vapidPublicKeyPreview?: string;
  dpoName?: string;
  dpoEmail?: string;
  dpoPhone?: string;
  odpcRegistrationNumber?: string;
};

export interface ComplianceAuditItem {
  id: number;
  category: 'consent' | 'identity_access' | 'data_export' | 'erasure' | 'security' | 'governance';
  action: string;
  summary: string;
  ipAddress: string;
  createdAt: string;
  actorUserId: number | null;
  actorName: string;
  actorRole: UserRole | null;
  targetUserId: number | null;
  targetName: string | null;
}

export interface PosterSavedConfig {
  headline: string;
  briefInfo: string;
  placementSubtitle: string;
  showContactFooter: boolean;
  updatedAt?: string;
}

export interface DepartmentManagerItem {
  id: number;
  name: string;
  email: string;
  phone: string;
  nationalId: string;
  role: string;
  avatarColor: string;
  avatarUrl: string | null;
  isBlocked?: boolean;
  createdAt?: string;
}

export interface LookupUserCandidate {
  id: number;
  name: string;
  email: string;
  phone: string;
  nationalId: string;
  role: UserRole;
  departmentId: number | null;
  departmentName?: string | null;
}

export type LinkPreview = {
  url: string;
  title?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  siteName?: string | null;
};

export interface AdminAttentionDepartmentItem {
  id: number;
  name: string;
  shortCode: string;
  officeLocation: string;
  createdAt: string;
}

export interface AdminAttentionMemberItem {
  id: number;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface AdminAttentionHighlightItem {
  id: number;
  category: ComplianceAuditItem['category'];
  action: string;
  summary: string;
  createdAt: string;
}

export interface AdminAttentionSummary {
  hasAttention: boolean;
  attentionCount: number;
  pendingCount: number;
  unseenCount: number;
  sinceAt: string;
  lastAckAt: string | null;
  wasInactiveOnLogin?: boolean;
  shouldShowReminder?: boolean;
  counts: {
    pendingDepartments: number;
    pendingNationalIdVerifications: number;
    pendingPhoneChanges: number;
    pendingDataExports: number;
    lockedUsers: number;
    newMembers: number;
    recentSecurityEvents: number;
    openInquiries: number;
  };
  pendingDepartmentItems: AdminAttentionDepartmentItem[];
  newMemberItems: AdminAttentionMemberItem[];
  recentHighlights: AdminAttentionHighlightItem[];
}

export const api = {
  getBootstrapStatus: () => apiFetch<BootstrapStatus>('/api/auth/bootstrap-status'),
  
  getLinkPreview: (url: string) =>
    apiFetch<LinkPreview | null>(
      `/api/link-preview?url=${encodeURIComponent(url)}`,
      {},
      {allowNull: true},
    ),

  claimAdmin: (form: FormData) =>
    apiFetch<{
      token: string;
      user: UserProfile;
      branding: AppBranding;
      recoveryCodes?: string[];
    }>('/api/auth/claim-admin', {
      method: 'POST',
      body: form,
    }),

  setupDbTest: (body: {databaseUrl: string; sslMode?: PgSslMode; passcode?: string}) =>
    apiFetch<PostgresProbeResult>('/api/auth/setup-db/test', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  setupDbConfigure: (body: {
    databaseUrl: string;
    sslMode?: PgSslMode;
    autoCreateDatabase?: boolean;
    passcode?: string;
  }) =>
    apiFetch<{
      ok: boolean;
      driver: 'postgres';
      createdDatabase: boolean;
      hasExistingAdmin: boolean;
      hasExistingData: boolean;
      existingUsersCount: number;
      serverVersion: string | null;
      target: MaskedPostgresTarget;
      migrationsApplied: number;
      migrationsTotal: number;
    }>('/api/auth/setup-db/configure', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  setupDbUseSqlite: (body?: {passcode?: string}) =>
    apiFetch<{ok: boolean; driver: 'sqlite'}>('/api/auth/setup-db/use-sqlite', {
      method: 'POST',
      body: JSON.stringify(body || {}),
    }),

  registerCitizen: (body: {
    name: string;
    email: string;
    phone: string;
    nationalId?: string;
    location: string;
    locationSource?: LocationSource;
    password: string;
    passcode?: string;
    acceptedTerms: boolean;
    faceCaptureDataUrl?: string;
    faceExtraSamples?: Array<{
      angleKey: 'left' | 'right' | 'up' | 'down' | 'alt_light';
      imageDataUrl: string;
    }>;
    idCardDataUrl?: string;
  }) =>
    apiFetch<{
      token?: string;
      user?: UserProfile;
      recoveryCodes?: string[];
      requiresEmailVerification?: boolean;
      verificationToken?: string;
      email?: string;
      emailMasked?: string;
      expiresAt?: string;
      resendCooldownSeconds?: number;
      pendingApproval?: boolean;
      message?: string;
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  verifySignupEmail: (body: {verificationToken: string; code: string; deviceId?: string}) =>
    apiFetch<{
      ok: boolean;
      verified: boolean;
      pendingApproval?: boolean;
      message?: string;
      token?: string;
      user: UserProfile;
      department?: CachedChannel;
      recoveryCodes?: string[];
      currentDeviceId?: string;
    }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  resendSignupEmailVerification: (body: {verificationToken?: string; identifier?: string}) =>
    apiFetch<{
      ok: boolean;
      verificationToken: string;
      emailMasked: string;
      expiresAt: string;
      resendCooldownSeconds: number;
    }>('/api/auth/verify-email/resend', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  extractRegistrationNationalId: (body: {idCardDataUrl: string}) =>
    apiFetch<{
      extractedIdNumber: string | null;
      idKind: NationalIdKind | null;
      confidence: 'high' | 'medium' | 'low' | 'none';
      matchedLabel: 'id_number' | 'maisha_namba' | 'unlabeled' | null;
      candidates: string[];
      portraitDetected: boolean;
      issueSummary: string | null;
      durationMs: number;
    }>('/api/auth/register/national-id/extract', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  reverseGeocodeLocation: (lat: number, lon: number) =>
    apiFetch<{location: string}>(
      `/api/auth/reverse-geocode?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`,
    ),

  verifyDepartmentAccount: (body: {
    identifier: string;
    password?: string;
    passcode?: string;
  }) =>
    apiFetch<{
      user: UserProfile;
      linkToken: string;
    }>('/api/auth/verify-department-account', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  verifyDepartmentAccountFace2fa: (body: {
    challengeToken: string;
    imageDataUrl: string;
    source?: 'camera';
  }) =>
    apiFetch<{
      user: UserProfile;
      linkToken: string;
    }>('/api/auth/verify-department-account/face-2fa', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  verifyDepartmentAccountEmail2fa: (body: {
    challengeToken: string;
    code?: string;
    recoveryCode?: string;
  }) =>
    apiFetch<{
      user: UserProfile;
      linkToken: string;
    }>('/api/auth/verify-department-account/email-2fa', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  registerDepartment: (form: FormData) =>
    apiFetch<{
      token?: string;
      pendingApproval?: boolean;
      requiresEmailVerification?: boolean;
      verificationToken?: string;
      email?: string;
      emailMasked?: string;
      expiresAt?: string;
      resendCooldownSeconds?: number;
      message?: string;
      user?: UserProfile;
      department?: CachedChannel;
      recoveryCodes?: string[];
    }>('/api/auth/register-department', {
      method: 'POST',
      body: form,
    }),

  login: (body: {
    identifier?: string;
    email?: string;
    password: string;
    acceptedTerms: boolean;
    deviceId?: string;
  }) =>
    apiFetch<{token: string; user: UserProfile; currentDeviceId?: string}>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  loginWithPasscode: (body: {
    identifier: string;
    passcode: string;
    acceptedTerms: boolean;
    deviceId?: string;
  }) =>
    apiFetch<{token: string; user: UserProfile; currentDeviceId?: string}>(
      '/api/auth/login-passcode',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),

  checkFaceEligibility: (body: {
    identifier: string;
    purpose?: 'login' | 'unlock' | 'recovery';
  }) =>
    apiFetch<{eligible: boolean}>('/api/auth/face-check', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  loginWithFace: (body: {
    identifier: string;
    imageDataUrl: string;
    acceptedTerms: boolean;
    source?: 'camera';
    deviceId?: string;
  }) =>
    apiFetch<{token: string; user: UserProfile; currentDeviceId?: string}>('/api/auth/login-face', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  verifyFace2faLogin: (body: {
    challengeToken: string;
    imageDataUrl: string;
    source?: 'camera';
    deviceId?: string;
  }) =>
    apiFetch<{token: string; user: UserProfile; currentDeviceId?: string}>(
      '/api/auth/verify-face-2fa',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),

  verifyEmail2faLogin: (body: {
    challengeToken: string;
    code?: string;
    recoveryCode?: string;
    deviceId?: string;
  }) =>
    apiFetch<{token: string; user: UserProfile; currentDeviceId?: string}>(
      '/api/auth/verify-email-2fa',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),

  resendEmail2faLogin: (challengeToken: string) =>
    apiFetch<{
      ok: boolean;
      challengeToken: string;
      emailMasked: string;
      expiresAt: string;
      resendCooldownSeconds: number;
    }>('/api/auth/verify-email-2fa/resend', {
      method: 'POST',
      body: JSON.stringify({challengeToken}),
    }),

  sendDeviceVerificationEmailCode: (challengeToken: string) =>
    apiFetch<{ok: boolean; message: string}>('/api/auth/verify-device/email-code', {
      method: 'POST',
      body: JSON.stringify({challengeToken}),
    }),

  verifyDeviceChallenge: (body: {
    challengeToken: string;
    method: DeviceChallengeMethod;
    imageDataUrl?: string;
    source?: 'camera';
    password?: string;
    passcode?: string;
    recoveryCode?: string;
    emailCode?: string;
    deviceId?: string;
  }) =>
    apiFetch<{
      token: string;
      user: UserProfile;
      revokedOtherDevice: boolean;
      currentDeviceId: string;
    }>('/api/auth/verify-device', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  unlockAccount: (body: {
    identifier: string;
    method: 'face' | 'recovery_code';
    imageDataUrl?: string;
    recoveryCode?: string;
    source?: 'camera';
  }) =>
    apiFetch<{ok: boolean; message: string}>('/api/auth/unlock', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  requestFaceRecovery: (body: {
    identifier: string;
    imageDataUrl: string;
    source?: 'camera';
  }) =>
    apiFetch<{
      ok: boolean;
      resetToken: string;
      email: string;
      message: string;
    }>('/api/auth/forgot-password/face', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  resetPasswordWithFace: (body: {
    identifier: string;
    resetToken: string;
    newPassword: string;
  }) =>
    apiFetch<{ok: boolean; message: string}>('/api/auth/reset-password/face', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  requestPasswordResetEmail: (body: {email: string}) =>
    apiFetch<{ok: boolean; message: string}>('/api/auth/forgot-password/email', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  resetPasswordWithEmailCode: (body: {
    email: string;
    resetCode: string;
    newPassword: string;
  }) =>
    apiFetch<{ok: boolean; message: string}>('/api/auth/reset-password/email', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  resetPasswordWithRecoveryCode: (body: {
    email: string;
    recoveryCode: string;
    newPassword: string;
  }) =>
    apiFetch<{ok: boolean; message: string}>('/api/auth/reset-password/recovery-code', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  restoreSession: () =>
    apiFetch<{
      authenticated: boolean;
      token?: string;
      user: UserProfile | null;
      accountLocked?: boolean;
      currentDeviceId?: string;
    }>('/api/auth/session'),

  getMySessions: () => apiFetch<SessionsAndDevicesResponse>('/api/auth/sessions'),

  linkCurrentDevice: (body: {
    method: 'face' | 'password';
    imageDataUrl?: string;
    currentPassword?: string;
    source?: 'camera';
  }) =>
    apiFetch<{ok: boolean; currentDeviceId: string; message: string}>('/api/auth/devices/link', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  revokeSession: (sessionId: number) =>
    apiFetch<{ok: boolean; revokedCurrent: boolean}>(`/api/auth/sessions/${sessionId}`, {
      method: 'DELETE',
    }),

  revokeOtherSessions: () =>
    apiFetch<{ok: boolean}>('/api/auth/sessions/revoke-others', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  unlinkDevice: (deviceRowId: number) =>
    apiFetch<{ok: boolean; unlinkedCurrent: boolean}>(`/api/auth/devices/${deviceRowId}`, {
      method: 'DELETE',
    }),

  lockMyAccount: (reason?: string) =>
    apiFetch<{ok: boolean; lockedUntil: string}>('/api/auth/account/lock', {
      method: 'POST',
      body: JSON.stringify({reason}),
    }),

  logoutSession: () =>
    apiFetch<{ok: boolean}>('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  me: () => apiFetch<{user: UserProfile}>('/api/auth/me'),

  uploadAvatar: (file: File) => {
    const form = new FormData();
    form.append('avatar', file);
    return apiFetch<{user: UserProfile; avatarUrl: string}>('/api/auth/avatar', {
      method: 'POST',
      body: form,
    });
  },

  deleteAvatar: () =>
    apiFetch<{user: UserProfile}>('/api/auth/avatar', {
      method: 'DELETE',
    }),

  checkFaceQuality: (body: {
    imageDataUrl: string;
    source?: 'camera';
    targetPose?: FaceTargetPose;
  }) =>
    apiFetch<{quality: FaceQualityReport}>('/api/auth/face-quality', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  uploadFaceReference: (
    imageDataUrl?: string,
    extraSamples?: Array<{
      angleKey: 'left' | 'right' | 'up' | 'down' | 'alt_light';
      imageDataUrl: string;
    }>,
  ) =>
    apiFetch<{user: UserProfile}>('/api/auth/face-reference', {
      method: 'POST',
      body: JSON.stringify({
        ...(imageDataUrl ? {imageDataUrl} : {}),
        ...(extraSamples && extraSamples.length > 0 ? {extraSamples} : {}),
      }),
    }),

  deleteFaceReference: (currentPassword: string) =>
    apiFetch<{user: UserProfile}>('/api/auth/face-reference', {
      method: 'DELETE',
      body: JSON.stringify({currentPassword}),
    }),

  getMyFaceVerifications: () =>
    apiFetch<{verifications: FaceVerificationItem[]; hasMatchedFaceTest?: boolean}>(
      '/api/auth/face-verifications',
    ),

  verifyLiveFace: (body: {imageDataUrl: string; purpose?: FaceVerificationPurpose}) =>
    apiFetch<{verification: FaceVerificationItem; mode?: FaceVerificationMode}>('/api/auth/verify-face', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getSecurityStatus: () =>
    apiFetch<{
      recoveryEmail: string;
      remainingRecoveryCodes: number;
      hasPasscode: boolean;
      face2faEnabled?: boolean;
      email2faEnabled?: boolean;
    }>('/api/auth/security'),

  updateRecoveryEmail: (body: {recoveryEmail: string; currentPassword: string}) =>
    apiFetch<{user: UserProfile; recoveryEmail: string}>('/api/auth/security/recovery-email', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  regenerateRecoveryCodes: (body: {currentPassword: string}) =>
    apiFetch<{recoveryCodes: string[]; remainingRecoveryCodes: number}>(
      '/api/auth/security/recovery-codes',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),

  changePassword: (body: {currentPassword: string; newPassword: string}) =>
    apiFetch<{ok: boolean; message: string}>('/api/auth/security/change-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updatePasscode: (body: {currentPassword: string; passcode: string}) =>
    apiFetch<{user: UserProfile; hasPasscode: boolean}>('/api/auth/security/passcode', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  updateFaceTwoFactor: (body: {enabled: boolean; currentPassword?: string}) =>
    apiFetch<{user: UserProfile; face2faEnabled: boolean}>('/api/auth/security/face-2fa', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  updateEmailTwoFactor: (body: {enabled: boolean; currentPassword?: string}) =>
    apiFetch<{user: UserProfile; email2faEnabled: boolean}>('/api/auth/security/email-2fa', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  updatePreferences: (body: {
    name?: string;
    phone?: string;
    nationalId?: string;
    location?: string;
    locationSource?: LocationSource;
    emailNotifications?: boolean;
    pushNotifications?: boolean;
    avatarColor?: string;
  }) =>
    apiFetch<{user: UserProfile}>('/api/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  getMyPhoneChangeRequests: () =>
    apiFetch<{requests: PhoneChangeRequestItem[]}>('/api/auth/phone-change-requests'),

  requestPhoneChange: (body: {
    newPhone: string;
    reason?: string;
    faceVerificationId?: number | null;
  }) =>
    apiFetch<{request: PhoneChangeRequestItem}>('/api/auth/phone-change-request', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  cancelPhoneChangeRequest: (id: number) =>
    apiFetch<{ok: boolean}>(`/api/auth/phone-change-requests/${id}`, {
      method: 'DELETE',
    }),

  getMyNationalIdStatus: () =>
    apiFetch<{
      nationalId: string;
      nationalIdStatus: NationalIdVerificationStatus;
      nationalIdKind: NationalIdKind | '';
      nationalIdVerifiedAt: string | null;
      nationalIdVerifiedMethod: 'auto_biometric' | 'admin_review' | null;
      nationalIdCardUrl: string | null;
      requests: NationalIdVerificationItem[];
    }>('/api/auth/national-id/status'),

  extractNationalIdFromFrontPhoto: (body: {idCardDataUrl: string}) =>
    apiFetch<{
      extractedIdNumber: string | null;
      idKind: NationalIdKind | null;
      confidence: 'high' | 'medium' | 'low' | 'none';
      matchedLabel: 'id_number' | 'maisha_namba' | 'unlabeled' | null;
      candidates: string[];
      portraitDetected: boolean;
      issueSummary: string | null;
      durationMs: number;
    }>('/api/auth/national-id/extract', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  verifyNationalId: (body: {
    nationalId?: string;
    idCardDataUrl: string;
    selfieDataUrl?: string;
    consentAccepted: boolean;
  }) =>
    apiFetch<{
      verification: NationalIdVerificationItem;
      user: UserProfile;
    }>('/api/auth/national-id/verify', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  cancelNationalIdRequest: (id: number) =>
    apiFetch<{ok: boolean; user: UserProfile}>(`/api/auth/national-id/requests/${id}`, {
      method: 'DELETE',
    }),

  getPublicDepartment: (slug: string) =>
    apiFetch<{
      department: {
        id: number;
        slug: string;
        name: string;
        shortCode: string;
        description: string;
        rules?: string;
        companyEmail: string | null;
        companyPhone: string | null;
        officeLocation: string | null;
        counterNumber: string;
        floorWing: string;
        serviceHours: string;
        servicesOffered: string;
        logoUrl: string | null;
        accentColor: string;
        isPublic?: boolean;
        isBlocked?: boolean;
        requiresFaceVerification?: boolean;
      };
      joinedCount: number;
      isJoined: boolean;
      otherDepartments: Array<{
        id: number;
        slug: string;
        name: string;
        shortCode: string;
        logoUrl: string | null;
        counterNumber: string;
        officeLocation: string | null;
      }>;
      branding: AppBranding;
    }>(`/api/public/departments/${slug}`),

  getPublicDepartmentLiveGuide: (slug: string, options?: {refresh?: boolean}) =>
    apiFetch<{
      found: boolean;
      fetchedAt: string;
      sourceName?: string;
      websiteUrl?: string;
      summary?: string;
      serviceHours?: string;
      contactEmails: string[];
      contactPhones: string[];
      services: string[];
      requirements: string[];
      updates: Array<{title: string; url?: string}>;
      faqs: Array<{question: string; answer: string}>;
      helpfulLinks: Array<{
        label: string;
        url: string;
        kind:
          | 'portal'
          | 'services'
          | 'contact'
          | 'faq'
          | 'requirements'
          | 'updates'
          | 'downloads'
          | 'about';
      }>;
    }>(
      `/api/public/departments/${encodeURIComponent(slug)}/live-guide${
        options?.refresh ? '?refresh=1' : ''
      }`,
    ),

  getChannels: () =>
    apiFetch<{
      channels: CachedChannel[];
      availableDepartments?: AvailableDepartment[];
      branding: AppBranding;
      onlineUserIds: number[];
    }>('/api/channels'),

  saveDepartmentSubscriptions: (departmentIds: number[], replace = false) =>
    apiFetch<{ok: boolean; subscribedDepartmentIds: number[]}>(
      '/api/channels/subscriptions',
      {
        method: 'POST',
        body: JSON.stringify({departmentIds, replace}),
      },
    ),

  joinDepartment: (slug: string) =>
    apiFetch<{ok: boolean; joined: boolean; department: CachedChannel}>(
      `/api/departments/${slug}/join`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    ),

  leaveDepartment: (slug: string) =>
    apiFetch<{ok: boolean; joined: boolean; deletedMessages?: number}>(
      `/api/departments/${slug}/join`,
      {
        method: 'DELETE',
      },
    ),

  deleteMyDepartmentChats: (slug: string) =>
    apiFetch<{ok: boolean; deletedMessages: number}>(`/api/departments/${slug}/my-chats`, {
      method: 'DELETE',
    }),

  getDepartmentSettings: (slug: string) =>
    apiFetch<{department: CachedChannel}>(`/api/departments/${slug}/settings`),

  updateDepartmentSettings: (slug: string, form: FormData) =>
    apiFetch<{department: CachedChannel}>(`/api/departments/${slug}/settings`, {
      method: 'PATCH',
      body: form,
    }),

  getChannelRules: (slug: string) =>
    apiFetch<{channel: CachedChannel}>(`/api/channels/${slug}/rules`),

  updateChannelRules: (
    slug: string,
    body: {name?: string; description: string; rules: string; isPublic?: boolean},
  ) =>
    apiFetch<{channel: CachedChannel}>(`/api/channels/${slug}/rules`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  getInquiries: (slug: string) =>
    apiFetch<{inquiries: InquirySummary[]}>(`/api/channels/${slug}/inquiries`),

  getChannelOfficers: (slug: string) =>
    apiFetch<{officers: DepartmentOfficerItem[]}>(`/api/channels/${slug}/officers`),

  triageInquiry: (
    slug: string,
    citizenId: number,
    body: {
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
    },
  ) =>
    apiFetch<{
      ticket: unknown;
      transferredTo: {id: number; slug: string; name: string} | null;
    }>(`/api/channels/${slug}/inquiries/${citizenId}/triage`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  getInquiryFaceVerifications: (slug: string, citizenId: number) =>
    apiFetch<{
      departmentRequiresFaceVerification?: boolean;
      citizenHasFaceReference: boolean;
      citizenFaceReferenceUrl: string | null;
      citizenFaceReferenceAngles?: Array<{angleKey: string; imageUrl: string}>;
      citizenHasNationalIdSelfie?: boolean;
      citizenNationalIdSelfieUrl?: string | null;
      citizenFaceCapturedAt: string | null;
      citizenHasVerifiedFaceCheck?: boolean;
      citizenLatestVerifiedFaceAt?: string | null;
      verifications: FaceVerificationItem[];
    }>(`/api/channels/${slug}/inquiries/${citizenId}/face-verifications`),

  requestInquiryFaceVerification: (slug: string, citizenId: number, note?: string) =>
    apiFetch<{verification: FaceVerificationItem}>(
      `/api/channels/${slug}/inquiries/${citizenId}/face-verification/request`,
      {
        method: 'POST',
        body: JSON.stringify({note}),
      },
    ),

  submitInquiryFaceVerification: (
    slug: string,
    citizenId: number,
    body: {
      imageDataUrl: string;
      verificationId?: number;
      enrollIfMissing?: boolean;
      source?: 'camera';
    },
  ) =>
    apiFetch<{
      verification: FaceVerificationItem;
      mode?: FaceVerificationMode;
      user?: UserProfile;
    }>(
      `/api/channels/${slug}/inquiries/${citizenId}/face-verification/submit`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),

  reviewInquiryFaceVerification: (
    slug: string,
    citizenId: number,
    verificationId: number,
    body: {status: FaceVerificationStatus; reviewNote?: string},
  ) =>
    apiFetch<{verification: FaceVerificationItem}>(
      `/api/channels/${slug}/inquiries/${citizenId}/face-verification/${verificationId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    ),

  getChannelParticipants: (slug: string, citizenId?: number | null) => {
    const q = citizenId ? `?citizenId=${citizenId}` : '';
    return apiFetch<{
      participants: ChatParticipant[];
      departmentMentions?: DepartmentMentionTarget[];
    }>(`/api/channels/${slug}/participants${q}`);
  },

  getMessages: (
    slug: string,
    citizenId?: number | null,
    options?: {before?: number | null; limit?: number},
  ) => {
    const params = new URLSearchParams();
    if (citizenId) params.set('citizenId', String(citizenId));
    if (options?.before && options.before > 0) params.set('before', String(options.before));
    if (options?.limit && options.limit > 0) params.set('limit', String(options.limit));
    const qs = params.toString();
    return apiFetch<{
      channel: CachedChannel;
      messages: ChatMessage[];
      pinnedMessages?: ChatMessage[];
      pagination?: {
        hasMore: boolean;
        nextBeforeId: number | null;
        limit: number;
      };
    }>(`/api/channels/${slug}/messages${qs ? `?${qs}` : ''}`);
  },

  sendMessage: (params: {
    slug: string;
    content: string;
    citizenId?: number | null;
    recipientId?: number | null;
    replyToMessageId?: number | null;
    sendAsDepartment?: boolean;
    clientTempId?: string;
    file?: Blob;
    fileName?: string;
    files?: Array<{blob: Blob; name?: string}>;
    onUploadProgress?: (progress: {loaded: number; total: number; percent: number}) => void;
  }) => {
    const form = new FormData();
    form.append('content', params.content);
    if (params.citizenId) form.append('citizenId', String(params.citizenId));
    if (params.recipientId) form.append('recipientId', String(params.recipientId));
    if (params.replyToMessageId) {
      form.append('replyToMessageId', String(params.replyToMessageId));
    }
    if (typeof params.sendAsDepartment === 'boolean') {
      form.append('sendAsDepartment', String(params.sendAsDepartment));
    }
    if (params.clientTempId) form.append('clientTempId', params.clientTempId);

    const attachedList =
      params.files && params.files.length > 0
        ? params.files
        : params.file
          ? [{blob: params.file, name: params.fileName || 'attachment'}]
          : [];

    for (const entry of attachedList) {
      form.append('attachments', entry.blob, entry.name || 'attachment');
    }

    if (params.onUploadProgress && typeof XMLHttpRequest !== 'undefined') {
      return new Promise<{message: ChatMessage; deduplicated?: boolean}>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', resolveApiUrl(`/api/channels/${params.slug}/messages`), true);
        xhr.withCredentials = true;
        xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
        xhr.setRequestHeader('X-Device-Id', getClientDeviceId());
        if (inMemoryToken) {
          xhr.setRequestHeader('Authorization', `Bearer ${inMemoryToken}`);
        }

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            const percent = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
            params.onUploadProgress?.({
              loaded: ev.loaded,
              total: ev.total,
              percent,
            });
          }
        };

        xhr.onload = () => {
          let parsed: ({error?: string} & {message: ChatMessage; deduplicated?: boolean}) | null =
            null;
          if (xhr.responseText?.trim()) {
            try {
              parsed = rewriteApiAssetUrls(
                JSON.parse(xhr.responseText) as {
                  error?: string;
                  message: ChatMessage;
                  deduplicated?: boolean;
                },
              );
            } catch {
              parsed = null;
            }
          }
          if (xhr.status >= 200 && xhr.status < 300 && parsed && typeof parsed === 'object') {
            params.onUploadProgress?.({loaded: 1, total: 1, percent: 100});
            resolve(parsed);
            return;
          }
          reject(new Error(parsed?.error || `Request failed (${xhr.status})`));
        };

        xhr.onerror = () => {
          reject(new TypeError('Failed to fetch'));
        };
        xhr.ontimeout = () => {
          reject(new TypeError('Request timed out'));
        };
        xhr.onabort = () => {
          reject(new Error('Upload cancelled'));
        };

        xhr.send(form);
      });
    }

    return apiFetch<{message: ChatMessage; deduplicated?: boolean}>(
      `/api/channels/${params.slug}/messages`,
      {
        method: 'POST',
        body: form,
      },
    );
  },

  editMessage: (messageId: number, content: string) =>
    apiFetch<{message: ChatMessage}>(`/api/messages/${messageId}`, {
      method: 'PATCH',
      body: JSON.stringify({content}),
    }),

  deleteMessageMedia: (messageId: number, assetId?: number) => {
    const query = typeof assetId === 'number' ? `?assetId=${assetId}` : '';
    return apiFetch<{ok: boolean; deletedMessage: boolean; message?: ChatMessage}>(
      `/api/messages/${messageId}/media${query}`,
      {
        method: 'DELETE',
      },
    );
  },

  deleteMyMessage: (messageId: number) =>
    apiFetch<{ok: boolean}>(`/api/messages/${messageId}`, {
      method: 'DELETE',
    }),

  pinMessage: (messageId: number, pinned?: boolean) =>
    apiFetch<{message: ChatMessage}>(`/api/messages/${messageId}/pin`, {
      method: 'PATCH',
      body: JSON.stringify(typeof pinned === 'boolean' ? {pinned} : {}),
    }),

  toggleReaction: (messageId: number, emoji: string) =>
    apiFetch<{messageId: number; reactions: ChatReaction[]}>(
      `/api/messages/${messageId}/reactions`,
      {
        method: 'POST',
        body: JSON.stringify({emoji}),
      },
    ),

  getDirectUsers: (query?: string) => {
    const qs = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
    return apiFetch<{users: DirectPeerSummary[]}>(`/api/dm/users${qs}`);
  },

  getDirectConversations: () =>
    apiFetch<{conversations: DirectConversation[]}>('/api/dm/conversations'),

  openDirectConversation: (peerUserId: number) =>
    apiFetch<{conversation: DirectConversation}>('/api/dm/conversations', {
      method: 'POST',
      body: JSON.stringify({peerUserId}),
    }),

  getDirectMessages: (
    conversationId: number,
    options?: {before?: number | null; limit?: number},
  ) => {
    const params = new URLSearchParams();
    if (options?.before && options.before > 0) params.set('before', String(options.before));
    if (options?.limit && options.limit > 0) params.set('limit', String(options.limit));
    const qs = params.toString();
    return apiFetch<{
      conversation: DirectConversation;
      messages: DirectMessage[];
      pagination: {
        hasMore: boolean;
        nextBeforeId: number | null;
        limit: number;
      };
    }>(`/api/dm/conversations/${conversationId}/messages${qs ? `?${qs}` : ''}`);
  },

  markDirectConversationRead: (conversationId: number) =>
    apiFetch<{ok: boolean; lastReadMsgId: number | null}>(
      `/api/dm/conversations/${conversationId}/read`,
      {
        method: 'POST',
      },
    ),

  markDirectConversationUnread: (conversationId: number) =>
    apiFetch<{ok: boolean; unreadCount: number; lastReadMsgId: number}>(
      `/api/dm/conversations/${conversationId}/unread`,
      {
        method: 'POST',
      },
    ),

  updateDirectConversationPreferences: (
    conversationId: number,
    body: {muted?: boolean; pinned?: boolean},
  ) =>
    apiFetch<{ok: boolean; conversation: DirectConversation}>(
      `/api/dm/conversations/${conversationId}/preferences`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    ),

  clearDirectConversationMessages: (conversationId: number) =>
    apiFetch<{ok: boolean; clearedBeforeMsgId: number}>(
      `/api/dm/conversations/${conversationId}/messages`,
      {
        method: 'DELETE',
      },
    ),

  deleteDirectConversation: (conversationId: number) =>
    apiFetch<{ok: boolean}>(`/api/dm/conversations/${conversationId}`, {
      method: 'DELETE',
    }),

  sendDirectMessage: (params: {
    conversationId: number;
    content: string;
    replyToMessageId?: number | null;
    quotedRoomMessageId?: number | null;
    clientTempId?: string;
    file?: Blob;
    fileName?: string;
    files?: Array<{blob: Blob; name?: string}>;
    onUploadProgress?: (progress: {loaded: number; total: number; percent: number}) => void;
  }) => {
    const form = new FormData();
    form.append('content', params.content);
    if (params.replyToMessageId) {
      form.append('replyToMessageId', String(params.replyToMessageId));
    }
    if (params.quotedRoomMessageId) {
      form.append('quotedRoomMessageId', String(params.quotedRoomMessageId));
    }
    if (params.clientTempId) form.append('clientTempId', params.clientTempId);

    const attachedList =
      params.files && params.files.length > 0
        ? params.files
        : params.file
          ? [{blob: params.file, name: params.fileName || 'attachment'}]
          : [];

    for (const entry of attachedList) {
      form.append('attachments', entry.blob, entry.name || 'attachment');
    }

    if (params.onUploadProgress && typeof XMLHttpRequest !== 'undefined') {
      return new Promise<{message: DirectMessage; deduplicated?: boolean}>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(
          'POST',
          resolveApiUrl(`/api/dm/conversations/${params.conversationId}/messages`),
          true,
        );
        xhr.withCredentials = true;
        xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
        xhr.setRequestHeader('X-Device-Id', getClientDeviceId());
        if (inMemoryToken) {
          xhr.setRequestHeader('Authorization', `Bearer ${inMemoryToken}`);
        }

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            const percent = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
            params.onUploadProgress?.({
              loaded: ev.loaded,
              total: ev.total,
              percent,
            });
          }
        };

        xhr.onload = () => {
          let parsed:
            | ({error?: string} & {message: DirectMessage; deduplicated?: boolean})
            | null = null;
          if (xhr.responseText?.trim()) {
            try {
              parsed = rewriteApiAssetUrls(
                JSON.parse(xhr.responseText) as {
                  error?: string;
                  message: DirectMessage;
                  deduplicated?: boolean;
                },
              );
            } catch {
              parsed = null;
            }
          }
          if (xhr.status >= 200 && xhr.status < 300 && parsed && typeof parsed === 'object') {
            params.onUploadProgress?.({loaded: 1, total: 1, percent: 100});
            resolve(parsed);
            return;
          }
          reject(new Error(parsed?.error || `Request failed (${xhr.status})`));
        };

        xhr.onerror = () => {
          reject(new TypeError('Failed to fetch'));
        };
        xhr.ontimeout = () => {
          reject(new TypeError('Request timed out'));
        };
        xhr.onabort = () => {
          reject(new Error('Upload cancelled'));
        };

        xhr.send(form);
      });
    }

    return apiFetch<{message: DirectMessage; deduplicated?: boolean}>(
      `/api/dm/conversations/${params.conversationId}/messages`,
      {
        method: 'POST',
        body: form,
      },
    );
  },

  editDirectMessage: (messageId: number, content: string) =>
    apiFetch<{message: DirectMessage}>(`/api/dm/messages/${messageId}`, {
      method: 'PATCH',
      body: JSON.stringify({content}),
    }),

  deleteDirectMessageMedia: (messageId: number, assetId?: number) => {
    const query = typeof assetId === 'number' ? `?assetId=${assetId}` : '';
    return apiFetch<{ok: boolean; deletedMessage: boolean; message?: DirectMessage}>(
      `/api/dm/messages/${messageId}/media${query}`,
      {
        method: 'DELETE',
      },
    );
  },

  deleteDirectMessage: (messageId: number) =>
    apiFetch<{ok: boolean}>(`/api/dm/messages/${messageId}`, {
      method: 'DELETE',
    }),

  toggleDirectReaction: (messageId: number, emoji: string) =>
    apiFetch<{messageId: number; reactions: ChatReaction[]}>(
      `/api/dm/messages/${messageId}/reactions`,
      {
        method: 'POST',
        body: JSON.stringify({emoji}),
      },
    ),

  createChannelPoll: (
    slug: string,
    body: {
      question: string;
      options: string[];
      allowMultiple?: boolean;
      isAnonymous?: boolean;
      durationHours?: number | null;
      closesAt?: string | null;
      citizenId?: number | null;
      replyToMessageId?: number | null;
      sendAsDepartment?: boolean;
      files?: Array<{blob: Blob; name?: string}>;
    },
  ) => {
    const attachedList = body.files || [];
    if (attachedList.length > 0) {
      const form = new FormData();
      form.append('question', body.question);
      form.append('options', JSON.stringify(body.options));
      form.append('allowMultiple', String(Boolean(body.allowMultiple)));
      form.append('isAnonymous', String(Boolean(body.isAnonymous)));
      if (typeof body.durationHours === 'number' && Number.isFinite(body.durationHours)) {
        form.append('durationHours', String(body.durationHours));
      } else if (body.closesAt) {
        form.append('closesAt', body.closesAt);
      }
      if (body.citizenId) {
        form.append('citizenId', String(body.citizenId));
      }
      if (body.replyToMessageId) {
        form.append('replyToMessageId', String(body.replyToMessageId));
      }
      if (typeof body.sendAsDepartment === 'boolean') {
        form.append('sendAsDepartment', String(body.sendAsDepartment));
      }
      for (const entry of attachedList) {
        form.append('attachments', entry.blob, entry.name || 'attachment');
      }
      return apiFetch<{message: ChatMessage}>(`/api/channels/${slug}/polls`, {
        method: 'POST',
        body: form,
      });
    }

    const {files: _ignored, ...jsonPayload} = body;
    return apiFetch<{message: ChatMessage}>(`/api/channels/${slug}/polls`, {
      method: 'POST',
      body: JSON.stringify(jsonPayload),
    });
  },

  votePoll: (pollId: number, optionIds: number[]) =>
    apiFetch<{ok: boolean; poll: ChatPoll}>(`/api/polls/${pollId}/vote`, {
      method: 'POST',
      body: JSON.stringify({optionIds}),
    }),

  setPollClosed: (pollId: number, closed: boolean) =>
    apiFetch<{ok: boolean; poll: ChatPoll}>(`/api/polls/${pollId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({closed}),
    }),

  editPoll: (
    pollId: number,
    body: {
      question: string;
      options?: Array<{id?: number | null; label: string}>;
      allowMultiple?: boolean;
      isAnonymous?: boolean;
      isClosed?: boolean;
      durationHours?: number | null;
      closesAt?: string | null;
      keepAssetIds?: number[];
      keepLegacyAttachment?: boolean;
      files?: Array<{blob: Blob; name?: string}>;
    },
  ) => {
    const attachedList = body.files || [];
    if (attachedList.length > 0) {
      const form = new FormData();
      form.append('question', body.question);
      if (body.options !== undefined) {
        form.append('options', JSON.stringify(body.options));
      }
      if (typeof body.allowMultiple === 'boolean') {
        form.append('allowMultiple', String(body.allowMultiple));
      }
      if (typeof body.isAnonymous === 'boolean') {
        form.append('isAnonymous', String(body.isAnonymous));
      }
      if (typeof body.isClosed === 'boolean') {
        form.append('isClosed', String(body.isClosed));
      }
      if (body.durationHours !== undefined) {
        form.append(
          'durationHours',
          body.durationHours === null ? '' : String(body.durationHours),
        );
      } else if (body.closesAt !== undefined) {
        form.append('closesAt', body.closesAt === null ? '' : body.closesAt);
      }
      if (body.keepAssetIds !== undefined) {
        form.append('keepAssetIds', JSON.stringify(body.keepAssetIds));
      }
      if (typeof body.keepLegacyAttachment === 'boolean') {
        form.append('keepLegacyAttachment', String(body.keepLegacyAttachment));
      }
      for (const entry of attachedList) {
        form.append('attachments', entry.blob, entry.name || 'attachment');
      }
      return apiFetch<{ok: boolean; poll: ChatPoll; message: ChatMessage}>(`/api/polls/${pollId}`, {
        method: 'PATCH',
        body: form,
      });
    }

    const {files: _ignored, ...jsonPayload} = body;
    return apiFetch<{ok: boolean; poll: ChatPoll; message: ChatMessage}>(`/api/polls/${pollId}`, {
      method: 'PATCH',
      body: JSON.stringify(jsonPayload),
    });
  },

  editPollQuestion: (pollId: number, question: string) =>
    apiFetch<{ok: boolean; poll: ChatPoll; message?: ChatMessage}>(`/api/polls/${pollId}`, {
      method: 'PATCH',
      body: JSON.stringify({question}),
    }),

  updateInquiryStatus: (slug: string, citizenId: number, status: 'open' | 'resolved') =>
    apiFetch<{ok: boolean; status: 'open' | 'resolved'}>(
      `/api/channels/${slug}/inquiries/${citizenId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({status}),
      },
    ),

  getVapidPublicKey: () =>
    apiFetch<{publicKey: string}>('/api/push/vapid-public-key'),

  subscribePush: (sub: PushSubscriptionJSON) =>
    apiFetch<{ok: boolean}>('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify(sub),
    }),

  unsubscribePush: (endpoint: string) =>
    apiFetch<{ok: boolean}>('/api/push/unsubscribe', {
      method: 'POST',
      body: JSON.stringify({endpoint}),
    }),

  testPush: () =>
    apiFetch<{sent: number; attempted?: number; failed?: number; error?: string | null}>(
      '/api/push/test',
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    ),

  getAdminOverview: () => apiFetch<AdminOverviewData>('/api/admin/overview'),

  updateDepartmentSignupPolicy: (body: {mode: DepartmentSignupMode; signupCode?: string}) =>
    apiFetch<{departmentSignupMode: DepartmentSignupMode; departmentSignupCode: string}>(
      '/api/admin/department-signup',
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    ),

  updateCentreProfile: (body: {
    centerName?: string;
    centerLocation?: string;
    supportEmail?: string;
    supportPhone?: string;
    centerDescription?: string;
    serviceHours?: string;
  }) =>
    apiFetch<{branding: AppBranding}>('/api/admin/centre', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  uploadCentreHeroImage: (file: File) => {
    const form = new FormData();
    form.append('hero', file);
    return apiFetch<{branding: AppBranding; heroImageUrl: string}>(
      '/api/admin/centre/hero-image',
      {
        method: 'POST',
        body: form,
      },
    );
  },

  removeCentreHeroImage: () =>
    apiFetch<{branding: AppBranding; heroImageUrl: null}>(
      '/api/admin/centre/hero-image',
      {
        method: 'DELETE',
      },
    ),

  uploadCentreLogo: (file: File) => {
    const form = new FormData();
    form.append('logo', file);
    return apiFetch<{branding: AppBranding; logoUrl: string}>('/api/admin/centre/logo', {
      method: 'POST',
      body: form,
    });
  },

  removeCentreLogo: () =>
    apiFetch<{branding: AppBranding; logoUrl: null}>('/api/admin/centre/logo', {
      method: 'DELETE',
    }),

  approvePhoneChangeRequest: (id: number, reviewNote?: string) =>
    apiFetch<{ok: boolean; request: PhoneChangeRequestItem}>(
      `/api/admin/phone-change-requests/${id}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({reviewNote}),
      },
    ),

  denyPhoneChangeRequest: (id: number, reviewNote?: string) =>
    apiFetch<{ok: boolean; request: PhoneChangeRequestItem}>(
      `/api/admin/phone-change-requests/${id}/deny`,
      {
        method: 'POST',
        body: JSON.stringify({reviewNote}),
      },
    ),

  approveNationalIdVerification: (id: number, reviewNote?: string) =>
    apiFetch<{ok: boolean; verification: NationalIdVerificationItem}>(
      `/api/admin/national-id-verifications/${id}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({reviewNote}),
      },
    ),

  rejectNationalIdVerification: (id: number, reviewNote?: string) =>
    apiFetch<{ok: boolean; verification: NationalIdVerificationItem}>(
      `/api/admin/national-id-verifications/${id}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({reviewNote}),
      },
    ),

  approveDataExportRequest: (id: number, reviewNote?: string) =>
    apiFetch<{ok: boolean; request: DataExportRequestItem}>(
      `/api/admin/data-export-requests/${id}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({reviewNote}),
      },
    ),

  rejectDataExportRequest: (id: number, reviewNote?: string) =>
    apiFetch<{ok: boolean; request: DataExportRequestItem}>(
      `/api/admin/data-export-requests/${id}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({reviewNote}),
      },
    ),

  createDepartment: (form: FormData) =>
    apiFetch<{department: CachedChannel; recoveryCodes?: string[]}>('/api/admin/departments', {
      method: 'POST',
      body: form,
    }),

  getDepartmentDetailsHint: (query: string, signal?: AbortSignal) =>
    apiFetch<{
      found: boolean;
      name?: string;
      shortCode?: string;
      description?: string;
      companyEmail?: string;
      companyPhone?: string;
      serviceHours?: string;
      servicesOffered?: string;
      accentColor?: string;
      logoUrl?: string;
      websiteUrl?: string;
    }>('/api/departments/details-hint', {
      method: 'POST',
      body: JSON.stringify({query}),
      signal,
    }),

  fetchDepartmentAssetFile: async (
    url: string,
    signal?: AbortSignal,
  ): Promise<File | null> => {
    try {
      const token = getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(
        resolveApiUrl(`/api/departments/details-asset?url=${encodeURIComponent(url)}`),
        {headers, credentials: 'include', signal},
      );
      if (!res.ok) return null;
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const extMap: Record<string, string> = {
        'image/png': 'png',
        'image/jpeg': 'jpg',
        'image/webp': 'webp',
        'image/gif': 'gif',
        'image/x-icon': 'ico',
      };
      const mime = Object.keys(extMap).find((k) => ct.startsWith(k));
      if (!mime) return null;
      const blob = await res.blob();
      if (blob.size < 32 || blob.size > 2 * 1024 * 1024) return null;
      return new File([blob], `logo.${extMap[mime]}`, {type: mime});
    } catch {
      return null;
    }
  },

  getSetupDetailsHint: (query: string, signal?: AbortSignal) =>
    apiFetch<{
      found: boolean;
      name?: string;
      shortCode?: string;
      description?: string;
      companyEmail?: string;
      companyPhone?: string;
      serviceHours?: string;
      servicesOffered?: string;
      accentColor?: string;
      logoUrl?: string;
      websiteUrl?: string;
    }>('/api/auth/setup-hint', {
      method: 'POST',
      body: JSON.stringify({query}),
      signal,
    }),

  fetchSetupAssetFile: async (
    url: string,
    signal?: AbortSignal,
  ): Promise<File | null> => {
    try {
      const res = await fetch(
        resolveApiUrl(`/api/auth/setup-asset?url=${encodeURIComponent(url)}`),
        {credentials: 'include', signal},
      );
      if (!res.ok) return null;
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const extMap: Record<string, string> = {
        'image/png': 'png',
        'image/jpeg': 'jpg',
        'image/webp': 'webp',
        'image/gif': 'gif',
        'image/x-icon': 'ico',
      };
      const mime = Object.keys(extMap).find((k) => ct.startsWith(k));
      if (!mime) return null;
      const blob = await res.blob();
      if (blob.size < 32 || blob.size > 2 * 1024 * 1024) return null;
      return new File([blob], `logo.${extMap[mime]}`, {type: mime});
    } catch {
      return null;
    }
  },

  updateDepartmentBlock: (deptId: number, isBlocked: boolean) =>
    apiFetch<{department: CachedChannel}>(`/api/admin/departments/${deptId}`, {
      method: 'PATCH',
      body: JSON.stringify({isBlocked}),
    }),

  updateDepartmentVerificationRequirement: (
    deptId: number,
    requiresFaceVerification: boolean,
  ) =>
    apiFetch<{department: CachedChannel}>(`/api/admin/departments/${deptId}`, {
      method: 'PATCH',
      body: JSON.stringify({requiresFaceVerification}),
    }),

  approveDepartment: (deptId: number) =>
    apiFetch<{ok: boolean; department: CachedChannel}>(`/api/admin/departments/${deptId}/approve`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  denyDepartment: (deptId: number) =>
    apiFetch<{ok: boolean}>(`/api/admin/departments/${deptId}/deny`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  deleteDepartment: (deptId: number) =>
    apiFetch<{ok: boolean; demotedCount?: number; demotedUserIds?: number[]}>(
      `/api/admin/departments/${deptId}`,
      {
        method: 'DELETE',
      },
    ),

  createUser: (body: {
    name: string;
    email: string;
    phone?: string;
    nationalId?: string;
    location?: string;
    password: string;
    passcode?: string;
    role: UserRole;
    departmentId?: number | null;
    permissions?: Partial<ManagerPermissions>;
  }) =>
    apiFetch<{user: UserProfile}>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateUserRole: (
    userId: number,
    body: {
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
    },
  ) =>
    apiFetch<{ok: boolean; user: UserProfile}>(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  deleteUser: (userId: number) =>
    apiFetch<{ok: boolean}>(`/api/admin/users/${userId}`, {
      method: 'DELETE',
    }),

  getAdminUserVerifications: (userId: number) =>
    apiFetch<AdminUserVerificationsData>(`/api/admin/users/${userId}/verifications`),

  updateAdminUserNationalId: (
    userId: number,
    body: {
      status?: 'verified' | 'pending_review' | 'rejected' | 'unverified';
      idKind?: 'national_id' | 'maisha_namba' | '';
      nationalIdNumber?: string;
      reviewNote?: string;
      revokePhotos?: boolean;
    },
  ) =>
    apiFetch<{ok: boolean}>(`/api/admin/users/${userId}/verifications/national-id`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  updateAdminUserNationalIdRecord: (
    userId: number,
    verificationId: number,
    body: {
      status?: NationalIdRecordStatus;
      reviewNote?: string;
      deletePhotos?: boolean;
      syncProfile?: boolean;
    },
  ) =>
    apiFetch<{ok: boolean; verification: NationalIdVerificationItem}>(
      `/api/admin/users/${userId}/verifications/national-id/${verificationId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    ),

  runAdminUserVerificationAction: (
    userId: number,
    action:
      | 'revoke_face_id'
      | 'delete_all_face_photos'
      | 'enable_face_2fa'
      | 'disable_face_2fa'
      | 'verify_email'
      | 'unverify_email'
      | 'enable_email_2fa'
      | 'disable_email_2fa'
      | 'remove_avatar',
  ) =>
    apiFetch<{ok: boolean}>(`/api/admin/users/${userId}/verifications/face`, {
      method: 'PATCH',
      body: JSON.stringify({action}),
    }),

  deleteAdminUserFaceReference: (userId: number, refId: number) =>
    apiFetch<{ok: boolean}>(
      `/api/admin/users/${userId}/verifications/face-references/${refId}`,
      {
        method: 'DELETE',
      },
    ),

  updateAdminUserFaceCheck: (
    userId: number,
    verificationId: number,
    body: {
      status?: FaceVerificationStatus;
      reviewNote?: string;
      deleteSnapshot?: boolean;
      removeRecord?: boolean;
    },
  ) =>
    apiFetch<{ok: boolean; deleted?: boolean}>(
      `/api/admin/users/${userId}/verifications/face-checks/${verificationId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    ),

  revokeAdminUserDevice: (userId: number, deviceId: number) =>
    apiFetch<{ok: boolean}>(`/api/admin/users/${userId}/devices/${deviceId}/revoke`, {
      method: 'POST',
    }),

  revokeAdminUserSession: (userId: number, sessionId: number) =>
    apiFetch<{ok: boolean}>(`/api/admin/users/${userId}/sessions/${sessionId}/revoke`, {
      method: 'POST',
    }),

  revokeAdminUserDataAccessGrant: (userId: number, grantId: number) =>
    apiFetch<{ok: boolean}>(`/api/admin/users/${userId}/data-access/${grantId}/revoke`, {
      method: 'POST',
    }),

  deleteMessage: (messageId: number) =>
    apiFetch<{ok: boolean}>(`/api/admin/messages/${messageId}`, {
      method: 'DELETE',
    }),

  lookupUser: (identifier: string) =>
    apiFetch<{user: LookupUserCandidate}>(
      `/api/users/lookup?identifier=${encodeURIComponent(identifier)}`,
    ),

  getTransferCandidates: (identifier?: string) =>
    apiFetch<{
      candidates?: LookupUserCandidate[];
      candidate?: LookupUserCandidate;
      otherManagersCount?: number;
    }>(
      `/api/auth/transfer-candidates${identifier ? `?identifier=${encodeURIComponent(identifier)}` : ''}`,
    ),

  deleteMyAccount: (body: {
    currentPassword: string;
    transferToUserId?: number;
    transferToIdentifier?: string;
  }) =>
    apiFetch<{ok: boolean; transferredTo?: string | null}>('/api/auth/account', {
      method: 'DELETE',
      body: JSON.stringify(body),
    }),

  getMyDataExportRequests: () =>
    apiFetch<{requests: DataExportRequestItem[]}>('/api/auth/data-export-requests'),

  getMyDepartmentDataAccess: () =>
    apiFetch<{grants: DepartmentDataAccessRequestItem[]}>('/api/auth/me/data-access'),

  revokeMyDepartmentDataAccess: (grantId: number) =>
    apiFetch<{ok: boolean; grant: DepartmentDataAccessRequestItem}>(
      `/api/auth/me/data-access/${grantId}/revoke`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    ),

  requestDataExport: (reason?: string) =>
    apiFetch<{request: DataExportRequestItem}>('/api/auth/data-export-requests', {
      method: 'POST',
      body: JSON.stringify({reason}),
    }),

  cancelDataExportRequest: (id: number) =>
    apiFetch<{ok: boolean}>(`/api/auth/data-export-requests/${id}`, {
      method: 'DELETE',
    }),

  exportMyPersonalData: (requestId?: number) =>
    apiFetch<Record<string, unknown>>(
      `/api/auth/my-data-export${typeof requestId === 'number' ? `?requestId=${requestId}` : ''}`,
    ),

  getComplianceAuditLogs: (limit = 80) =>
    apiFetch<{logs: ComplianceAuditItem[]}>(`/api/admin/compliance-audit?limit=${limit}`),

  getAdminConfig: () => apiFetch<AdminConfig>('/api/admin/config'),

  updateAdminConfig: (body: Partial<AdminConfig>) =>
    apiFetch<AdminConfig>('/api/admin/config', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  testAdminSmtpEmail: (recipientEmail?: string) =>
    apiFetch<{
      ok: boolean;
      smtpTested: boolean;
      smtpTestedAt: string;
      smtpTestedRecipient: string;
      emailSupported: boolean;
      signupEmailVerificationEnabled: boolean;
    }>('/api/admin/config/test-email', {
      method: 'POST',
      body: JSON.stringify({recipientEmail}),
    }),

  getAdminDatabaseStatus: () => apiFetch<DatabaseRuntimeStatus>('/api/admin/database'),

  runAdminDatabaseMigrations: () =>
    apiFetch<{
      ok: boolean;
      migrationRunResult: FullPostgresMigrationReport['migrationRunResult'];
      status: DatabaseRuntimeStatus;
    }>('/api/admin/database/run-migrations', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  testAdminDatabasePostgres: (body: {databaseUrl: string; sslMode?: PgSslMode}) =>
    apiFetch<PostgresProbeResult>('/api/admin/database/test', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  migrateAdminDatabaseToPostgres: (body: {
    databaseUrl: string;
    sslMode?: PgSslMode;
    autoCreateDatabase?: boolean;
    overwriteExisting?: boolean;
  }) =>
    apiFetch<{
      ok: boolean;
      report: FullPostgresMigrationReport;
      status: DatabaseRuntimeStatus;
    }>('/api/admin/database/migrate-postgres', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  backupAdminPostgresToSqlite: () =>
    apiFetch<{
      ok: boolean;
      report: {
        tablesBackedUp: DatabaseTableStats[];
        totalRowsCopied: number;
        durationMs: number;
      };
      status: DatabaseRuntimeStatus;
    }>('/api/admin/database/backup-to-sqlite', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  restoreAdminSqliteBackupToPostgres: () =>
    apiFetch<{
      ok: boolean;
      report: {
        tablesMigrated: DatabaseTableStats[];
        totalRowsCopied: number;
        durationMs: number;
        migrationRunResult: FullPostgresMigrationReport['migrationRunResult'];
      };
      status: DatabaseRuntimeStatus;
    }>('/api/admin/database/restore-from-sqlite', {
      method: 'POST',
      body: JSON.stringify({confirm: true}),
    }),

  getAdminAutoBackups: () => apiFetch<AutoDbBackupStatus>('/api/admin/database/auto-backups'),

  runAdminAutoBackup: () =>
    apiFetch<{
      ok: boolean;
      entry: BackupSnapshotEntry;
      status: AutoDbBackupStatus;
    }>('/api/admin/database/auto-backups/run', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  deleteAdminAutoBackup: (filename: string) =>
    apiFetch<{
      ok: boolean;
      status: AutoDbBackupStatus;
    }>(`/api/admin/database/auto-backups/${encodeURIComponent(filename)}`, {
      method: 'DELETE',
    }),

  downloadAdminAutoBackup: async (filename: string): Promise<void> => {
    const token = getAuthToken();
    const res = await fetch(
      resolveApiUrl(`/api/admin/database/auto-backups/${encodeURIComponent(filename)}/download`),
      {
        headers: token ? {Authorization: `Bearer ${token}`} : undefined,
      },
    );
    if (!res.ok) {
      let errMessage = 'Failed to download backup snapshot.';
      try {
        const data = (await res.json()) as {error?: string};
        if (data?.error) errMessage = data.error;
      } catch {
        // ignore JSON parse error
      }
      throw new Error(errMessage);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  },

  switchAdminDatabaseToSqlite: (options?: {syncFromPostgresFirst?: boolean}) =>
    apiFetch<{
      ok: boolean;
      syncedBeforeSwitch: boolean;
      syncedRows: number;
      status: DatabaseRuntimeStatus;
    }>('/api/admin/database/switch-sqlite', {
      method: 'POST',
      body: JSON.stringify({
        confirm: true,
        syncFromPostgresFirst: options?.syncFromPostgresFirst !== false,
      }),
    }),

  getAdminEnvironmentConfiguration: () =>
    apiFetch<EnvironmentStatusSnapshot>('/api/admin/database/environment'),

  applyAdminEnvironmentConfiguration: (body: {
    environmentText?: string;
    variables?: Record<string, string>;
    syncToDatabase?: boolean;
  }) =>
    apiFetch<EnvironmentApplyResult & {environmentStatus: EnvironmentStatusSnapshot}>(
      '/api/admin/database/environment/apply',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),

  testAdminEnvironmentSection: (body: {
    category: EnvironmentVariableCategory;
    variables?: Record<string, string>;
  }) =>
    apiFetch<EnvironmentSectionTestResult>('/api/admin/database/environment/test', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  syncAdminEnvironmentToDatabase: () =>
    apiFetch<{
      ok: boolean;
      syncedKeys: string[];
      updatedAt: string;
      environmentStatus: EnvironmentStatusSnapshot;
    }>('/api/admin/database/environment/sync-db', {
      method: 'POST',
    }),

  removeAdminEnvironmentVariable: (key: string) =>
    apiFetch<{
      ok: boolean;
      removed: boolean;
      storage: StorageRuntimeStatus;
      warning: string | null;
      environmentStatus: EnvironmentStatusSnapshot;
    }>(`/api/admin/database/environment/${encodeURIComponent(key)}`, {
      method: 'DELETE',
    }),

  clearAdminEnvironmentVariables: () =>
    apiFetch<{
      ok: boolean;
      removedCount: number;
      storage: StorageRuntimeStatus;
      warning: string | null;
      environmentStatus: EnvironmentStatusSnapshot;
    }>('/api/admin/database/environment', {
      method: 'DELETE',
    }),

  updateMessageMediaLimit: (maxMessageMediaMb: number) =>
    apiFetch<{maxMessageMediaMb: number}>('/api/admin/media-limit', {
      method: 'PATCH',
      body: JSON.stringify({maxMessageMediaMb}),
    }),

  getDepartmentManagers: (slug: string) =>
    apiFetch<{managers: DepartmentManagerItem[]}>(`/api/departments/${slug}/managers`),

  addDepartmentManager: (
    slug: string,
    body: {
      mode: 'existing' | 'new';
      identifier?: string;
      name?: string;
      email?: string;
      phone?: string;
      nationalId?: string;
      password?: string;
    },
  ) =>
    apiFetch<{user: UserProfile}>(`/api/departments/${slug}/managers`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  removeDepartmentManager: (slug: string, userId: number) =>
    apiFetch<{ok: boolean}>(`/api/departments/${slug}/managers/${userId}`, {
      method: 'DELETE',
    }),

  getPosterConfig: (target: string) =>
    apiFetch<{config: PosterSavedConfig | null}>(
      `/api/posters/config?target=${encodeURIComponent(target)}`,
    ),

  savePosterConfig: (body: {
    target: string;
    headline: string;
    briefInfo: string;
    placementSubtitle: string;
    showContactFooter: boolean;
  }) =>
    apiFetch<{config: PosterSavedConfig}>('/api/posters/config', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  resetPosterConfig: (target: string) =>
    apiFetch<{ok: boolean}>(`/api/posters/config?target=${encodeURIComponent(target)}`, {
      method: 'DELETE',
    }),

  broadcastAnnouncement: (body: {title: string; content: string; sendEmail: boolean}) =>
    apiFetch<{message: ChatMessage | null; pushSent: number; emailsQueued: number}>(
      '/api/admin/broadcast',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),

  createChatroom: (form: FormData) =>
    apiFetch<{chatroom: CustomChatroom}>('/api/admin/chatrooms', {
      method: 'POST',
      body: form,
    }),

  updateChatroom: (
    id: number,
    body:
      | FormData
      | {
          name?: string;
          shortCode?: string;
          description?: string;
          rules?: string;
          accentColor?: string;
          isPublic?: boolean;
          isBlocked?: boolean;
          removeLogo?: boolean;
        },
  ) =>
    apiFetch<{chatroom: CustomChatroom}>(`/api/admin/chatrooms/${id}`, {
      method: 'PATCH',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  deleteChatroom: (id: number) =>
    apiFetch<{ok: boolean}>(`/api/admin/chatrooms/${id}`, {
      method: 'DELETE',
    }),

  getChatroomMembers: (id: number) =>
    apiFetch<{members: RoomMemberItem[]}>(`/api/admin/chatrooms/${id}/members`),

  addChatroomMembers: (id: number, userIds: number[]) =>
    apiFetch<{ok: boolean; members: RoomMemberItem[]}>(`/api/admin/chatrooms/${id}/members`, {
      method: 'POST',
      body: JSON.stringify({userIds}),
    }),

  removeChatroomMember: (id: number, userId: number) =>
    apiFetch<{ok: boolean; members: RoomMemberItem[]}>(
      `/api/admin/chatrooms/${id}/members/${userId}`,
      {
        method: 'DELETE',
      },
    ),

  getEvents: () => apiFetch<{events: CentreEvent[]}>('/api/events'),

  toggleEventRsvp: (eventId: number) =>
    apiFetch<{ok: boolean; isRsvped: boolean; rsvpCount: number}>(`/api/events/${eventId}/rsvp`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getAdminEvents: () => apiFetch<{events: CentreEvent[]}>('/api/admin/events'),

  getEventSponsorOptions: () =>
    apiFetch<{sponsors: EventSponsorOption[]}>('/api/admin/events/sponsor-options'),

  createEvent: (form: FormData) =>
    apiFetch<{event: CentreEvent}>('/api/admin/events', {
      method: 'POST',
      body: form,
    }),

  updateEvent: (
    id: number,
    body:
      | FormData
      | {
          title?: string;
          summary?: string;
          category?: EventCategory;
          location?: string;
          eventDate?: string;
          startTime?: string;
          endTime?: string;
          isAllDay?: boolean;
          requirements?: string;
          accentColor?: string;
          capacity?: number | null;
          linkedChannelId?: number | null;
          isPublished?: boolean;
          isCancelled?: boolean;
          removeCoverImage?: boolean;
          sponsorIds?: number[];
        },
  ) =>
    apiFetch<{event: CentreEvent}>(`/api/admin/events/${id}`, {
      method: 'PATCH',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  deleteEvent: (id: number) =>
    apiFetch<{ok: boolean}>(`/api/admin/events/${id}`, {
      method: 'DELETE',
    }),

  uploadEventGalleryImages: (eventId: number, form: FormData) =>
    apiFetch<{images: EventGalleryImage[]; event: CentreEvent}>(
      `/api/admin/events/${eventId}/gallery`,
      {
        method: 'POST',
        body: form,
      },
    ),

  updateEventGalleryImage: (
    eventId: number,
    imageId: number,
    body: {caption?: string; position?: number},
  ) =>
    apiFetch<{image: EventGalleryImage}>(
      `/api/admin/events/${eventId}/gallery/${imageId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    ),

  reorderEventGalleryImages: (eventId: number, imageIds: number[]) =>
    apiFetch<{images: EventGalleryImage[]}>(
      `/api/admin/events/${eventId}/gallery/reorder`,
      {
        method: 'POST',
        body: JSON.stringify({imageIds}),
      },
    ),

  deleteEventGalleryImage: (eventId: number, imageId: number) =>
    apiFetch<{ok: boolean; deletedId: number; event: CentreEvent | null}>(
      `/api/admin/events/${eventId}/gallery/${imageId}`,
      {
        method: 'DELETE',
      },
    ),

  getAdminEventRsvps: (eventId: number) =>
    apiFetch<{event: CentreEvent; rsvps: EventRsvpAttendee[]}>(
      `/api/admin/events/${eventId}/rsvps`,
    ),

  addAdminEventRsvp: (
    eventId: number,
    body: {userId: number; notifyUser?: boolean},
  ) =>
    apiFetch<{ok: boolean; rsvpCount: number}>(`/api/admin/events/${eventId}/rsvps`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  revokeAdminEventRsvp: (
    eventId: number,
    userId: number,
    body?: {reason?: string; notifyUser?: boolean},
  ) =>
    apiFetch<{ok: boolean; rsvpCount: number}>(
      `/api/admin/events/${eventId}/rsvps/${userId}`,
      {
        method: 'DELETE',
        body: JSON.stringify(body || {}),
      },
    ),

  bulkRevokeAdminEventRsvps: (
    eventId: number,
    body: {userIds: number[]; reason?: string; notifyUsers?: boolean},
  ) =>
    apiFetch<{ok: boolean; revokedCount: number; rsvpCount: number}>(
      `/api/admin/events/${eventId}/rsvps/bulk-revoke`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),

  requestDepartmentCitizenDataAccess: (
    slug: string,
    citizenId: number,
    body: {scope: DataAccessScope; purpose?: DataAccessPurpose; reason: string},
  ) =>
    apiFetch<{
      ok: boolean;
      request: DepartmentDataAccessRequestItem;
    }>(`/api/channels/${slug}/inquiries/${citizenId}/data-access/request`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  revokeDepartmentCitizenDataAccess: (
    slug: string,
    citizenId: number,
    requestId: number,
  ) =>
    apiFetch<{ok: boolean; request: DepartmentDataAccessRequestItem}>(
      `/api/channels/${slug}/inquiries/${citizenId}/data-access/${requestId}/revoke`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    ),

  logInquiryPiiReveal: (slug: string, citizenId: number) =>
    apiFetch<{ok: boolean}>(`/api/channels/${slug}/inquiries/${citizenId}/pii-reveal`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  revokeAdminDepartmentDataAccess: (requestId: number) =>
    apiFetch<{ok: boolean; request: DepartmentDataAccessRequestItem}>(
      `/api/admin/department-data-access/${requestId}/revoke`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    ),

  getAdminAttention: () => apiFetch<AdminAttentionSummary>('/api/admin/attention'),

  ackAdminAttention: () =>
    apiFetch<{ok: boolean; ackAt: string}>('/api/admin/attention/ack', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  // Partners / Sponsors & Time-Aware Ads Engine
  getPublicPartners: () =>
    apiFetch<{partners: PublicPartnerCard[]}>('/api/public/partners'),

  getPublicPartnerDetail: (slug: string) =>
    apiFetch<PublicPartnerDetailResponse>(
      `/api/public/partners/${encodeURIComponent(slug)}`,
    ),

  serveChatroomAd: (options: {
    channel: string;
    placement: 'banner' | 'inline';
    excludeIds?: number[];
    excludeSponsorIds?: number[];
    strict?: boolean;
    device?: 'mobile' | 'desktop';
  }) => {
    const params = new URLSearchParams({
      channel: options.channel,
      placement: options.placement,
    });
    if (options.excludeIds && options.excludeIds.length > 0) {
      params.set('exclude', options.excludeIds.join(','));
    }
    if (options.excludeSponsorIds && options.excludeSponsorIds.length > 0) {
      params.set('excludeSponsors', options.excludeSponsorIds.join(','));
    }
    if (options.strict) {
      params.set('strict', '1');
    }
    if (options.device) {
      params.set('device', options.device);
    }
    return apiFetch<{ad: ServedSponsorAd | null; clock: EatClockInfo}>(
      `/api/ads/serve?${params.toString()}`,
    );
  },

  recordAdImpression: (campaignId: number) =>
    apiFetch<{ok: boolean}>(`/api/ads/${campaignId}/impression`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  recordAdClick: (campaignId: number) =>
    apiFetch<{ok: boolean; targetUrl: string}>(`/api/ads/${campaignId}/click`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  recordAdClickBeacon: (campaignId: number) => {
    const url = resolveApiUrl(`/api/ads/${campaignId}/click`);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob(['{}'], {type: 'application/json'});
        if (navigator.sendBeacon(url, blob)) return;
      }
    } catch {
      // Fall back to keepalive fetch
    }
    void fetch(url, {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: {'Content-Type': 'application/json'},
      body: '{}',
    }).catch(() => {
      // Ignore non-critical analytics failures
    });
  },

  getInquiryFeedback: (channelSlug: string) =>
    apiFetch<{feedback: InquiryFeedbackRecord | null}>(
      `/api/channels/${encodeURIComponent(channelSlug)}/inquiry-feedback`,
    ),

  submitInquiryFeedback: (
    channelSlug: string,
    body: {rating: 'helpful' | 'needs_help'; comment?: string},
  ) =>
    apiFetch<{ok: boolean; feedback: InquiryFeedbackRecord}>(
      `/api/channels/${encodeURIComponent(channelSlug)}/inquiry-feedback`,
      {
        method: 'PUT',
        body: JSON.stringify(body),
      },
    ),

  getAdminInquiryFeedbackSummary: () =>
    apiFetch<AdminInquiryFeedbackSummary>('/api/admin/inquiry-feedback/summary'),

  getAdminSponsors: () =>
    apiFetch<AdminSponsorsOverviewResponse>('/api/admin/sponsors'),

  createAdminSponsor: (form: FormData) =>
    apiFetch<{sponsor: SponsorRecord}>('/api/admin/sponsors', {
      method: 'POST',
      body: form,
    }),

  updateAdminSponsor: (id: number, body: FormData | Record<string, unknown>) =>
    apiFetch<{sponsor: SponsorRecord}>(`/api/admin/sponsors/${id}`, {
      method: 'PATCH',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  deleteAdminSponsor: (id: number) =>
    apiFetch<{ok: boolean}>(`/api/admin/sponsors/${id}`, {
      method: 'DELETE',
    }),

  createAdminAdCampaign: (sponsorId: number, body: FormData | Record<string, unknown>) =>
    apiFetch<{campaign: SponsorAdCampaignRecord}>(`/api/admin/sponsors/${sponsorId}/campaigns`, {
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  updateAdminAdCampaign: (campaignId: number, body: FormData | Record<string, unknown>) =>
    apiFetch<{campaign: SponsorAdCampaignRecord}>(`/api/admin/ad-campaigns/${campaignId}`, {
      method: 'PATCH',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  deleteAdminAdCampaign: (campaignId: number) =>
    apiFetch<{ok: boolean}>(`/api/admin/ad-campaigns/${campaignId}`, {
      method: 'DELETE',
    }),

  previewAdminAds: (options: {
    channel?: string;
    placement: 'banner' | 'inline';
    date?: string;
    time?: string;
    day?: number;
    audience?: 'guest' | 'citizen' | 'staff';
    verifiedId?: boolean;
    county?: string;
    device?: 'mobile' | 'desktop';
    eventId?: number | null;
  }) => {
    const params = new URLSearchParams({placement: options.placement});
    if (options.channel) params.set('channel', options.channel);
    if (options.date) params.set('date', options.date);
    if (options.time) params.set('time', options.time);
    if (typeof options.day === 'number') params.set('day', String(options.day));
    if (options.audience) params.set('audience', options.audience);
    if (typeof options.verifiedId === 'boolean') params.set('verifiedId', String(options.verifiedId));
    if (options.county) params.set('county', options.county);
    if (options.device) params.set('device', options.device);
    if (typeof options.eventId === 'number' && options.eventId > 0) {
      params.set('eventId', String(options.eventId));
    }
    return apiFetch<AdminAdPreviewResponse>(`/api/admin/ads/preview?${params.toString()}`);
  },

  getSponsorManagerCandidates: (query?: string) => {
    const params = new URLSearchParams();
    if (query?.trim()) params.set('q', query.trim());
    const qs = params.toString();
    return apiFetch<{users: SponsorManagerCandidate[]}>(
      `/api/admin/sponsor-manager-candidates${qs ? `?${qs}` : ''}`,
    );
  },

  getSponsorManagers: (sponsorId: number) =>
    apiFetch<{managers: SponsorManagerRecord[]}>(`/api/admin/sponsors/${sponsorId}/managers`),

  assignSponsorManager: (sponsorId: number, userId: number) =>
    apiFetch<{manager: SponsorManagerRecord; alreadyAssigned?: boolean}>(
      `/api/admin/sponsors/${sponsorId}/managers`,
      {
        method: 'POST',
        body: JSON.stringify({userId}),
      },
    ),

  removeSponsorManager: (sponsorId: number, userId: number) =>
    apiFetch<{ok: boolean}>(`/api/admin/sponsors/${sponsorId}/managers/${userId}`, {
      method: 'DELETE',
    }),

  getUserManagedSponsors: (userId: number) =>
    apiFetch<{
      assignedSponsors: UserAssignedSponsorItem[];
      allSponsors: Array<{
        id: number;
        name: string;
        slug: string;
        category: SponsorCategory;
        tier: SponsorTier;
        logoUrl: string | null;
        isActive: boolean;
      }>;
    }>(`/api/admin/users/${userId}/sponsors`),

  getMyPartnerOverview: () =>
    apiFetch<PartnerPortalResponse>('/api/partner/me'),

  updatePartnerSponsor: (sponsorId: number, body: FormData | Record<string, unknown>) =>
    apiFetch<{sponsor: SponsorRecord}>(`/api/partner/sponsors/${sponsorId}`, {
      method: 'PATCH',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  createPartnerCampaign: (sponsorId: number, body: FormData | Record<string, unknown>) =>
    apiFetch<{campaign: SponsorAdCampaignRecord}>(`/api/partner/sponsors/${sponsorId}/campaigns`, {
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  updatePartnerCampaign: (campaignId: number, body: FormData | Record<string, unknown>) =>
    apiFetch<{campaign: SponsorAdCampaignRecord}>(`/api/partner/campaigns/${campaignId}`, {
      method: 'PATCH',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  deletePartnerCampaign: (campaignId: number) =>
    apiFetch<{ok: boolean}>(`/api/partner/campaigns/${campaignId}`, {
      method: 'DELETE',
    }),
};

export type SponsorCategory =
  | 'Restaurant & Food'
  | 'Banking & Finance'
  | 'Telecom'
  | 'Health & Pharmacy'
  | 'Transport & Mobility'
  | 'Education'
  | 'Retail'
  | 'Civic Partner'
  | 'Other';

export type SponsorTier = 'platinum' | 'gold' | 'silver' | 'community';
export type AdPlacement = 'banner' | 'inline' | 'both';
export type AdDaypart =
  | 'all_day'
  | 'breakfast'
  | 'lunch'
  | 'afternoon'
  | 'evening'
  | 'night'
  | 'custom';

export type AdDateMode =
  | 'any'
  | 'weekdays_only'
  | 'weekends_only'
  | 'holidays_only'
  | 'non_holidays_only'
  | 'specific_dates';

export type AdAudienceSegment =
  | 'guest'
  | 'citizen'
  | 'staff'
  | 'verified_id'
  | 'unverified_id'
  | 'mobile'
  | 'desktop';

export type AdEventMode = 'any' | 'during_event' | 'event_partner_only' | 'specific_events';

export type AdContextTag = 'custom' | 'holiday' | 'event' | 'moment' | 'daypart' | 'audience' | 'general';

export interface KenyanHolidayItem {
  key: string;
  name: string;
  shortLabel: string;
  date: string;
  actualDate: string;
  isObserved: boolean;
  category: 'national' | 'religious';
  daysUntil?: number;
}

export interface KenyanHolidayCatalogItem {
  key: string;
  name: string;
  shortLabel: string;
  category: 'national' | 'religious';
  approxNote?: string;
}

export interface KenyanCalendarContextInfo {
  date: string;
  dayOfWeek: number;
  month: number;
  dayOfMonth: number;
  isPublicHoliday: boolean;
  holiday: KenyanHolidayItem | null;
  isHolidayEve: boolean;
  upcomingHoliday: KenyanHolidayItem | null;
  isWeekend: boolean;
  isBusinessHours: boolean;
  dayType: 'public_holiday' | 'weekend' | 'weekday';
  moments: string[];
  momentLabels: string[];
  summaryLabel: string;
}

export interface EatClockInfo {
  date: string;
  dayOfWeek: number;
  minuteOfDay: number;
  timeLabel: string;
  activeDaypart: Exclude<AdDaypart, 'all_day' | 'custom'> | 'all_day';
  activeDaypartLabel: string;
  calendar?: KenyanCalendarContextInfo;
}

export interface PublicPartnerCard {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  category: SponsorCategory;
  tier: SponsorTier;
  logoUrl: string | null;
  accentColor: string;
  location: string;
  county: string;
}

export interface SponsorRecord {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  category: SponsorCategory;
  tier: SponsorTier;
  logoUrl: string | null;
  bannerImageUrl: string | null;
  websiteUrl: string;
  contactPhone: string;
  contactEmail: string;
  location: string;
  county: string;
  accentColor: string;
  showOnCentrePage: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  campaignCount?: number;
  activeCampaignCount?: number;
  impressions?: number;
  clicks?: number;
  managerCount?: number;
}

export interface PartnerPromotionItem {
  id: number;
  title: string;
  headline: string;
  body: string;
  ctaLabel: string;
  targetUrl: string;
  imageUrl: string | null;
  daypart: AdDaypart;
  windowLabel: string;
  windowBadge: string;
  isLiveRightNow: boolean;
}

export interface PublicPartnerDetailResponse {
  partner: SponsorRecord;
  promotions: PartnerPromotionItem[];
  otherPartners: Array<{
    id: number;
    slug: string;
    name: string;
    category: SponsorCategory;
    tier: SponsorTier;
    logoUrl: string | null;
    accentColor: string;
  }>;
  clock: EatClockInfo;
}

export interface ServedSponsorAd {
  campaignId: number;
  sponsorId: number;
  sponsorSlug: string;
  sponsorName: string;
  sponsorLogoUrl: string | null;
  sponsorCategory: SponsorCategory;
  sponsorTier: SponsorTier;
  accentColor: string;
  headline: string;
  body: string;
  ctaLabel: string;
  targetUrl: string;
  partnerPageUrl: string;
  imageUrl: string | null;
  placement: 'banner' | 'inline';
  daypart: AdDaypart;
  windowLabel: string;
  windowBadge: string;
  contextBadge?: string;
  contextTag?: AdContextTag;
  eventTitle?: string | null;
  holidayName?: string | null;
}

export interface SponsorAdCampaignRecord {
  id: number;
  sponsorId: number;
  title: string;
  headline: string;
  body: string;
  ctaLabel: string;
  targetUrl: string;
  imageUrl: string | null;
  placement: AdPlacement;
  daypart: AdDaypart;
  startMinute: number | null;
  endMinute: number | null;
  startTime: string | null;
  endTime: string | null;
  windowLabel: string;
  windowBadge: string;
  daysOfWeek: number[];
  targetChannelSlugs: string[];
  priority: number;
  startDate: string | null;
  endDate: string | null;
  dateMode: AdDateMode;
  targetHolidayKeys: string[];
  targetMoments: string[];
  includeHolidayEve: boolean;
  specificDates: string[];
  targetAudiences: AdAudienceSegment[];
  targetCounties: string[];
  targetRoomTypes: Array<'general' | 'department' | 'custom'>;
  targetEventMode: AdEventMode;
  targetEventIds: number[];
  targetEventCategories: string[];
  boostWhenEventPartner: boolean;
  rotationWeight: number;
  dailyImpressionCap: number | null;
  contextNote: string;
  todayImpressions?: number;
  isActive: boolean;
  impressions: number;
  clicks: number;
  ctr: number;
  createdAt: string;
  updatedAt: string;
  sponsorName?: string;
  sponsorSlug?: string;
  sponsorLogoUrl?: string | null;
  sponsorTier?: SponsorTier;
  isLiveNow?: boolean;
}

export interface AdminSponsorsOverviewResponse {
  sponsors: SponsorRecord[];
  campaigns: SponsorAdCampaignRecord[];
  rooms: Array<{
    id: number;
    slug: string;
    name: string;
    isGeneral: boolean;
    roomType: string;
  }>;
  events: Array<{
    id: number;
    title: string;
    category: string;
    eventDate: string;
    isPublished: boolean;
  }>;
  activeEvents: Array<{
    id: number;
    title: string;
    category: string;
    eventDate: string;
    daysUntil: number;
    sponsorIds: number[];
  }>;
  upcomingHolidays: KenyanHolidayItem[];
  holidayCatalog: KenyanHolidayCatalogItem[];
  momentLabels: Record<string, {label: string; shortLabel: string; hint: string}>;
  audienceOptions: Record<AdAudienceSegment, {label: string; group: 'account' | 'verification' | 'device'}>;
  eventCategories: string[];
  summary: {
    activeSponsors: number;
    totalSponsors: number;
    activeCampaigns: number;
    totalCampaigns: number;
    totalImpressions: number;
    totalClicks: number;
    ctr: number;
  };
  clock: EatClockInfo;
  daypartPresets: Record<
    Exclude<AdDaypart, 'custom'>,
    {label: string; shortLabel: string; startMinute: number; endMinute: number; hoursLabel: string}
  >;
}

export interface AdminAdPreviewCandidate {
  campaignId: number;
  title: string;
  headline: string;
  sponsorName: string;
  sponsorSlug: string;
  sponsorLogoUrl: string | null;
  sponsorTier: SponsorTier;
  daypart: AdDaypart;
  placement: AdPlacement;
  windowLabel: string;
  windowBadge: string;
  contextBadge?: string;
  contextTag?: AdContextTag;
  eventTitle?: string | null;
  holidayName?: string | null;
  eligible: boolean;
  reason: string | null;
  score: number;
  reasons: string[];
  targetUrl: string;
}

export interface AdminAdPreviewResponse {
  clock: EatClockInfo;
  placement: 'banner' | 'inline';
  channelSlug: string;
  audience?: {
    isAuthenticated: boolean;
    role: 'guest' | 'citizen' | 'staff';
    isVerifiedId: boolean;
    countyHint: string;
    device: 'mobile' | 'desktop' | 'unknown';
  };
  activeEvents?: Array<{
    id: number;
    title: string;
    category: string;
    eventDate: string;
    daysUntil: number;
    sponsorIds: number[];
  }>;
  winner: AdminAdPreviewCandidate | null;
  candidates: AdminAdPreviewCandidate[];
}

export interface InquiryFeedbackRecord {
  rating: 'helpful' | 'needs_help';
  comment: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminInquiryFeedbackSummary {
  helpfulCount: number;
  needsHelpCount: number;
  totalCount: number;
  satisfactionRate: number | null;
  recent: Array<{
    id: number;
    departmentName: string;
    rating: 'helpful' | 'needs_help';
    comment: string;
    createdAt: string;
  }>;
}

export interface SponsorManagerCandidate {
  id: number;
  name: string;
  email: string;
  role: string;
  avatarColor: string;
  avatarUrl: string | null;
}

export interface SponsorManagerRecord extends SponsorManagerCandidate {
  sponsorId: number;
  userId: number;
  createdAt: string;
  isBlocked: boolean;
}

export interface UserAssignedSponsorItem {
  id: number;
  sponsorId: number;
  createdAt: string;
  name: string;
  slug: string;
  category: SponsorCategory;
  tier: SponsorTier;
  logoUrl: string | null;
  isActive: boolean;
}

export interface PartnerPortalSponsor extends SponsorRecord {
  campaignCount: number;
  activeCampaignCount: number;
  impressions: number;
  clicks: number;
  ctr: number;
  campaigns: SponsorAdCampaignRecord[];
}

export interface PartnerPortalResponse {
  isPartnerManager: boolean;
  canManageAllSponsors: boolean;
  sponsors: PartnerPortalSponsor[];
  rooms: Array<{
    id: number;
    slug: string;
    name: string;
    isGeneral: boolean;
    roomType: string;
  }>;
  events: Array<{
    id: number;
    title: string;
    category: string;
    eventDate: string;
    isPublished: boolean;
  }>;
  clock: EatClockInfo;
  daypartPresets: Record<
    Exclude<AdDaypart, 'custom'>,
    {label: string; shortLabel: string; startMinute: number; endMinute: number}
  >;
}
