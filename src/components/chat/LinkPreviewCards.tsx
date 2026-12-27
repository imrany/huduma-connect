import {useQuery} from '@tanstack/react-query';
import {Link2, Loader2, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {api} from '../../lib/api.ts';
import {MediaImage} from '../MediaPlaceholder.tsx';
import {Skeleton} from '../ui/skeleton.tsx';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

type LinkPreviewData = {
  url?: string;
  title?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  siteName?: string | null;
};

/** Needs a server endpoint (see api.getLinkPreview); without one, links simply show no preview. */
async function fetchLinkPreview(url: string): Promise<LinkPreviewData | null> {
  const fn = (api as unknown as {getLinkPreview?: (u: string) => Promise<LinkPreviewData | null>})
    .getLinkPreview;
  if (typeof fn !== 'function') return null;
  return fn.call(api, url);
}

export const LinkPreviewCard: React.FC<{
  url: string;
  online: boolean;
  onOpen: (url: string) => void;
  onDismiss: () => void;
}> = ({url, online, onOpen, onDismiss}) => {
  const {data} = useQuery({
    queryKey: ['link-preview', url],
    queryFn: () => fetchLinkPreview(url),
    enabled: online,
    staleTime: 1000 * 60 * 10,
    retry: 1,
  });
  const [imageFailed, setImageFailed] = useState(false);

  if (!data || (!data.title && !data.description && !data.imageUrl)) return null;

  let host = '';
  try {
    host = new URL(data.url || url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }

  return (
    <div className="group/preview relative mt-1.5 max-w-md overflow-hidden rounded-lg border border-neutral-200 bg-neutral-50 p-3 pr-9 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="text-xs text-neutral-500 dark:text-neutral-400">{data.siteName || host}</div>
      {data.title && (
        <button
          type="button"
          onClick={() => onOpen(url)}
          className={`mt-0.5 block text-left text-sm font-semibold text-sky-700 hover:underline dark:text-sky-400 ${FOCUS_RING}`}
        >
          {data.title}
        </button>
      )}
      {data.description && (
        <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
          {data.description}
        </p>
      )}
      {data.imageUrl && !imageFailed && (
        <button
          type="button"
          onClick={() => onOpen(url)}
          className="mt-2 block"
          aria-label={`Open ${host}`}
        >
          <MediaImage
            src={data.imageUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            wrapperClassName="rounded"
            loadingWrapperClassName="h-36 w-64 max-w-full bg-neutral-200 dark:bg-neutral-800"
            onError={() => setImageFailed(true)}
            className="max-h-56 max-w-full rounded object-cover"
          />
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Hide link preview"
        title="Hide preview"
        className={`absolute right-1.5 top-1.5 rounded p-1 text-neutral-400 opacity-0 transition hover:bg-neutral-200 hover:text-black focus:opacity-100 group-hover/preview:opacity-100 dark:hover:bg-neutral-800 dark:hover:text-white [@media(hover:none)]:opacity-100 ${FOCUS_RING}`}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

export const ComposerLinkPreviewCard: React.FC<{
  url: string;
  online: boolean;
  onOpen: (url: string) => void;
  onDismiss: () => void;
}> = ({url, online, onOpen, onDismiss}) => {
  const {data, isLoading} = useQuery({
    queryKey: ['link-preview', url],
    queryFn: () => fetchLinkPreview(url),
    enabled: online,
    staleTime: 1000 * 60 * 10,
    retry: 1,
  });
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [url]);

  let host = '';
  try {
    host = new URL(data?.url || url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }

  return (
    <div className="flex items-start gap-3 border-b border-neutral-200 bg-neutral-100 px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-900">
      {data?.imageUrl && !imageFailed ? (
        <MediaImage
          src={data.imageUrl}
          alt=""
          referrerPolicy="no-referrer"
          wrapperClassName="h-12 w-12 shrink-0 rounded border border-neutral-200 dark:border-neutral-700"
          onError={() => setImageFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-neutral-200 bg-white text-sky-600 dark:border-neutral-700 dark:bg-neutral-950 dark:text-sky-400">
          {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
          <span className="truncate font-medium">{data?.siteName || host}</span>
          {isLoading && <Skeleton className="h-2.5 w-16" aria-label="Loading preview" />}
        </div>
        {isLoading ? (
          <div className="mt-1 space-y-1">
            <Skeleton className="h-3 w-48 max-w-[85%]" />
            <Skeleton className="h-2.5 w-64 max-w-full" />
          </div>
        ) : data?.title ? (
          <button
            type="button"
            onClick={() => onOpen(url)}
            className="block max-w-full truncate text-left text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
          >
            {data.title}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpen(url)}
            className="block max-w-full truncate text-left text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
          >
            {url}
          </button>
        )}
        {data?.description && (
          <p className="mt-0.5 line-clamp-1 text-[11px] text-neutral-600 dark:text-neutral-400">
            {data.description}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss link preview"
        title="Hide link preview"
        className="shrink-0 rounded p-1 text-neutral-400 transition hover:bg-neutral-200 hover:text-black dark:hover:bg-neutral-800 dark:hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
