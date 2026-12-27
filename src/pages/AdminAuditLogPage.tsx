import {useQuery} from '@tanstack/react-query';
import {Download, History, Search} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {ADMIN_TABLE_SURFACE, AdminEmptyState, AdminSection} from '../components/AdminUiPrimitives.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Select} from '../components/ui/input.tsx';
import {SkeletonList} from '../components/ui/skeleton.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {formatAdminDateTime, useAdminGuard} from '../lib/adminHelpers.ts';
import {api, type ComplianceAuditItem} from '../lib/api.ts';
import {downloadTextFile} from '../lib/utils.ts';

const AUDIT_CATEGORY_LABELS: Record<ComplianceAuditItem['category'], string> = {
  consent: 'Consent & notices',
  identity_access: 'Identity & ID access',
  data_export: 'Data portability',
  erasure: 'Account erasure',
  security: 'Security & sessions',
  governance: 'Governance & roles',
};

function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = String(raw ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const AdminAuditLogPage: React.FC = () => {
  const toast = useToast();
  const {ready, isOnline} = useAdminGuard();
  const [limit, setLimit] = useState(100);
  const [categoryFilter, setCategoryFilter] = useState<'all' | ComplianceAuditItem['category']>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const {data, isLoading, isError, isFetching, dataUpdatedAt, refetch} = useQuery({
    queryKey: ['compliance-audit', limit],
    enabled: Boolean(ready && isOnline),
    queryFn: () => api.getComplianceAuditLogs(limit),
  });

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.logs || []).filter((log) => {
      if (categoryFilter !== 'all' && log.category !== categoryFilter) return false;
      if (!q) return true;
      return [log.actorName, log.targetName, log.action, log.summary, log.ipAddress].some((v) =>
        v?.toLowerCase().includes(q),
      );
    });
  }, [data?.logs, categoryFilter, searchQuery]);

  if (!ready) return null;

  const handleExportAudit = (format: 'csv' | 'json') => {
    if (filteredLogs.length === 0) return;
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      const payload = {
        exportedAt: new Date().toISOString(),
        categoryFilter,
        searchQuery: searchQuery.trim() || null,
        count: filteredLogs.length,
        entries: filteredLogs,
      };
      downloadTextFile(
        `huduma-compliance-audit-${dateStamp}.json`,
        JSON.stringify(payload, null, 2),
        'application/json;charset=utf-8',
      );
    } else {
      const headers = [
        'ID',
        'Category',
        'Action',
        'Summary',
        'Actor',
        'Target',
        'IP Address',
        'Timestamp',
      ];
      const rows = filteredLogs.map((log) =>
        [
          log.id,
          AUDIT_CATEGORY_LABELS[log.category] || log.category,
          log.action,
          log.summary,
          log.actorName || 'System',
          log.targetName || '',
          log.ipAddress || '',
          log.createdAt,
        ]
          .map(escapeCsvCell)
          .join(','),
      );
      const csv = `${headers.map(escapeCsvCell).join(',')}\n${rows.join('\n')}\n`;
      downloadTextFile(`huduma-compliance-audit-${dateStamp}.csv`, csv, 'text/csv;charset=utf-8');
    }
    toast.success(`Exported ${filteredLogs.length} audit log entries (${format.toUpperCase()}).`);
  };

  return (
    <AdminLayout
      title="Compliance & security audit trail"
      description="Tamper-evident record of consent events, biometric & National ID access, data exports, and role changes."
      breadcrumbs={[{label: 'Members & Compliance'}, {label: 'Audit trail'}]}
      onRefresh={() => void refetch()}
      isRefreshing={isFetching}
      updatedAt={dataUpdatedAt}
      isError={isError}
      onRetry={() => void refetch()}
    >
      <AdminSection
        title="Audit entries"
        description={
          data
            ? `${filteredLogs.length} of ${data.logs.length} entr${data.logs.length === 1 ? 'y' : 'ies'} shown`
            : 'Kenya Data Protection Act, 2019 accountability log'
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={filteredLogs.length === 0}
              onClick={() => handleExportAudit('csv')}
            >
              <Download className="h-3.5 w-3.5" aria-hidden />
              <span>Export CSV</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={filteredLogs.length === 0}
              onClick={() => handleExportAudit('json')}
            >
              <Download className="h-3.5 w-3.5" aria-hidden />
              <span>Export JSON</span>
            </Button>
          </div>
        }
      >
        <div className="grid gap-2 py-3 sm:grid-cols-[1fr_auto_auto] sm:items-center">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <Input
              type="search"
              aria-label="Search audit log"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search actor, target user, action, summary, or IP"
              className="w-full py-2 pl-8 pr-3 text-xs"
            />
          </div>
          <Select
            aria-label="Filter by audit category"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'all' | ComplianceAuditItem['category'])
            }
            className="px-3 py-2 text-xs"
          >
            <option value="all">All categories</option>
            <option value="consent">Consent &amp; notices</option>
            <option value="identity_access">Identity &amp; ID access</option>
            <option value="data_export">Data portability</option>
            <option value="erasure">Account erasure</option>
            <option value="security">Security &amp; sessions</option>
            <option value="governance">Governance &amp; roles</option>
          </Select>
          <Select
            aria-label="Audit history window"
            value={String(limit)}
            onChange={(e) => setLimit(Number(e.target.value))}
            className="px-3 py-2 text-xs"
          >
            <option value="50">Latest 50</option>
            <option value="100">Latest 100</option>
            <option value="200">Latest 200</option>
          </Select>
        </div>

        {!data ? (
          isLoading ? (
            <SkeletonList rows={5} withAvatar={false} withAction={false} bordered={false} label="Loading audit trail" />
          ) : (
            <AdminEmptyState>
              {!isOnline ? 'Reconnect to load audit logs.' : 'No audit logs loaded.'}
            </AdminEmptyState>
          )
        ) : filteredLogs.length === 0 ? (
          <AdminEmptyState>
            <div className="flex flex-col items-center gap-2">
              <History className="h-5 w-5 text-neutral-400" aria-hidden />
              <span>No audit entries match these filters.</span>
            </div>
          </AdminEmptyState>
        ) : (
          <ul className={`divide-y divide-neutral-200/60 dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
            {filteredLogs.map((log) => (
              <li key={log.id} className="space-y-1 px-2 py-3.5 text-xs sm:px-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-red-600 dark:text-red-400">
                      {AUDIT_CATEGORY_LABELS[log.category] || log.category}
                    </span>
                    <span className="text-neutral-300 dark:text-neutral-700">·</span>
                    <span className="font-mono text-[11px] text-neutral-600 dark:text-neutral-400">
                      {log.action}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                    {log.ipAddress && <span className="font-mono">{log.ipAddress}</span>}
                    <span>{formatAdminDateTime(log.createdAt)}</span>
                  </div>
                </div>

                <p className="text-neutral-800 dark:text-neutral-200">{log.summary}</p>

                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span>Actor: </span>
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">
                    {log.actorName || 'System'}
                  </span>
                  {log.targetName && (
                    <>
                      <span> → Target: </span>
                      <span className="font-medium text-neutral-800 dark:text-neutral-200">
                        {log.targetName}
                      </span>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </AdminSection>
    </AdminLayout>
  );
};
