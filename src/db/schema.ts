import {resolveDbDriver} from './driver.ts';
import * as pgSchema from './schema.pg.ts';
import * as sqliteSchema from './schema.sqlite.ts';

export type {
  AdDaypart,
  AdPlacement,
  AttachmentKind,
  ComplianceAuditCategory,
  DataAccessPurpose,
  DataAccessScope,
  DataExportRequestStatus,
  DepartmentDataAccessDecisionMode,
  DepartmentDataAccessStatus,
  DepartmentTaskPriority,
  DepartmentTaskStatus,
  EmailOtpPurpose,
  EventCategory,
  FaceReferenceAngleKey,
  FaceVerificationMethod,
  FaceVerificationPurpose,
  FaceVerificationStatus,
  InquiryFeedbackRating,
  InquiryPriority,
  InquiryQueueLane,
  InquiryStatus,
  LocationSource,
  NationalIdDecisionMode,
  NationalIdKind,
  NationalIdPhotoDeletionReason,
  NationalIdStatus,
  NationalIdVerificationRecordStatus,
  NationalIdVerifiedMethod,
  PhoneChangeStatus,
  RoomType,
  SponsorCategory,
  SponsorTier,
  TicketStatus,
  UserRole,
} from './schema.sqlite.ts';

export type PgAppSchema = typeof pgSchema;

function createDialectProxyTable<K extends keyof PgAppSchema>(key: K): PgAppSchema[K] {
  const getTarget = () =>
    (resolveDbDriver() === 'postgres' ? pgSchema[key] : sqliteSchema[key]) as unknown as object;

  return new Proxy(pgSchema[key] as unknown as object, {
    get(_target, prop) {
      const current = getTarget();
      const value = Reflect.get(current, prop, current);
      return typeof value === 'function' ? value.bind(current) : value;
    },
    has(_target, prop) {
      return Reflect.has(getTarget(), prop);
    },
    getOwnPropertyDescriptor(_target, prop) {
      return Reflect.getOwnPropertyDescriptor(getTarget(), prop);
    },
    ownKeys() {
      return Reflect.ownKeys(getTarget());
    },
    getPrototypeOf() {
      return Reflect.getPrototypeOf(getTarget());
    },
  }) as unknown as PgAppSchema[K];
}

export const departments = createDialectProxyTable('departments');
export const users = createDialectProxyTable('users');
export const messages = createDialectProxyTable('messages');
export const mediaAssets = createDialectProxyTable('mediaAssets');
export const reactions = createDialectProxyTable('reactions');
export const pushSubscriptions = createDialectProxyTable('pushSubscriptions');
export const emailLogs = createDialectProxyTable('emailLogs');
export const appConfig = createDialectProxyTable('appConfig');
export const recoveryCodes = createDialectProxyTable('recoveryCodes');
export const passwordResetTokens = createDialectProxyTable('passwordResetTokens');
export const emailOtpChallenges = createDialectProxyTable('emailOtpChallenges');
export const userDepartments = createDialectProxyTable('userDepartments');
export const userSessions = createDialectProxyTable('userSessions');
export const userDevices = createDialectProxyTable('userDevices');
export const phoneChangeRequests = createDialectProxyTable('phoneChangeRequests');
export const roomMembers = createDialectProxyTable('roomMembers');
export const centreEvents = createDialectProxyTable('centreEvents');
export const eventRsvps = createDialectProxyTable('eventRsvps');
export const eventImages = createDialectProxyTable('eventImages');
export const inquiryTickets = createDialectProxyTable('inquiryTickets');
export const departmentTasks = createDialectProxyTable('departmentTasks');
export const faceVerifications = createDialectProxyTable('faceVerifications');
export const nationalIdVerifications = createDialectProxyTable('nationalIdVerifications');
export const complianceAuditLogs = createDialectProxyTable('complianceAuditLogs');
export const dataExportRequests = createDialectProxyTable('dataExportRequests');
export const departmentDataAccessRequests = createDialectProxyTable('departmentDataAccessRequests');
export const polls = createDialectProxyTable('polls');
export const pollOptions = createDialectProxyTable('pollOptions');
export const pollVotes = createDialectProxyTable('pollVotes');
export const directConversations = createDialectProxyTable('directConversations');
export const directMessages = createDialectProxyTable('directMessages');
export const directMediaAssets = createDialectProxyTable('directMediaAssets');
export const directReactions = createDialectProxyTable('directReactions');
export const userFaceReferences = createDialectProxyTable('userFaceReferences');
export const sponsors = createDialectProxyTable('sponsors');
export const sponsorAdCampaigns = createDialectProxyTable('sponsorAdCampaigns');
export const adDailyStats = createDialectProxyTable('adDailyStats');
export const eventSponsors = createDialectProxyTable('eventSponsors');
export const inquiryFeedback = createDialectProxyTable('inquiryFeedback');
export const sponsorManagers = createDialectProxyTable('sponsorManagers');

