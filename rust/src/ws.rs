use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
};
use dashmap::{DashMap, DashSet};
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc,
};
use std::time::{Duration, Instant};
use tokio::sync::mpsc;

use crate::auth::parse_cookies;
use crate::config::SESSION_COOKIE_NAME;
use crate::crypto::sha256_hex;
use crate::db::{
    models::{AuthUser, HydratedMessage},
    Database, DbVal,
};
use crate::state::AppState;

const ROOM_CACHE_TTL: Duration = Duration::from_secs(60);

#[derive(Clone)]
struct CachedRoomMeta {
    room_type: String,
    is_public: bool,
    is_blocked: bool,
    expires_at: Instant,
}

#[derive(Clone)]
struct CachedRoomMembers {
    member_ids: HashSet<i64>,
    expires_at: Instant,
}

#[derive(Clone)]
struct WsClient {
    user: AuthUser,
    token_hash: Option<String>,
    tx: mpsc::UnboundedSender<WsCommand>,
}

enum WsCommand {
    Text(String),
    Pong(Vec<u8>),
    Close(u16, String),
}

#[derive(Clone)]
pub struct WsHub {
    next_conn_id: Arc<AtomicU64>,
    clients: Arc<DashMap<u64, WsClient>>,
    user_socket_counts: Arc<DashMap<i64, usize>>,
    pending_joined: Arc<DashSet<i64>>,
    pending_left: Arc<DashSet<i64>>,
    presence_timer_armed: Arc<AtomicU64>,
    room_cache: Arc<DashMap<i64, CachedRoomMeta>>,
    room_members_cache: Arc<DashMap<i64, CachedRoomMembers>>,
    max_connections: usize,
}

impl WsHub {
    pub fn new(max_connections: usize) -> Self {
        Self {
            next_conn_id: Arc::new(AtomicU64::new(1)),
            clients: Arc::new(DashMap::new()),
            user_socket_counts: Arc::new(DashMap::new()),
            pending_joined: Arc::new(DashSet::new()),
            pending_left: Arc::new(DashSet::new()),
            presence_timer_armed: Arc::new(AtomicU64::new(0)),
            room_cache: Arc::new(DashMap::new()),
            room_members_cache: Arc::new(DashMap::new()),
            max_connections,
        }
    }

    pub fn invalidate_room_cache(&self, channel_id: Option<i64>) {
        match channel_id {
            Some(id) => {
                self.room_cache.remove(&id);
                self.room_members_cache.remove(&id);
            }
            None => {
                self.room_cache.clear();
                self.room_members_cache.clear();
            }
        }
    }

    pub fn get_online_user_ids(&self) -> Vec<i64> {
        self.user_socket_counts.iter().map(|e| *e.key()).collect()
    }

    fn send_to_client(client: &WsClient, payload: &str) {
        let _ = client.tx.send(WsCommand::Text(payload.to_string()));
    }

    fn schedule_presence_flush(&self) {
        if self
            .presence_timer_armed
            .compare_exchange(0, 1, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return;
        }
        let hub = self.clone();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(150)).await;
            hub.presence_timer_armed.store(0, Ordering::SeqCst);
            let joined: Vec<i64> = hub.pending_joined.iter().map(|v| *v).collect();
            let left: Vec<i64> = hub.pending_left.iter().map(|v| *v).collect();
            for id in &joined {
                hub.pending_joined.remove(id);
            }
            for id in &left {
                hub.pending_left.remove(id);
            }
            if (joined.is_empty() && left.is_empty()) || hub.clients.is_empty() {
                return;
            }
            let payload = json!({
                "type": "presence:delta",
                "joined": joined,
                "left": left,
            })
            .to_string();
            for entry in hub.clients.iter() {
                Self::send_to_client(entry.value(), &payload);
            }
        });
    }

    fn register_socket(&self, user: AuthUser, token_hash: Option<String>, tx: mpsc::UnboundedSender<WsCommand>) -> u64 {
        let conn_id = self.next_conn_id.fetch_add(1, Ordering::SeqCst);
        let uid = user.id;
        let role = user.role.clone();
        self.clients.insert(
            conn_id,
            WsClient {
                user,
                token_hash,
                tx,
            },
        );
        let mut count = self.user_socket_counts.entry(uid).or_insert(0);
        let prev = *count;
        *count += 1;
        let user_sockets = *count;
        drop(count);
        tracing::info!(
            "[WS] CONNECT user={}({}) conn={} user_sockets={} total_sockets={}",
            uid,
            role,
            conn_id,
            user_sockets,
            self.clients.len()
        );
        if prev == 0 {
            self.pending_left.remove(&uid);
            self.pending_joined.insert(uid);
            self.schedule_presence_flush();
        }
        conn_id
    }

    fn unregister_socket(&self, conn_id: u64) -> Option<(i64, usize)> {
        let (_, removed) = self.clients.remove(&conn_id)?;
        let uid = removed.user.id;
        let role = removed.user.role.clone();
        let mut remaining = 0usize;
        if let Some(mut entry) = self.user_socket_counts.get_mut(&uid) {
            if *entry <= 1 {
                drop(entry);
                self.user_socket_counts.remove(&uid);
                self.pending_joined.remove(&uid);
                self.pending_left.insert(uid);
                self.schedule_presence_flush();
            } else {
                *entry -= 1;
                remaining = *entry;
            }
        }
        tracing::info!(
            "[WS] DISCONNECT user={}({}) conn={} remaining={}",
            uid,
            role,
            conn_id,
            remaining
        );
        Some((uid, remaining))
    }

    async fn ensure_room_cache(
        &self,
        db: &Database,
        channel_id: i64,
        channel_is_general: bool,
        room_type_hint: Option<&str>,
    ) -> (CachedRoomMeta, HashSet<i64>) {
        let now = Instant::now();
        let meta = if let Some(cached) = self.room_cache.get(&channel_id) {
            if cached.expires_at > now {
                cached.clone()
            } else {
                drop(cached);
                self.fetch_and_cache_room_meta(db, channel_id, channel_is_general, room_type_hint)
                    .await
            }
        } else {
            self.fetch_and_cache_room_meta(db, channel_id, channel_is_general, room_type_hint)
                .await
        };

        let members = if meta.room_type != "department" && !meta.is_public {
            if let Some(m) = self.room_members_cache.get(&channel_id) {
                if m.expires_at > now {
                    m.member_ids.clone()
                } else {
                    drop(m);
                    self.fetch_and_cache_members(db, channel_id).await
                }
            } else {
                self.fetch_and_cache_members(db, channel_id).await
            }
        } else {
            HashSet::new()
        };

        (meta, members)
    }

    async fn fetch_and_cache_room_meta(
        &self,
        db: &Database,
        channel_id: i64,
        channel_is_general: bool,
        room_type_hint: Option<&str>,
    ) -> CachedRoomMeta {
        let row = db
            .query_one_opt(
                "SELECT is_general, room_type, is_public, is_blocked FROM departments WHERE id = $1 LIMIT 1",
                &[DbVal::Int(channel_id)],
            )
            .await
            .ok()
            .flatten();

        let meta = match row {
            None => CachedRoomMeta {
                room_type: room_type_hint
                    .unwrap_or(if channel_is_general { "general" } else { "department" })
                    .to_string(),
                is_public: channel_is_general,
                is_blocked: false,
                expires_at: Instant::now() + ROOM_CACHE_TTL,
            },
            Some(r) => {
                let is_gen = r.get_bool("is_general");
                let rt = r.get_string("room_type");
                let room_type = if is_gen || rt == "general" {
                    "general"
                } else if rt == "custom" {
                    "custom"
                } else {
                    "department"
                };
                CachedRoomMeta {
                    room_type: room_type.to_string(),
                    is_public: r.get_bool("is_public"),
                    is_blocked: r.get_bool("is_blocked"),
                    expires_at: Instant::now() + ROOM_CACHE_TTL,
                }
            }
        };
        self.room_cache.insert(channel_id, meta.clone());
        meta
    }

    async fn fetch_and_cache_members(&self, db: &Database, channel_id: i64) -> HashSet<i64> {
        let rows = db
            .query(
                "SELECT user_id FROM room_members WHERE channel_id = $1",
                &[DbVal::Int(channel_id)],
            )
            .await
            .unwrap_or_default();
        let set: HashSet<i64> = rows.into_iter().map(|r| r.get_i64("user_id")).collect();
        self.room_members_cache.insert(
            channel_id,
            CachedRoomMembers {
                member_ids: set.clone(),
                expires_at: Instant::now() + ROOM_CACHE_TTL,
            },
        );
        set
    }

    pub async fn is_user_custom_room_member(&self, db: &Database, channel_id: i64, user_id: i64) -> bool {
        let (_meta, members) = self
            .ensure_room_cache(db, channel_id, false, Some("custom"))
            .await;
        members.contains(&user_id)
    }

    pub async fn can_user_receive_channel_message(
        &self,
        db: &Database,
        user: &AuthUser,
        channel_is_general: bool,
        channel_id: i64,
        citizen_id: Option<i64>,
        room_type_hint: Option<&str>,
    ) -> bool {
        if user.is_blocked {
            return false;
        }
        let (meta, members) = self
            .ensure_room_cache(db, channel_id, channel_is_general, room_type_hint)
            .await;
        can_user_receive_from_cached_room(user, &meta, &members, channel_id, citizen_id)
    }

    pub async fn broadcast_new_message(&self, db: &Database, msg: &HydratedMessage, channel_is_general: bool) {
        if self.clients.is_empty() {
            return;
        }
        let (meta, members) = self
            .ensure_room_cache(db, msg.channel_id, channel_is_general, None)
            .await;
        let payload = json!({ "type": "message:created", "message": msg }).to_string();
        for entry in self.clients.iter() {
            if can_user_receive_from_cached_room(
                &entry.user,
                &meta,
                &members,
                msg.channel_id,
                msg.citizen_id,
            ) {
                Self::send_to_client(entry.value(), &payload);
            }
        }
    }

    pub async fn broadcast_message_updated(&self, db: &Database, msg: &HydratedMessage, channel_is_general: bool) {
        if self.clients.is_empty() {
            return;
        }
        let (meta, members) = self
            .ensure_room_cache(db, msg.channel_id, channel_is_general, None)
            .await;
        let payload = json!({ "type": "message:updated", "message": msg }).to_string();
        for entry in self.clients.iter() {
            if can_user_receive_from_cached_room(
                &entry.user,
                &meta,
                &members,
                msg.channel_id,
                msg.citizen_id,
            ) {
                Self::send_to_client(entry.value(), &payload);
            }
        }
    }

    pub async fn broadcast_message_deleted(
        &self,
        db: &Database,
        message_id: i64,
        channel_id: i64,
        channel_is_general: bool,
        citizen_id: Option<i64>,
    ) {
        if self.clients.is_empty() {
            return;
        }
        let (meta, members) = self
            .ensure_room_cache(db, channel_id, channel_is_general, None)
            .await;
        let payload = json!({
            "type": "message:deleted",
            "messageId": message_id,
            "channelId": channel_id,
        })
        .to_string();
        for entry in self.clients.iter() {
            if can_user_receive_from_cached_room(&entry.user, &meta, &members, channel_id, citizen_id)
            {
                Self::send_to_client(entry.value(), &payload);
            }
        }
    }

    pub async fn broadcast_reaction_update(
        &self,
        db: &Database,
        message_id: i64,
        channel_id: i64,
        channel_is_general: bool,
        citizen_id: Option<i64>,
        reactions: &Value,
    ) {
        if self.clients.is_empty() {
            return;
        }
        let (meta, members) = self
            .ensure_room_cache(db, channel_id, channel_is_general, None)
            .await;
        let payload = json!({
            "type": "reaction:updated",
            "messageId": message_id,
            "channelId": channel_id,
            "reactions": reactions,
        })
        .to_string();
        for entry in self.clients.iter() {
            if can_user_receive_from_cached_room(&entry.user, &meta, &members, channel_id, citizen_id)
            {
                Self::send_to_client(entry.value(), &payload);
            }
        }
    }

    pub async fn broadcast_inquiry_status(&self, db: &Database, channel_id: i64, citizen_id: i64, status: &str) {
        if self.clients.is_empty() {
            return;
        }
        let (meta, members) = self.ensure_room_cache(db, channel_id, false, None).await;
        let payload = json!({
            "type": "inquiry:status",
            "channelId": channel_id,
            "citizenId": citizen_id,
            "status": status,
        })
        .to_string();
        for entry in self.clients.iter() {
            if can_user_receive_from_cached_room(
                &entry.user,
                &meta,
                &members,
                channel_id,
                Some(citizen_id),
            ) {
                Self::send_to_client(entry.value(), &payload);
            }
        }
    }

    pub async fn broadcast_inquiry_triage(
        &self,
        db: &Database,
        channel_id: i64,
        citizen_id: i64,
        priority: &str,
        queue_lane: &str,
        ticket_status: &str,
        assigned_officer_id: Option<i64>,
    ) {
        if self.clients.is_empty() {
            return;
        }
        let (meta, members) = self.ensure_room_cache(db, channel_id, false, None).await;
        let staff_payload = json!({
            "type": "inquiry:triage",
            "channelId": channel_id,
            "citizenId": citizen_id,
            "priority": priority,
            "queueLane": queue_lane,
            "ticketStatus": ticket_status,
            "assignedOfficerId": assigned_officer_id,
        })
        .to_string();
        let citizen_payload = json!({
            "type": "inquiry:triage",
            "channelId": channel_id,
            "citizenId": citizen_id,
            "priority": priority,
            "queueLane": queue_lane,
            "ticketStatus": ticket_status,
        })
        .to_string();
        for entry in self.clients.iter() {
            if can_user_receive_from_cached_room(
                &entry.user,
                &meta,
                &members,
                channel_id,
                Some(citizen_id),
            ) {
                let p = if entry.user.role == "citizen" {
                    &citizen_payload
                } else {
                    &staff_payload
                };
                Self::send_to_client(entry.value(), p);
            }
        }
    }

    pub fn broadcast_department_updated(&self, department_id: i64) {
        self.invalidate_room_cache(Some(department_id));
        if self.clients.is_empty() {
            return;
        }
        let payload = json!({ "type": "department:updated", "departmentId": department_id }).to_string();
        for entry in self.clients.iter() {
            Self::send_to_client(entry.value(), &payload);
        }
    }

    pub fn broadcast_config_updated(&self) {
        if self.clients.is_empty() {
            return;
        }
        let payload = json!({ "type": "config:updated" }).to_string();
        for entry in self.clients.iter() {
            Self::send_to_client(entry.value(), &payload);
        }
    }

    pub fn broadcast_event_updated(&self, event_id: Option<i64>) {
        if self.clients.is_empty() {
            return;
        }
        let payload = match event_id {
            Some(id) => json!({ "type": "event:updated", "eventId": id }).to_string(),
            None => json!({ "type": "event:updated" }).to_string(),
        };
        for entry in self.clients.iter() {
            Self::send_to_client(entry.value(), &payload);
        }
    }

    pub fn broadcast_phone_change_updated(&self, user_id: i64) {
        self.broadcast_user_or_monitors(
            user_id,
            &json!({ "type": "phone-change:updated", "userId": user_id }).to_string(),
        );
    }

    pub fn broadcast_national_id_updated(&self, user_id: i64) {
        self.broadcast_user_or_monitors(
            user_id,
            &json!({ "type": "national-id:updated", "userId": user_id }).to_string(),
        );
    }

    pub fn broadcast_data_export_updated(&self, user_id: i64) {
        self.broadcast_user_or_monitors(
            user_id,
            &json!({ "type": "data-export:updated", "userId": user_id }).to_string(),
        );
    }

    fn broadcast_user_or_monitors(&self, user_id: i64, payload: &str) {
        if self.clients.is_empty() {
            return;
        }
        for entry in self.clients.iter() {
            if entry.user.id == user_id || entry.user.is_admin_or_manager() {
                Self::send_to_client(entry.value(), payload);
            }
        }
    }

    pub fn broadcast_dept_data_access_updated(&self, channel_id: i64, citizen_id: i64, request_id: Option<i64>) {
        if self.clients.is_empty() {
            return;
        }
        let mut obj = json!({
            "type": "dept-data-access:updated",
            "channelId": channel_id,
            "citizenId": citizen_id,
        });
        if let Some(rid) = request_id {
            obj["requestId"] = json!(rid);
        }
        let payload = obj.to_string();
        for entry in self.clients.iter() {
            let u = &entry.user;
            if u.is_admin_or_manager()
                || (u.role == "department" && u.department_id == Some(channel_id))
                || u.id == citizen_id
            {
                Self::send_to_client(entry.value(), &payload);
            }
        }
    }

    pub fn broadcast_face_verification_updated(&self, user_id: i64, channel_id: Option<i64>, verification_id: Option<i64>) {
        if self.clients.is_empty() {
            return;
        }
        let mut obj = json!({
            "type": "face-verification:updated",
            "userId": user_id,
            "channelId": channel_id,
        });
        if let Some(vid) = verification_id {
            obj["verificationId"] = json!(vid);
        }
        let payload = obj.to_string();
        for entry in self.clients.iter() {
            let u = &entry.user;
            if u.id == user_id
                || u.is_admin_or_manager()
                || (channel_id.is_some() && u.role == "department" && u.department_id == channel_id)
            {
                Self::send_to_client(entry.value(), &payload);
            }
        }
    }

    pub fn disconnect_user_sockets(
        &self,
        user_id: i64,
        reason: &str,
        except_token_hash: Option<&str>,
        only_token_hash: Option<&str>,
    ) {
        let mut targets = Vec::new();
        for entry in self.clients.iter() {
            if entry.user.id != user_id {
                continue;
            }
            if let Some(exc) = except_token_hash {
                if entry.token_hash.as_deref() == Some(exc) {
                    continue;
                }
            }
            if let Some(only) = only_token_hash {
                if entry.token_hash.as_deref() != Some(only) {
                    continue;
                }
            }
            targets.push(entry.tx.clone());
        }
        for tx in targets {
            let _ = tx.send(WsCommand::Close(4003, reason.to_string()));
        }
    }

    pub fn disconnect_department_sockets(&self, department_id: i64, reason: &str) {
        self.invalidate_room_cache(Some(department_id));
        let mut targets = Vec::new();
        for entry in self.clients.iter() {
            if entry.user.role == "department" && entry.user.department_id == Some(department_id) {
                targets.push(entry.tx.clone());
            }
        }
        for tx in targets {
            let _ = tx.send(WsCommand::Close(4003, reason.to_string()));
        }
    }

    pub fn close_all(&self) {
        for entry in self.clients.iter() {
            let _ = entry
                .tx
                .send(WsCommand::Close(1001, "Server shutting down".into()));
        }
    }
}

fn can_user_receive_from_cached_room(
    user: &AuthUser,
    meta: &CachedRoomMeta,
    members: &HashSet<i64>,
    channel_id: i64,
    citizen_id: Option<i64>,
) -> bool {
    if user.is_blocked {
        return false;
    }
    if meta.room_type == "general" || meta.room_type == "custom" {
        if user.role == "admin" || user.has_right("canManageChatrooms") {
            return true;
        }
        if meta.is_blocked {
            return false;
        }
        if meta.is_public {
            return true;
        }
        return members.contains(&user.id);
    }
    if user.is_admin_or_manager() {
        return true;
    }
    if user.role == "department" {
        return user.department_id == Some(channel_id);
    }
    if user.role == "citizen" {
        return citizen_id == Some(user.id);
    }
    false
}

fn can_user_emit_typing_from_cached_room(
    user: &AuthUser,
    meta: &CachedRoomMeta,
    members: &HashSet<i64>,
    channel_id: i64,
) -> bool {
    if user.is_blocked || (user.role == "manager" && !user.has_right("canParticipateInChat")) {
        return false;
    }
    if meta.is_blocked {
        return false;
    }
    if meta.room_type == "general" || meta.room_type == "custom" {
        return user.role == "admin"
            || user.has_right("canManageChatrooms")
            || meta.is_public
            || members.contains(&user.id);
    }
    if user.role == "admin"
        || user.role == "citizen"
        || (user.role == "manager" && user.has_right("canParticipateInChat"))
    {
        return true;
    }
    if user.role == "department" {
        return user.department_id == Some(channel_id);
    }
    false
}

#[derive(Deserialize)]
pub struct WsQuery {
    token: Option<String>,
}

fn normalize_host_header(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_suffix(":80") {
        return rest.to_ascii_lowercase();
    }
    if let Some(rest) = trimmed.strip_suffix(":443") {
        return rest.to_ascii_lowercase();
    }
    trimmed.to_ascii_lowercase()
}

fn hostname_from_host_header(host: &str) -> &str {
    let h = host.trim();
    if h.starts_with('[') {
        if let Some(end) = h.find(']') {
            return &h[1..end];
        }
    }
    h.split(':').next().unwrap_or(h)
}

fn is_loopback_hostname(host: &str) -> bool {
    matches!(
        host.to_ascii_lowercase().as_str(),
        "localhost" | "127.0.0.1" | "::1" | "[::1]"
    )
}

pub async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<WsQuery>,
) -> Response {
    let query_token = query.token.filter(|s| !s.is_empty());

    if let Some(origin) = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
        if !origin.is_empty() {
            let target_host_raw = headers
                .get("x-forwarded-host")
                .and_then(|v| v.to_str().ok())
                .or_else(|| headers.get(header::HOST).and_then(|v| v.to_str().ok()))
                .and_then(|s| s.split(',').next())
                .map(str::trim)
                .unwrap_or("");
            let target_host = normalize_host_header(target_host_raw);
            let origin_trimmed = origin.trim().trim_end_matches('/');
            let origin_allowed_cors = state
                .config
                .cors_origins
                .iter()
                .any(|o| o.trim().trim_end_matches('/').eq_ignore_ascii_case(origin_trimmed));

            let parsed_origin = url::Url::parse(origin).ok();
            let origin_hostname = parsed_origin
                .as_ref()
                .and_then(|u| u.host_str())
                .unwrap_or("")
                .to_string();
            let origin_host = parsed_origin
                .as_ref()
                .map(|u| match u.port() {
                    Some(p) => format!("{}:{}", u.host_str().unwrap_or(""), p),
                    None => u.host_str().unwrap_or("").to_string(),
                })
                .map(|h| normalize_host_header(&h))
                .unwrap_or_default();

            let same_host = !target_host.is_empty()
                && !origin_host.is_empty()
                && origin_host.eq_ignore_ascii_case(&target_host);

            // Allow local cross-port dev connections (e.g. localhost:3000 -> 127.0.0.1:8080)
            // when an explicit bearer/query token is presented rather than relying solely on cookies.
            let target_hostname = hostname_from_host_header(&target_host);
            let dev_loopback_token_ws = query_token.is_some()
                && is_loopback_hostname(&origin_hostname)
                && is_loopback_hostname(target_hostname);

            if !origin_allowed_cors && !same_host && !dev_loopback_token_ws {
                tracing::warn!(
                    origin = %origin,
                    target_host = %target_host_raw,
                    "Rejected WebSocket upgrade due to Origin mismatch"
                );
                return (StatusCode::FORBIDDEN, "Forbidden").into_response();
            }
        }
    }

    if state.ws.clients.len() >= state.ws.max_connections {
        return (StatusCode::SERVICE_UNAVAILABLE, "Server busy").into_response();
    }

    let cookies = parse_cookies(&headers);
    let token = query_token
        .or_else(|| cookies.get(SESSION_COOKIE_NAME).cloned())
        .unwrap_or_default();

    ws.max_message_size(64 * 1024)
        .on_upgrade(move |socket| handle_ws_connection(socket, state, token))
}

async fn handle_ws_connection(mut socket: WebSocket, state: AppState, token: String) {
    let Some((uid, _exp)) = state.auth.verify_access_token(&state.db, &token).await else {
        let _ = socket
            .send(Message::Close(Some(axum::extract::ws::CloseFrame {
                code: 4001,
                reason: "Unauthorized".into(),
            })))
            .await;
        return;
    };

    let Some(user) = state.auth.load_user_by_id(&state.db, uid).await else {
        let _ = socket
            .send(Message::Close(Some(axum::extract::ws::CloseFrame {
                code: 4001,
                reason: "Account not found".into(),
            })))
            .await;
        return;
    };

    if user.is_blocked {
        let _ = socket
            .send(Message::Close(Some(axum::extract::ws::CloseFrame {
                code: 4003,
                reason: "Account blocked".into(),
            })))
            .await;
        return;
    }
    if user.is_locked {
        let _ = socket
            .send(Message::Close(Some(axum::extract::ws::CloseFrame {
                code: 4003,
                reason: "Account locked".into(),
            })))
            .await;
        return;
    }
    if !state
        .auth
        .is_department_approved_for_user(&state.db, &user)
        .await
    {
        let _ = socket
            .send(Message::Close(Some(axum::extract::ws::CloseFrame {
                code: 4003,
                reason: "Department pending approval".into(),
            })))
            .await;
        return;
    }

    let (tx, mut rx) = mpsc::unbounded_channel::<WsCommand>();
    let token_hash = if token.starts_with("hs_") {
        Some(sha256_hex(token.as_bytes()))
    } else {
        None
    };

    let conn_id = state.ws.register_socket(user.clone(), token_hash, tx.clone());
    let initial_presence = json!({
        "type": "presence:update",
        "onlineUserIds": state.ws.get_online_user_ids(),
    })
    .to_string();
    let _ = tx.send(WsCommand::Text(initial_presence));

    let connected_at = Instant::now();
    let last_activity_secs = Arc::new(AtomicU64::new(0));
    let last_activity_writer = last_activity_secs.clone();

    let (mut ws_sender, mut ws_receiver) = socket.split();

    let mut writer_task = tokio::spawn(async move {
        let first_ping = tokio::time::Instant::now() + Duration::from_secs(30);
        let mut ping_interval = tokio::time::interval_at(first_ping, Duration::from_secs(30));
        ping_interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        loop {
            tokio::select! {
                cmd = rx.recv() => {
                    match cmd {
                        Some(WsCommand::Text(txt)) => {
                            if ws_sender.send(Message::Text(txt.into())).await.is_err() {
                                break;
                            }
                        }
                        Some(WsCommand::Pong(data)) => {
                            if ws_sender.send(Message::Pong(data.into())).await.is_err() {
                                break;
                            }
                        }
                        Some(WsCommand::Close(code, reason)) => {
                            let _ = ws_sender.send(Message::Close(Some(axum::extract::ws::CloseFrame {
                                code,
                                reason: reason.into(),
                            }))).await;
                            let _ = ws_sender.flush().await;
                            break;
                        }
                        None => break,
                    }
                }
                _ = ping_interval.tick() => {
                    let elapsed = connected_at.elapsed().as_secs();
                    let last = last_activity_writer.load(Ordering::Relaxed);
                    if elapsed.saturating_sub(last) > 75 {
                        let _ = ws_sender.close().await;
                        break;
                    }
                    if ws_sender.send(Message::Ping(Vec::new().into())).await.is_err() {
                        break;
                    }
                }
            }
        }
    });

    let read_loop = async {
        while let Some(frame_res) = ws_receiver.next().await {
            let frame = match frame_res {
                Ok(f) => f,
                Err(_) => break,
            };
            last_activity_secs.store(connected_at.elapsed().as_secs(), Ordering::Relaxed);
            match frame {
                Message::Text(txt) => {
                    if let Ok(parsed) = serde_json::from_str::<Value>(&txt) {
                        let msg_type = parsed.get("type").and_then(|v| v.as_str()).unwrap_or("");
                        if (msg_type == "typing:start" || msg_type == "typing:stop")
                            && parsed.get("channelId").and_then(|v| v.as_i64()).is_some()
                        {
                            let channel_id = parsed["channelId"].as_i64().unwrap();
                            let is_general = parsed
                                .get("channelIsGeneral")
                                .and_then(|v| v.as_bool())
                                .unwrap_or(false);
                            let citizen_hint = parsed.get("citizenId").and_then(|v| v.as_i64());

                            let (meta, members) = state
                                .ws
                                .ensure_room_cache(&state.db, channel_id, is_general, None)
                                .await;
                            if !can_user_emit_typing_from_cached_room(&user, &meta, &members, channel_id)
                            {
                                continue;
                            }
                            let target_citizen_id =
                                if meta.room_type == "general" || meta.room_type == "custom" {
                                    None
                                } else if user.role == "citizen" {
                                    Some(user.id)
                                } else {
                                    citizen_hint
                                };

                            let typing_payload = json!({
                                "type": msg_type,
                                "channelId": channel_id,
                                "userId": user.id,
                                "userName": user.name,
                                "userRole": user.role,
                                "citizenId": target_citizen_id,
                            })
                            .to_string();

                            for entry in state.ws.clients.iter() {
                                if entry.user.id == user.id {
                                    continue;
                                }
                                if can_user_receive_from_cached_room(
                                    &entry.user,
                                    &meta,
                                    &members,
                                    channel_id,
                                    target_citizen_id,
                                ) {
                                    WsHub::send_to_client(entry.value(), &typing_payload);
                                }
                            }
                        }
                    }
                }
                Message::Ping(data) => {
                    let _ = tx.send(WsCommand::Pong(data.to_vec()));
                }
                Message::Close(_) => break,
                _ => {}
            }
        }
    };

    tokio::select! {
        _ = read_loop => {
            writer_task.abort();
        }
        _ = &mut writer_task => {}
    }

    if let Some((uid, remaining)) = state.ws.unregister_socket(conn_id) {
        if remaining == 0 && !state.ws.clients.is_empty() {
            let stop_payload = json!({ "type": "typing:stop", "userId": uid }).to_string();
            for entry in state.ws.clients.iter() {
                WsHub::send_to_client(entry.value(), &stop_payload);
            }
        }
    }
}
