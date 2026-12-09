pub mod helpers;
pub mod models;

use anyhow::Context;
use chrono::Utc;
use deadpool_postgres::{Config as PgConfig, ManagerConfig, Pool, RecyclingMethod};
use rusqlite::{types::Value as SqliteValue, Connection};
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};
use tokio::sync::RwLock;
use tokio_postgres::{types::Type as PgType, NoTls, Row as PgRow};

use crate::config::{AppConfig, DbDriver};
use crate::crypto::{
    configure_encryption_master_secret, decrypt_text, encrypt_text, is_encrypted_text_envelope,
    is_encryption_key_configured, random_hex,
};
use models::*;

#[derive(Clone, Debug)]
pub enum DbVal {
    Text(String),
    OptText(Option<String>),
    Int(i64),
    OptInt(Option<i64>),
    BigInt(i64),
    Bool(bool),
    Null,
}

impl DbVal {
    pub fn opt_str(v: Option<&str>) -> Self {
        match v {
            Some(s) => DbVal::Text(s.to_string()),
            None => DbVal::Null,
        }
    }
}

pub struct DbRow {
    inner: DbRowInner,
}

enum DbRowInner {
    Sqlite(HashMap<String, SqliteCell>),
    Postgres(PgRow),
}

#[derive(Clone)]
enum SqliteCell {
    Null,
    Int(i64),
    Text(String),
}

impl DbRow {
    pub fn get_i64(&self, col: &str) -> i64 {
        self.get_opt_i64(col).unwrap_or(0)
    }

    pub fn get_opt_i64(&self, col: &str) -> Option<i64> {
        match &self.inner {
            DbRowInner::Sqlite(map) => match map.get(col) {
                Some(SqliteCell::Int(n)) => Some(*n),
                Some(SqliteCell::Text(s)) => s.parse::<i64>().ok(),
                _ => None,
            },
            DbRowInner::Postgres(row) => {
                let Ok(idx) = row.try_get::<_, Option<i64>>(col) else {
                    return row.try_get::<_, Option<i32>>(col).ok().flatten().map(|n| n as i64);
                };
                idx
            }
        }
    }

    pub fn get_bool(&self, col: &str) -> bool {
        match &self.inner {
            DbRowInner::Sqlite(map) => match map.get(col) {
                Some(SqliteCell::Int(n)) => *n != 0,
                Some(SqliteCell::Text(s)) => s == "1" || s.eq_ignore_ascii_case("true"),
                _ => false,
            },
            DbRowInner::Postgres(row) => row
                .try_get::<_, Option<bool>>(col)
                .ok()
                .flatten()
                .unwrap_or(false),
        }
    }

    pub fn get_string(&self, col: &str) -> String {
        self.get_opt_string(col).unwrap_or_default()
    }

    pub fn get_opt_string(&self, col: &str) -> Option<String> {
        match &self.inner {
            DbRowInner::Sqlite(map) => match map.get(col) {
                Some(SqliteCell::Text(s)) => Some(s.clone()),
                Some(SqliteCell::Int(n)) => Some(n.to_string()),
                _ => None,
            },
            DbRowInner::Postgres(row) => {
                for (i, c) in row.columns().iter().enumerate() {
                    if c.name() == col {
                        return match *c.type_() {
                            PgType::INT4 => row.try_get::<_, Option<i32>>(i).ok().flatten().map(|n| n.to_string()),
                            PgType::INT8 => row.try_get::<_, Option<i64>>(i).ok().flatten().map(|n| n.to_string()),
                            PgType::BOOL => row.try_get::<_, Option<bool>>(i).ok().flatten().map(|b| b.to_string()),
                            _ => row.try_get::<_, Option<String>>(i).ok().flatten(),
                        };
                    }
                }
                None
            }
        }
    }

    pub fn get_dec_string(&self, col: &str) -> String {
        decrypt_text(&self.get_string(col))
    }

    pub fn get_dec_opt_string(&self, col: &str) -> Option<String> {
        self.get_opt_string(col).map(|s| decrypt_text(&s))
    }
}

#[derive(Clone)]
pub struct Database {
    driver: DbDriver,
    sqlite: Option<Arc<Mutex<Connection>>>,
    pg: Option<Pool>,
    sqlite_path: String,
    config_cache: Arc<RwLock<Option<(i64, HashMap<String, String>)>>>,
}

impl Database {
    pub fn driver(&self) -> &DbDriver {
        &self.driver
    }

    pub fn driver_name(&self) -> &'static str {
        match self.driver {
            DbDriver::Sqlite => "sqlite",
            DbDriver::Postgres => "postgres",
        }
    }

    pub fn sqlite_path(&self) -> Option<&str> {
        if self.driver == DbDriver::Sqlite {
            Some(&self.sqlite_path)
        } else {
            None
        }
    }

    pub async fn connect(cfg: &AppConfig) -> anyhow::Result<Self> {
        match cfg.db_driver {
            DbDriver::Sqlite => {
                if let Some(parent) = cfg.sqlite_db_path.parent() {
                    tokio::fs::create_dir_all(parent).await?;
                }
                let path = cfg.sqlite_db_path.clone();
                let path_str = path.to_string_lossy().to_string();
                let conn = tokio::task::spawn_blocking(move || -> anyhow::Result<Connection> {
                    let conn = Connection::open(&path)?;
                    conn.execute_batch(
                        "
                        PRAGMA journal_mode = WAL;
                        PRAGMA foreign_keys = ON;
                        PRAGMA busy_timeout = 5000;
                        PRAGMA synchronous = NORMAL;
                        PRAGMA temp_store = MEMORY;
                        PRAGMA cache_size = -64000;
                        PRAGMA mmap_size = 268435456;
                        PRAGMA wal_autocheckpoint = 1000;
                        PRAGMA journal_size_limit = 67108864;
                        ",
                    )?;
                    Ok(conn)
                })
                .await??;

                Ok(Self {
                    driver: DbDriver::Sqlite,
                    sqlite: Some(Arc::new(Mutex::new(conn))),
                    pg: None,
                    sqlite_path: path_str,
                    config_cache: Arc::new(RwLock::new(None)),
                })
            }
            DbDriver::Postgres => {
                let mut pg_cfg = PgConfig::new();
                if let Ok(url) = std::env::var("DATABASE_URL") {
                    if !url.trim().is_empty() {
                        pg_cfg.url = Some(url.trim().to_string());
                    }
                }
                if pg_cfg.url.is_none() {
                    pg_cfg.host = std::env::var("PGHOST").or_else(|_| std::env::var("SQL_HOST")).ok();
                    pg_cfg.user = std::env::var("PGUSER").or_else(|_| std::env::var("SQL_USER")).ok();
                    pg_cfg.password = std::env::var("PGPASSWORD").or_else(|_| std::env::var("SQL_PASSWORD")).ok();
                    pg_cfg.dbname = std::env::var("PGDATABASE").or_else(|_| std::env::var("SQL_DB_NAME")).ok();
                    pg_cfg.port = std::env::var("PGPORT").ok().and_then(|s| s.parse().ok());
                }
                pg_cfg.manager = Some(ManagerConfig {
                    recycling_method: RecyclingMethod::Fast,
                });
                let pool = pg_cfg.create_pool(Some(deadpool_postgres::Runtime::Tokio1), NoTls)?;
                let client = pool.get().await.context("Failed to connect to PostgreSQL")?;
                client.simple_query("SELECT 1").await?;
                Ok(Self {
                    driver: DbDriver::Postgres,
                    sqlite: None,
                    pg: Some(pool),
                    sqlite_path: String::new(),
                    config_cache: Arc::new(RwLock::new(None)),
                })
            }
        }
    }

    pub async fn query(&self, sql: &str, params: &[DbVal]) -> anyhow::Result<Vec<DbRow>> {
        match self.driver {
            DbDriver::Sqlite => {
                let arc = self.sqlite.as_ref().unwrap().clone();
                let sql_owned = sql.to_string();
                let vals: Vec<SqliteValue> = params.iter().map(to_sqlite_val).collect();
                tokio::task::spawn_blocking(move || -> anyhow::Result<Vec<DbRow>> {
                    let conn = arc.lock().map_err(|e| anyhow::anyhow!("SQLite lock error: {}", e))?;
                    let mut stmt = conn.prepare(&sql_owned)?;
                    let col_names: Vec<String> =
                        stmt.column_names().iter().map(|s| s.to_string()).collect();
                    let param_refs: Vec<&dyn rusqlite::ToSql> =
                        vals.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
                    let mut rows_iter = stmt.query(param_refs.as_slice())?;
                    let mut out = Vec::new();
                    while let Some(row) = rows_iter.next()? {
                        let mut map = HashMap::with_capacity(col_names.len());
                        for (i, name) in col_names.iter().enumerate() {
                            let val_ref = row.get_ref(i)?;
                            let cell = match val_ref {
                                rusqlite::types::ValueRef::Null => SqliteCell::Null,
                                rusqlite::types::ValueRef::Integer(n) => SqliteCell::Int(n),
                                rusqlite::types::ValueRef::Real(f) => SqliteCell::Int(f as i64),
                                rusqlite::types::ValueRef::Text(b) => {
                                    SqliteCell::Text(String::from_utf8_lossy(b).into_owned())
                                }
                                rusqlite::types::ValueRef::Blob(b) => {
                                    SqliteCell::Text(hex::encode(b))
                                }
                            };
                            map.insert(name.clone(), cell);
                        }
                        out.push(DbRow {
                            inner: DbRowInner::Sqlite(map),
                        });
                    }
                    Ok(out)
                })
                .await?
            }
            DbDriver::Postgres => {
                let pool = self.pg.as_ref().unwrap();
                let client = pool.get().await?;
                let pg_params = PgParamVec::from_db_vals(params);
                let refs = pg_params.as_refs();
                let rows = client.query(sql, &refs).await?;
                Ok(rows
                    .into_iter()
                    .map(|r| DbRow {
                        inner: DbRowInner::Postgres(r),
                    })
                    .collect())
            }
        }
    }

    pub async fn query_one_opt(&self, sql: &str, params: &[DbVal]) -> anyhow::Result<Option<DbRow>> {
        let rows = self.query(sql, params).await?;
        Ok(rows.into_iter().next())
    }

    pub async fn execute(&self, sql: &str, params: &[DbVal]) -> anyhow::Result<u64> {
        match self.driver {
            DbDriver::Sqlite => {
                let arc = self.sqlite.as_ref().unwrap().clone();
                let sql_owned = sql.to_string();
                let vals: Vec<SqliteValue> = params.iter().map(to_sqlite_val).collect();
                tokio::task::spawn_blocking(move || -> anyhow::Result<u64> {
                    let conn = arc.lock().map_err(|e| anyhow::anyhow!("SQLite lock error: {}", e))?;
                    let param_refs: Vec<&dyn rusqlite::ToSql> =
                        vals.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
                    let changed = conn.execute(&sql_owned, param_refs.as_slice())?;
                    Ok(changed as u64)
                })
                .await?
            }
            DbDriver::Postgres => {
                let pool = self.pg.as_ref().unwrap();
                let client = pool.get().await?;
                let pg_params = PgParamVec::from_db_vals(params);
                let refs = pg_params.as_refs();
                let changed = client.execute(sql, &refs).await?;
                Ok(changed)
            }
        }
    }

    pub async fn insert_returning_id(&self, sql: &str, params: &[DbVal]) -> anyhow::Result<i64> {
        let row = self
            .query_one_opt(sql, params)
            .await?
            .ok_or_else(|| anyhow::anyhow!("Insert did not return id"))?;
        Ok(row.get_i64("id"))
    }

    pub async fn ping(&self) -> anyhow::Result<()> {
        match self.driver {
            DbDriver::Sqlite => {
                let _ = self.query("SELECT 1 AS ok", &[]).await?;
                Ok(())
            }
            DbDriver::Postgres => {
                let pool = self.pg.as_ref().unwrap();
                let client = pool.get().await?;
                client.simple_query("SELECT 1").await?;
                Ok(())
            }
        }
    }

    pub async fn create_online_backup(&self, backup_path: &Path) -> anyhow::Result<Option<u64>> {
        if self.driver == DbDriver::Postgres {
            self.ping().await?;
            return Ok(None);
        }
        if let Some(parent) = backup_path.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        let arc = self.sqlite.as_ref().unwrap().clone();
        let dest = backup_path.to_path_buf();
        tokio::task::spawn_blocking(move || -> anyhow::Result<u64> {
            let conn = arc.lock().map_err(|e| anyhow::anyhow!("SQLite lock: {}", e))?;
            let mut dest_conn = Connection::open(&dest)?;
            let backup = rusqlite::backup::Backup::new(&conn, &mut dest_conn)?;
            backup.run_to_completion(100, std::time::Duration::from_millis(10), None)?;
            drop(backup);
            drop(dest_conn);
            let meta = std::fs::metadata(&dest)?;
            Ok(meta.len())
        })
        .await?
        .map(Some)
    }

    pub async fn close(&self) {
        if let Some(arc) = &self.sqlite {
            let arc = arc.clone();
            let _ = tokio::task::spawn_blocking(move || {
                if let Ok(conn) = arc.lock() {
                    let _ = conn.execute_batch("PRAGMA optimize; PRAGMA wal_checkpoint(TRUNCATE);");
                }
            })
            .await;
        }
    }

    pub async fn init_schema_and_encryption(&self) -> anyhow::Result<()> {
        match self.driver {
            DbDriver::Sqlite => self.init_sqlite_schema().await?,
            DbDriver::Postgres => self.init_postgres_schema().await?,
        }
        self.init_encryption_key_in_db().await?;
        let migrated = self.migrate_plaintext_records_to_encrypted().await?;
        if migrated > 0 {
            tracing::info!("Encrypted {} legacy plaintext database rows at rest.", migrated);
        }
        Ok(())
    }

    async fn init_sqlite_schema(&self) -> anyhow::Result<()> {
        let arc = self.sqlite.as_ref().unwrap().clone();
        tokio::task::spawn_blocking(move || -> anyhow::Result<()> {
            let conn = arc.lock().map_err(|e| anyhow::anyhow!("SQLite lock: {}", e))?;
            conn.execute_batch(SQLITE_SCHEMA_DDL)?;
            ensure_sqlite_cols(&conn)?;
            conn.execute_batch(SQLITE_INDEXES_DDL)?;
            conn.execute_batch("PRAGMA optimize;")?;
            Ok(())
        })
        .await?
    }

    async fn init_postgres_schema(&self) -> anyhow::Result<()> {
        let pool = self.pg.as_ref().unwrap();
        let client = pool.get().await?;
        client.batch_execute(POSTGRES_SCHEMA_DDL).await?;
        Ok(())
    }

    async fn init_encryption_key_in_db(&self) -> anyhow::Result<()> {
        if is_encryption_key_configured() {
            return Ok(());
        }
        if let Some(row) = self
            .query_one_opt(
                "SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1",
                &[],
            )
            .await?
        {
            let v = row.get_string("value");
            if !v.trim().is_empty() {
                configure_encryption_master_secret(&v);
                return Ok(());
            }
        }
        let generated = random_hex(32);
        self.execute(
            "INSERT INTO app_config (key, value) VALUES ('system_encryption_key', $1) ON CONFLICT (key) DO NOTHING",
            &[DbVal::Text(generated.clone())],
        )
        .await?;
        if let Some(row) = self
            .query_one_opt(
                "SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1",
                &[],
            )
            .await?
        {
            let v = row.get_string("value");
            configure_encryption_master_secret(if v.trim().is_empty() { &generated } else { &v });
        } else {
            configure_encryption_master_secret(&generated);
        }
        Ok(())
    }

    pub async fn invalidate_app_config_cache(&self) {
        let mut guard = self.config_cache.write().await;
        *guard = None;
    }

    pub async fn get_app_config_map(&self) -> anyhow::Result<HashMap<String, String>> {
        let now = Utc::now().timestamp_millis();
        {
            let guard = self.config_cache.read().await;
            if let Some((expires_at, map)) = &*guard {
                if *expires_at > now {
                    return Ok(map.clone());
                }
            }
        }

        let rows = self.query("SELECT key, value FROM app_config", &[]).await?;
        let mut map = HashMap::new();
        for r in rows {
            let k = r.get_string("key");
            if k == "system_encryption_key" {
                continue;
            }
            map.insert(k, r.get_string("value"));
        }
        let mut guard = self.config_cache.write().await;
        *guard = Some((now + 15_000, map.clone()));
        Ok(map)
    }

    pub async fn set_app_config_value(&self, key: &str, value: &str) -> anyhow::Result<()> {
        self.execute(
            "INSERT INTO app_config (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
            &[DbVal::Text(key.to_string()), DbVal::Text(value.to_string())],
        )
        .await?;
        self.invalidate_app_config_cache().await;
        Ok(())
    }

    pub async fn get_department_by_slug(&self, slug: &str) -> anyhow::Result<Option<DepartmentRow>> {
        let row = self
            .query_one_opt("SELECT * FROM departments WHERE slug = $1 LIMIT 1", &[DbVal::Text(slug.to_string())])
            .await?;
        Ok(row.map(|r| row_to_department(&r)))
    }

    pub async fn get_department_by_id(&self, id: i64) -> anyhow::Result<Option<DepartmentRow>> {
        let row = self
            .query_one_opt("SELECT * FROM departments WHERE id = $1 LIMIT 1", &[DbVal::Int(id)])
            .await?;
        Ok(row.map(|r| row_to_department(&r)))
    }

    pub async fn cleanup_expired_auth_records(&self) -> anyhow::Result<()> {
        let now_sec = Utc::now().timestamp();
        let now_iso = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
        let _ = self
            .execute("DELETE FROM user_sessions WHERE expires_at < $1", &[DbVal::BigInt(now_sec)])
            .await;
        let _ = self
            .execute("DELETE FROM password_reset_tokens WHERE expires_at < $1", &[DbVal::Text(now_iso)])
            .await;
        Ok(())
    }

    async fn migrate_plaintext_records_to_encrypted(&self) -> anyhow::Result<usize> {
        let cfg = self.get_app_config_map().await?;
        if cfg.get("at_rest_encryption_v1").map(|s| s.as_str()) == Some("done") {
            return Ok(0);
        }
        let mut migrated = 0usize;

        // 1. Departments sensitive text columns
        let depts = self.query("SELECT id, description, rules, company_email, company_phone, registration_number, office_location, services_offered FROM departments", &[]).await?;
        for r in depts {
            let id = r.get_i64("id");
            let desc = r.get_string("description");
            let rules = r.get_string("rules");
            let ce = r.get_opt_string("company_email");
            let cp = r.get_opt_string("company_phone");
            let reg = r.get_opt_string("registration_number");
            let loc = r.get_opt_string("office_location");
            let srv = r.get_string("services_offered");
            let needs = (!desc.is_empty() && !is_encrypted_text_envelope(&desc))
                || (!rules.is_empty() && !is_encrypted_text_envelope(&rules))
                || ce.as_ref().is_some_and(|s| !s.is_empty() && !is_encrypted_text_envelope(s))
                || cp.as_ref().is_some_and(|s| !s.is_empty() && !is_encrypted_text_envelope(s))
                || reg.as_ref().is_some_and(|s| !s.is_empty() && !is_encrypted_text_envelope(s))
                || loc.as_ref().is_some_and(|s| !s.is_empty() && !is_encrypted_text_envelope(s))
                || (!srv.is_empty() && !is_encrypted_text_envelope(&srv));
            if needs {
                let keep_enc = |s: &str| {
                    if s.is_empty() || is_encrypted_text_envelope(s) {
                        s.to_string()
                    } else {
                        encrypt_text(s)
                    }
                };
                let keep_opt = |o: &Option<String>| {
                    o.as_ref().map(|s| keep_enc(s))
                };
                self.execute(
                    "UPDATE departments SET description=$1, rules=$2, company_email=$3, company_phone=$4, registration_number=$5, office_location=$6, services_offered=$7 WHERE id=$8",
                    &[
                        DbVal::Text(keep_enc(&desc)),
                        DbVal::Text(keep_enc(&rules)),
                        DbVal::OptText(keep_opt(&ce)),
                        DbVal::OptText(keep_opt(&cp)),
                        DbVal::OptText(keep_opt(&reg)),
                        DbVal::OptText(keep_opt(&loc)),
                        DbVal::Text(keep_enc(&srv)),
                        DbVal::Int(id),
                    ],
                )
                .await?;
                migrated += 1;
            }
        }

        // 2. Users location
        let user_rows = self.query("SELECT id, location FROM users", &[]).await?;
        for r in user_rows {
            let loc = r.get_string("location");
            if !loc.is_empty() && !is_encrypted_text_envelope(&loc) {
                self.execute(
                    "UPDATE users SET location=$1 WHERE id=$2",
                    &[DbVal::Text(encrypt_text(&loc)), DbVal::Int(r.get_i64("id"))],
                )
                .await?;
                migrated += 1;
            }
        }

        // 3. Messages content & attachment_name
        let msg_rows = self.query("SELECT id, content, attachment_name FROM messages", &[]).await?;
        for r in msg_rows {
            let content = r.get_string("content");
            let aname = r.get_opt_string("attachment_name");
            let c_need = !content.is_empty() && !is_encrypted_text_envelope(&content);
            let a_need = aname.as_ref().is_some_and(|s| !s.is_empty() && !is_encrypted_text_envelope(s));
            if c_need || a_need {
                let nc = if c_need { encrypt_text(&content) } else { content };
                let na = if a_need {
                    aname.map(|s| encrypt_text(&s))
                } else {
                    aname
                };
                self.execute(
                    "UPDATE messages SET content=$1, attachment_name=$2 WHERE id=$3",
                    &[DbVal::Text(nc), DbVal::OptText(na), DbVal::Int(r.get_i64("id"))],
                )
                .await?;
                migrated += 1;
            }
        }

        // 4. Sensitive app_config keys
        for sk in ["smtp_pass", "vapid_private_key"] {
            if let Some(val) = cfg.get(sk) {
                if !val.is_empty() && !is_encrypted_text_envelope(val) {
                    self.set_app_config_value(sk, &encrypt_text(val)).await?;
                    migrated += 1;
                }
            }
        }

        self.set_app_config_value("at_rest_encryption_v1", "done").await?;
        Ok(migrated)
    }
}

pub fn row_to_department(r: &DbRow) -> DepartmentRow {
    DepartmentRow {
        id: r.get_i64("id"),
        slug: r.get_string("slug"),
        name: r.get_string("name"),
        short_code: r.get_string("short_code"),
        description: r.get_dec_string("description"),
        rules: r.get_dec_string("rules"),
        company_email: r.get_dec_opt_string("company_email"),
        company_phone: r.get_dec_opt_string("company_phone"),
        registration_number: r.get_dec_opt_string("registration_number"),
        office_location: r.get_dec_opt_string("office_location"),
        counter_number: r.get_string("counter_number"),
        floor_wing: r.get_string("floor_wing"),
        service_hours: r.get_string("service_hours"),
        services_offered: r.get_dec_string("services_offered"),
        logo_url: r.get_opt_string("logo_url"),
        icon_name: r.get_string("icon_name"),
        accent_color: r.get_string("accent_color"),
        room_type: r.get_string("room_type"),
        created_by_id: r.get_opt_i64("created_by_id"),
        is_general: r.get_bool("is_general"),
        is_public: r.get_bool("is_public"),
        is_approved: r.get_bool("is_approved"),
        is_blocked: r.get_bool("is_blocked"),
        requires_face_verification: r.get_bool("requires_face_verification"),
        created_at: r.get_string("created_at"),
    }
}

pub fn row_to_user(r: &DbRow) -> UserRow {
    UserRow {
        id: r.get_i64("id"),
        name: r.get_string("name"),
        email: r.get_string("email"),
        phone: r.get_string("phone"),
        national_id: r.get_string("national_id"),
        national_id_status: {
            let s = r.get_string("national_id_status");
            if s.is_empty() { "unverified".to_string() } else { s }
        },
        national_id_kind: r.get_string("national_id_kind"),
        national_id_verified_at: r.get_opt_string("national_id_verified_at"),
        national_id_verified_method: r.get_opt_string("national_id_verified_method"),
        national_id_card_url: r.get_opt_string("national_id_card_url"),
        location: r.get_dec_string("location"),
        recovery_email: r.get_string("recovery_email"),
        password_hash: r.get_string("password_hash"),
        passcode_hash: r.get_opt_string("passcode_hash"),
        role: r.get_string("role"),
        department_id: r.get_opt_i64("department_id"),
        pending_restore_role: r.get_opt_string("pending_restore_role"),
        permissions: r.get_string("permissions"),
        avatar_color: r.get_string("avatar_color"),
        avatar_url: r.get_opt_string("avatar_url"),
        face_reference_url: r.get_opt_string("face_reference_url"),
        face_captured_at: r.get_opt_string("face_captured_at"),
        email_notifications: r.get_bool("email_notifications"),
        push_notifications: r.get_bool("push_notifications"),
        is_blocked: r.get_bool("is_blocked"),
        failed_login_attempts: r.get_i64("failed_login_attempts"),
        locked_until: r.get_opt_string("locked_until"),
        lock_reason: r.get_string("lock_reason"),
        terms_accepted_at: r.get_opt_string("terms_accepted_at"),
        privacy_accepted_at: r.get_opt_string("privacy_accepted_at"),
        biometric_consent_at: r.get_opt_string("biometric_consent_at"),
        consent_version: r.get_string("consent_version"),
        created_at: r.get_string("created_at"),
    }
}

pub fn row_to_message(r: &DbRow) -> MessageRow {
    MessageRow {
        id: r.get_i64("id"),
        channel_id: r.get_i64("channel_id"),
        sender_id: r.get_i64("sender_id"),
        recipient_id: r.get_opt_i64("recipient_id"),
        citizen_id: r.get_opt_i64("citizen_id"),
        reply_to_message_id: r.get_opt_i64("reply_to_message_id"),
        send_as_department: r.get_bool("send_as_department"),
        content: r.get_dec_string("content"),
        attachment_url: r.get_opt_string("attachment_url"),
        attachment_name: r.get_dec_opt_string("attachment_name"),
        attachment_type: r.get_opt_string("attachment_type"),
        attachment_size: r.get_opt_i64("attachment_size"),
        client_temp_id: r.get_opt_string("client_temp_id"),
        status: r.get_string("status"),
        is_pinned: r.get_bool("is_pinned"),
        pinned_at: r.get_opt_string("pinned_at"),
        pinned_by_id: r.get_opt_i64("pinned_by_id"),
        created_at: r.get_string("created_at"),
        edited_at: r.get_opt_string("edited_at"),
    }
}

pub fn row_to_media_asset(r: &DbRow) -> MediaAssetRow {
    MediaAssetRow {
        id: r.get_i64("id"),
        message_id: r.get_i64("message_id"),
        channel_id: r.get_i64("channel_id"),
        sender_id: r.get_i64("sender_id"),
        recipient_id: r.get_opt_i64("recipient_id"),
        citizen_id: r.get_opt_i64("citizen_id"),
        media_kind: r.get_string("media_kind"),
        storage_filename: r.get_string("storage_filename"),
        original_name: r.get_dec_string("original_name"),
        mime_type: r.get_string("mime_type"),
        size_bytes: r.get_i64("size_bytes"),
        created_at: r.get_string("created_at"),
    }
}

pub fn row_to_event(r: &DbRow) -> CentreEventRow {
    CentreEventRow {
        id: r.get_i64("id"),
        title: r.get_dec_string("title"),
        summary: r.get_dec_string("summary"),
        category: r.get_string("category"),
        location: r.get_dec_string("location"),
        event_date: r.get_string("event_date"),
        start_time: r.get_string("start_time"),
        end_time: r.get_string("end_time"),
        is_all_day: r.get_bool("is_all_day"),
        requirements: r.get_dec_string("requirements"),
        cover_image_url: r.get_opt_string("cover_image_url"),
        accent_color: r.get_string("accent_color"),
        capacity: r.get_opt_i64("capacity"),
        linked_channel_id: r.get_opt_i64("linked_channel_id"),
        is_cancelled: r.get_bool("is_cancelled"),
        is_published: r.get_bool("is_published"),
        created_by_id: r.get_opt_i64("created_by_id"),
        created_at: r.get_string("created_at"),
        updated_at: r.get_string("updated_at"),
    }
}

fn to_sqlite_val(v: &DbVal) -> SqliteValue {
    match v {
        DbVal::Text(s) => SqliteValue::Text(s.clone()),
        DbVal::OptText(Some(s)) => SqliteValue::Text(s.clone()),
        DbVal::OptText(None) | DbVal::Null => SqliteValue::Null,
        DbVal::Int(n) | DbVal::BigInt(n) => SqliteValue::Integer(*n),
        DbVal::OptInt(Some(n)) => SqliteValue::Integer(*n),
        DbVal::OptInt(None) => SqliteValue::Null,
        DbVal::Bool(b) => SqliteValue::Integer(if *b { 1 } else { 0 }),
    }
}

enum PgOwnedVal {
    Text(Option<String>),
    Int4(Option<i32>),
    Int8(Option<i64>),
    Bool(Option<bool>),
}

struct PgParamVec {
    items: Vec<PgOwnedVal>,
}

impl PgParamVec {
    fn from_db_vals(params: &[DbVal]) -> Self {
        let items = params
            .iter()
            .map(|v| match v {
                DbVal::Text(s) => PgOwnedVal::Text(Some(s.clone())),
                DbVal::OptText(o) => PgOwnedVal::Text(o.clone()),
                DbVal::Int(n) => PgOwnedVal::Int4(Some(*n as i32)),
                DbVal::OptInt(o) => PgOwnedVal::Int4(o.map(|x| x as i32)),
                DbVal::BigInt(n) => PgOwnedVal::Int8(Some(*n)),
                DbVal::Bool(b) => PgOwnedVal::Bool(Some(*b)),
                DbVal::Null => PgOwnedVal::Text(None),
            })
            .collect();
        Self { items }
    }

    fn as_refs(&self) -> Vec<&(dyn tokio_postgres::types::ToSql + Sync)> {
        self.items
            .iter()
            .map(|item| match item {
                PgOwnedVal::Text(v) => v as &(dyn tokio_postgres::types::ToSql + Sync),
                PgOwnedVal::Int4(v) => v as &(dyn tokio_postgres::types::ToSql + Sync),
                PgOwnedVal::Int8(v) => v as &(dyn tokio_postgres::types::ToSql + Sync),
                PgOwnedVal::Bool(v) => v as &(dyn tokio_postgres::types::ToSql + Sync),
            })
            .collect()
    }
}

fn ensure_sqlite_col(conn: &Connection, table: &str, col: &str, def: &str) -> anyhow::Result<bool> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({})", table))?;
    let cols: Vec<String> = stmt
        .query_map([], |row| row.get::<_, String>(1))?
        .filter_map(|r| r.ok())
        .collect();
    if !cols.iter().any(|c| c == col) {
        conn.execute(&format!("ALTER TABLE {} ADD COLUMN {} {}", table, col, def), [])?;
        return Ok(true);
    }
    Ok(false)
}

fn ensure_sqlite_cols(conn: &Connection) -> anyhow::Result<()> {
    ensure_sqlite_col(conn, "departments", "rules", "TEXT NOT NULL DEFAULT ''")?;
    ensure_sqlite_col(conn, "departments", "room_type", "TEXT NOT NULL DEFAULT 'department'")?;
    ensure_sqlite_col(conn, "departments", "created_by_id", "INTEGER")?;
    let added_public = ensure_sqlite_col(conn, "departments", "is_public", "INTEGER NOT NULL DEFAULT 1")?;
    ensure_sqlite_col(conn, "departments", "is_approved", "INTEGER NOT NULL DEFAULT 1")?;
    ensure_sqlite_col(conn, "departments", "is_blocked", "INTEGER NOT NULL DEFAULT 0")?;
    ensure_sqlite_col(conn, "departments", "requires_face_verification", "INTEGER NOT NULL DEFAULT 0")?;
    conn.execute("UPDATE departments SET room_type = 'general' WHERE is_general = 1 AND room_type != 'general'", [])?;
    if added_public {
        conn.execute("UPDATE departments SET is_public = 0 WHERE room_type = 'custom'", [])?;
    }

    ensure_sqlite_col(conn, "users", "national_id_status", "TEXT NOT NULL DEFAULT 'unverified'")?;
    ensure_sqlite_col(conn, "users", "national_id_kind", "TEXT NOT NULL DEFAULT ''")?;
    ensure_sqlite_col(conn, "users", "national_id_verified_at", "TEXT")?;
    ensure_sqlite_col(conn, "users", "national_id_verified_method", "TEXT")?;
    ensure_sqlite_col(conn, "users", "national_id_card_url", "TEXT")?;
    ensure_sqlite_col(conn, "users", "pending_restore_role", "TEXT")?;
    ensure_sqlite_col(conn, "users", "permissions", "TEXT NOT NULL DEFAULT '{}'")?;
    ensure_sqlite_col(conn, "users", "face_reference_url", "TEXT")?;
    ensure_sqlite_col(conn, "users", "face_captured_at", "TEXT")?;
    ensure_sqlite_col(conn, "users", "failed_login_attempts", "INTEGER NOT NULL DEFAULT 0")?;
    ensure_sqlite_col(conn, "users", "locked_until", "TEXT")?;
    ensure_sqlite_col(conn, "users", "lock_reason", "TEXT NOT NULL DEFAULT ''")?;
    ensure_sqlite_col(conn, "users", "terms_accepted_at", "TEXT")?;
    ensure_sqlite_col(conn, "users", "privacy_accepted_at", "TEXT")?;
    ensure_sqlite_col(conn, "users", "biometric_consent_at", "TEXT")?;
    ensure_sqlite_col(conn, "users", "consent_version", "TEXT NOT NULL DEFAULT ''")?;
    Ok(())
}

const SQLITE_SCHEMA_DDL: &str = r#"
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  short_code TEXT NOT NULL,
  description TEXT NOT NULL,
  rules TEXT NOT NULL DEFAULT '',
  company_email TEXT,
  company_phone TEXT,
  registration_number TEXT,
  office_location TEXT,
  counter_number TEXT NOT NULL DEFAULT '',
  floor_wing TEXT NOT NULL DEFAULT '',
  service_hours TEXT NOT NULL DEFAULT '',
  services_offered TEXT NOT NULL DEFAULT '',
  logo_url TEXT,
  icon_name TEXT NOT NULL DEFAULT 'building',
  accent_color TEXT NOT NULL DEFAULT '#059669',
  room_type TEXT NOT NULL DEFAULT 'department',
  created_by_id INTEGER,
  is_general INTEGER NOT NULL DEFAULT 0,
  is_public INTEGER NOT NULL DEFAULT 1,
  is_approved INTEGER NOT NULL DEFAULT 1,
  is_blocked INTEGER NOT NULL DEFAULT 0,
  requires_face_verification INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  national_id TEXT NOT NULL DEFAULT '',
  national_id_status TEXT NOT NULL DEFAULT 'unverified',
  national_id_kind TEXT NOT NULL DEFAULT '',
  national_id_verified_at TEXT,
  national_id_verified_method TEXT,
  national_id_card_url TEXT,
  location TEXT NOT NULL DEFAULT '',
  recovery_email TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  passcode_hash TEXT,
  role TEXT NOT NULL DEFAULT 'citizen',
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  pending_restore_role TEXT,
  permissions TEXT NOT NULL DEFAULT '{}',
  avatar_color TEXT NOT NULL DEFAULT '#059669',
  avatar_url TEXT,
  face_reference_url TEXT,
  face_captured_at TEXT,
  email_notifications INTEGER NOT NULL DEFAULT 1,
  push_notifications INTEGER NOT NULL DEFAULT 1,
  is_blocked INTEGER NOT NULL DEFAULT 0,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  lock_reason TEXT NOT NULL DEFAULT '',
  terms_accepted_at TEXT,
  privacy_accepted_at TEXT,
  biometric_consent_at TEXT,
  consent_version TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  citizen_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  reply_to_message_id INTEGER,
  send_as_department INTEGER NOT NULL DEFAULT 0,
  content TEXT NOT NULL DEFAULT '',
  attachment_url TEXT,
  attachment_name TEXT,
  attachment_type TEXT,
  attachment_size INTEGER,
  client_temp_id TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  is_pinned INTEGER NOT NULL DEFAULT 0,
  pinned_at TEXT,
  pinned_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  edited_at TEXT
);

CREATE TABLE IF NOT EXISTS media_assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  citizen_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  media_kind TEXT NOT NULL,
  storage_filename TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_preview TEXT NOT NULL,
  status TEXT NOT NULL,
  preview_url TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recovery_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL DEFAULT '',
  device_name TEXT NOT NULL DEFAULT 'Web browser',
  browser TEXT NOT NULL DEFAULT '',
  os TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '',
  last_active_at TEXT,
  revoked_reason TEXT NOT NULL DEFAULT '',
  expires_at INTEGER NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  browser TEXT NOT NULL DEFAULT '',
  os TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '',
  verified_via TEXT NOT NULL DEFAULT 'initial_login',
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  last_verified_at TEXT,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS phone_change_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  current_phone TEXT NOT NULL,
  new_phone TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT NOT NULL DEFAULT '',
  face_verification_id INTEGER,
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);

CREATE TABLE IF NOT EXISTS room_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  added_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS centre_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Service Clinic',
  location TEXT NOT NULL DEFAULT '',
  event_date TEXT NOT NULL,
  start_time TEXT NOT NULL DEFAULT '',
  end_time TEXT NOT NULL DEFAULT '',
  is_all_day INTEGER NOT NULL DEFAULT 0,
  requirements TEXT NOT NULL DEFAULT '',
  cover_image_url TEXT,
  accent_color TEXT NOT NULL DEFAULT '#DC2626',
  capacity INTEGER,
  linked_channel_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  is_cancelled INTEGER NOT NULL DEFAULT 0,
  is_published INTEGER NOT NULL DEFAULT 1,
  created_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS event_rsvps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES centre_events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inquiry_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  citizen_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'open',
  priority TEXT NOT NULL DEFAULT 'normal',
  queue_lane TEXT NOT NULL DEFAULT 'intake',
  priority_order INTEGER NOT NULL DEFAULT 0,
  assigned_officer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  assigned_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  assigned_at TEXT,
  escalated_to_channel_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  escalation_note TEXT NOT NULL DEFAULT '',
  internal_notes TEXT NOT NULL DEFAULT '',
  updated_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS department_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  citizen_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'todo',
  assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  assignee_ids TEXT NOT NULL DEFAULT '[]',
  created_by_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  due_date TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS face_verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  requested_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  purpose TEXT NOT NULL DEFAULT 'self_check',
  snapshot_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  confidence INTEGER,
  summary TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT 'manual_review',
  reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  review_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS national_id_verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  national_id_number TEXT NOT NULL,
  id_kind TEXT NOT NULL DEFAULT 'national_id',
  id_card_image_url TEXT,
  selfie_snapshot_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending_review',
  decision_mode TEXT NOT NULL DEFAULT 'auto_queued',
  match_confidence INTEGER,
  id_face_detected INTEGER NOT NULL DEFAULT 0,
  liveness_passed INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL DEFAULT '',
  consent_accepted_at TEXT NOT NULL,
  photo_deleted_at TEXT,
  photo_deletion_reason TEXT,
  reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS compliance_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'security',
  action TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS data_export_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  downloaded_at TEXT,
  download_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS department_data_access_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  requested_by_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  citizen_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'national_id',
  purpose TEXT NOT NULL DEFAULT 'other',
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'approved',
  decision_mode TEXT NOT NULL DEFAULT 'auto_approved',
  decision_note TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  revoked_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  access_count INTEGER NOT NULL DEFAULT 0,
  last_accessed_at TEXT,
  created_at TEXT NOT NULL
);
"#;

const SQLITE_INDEXES_DDL: &str = r#"
CREATE UNIQUE INDEX IF NOT EXISTS messages_sender_temp_idx ON messages(sender_id, client_temp_id) WHERE client_temp_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS reactions_unique_idx ON reactions(message_id, user_id, emoji);
CREATE UNIQUE INDEX IF NOT EXISTS user_departments_unique_idx ON user_departments(user_id, department_id);
CREATE UNIQUE INDEX IF NOT EXISTS user_devices_user_device_idx ON user_devices(user_id, device_id);
CREATE UNIQUE INDEX IF NOT EXISTS room_members_unique_idx ON room_members(channel_id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS event_rsvps_unique_idx ON event_rsvps(event_id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS inquiry_tickets_channel_citizen_idx ON inquiry_tickets(channel_id, citizen_id);
CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique_idx ON users(phone) WHERE phone != '';
CREATE UNIQUE INDEX IF NOT EXISTS users_national_id_unique_idx ON users(national_id) WHERE national_id != '';
CREATE INDEX IF NOT EXISTS dept_data_access_lookup_idx ON department_data_access_requests(channel_id, citizen_id, status);
CREATE INDEX IF NOT EXISTS messages_channel_id_idx ON messages(channel_id, id);
CREATE INDEX IF NOT EXISTS messages_channel_citizen_id_idx ON messages(channel_id, citizen_id, id);
CREATE INDEX IF NOT EXISTS media_assets_message_idx ON media_assets(message_id);
CREATE INDEX IF NOT EXISTS user_sessions_user_idx ON user_sessions(user_id);
"#;

const POSTGRES_SCHEMA_DDL: &str = r#"
CREATE TABLE IF NOT EXISTS departments (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  short_code TEXT NOT NULL,
  description TEXT NOT NULL,
  rules TEXT NOT NULL DEFAULT '',
  company_email TEXT,
  company_phone TEXT,
  registration_number TEXT,
  office_location TEXT,
  counter_number TEXT NOT NULL DEFAULT '',
  floor_wing TEXT NOT NULL DEFAULT '',
  service_hours TEXT NOT NULL DEFAULT '',
  services_offered TEXT NOT NULL DEFAULT '',
  logo_url TEXT,
  icon_name TEXT NOT NULL DEFAULT 'building',
  accent_color TEXT NOT NULL DEFAULT '#059669',
  room_type TEXT NOT NULL DEFAULT 'department',
  created_by_id INTEGER,
  is_general BOOLEAN NOT NULL DEFAULT FALSE,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  is_approved BOOLEAN NOT NULL DEFAULT TRUE,
  is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  requires_face_verification BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  national_id TEXT NOT NULL DEFAULT '',
  national_id_status TEXT NOT NULL DEFAULT 'unverified',
  national_id_kind TEXT NOT NULL DEFAULT '',
  national_id_verified_at TEXT,
  national_id_verified_method TEXT,
  national_id_card_url TEXT,
  location TEXT NOT NULL DEFAULT '',
  recovery_email TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  passcode_hash TEXT,
  role TEXT NOT NULL DEFAULT 'citizen',
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  pending_restore_role TEXT,
  permissions TEXT NOT NULL DEFAULT '{}',
  avatar_color TEXT NOT NULL DEFAULT '#059669',
  avatar_url TEXT,
  face_reference_url TEXT,
  face_captured_at TEXT,
  email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  push_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  lock_reason TEXT NOT NULL DEFAULT '',
  terms_accepted_at TEXT,
  privacy_accepted_at TEXT,
  biometric_consent_at TEXT,
  consent_version TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  citizen_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  reply_to_message_id INTEGER,
  send_as_department BOOLEAN NOT NULL DEFAULT FALSE,
  content TEXT NOT NULL DEFAULT '',
  attachment_url TEXT,
  attachment_name TEXT,
  attachment_type TEXT,
  attachment_size INTEGER,
  client_temp_id TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  pinned_at TEXT,
  pinned_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  edited_at TEXT
);

CREATE TABLE IF NOT EXISTS media_assets (
  id SERIAL PRIMARY KEY,
  message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  citizen_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  media_kind TEXT NOT NULL,
  storage_filename TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reactions (
  id SERIAL PRIMARY KEY,
  message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_logs (
  id SERIAL PRIMARY KEY,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_preview TEXT NOT NULL,
  status TEXT NOT NULL,
  preview_url TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recovery_codes (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_departments (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id SERIAL PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL DEFAULT '',
  device_name TEXT NOT NULL DEFAULT 'Web browser',
  browser TEXT NOT NULL DEFAULT '',
  os TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '',
  last_active_at TEXT,
  revoked_reason TEXT NOT NULL DEFAULT '',
  expires_at BIGINT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_devices (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  browser TEXT NOT NULL DEFAULT '',
  os TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '',
  verified_via TEXT NOT NULL DEFAULT 'initial_login',
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  last_verified_at TEXT,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS phone_change_requests (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  current_phone TEXT NOT NULL,
  new_phone TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT NOT NULL DEFAULT '',
  face_verification_id INTEGER,
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);

CREATE TABLE IF NOT EXISTS room_members (
  id SERIAL PRIMARY KEY,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  added_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS centre_events (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Service Clinic',
  location TEXT NOT NULL DEFAULT '',
  event_date TEXT NOT NULL,
  start_time TEXT NOT NULL DEFAULT '',
  end_time TEXT NOT NULL DEFAULT '',
  is_all_day BOOLEAN NOT NULL DEFAULT FALSE,
  requirements TEXT NOT NULL DEFAULT '',
  cover_image_url TEXT,
  accent_color TEXT NOT NULL DEFAULT '#DC2626',
  capacity INTEGER,
  linked_channel_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  is_cancelled BOOLEAN NOT NULL DEFAULT FALSE,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS event_rsvps (
  id SERIAL PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES centre_events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inquiry_tickets (
  id SERIAL PRIMARY KEY,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  citizen_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'open',
  priority TEXT NOT NULL DEFAULT 'normal',
  queue_lane TEXT NOT NULL DEFAULT 'intake',
  priority_order INTEGER NOT NULL DEFAULT 0,
  assigned_officer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  assigned_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  assigned_at TEXT,
  escalated_to_channel_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  escalation_note TEXT NOT NULL DEFAULT '',
  internal_notes TEXT NOT NULL DEFAULT '',
  updated_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS department_tasks (
  id SERIAL PRIMARY KEY,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  citizen_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'todo',
  assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  assignee_ids TEXT NOT NULL DEFAULT '[]',
  created_by_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  due_date TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS face_verifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  requested_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  purpose TEXT NOT NULL DEFAULT 'self_check',
  snapshot_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  confidence INTEGER,
  summary TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT 'manual_review',
  reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  review_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS national_id_verifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  national_id_number TEXT NOT NULL,
  id_kind TEXT NOT NULL DEFAULT 'national_id',
  id_card_image_url TEXT,
  selfie_snapshot_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending_review',
  decision_mode TEXT NOT NULL DEFAULT 'auto_queued',
  match_confidence INTEGER,
  id_face_detected BOOLEAN NOT NULL DEFAULT FALSE,
  liveness_passed BOOLEAN NOT NULL DEFAULT FALSE,
  summary TEXT NOT NULL DEFAULT '',
  consent_accepted_at TEXT NOT NULL,
  photo_deleted_at TEXT,
  photo_deletion_reason TEXT,
  reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS compliance_audit_logs (
  id SERIAL PRIMARY KEY,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'security',
  action TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS data_export_requests (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  downloaded_at TEXT,
  download_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS department_data_access_requests (
  id SERIAL PRIMARY KEY,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  requested_by_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  citizen_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'national_id',
  purpose TEXT NOT NULL DEFAULT 'other',
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'approved',
  decision_mode TEXT NOT NULL DEFAULT 'auto_approved',
  decision_note TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  revoked_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  access_count INTEGER NOT NULL DEFAULT 0,
  last_accessed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS messages_sender_temp_idx ON messages(sender_id, client_temp_id) WHERE client_temp_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS reactions_unique_idx ON reactions(message_id, user_id, emoji);
CREATE UNIQUE INDEX IF NOT EXISTS user_departments_unique_idx ON user_departments(user_id, department_id);
CREATE UNIQUE INDEX IF NOT EXISTS user_devices_user_device_idx ON user_devices(user_id, device_id);
CREATE UNIQUE INDEX IF NOT EXISTS room_members_unique_idx ON room_members(channel_id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS event_rsvps_unique_idx ON event_rsvps(event_id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS inquiry_tickets_channel_citizen_idx ON inquiry_tickets(channel_id, citizen_id);
CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique_idx ON users(phone) WHERE phone != '';
CREATE UNIQUE INDEX IF NOT EXISTS users_national_id_unique_idx ON users(national_id) WHERE national_id != '';
CREATE INDEX IF NOT EXISTS dept_data_access_lookup_idx ON department_data_access_requests(channel_id, citizen_id, status);
"#;
