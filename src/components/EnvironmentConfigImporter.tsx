import {AlertCircle, CheckCircle2, FileUp, Lock, RefreshCw} from 'lucide-react';
import React, {useMemo, useRef, useState} from 'react';
import {
  ENVIRONMENT_CATEGORY_LABELS,
  ENVIRONMENT_CATEGORY_ORDER,
  parseEnvironmentText,
  type EnvironmentParseResult,
  type EnvironmentVariableCategory,
  type ParsedEnvironmentEntry,
} from '../lib/environmentConfig.ts';
import {Button} from './ui/button.tsx';

export interface EnvironmentConfigImportPayload {
  environmentText: string;
  parsed: EnvironmentParseResult;
  connectDatabase: boolean;
}

interface EnvironmentConfigImporterProps {
  mode: 'setup' | 'admin';
  isBusy?: boolean;
  disabled?: boolean;
  onApply: (payload: EnvironmentConfigImportPayload) => Promise<boolean | void>;
  onCancel?: () => void;
}

export const EnvironmentConfigImporter: React.FC<EnvironmentConfigImporterProps> = ({
  mode,
  isBusy = false,
  disabled = false,
  onApply,
  onCancel,
}) => {
  const [environmentText, setEnvironmentText] = useState('');
  const [connectDatabase, setConnectDatabase] = useState(mode === 'setup');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const parsed = useMemo(() => parseEnvironmentText(environmentText), [environmentText]);

  const groupedEntries = useMemo(() => {
    const groups = new Map<EnvironmentVariableCategory, ParsedEnvironmentEntry[]>();
    for (const entry of parsed.entries) {
      const existing = groups.get(entry.category) || [];
      existing.push(entry);
      groups.set(entry.category, existing);
    }
    return ENVIRONMENT_CATEGORY_ORDER.filter((category) => groups.has(category)).map((category) => ({
      category,
      label: ENVIRONMENT_CATEGORY_LABELS[category],
      items: groups.get(category)!,
    }));
  }, [parsed.entries]);

  const handleLoadEnvFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 256 * 1024) return;
    const text = await file.text();
    setEnvironmentText(text);
  };

  const handleApplyClick = async () => {
    if (parsed.entries.length === 0 || isBusy || disabled) return;
    const shouldConnect = mode === 'setup' && Boolean(parsed.detectedDatabaseUrl) && connectDatabase;
    const shouldClear = await onApply({
      environmentText,
      parsed,
      connectDatabase: shouldConnect,
    });
    if (shouldClear) {
      setEnvironmentText('');
    }
  };

  const hasRecognized = parsed.entries.length > 0;
  const hasDatabaseTarget = Boolean(parsed.detectedDatabaseUrl);

  return (
    <div className="space-y-3 rounded-lg border border-neutral-300 bg-white p-3.5 dark:border-neutral-700 dark:bg-neutral-950">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h4 className="text-xs font-semibold text-neutral-900 dark:text-white">
            Import project environment configuration (.env)
          </h4>
          <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
            Paste your full <code className="font-mono">.env</code> file or load it from disk. All
            recognized variables are encrypted at rest, applied immediately, and portable settings
            are synced to the database.
          </p>
        </div>

        <div className="shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".env,text/plain,.txt"
            onChange={(e) => void handleLoadEnvFile(e)}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isBusy || disabled}
            onClick={() => fileInputRef.current?.click()}
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>Load .env file</span>
          </Button>
        </div>
      </div>

      <textarea
        rows={6}
        value={environmentText}
        onChange={(e) => setEnvironmentText(e.target.value)}
        disabled={isBusy || disabled}
        spellCheck={false}
        autoComplete="off"
        placeholder={
          'DATABASE_URL=postgresql://user:pass@host:5432/huduma_hub\nSTORAGE_DRIVER=s3\nS3_BUCKET=huduma-media\nS3_ENDPOINT=https://s3.example.com\nS3_ACCESS_KEY_ID=...\nS3_SECRET_ACCESS_KEY=...\nSMTP_HOST=smtp.example.com\nSMTP_PORT=587\nSMTP_USER=...\nSMTP_PASS=...\nVAPID_PUBLIC_KEY=...\nVAPID_PRIVATE_KEY=...\nENCRYPTION_KEY=...\nSESSION_SECRET=...'
        }
        className="w-full rounded-md border border-neutral-300 bg-neutral-50 p-2.5 font-mono text-xs text-neutral-900 focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
      />

      {environmentText.trim() && (
        <div className="space-y-2.5">
          {hasRecognized ? (
            <div className="space-y-2 rounded-lg border border-neutral-200 bg-neutral-50/80 p-3 dark:border-neutral-800 dark:bg-neutral-900/60">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {parsed.entries.length} recognized environment variable
                  {parsed.entries.length === 1 ? '' : 's'} ready to apply
                </span>
                {parsed.ignoredKeys.length > 0 && (
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {parsed.ignoredKeys.length} unrecognized skipped
                  </span>
                )}
              </div>

              <div className="space-y-2">
                {groupedEntries.map((group) => (
                  <div key={group.category} className="space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      {group.label} ({group.items.length})
                    </div>
                    <div className="grid gap-1 sm:grid-cols-2">
                      {group.items.map((item) => (
                        <div
                          key={item.key}
                          className="flex items-center justify-between gap-2 rounded border border-neutral-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-neutral-800 dark:bg-neutral-950"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            {item.isSecret && (
                              <Lock className="h-3 w-3 shrink-0 text-neutral-400" />
                            )}
                            <span className="truncate font-mono font-semibold text-neutral-900 dark:text-neutral-100">
                              {item.key}
                            </span>
                          </div>
                          <span
                            className="max-w-[46%] shrink-0 truncate font-mono text-[10px] text-neutral-500 dark:text-neutral-400"
                            title={item.isSecret ? 'Hidden secret value' : item.maskedValue}
                          >
                            {item.maskedValue}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                No recognized Huduma Guide environment variables found yet. Check that lines use{' '}
                <code className="font-mono">KEY=value</code> format.
              </span>
            </div>
          )}

          {parsed.ignoredKeys.length > 0 && (
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Ignored unrecognized keys:{' '}
              <span className="font-mono">{parsed.ignoredKeys.join(', ')}</span>
            </p>
          )}

          {parsed.invalidLines.length > 0 && (
            <p className="text-[11px] text-amber-700 dark:text-amber-400">
              Skipped malformed line{parsed.invalidLines.length === 1 ? '' : 's'}:{' '}
              <span className="font-mono">{parsed.invalidLines.join(', ')}</span>
            </p>
          )}

          {hasDatabaseTarget && mode === 'setup' && (
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900/70 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={connectDatabase}
                onChange={(e) => setConnectDatabase(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-red-600 focus:ring-red-600"
              />
              <span>
                Connect to detected PostgreSQL database and run schema migrations automatically
                (existing replicas open Sign In directly)
              </span>
            </label>
          )}

          {hasDatabaseTarget && mode === 'admin' && (
            <p className="text-[11px] leading-relaxed text-neutral-600 dark:text-neutral-400">
              Detected PostgreSQL connection settings will be pre-filled in the PostgreSQL switcher
              so you can verify and migrate safely without interrupting the active database.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" disabled={isBusy} onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={!hasRecognized || isBusy || disabled}
          onClick={() => void handleApplyClick()}
        >
          {isBusy && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
          <span>
            {isBusy
              ? mode === 'setup' && hasDatabaseTarget && connectDatabase
                ? 'Applying config & connecting PostgreSQL…'
                : 'Applying environment variables…'
              : mode === 'setup' && hasDatabaseTarget && connectDatabase
                ? 'Apply configuration & connect PostgreSQL'
                : `Apply & save${hasRecognized ? ` (${parsed.entries.length})` : ''}`}
          </span>
        </Button>
      </div>
    </div>
  );
};
