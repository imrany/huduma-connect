import {customType, index, integer, sqliteTable, text, uniqueIndex} from 'drizzle-orm/sqlite-core';
import {decryptText, encryptText} from '../../server/crypto.ts';

const encryptedText = customType<{data: string; driverData: string}>({
  dataType() {
    return 'text';
  },
  toDriver(value) {
    if (value === null || value === undefined) return value as unknown as string;
    return encryptText(value);
  },
  fromDriver(value) {
    if (typeof value !== 'string') return value as unknown as string;
    return decryptText(value);
  },
});

export type UserRole = 'citizen' | 'department' | 'admin' | 'manager';
export type AttachmentKind = 'image' | 'video' | 'audio' | 'document';
export type InquiryStatus = 'open' | 'resolved';
export type InquiryFeedbackRating = 'helpful' | 'needs_help';
export type RoomType = 'general' | 'department' | 'custom';
export type EventCategory =
  | 'Service Clinic'
  | 'Outreach'
  | 'Town Hall'
  | 'Mobile Desk'
  | 'Announcement';
export type PhoneChangeStatus = 'pending' | 'approved' | 'rejected';
export type DataExportRequestStatus = 'pending' | 'approved' | 'rejected' | 'downloaded';
export type DataAccessScope = 'national_id' | 'face' | 'contact' | 'all';
export type DataAccessPurpose =
  | 'verify_identity'
  | 'process_application'
  | 'service_record'
  | 'other';
export type DepartmentDataAccessStatus = 'approved' | 'denied' | 'revoked';
export type DepartmentDataAccessDecisionMode = 'auto_approved' | 'auto_denied';
export type InquiryPriority = 'low' | 'normal' | 'high' | 'urgent';
export type InquiryQueueLane =
  | 'intake'
  | 'triage'
  | 'processing'
  | 'ready_collection'
  | 'escalated';
export type TicketStatus =
  | 'open'
  | 'in_progress'
  | 'waiting_citizen'
  | 'escalated'
  | 'resolved';
export type DepartmentTaskPriority = 'low' | 'normal' | 'high' | 'urgent';
export type DepartmentTaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done';
export type FaceVerificationPurpose =
  | 'self_check'
  | 'inquiry_check'
  | 'inquiry_verification'
  | 'phone_change'
  | 'passcode_setup'
  | 'account_recovery'
  | 'face_login'
  | 'face_2fa_login'
  | 'dept_setup_2fa'
  | 'account_unlock'
  | 'device_link';
export type EmailOtpPurpose = 'signup_verify' | 'login_email_2fa' | 'dept_link_email_2fa';
export type FaceVerificationStatus =
  | 'pending'
  | 'verified'
  | 'mismatch'
  | 'review_required'
  | 'declined';
export type FaceVerificationMethod = 'local_biometric' | 'manual_review' | 'device_capture';
export type FaceReferenceAngleKey = 'front' | 'left' | 'right' | 'up' | 'down' | 'alt_light';
export type NationalIdKind = 'national_id' | 'maisha_namba';
export type LocationSource = 'self_declared' | 'gps';
export type NationalIdStatus = 'unverified' | 'pending_review' | 'verified' | 'rejected';
export type NationalIdVerificationRecordStatus = 'pending_review' | 'verified' | 'rejected' | 'cancelled';
export type NationalIdDecisionMode =
  | 'auto_verified'
  | 'auto_rejected'
  | 'auto_queued'
  | 'admin_approved'
  | 'admin_rejected'
  | 'cancelled';
export type NationalIdVerifiedMethod = 'auto_biometric' | 'admin_review';
export type NationalIdPhotoDeletionReason =
  | 'auto_resolved'
  | 'review_completed'
  | 'cancelled'
  | 'retention_expired'
  | 'account_deleted';
export type ComplianceAuditCategory =
  | 'consent'
  | 'identity_access'
  | 'data_export'
  | 'erasure'
  | 'security'
  | 'governance';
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

export const departments = sqliteTable('departments', {
  id: integer('id').primaryKey({autoIncrement: true}),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  shortCode: text('short_code').notNull(),
  description: encryptedText('description').notNull(),
  rules: encryptedText('rules').notNull().default(''),
  companyEmail: encryptedText('company_email'),
  companyPhone: encryptedText('company_phone'),
  registrationNumber: encryptedText('registration_number'),
  officeLocation: encryptedText('office_location'),
  counterNumber: text('counter_number').notNull().default(''),
  floorWing: text('floor_wing').notNull().default(''),
  serviceHours: text('service_hours').notNull().default(''),
  servicesOffered: encryptedText('services_offered').notNull().default(''),
  logoUrl: text('logo_url'),
  iconName: text('icon_name').notNull().default('building'),
  accentColor: text('accent_color').notNull().default('#059669'),
  roomType: text('room_type').$type<RoomType>().notNull().default('department'),
  createdById: integer('created_by_id'),
  isGeneral: integer('is_general', {mode: 'boolean'}).notNull().default(false),
  isPublic: integer('is_public', {mode: 'boolean'}).notNull().default(true),
  isApproved: integer('is_approved', {mode: 'boolean'}).notNull().default(true),
  isBlocked: integer('is_blocked', {mode: 'boolean'}).notNull().default(false),
  requiresFaceVerification: integer('requires_face_verification', {mode: 'boolean'}).notNull().default(false),
  createdAt: text('created_at').notNull(),
});

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({autoIncrement: true}),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  phone: text('phone').notNull().default(''),
  nationalId: text('national_id').notNull().default(''),
  nationalIdStatus: text('national_id_status').$type<NationalIdStatus>().notNull().default('unverified'),
  nationalIdKind: text('national_id_kind').$type<NationalIdKind | ''>().notNull().default(''),
  nationalIdVerifiedAt: text('national_id_verified_at'),
  nationalIdVerifiedMethod: text('national_id_verified_method').$type<NationalIdVerifiedMethod>(),
  nationalIdCardUrl: text('national_id_card_url'),
  location: encryptedText('location').notNull().default(''),
  locationSource: text('location_source').$type<LocationSource>().notNull().default('self_declared'),
  recoveryEmail: text('recovery_email').notNull().default(''),
  passwordHash: text('password_hash').notNull(),
  passcodeHash: text('passcode_hash'),
  role: text('role').$type<UserRole>().notNull().default('citizen'),
  departmentId: integer('department_id').references(() => departments.id, {
    onDelete: 'set null',
  }),
  pendingRestoreRole: text('pending_restore_role').$type<UserRole>(),
  permissions: text('permissions').notNull().default('{}'),
  avatarColor: text('avatar_color').notNull().default('#059669'),
  avatarUrl: text('avatar_url'),
  faceReferenceUrl: text('face_reference_url'),
  faceCapturedAt: text('face_captured_at'),
  face2faEnabled: integer('face_2fa_enabled', {mode: 'boolean'}).notNull().default(false),
  emailVerified: integer('email_verified', {mode: 'boolean'}).notNull().default(false),
  email2faEnabled: integer('email_2fa_enabled', {mode: 'boolean'}).notNull().default(false),
  emailNotifications: integer('email_notifications', {mode: 'boolean'})
    .notNull()
    .default(true),
  pushNotifications: integer('push_notifications', {mode: 'boolean'})
    .notNull()
    .default(true),
  isBlocked: integer('is_blocked', {mode: 'boolean'}).notNull().default(false),
  failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
  lockedUntil: text('locked_until'),
  lockReason: text('lock_reason').notNull().default(''),
  termsAcceptedAt: text('terms_accepted_at'),
  privacyAcceptedAt: text('privacy_accepted_at'),
  biometricConsentAt: text('biometric_consent_at'),
  consentVersion: text('consent_version').notNull().default(''),
  createdAt: text('created_at').notNull(),
});

export const messages = sqliteTable(
  'messages',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    channelId: integer('channel_id')
      .notNull()
      .references(() => departments.id, {onDelete: 'cascade'}),
    senderId: integer('sender_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    recipientId: integer('recipient_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    citizenId: integer('citizen_id').references(() => users.id, {
      onDelete: 'cascade',
    }),
    replyToMessageId: integer('reply_to_message_id'),
    sendAsDepartment: integer('send_as_department', {mode: 'boolean'}).notNull().default(false),
    content: encryptedText('content').notNull().default(''),
    attachmentUrl: text('attachment_url'),
    attachmentName: encryptedText('attachment_name'),
    attachmentType: text('attachment_type').$type<AttachmentKind>(),
    attachmentSize: integer('attachment_size'),
    clientTempId: text('client_temp_id'),
    status: text('status').$type<InquiryStatus>().notNull().default('open'),
    isPinned: integer('is_pinned', {mode: 'boolean'}).notNull().default(false),
    pinnedAt: text('pinned_at'),
    pinnedById: integer('pinned_by_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: text('created_at').notNull(),
    editedAt: text('edited_at'),
  },
  (table) => [
    uniqueIndex('messages_sender_temp_idx').on(table.senderId, table.clientTempId),
  ],
);

export const mediaAssets = sqliteTable('media_assets', {
  id: integer('id').primaryKey({autoIncrement: true}),
  messageId: integer('message_id')
    .notNull()
    .references(() => messages.id, {onDelete: 'cascade'}),
  channelId: integer('channel_id')
    .notNull()
    .references(() => departments.id, {onDelete: 'cascade'}),
  senderId: integer('sender_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  recipientId: integer('recipient_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  citizenId: integer('citizen_id').references(() => users.id, {
    onDelete: 'cascade',
  }),
  mediaKind: text('media_kind').$type<AttachmentKind>().notNull(),
  storageFilename: text('storage_filename').notNull(),
  originalName: encryptedText('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  createdAt: text('created_at').notNull(),
});

export const reactions = sqliteTable(
  'reactions',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    messageId: integer('message_id')
      .notNull()
      .references(() => messages.id, {onDelete: 'cascade'}),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    emoji: text('emoji').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('reactions_unique_idx').on(
      table.messageId,
      table.userId,
      table.emoji,
    ),
  ],
);

export const pushSubscriptions = sqliteTable('push_subscriptions', {
  id: integer('id').primaryKey({autoIncrement: true}),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: encryptedText('p256dh').notNull(),
  auth: encryptedText('auth').notNull(),
  createdAt: text('created_at').notNull(),
});

export const emailLogs = sqliteTable('email_logs', {
  id: integer('id').primaryKey({autoIncrement: true}),
  recipientEmail: text('recipient_email').notNull(),
  subject: encryptedText('subject').notNull(),
  bodyPreview: encryptedText('body_preview').notNull(),
  status: text('status').notNull(),
  previewUrl: text('preview_url'),
  createdAt: text('created_at').notNull(),
});

export const appConfig = sqliteTable('app_config', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const recoveryCodes = sqliteTable('recovery_codes', {
  id: integer('id').primaryKey({autoIncrement: true}),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  codeHash: text('code_hash').notNull(),
  usedAt: text('used_at'),
  createdAt: text('created_at').notNull(),
});

export const passwordResetTokens = sqliteTable('password_reset_tokens', {
  id: integer('id').primaryKey({autoIncrement: true}),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: text('expires_at').notNull(),
  usedAt: text('used_at'),
  createdAt: text('created_at').notNull(),
});

export const emailOtpChallenges = sqliteTable('email_otp_challenges', {
  id: integer('id').primaryKey({autoIncrement: true}),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  purpose: text('purpose').$type<EmailOtpPurpose>().notNull(),
  challengeTokenHash: text('challenge_token_hash').notNull().unique(),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(5),
  expiresAt: text('expires_at').notNull(),
  usedAt: text('used_at'),
  createdAt: text('created_at').notNull(),
});

export const userDepartments = sqliteTable(
  'user_departments',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    departmentId: integer('department_id')
      .notNull()
      .references(() => departments.id, {onDelete: 'cascade'}),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('user_departments_unique_idx').on(table.userId, table.departmentId),
  ],
);

export const userSessions = sqliteTable('user_sessions', {
  id: integer('id').primaryKey({autoIncrement: true}),
  tokenHash: text('token_hash').notNull().unique(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  deviceId: text('device_id').notNull().default(''),
  deviceName: text('device_name').notNull().default('Web browser'),
  browser: text('browser').notNull().default(''),
  os: text('os').notNull().default(''),
  ipAddress: text('ip_address').notNull().default(''),
  lastActiveAt: text('last_active_at'),
  revokedReason: text('revoked_reason').notNull().default(''),
  expiresAt: integer('expires_at').notNull(),
  revokedAt: text('revoked_at'),
  createdAt: text('created_at').notNull(),
});

export const userDevices = sqliteTable(
  'user_devices',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    deviceId: text('device_id').notNull(),
    deviceName: text('device_name').notNull(),
    browser: text('browser').notNull().default(''),
    os: text('os').notNull().default(''),
    ipAddress: text('ip_address').notNull().default(''),
    verifiedVia: text('verified_via').notNull().default('initial_login'),
    firstSeenAt: text('first_seen_at').notNull(),
    lastSeenAt: text('last_seen_at').notNull(),
    lastVerifiedAt: text('last_verified_at'),
    revokedAt: text('revoked_at'),
  },
  (table) => [uniqueIndex('user_devices_user_device_idx').on(table.userId, table.deviceId)],
);

export const phoneChangeRequests = sqliteTable('phone_change_requests', {
  id: integer('id').primaryKey({autoIncrement: true}),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  currentPhone: text('current_phone').notNull(),
  newPhone: text('new_phone').notNull(),
  reason: encryptedText('reason').notNull().default(''),
  status: text('status').$type<PhoneChangeStatus>().notNull().default('pending'),
  reviewedById: integer('reviewed_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  reviewNote: encryptedText('review_note').notNull().default(''),
  faceVerificationId: integer('face_verification_id'),
  createdAt: text('created_at').notNull(),
  reviewedAt: text('reviewed_at'),
});

export const roomMembers = sqliteTable(
  'room_members',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    channelId: integer('channel_id')
      .notNull()
      .references(() => departments.id, {onDelete: 'cascade'}),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    addedById: integer('added_by_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('room_members_unique_idx').on(table.channelId, table.userId),
  ],
);

export const centreEvents = sqliteTable('centre_events', {
  id: integer('id').primaryKey({autoIncrement: true}),
  title: encryptedText('title').notNull(),
  summary: encryptedText('summary').notNull().default(''),
  category: text('category').$type<EventCategory>().notNull().default('Service Clinic'),
  location: encryptedText('location').notNull().default(''),
  eventDate: text('event_date').notNull(),
  startTime: text('start_time').notNull().default(''),
  endTime: text('end_time').notNull().default(''),
  isAllDay: integer('is_all_day', {mode: 'boolean'}).notNull().default(false),
  requirements: encryptedText('requirements').notNull().default(''),
  coverImageUrl: text('cover_image_url'),
  accentColor: text('accent_color').notNull().default('#DC2626'),
  capacity: integer('capacity'),
  linkedChannelId: integer('linked_channel_id').references(() => departments.id, {
    onDelete: 'set null',
  }),
  isCancelled: integer('is_cancelled', {mode: 'boolean'}).notNull().default(false),
  isPublished: integer('is_published', {mode: 'boolean'}).notNull().default(true),
  createdById: integer('created_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const eventRsvps = sqliteTable(
  'event_rsvps',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    eventId: integer('event_id')
      .notNull()
      .references(() => centreEvents.id, {onDelete: 'cascade'}),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    createdAt: text('created_at').notNull(),
    reminder3hSentAt: text('reminder_3h_sent_at'),
    reminder3hForStart: text('reminder_3h_for_start'),
  },
  (table) => [
    uniqueIndex('event_rsvps_unique_idx').on(table.eventId, table.userId),
  ],
);

export const eventImages = sqliteTable(
  'event_images',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    eventId: integer('event_id')
      .notNull()
      .references(() => centreEvents.id, {onDelete: 'cascade'}),
    filename: text('filename').notNull(),
    thumbFilename: text('thumb_filename').notNull(),
    originalName: text('original_name').notNull().default(''),
    caption: text('caption').notNull().default(''),
    width: integer('width').notNull().default(0),
    height: integer('height').notNull().default(0),
    sizeBytes: integer('size_bytes').notNull().default(0),
    thumbSizeBytes: integer('thumb_size_bytes').notNull().default(0),
    position: integer('position').notNull().default(0),
    uploadedById: integer('uploaded_by_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('event_images_event_pos_idx').on(table.eventId, table.position, table.id),
  ],
);

export const inquiryTickets = sqliteTable(
  'inquiry_tickets',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    channelId: integer('channel_id')
      .notNull()
      .references(() => departments.id, {onDelete: 'cascade'}),
    citizenId: integer('citizen_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    status: text('status').$type<TicketStatus>().notNull().default('open'),
    priority: text('priority').$type<InquiryPriority>().notNull().default('normal'),
    queueLane: text('queue_lane').$type<InquiryQueueLane>().notNull().default('intake'),
    priorityOrder: integer('priority_order').notNull().default(0),
    assignedOfficerId: integer('assigned_officer_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    assignedById: integer('assigned_by_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    assignedAt: text('assigned_at'),
    escalatedToChannelId: integer('escalated_to_channel_id').references(() => departments.id, {
      onDelete: 'set null',
    }),
    escalationNote: encryptedText('escalation_note').notNull().default(''),
    internalNotes: encryptedText('internal_notes').notNull().default(''),
    updatedById: integer('updated_by_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    resolvedAt: text('resolved_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('inquiry_tickets_channel_citizen_idx').on(table.channelId, table.citizenId),
  ],
);

export const departmentTasks = sqliteTable('department_tasks', {
  id: integer('id').primaryKey({autoIncrement: true}),
  departmentId: integer('department_id')
    .notNull()
    .references(() => departments.id, {onDelete: 'cascade'}),
  channelId: integer('channel_id')
    .notNull()
    .references(() => departments.id, {onDelete: 'cascade'}),
  citizenId: integer('citizen_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  title: encryptedText('title').notNull(),
  description: encryptedText('description').notNull().default(''),
  priority: text('priority').$type<DepartmentTaskPriority>().notNull().default('normal'),
  status: text('status').$type<DepartmentTaskStatus>().notNull().default('todo'),
  assigneeId: integer('assignee_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  assigneeIds: text('assignee_ids').notNull().default('[]'),
  createdById: integer('created_by_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  dueDate: text('due_date'),
  completedAt: text('completed_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const faceVerifications = sqliteTable('face_verifications', {
  id: integer('id').primaryKey({autoIncrement: true}),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  channelId: integer('channel_id').references(() => departments.id, {
    onDelete: 'set null',
  }),
  requestedById: integer('requested_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  purpose: text('purpose').$type<FaceVerificationPurpose>().notNull().default('self_check'),
  snapshotUrl: text('snapshot_url'),
  status: text('status').$type<FaceVerificationStatus>().notNull().default('pending'),
  confidence: integer('confidence'),
  summary: encryptedText('summary').notNull().default(''),
  method: text('method').$type<FaceVerificationMethod>().notNull().default('manual_review'),
  reviewedById: integer('reviewed_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  reviewedAt: text('reviewed_at'),
  reviewNote: encryptedText('review_note').notNull().default(''),
  createdAt: text('created_at').notNull(),
  completedAt: text('completed_at'),
});

export const nationalIdVerifications = sqliteTable('national_id_verifications', {
  id: integer('id').primaryKey({autoIncrement: true}),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  nationalIdNumber: text('national_id_number').notNull(),
  idKind: text('id_kind').$type<NationalIdKind>().notNull().default('national_id'),
  idCardImageUrl: text('id_card_image_url'),
  selfieSnapshotUrl: text('selfie_snapshot_url'),
  status: text('status')
    .$type<NationalIdVerificationRecordStatus>()
    .notNull()
    .default('pending_review'),
  decisionMode: text('decision_mode')
    .$type<NationalIdDecisionMode>()
    .notNull()
    .default('auto_queued'),
  matchConfidence: integer('match_confidence'),
  idFaceDetected: integer('id_face_detected', {mode: 'boolean'}).notNull().default(false),
  livenessPassed: integer('liveness_passed', {mode: 'boolean'}).notNull().default(false),
  summary: encryptedText('summary').notNull().default(''),
  consentAcceptedAt: text('consent_accepted_at').notNull(),
  photoDeletedAt: text('photo_deleted_at'),
  photoDeletionReason: text('photo_deletion_reason').$type<NationalIdPhotoDeletionReason>(),
  reviewedById: integer('reviewed_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  reviewNote: encryptedText('review_note').notNull().default(''),
  reviewedAt: text('reviewed_at'),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
  completedAt: text('completed_at'),
});

export const complianceAuditLogs = sqliteTable('compliance_audit_logs', {
  id: integer('id').primaryKey({autoIncrement: true}),
  actorUserId: integer('actor_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  targetUserId: integer('target_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  category: text('category').$type<ComplianceAuditCategory>().notNull().default('security'),
  action: text('action').notNull(),
  summary: encryptedText('summary').notNull().default(''),
  ipAddress: text('ip_address').notNull().default(''),
  createdAt: text('created_at').notNull(),
});

export const dataExportRequests = sqliteTable('data_export_requests', {
  id: integer('id').primaryKey({autoIncrement: true}),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  reason: encryptedText('reason').notNull().default(''),
  status: text('status').$type<DataExportRequestStatus>().notNull().default('pending'),
  reviewedById: integer('reviewed_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  reviewNote: encryptedText('review_note').notNull().default(''),
  createdAt: text('created_at').notNull(),
  reviewedAt: text('reviewed_at'),
  downloadedAt: text('downloaded_at'),
  downloadCount: integer('download_count').notNull().default(0),
});

export const departmentDataAccessRequests = sqliteTable('department_data_access_requests', {
  id: integer('id').primaryKey({autoIncrement: true}),
  channelId: integer('channel_id')
    .notNull()
    .references(() => departments.id, {onDelete: 'cascade'}),
  requestedById: integer('requested_by_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  citizenId: integer('citizen_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  scope: text('scope').$type<DataAccessScope>().notNull().default('national_id'),
  purpose: text('purpose').$type<DataAccessPurpose>().notNull().default('other'),
  reason: encryptedText('reason').notNull().default(''),
  status: text('status').$type<DepartmentDataAccessStatus>().notNull().default('approved'),
  decisionMode: text('decision_mode')
    .$type<DepartmentDataAccessDecisionMode>()
    .notNull()
    .default('auto_approved'),
  decisionNote: encryptedText('decision_note').notNull().default(''),
  expiresAt: text('expires_at').notNull(),
  revokedAt: text('revoked_at'),
  revokedById: integer('revoked_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  accessCount: integer('access_count').notNull().default(0),
  lastAccessedAt: text('last_accessed_at'),
  createdAt: text('created_at').notNull(),
});

export const polls = sqliteTable('polls', {
  id: integer('id').primaryKey({autoIncrement: true}),
  messageId: integer('message_id')
    .notNull()
    .unique()
    .references(() => messages.id, {onDelete: 'cascade'}),
  channelId: integer('channel_id')
    .notNull()
    .references(() => departments.id, {onDelete: 'cascade'}),
  creatorId: integer('creator_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  question: encryptedText('question').notNull(),
  allowMultiple: integer('allow_multiple', {mode: 'boolean'}).notNull().default(false),
  isAnonymous: integer('is_anonymous', {mode: 'boolean'}).notNull().default(false),
  isClosed: integer('is_closed', {mode: 'boolean'}).notNull().default(false),
  closedAt: text('closed_at'),
  closesAt: text('closes_at'),
  createdAt: text('created_at').notNull(),
});

export const pollOptions = sqliteTable('poll_options', {
  id: integer('id').primaryKey({autoIncrement: true}),
  pollId: integer('poll_id')
    .notNull()
    .references(() => polls.id, {onDelete: 'cascade'}),
  sortOrder: integer('sort_order').notNull().default(0),
  label: encryptedText('label').notNull(),
});

export const pollVotes = sqliteTable(
  'poll_votes',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    pollId: integer('poll_id')
      .notNull()
      .references(() => polls.id, {onDelete: 'cascade'}),
    optionId: integer('option_id')
      .notNull()
      .references(() => pollOptions.id, {onDelete: 'cascade'}),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('poll_votes_unique_idx').on(table.pollId, table.optionId, table.userId),
  ],
);

export const directConversations = sqliteTable(
  'direct_conversations',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    userOneId: integer('user_one_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    userTwoId: integer('user_two_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    lastMessageAt: text('last_message_at'),
    userOneLastReadMsgId: integer('user_one_last_read_msg_id'),
    userTwoLastReadMsgId: integer('user_two_last_read_msg_id'),
    userOneMuted: integer('user_one_muted', {mode: 'boolean'}).notNull().default(false),
    userTwoMuted: integer('user_two_muted', {mode: 'boolean'}).notNull().default(false),
    userOnePinned: integer('user_one_pinned', {mode: 'boolean'}).notNull().default(false),
    userTwoPinned: integer('user_two_pinned', {mode: 'boolean'}).notNull().default(false),
    userOneClearedBeforeMsgId: integer('user_one_cleared_before_msg_id'),
    userTwoClearedBeforeMsgId: integer('user_two_cleared_before_msg_id'),
    userOneHiddenAt: text('user_one_hidden_at'),
    userTwoHiddenAt: text('user_two_hidden_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('direct_conversations_pair_idx').on(table.userOneId, table.userTwoId),
  ],
);

export const directMessages = sqliteTable(
  'direct_messages',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    conversationId: integer('conversation_id')
      .notNull()
      .references(() => directConversations.id, {onDelete: 'cascade'}),
    senderId: integer('sender_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    recipientId: integer('recipient_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    replyToMessageId: integer('reply_to_message_id'),
    quotedRoomMessageId: integer('quoted_room_message_id'),
    quotedRoomSlug: text('quoted_room_slug'),
    quotedRoomName: text('quoted_room_name'),
    quotedSenderName: text('quoted_sender_name'),
    quotedContent: encryptedText('quoted_content').notNull().default(''),
    content: encryptedText('content').notNull().default(''),
    attachmentUrl: text('attachment_url'),
    attachmentName: encryptedText('attachment_name'),
    attachmentType: text('attachment_type').$type<AttachmentKind>(),
    attachmentSize: integer('attachment_size'),
    clientTempId: text('client_temp_id'),
    createdAt: text('created_at').notNull(),
    editedAt: text('edited_at'),
  },
  (table) => [
    uniqueIndex('direct_messages_sender_temp_idx').on(table.senderId, table.clientTempId),
  ],
);

export const directMediaAssets = sqliteTable('direct_media_assets', {
  id: integer('id').primaryKey({autoIncrement: true}),
  messageId: integer('message_id')
    .notNull()
    .references(() => directMessages.id, {onDelete: 'cascade'}),
  conversationId: integer('conversation_id')
    .notNull()
    .references(() => directConversations.id, {onDelete: 'cascade'}),
  senderId: integer('sender_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  recipientId: integer('recipient_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  mediaKind: text('media_kind').$type<AttachmentKind>().notNull(),
  storageFilename: text('storage_filename').notNull(),
  originalName: encryptedText('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  createdAt: text('created_at').notNull(),
});

export const directReactions = sqliteTable(
  'direct_reactions',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    messageId: integer('message_id')
      .notNull()
      .references(() => directMessages.id, {onDelete: 'cascade'}),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    emoji: text('emoji').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('direct_reactions_unique_idx').on(
      table.messageId,
      table.userId,
      table.emoji,
    ),
  ],
);

export const userFaceReferences = sqliteTable(
  'user_face_references',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    angleKey: text('angle_key').$type<FaceReferenceAngleKey>().notNull(),
    imageUrl: text('image_url').notNull(),
    embeddingJson: encryptedText('embedding_json').notNull(),
    yawDeg: integer('yaw_deg').notNull().default(0),
    pitchDeg: integer('pitch_deg').notNull().default(0),
    rollDeg: integer('roll_deg').notNull().default(0),
    meanLuma: integer('mean_luma').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('user_face_references_user_angle_idx').on(table.userId, table.angleKey),
    index('user_face_references_image_url_idx').on(table.imageUrl),
  ],
);

export const sponsors = sqliteTable(
  'sponsors',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    tagline: text('tagline').notNull().default(''),
    description: text('description').notNull().default(''),
    category: text('category').$type<SponsorCategory>().notNull().default('Other'),
    tier: text('tier').$type<SponsorTier>().notNull().default('community'),
    logoUrl: text('logo_url'),
    bannerImageUrl: text('banner_image_url'),
    websiteUrl: text('website_url').notNull().default(''),
    contactPhone: text('contact_phone').notNull().default(''),
    contactEmail: text('contact_email').notNull().default(''),
    location: text('location').notNull().default(''),
    county: text('county').notNull().default(''),
    accentColor: text('accent_color').notNull().default('#059669'),
    showOnCentrePage: integer('show_on_centre_page', {mode: 'boolean'}).notNull().default(true),
    isActive: integer('is_active', {mode: 'boolean'}).notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdById: integer('created_by_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('sponsors_active_order_idx').on(table.isActive, table.showOnCentrePage, table.sortOrder),
  ],
);

export const sponsorAdCampaigns = sqliteTable(
  'sponsor_ad_campaigns',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    sponsorId: integer('sponsor_id')
      .notNull()
      .references(() => sponsors.id, {onDelete: 'cascade'}),
    title: text('title').notNull(),
    headline: text('headline').notNull(),
    body: text('body').notNull().default(''),
    ctaLabel: text('cta_label').notNull().default('Learn more'),
    targetUrl: text('target_url').notNull().default(''),
    imageUrl: text('image_url'),
    placement: text('placement').$type<AdPlacement>().notNull().default('banner'),
    daypart: text('daypart').$type<AdDaypart>().notNull().default('all_day'),
    startMinute: integer('start_minute'),
    endMinute: integer('end_minute'),
    daysOfWeek: text('days_of_week').notNull().default('[0,1,2,3,4,5,6]'),
    targetChannelSlugs: text('target_channel_slugs').notNull().default('[]'),
    priority: integer('priority').notNull().default(50),
    startDate: text('start_date'),
    endDate: text('end_date'),
    dateMode: text('date_mode').notNull().default('any'),
    targetHolidayKeys: text('target_holiday_keys').notNull().default('[]'),
    targetMoments: text('target_moments').notNull().default('[]'),
    includeHolidayEve: integer('include_holiday_eve', {mode: 'boolean'}).notNull().default(false),
    specificDates: text('specific_dates').notNull().default('[]'),
    targetAudiences: text('target_audiences').notNull().default('[]'),
    targetCounties: text('target_counties').notNull().default('[]'),
    targetRoomTypes: text('target_room_types').notNull().default('[]'),
    targetEventMode: text('target_event_mode').notNull().default('any'),
    targetEventIds: text('target_event_ids').notNull().default('[]'),
    targetEventCategories: text('target_event_categories').notNull().default('[]'),
    boostWhenEventPartner: integer('boost_when_event_partner', {mode: 'boolean'}).notNull().default(true),
    rotationWeight: integer('rotation_weight').notNull().default(1),
    dailyImpressionCap: integer('daily_impression_cap'),
    contextNote: text('context_note').notNull().default(''),
    isActive: integer('is_active', {mode: 'boolean'}).notNull().default(true),
    impressions: integer('impressions').notNull().default(0),
    clicks: integer('clicks').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('sponsor_ad_campaigns_sponsor_idx').on(table.sponsorId),
    index('sponsor_ad_campaigns_active_idx').on(table.isActive, table.placement, table.daypart),
  ],
);

export const adDailyStats = sqliteTable(
  'ad_daily_stats',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    campaignId: integer('campaign_id')
      .notNull()
      .references(() => sponsorAdCampaigns.id, {onDelete: 'cascade'}),
    statDate: text('stat_date').notNull(),
    impressions: integer('impressions').notNull().default(0),
    clicks: integer('clicks').notNull().default(0),
  },
  (table) => [
    uniqueIndex('ad_daily_stats_campaign_date_idx').on(table.campaignId, table.statDate),
  ],
);

export const eventSponsors = sqliteTable(
  'event_sponsors',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    eventId: integer('event_id')
      .notNull()
      .references(() => centreEvents.id, {onDelete: 'cascade'}),
    sponsorId: integer('sponsor_id')
      .notNull()
      .references(() => sponsors.id, {onDelete: 'cascade'}),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('event_sponsors_unique_idx').on(table.eventId, table.sponsorId),
    index('event_sponsors_event_order_idx').on(table.eventId, table.sortOrder, table.id),
    index('event_sponsors_sponsor_idx').on(table.sponsorId),
  ],
);

export const inquiryFeedback = sqliteTable(
  'inquiry_feedback',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    channelId: integer('channel_id')
      .notNull()
      .references(() => departments.id, {onDelete: 'cascade'}),
    citizenId: integer('citizen_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    rating: text('rating').$type<InquiryFeedbackRating>().notNull(),
    comment: text('comment').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('inquiry_feedback_channel_citizen_idx').on(table.channelId, table.citizenId),
    index('inquiry_feedback_created_idx').on(table.createdAt),
  ],
);

export const sponsorManagers = sqliteTable(
  'sponsor_managers',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
    sponsorId: integer('sponsor_id')
      .notNull()
      .references(() => sponsors.id, {onDelete: 'cascade'}),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, {onDelete: 'cascade'}),
    assignedById: integer('assigned_by_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('sponsor_managers_unique_idx').on(table.sponsorId, table.userId),
    index('sponsor_managers_user_idx').on(table.userId),
  ],
);
