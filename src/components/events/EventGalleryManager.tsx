import {
  ArrowLeft,
  ArrowRight,
  ImagePlus,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {api, type EventGalleryImage} from '../../lib/api.ts';
import {compressImageForUpload, formatBytesCompact} from '../../lib/imageOptimize.ts';

export const MAX_EVENT_GALLERY_PHOTOS = 24;
const MAX_SINGLE_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export interface QueuedGalleryItem {
  localId: string;
  file: File;
  previewUrl: string;
  caption: string;
}

interface EventGalleryManagerProps {
  /** Provide eventId for live editing of an existing event; omit to queue items during event creation. */
  eventId?: number;
  existingImages?: EventGalleryImage[];
  onExistingChange?: (next: EventGalleryImage[]) => void;
  queuedItems?: QueuedGalleryItem[];
  onQueuedChange?: (next: QueuedGalleryItem[]) => void;
  disabled?: boolean;
  onError?: (msg: string | null) => void;
}

export const EventGalleryManager: React.FC<EventGalleryManagerProps> = ({
  eventId,
  existingImages = [],
  onExistingChange,
  queuedItems = [],
  onQueuedChange,
  disabled = false,
  onError,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [draftCaptions, setDraftCaptions] = useState<Record<number, string>>({});
  const [localError, setLocalError] = useState<string | null>(null);

  const isLiveMode = typeof eventId === 'number' && eventId > 0;
  const totalCount = existingImages.length + queuedItems.length;
  const remaining = Math.max(0, MAX_EVENT_GALLERY_PHOTOS - totalCount);

  useEffect(() => {
    const nextMap: Record<number, string> = {};
    for (const img of existingImages) {
      nextMap[img.id] = img.caption || '';
    }
    setDraftCaptions(nextMap);
  }, [existingImages]);

  const reportError = useCallback(
    (msg: string | null) => {
      setLocalError(msg);
      onError?.(msg);
    },
    [onError],
  );

  const processFiles = useCallback(
    async (fileList: FileList | File[]) => {
      if (disabled || uploading) return;
      reportError(null);

      const rawFiles = Array.from(fileList);
      if (rawFiles.length === 0) return;

      if (remaining <= 0) {
        reportError(`Maximum of ${MAX_EVENT_GALLERY_PHOTOS} gallery photos reached.`);
        return;
      }

      const validFiles: File[] = [];
      for (const file of rawFiles) {
        if (validFiles.length >= remaining) break;
        if (!ACCEPTED_TYPES.includes(file.type) && !file.type.startsWith('image/')) {
          reportError('Only JPG, PNG, WebP, or GIF photos are supported.');
          continue;
        }
        if (file.type === 'image/svg+xml') {
          reportError('SVG files are not allowed in the event gallery.');
          continue;
        }
        if (file.size > MAX_SINGLE_FILE_BYTES) {
          reportError(`"${file.name}" exceeds the 10 MB upload limit.`);
          continue;
        }
        validFiles.push(file);
      }

      if (validFiles.length === 0) return;

      setUploading(true);
      try {
        // Compress oversized camera photos to WebP client-side before uploading to save mobile data
        const optimizedFiles = await Promise.all(
          validFiles.map((f) => compressImageForUpload(f)),
        );

        if (isLiveMode && eventId) {
          const batches: File[][] = [];
          for (let i = 0; i < optimizedFiles.length; i += 10) {
            batches.push(optimizedFiles.slice(i, i + 10));
          }
          let latestList = existingImages;
          for (const batch of batches) {
            const form = new FormData();
            batch.forEach((f) => form.append('images', f));
            const res = await api.uploadEventGalleryImages(eventId, form);
            if (res.event?.galleryImages) {
              latestList = res.event.galleryImages;
            } else {
              latestList = [...latestList, ...res.images];
            }
          }
          onExistingChange?.(latestList);
        } else if (onQueuedChange) {
          const added: QueuedGalleryItem[] = optimizedFiles.map((file) => ({
            localId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            file,
            previewUrl: URL.createObjectURL(file),
            caption: '',
          }));
          onQueuedChange([...queuedItems, ...added]);
        }
      } catch (err) {
        reportError(
          err instanceof Error ? err.message : 'Unable to upload gallery photos right now.',
        );
      } finally {
        setUploading(false);
        if (inputRef.current) inputRef.current.value = '';
      }
    },
    [
      disabled,
      uploading,
      remaining,
      reportError,
      isLiveMode,
      eventId,
      existingImages,
      onExistingChange,
      queuedItems,
      onQueuedChange,
    ],
  );

  const handleDeleteExisting = async (img: EventGalleryImage) => {
    if (!isLiveMode || !eventId || busyId !== null) return;
    reportError(null);
    setBusyId(img.id);
    try {
      const res = await api.deleteEventGalleryImage(eventId, img.id);
      if (res.event?.galleryImages) {
        onExistingChange?.(res.event.galleryImages);
      } else {
        onExistingChange?.(existingImages.filter((item) => item.id !== img.id));
      }
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to delete gallery photo.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveCaption = async (img: EventGalleryImage) => {
    if (!isLiveMode || !eventId) return;
    const nextCaption = (draftCaptions[img.id] ?? '').trim();
    if (nextCaption === (img.caption || '').trim()) return;
    reportError(null);
    setBusyId(img.id);
    try {
      const res = await api.updateEventGalleryImage(eventId, img.id, {caption: nextCaption});
      onExistingChange?.(
        existingImages.map((item) => (item.id === img.id ? res.image : item)),
      );
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to save caption.');
      setDraftCaptions((prev) => ({...prev, [img.id]: img.caption || ''}));
    } finally {
      setBusyId(null);
    }
  };

  const handleMoveExisting = async (index: number, direction: -1 | 1) => {
    if (!isLiveMode || !eventId) return;
    const target = index + direction;
    if (target < 0 || target >= existingImages.length) return;
    const reordered = [...existingImages];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    onExistingChange?.(reordered);
    try {
      const res = await api.reorderEventGalleryImages(
        eventId,
        reordered.map((item) => item.id),
      );
      onExistingChange?.(res.images);
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to reorder photos.');
      onExistingChange?.(existingImages);
    }
  };

  const handleRemoveQueued = (localId: string) => {
    if (!onQueuedChange) return;
    const removed = queuedItems.find((q) => q.localId === localId);
    if (removed) URL.revokeObjectURL(removed.previewUrl);
    onQueuedChange(queuedItems.filter((q) => q.localId !== localId));
  };

  const handleMoveQueued = (index: number, direction: -1 | 1) => {
    if (!onQueuedChange) return;
    const target = index + direction;
    if (target < 0 || target >= queuedItems.length) return;
    const next = [...queuedItems];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onQueuedChange(next);
  };

  const handleQueuedCaption = (localId: string, caption: string) => {
    if (!onQueuedChange) return;
    onQueuedChange(
      queuedItems.map((q) => (q.localId === localId ? {...q, caption} : q)),
    );
  };

  return (
    <div className="min-w-0 space-y-3 sm:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
          Event photo gallery (optional)
        </span>
        <span className="font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
          {totalCount} / {MAX_EVENT_GALLERY_PHOTOS} photos
        </span>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && remaining > 0) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files?.length) {
            void processFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-xl border border-dashed px-4 py-4 text-center transition ${
          dragging
            ? 'border-red-500 bg-red-50/70 dark:border-red-500 dark:bg-red-950/30'
            : 'border-neutral-300 bg-neutral-50/60 dark:border-neutral-700 dark:bg-neutral-900/40'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif"
          disabled={disabled || uploading || remaining <= 0}
          onChange={(e) => {
            if (e.target.files?.length) {
              void processFiles(e.target.files);
            }
          }}
          className="sr-only"
          aria-label="Upload event gallery images"
        />

        <div className="flex flex-col items-center gap-1.5">
          {uploading ? (
            <Loader2 className="h-5 w-5 animate-spin text-red-600 dark:text-red-400" />
          ) : (
            <ImagePlus className="h-5 w-5 text-neutral-400 dark:text-neutral-500" />
          )}
          <div className="text-xs font-medium text-neutral-800 dark:text-neutral-200">
            {uploading
              ? 'Optimizing & uploading photos…'
              : remaining <= 0
                ? 'Gallery limit reached'
                : 'Drag & drop photos here, or select multiple images'}
          </div>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            JPG, PNG, WebP or GIF (max 10 MB each). Auto-compressed to fast, low-data WebP thumbnails & full view.
          </p>
          {remaining > 0 && (
            <button
              type="button"
              disabled={disabled || uploading}
              onClick={() => inputRef.current?.click()}
              className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-800 transition hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Add photos</span>
            </button>
          )}
        </div>
      </div>

      {localError && (
        <div
          role="alert"
          className="rounded-lg bg-red-50/80 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
        >
          {localError}
        </div>
      )}

      {/* Existing uploaded gallery photos (edit mode) */}
      {existingImages.length > 0 && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
          {existingImages.map((img, idx) => {
            const isRowBusy = busyId === img.id;
            return (
              <div
                key={img.id}
                className="flex flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-neutral-100 dark:bg-neutral-800">
                  <img
                    src={img.thumbUrl}
                    alt={img.caption || `Gallery photo ${idx + 1}`}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[10px] text-white tabular-nums">
                    {formatBytesCompact(img.sizeBytes)}
                  </span>
                  <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
                    {idx > 0 && (
                      <button
                        type="button"
                        disabled={disabled || isRowBusy}
                        onClick={() => void handleMoveExisting(idx, -1)}
                        aria-label="Move photo left"
                        className="inline-flex h-6 w-6 items-center justify-center rounded bg-black/60 text-white hover:bg-black/85 disabled:opacity-40"
                      >
                        <ArrowLeft className="h-3 w-3" />
                      </button>
                    )}
                    {idx < existingImages.length - 1 && (
                      <button
                        type="button"
                        disabled={disabled || isRowBusy}
                        onClick={() => void handleMoveExisting(idx, 1)}
                        aria-label="Move photo right"
                        className="inline-flex h-6 w-6 items-center justify-center rounded bg-black/60 text-white hover:bg-black/85 disabled:opacity-40"
                      >
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={disabled || isRowBusy}
                      onClick={() => void handleDeleteExisting(img)}
                      aria-label="Delete photo"
                      className="inline-flex h-6 w-6 items-center justify-center rounded bg-red-600/90 text-white hover:bg-red-700 disabled:opacity-40"
                    >
                      {isRowBusy ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Trash2 className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  maxLength={240}
                  value={draftCaptions[img.id] ?? ''}
                  onChange={(e) =>
                    setDraftCaptions((prev) => ({...prev, [img.id]: e.target.value}))
                  }
                  onBlur={() => void handleSaveCaption(img)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  disabled={disabled || isRowBusy}
                  placeholder="Add caption (optional)"
                  aria-label={`Caption for photo ${idx + 1}`}
                  className="h-8 border-t border-neutral-200 bg-transparent px-2 text-xs text-black placeholder-neutral-400 focus:outline-none dark:border-neutral-800 dark:text-neutral-100"
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Queued local photos (create mode) */}
      {queuedItems.length > 0 && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
          {queuedItems.map((item, idx) => (
            <div
              key={item.localId}
              className="flex flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-neutral-100 dark:bg-neutral-800">
                <img
                  src={item.previewUrl}
                  alt={item.caption || `Queued photo ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
                <span className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[10px] text-white tabular-nums">
                  {formatBytesCompact(item.file.size)}
                </span>
                <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
                  {idx > 0 && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleMoveQueued(idx, -1)}
                      aria-label="Move photo left"
                      className="inline-flex h-6 w-6 items-center justify-center rounded bg-black/60 text-white hover:bg-black/85 disabled:opacity-40"
                    >
                      <ArrowLeft className="h-3 w-3" />
                    </button>
                  )}
                  {idx < queuedItems.length - 1 && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleMoveQueued(idx, 1)}
                      aria-label="Move photo right"
                      className="inline-flex h-6 w-6 items-center justify-center rounded bg-black/60 text-white hover:bg-black/85 disabled:opacity-40"
                    >
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleRemoveQueued(item.localId)}
                    aria-label="Remove photo"
                    className="inline-flex h-6 w-6 items-center justify-center rounded bg-red-600/90 text-white hover:bg-red-700 disabled:opacity-40"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <input
                type="text"
                maxLength={240}
                value={item.caption}
                onChange={(e) => handleQueuedCaption(item.localId, e.target.value)}
                disabled={disabled}
                placeholder="Add caption (optional)"
                aria-label={`Caption for queued photo ${idx + 1}`}
                className="h-8 border-t border-neutral-200 bg-transparent px-2 text-xs text-black placeholder-neutral-400 focus:outline-none dark:border-neutral-800 dark:text-neutral-100"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
