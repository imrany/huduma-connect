use serde::{Deserialize, Serialize};
use crate::validation::{has_admin_right, ManagerPermissions};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DepartmentRow {
    pub id: i64,
    pub slug: String,
    pub name: String,
    pub short_code: String,
    pub description: String,
    pub rules: String,
    pub company_email: Option<String>,
    pub company_phone: Option<String>,
    pub registration_number: Option<String>,
    pub office_location: Option<String>,
    pub counter_number: String,
    pub floor_wing: String,
    pub service_hours: String,
    pub services_offered: String,
    pub logo_url: Option<String>,
    pub icon_name: String,
    pub accent_color: String,
    pub room_type: String,
    pub created_by_id: Option<i64>,
    pub is_general: bool,
    pub is_public: bool,
    pub is_approved: bool,
    pub is_blocked: bool,
    pub requires_face_verification: bool,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserRow {
    pub id: i64,
    pub name: String,
    pub email: String,
    pub phone: String,
    pub national_id: String,
    pub national_id_status: String,
    pub national_id_kind: String,
    pub national_id_verified_at: Option<String>,
    pub national_id_verified_method: Option<String>,
    pub national_id_card_url: Option<String>,
    pub location: String,
    pub recovery_email: String,
    pub password_hash: String,
    pub passcode_hash: Option<String>,
    pub role: String,
    pub department_id: Option<i64>,
    pub pending_restore_role: Option<String>,
    pub permissions: String,
    pub avatar_color: String,
    pub avatar_url: Option<String>,
    pub face_reference_url: Option<String>,
    pub face_captured_at: Option<String>,
    pub email_notifications: bool,
    pub push_notifications: bool,
    pub is_blocked: bool,
    pub failed_login_attempts: i64,
    pub locked_until: Option<String>,
    pub lock_reason: String,
    pub terms_accepted_at: Option<String>,
    pub privacy_accepted_at: Option<String>,
    pub biometric_consent_at: Option<String>,
    pub consent_version: String,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthUser {
    pub id: i64,
    pub name: String,
    pub email: String,
    pub recovery_email: String,
    pub has_passcode: bool,
    pub phone: String,
    pub national_id: String,
    pub national_id_status: String,
    pub national_id_kind: String,
    pub national_id_verified_at: Option<String>,
    pub national_id_verified_method: Option<String>,
    pub national_id_card_url: Option<String>,
    pub location: String,
    pub role: String,
    pub department_id: Option<i64>,
    pub permissions: ManagerPermissions,
    pub is_primary_admin: bool,
    pub avatar_color: String,
    pub avatar_url: Option<String>,
    pub face_reference_url: Option<String>,
    pub face_captured_at: Option<String>,
    pub has_face_reference: bool,
    pub email_notifications: bool,
    pub push_notifications: bool,
    pub is_blocked: bool,
    pub is_locked: bool,
    pub locked_until: Option<String>,
    pub terms_accepted_at: Option<String>,
    pub privacy_accepted_at: Option<String>,
    pub biometric_consent_at: Option<String>,
    pub consent_version: String,
}

impl AuthUser {
    pub fn has_right(&self, key: &str) -> bool {
        has_admin_right(&self.role, &self.permissions, key)
    }

    pub fn is_admin_or_manager(&self) -> bool {
        self.role == "admin" || self.role == "manager"
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessageRow {
    pub id: i64,
    pub channel_id: i64,
    pub sender_id: i64,
    pub recipient_id: Option<i64>,
    pub citizen_id: Option<i64>,
    pub reply_to_message_id: Option<i64>,
    pub send_as_department: bool,
    pub content: String,
    pub attachment_url: Option<String>,
    pub attachment_name: Option<String>,
    pub attachment_type: Option<String>,
    pub attachment_size: Option<i64>,
    pub client_temp_id: Option<String>,
    pub status: String,
    pub is_pinned: bool,
    pub pinned_at: Option<String>,
    pub pinned_by_id: Option<i64>,
    pub created_at: String,
    pub edited_at: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaAssetRow {
    pub id: i64,
    pub message_id: i64,
    pub channel_id: i64,
    pub sender_id: i64,
    pub recipient_id: Option<i64>,
    pub citizen_id: Option<i64>,
    pub media_kind: String,
    pub storage_filename: String,
    pub original_name: String,
    pub mime_type: String,
    pub size_bytes: i64,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReactionRow {
    pub id: i64,
    pub message_id: i64,
    pub user_id: i64,
    pub emoji: String,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PushSubscriptionRow {
    pub id: i64,
    pub user_id: i64,
    pub endpoint: String,
    pub p256dh: String,
    pub auth: String,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserSessionRow {
    pub id: i64,
    pub token_hash: String,
    pub user_id: i64,
    pub device_id: String,
    pub device_name: String,
    pub browser: String,
    pub os: String,
    pub ip_address: String,
    pub last_active_at: Option<String>,
    pub revoked_reason: String,
    pub expires_at: i64,
    pub revoked_at: Option<String>,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserDeviceRow {
    pub id: i64,
    pub user_id: i64,
    pub device_id: String,
    pub device_name: String,
    pub browser: String,
    pub os: String,
    pub ip_address: String,
    pub verified_via: String,
    pub first_seen_at: String,
    pub last_seen_at: String,
    pub last_verified_at: Option<String>,
    pub revoked_at: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneChangeRequestRow {
    pub id: i64,
    pub user_id: i64,
    pub current_phone: String,
    pub new_phone: String,
    pub reason: String,
    pub status: String,
    pub reviewed_by_id: Option<i64>,
    pub review_note: String,
    pub face_verification_id: Option<i64>,
    pub created_at: String,
    pub reviewed_at: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CentreEventRow {
    pub id: i64,
    pub title: String,
    pub summary: String,
    pub category: String,
    pub location: String,
    pub event_date: String,
    pub start_time: String,
    pub end_time: String,
    pub is_all_day: bool,
    pub requirements: String,
    pub cover_image_url: Option<String>,
    pub accent_color: String,
    pub capacity: Option<i64>,
    pub linked_channel_id: Option<i64>,
    pub is_cancelled: bool,
    pub is_published: bool,
    pub created_by_id: Option<i64>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InquiryTicketRow {
    pub id: i64,
    pub channel_id: i64,
    pub citizen_id: i64,
    pub status: String,
    pub priority: String,
    pub queue_lane: String,
    pub priority_order: i64,
    pub assigned_officer_id: Option<i64>,
    pub assigned_by_id: Option<i64>,
    pub assigned_at: Option<String>,
    pub escalated_to_channel_id: Option<i64>,
    pub escalation_note: String,
    pub internal_notes: String,
    pub updated_by_id: Option<i64>,
    pub resolved_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FaceVerificationRow {
    pub id: i64,
    pub user_id: i64,
    pub channel_id: Option<i64>,
    pub requested_by_id: Option<i64>,
    pub purpose: String,
    pub snapshot_url: Option<String>,
    pub status: String,
    pub confidence: Option<i64>,
    pub summary: String,
    pub method: String,
    pub reviewed_by_id: Option<i64>,
    pub reviewed_at: Option<String>,
    pub review_note: String,
    pub created_at: String,
    pub completed_at: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NationalIdVerificationRow {
    pub id: i64,
    pub user_id: i64,
    pub national_id_number: String,
    pub id_kind: String,
    pub id_card_image_url: Option<String>,
    pub selfie_snapshot_url: Option<String>,
    pub status: String,
    pub decision_mode: String,
    pub match_confidence: Option<i64>,
    pub id_face_detected: bool,
    pub liveness_passed: bool,
    pub summary: String,
    pub consent_accepted_at: String,
    pub photo_deleted_at: Option<String>,
    pub photo_deletion_reason: Option<String>,
    pub reviewed_by_id: Option<i64>,
    pub review_note: String,
    pub reviewed_at: Option<String>,
    pub expires_at: String,
    pub created_at: String,
    pub completed_at: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComplianceAuditRow {
    pub id: i64,
    pub actor_user_id: Option<i64>,
    pub target_user_id: Option<i64>,
    pub category: String,
    pub action: String,
    pub summary: String,
    pub ip_address: String,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataExportRequestRow {
    pub id: i64,
    pub user_id: i64,
    pub reason: String,
    pub status: String,
    pub reviewed_by_id: Option<i64>,
    pub review_note: String,
    pub created_at: String,
    pub reviewed_at: Option<String>,
    pub downloaded_at: Option<String>,
    pub download_count: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DepartmentDataAccessRequestRow {
    pub id: i64,
    pub channel_id: i64,
    pub requested_by_id: i64,
    pub citizen_id: i64,
    pub scope: String,
    pub purpose: String,
    pub reason: String,
    pub status: String,
    pub decision_mode: String,
    pub decision_note: String,
    pub expires_at: String,
    pub revoked_at: Option<String>,
    pub revoked_by_id: Option<i64>,
    pub access_count: i64,
    pub last_accessed_at: Option<String>,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessageAttachment {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<i64>,
    pub url: String,
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub size: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mime_type: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplyPreview {
    pub id: i64,
    pub sender_id: i64,
    pub sender_name: String,
    pub sender_role: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub send_as_department: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sender_department_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sender_department_short_code: Option<String>,
    pub content: String,
    pub attachment_name: Option<String>,
    pub attachment_type: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub attachment_count: Option<usize>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessageReactionSummary {
    pub emoji: String,
    pub count: usize,
    pub user_ids: Vec<i64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HydratedMessage {
    pub id: i64,
    pub channel_id: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub channel_slug: Option<String>,
    pub sender_id: i64,
    pub sender_name: String,
    pub sender_role: String,
    pub sender_avatar_color: String,
    pub sender_avatar_url: Option<String>,
    pub send_as_department: bool,
    pub sender_department_id: Option<i64>,
    pub sender_department_name: Option<String>,
    pub sender_department_short_code: Option<String>,
    pub sender_department_logo_url: Option<String>,
    pub sender_department_accent_color: Option<String>,
    pub recipient_id: Option<i64>,
    pub citizen_id: Option<i64>,
    pub citizen_name: Option<String>,
    pub reply_to_message_id: Option<i64>,
    pub reply_to: Option<ReplyPreview>,
    pub content: String,
    pub attachment_url: Option<String>,
    pub attachment_name: Option<String>,
    pub attachment_type: Option<String>,
    pub attachment_size: Option<i64>,
    pub attachments: Vec<MessageAttachment>,
    pub client_temp_id: Option<String>,
    pub status: String,
    pub is_pinned: bool,
    pub pinned_at: Option<String>,
    pub pinned_by_id: Option<i64>,
    pub pinned_by_name: Option<String>,
    pub created_at: String,
    pub edited_at: Option<String>,
    pub reactions: Vec<MessageReactionSummary>,
}
