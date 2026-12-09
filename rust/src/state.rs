use reqwest::Client;
use tokio::sync::watch;

use crate::auth::AuthService;
use crate::config::AppConfig;
use crate::db::Database;
use crate::link_preview::LinkPreviewService;
use crate::rate_limit::RateLimiter;
use crate::storage::StorageService;
use crate::updater::UpdaterService;
use crate::ws::WsHub;

#[derive(Clone)]
pub struct AppState {
    pub config: AppConfig,
    pub db: Database,
    pub storage: StorageService,
    pub auth: AuthService,
    pub ws: WsHub,
    pub link_preview: LinkPreviewService,
    pub updater: UpdaterService,
    pub http: Client,
    pub global_limiter: RateLimiter,
    pub auth_limiter: RateLimiter,
    pub heavy_limiter: RateLimiter,
    pub shutdown_tx: watch::Sender<Option<i32>>,
}
