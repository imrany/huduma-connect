import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Play,
  RotateCcw,
  Save,
  Search,
  Server,
  Shield,
  Trash2,
} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {Button} from './ui/button.tsx';
import {Input, Select} from './ui/input.tsx';
import {
  ENVIRONMENT_CATEGORY_DESCRIPTIONS,
  ENVIRONMENT_CATEGORY_LABELS,
  ENVIRONMENT_CATEGORY_ORDER,
  type EnvironmentSectionTestResult,
  type EnvironmentVariableCategory,
  type EnvironmentVariableSource,
  type EnvironmentVariableStatusItem,
} from '../lib/environmentConfig.ts';

const CATEGORY_ICONS: Record<EnvironmentVariableCategory, React.FC<{className?: string}>> = {
  database: Database,
  storage: Cloud,
  email: Mail,
  push: Bell,
  security: Shield,
  runtime: Server,
};

const SOURCE_LABELS: Record<EnvironmentVariableSource | 'default', string> = {
  host_env: 'Host env',
  saved_runtime: 'Saved runtime',
  database: 'Database',
  default: 'Default',
};

const TEST_BUTTON_LABELS: Record<EnvironmentVariableCategory, string> = {
  database: 'Test database',
  storage: 'Test storage',
  email: 'Test SMTP',
  push: 'Test VAPID keys',
  security: 'Verify security keys',
  runtime: 'Validate runtime',
};

interface EnvironmentSectionEditorProps {
  catalog: EnvironmentVariableStatusItem[];
  disabled?: boolean;
  isBusyKey: (actionKey: string) => boolean;
  onApplySection: (options: {
    category: EnvironmentVariableCategory;
    variables: Record<string, string>;
    syncToDatabase: boolean;
  }) => Promise<boolean>;
  onTestSection: (options: {
    category: EnvironmentVariableCategory;
    variables: Record<string, string>;
  }) => Promise<EnvironmentSectionTestResult | null>;
  onRemoveOverride: (key: string) => Promise<void>;
}

export const EnvironmentSectionEditor: React.FC<EnvironmentSectionEditorProps> = ({
  catalog,
  disabled = false,
  isBusyKey,
  onApplySection,
  onTestSection,
  onRemoveOverride,
}) => {
  const [expandedCategories, setExpandedCategories] = useState<
    Record<EnvironmentVariableCategory, boolean>
  >({
    database: false,
    storage: true,
    email: true,
    push: false,
    security: false,
    runtime: false,
  });
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [testResults, setTestResults] = useState<
    Partial<Record<EnvironmentVariableCategory, EnvironmentSectionTestResult>>
  >({});
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'configured' | 'defaults'>('all');
  const [syncOnApply, setSyncOnApply] = useState(true);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const sections = useMemo(() => {
    const grouped = new Map<EnvironmentVariableCategory, EnvironmentVariableStatusItem[]>();
    for (const item of catalog) {
      const list = grouped.get(item.category) || [];
      list.push(item);
      grouped.set(item.category, list);
    }
    return ENVIRONMENT_CATEGORY_ORDER.filter((cat) => grouped.has(cat)).map((category) => {
      const allItems = grouped.get(category) || [];
      const configuredCount = allItems.filter((item) => item.isConfigured).length;
      const defaultCount = allItems.length - configuredCount;
      const syncedCount = allItems.filter((item) => item.syncedToDatabase).length;
      const filteredItems = allItems.filter((item) => {
        if (statusFilter === 'configured' && !item.isConfigured) return false;
        if (statusFilter === 'defaults' && item.isConfigured) return false;
        if (!normalizedQuery) return true;
        return (
          item.key.toLowerCase().includes(normalizedQuery) ||
          item.label.toLowerCase().includes(normalizedQuery) ||
          item.description.toLowerCase().includes(normalizedQuery)
        );
      });
      const dirtyEntries: Record<string, string> = {};
      for (const item of allItems) {
        if (Object.prototype.hasOwnProperty.call(drafts, item.key)) {
          const val = drafts[item.key].trim();
          if (val.length > 0) {
            dirtyEntries[item.key] = val;
          }
        }
      }
      return {
        category,
        label: ENVIRONMENT_CATEGORY_LABELS[category],
        description: ENVIRONMENT_CATEGORY_DESCRIPTIONS[category],
        allItems,
        filteredItems,
        configuredCount,
        defaultCount,
        syncedCount,
        dirtyEntries,
        dirtyCount: Object.keys(dirtyEntries).length,
      };
    });
  }, [catalog, drafts, normalizedQuery, statusFilter]);

  const setDraftValue = (key: string, value: string) => {
    setDrafts((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const resetSectionDrafts = (items: EnvironmentVariableStatusItem[]) => {
    setDrafts((prev) => {
      const next = {...prev};
      for (const item of items) {
        delete next[item.key];
      }
      return next;
    });
  };

  const toggleSection = (category: EnvironmentVariableCategory) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [category]: !prev[category],
    }));
  };

  const handleTest = async (
    category: EnvironmentVariableCategory,
    dirtyEntries: Record<string, string>,
  ) => {
    const result = await onTestSection({category, variables: dirtyEntries});
    if (result) {
      setTestResults((prev) => ({
        ...prev,
        [category]: result,
      }));
    }
  };

  const handleApply = async (
    category: EnvironmentVariableCategory,
    items: EnvironmentVariableStatusItem[],
    dirtyEntries: Record<string, string>,
  ) => {
    if (Object.keys(dirtyEntries).length === 0) return;
    const ok = await onApplySection({
      category,
      variables: dirtyEntries,
      syncToDatabase: syncOnApply,
    });
    if (ok) {
      resetSectionDrafts(items);
    }
  };

  const getInputValue = (item: EnvironmentVariableStatusItem): string => {
    if (Object.prototype.hasOwnProperty.call(drafts, item.key)) {
      return drafts[item.key];
    }
    if (item.isSecret) return '';
    return item.isConfigured ? item.maskedValue : '';
  };

  return (
    <div className="space-y-3">
      {/* Compact filter & portability sync bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative min-w-[200px] flex-1 max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter variables (e.g. SMTP, S3)…"
            className="h-8 pl-8 text-xs"
            aria-label="Filter environment variables"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-md border border-neutral-200 bg-neutral-50 p-0.5 text-[11px] dark:border-neutral-800 dark:bg-neutral-900">
            {(['all', 'configured', 'defaults'] as const).map((tab) => {
              const active = statusFilter === tab;
              const label =
                tab === 'all' ? 'All' : tab === 'configured' ? 'Configured' : 'Defaults';
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`rounded px-2.5 py-1 font-medium transition ${
                    active
                      ? 'bg-white text-black shadow-xs dark:bg-neutral-950 dark:text-white'
                      : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-neutral-600 dark:text-neutral-400">
            <input
              type="checkbox"
              checked={syncOnApply}
              onChange={(e) => setSyncOnApply(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-neutral-300 text-black focus:ring-neutral-400 dark:border-neutral-700"
            />
            Sync to DB on apply
          </label>
        </div>
      </div>

      {/* Sectioned accordion cards */}
      <div className="space-y-3">
        {sections.map((section) => {
          const Icon = CATEGORY_ICONS[section.category];
          const isForceExpanded = Boolean(normalizedQuery) || statusFilter !== 'all';
          const isExpanded = isForceExpanded || expandedCategories[section.category];
          const testing = isBusyKey(`test-env-${section.category}`);
          const applying = isBusyKey(`apply-env-${section.category}`);
          const testResult = testResults[section.category];

          if (isForceExpanded && section.filteredItems.length === 0) {
            return null;
          }

          return (
            <div
              key={section.category}
              id={`env-section-${section.category}`}
              className="overflow-hidden rounded-lg border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950"
            >
              <button
                type="button"
                onClick={() => toggleSection(section.category)}
                className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left transition hover:bg-neutral-50/80 dark:hover:bg-neutral-900/50"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-neutral-200 bg-neutral-50 text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-black dark:text-white">
                        {section.label}
                      </span>
                      {section.dirtyCount > 0 && (
                        <span className="font-mono text-[11px] font-medium text-amber-700 dark:text-amber-400">
                          {section.dirtyCount} unsaved edit{section.dirtyCount === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                      {section.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono tabular-nums">
                    {section.configuredCount} set · {section.defaultCount} default
                    {section.syncedCount > 0 ? ` · ${section.syncedCount} in DB` : ''}
                  </span>
                  {isExpanded ? (
                    <ChevronUp className="h-4 w-4 shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0" />
                  )}
                </div>
              </button>

              {isExpanded && (
                <div className="border-t border-neutral-200 dark:border-neutral-800">
                  {/* Per-section test/apply toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200/70 bg-neutral-50/70 px-4 py-2.5 dark:border-neutral-800/70 dark:bg-neutral-900/40">
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      {section.category === 'database'
                        ? 'Connection keys pre-fill the PostgreSQL switcher; pool settings apply live.'
                        : 'Test uses saved values plus any edits typed below before applying.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {section.dirtyCount > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={disabled || applying || testing}
                          onClick={() => resetSectionDrafts(section.allItems)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reset
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={disabled || testing || applying}
                        onClick={() => void handleTest(section.category, section.dirtyEntries)}
                      >
                        {testing ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                        {testing ? 'Testing…' : TEST_BUTTON_LABELS[section.category]}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={disabled || applying || testing || section.dirtyCount === 0}
                        onClick={() =>
                          void handleApply(section.category, section.allItems, section.dirtyEntries)
                        }
                      >
                        {applying ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        {applying
                          ? 'Applying…'
                          : section.dirtyCount > 0
                            ? `Apply (${section.dirtyCount})`
                            : 'Apply'}
                      </Button>
                    </div>
                  </div>

                  {/* Per-section live test result */}
                  {testResult && (
                    <div
                      className={`flex items-start gap-2.5 border-b px-4 py-2.5 text-xs ${
                        testResult.ok
                          ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                          : 'border-red-200 bg-red-50/70 text-red-950 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200'
                      }`}
                    >
                      {testResult.ok ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold">{testResult.summary}</span>
                          <span className="font-mono text-[10px] opacity-75">
                            {testResult.latencyMs} ms
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-relaxed opacity-90">
                          {testResult.detail}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setTestResults((prev) => {
                            const next = {...prev};
                            delete next[section.category];
                            return next;
                          })
                        }
                        className="shrink-0 text-[11px] font-semibold underline opacity-80 hover:opacity-100"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}

                  {/* Variable rows */}
                  <div className="divide-y divide-neutral-200/70 dark:divide-neutral-800/70">
                    {section.filteredItems.map((item) => {
                      const hasDraft =
                        Object.prototype.hasOwnProperty.call(drafts, item.key) &&
                        drafts[item.key].trim().length > 0;
                      const isRevealed = Boolean(revealedSecrets[item.key]);
                      const inputValue = getInputValue(item);
                      const isRemoving = isBusyKey(`remove-env-${item.key}`);

                      return (
                        <div
                          key={item.key}
                          className="grid gap-2.5 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(240px,320px)] sm:items-center"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                                {item.isSecret && <Lock className="h-3 w-3 text-neutral-400" />}
                                {item.key}
                              </span>
                              <span className="font-mono text-[10px] text-neutral-500 dark:text-neutral-400">
                                {SOURCE_LABELS[item.activeSource]}
                                {item.syncedToDatabase && item.activeSource !== 'database'
                                  ? ' · Synced to DB'
                                  : item.isConfigured && item.syncableToDatabase && !item.syncedToDatabase
                                    ? ' · Pending DB sync'
                                    : ''}
                                {item.requiresRestart ? ' · Restart' : ''}
                                {item.isDatabaseConnection && !item.isConfigured
                                  ? ' · Switcher'
                                  : ''}
                              </span>
                              {hasDraft && (
                                <span className="font-mono text-[10px] font-medium text-amber-700 dark:text-amber-400">
                                  Modified
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-neutral-700 dark:text-neutral-300">
                              {item.label}
                            </p>
                            <p className="text-[11px] leading-snug text-neutral-500 dark:text-neutral-400">
                              {item.description}
                              {item.defaultValue ? (
                                <>
                                  {' '}
                                  <span className="font-mono text-neutral-600 dark:text-neutral-300">
                                    Default: {item.defaultValue}
                                  </span>
                                </>
                              ) : null}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {item.options && item.options.length > 0 ? (
                              <Select
                                value={inputValue}
                                onChange={(e) => setDraftValue(item.key, e.target.value)}
                                disabled={disabled}
                                className="h-8 text-xs font-mono"
                                aria-label={item.key}
                              >
                                <option value="">
                                  {item.defaultValue
                                    ? `Default (${item.defaultValue})`
                                    : 'Not set'}
                                </option>
                                {item.options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </Select>
                            ) : (
                              <div className="relative flex flex-1 items-center">
                                <Input
                                  type={item.isSecret && !isRevealed ? 'password' : 'text'}
                                  value={inputValue}
                                  onChange={(e) => setDraftValue(item.key, e.target.value)}
                                  disabled={disabled}
                                  placeholder={
                                    item.isSecret
                                      ? item.isConfigured
                                        ? 'Configured — leave blank to keep'
                                        : 'Enter secret value'
                                      : item.placeholder ||
                                        (item.defaultValue
                                          ? `Default: ${item.defaultValue}`
                                          : 'Not set')
                                  }
                                  className={`h-8 font-mono text-xs ${item.isSecret ? 'pr-8' : ''}`}
                                  autoComplete="off"
                                  spellCheck={false}
                                  aria-label={item.key}
                                />
                                {item.isSecret && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedSecrets((prev) => ({
                                        ...prev,
                                        [item.key]: !prev[item.key],
                                      }))
                                    }
                                    aria-label={isRevealed ? `Hide ${item.key}` : `Show ${item.key}`}
                                    className="absolute right-2 text-neutral-400 transition hover:text-neutral-700 dark:hover:text-neutral-200"
                                  >
                                    {isRevealed ? (
                                      <EyeOff className="h-3.5 w-3.5" />
                                    ) : (
                                      <Eye className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                )}
                              </div>
                            )}

                            {item.removable && (
                              <button
                                type="button"
                                onClick={() => void onRemoveOverride(item.key)}
                                disabled={disabled || isRemoving}
                                aria-label={`Remove saved override for ${item.key}`}
                                title={`Remove saved override for ${item.key}`}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-neutral-400 transition hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-neutral-800 dark:hover:text-red-400"
                              >
                                {isRemoving ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
