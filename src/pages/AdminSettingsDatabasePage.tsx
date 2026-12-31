import {useQuery, useQueryClient} from '@tanstack/react-query';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Database,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  History,
  KeyRound,
  Play,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  Trash2,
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
import {
  EnvironmentConfigImporter,
  type EnvironmentConfigImportPayload,
} from '../components/EnvironmentConfigImporter.tsx';
import {EnvironmentSectionEditor} from '../components/EnvironmentSectionEditor.tsx';
import {Button} from '../components/ui/button.tsx';
import {SkeletonFormSections, SkeletonList} from '../components/ui/skeleton.tsx';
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
import type {
  EnvironmentSectionTestResult,
  EnvironmentVariableCategory,
} from '../lib/environmentConfig.ts';

const SSL_MODE_LABELS: Record<PgSslMode, string> = {
  auto: 'Auto-detect (SSL for external hosts, plain for localhost)',
  require: 'Require TLS (verify server certificate)',
  'no-verify': 'Require TLS (allow self-signed certificate)',
  disable: 'Disable TLS (unencrypted)',
};

function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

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

  const environmentStatusQuery = useQuery({
    queryKey: ['admin-environment-configuration'],
    enabled: Boolean(ready && isAdminAccount && isOnline),
    queryFn: () => api.getAdminEnvironmentConfiguration(),
  });

  const autoBackupsQuery = useQuery({
    queryKey: ['admin-auto-backups'],
    enabled: Boolean(ready && isAdminAccount && isOnline),
    queryFn: () => api.getAdminAutoBackups(),
  });

  // Progressive disclosure toggles: hide inactive DB migration / failover forms until toggled
  const [showPostgresSwitch, setShowPostgresSwitch] = useState(false);
  const [showSqliteRestoreConfirm, setShowSqliteRestoreConfirm] = useState(false);
  const [showSqliteFailoverConfirm, setShowSqliteFailoverConfirm] = useState(false);
  const [syncBeforeFailover, setSyncBeforeFailover] = useState(true);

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
  const [showMigrationEntries, setShowMigrationEntries] = useState(false);
  const [showEnvironmentImporter, setShowEnvironmentImporter] = useState(false);
  const [showClearOverridesConfirm, setShowClearOverridesConfirm] = useState(false);
  const [lastImportWarnings, setLastImportWarnings] = useState<string[]>([]);
  const [envPrefilledPostgresUrl, setEnvPrefilledPostgresUrl] = useState(false);
  const [confirmDeleteBackup, setConfirmDeleteBackup] = useState<string | null>(null);

  const handleApplyEnvironmentConfiguration = async ({
    environmentText,
  }: EnvironmentConfigImportPayload): Promise<boolean> => {
    let appliedOk = false;
    await runAction(
      'apply-environment-configuration',
      async () => {
        const res = await api.applyAdminEnvironmentConfiguration({environmentText});
        appliedOk = true;
        setShowEnvironmentImporter(false);
        setLastImportWarnings(res.warnings || []);

        if (res.detectedDatabaseUrl) {
          setDatabaseUrl(res.detectedDatabaseUrl);
          setSslMode(res.detectedSslMode);
          setProbeResult(null);
          setNeedsOverwriteConfirm(false);
          setOverwriteExisting(false);
          setEnvPrefilledPostgresUrl(true);
          setShowPostgresSwitch(true);
          setTimeout(() => {
            document.getElementById('db-postgres-migrate')?.scrollIntoView({behavior: 'smooth'});
          }, 80);
        }

        await invalidateDatabaseAndAppQueries();
        if (res.warnings.length > 0) {
          toast.warning(res.warnings[0]);
        }
        return `Applied ${res.appliedKeys.length} environment variable${res.appliedKeys.length === 1 ? '' : 's'} (${res.syncedDatabaseKeys.length} synced to database).`;
      },
      'Failed to apply environment configuration',
    );
    return appliedOk;
  };

  const handleRemoveEnvironmentOverride = async (key: string) => {
    await runAction(
      `remove-env-${key}`,
      async () => {
        const res = await api.removeAdminEnvironmentVariable(key);
        await invalidateDatabaseAndAppQueries();
        if (res.warning) {
          toast.warning(res.warning);
        }
        return `Removed saved override for ${key}.`;
      },
      `Failed to remove ${key}`,
      'info',
    );
  };

  const handleClearEnvironmentOverrides = async () => {
    const ok = await runAction(
      'clear-environment-overrides',
      async () => {
        const res = await api.clearAdminEnvironmentVariables();
        await invalidateDatabaseAndAppQueries();
        if (res.warning) {
          toast.warning(res.warning);
        }
        return `Cleared ${res.removedCount} saved runtime environment override${res.removedCount === 1 ? '' : 's'}.`;
      },
      'Failed to clear saved environment overrides',
      'warning',
    );
    if (ok) {
      setShowClearOverridesConfirm(false);
    }
  };

  const handleApplyEnvironmentSection = async ({
    category,
    variables,
    syncToDatabase,
  }: {
    category: EnvironmentVariableCategory;
    variables: Record<string, string>;
    syncToDatabase: boolean;
  }): Promise<boolean> => {
    let appliedOk = false;
    await runAction(
      `apply-env-${category}`,
      async () => {
        const res = await api.applyAdminEnvironmentConfiguration({
          variables,
          syncToDatabase,
        });
        appliedOk = true;
        setLastImportWarnings(res.warnings || []);

        if (res.detectedDatabaseUrl) {
          setDatabaseUrl(res.detectedDatabaseUrl);
          setSslMode(res.detectedSslMode);
          setProbeResult(null);
          setNeedsOverwriteConfirm(false);
          setOverwriteExisting(false);
          setEnvPrefilledPostgresUrl(true);
          setShowPostgresSwitch(true);
          setTimeout(() => {
            document.getElementById('db-postgres-migrate')?.scrollIntoView({behavior: 'smooth'});
          }, 80);
        }

        await invalidateDatabaseAndAppQueries();
        if (res.warnings.length > 0) {
          toast.warning(res.warnings[0]);
        }
        return syncToDatabase
          ? `Applied ${res.appliedKeys.length} setting${res.appliedKeys.length === 1 ? '' : 's'} (${res.syncedDatabaseKeys.length} synced to database).`
          : `Applied ${res.appliedKeys.length} setting${res.appliedKeys.length === 1 ? '' : 's'} to runtime store. Use "Import applied to DB" when ready for portability.`;
      },
      'Failed to apply environment settings',
    );
    return appliedOk;
  };

  const handleTestEnvironmentSection = async ({
    category,
    variables,
  }: {
    category: EnvironmentVariableCategory;
    variables: Record<string, string>;
  }): Promise<EnvironmentSectionTestResult | null> => {
    let testResult: EnvironmentSectionTestResult | null = null;
    await runAction(
      `test-env-${category}`,
      async () => {
        const res = await api.testAdminEnvironmentSection({category, variables});
        testResult = res;
        if (!res.ok) {
          toast.warning(res.summary);
          return '';
        }
        return `${res.summary} (${res.latencyMs} ms)`;
      },
      'Failed to test environment section',
    );
    return testResult;
  };

  const handleSyncEnvironmentToDatabase = async () => {
    await runAction(
      'sync-environment-to-db',
      async () => {
        const res = await api.syncAdminEnvironmentToDatabase();
        await invalidateDatabaseAndAppQueries();
        return res.syncedKeys.length > 0
          ? `Imported ${res.syncedKeys.length} portable environment setting${res.syncedKeys.length === 1 ? '' : 's'} into the database.`
          : 'No portable environment variables were found to sync.';
      },
      'Failed to import environment settings into database',
    );
  };

  const status = dbStatusQuery.data;
  const environmentStatus = environmentStatusQuery.data;
  const autoBackups = autoBackupsQuery.data;

  const invalidateDatabaseAndAppQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({queryKey: ['admin-database-status']}),
      queryClient.invalidateQueries({queryKey: ['admin-environment-configuration']}),
      queryClient.invalidateQueries({queryKey: ['admin-auto-backups']}),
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
      setEnvPrefilledPostgresUrl(false);
      setShowPostgresSwitch(false);
      await invalidateDatabaseAndAppQueries();
    }
  };

  const handleBackupPostgresToSqlite = async () => {
    await runAction(
      'backup-postgres-to-sqlite',
      async () => {
        const res = await api.backupAdminPostgresToSqlite();
        await invalidateDatabaseAndAppQueries();
        return `Backed up ${res.report.totalRowsCopied.toLocaleString()} rows from PostgreSQL into local SQLite in ${res.report.durationMs} ms.`;
      },
      'Failed to back up PostgreSQL to built-in SQLite',
    );
  };

  const handleRestoreSqliteToPostgres = async () => {
    const ok = await runAction(
      'restore-sqlite-to-postgres',
      async () => {
        const res = await api.restoreAdminSqliteBackupToPostgres();
        await invalidateDatabaseAndAppQueries();
        return `Restored ${res.report.totalRowsCopied.toLocaleString()} rows from local SQLite backup into PostgreSQL in ${res.report.durationMs} ms.`;
      },
      'Failed to restore built-in SQLite backup to PostgreSQL',
    );
    if (ok) {
      setShowSqliteRestoreConfirm(false);
    }
  };

  const handleRunAutoBackupNow = async () => {
    await runAction(
      'run-auto-backup',
      async () => {
        const res = await api.runAdminAutoBackup();
        await queryClient.invalidateQueries({queryKey: ['admin-auto-backups']});
        await queryClient.invalidateQueries({queryKey: ['admin-database-status']});
        return `Created backup snapshot ${res.entry.filename} (${formatByteSize(res.entry.sizeBytes)}).`;
      },
      'Failed to create backup snapshot',
    );
  };

  const handleDownloadAutoBackup = async (filename: string) => {
    await runAction(
      `download-backup-${filename}`,
      async () => {
        await api.downloadAdminAutoBackup(filename);
        return `Downloaded ${filename}.`;
      },
      'Failed to download backup snapshot',
      'info',
    );
  };

  const handleDeleteAutoBackup = async (filename: string) => {
    const ok = await runAction(
      `delete-backup-${filename}`,
      async () => {
        await api.deleteAdminAutoBackup(filename);
        await queryClient.invalidateQueries({queryKey: ['admin-auto-backups']});
        return `Deleted backup snapshot ${filename}.`;
      },
      'Failed to delete backup snapshot',
      'info',
    );
    if (ok) {
      setConfirmDeleteBackup(null);
    }
  };

  const handleSwitchBackToSqlite = async () => {
    const ok = await runAction(
      'switch-to-sqlite',
      async () => {
        const res = await api.switchAdminDatabaseToSqlite({
          syncFromPostgresFirst: syncBeforeFailover,
        });
        return res.syncedBeforeSwitch
          ? `Synced ${res.syncedRows.toLocaleString()} rows and switched active runtime database to built-in SQLite.`
          : 'Switched live runtime storage to built-in SQLite.';
      },
      'Failed to switch to built-in SQLite',
      'warning',
    );
    if (ok) {
      setShowSqliteFailoverConfirm(false);
      setShowPostgresSwitch(false);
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
      title="Database & Env"
      description="Monitor your active database engine, edit and test sectioned environment variables with defaults, and sync portable settings into the database."
      breadcrumbs={[{label: 'Configuration'}, {label: 'Database & Env'}]}
      onRefresh={() => {
        void dbStatusQuery.refetch();
        void environmentStatusQuery.refetch();
        void autoBackupsQuery.refetch();
      }}
      isRefreshing={
        dbStatusQuery.isFetching ||
        environmentStatusQuery.isFetching ||
        autoBackupsQuery.isFetching
      }
      updatedAt={dbStatusQuery.dataUpdatedAt}
      isError={dbStatusQuery.isError}
      onRetry={() => {
        void dbStatusQuery.refetch();
        void environmentStatusQuery.refetch();
        void autoBackupsQuery.refetch();
      }}
      maxWidthClassName="max-w-4xl"
    >
      {!isAdminAccount ? (
        <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <p className="rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
            Only full system administrators ({user?.name || 'admin role'}) can inspect database
            configuration or manage PostgreSQL migrations and backups.
          </p>
        </div>
      ) : !status && dbStatusQuery.isLoading ? (
        <SkeletonFormSections
          sections={4}
          fieldsPerSection={2}
          label="Loading database runtime status"
          className="border-t border-neutral-200 dark:border-neutral-800"
        />
      ) : !status ? (
        <AdminEmptyState>Unable to load database configuration.</AdminEmptyState>
      ) : (
        <div className="divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {/* 1. Active Runtime Engine Overview (only shows active engine + toggle for switching) */}
          <AdminSettingsSection
            id="db-runtime"
            icon={<HardDrive className="h-4 w-4" />}
            title="Active storage engine"
            description="Only the currently active database is shown. Toggle below to connect or migrate to another PostgreSQL server."
            actions={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowPostgresSwitch((v) => !v)}
              >
                <Server className="h-3.5 w-3.5" />
                {showPostgresSwitch
                  ? 'Hide PostgreSQL switcher'
                  : status.driver === 'sqlite'
                    ? 'Switch to external PostgreSQL'
                    : 'Switch PostgreSQL server'}
              </Button>
            }
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Active engine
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

            {lastMigrationReport && (
              <div className="space-y-2.5 rounded-lg border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="h-4 w-4" />
                    Cutover complete · Active database is now PostgreSQL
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

          {/* 2. Project Environment Variables & Object Storage */}
          <AdminSettingsSection
            id="db-environment"
            icon={<KeyRound className="h-4 w-4" />}
            title="Project environment variables"
            description="Edit, add, test, and apply environment variables grouped by service (SMTP, Object storage, Database, Web Push, Security, Runtime). Applied portable settings can be imported to the database so pulling the database restores your setup."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {Boolean(environmentStatus && environmentStatus.pendingDatabaseSyncCount > 0) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleSyncEnvironmentToDatabase()}
                    disabled={!isOnline || isBusy('sync-environment-to-db')}
                  >
                    <Database className="h-3.5 w-3.5" />
                    {isBusy('sync-environment-to-db')
                      ? 'Syncing…'
                      : `Import applied to DB (${environmentStatus!.pendingDatabaseSyncCount})`}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowEnvironmentImporter((v) => !v)}
                  disabled={!isOnline}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {showEnvironmentImporter ? 'Hide .env importer' : 'Import .env'}
                </Button>
              </div>
            }
          >
            {environmentStatus && (
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Object storage
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1.5 font-display text-lg font-semibold text-black dark:text-white">
                    {environmentStatus.storage.driver === 's3' ? (
                      <>
                        <Cloud className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />
                        S3 storage
                      </>
                    ) : (
                      <>
                        <HardDrive className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />
                        Local encrypted
                      </>
                    )}
                  </p>
                  <p className="mt-1 truncate font-mono text-xs text-neutral-500 dark:text-neutral-400">
                    {environmentStatus.storage.driver === 's3'
                      ? `${environmentStatus.storage.bucket || ''}${environmentStatus.storage.region ? ` · ${environmentStatus.storage.region}` : ''}`
                      : 'Encrypted files on disk'}
                  </p>
                </div>

                <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Configured variables
                  </p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-black dark:text-white">
                    {environmentStatus.totalConfigured}
                  </p>
                  <p className="mt-1 font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                    {environmentStatus.savedRuntimeCount} saved runtime ·{' '}
                    {environmentStatus.hostEnvCount} host env
                  </p>
                </div>

                <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Synced to database
                  </p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-black dark:text-white">
                    {environmentStatus.databaseSyncedCount}
                  </p>
                  <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    {environmentStatus.pendingDatabaseSyncCount > 0
                      ? `${environmentStatus.pendingDatabaseSyncCount} pending portable sync`
                      : environmentStatus.updatedAt
                        ? `Updated ${formatAdminDateTime(environmentStatus.updatedAt)}`
                        : 'Ready for portable sync'}
                  </p>
                </div>
              </div>
            )}

            {lastImportWarnings.length > 0 && !showEnvironmentImporter && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1 space-y-1">
                  {lastImportWarnings.map((warning, idx) => (
                    <p key={idx}>{warning}</p>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setLastImportWarnings([])}
                  className="shrink-0 text-[11px] font-semibold underline hover:text-amber-950 dark:hover:text-amber-100"
                >
                  Dismiss
                </button>
              </div>
            )}

            {showEnvironmentImporter && (
              <EnvironmentConfigImporter
                mode="admin"
                isBusy={isBusy('apply-environment-configuration')}
                disabled={!isOnline}
                onApply={handleApplyEnvironmentConfiguration}
                onCancel={() => setShowEnvironmentImporter(false)}
              />
            )}

            {environmentStatus && environmentStatus.catalog && (
              <div className="space-y-3">
                <EnvironmentSectionEditor
                  catalog={environmentStatus.catalog}
                  disabled={!isOnline}
                  isBusyKey={isBusy}
                  onApplySection={handleApplyEnvironmentSection}
                  onTestSection={handleTestEnvironmentSection}
                  onRemoveOverride={handleRemoveEnvironmentOverride}
                />

                {environmentStatus.savedRuntimeCount > 0 && (
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowClearOverridesConfirm((v) => !v)}
                      disabled={!isOnline || isBusy('clear-environment-overrides')}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear all saved overrides ({environmentStatus.savedRuntimeCount})
                    </Button>
                  </div>
                )}

                {showClearOverridesConfirm && (
                  <div className="space-y-2.5 rounded-lg border border-red-200 bg-red-50/70 px-4 py-3 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/35 dark:text-red-200">
                    <p className="font-semibold">
                      Clear all {environmentStatus.savedRuntimeCount} saved runtime environment
                      override{environmentStatus.savedRuntimeCount === 1 ? '' : 's'}?
                    </p>
                    <p className="leading-relaxed">
                      Host environment variables stay intact. Database-synced keys cleared from the
                      override store will revert to local defaults until re-imported.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={!isOnline || isBusy('clear-environment-overrides')}
                        onClick={() => void handleClearEnvironmentOverrides()}
                      >
                        {isBusy('clear-environment-overrides')
                          ? 'Clearing…'
                          : 'Confirm clear overrides'}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowClearOverridesConfirm(false)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </AdminSettingsSection>

          {/* 3. External PostgreSQL Migration Panel — Hidden unless toggled open */}
          {showPostgresSwitch && (
            <AdminSettingsSection
              id="db-postgres-migrate"
              icon={<Server className="h-4 w-4" />}
              title={
                status.driver === 'sqlite'
                  ? 'Switch to external PostgreSQL'
                  : 'Switch PostgreSQL server'
              }
              description="Connect an external PostgreSQL URL, auto-create the database if missing, run all schema migrations, copy every record, and cut over live."
              actions={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowPostgresSwitch(false)}
                >
                  Hide
                </Button>
              }
            >
              <div className="space-y-4">
                {envPrefilledPostgresUrl && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      PostgreSQL connection URL and TLS mode were pre-filled from your imported{' '}
                      <code className="font-mono">.env</code>. Test the connection below, then click{' '}
                      <strong>Migrate all data &amp; switch to PostgreSQL</strong> when ready.
                    </span>
                  </div>
                )}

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
                        setEnvPrefilledPostgresUrl(false);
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

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowEnvironmentImporter(true);
                      document.getElementById('db-environment')?.scrollIntoView({behavior: 'smooth'});
                    }}
                    className="text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                  >
                    Import full .env project configuration
                  </button>
                </div>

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
                      Confirm below to replace existing rows in the target PostgreSQL database with
                      current {status.driver === 'postgres' ? 'PostgreSQL' : 'SQLite'} records.
                    </p>
                    <label className="flex cursor-pointer items-start gap-2 pt-1 font-medium">
                      <input
                        type="checkbox"
                        checked={overwriteExisting}
                        onChange={(e) => setOverwriteExisting(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-amber-400 text-red-600 focus:ring-red-600"
                      />
                      <span>
                        Overwrite existing data in the target PostgreSQL database with current
                        Huduma Guide records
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
              </div>
            </AdminSettingsSection>
          )}

          {/* 3. Built-in SQLite Backup & Recovery — Shown ONLY when PostgreSQL is active */}
          {status.driver === 'postgres' && (
            <AdminSettingsSection
              id="db-sqlite-backup"
              icon={<Archive className="h-4 w-4" />}
              title="Built-in SQLite backup & recovery"
              description="While connected to PostgreSQL, the built-in local SQLite file acts as your point-in-time backup snapshot and disaster recovery fallback."
              actions={
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => void handleBackupPostgresToSqlite()}
                  disabled={
                    !isOnline ||
                    isBusy('backup-postgres-to-sqlite') ||
                    isBusy('restore-sqlite-to-postgres') ||
                    isBusy('switch-to-sqlite')
                  }
                >
                  <Archive className="h-3.5 w-3.5" />
                  {isBusy('backup-postgres-to-sqlite')
                    ? 'Backing up PostgreSQL…'
                    : 'Back up PostgreSQL to SQLite'}
                </Button>
              }
            >
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Local snapshot file
                  </p>
                  <p className="mt-1 truncate font-mono text-sm font-semibold text-black dark:text-white">
                    {status.sqliteBackup.filename}
                  </p>
                  <p className="mt-1 font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                    {status.sqliteBackup.exists
                      ? formatByteSize(status.sqliteBackup.sizeBytes)
                      : 'Not created yet'}
                  </p>
                </div>

                <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Snapshot rows
                  </p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-black dark:text-white">
                    {status.sqliteBackup.totalRows.toLocaleString()}
                  </p>
                  <p className="mt-1 font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                    Across {status.sqliteBackup.totalTables} tables
                  </p>
                </div>

                <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Last backup
                  </p>
                  <p className="mt-1 text-sm font-semibold text-black dark:text-white">
                    {status.sqliteBackup.lastBackupAt
                      ? formatAdminDateTime(status.sqliteBackup.lastBackupAt)
                      : 'None recorded'}
                  </p>
                  <p className="mt-1 truncate font-mono text-xs text-neutral-500 dark:text-neutral-400">
                    {status.sqliteBackup.sourceHost && status.sqliteBackup.sourceDatabase
                      ? `${status.sqliteBackup.sourceHost}/${status.sqliteBackup.sourceDatabase}`
                      : status.sqliteBackup.hasAdmin
                        ? 'Includes admin account'
                        : 'Pending snapshot'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={
                    !isOnline ||
                    !status.sqliteBackup.exists ||
                    status.sqliteBackup.totalRows === 0 ||
                    isBusy('restore-sqlite-to-postgres') ||
                    isBusy('backup-postgres-to-sqlite')
                  }
                  onClick={() => {
                    setShowSqliteRestoreConfirm((v) => !v);
                    setShowSqliteFailoverConfirm(false);
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {showSqliteRestoreConfirm
                    ? 'Hide restore confirmation'
                    : 'Restore SQLite backup to PostgreSQL'}
                </Button>

                {!status.envConfigured && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={
                      !isOnline ||
                      isBusy('switch-to-sqlite') ||
                      isBusy('backup-postgres-to-sqlite')
                    }
                    onClick={() => {
                      setShowSqliteFailoverConfirm((v) => !v);
                      setShowSqliteRestoreConfirm(false);
                    }}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {showSqliteFailoverConfirm
                      ? 'Hide failover controls'
                      : 'Failover active runtime to SQLite'}
                  </Button>
                )}
              </div>

              {showSqliteRestoreConfirm && (
                <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50/70 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-200">
                  <p className="font-semibold">
                    Restore local SQLite backup ({status.sqliteBackup.totalRows.toLocaleString()}{' '}
                    rows) into active PostgreSQL?
                  </p>
                  <p className="leading-relaxed">
                    This replaces all current rows on{' '}
                    <code className="font-mono">{status.target?.database || 'PostgreSQL'}</code>{' '}
                    with the contents of <code className="font-mono">{status.sqliteBackup.filename}</code>
                    {status.sqliteBackup.lastBackupAt
                      ? ` captured on ${formatAdminDateTime(status.sqliteBackup.lastBackupAt)}`
                      : ''}
                    .
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => void handleRestoreSqliteToPostgres()}
                      disabled={!isOnline || isBusy('restore-sqlite-to-postgres')}
                    >
                      {isBusy('restore-sqlite-to-postgres')
                        ? 'Restoring snapshot…'
                        : 'Confirm restore to PostgreSQL'}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowSqliteRestoreConfirm(false)}
                      disabled={isBusy('restore-sqlite-to-postgres')}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {showSqliteFailoverConfirm && !status.envConfigured && (
                <div className="space-y-3 rounded-lg border border-red-200 bg-red-50/70 px-4 py-3 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/35 dark:text-red-200">
                  <p className="font-semibold">
                    Activate built-in SQLite as primary storage engine?
                  </p>
                  <p className="leading-relaxed">
                    Live reads and writes will cut over to{' '}
                    <code className="font-mono">{status.sqliteBackup.filename}</code>, and the active
                    PostgreSQL panel will switch cleanly to SQLite mode. Your external PostgreSQL
                    database remains untouched.
                  </p>
                  <label className="flex cursor-pointer items-start gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={syncBeforeFailover}
                      onChange={(e) => setSyncBeforeFailover(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-red-300 text-red-600 focus:ring-red-600"
                    />
                    <span>
                      Sync latest PostgreSQL data into SQLite right before switching (uncheck only
                      if PostgreSQL is unreachable)
                    </span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => void handleSwitchBackToSqlite()}
                      disabled={!isOnline || isBusy('switch-to-sqlite')}
                    >
                      {isBusy('switch-to-sqlite')
                        ? syncBeforeFailover
                          ? 'Syncing & switching…'
                          : 'Switching…'
                        : 'Confirm switch to built-in SQLite'}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowSqliteFailoverConfirm(false)}
                      disabled={isBusy('switch-to-sqlite')}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {status.envConfigured && (
                <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                  You can still create and restore SQLite backups anytime while PostgreSQL is pinned
                  via <code className="font-mono">DATABASE_URL</code> /{' '}
                  <code className="font-mono">DB_DRIVER</code>. Remove those environment overrides on
                  restart to enable full failover back to SQLite.
                </p>
              )}
            </AdminSettingsSection>
          )}

          {/* 4. Automatic Daily Backups (Every 24 hours) */}
          <AdminSettingsSection
            id="db-auto-backups"
            icon={<Clock className="h-4 w-4" />}
            title="Automatic daily backups"
            description="Snapshots are captured automatically every 24 hours in the background for both SQLite and PostgreSQL, keeping the latest rolling history on disk."
            actions={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleRunAutoBackupNow()}
                disabled={!isOnline || isBusy('run-auto-backup') || Boolean(autoBackups?.isRunning)}
              >
                <Archive className="h-3.5 w-3.5" />
                {isBusy('run-auto-backup') || autoBackups?.isRunning
                  ? 'Backing up…'
                  : 'Back up now'}
              </Button>
            }
          >
            {autoBackups ? (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      Schedule
                    </p>
                    <p className="mt-1 font-display text-lg font-semibold text-black dark:text-white">
                      {autoBackups.enabled
                        ? `Every ${autoBackups.intervalHours}h`
                        : 'Paused'}
                    </p>
                    <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                      {autoBackups.enabled
                        ? `Keeps latest ${autoBackups.retentionCount} snapshots`
                        : 'Disabled by server env'}
                    </p>
                  </div>

                  <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      Last backup
                    </p>
                    <p className="mt-1 text-sm font-semibold text-black dark:text-white">
                      {autoBackups.lastRunAt
                        ? formatAdminDateTime(autoBackups.lastRunAt)
                        : 'Pending first run'}
                    </p>
                    <p className="mt-1 font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                      {autoBackups.lastSizeBytes !== null
                        ? `${formatByteSize(autoBackups.lastSizeBytes)}${autoBackups.lastDriver ? ` · ${autoBackups.lastDriver}` : ''}`
                        : 'Scheduled automatically'}
                    </p>
                  </div>

                  <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      Next run &amp; storage
                    </p>
                    <p className="mt-1 text-sm font-semibold text-black dark:text-white">
                      {autoBackups.enabled && autoBackups.nextScheduledAt
                        ? formatAdminDateTime(autoBackups.nextScheduledAt)
                        : 'Not scheduled'}
                    </p>
                    <p className="mt-1 font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                      {autoBackups.backups.length} snapshot
                      {autoBackups.backups.length === 1 ? '' : 's'} ·{' '}
                      {formatByteSize(autoBackups.totalSizeBytes)}
                    </p>
                  </div>
                </div>

                {autoBackups.lastStatus === 'error' && autoBackups.lastError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/35 dark:text-red-200"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>Last backup failed: {autoBackups.lastError}</span>
                  </div>
                )}

                {autoBackups.backups.length === 0 ? (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    No backup snapshots saved yet. The first automatic backup runs shortly after
                    startup, or click Back up now.
                  </p>
                ) : (
                  <div className={`${ADMIN_TABLE_SURFACE} overflow-x-auto rounded-lg border-x`}>
                    <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                      <thead className={ADMIN_TABLE_HEAD}>
                        <tr className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                          <th className="px-3.5 py-2.5">Snapshot file</th>
                          <th className="px-3.5 py-2.5">Engine</th>
                          <th className="px-3.5 py-2.5">Source</th>
                          <th className="px-3.5 py-2.5 text-right">Size</th>
                          <th className="px-3.5 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200/70 dark:divide-neutral-800/70">
                        {autoBackups.backups.map((entry) => (
                          <tr key={entry.filename}>
                            <td className="px-3.5 py-2">
                              <div className="font-mono text-[11px] font-medium text-neutral-900 dark:text-neutral-100">
                                {entry.filename}
                              </div>
                              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                {formatAdminDateTime(entry.createdAt)}
                              </div>
                            </td>
                            <td className="px-3.5 py-2 text-neutral-700 dark:text-neutral-300">
                              {entry.driver === 'postgres' ? 'PostgreSQL' : 'SQLite'}
                            </td>
                            <td className="px-3.5 py-2 text-neutral-600 dark:text-neutral-400">
                              {entry.trigger === 'auto'
                                ? 'Automatic'
                                : entry.trigger === 'manual'
                                  ? 'Manual'
                                  : 'Snapshot'}
                            </td>
                            <td className="px-3.5 py-2 text-right font-mono text-[11px] tabular-nums text-neutral-700 dark:text-neutral-300">
                              {formatByteSize(entry.sizeBytes)}
                            </td>
                            <td className="px-3.5 py-2">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="xs"
                                  disabled={!isOnline || isBusy(`download-backup-${entry.filename}`)}
                                  onClick={() => void handleDownloadAutoBackup(entry.filename)}
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  Download
                                </Button>
                                {confirmDeleteBackup === entry.filename ? (
                                  <>
                                    <Button
                                      type="button"
                                      variant="destructive"
                                      size="xs"
                                      disabled={!isOnline || isBusy(`delete-backup-${entry.filename}`)}
                                      onClick={() => void handleDeleteAutoBackup(entry.filename)}
                                    >
                                      Confirm
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="xs"
                                      onClick={() => setConfirmDeleteBackup(null)}
                                    >
                                      Cancel
                                    </Button>
                                  </>
                                ) : (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="xs"
                                    disabled={!isOnline}
                                    onClick={() => setConfirmDeleteBackup(entry.filename)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <SkeletonList rows={2} withAvatar={false} withAction label="Loading automatic backup schedule" />
            )}
          </AdminSettingsSection>

          {/* 5. Schema Migrations */}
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
        </div>
      )}
    </AdminLayout>
  );
};
