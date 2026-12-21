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

const active = (
  resolveDbDriver() === 'postgres' ? pgSchema : sqliteSchema
) as unknown as PgAppSchema;

export const departments = active.departments;
export const users = active.users;
export const messages = active.messages;
export const mediaAssets = active.mediaAssets;
export const reactions = active.reactions;
export const pushSubscriptions = active.pushSubscriptions;
export const emailLogs = active.emailLogs;
export const appConfig = active.appConfig;
export const recoveryCodes = active.recoveryCodes;
export const passwordResetTokens = active.passwordResetTokens;
export const emailOtpChallenges = active.emailOtpChallenges;
export const userDepartments = active.userDepartments;
export const userSessions = active.userSessions;
export const userDevices = active.userDevices;
export const phoneChangeRequests = active.phoneChangeRequests;
export const roomMembers = active.roomMembers;
export const centreEvents = active.centreEvents;
export const eventRsvps = active.eventRsvps;
export const eventImages = active.eventImages;
export const inquiryTickets = active.inquiryTickets;
export const departmentTasks = active.departmentTasks;
export const faceVerifications = active.faceVerifications;
export const nationalIdVerifications = active.nationalIdVerifications;
export const complianceAuditLogs = active.complianceAuditLogs;
export const dataExportRequests = active.dataExportRequests;
export const departmentDataAccessRequests = active.departmentDataAccessRequests;
export const polls = active.polls;
export const pollOptions = active.pollOptions;
export const pollVotes = active.pollVotes;
export const directConversations = active.directConversations;
export const directMessages = active.directMessages;
export const directMediaAssets = active.directMediaAssets;
export const directReactions = active.directReactions;
export const userFaceReferences = active.userFaceReferences;
export const sponsors = active.sponsors;
export const sponsorAdCampaigns = active.sponsorAdCampaigns;
export const adDailyStats = active.adDailyStats;
export const eventSponsors = active.eventSponsors;

