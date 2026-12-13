import {ImagePlus, RefreshCw, Trash2, Upload} from 'lucide-react';
import React, {useEffect, useId, useRef, useState} from 'react';
import {cn} from '../lib/utils.ts';
import {MediaImage} from './MediaPlaceholder.tsx';

export interface ImagePickerDropzoneProps {
  id?: string;
  label?: string;
  hint?: string;
  /** Newly selected local file */
  file?: File | null;
  /** Preview URL (DataURL, ObjectURL, or existing saved image URL) */
  previewUrl?: string | null;
  /** Primary text when no image is selected or saved */
  emptyTitle?: string;
  /** Secondary text when no image is selected or saved */
  emptyDescription?: string;
  /** Primary text when displaying a saved image URL with no local File object */
  savedTitle?: string;
  /** Secondary text when an image preview is shown */
  filledDescription?: string;
  /** Alt text for preview thumbnail */
  previewAlt?: string;
  accept?: string;
  allowedExtensions?: readonly string[];
  maxSizeBytes?: number;
  busy?: boolean;
  disabled?: boolean;
  circularPreview?: boolean;
  replaceLabel?: string;
  removeLabel?: string;
  /** Show Remove button (defaults to true when onRemove is provided and an image exists) */
  canRemove?: boolean;
  onSelectFile: (file: File) => void;
  onRemove?: () => void;
  onError?: (message: string) => void;
  className?: string;
}

const DEFAULT_ALLOWED_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico'] as const;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const ImagePickerDropzone: React.FC<ImagePickerDropzoneProps> = ({
  id: providedId,
  label,
  hint,
  file = null,
  previewUrl = null,
  emptyTitle = 'Choose an image',
  emptyDescription = 'Drag & drop an image here, paste, or click to browse (PNG, JPG, WEBP, SVG, ICO up to 5 MB).',
  savedTitle = 'Current image',
  filledDescription = 'Click or drag & drop a new image to replace.',
  previewAlt = 'Selected image preview',
  accept = 'image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon,image/vnd.microsoft.icon,.png,.jpg,.jpeg,.webp,.svg,.ico',
  allowedExtensions = DEFAULT_ALLOWED_EXTS,
  maxSizeBytes = DEFAULT_MAX_BYTES,
  busy = false,
  disabled = false,
  circularPreview = false,
  replaceLabel = 'Replace',
  removeLabel = 'Remove',
  canRemove,
  onSelectFile,
  onRemove,
  onError,
  className,
}) => {
  const autoId = useId();
  const inputId = providedId || autoId;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [objectPreview, setObjectPreview] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{w: number; h: number} | null>(null);

  useEffect(() => {
    if (previewUrl || !file) {
      setObjectPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setObjectPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file, previewUrl]);

  const resolvedPreview = previewUrl || objectPreview;

  useEffect(() => {
    setDimensions(null);
  }, [resolvedPreview]);

  const isDisabled = disabled || busy;
  const hasImage = Boolean(resolvedPreview);
  const showRemove = Boolean(onRemove) && (canRemove ?? hasImage);

  const reportError = (msg: string) => {
    setLocalError(msg);
    onError?.(msg);
  };

  const validateAndPick = (candidate: File | undefined | null) => {
    if (!candidate || isDisabled) return;

    const lowerName = candidate.name.toLowerCase();
    const hasExt = allowedExtensions.length > 0;
    const validExt = !hasExt || allowedExtensions.some((ext) => lowerName.endsWith(ext.toLowerCase()));
    const lowerType = (candidate.type || '').toLowerCase();
    const isIcoMimeFallback =
      lowerName.endsWith('.ico') &&
      (!lowerType ||
        lowerType === 'application/octet-stream' ||
        lowerType === 'application/ico' ||
        lowerType === 'application/x-icon');
    const validMime = !lowerType || lowerType.startsWith('image/') || isIcoMimeFallback;

    if (!validMime || !validExt) {
      const extLabel = allowedExtensions
        .map((e) => e.replace(/^\./, '').toUpperCase())
        .filter((v, i, arr) => v !== 'JPEG' && arr.indexOf(v) === i)
        .join(', ');
      reportError(`Choose a valid image file (${extLabel || 'PNG, JPG, WEBP, SVG, ICO'}).`);
      return;
    }

    if (candidate.size > maxSizeBytes) {
      reportError(`Image must be ${formatBytes(maxSizeBytes)} or smaller.`);
      return;
    }

    setLocalError(null);
    onSelectFile(candidate);
  };

  const openFilePicker = () => {
    if (isDisabled) return;
    inputRef.current?.click();
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    if (isDisabled) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) validateAndPick(dropped);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (isDisabled) return;
    const clipboardFiles = e.clipboardData?.files;
    if (clipboardFiles && clipboardFiles.length > 0) {
      const imageFile = Array.from(clipboardFiles).find((f) => f.type.startsWith('image/'));
      if (imageFile) {
        e.preventDefault();
        validateAndPick(imageFile);
        return;
      }
    }
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          const ext = blob.type.split('/')[1]?.split('+')[0] || 'png';
          const normalized = blob.name
            ? blob
            : new File([blob], `pasted-image.${ext}`, {type: blob.type || 'image/png'});
          validateAndPick(normalized);
          return;
        }
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isDisabled) return;
    if (e.key === 'Enter' || e.key === ' ') {
      if (e.target !== e.currentTarget) return;
      e.preventDefault();
      openFilePicker();
    }
  };

  return (
    <div className={className}>
      {label && (
        <label
          htmlFor={inputId}
          className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300"
        >
          {label}
        </label>
      )}

      <div
        role="button"
        tabIndex={isDisabled ? -1 : 0}
        aria-disabled={isDisabled}
        aria-label={label || (hasImage ? 'Replace selected image' : emptyTitle)}
        onClick={openFilePicker}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onDragEnter={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!isDisabled) setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!isDisabled && !dragging) setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDragging(false);
          }
        }}
        onDrop={handleDrop}
        className={cn(
          'group flex flex-wrap items-center gap-3 rounded-lg border border-dashed px-3 py-3 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600/30 sm:flex-nowrap sm:gap-4 sm:px-4 sm:py-3.5',
          isDisabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
          dragging
            ? 'border-red-500 bg-red-50/50 dark:border-red-500 dark:bg-red-950/30'
            : 'border-neutral-300 bg-white hover:border-red-500 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:border-red-500',
        )}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={accept}
          disabled={isDisabled}
          className="sr-only"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            e.target.value = '';
            validateAndPick(chosen);
          }}
        />

        {/* Thumbnail preview in place of the image icon */}
        <div
          className={cn(
            'relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden border transition',
            circularPreview ? 'rounded-full' : 'rounded-lg',
            resolvedPreview
              ? 'border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-950'
              : 'border-neutral-200 bg-neutral-100 text-neutral-500 group-hover:border-red-300 group-hover:text-red-600 dark:border-neutral-800 dark:bg-neutral-800 dark:text-neutral-400 dark:group-hover:border-red-800 dark:group-hover:text-red-400',
          )}
        >
          {resolvedPreview ? (
            <MediaImage
              src={resolvedPreview}
              alt={previewAlt}
              referrerPolicy="no-referrer"
              wrapperClassName="h-full w-full"
              placeholderContent={<ImagePlus className="h-4 w-4 opacity-60" aria-hidden />}
              fallback={<ImagePlus className="h-5 w-5 text-neutral-400" aria-hidden />}
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  setDimensions({w: img.naturalWidth, h: img.naturalHeight});
                }
              }}
              className="h-full w-full object-cover"
            />
          ) : (
            <ImagePlus className="h-5 w-5" aria-hidden />
          )}
        </div>

        {/* File / status text */}
        <div className="min-w-0 flex-1 basis-44">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
              {dragging
                ? 'Drop image here to upload'
                : busy
                  ? 'Uploading image…'
                  : file
                    ? file.name
                    : hasImage
                      ? savedTitle
                      : emptyTitle}
            </span>
            {!dragging && !busy && file && (
              <span className="font-mono text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                {formatBytes(file.size)}
              </span>
            )}
            {!dragging && !busy && dimensions && (
              <span className="font-mono text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                {dimensions.w}×{dimensions.h}
              </span>
            )}
          </div>
          <div className="mt-0.5 line-clamp-2 text-xs text-neutral-500 sm:truncate dark:text-neutral-400">
            {dragging
              ? 'Release to preview and attach this image.'
              : hasImage
                ? filledDescription
                : emptyDescription}
          </div>
        </div>

        {/* Inline picker actions */}
        <div
          className="ml-auto flex shrink-0 items-center gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          {hasImage ? (
            <>
              <button
                type="button"
                disabled={isDisabled}
                onClick={(e) => {
                  e.stopPropagation();
                  openFilePicker();
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition hover:border-neutral-400 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:border-neutral-600 dark:hover:bg-neutral-800"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                <span>{replaceLabel}</span>
              </button>
              {showRemove && (
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    setLocalError(null);
                    if (inputRef.current) inputRef.current.value = '';
                    onRemove?.();
                  }}
                  aria-label={removeLabel}
                  className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:border-red-900 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  <span className="hidden sm:inline">{removeLabel}</span>
                </button>
              )}
            </>
          ) : (
            <span className="hidden items-center gap-1.5 whitespace-nowrap rounded-md border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition group-hover:border-red-300 group-hover:text-red-600 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-300 dark:group-hover:border-red-800 dark:group-hover:text-red-400 sm:inline-flex">
              <Upload className="h-3.5 w-3.5" aria-hidden />
              <span>Browse</span>
            </span>
          )}
        </div>
      </div>

      {localError && !onError && (
        <p role="alert" className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
          {localError}
        </p>
      )}
      {hint && <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">{hint}</p>}
    </div>
  );
};
