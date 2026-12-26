import {Link} from '@tanstack/react-router';
import {ArrowRight, Bookmark, BookmarkCheck, Building2, CalendarDays, X} from 'lucide-react';
import React from 'react';
import {
  removeSavedItem,
  toggleSavedItem,
  useIsItemSaved,
  useSavedItems,
  type SavedItemKind,
} from '../lib/savedItems.ts';
import {useToast} from '../context/ToastContext.tsx';
import {Button} from './ui/button.tsx';

export const SaveItemButton: React.FC<{
  kind: SavedItemKind;
  id: string | number;
  title: string;
  subtitle?: string;
  href: string;
  accentColor?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({kind, id, title, subtitle, href, accentColor, size = 'sm', className = ''}) => {
  const isSaved = useIsItemSaved(kind, id);
  const toast = useToast();

  const handleToggle = () => {
    const nowSaved = toggleSavedItem({kind, id, title, subtitle, href, accentColor});
    toast.success(
      nowSaved
        ? `Saved ${kind === 'event' ? 'event' : 'service desk'} for quick return.`
        : `Removed from saved items.`,
    );
  };

  return (
    <Button
      type="button"
      size={size}
      variant="outline"
      aria-pressed={isSaved}
      onClick={handleToggle}
      className={className}
    >
      {isSaved ? (
        <BookmarkCheck
          className="h-3.5 w-3.5"
          style={accentColor ? {color: accentColor} : undefined}
          aria-hidden
        />
      ) : (
        <Bookmark className="h-3.5 w-3.5" aria-hidden />
      )}
      <span>{isSaved ? 'Saved' : 'Save'}</span>
    </Button>
  );
};

export const SavedItemsStrip: React.FC<{
  className?: string;
  kindFilter?: SavedItemKind;
}> = ({className = '', kindFilter}) => {
  const allSaved = useSavedItems();
  const items = kindFilter ? allSaved.filter((i) => i.kind === kindFilter) : allSaved;

  if (items.length === 0) return null;

  return (
    <section
      aria-label="Your saved services and events"
      className={`rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/60 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookmarkCheck className="h-4 w-4 text-neutral-700 dark:text-neutral-300" aria-hidden />
          <h2 className="text-sm font-semibold text-black dark:text-white">
            Your saved items
          </h2>
        </div>
        <span className="font-mono text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
          {items.length} saved
        </span>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {items.slice(0, 6).map((item) => (
          <div
            key={item.key}
            className="group flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2.5 transition hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600"
          >
            <Link to={item.href} className="flex min-w-0 flex-1 items-center gap-2.5">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-neutral-200 bg-neutral-50 text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                style={item.accentColor ? {color: item.accentColor} : undefined}
              >
                {item.kind === 'event' ? (
                  <CalendarDays className="h-4 w-4" aria-hidden />
                ) : (
                  <Building2 className="h-4 w-4" aria-hidden />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-black group-hover:underline dark:text-white">
                  {item.title}
                </span>
                <span className="block truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                  {item.subtitle || (item.kind === 'event' ? 'Saved event' : 'Service desk')}
                </span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-neutral-400 transition group-hover:translate-x-0.5 group-hover:text-black dark:group-hover:text-white" aria-hidden />
            </Link>
            <button
              type="button"
              onClick={() => removeSavedItem(item.key)}
              aria-label={`Remove ${item.title} from saved items`}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:w-9"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
};
