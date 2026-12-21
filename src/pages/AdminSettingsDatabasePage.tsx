import {useQuery, useQueryClient} from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Eye,
  EyeOff,
  HardDrive,
  History,
  Play,
  RefreshCw,
  Server,
  ShieldAlert,
} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FIELD,
  ADMIN_TABLE_HEAD,
  ADMIN_TABLE_SURFACE,
  AdminEmptyState,
  AdminField,
  AdminSettingsSection,
} from '../components/AdminUiPrimitives.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Select} from '../components/ui/input.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  formatAdminDateTime,
  useAdminActions,
  useAdminGuard,
  useAdminOverviewQuery,
} from '../lib/adminHelpers.ts';
import {
  api,
  type FullPostgresMigrationReport,
  type PgSslMode,
  type PostgresProbeResult,
} from '../lib/api.ts';

const SSL_MODE_LABELS: Record<PgSslMode, string> = {
  auto: 'Auto-detect (SSL for external hosts, plain for localhost)',
  require: 'Require TLS (verify server certificate)',
  'no-verify': 'Require TLS (allow self-signed certificate)',
  disable: 'Disable TLS (unencrypted)',
};

export const AdminSettingsDatabasePage: React.FC = () => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const {user, ready, isOnline, isAdminAccount} = useAdminGuard();
  useAdminOverviewQuery(ready);
  const {isBusy, runAction} = useAdminActions();

  const dbStatusQuery = useQuery({
    queryKey: ['admin-database-status'],
    enabled: Boolean(ready && isAdminAccount && isOnline),
    queryFn: () => api.getAdminDatabaseStatus(),
  });

  const [databaseUrl, setDatabaseUrl] = useState('');
  const [showUrl, setShowUrl] = useState(false);
  const [sslMode, setSslMode] = useState<PgSslMode>('auto');
  const [autoCreateDatabase, setAutoCreateDatabase] = useState(true);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [needsOverwriteConfirm, setNeedsOverwriteConfirm] = useState(false);
  const [probeResult, setProbeResult] = useState<PostgresProbeResult | null>(null);
  const [lastMigrationReport, setLastMigrationReport] =
    useState<FullPostgresMigrationReport | null>(null);
  const [showAllTables, setShowAllTables] = useState(false);
  const [showMigrationEntries, setShowMigrationEntries] = useState(true);
  const [confirmSqliteFallback, setConfirmSqliteFallback] = useState(false);

  const status = dbStatusQuery.data;

  const invalidateDatabaseAndAppQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({queryKey: ['admin-database-status']}),
      queryClient.invalidateQueries({queryKey: ['bootstrap-status']}),
      queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      queryClient.invalidateQueries({queryKey: ['admin-config']}),
      queryClient.invalidateQueries({queryKey: ['channels']}),
      queryClient.invalidateQueries({queryKey: ['participants']}),
      queryClient.invalidateQueries({queryKey: ['compliance-audit']}),
    ]);
  };

  const nonEmptyTables = useMemo(
    () => (status?.summary.tables || []).filter((t) => t.rowsCopied > 0),
    [status?.summary.tables],
  );

  const displayedTables = useMemo(() => {
    if (!status) return [];
    return showAllTables ? status.summary.tables : nonEmptyTables;
  }, [status, showAllTables, nonEmptyTables]);

  if (!ready) return null;

  const validatePostgresUrlInput = (): string | null => {
    const trimmed = databaseUrl.trim();
    if (!trimmed) {
      toast.warning('Enter an external PostgreSQL connection URL.');
      return null;
    }
    if (!/^postgres(ql)?:\/\//i.test(trimmed)) {
      toast.warning('Connection URL must begin with postgresql:// or postgres://.');
      return null;
    }
    return trimmed;
  };

  const handleTestConnection = async () => {
    const cleanUrl = validatePostgresUrlInput();
    if (!cleanUrl) return;
    setNeedsOverwriteConfirm(false);
    setOverwriteExisting(false);
    await runAction(
      'test-postgres-connection',
      async () => {
        const res = await api.testAdminDatabasePostgres({
          databaseUrl: cleanUrl,
          sslMode,
        });
        setProbeResult(res);
        if (res.hasExistingData) {
          setNeedsOverwriteConfirm(true);
        }
        return res.databaseExists
          ? `Connected to PostgreSQL ${res.target.host}/${res.target.database} (${res.latencyMs} ms).`
          : res.canCreateDb
            ? `PostgreSQL server reachable (${res.latencyMs} ms). Database "${res.target.database}" does not exist yet and will be created.`
            : `PostgreSQL server reachable (${res.latencyMs} ms), but database "${res.target.database}" does not exist.`;
      },
      'Failed to connect to external PostgreSQL server',
      'info',
    );
  };

  const handleRunMigrations = async () => {
    await runAction(
      'run-db-migrations',
      async () => {
        const res = await api.runAdminDatabaseMigrations();
        await invalidateDatabaseAndAppQueries();
        const appliedCount = res.migrationRunResult.applied.length;
        return appliedCount > 0
          ? `Applied ${appliedCount} schema migration${appliedCount === 1 ? '' : 's'} on ${res.status.driver}.`
          : `All schema migrations are already up to date (${res.status.migrationStatus.appliedCount} applied).`;
      },
      'Failed to run database schema migrations',
    );
  };

  const handleMigrateToPostgres = async () => {
    const cleanUrl = validatePostgresUrlInput();
    if (!cleanUrl) return;
    if ((probeResult?.hasExistingData || needsOverwriteConfirm) && !overwriteExisting) {
      toast.warning(
        'Confirm overwriting existing PostgreSQL rows before migrating data.',
      );
      return;
    }

    let capturedReport: FullPostgresMigrationReport | null = null;
    const ok = await runAction(
      'migrate-to-postgres',
      async () => {
        try {
          const res = await api.migrateAdminDatabaseToPostgres({
            databaseUrl: cleanUrl,
            sslMode,
            autoCreateDatabase,
            overwriteExisting,
          });
          capturedReport = res.report;
          return `Migrated ${res.report.totalRowsCopied.toLocaleString()} rows to ${res.report.target.host}/${res.report.target.database} in ${res.report.durationMs} ms.`;
        } catch (err) {
          const apiErr = err as Error & {status?: number; code?: string};
          if (apiErr.code === 'TARGET_NOT_EMPTY' || apiErr.status === 409) {
            setNeedsOverwriteConfirm(true);
          }
          throw err;
        }
      },
      'PostgreSQL migration failed; active database unchanged',
    );

    if (ok && capturedReport) {
      setLastMigrationReport(capturedReport);
      setDatabaseUrl('');
      setShowUrl(false);
      setProbeResult(null);
      setOverwriteExisting(false);
      setNeedsOverwriteConfirm(false);
      await invalidateDatabaseAndAppQueries();
    }
  };

  const handleSwitchBackToSqlite = async () => {
    const ok = await runAction(
      'switch-to-sqlite',
      async () => {
        await api.switchAdminDatabaseToSqlite();
        return 'Switched live storage back to the local SQLite database.';
      },
      'Failed to switch back to local SQLite',
      'warning',
    );
    if (ok) {
      setConfirmSqliteFallback(false);
      setLastMigrationReport(null);
      await invalidateDatabaseAndAppQueries();
    }
  };

  const sourceLabel =
    status?.source === 'env'
      ? 'Environment (.env)'
      : status?.source === 'configured'
        ? 'Runtime configured'
        : 'Built-in local storage';

  return (
    <AdminLayout
      title="Database & storage"
      description="Inspect active database status, verify schema migrations, and migrate all Huduma Hub records to an external PostgreSQL server."
      breadcrumbs={[{label: 'Configuration'}, {label: 'Database & storage'}]}
      onRefresh={() => void dbStatusQuery.refetch()}
      isRefreshing={dbStatusQuery.isFetching}
      updatedAt={dbStatusQuery.dataUpdatedAt}
      isError={dbStatusQuery.isError}
      onRetry={() => void dbStatusQuery.refetch()}
      maxWidthClassName="max-w-4xl"
    >
      {!isAdminAccount ? (
        <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <p className="rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
            Only full system administrators ({user?.name || 'admin role'}) can inspect database
            configuration or run PostgreSQL migrations.
          </p>
        </div>
      ) : !status && dbStatusQuery.isLoading ? (
        <AdminEmptyState>Loading database runtime status…</AdminEmptyState>
      ) : !status ? (
        <AdminEmptyState>Unable to load database configuration.</AdminEmptyState>
      ) : (
        <div className="divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {/* 1. Active Runtime Overview */}
          <AdminSettingsSection
            id="db-runtime"
            icon={<HardDrive className="h-4 w-4" />}
            title="Active storage engine"
            description="Live database engine currently serving authentication, chatrooms, events, and audit records."
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Engine
                </p>
                <p className="mt-1 font-display text-lg font-semibold text-black dark:text-white">
                  {status.driver === 'postgres' ? 'PostgreSQL' : 'SQLite'}
                </p>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                  {sourceLabel}
                </p>
              </div>

              <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Target
                </p>
                <p
                  className="mt-1 truncate font-mono text-sm font-semibold text-black dark:text-white"
                  title={
                    status.target
                      ? `${status.target.host}:${status.target.port}/${status.target.database}`
                      : status.sqliteFilename || 'huduma.db'
                  }
                >
                  {status.target
                    ? `${status.target.host}/${status.target.database}`
                    : status.sqliteFilename || 'huduma.db'}
                </p>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                  {status.target
                    ? `Port ${status.target.port} · SSL ${status.target.sslMode}`
                    : 'Local embedded file'}
                </p>
              </div>

              <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Dataset footprint
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-black dark:text-white">
                  {status.summary.totalRows.toLocaleString()} rows
                </p>
                <p className="mt-1 font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                  Across {status.summary.totalTables} tables
                  {status.configuredAt ? ` · Updated ${formatAdminDateTime(status.configuredAt)}` : ''}
                </p>
              </div>
            </div>

            {status.envConfigured && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Environment variables (such as <code className="font-mono">DATABASE_URL</code> or{' '}
                  <code className="font-mono">DB_DRIVER</code>) are currently set on the server.
                  Runtime switches take effect immediately for this running server, while environment
                  variables will reapply on process restart unless updated.
                </span>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Table row counts ·{' '}
                  <span className="font-mono tabular-nums">
                    {nonEmptyTables.length} populated / {status.summary.totalTables} total
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => setShowAllTables((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white"
                >
                  {showAllTables ? (
                    <>
                      Show populated only <ChevronUp className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    <>
                      Show all {status.summary.totalTables} tables{' '}
                      <ChevronDown className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              </div>

              {displayedTables.length === 0 ? (
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  No populated tables found yet.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-lg border border-neutral-200 bg-white px-4 py-3 text-xs sm:grid-cols-3 dark:border-neutral-800 dark:bg-neutral-950">
                  {displayedTables.map((t) => (
                    <div key={t.table} className="flex items-center justify-between gap-2 py-0.5">
                      <span className="truncate font-mono text-[11px] text-neutral-700 dark:text-neutral-300">
                        {t.table}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                        {t.rowsCopied.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </AdminSettingsSection>

          {/* 2. Schema Migrations */}
          <AdminSettingsSection
            id="db-migrations"
            icon={<History className="h-4 w-4" />}
            title="Schema migrations"
            description="Versioned SQL migrations keeping SQLite and PostgreSQL schemas synchronized."
            actions={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleRunMigrations()}
                disabled={!isOnline || isBusy('run-db-migrations')}
              >
                <Play className="h-3.5 w-3.5" />
                {isBusy('run-db-migrations') ? 'Applying…' : 'Verify & run migrations'}
              </Button>
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
              <span>
                Driver: <strong className="text-black dark:text-white">{status.driver}</strong> ·{' '}
                <span className="font-mono tabular-nums">
                  {status.migrationStatus.appliedCount} applied ·{' '}
                  {status.migrationStatus.pendingCount} pending
                </span>
              </span>
              <button
                type="button"
                onClick={() => setShowMigrationEntries((v) => !v)}
                className="inline-flex items-center gap-1 font-medium text-neutral-700 hover:text-black dark:text-neutral-300 dark:hover:text-white"
              >
                {showMigrationEntries ? (
                  <>
                    Hide versions <ChevronUp className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    Show versions ({status.migrationStatus.entries.length}){' '}
                    <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>

            {showMigrationEntries && (
              <div className={`${ADMIN_TABLE_SURFACE} overflow-x-auto rounded-lg border-x`}>
                <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                  <thead className={ADMIN_TABLE_HEAD}>
                    <tr className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      <th className="px-3.5 py-2.5">Version</th>
                      <th className="px-3.5 py-2.5">Migration</th>
                      <th className="px-3.5 py-2.5">Status</th>
                      <th className="px-3.5 py-2.5 text-right">Applied</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200/70 dark:divide-neutral-800/70">
                    {status.migrationStatus.entries.map((entry) => (
                      <tr key={entry.version}>
                        <td className="px-3.5 py-2 font-mono text-[11px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                          {entry.version}
                        </td>
                        <td className="px-3.5 py-2 text-neutral-700 dark:text-neutral-300">
                          {entry.name}
                        </td>
                        <td className="px-3.5 py-2 font-mono text-[11px]">
                          <span
                            className={
                              entry.status === 'applied'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : entry.status === 'pending'
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-red-700 dark:text-red-400'
                            }
                          >
                            {entry.status === 'applied'
                              ? `Applied${entry.executionMs !== null ? ` · ${entry.executionMs} ms` : ''}`
                              : entry.status === 'pending'
                                ? 'Pending'
                                : 'Checksum changed'}
                          </span>
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                          {entry.appliedAt ? formatAdminDateTime(entry.appliedAt) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminSettingsSection>

          {/* 3. Migrate to External PostgreSQL */}
          <AdminSettingsSection
            id="db-postgres-migrate"
            icon={<Server className="h-4 w-4" />}
            title="Switch to external PostgreSQL"
            description="Connect an external PostgreSQL URL, auto-create the database if missing, apply all schema migrations, copy every record, and cut over live."
          >
            <div className="space-y-4">
              <AdminField
                label="PostgreSQL connection URL"
                hint="Example: postgresql://huduma_user:strongpassword@db.example.com:5432/huduma_hub. Credentials are used for migration and encrypted at rest on the server — never saved in browser storage."
              >
                <div className="relative flex items-center">
                  <Input
                    type={showUrl ? 'text' : 'password'}
                    value={databaseUrl}
                    onChange={(e) => {
                      setDatabaseUrl(e.target.value);
                      setProbeResult(null);
                      setNeedsOverwriteConfirm(false);
                      setOverwriteExisting(false);
                    }}
                    placeholder="postgresql://user:password@host:5432/database"
                    autoComplete="off"
                    spellCheck={false}
                    className={`${ADMIN_FIELD} pr-10 font-mono text-xs`}
                    disabled={!isOnline}
                  />
                  <button
                    type="button"
                    onClick={() => setShowUrl((v) => !v)}
                    aria-label={showUrl ? 'Hide connection URL' : 'Show connection URL'}
                    className="absolute right-2.5 rounded p-1 text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                  >
                    {showUrl ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </AdminField>

              <div className="grid gap-4 sm:grid-cols-2">
                <AdminField label="TLS / SSL mode">
                  <Select
                    value={sslMode}
                    onChange={(e) => {
                      setSslMode(e.target.value as PgSslMode);
                      setProbeResult(null);
                    }}
                    className={ADMIN_FIELD}
                    disabled={!isOnline}
                  >
                    {(Object.keys(SSL_MODE_LABELS) as PgSslMode[]).map((mode) => (
                      <option key={mode} value={mode}>
                        {SSL_MODE_LABELS[mode]}
                      </option>
                    ))}
                  </Select>
                </AdminField>

                <div className="flex items-end pb-1">
                  <label className="flex cursor-pointer items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-300">
                    <input
                      type="checkbox"
                      checked={autoCreateDatabase}
                      onChange={(e) => setAutoCreateDatabase(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-red-600 focus:ring-red-600"
                    />
                    <span>
                      Create database automatically if it does not exist on the PostgreSQL server
                    </span>
                  </label>
                </div>
              </div>

              {/* Connection Test Output */}
              {probeResult && (
                <div className="space-y-2 rounded-lg border border-neutral-200 bg-white px-4 py-3 text-xs dark:border-neutral-800 dark:bg-neutral-950">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" />
                      Connection verified · {probeResult.target.host}:{probeResult.target.port}/
                      {probeResult.target.database}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                      {probeResult.latencyMs} ms · SSL {probeResult.target.sslMode}
                    </span>
                  </div>
                  <p className="text-neutral-600 dark:text-neutral-400">
                    {probeResult.serverVersion ? `${probeResult.serverVersion} · ` : ''}
                    {probeResult.databaseExists
                      ? `Database exists (${probeResult.existingTablesCount} tables found)`
                      : probeResult.canCreateDb
                        ? 'Database missing — account has CREATEDB privilege and will create it automatically'
                        : 'Database missing — account may lack CREATEDB privilege'}
                  </p>
                  {typeof probeResult.sourceRows === 'number' && (
                    <p className="font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                      Current source ({probeResult.sourceDriver || status.driver}):{' '}
                      {probeResult.sourceRows.toLocaleString()} rows across{' '}
                      {probeResult.sourceTables ?? status.summary.totalTables} tables ready to copy
                    </p>
                  )}
                </div>
              )}

              {/* Existing target data safety confirmation */}
              {(probeResult?.hasExistingData || needsOverwriteConfirm) && (
                <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50/70 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-200">
                  <p className="font-semibold">
                    Target PostgreSQL database already contains records
                    {probeResult?.existingUsersCount
                      ? ` (${probeResult.existingUsersCount} user${probeResult.existingUsersCount === 1 ? '' : 's'})`
                      : ''}
                    .
                  </p>
                  <p className="leading-relaxed">
                    To prevent accidental data loss, confirm below if you want migration to truncate
                    existing tables in the target PostgreSQL database and replace them with current{' '}
                    {status.driver === 'postgres' ? 'source PostgreSQL' : 'local SQLite'} records.
                  </p>
                  <label className="flex cursor-pointer items-start gap-2 pt-1 font-medium">
                    <input
                      type="checkbox"
                      checked={overwriteExisting}
                      onChange={(e) => setOverwriteExisting(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-amber-400 text-red-600 focus:ring-red-600"
                    />
                    <span>
                      Overwrite existing data in the target PostgreSQL database with current Huduma
                      Hub records
                    </span>
                  </label>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handleTestConnection()}
                  disabled={
                    !isOnline ||
                    !databaseUrl.trim() ||
                    isBusy('test-postgres-connection') ||
                    isBusy('migrate-to-postgres')
                  }
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isBusy('test-postgres-connection') ? 'animate-spin' : ''}`}
                  />
                  {isBusy('test-postgres-connection') ? 'Testing connection…' : 'Test connection'}
                </Button>

                <Button
                  type="button"
                  variant="primary"
                  onClick={() => void handleMigrateToPostgres()}
                  disabled={
                    !isOnline ||
                    !databaseUrl.trim() ||
                    isBusy('migrate-to-postgres') ||
                    isBusy('test-postgres-connection') ||
                    ((probeResult?.hasExistingData || needsOverwriteConfirm) && !overwriteExisting)
                  }
                >
                  <Database className="h-3.5 w-3.5" />
                  {isBusy('migrate-to-postgres') ? (
                    'Migrating database & switching…'
                  ) : (
                    <>
                      Migrate all data &amp; switch to PostgreSQL
                      <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </Button>
              </div>

              {/* Latest migration summary */}
              {lastMigrationReport && (
                <div className="space-y-2.5 rounded-lg border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="h-4 w-4" />
                      Migration complete · Active database is now PostgreSQL
                    </span>
                    <span className="font-mono text-[11px] tabular-nums">
                      {lastMigrationReport.totalRowsCopied.toLocaleString()} rows copied ·{' '}
                      {lastMigrationReport.durationMs} ms
                    </span>
                  </div>
                  <p className="text-emerald-900/90 dark:text-emerald-200/90">
                    Target: <code className="font-mono">{lastMigrationReport.target.host}</code> /{' '}
                    <code className="font-mono">{lastMigrationReport.target.database}</code>
                    {lastMigrationReport.createdDatabase
                      ? ' · Database created automatically'
                      : ''}
                    {lastMigrationReport.migrationRunResult.applied.length > 0
                      ? ` · ${lastMigrationReport.migrationRunResult.applied.length} schema migrations applied`
                      : ' · Schema verified'}
                  </p>
                  {lastMigrationReport.tablesMigrated.some((t) => t.rowsCopied > 0) && (
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-emerald-200/80 pt-2 sm:grid-cols-3 dark:border-emerald-800/70">
                      {lastMigrationReport.tablesMigrated
                        .filter((t) => t.rowsCopied > 0)
                        .map((t) => (
                          <div
                            key={t.table}
                            className="flex items-center justify-between gap-2 font-mono text-[11px]"
                          >
                            <span className="truncate">{t.table}</span>
                            <span className="font-semibold tabular-nums">
                              {t.rowsCopied.toLocaleString()}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </AdminSettingsSection>

          {/* 4. Fallback to Local SQLite (shown when currently on PostgreSQL & not locked by .env) */}
          {status.driver === 'postgres' && (
            <AdminSettingsSection
              id="db-sqlite-fallback"
              icon={<ShieldAlert className="h-4 w-4" />}
              title="Local SQLite fallback"
              description="Switch runtime storage back to the embedded local SQLite file without deleting data on your PostgreSQL server."
            >
              {status.envConfigured ? (
                <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                  Fallback to SQLite from the console is disabled while PostgreSQL environment
                  variables (<code className="font-mono">DATABASE_URL</code> /{' '}
                  <code className="font-mono">DB_DRIVER</code>) are configured on the server. Remove
                  those environment variables and restart to revert to local SQLite.
                </p>
              ) : !confirmSqliteFallback ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-950">
                  <p className="text-xs text-neutral-600 dark:text-neutral-400">
                    Reverts runtime reads and writes back to{' '}
                    <code className="font-mono">{status.sqliteFilename || 'huduma.db'}</code>.
                    Records created in PostgreSQL after cutover are not copied backwards
                    automatically.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmSqliteFallback(true)}
                  >
                    Switch back to local SQLite
                  </Button>
                </div>
              ) : (
                <div className="space-y-3 rounded-lg border border-red-200 bg-red-50/70 px-4 py-3 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/35 dark:text-red-200">
                  <p className="font-semibold">
                    Confirm switching live storage back to local SQLite?
                  </p>
                  <p className="leading-relaxed">
                    New changes made while connected to PostgreSQL will remain on PostgreSQL and
                    will not be synced back into the older local SQLite file.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => void handleSwitchBackToSqlite()}
                      disabled={!isOnline || isBusy('switch-to-sqlite')}
                    >
                      {isBusy('switch-to-sqlite') ? 'Switching…' : 'Confirm switch to SQLite'}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmSqliteFallback(false)}
                      disabled={isBusy('switch-to-sqlite')}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </AdminSettingsSection>
          )}
        </div>
      )}
    </AdminLayout>
  );
};
