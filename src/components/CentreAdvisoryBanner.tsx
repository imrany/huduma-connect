import {AlertTriangle, Info, Megaphone, Plus, Trash2, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useLanguage} from '../context/LanguageContext.tsx';
import {
  readCentreAdvisories,
  subscribeCentreAdvisories,
  writeCentreAdvisories,
  type AdvisorySeverity,
  type CentreAdvisory,
} from '../lib/directoryLocalState.ts';
import {Button} from './ui/button.tsx';
import {Input, Select} from './ui/input.tsx';

export const CentreAdvisoryBanner: React.FC<{className?: string}> = ({className = 'mt-6'}) => {
  const {user} = useHuduma();
  const {t} = useLanguage();
  const [advisories, setAdvisories] = useState<CentreAdvisory[]>(() => readCentreAdvisories());
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [severity, setSeverity] = useState<AdvisorySeverity>('info');

  const canManage = user?.role === 'admin' || user?.role === 'manager';

  useEffect(() => {
    return subscribeCentreAdvisories(() => setAdvisories(readCentreAdvisories()));
  }, []);

  if (advisories.length === 0 && !canManage) {
    return null;
  }

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const next: CentreAdvisory[] = [
      {
        id: `${Date.now()}`,
        title: cleanTitle,
        detail: detail.trim(),
        severity,
        updatedAt: new Date().toISOString(),
      },
      ...advisories,
    ].slice(0, 4);
    writeCentreAdvisories(next);
    setTitle('');
    setDetail('');
    setSeverity('info');
    setComposerOpen(false);
  };

  const handleRemove = (id: string) => {
    writeCentreAdvisories(advisories.filter((a) => a.id !== id));
  };

  return (
    <section
      aria-label={t('Today at this centre', 'Leo katika kituo hiki')}
      className={className}
    >
      <div className="rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-4 py-2.5 dark:border-neutral-800">
          <div className="flex items-center gap-2 text-xs font-semibold text-black dark:text-white">
            <Megaphone className="h-3.5 w-3.5 text-red-600 dark:text-red-400" aria-hidden />
            <span>{t('Today at this centre', 'Leo katika kituo hiki')}</span>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => setComposerOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
            >
              {composerOpen ? (
                <>
                  <X className="h-3.5 w-3.5" aria-hidden />
                  <span>{t('Cancel', 'Ghairi')}</span>
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                  <span>{t('Post advisory', 'Tangaza taarifa')}</span>
                </>
              )}
            </button>
          )}
        </div>

        {composerOpen && canManage && (
          <form
            onSubmit={handlePublish}
            className="grid gap-3 border-b border-neutral-100 bg-neutral-50/70 p-4 sm:grid-cols-12 dark:border-neutral-800 dark:bg-neutral-950/60"
          >
            <div className="sm:col-span-4">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder={t(
                  'e.g. NTSA portal slow today',
                  'mf. Mfumo wa NTSA uko polepole leo',
                )}
                aria-label="Advisory headline"
                className="h-9 text-xs"
              />
            </div>
            <div className="sm:col-span-4">
              <Input
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                placeholder={t(
                  'Short guidance for visitors (optional)',
                  'Maelekezo mafupi kwa wageni (hiari)',
                )}
                aria-label="Advisory details"
                className="h-9 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <Select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as AdvisorySeverity)}
                aria-label="Advisory severity"
                className="h-9 py-1 text-xs"
              >
                <option value="info">{t('Notice', 'Taarifa')}</option>
                <option value="warning">{t('Delay', 'Kuchelewa')}</option>
                <option value="urgent">{t('Downtime', 'Hitilafu')}</option>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" size="sm" className="h-9 w-full">
                {t('Publish', 'Chapisha')}
              </Button>
            </div>
          </form>
        )}

        {advisories.length === 0 ? (
          <div className="px-4 py-3 text-xs text-neutral-500 dark:text-neutral-400">
            {t(
              'No live advisories posted yet. Use “Post advisory” to alert visitors about system downtime, ready IDs, or extended hours.',
              'Hakuna taarifa za moja kwa moja bado. Tumia “Tangaza taarifa” kuwajulisha wageni kuhusu hitilafu za mfumo, vitambulisho vilivyo tayari, au saa za ziada.',
            )}
          </div>
        ) : (
          <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {advisories.map((item) => {
              const Icon = item.severity === 'info' ? Info : AlertTriangle;
              const tone =
                item.severity === 'urgent'
                  ? 'text-red-600 dark:text-red-400'
                  : item.severity === 'warning'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-[#15803D] dark:text-emerald-400';
              return (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone}`} aria-hidden />
                    <div className="min-w-0">
                      <span className="font-semibold text-black dark:text-white">{item.title}</span>
                      {item.detail && (
                        <span className="ml-2 text-neutral-600 dark:text-neutral-400">
                          {item.detail}
                        </span>
                      )}
                    </div>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => handleRemove(item.id)}
                      aria-label={`Remove advisory ${item.title}`}
                      className="shrink-0 text-neutral-400 transition hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
};
