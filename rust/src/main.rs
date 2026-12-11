mod auth;
mod biometrics;
mod config;
mod crypto;
mod db;
mod error;
mod link_preview;
mod metadata;
mod notifications;
mod ocr;
mod rate_limit;
mod routes;
mod state;
mod storage;
mod validation;
mod ws;

use axum::{
    extract::{ConnectInfo, DefaultBodyLimit, MatchedPath, Request, State},
    http::{header, HeaderName, HeaderValue, Method},
    middleware::{self, Next},
    response::Response,
    routing::{delete, get, patch, post},
    Router,
};
use reqwest::Client;
use std::net::SocketAddr;
use std::time::{Duration, Instant};
use tokio::net::TcpListener;
use tower_http::{
    compression::CompressionLayer,
    cors::{AllowOrigin, CorsLayer},
    trace::TraceLayer,
};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use crate::auth::{extract_request_token, AuthService};
use crate::config::AppConfig;
use crate::crypto::sha256_hex;
use crate::db::Database;
use crate::link_preview::LinkPreviewService;
use crate::notifications::init_web_push;
use crate::rate_limit::{extract_client_ip, RateLimiter};
use crate::routes::{admin, auth as auth_routes, channels, community, media, push, static_assets};
use crate::state::AppState;
use crate::storage::StorageService;
use crate::ws::WsHub;

fn derive_rate_limit_subject(req: &Request) -> String {
    if let Some((token, _)) = extract_request_token(req.headers()) {
        let digest = sha256_hex(token.as_bytes());
        let short: String = digest.chars().take(16).collect();
        return format!("t:{}", short);
    }
    let remote = req
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map(|c| c.0.ip().to_string());
    let ip = extract_client_ip(req.headers(), remote.as_deref());
    format!("ip:{}", ip)
}

fn derive_ip_subject(req: &Request) -> String {
    let remote = req
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map(|c| c.0.ip().to_string());
    let ip = extract_client_ip(req.headers(), remote.as_deref());
    format!("ip:{}", ip)
}

fn should_skip_global_rate_limit(path: &str) -> bool {
    path == "/api/health"
        || path.starts_with("/api/uploads/")
        || path.starts_with("/api/logos/")
        || path.starts_with("/api/avatars/")
        || path.starts_with("/api/face-models/")
}

fn is_auth_mutation_route(path: &str) -> bool {
    matches!(
        path,
        "/api/auth/login"
            | "/api/auth/login-passcode"
            | "/api/auth/login-face"
            | "/api/auth/face-check"
            | "/api/auth/verify-device"
            | "/api/auth/verify-device/email-code"
            | "/api/auth/unlock"
            | "/api/auth/register"
            | "/api/auth/verify-department-account"
            | "/api/auth/register-department"
            | "/api/auth/forgot-password/face"
            | "/api/auth/forgot-password/email"
            | "/api/auth/reset-password/face"
            | "/api/auth/reset-password/email"
            | "/api/auth/reset-password/recovery-code"
            | "/api/auth/claim-admin"
    )
}

fn is_heavy_action_route(matched_or_path: &str, method: &Method) -> bool {
    if matched_or_path == "/api/channels/{slug}/messages" {
        return *method != Method::GET;
    }
    matches!(
        matched_or_path,
        "/api/link-preview"
            | "/api/auth/face-quality"
            | "/api/auth/face-reference"
            | "/api/auth/verify-face"
            | "/api/auth/devices/link"
            | "/api/auth/national-id/extract"
            | "/api/auth/national-id/verify"
            | "/api/auth/data-export-requests"
            | "/api/auth/my-data-export"
            | "/api/channels/{slug}/inquiries/{citizenId}/data-access/request"
            | "/api/users/lookup"
            | "/api/auth/transfer-candidates"
    )
}

async fn security_headers_middleware(req: Request, next: Next) -> Response {
    let path = req.uri().path().to_string();
    let sensitive = path.starts_with("/api/auth")
        || path.starts_with("/api/admin")
        || path.starts_with("/api/faces")
        || path.starts_with("/api/id-docs");

    let mut resp = next.run(req).await;
    let headers = resp.headers_mut();
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    headers.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    headers.insert(
        HeaderName::from_static("permissions-policy"),
        HeaderValue::from_static("camera=(self), microphone=(self), geolocation=()"),
    );
    if sensitive {
        headers.insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("private, no-store"),
        );
        headers.insert(header::PRAGMA, HeaderValue::from_static("no-cache"));
    }
    resp
}

fn sanitize_api_log_target(uri: &axum::http::Uri) -> String {
    let path = uri.path();
    let Some(query) = uri.query() else {
        return path.to_string();
    };
    let mut pairs = Vec::new();
    for (k, v) in url::form_urlencoded::parse(query.as_bytes()) {
        let lower = k.to_ascii_lowercase();
        if matches!(
            lower.as_str(),
            "token" | "sig" | "signature" | "exp" | "password" | "passcode" | "code" | "secret" | "key"
        ) {
            pairs.push(format!("{}=[redacted]", k));
        } else {
            pairs.push(format!("{}={}", k, v));
        }
    }
    if pairs.is_empty() {
        path.to_string()
    } else {
        format!("{}?{}", path, pairs.join("&"))
    }
}

async fn api_logging_middleware(req: Request, next: Next) -> Response {
    let raw_path = req.uri().path();
    if !raw_path.starts_with("/api/") {
        return next.run(req).await;
    }

    let started = Instant::now();
    let method = req.method().clone();
    let target = sanitize_api_log_target(req.uri());
    let remote = req
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map(|c| c.0.ip().to_string());
    let ip = extract_client_ip(req.headers(), remote.as_deref());
    let auth_state = if extract_request_token(req.headers()).is_some() {
        "session"
    } else {
        "anon"
    };

    let resp = next.run(req).await;
    let status = resp.status().as_u16();
    let elapsed_ms = started.elapsed().as_secs_f64() * 1000.0;

    if status >= 500 {
        tracing::error!(
            "[API] {} {} -> {} ({:.1}ms) auth={} ip={}",
            method,
            target,
            status,
            elapsed_ms,
            auth_state,
            ip
        );
    } else if status >= 400 {
        tracing::warn!(
            "[API] {} {} -> {} ({:.1}ms) auth={} ip={}",
            method,
            target,
            status,
            elapsed_ms,
            auth_state,
            ip
        );
    } else {
        tracing::info!(
            "[API] {} {} -> {} ({:.1}ms) auth={} ip={}",
            method,
            target,
            status,
            elapsed_ms,
            auth_state,
            ip
        );
    }

    resp
}

async fn rate_limit_middleware(
    State(state): State<AppState>,
    req: Request,
    next: Next,
) -> Response {
    let raw_path = req.uri().path().to_string();
    if !raw_path.starts_with("/api/") {
        return next.run(req).await;
    }

    let matched = req
        .extensions()
        .get::<MatchedPath>()
        .map(|m| m.as_str().to_string())
        .unwrap_or_else(|| raw_path.clone());
    let method = req.method().clone();

    let mut applied_headers = None;

    if !should_skip_global_rate_limit(&raw_path) {
        let subject = derive_rate_limit_subject(&req);
        match state.global_limiter.check(&subject) {
            Ok(info) => applied_headers = Some(info),
            Err(resp) => return resp,
        }
    }

    if is_auth_mutation_route(&raw_path) {
        let ip_subject = derive_ip_subject(&req);
        if let Err(resp) = state.auth_limiter.check(&ip_subject) {
            return resp;
        }
    }

    if is_heavy_action_route(&matched, &method) {
        let subject = derive_rate_limit_subject(&req);
        if let Err(resp) = state.heavy_limiter.check(&subject) {
            return resp;
        }
    }

    let mut resp = next.run(req).await;
    if let Some(info) = applied_headers {
        info.apply(resp.headers_mut(), false);
    }
    resp
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };

    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            sig.recv().await;
        } else {
            std::future::pending::<()>().await;
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let _ = dotenvy::dotenv();

    if crate::metadata::handle_cli_flags()? {
        return Ok(());
    }

    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "huduma_hub=info,tower_http=warn".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = AppConfig::from_env()?;
    let http = Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build()?;

    let db = Database::connect(&config).await?;
    db.init_schema_and_encryption().await?;
    let _ = db.cleanup_expired_auth_records().await;

    let storage = StorageService::new(&config, http.clone());
    storage.init().await?;
    let migrated_files = storage.migrate_local_storage_to_encrypted().await;
    if migrated_files > 0 {
        tracing::info!(
            "Encrypted {} legacy local storage file(s) at rest.",
            migrated_files
        );
    }

    let auth = AuthService::new();
    auth.init_secret(&db).await;

    let ws = WsHub::new(config.max_ws_connections);
    let link_preview = LinkPreviewService::new(http.clone());

    if init_web_push(&db).await.is_some() {
        tracing::info!("Web Push notifications ready.");
    }

    let global_limiter = RateLimiter::new(60, 300, "api");
    let auth_limiter = RateLimiter::new(600, 40, "auth");
    let heavy_limiter = RateLimiter::new(60, 60, "heavy");

    let state = AppState {
        config: config.clone(),
        db: db.clone(),
        storage,
        auth,
        ws: ws.clone(),
        link_preview,
        http,
        global_limiter: global_limiter.clone(),
        auth_limiter: auth_limiter.clone(),
        heavy_limiter: heavy_limiter.clone(),
    };

    // Background auth/rate-limiter cleanup every 15 minutes
    {
        let db_bg = db.clone();
        let g_lim = global_limiter.clone();
        let a_lim = auth_limiter.clone();
        let h_lim = heavy_limiter.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_secs(15 * 60));
            interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
            loop {
                interval.tick().await;
                let _ = db_bg.cleanup_expired_auth_records().await;
                g_lim.sweep_expired();
                a_lim.sweep_expired();
                h_lim.sweep_expired();
            }
        });
    }

    let allowed_origins: Vec<HeaderValue> = config
        .cors_origins
        .iter()
        .filter_map(|o| HeaderValue::from_str(o).ok())
        .collect();

    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(allowed_origins))
        .allow_credentials(true)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([
            header::AUTHORIZATION,
            header::CONTENT_TYPE,
            header::CACHE_CONTROL,
            header::PRAGMA,
            HeaderName::from_static("x-device-id"),
            HeaderName::from_static("x-requested-with"),
        ]);

    let api_router = Router::new()
        // Health & stored asset delivery
        .route("/api/health", get(media::health))
        .route("/api/logos/{filename}", get(media::serve_logo))
        .route("/api/avatars/{filename}", get(media::serve_avatar))
        .route("/api/face-models/{filename}", get(media::serve_face_model))
        .route("/api/faces/{filename}", get(media::serve_face_file))
        .route("/api/id-docs/{filename}", get(media::serve_id_doc_file))
        .route("/api/uploads/{filename}", get(media::serve_upload_file))
        // Bootstrap & authentication
        .route("/api/auth/bootstrap-status", get(auth_routes::bootstrap_status))
        .route("/api/auth/claim-admin", post(auth_routes::claim_admin))
        .route("/api/auth/register", post(auth_routes::register_citizen))
        .route(
            "/api/auth/verify-department-account",
            post(auth_routes::verify_department_account),
        )
        .route(
            "/api/auth/register-department",
            post(auth_routes::register_department),
        )
        .route("/api/auth/login", post(auth_routes::login))
        .route("/api/auth/login-passcode", post(auth_routes::login_passcode))
        .route("/api/auth/face-check", post(auth_routes::face_check))
        .route("/api/auth/login-face", post(auth_routes::login_face))
        .route(
            "/api/auth/verify-device/email-code",
            post(auth_routes::verify_device_email_code),
        )
        .route("/api/auth/verify-device", post(auth_routes::verify_device))
        .route("/api/auth/unlock", post(auth_routes::unlock_account))
        .route(
            "/api/auth/forgot-password/face",
            post(auth_routes::forgot_password_face),
        )
        .route(
            "/api/auth/reset-password/face",
            post(auth_routes::reset_password_face),
        )
        .route(
            "/api/auth/forgot-password/email",
            post(auth_routes::forgot_password_email),
        )
        .route(
            "/api/auth/reset-password/email",
            post(auth_routes::reset_password_email),
        )
        .route(
            "/api/auth/reset-password/recovery-code",
            post(auth_routes::reset_password_recovery_code),
        )
        .route("/api/auth/session", get(auth_routes::get_session))
        .route("/api/auth/logout", post(auth_routes::logout))
        .route("/api/auth/me", get(auth_routes::get_me))
        .route("/api/link-preview", get(auth_routes::link_preview))
        // User profile, biometrics & device security
        .route(
            "/api/auth/avatar",
            post(auth_routes::upload_avatar).delete(auth_routes::delete_avatar),
        )
        .route("/api/auth/face-quality", post(auth_routes::check_face_quality))
        .route(
            "/api/auth/face-reference",
            post(auth_routes::set_face_reference).delete(auth_routes::delete_face_reference),
        )
        .route(
            "/api/auth/face-verifications",
            get(auth_routes::list_face_verifications),
        )
        .route("/api/auth/verify-face", post(auth_routes::verify_face))
        .route("/api/auth/security", get(auth_routes::get_security_status))
        .route("/api/auth/sessions", get(auth_routes::list_sessions))
        .route(
            "/api/auth/devices/link",
            post(auth_routes::link_current_device),
        )
        .route("/api/auth/sessions/{id}", delete(auth_routes::revoke_session))
        .route(
            "/api/auth/sessions/revoke-others",
            post(auth_routes::revoke_other_sessions),
        )
        .route("/api/auth/devices/{id}", delete(auth_routes::unlink_device))
        .route(
            "/api/auth/account/lock",
            post(auth_routes::panic_lock_account),
        )
        .route(
            "/api/auth/security/recovery-email",
            patch(auth_routes::update_recovery_email),
        )
        .route(
            "/api/auth/security/recovery-codes",
            post(auth_routes::rotate_recovery_codes),
        )
        .route(
            "/api/auth/security/change-password",
            post(auth_routes::change_password),
        )
        .route(
            "/api/auth/security/passcode",
            patch(auth_routes::update_passcode),
        )
        .route(
            "/api/auth/preferences",
            patch(auth_routes::update_preferences),
        )
        .route(
            "/api/auth/phone-change-requests",
            get(auth_routes::list_phone_change_requests),
        )
        .route(
            "/api/auth/phone-change-request",
            post(auth_routes::create_phone_change_request),
        )
        .route(
            "/api/auth/phone-change-requests/{id}",
            delete(auth_routes::cancel_phone_change_request),
        )
        .route(
            "/api/auth/national-id/status",
            get(auth_routes::get_national_id_status),
        )
        .route(
            "/api/auth/national-id/extract",
            post(auth_routes::extract_national_id_details),
        )
        .route(
            "/api/auth/national-id/verify",
            post(auth_routes::verify_national_id),
        )
        .route(
            "/api/auth/national-id/requests/{id}",
            delete(auth_routes::cancel_national_id_request),
        )
        .route(
            "/api/auth/transfer-candidates",
            get(auth_routes::get_transfer_candidates),
        )
        .route("/api/auth/account", delete(auth_routes::delete_own_account))
        .route(
            "/api/auth/data-export-requests",
            get(auth_routes::list_data_export_requests)
                .post(auth_routes::create_data_export_request),
        )
        .route(
            "/api/auth/data-export-requests/{id}",
            delete(auth_routes::cancel_data_export_request),
        )
        .route(
            "/api/auth/my-data-export",
            get(auth_routes::download_my_data_export),
        )
        // Channels, inquiries, messaging & department management
        .route("/api/public/departments/{slug}", get(channels::public_department))
        .route("/api/channels", get(channels::list_channels))
        .route(
            "/api/channels/subscriptions",
            post(channels::save_subscriptions),
        )
        .route(
            "/api/departments/{slug}/join",
            post(channels::join_department).delete(channels::leave_department),
        )
        .route(
            "/api/departments/{slug}/my-chats",
            delete(channels::clear_my_department_chats),
        )
        .route(
            "/api/departments/{slug}/settings",
            get(channels::get_department_settings).patch(channels::update_department_settings),
        )
        .route(
            "/api/channels/{slug}/rules",
            get(channels::get_channel_rules).patch(channels::update_channel_rules),
        )
        .route(
            "/api/channels/{slug}/inquiries",
            get(channels::list_channel_inquiries),
        )
        .route(
            "/api/channels/{slug}/participants",
            get(channels::list_channel_participants),
        )
        .route(
            "/api/channels/{slug}/messages",
            get(channels::list_channel_messages).post(channels::post_channel_message),
        )
        .route(
            "/api/messages/{id}/reactions",
            post(channels::toggle_reaction),
        )
        .route(
            "/api/messages/{id}/media",
            delete(channels::delete_message_media),
        )
        .route(
            "/api/messages/{id}",
            patch(channels::edit_message).delete(channels::delete_message),
        )
        .route(
            "/api/messages/{id}/pin",
            patch(channels::toggle_pin_message),
        )
        .route(
            "/api/channels/{slug}/inquiries/{citizenId}/status",
            patch(channels::update_inquiry_status),
        )
        .route(
            "/api/channels/{slug}/officers",
            get(channels::list_channel_officers),
        )
        .route(
            "/api/channels/{slug}/inquiries/{citizenId}/triage",
            patch(channels::triage_inquiry),
        )
        .route(
            "/api/channels/{slug}/inquiries/{citizenId}/face-verifications",
            get(channels::list_inquiry_face_verifications),
        )
        .route(
            "/api/channels/{slug}/inquiries/{citizenId}/data-access/request",
            post(channels::request_citizen_data_access),
        )
        .route(
            "/api/channels/{slug}/inquiries/{citizenId}/data-access/{requestId}/revoke",
            post(channels::revoke_citizen_data_access),
        )
        .route(
            "/api/channels/{slug}/inquiries/{citizenId}/face-verification/request",
            post(channels::request_inquiry_face_verification),
        )
        .route(
            "/api/channels/{slug}/inquiries/{citizenId}/face-verification/submit",
            post(channels::submit_inquiry_face_verification),
        )
        .route(
            "/api/channels/{slug}/inquiries/{citizenId}/face-verification/{verificationId}",
            patch(channels::review_inquiry_face_verification),
        )
        .route(
            "/api/departments/{slug}/managers",
            post(channels::add_department_manager).get(channels::list_department_managers),
        )
        .route(
            "/api/departments/{slug}/managers/{userId}",
            delete(channels::remove_department_manager),
        )
        // Web Push subscriptions
        .route("/api/push/vapid-public-key", get(push::vapid_public_key))
        .route("/api/push/subscribe", post(push::subscribe_push))
        .route("/api/push/unsubscribe", post(push::unsubscribe_push))
        .route("/api/push/test", post(push::test_push))
        // Administration & compliance
        .route("/api/admin/overview", get(admin::overview))
        .route(
            "/api/admin/department-signup",
            patch(admin::update_department_signup),
        )
        .route("/api/admin/media-limit", patch(admin::update_media_limit))
        .route("/api/admin/centre", patch(admin::update_centre))
        .route(
            "/api/admin/centre/logo",
            post(admin::upload_centre_logo).delete(admin::delete_centre_logo),
        )
        .route(
            "/api/admin/centre/hero-image",
            post(admin::upload_hero_image).delete(admin::delete_hero_image),
        )
        .route(
            "/api/admin/phone-change-requests/{id}/approve",
            post(admin::approve_phone_change),
        )
        .route(
            "/api/admin/phone-change-requests/{id}/deny",
            post(admin::deny_phone_change),
        )
        .route(
            "/api/admin/national-id-verifications/{id}/approve",
            post(admin::approve_national_id),
        )
        .route(
            "/api/admin/national-id-verifications/{id}/reject",
            post(admin::reject_national_id),
        )
        .route(
            "/api/admin/data-export-requests/{id}/approve",
            post(admin::approve_data_export),
        )
        .route(
            "/api/admin/data-export-requests/{id}/reject",
            post(admin::reject_data_export),
        )
        .route(
            "/api/admin/department-data-access/{id}/revoke",
            post(admin::revoke_department_data_access),
        )
        .route("/api/users/lookup", get(admin::lookup_user))
        .route("/api/admin/departments", post(admin::create_department))
        .route(
            "/api/admin/departments/{id}/approve",
            post(admin::approve_department),
        )
        .route(
            "/api/admin/departments/{id}/deny",
            post(admin::deny_department),
        )
        .route(
            "/api/admin/departments/{id}",
            patch(admin::update_department).delete(admin::delete_department),
        )
        .route("/api/admin/users", post(admin::create_user))
        .route(
            "/api/admin/users/{id}",
            patch(admin::update_user).delete(admin::delete_user),
        )
        .route(
            "/api/admin/messages/{id}",
            delete(admin::delete_admin_message),
        )
        .route("/api/admin/broadcast", post(admin::broadcast_announcement))
        .route(
            "/api/admin/compliance-audit",
            get(admin::get_compliance_audit),
        )
        .route(
            "/api/admin/config",
            get(admin::get_config).patch(admin::patch_config),
        )
        .route("/api/admin/chatrooms", post(admin::create_chatroom))
        .route(
            "/api/admin/chatrooms/{id}",
            patch(admin::update_chatroom).delete(admin::delete_chatroom),
        )
        .route(
            "/api/admin/chatrooms/{id}/members",
            get(admin::list_chatroom_members).post(admin::add_chatroom_members),
        )
        .route(
            "/api/admin/chatrooms/{id}/members/{userId}",
            delete(admin::remove_chatroom_member),
        )
        // Posters & community events
        .route(
            "/api/posters/config",
            get(community::get_poster_config)
                .patch(community::patch_poster_config)
                .delete(community::delete_poster_config),
        )
        .route("/api/events", get(community::list_public_events))
        .route("/api/events/{id}/rsvp", post(community::toggle_event_rsvp))
        .route(
            "/api/admin/events",
            get(community::list_admin_events).post(community::create_event),
        )
        .route(
            "/api/admin/events/{id}",
            patch(community::update_event).delete(community::delete_event),
        )
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            rate_limit_middleware,
        ));

    let http_router = Router::new()
        .merge(api_router)
        .route("/docs", get(static_assets::serve_docs_root))
        .route("/docs/", get(static_assets::serve_docs_root))
        .route("/docs/{*path}", get(static_assets::serve_docs_wildcard))
        .fallback(static_assets::spa_fallback)
        .layer(DefaultBodyLimit::max(260 * 1024 * 1024))
        .layer(middleware::from_fn(api_logging_middleware))
        .layer(middleware::from_fn(security_headers_middleware))
        .layer(cors)
        .layer(CompressionLayer::new());

    let app = Router::new()
        .route("/ws", get(ws::ws_handler))
        .merge(http_router)
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let bind_addr = SocketAddr::from(([0, 0, 0, 0], config.port));
    let listener = TcpListener::bind(bind_addr).await?;
    tracing::info!(
        "{} v{} (publisher={}, target={}, profile={}) listening on http://0.0.0.0:{} (db={}, storage={})",
        crate::metadata::PRODUCT_NAME,
        crate::metadata::APP_VERSION,
        crate::metadata::PUBLISHER_NAME,
        crate::metadata::BUILD_TARGET,
        crate::metadata::BUILD_PROFILE,
        config.port,
        db.driver_name(),
        config.s3.as_ref().map(|_| "s3").unwrap_or("local")
    );

    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await?;

    ws.close_all();
    db.close().await;

    Ok(())
}
