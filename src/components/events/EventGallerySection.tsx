import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Images,
  Loader2,
  X,
  ZoomIn,
} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import type {EventGalleryImage} from '../../lib/api.ts';
import {formatBytesCompact, isSaveDataEnabled} from '../../lib/imageOptimize.ts';
import {useMediaLightboxChrome} from '../../lib/useMediaLightboxChrome.ts';
import {useMediaViewerGestures} from '../../lib/useMediaViewerGestures.ts';
import {Skeleton} from '../ui/skeleton.tsx';

interface EventGallerySectionProps {
  images: EventGalleryImage[];
  eventTitle: string;
  accentColor?: string;
}

const GalleryThumbTile: React.FC<{
  image: EventGalleryImage;
  index: number;
  onOpen: () => void;
}> = ({image, index, onOpen}) => {
  const [loaded, setLoaded] = useState(false);
  const [errored, setErrored] = useState(false);

  return (
    <div className="group relative overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900">
      <button
        type="button"
        onClick={onOpen}
        aria-label={image.caption ? `View photo: ${image.caption}` : `View photo ${index + 1}`}
        className="relative block aspect-[4/3] w-full overflow-hidden text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-red-600"
      >
        {!loaded && !errored && (
          <div
            aria-hidden="true"
            className="absolute inset-0 animate-pulse bg-neutral-200/80 dark:bg-neutral-800/80"
          />
        )}
        {errored ? (
          <div className="flex h-full w-full items-center justify-center text-xs text-neutral-400">
            Unavailable
          </div>
        ) : (
          <img
            src={image.thumbUrl}
            alt={image.caption || `Event photo ${index + 1}`}
            width={image.width || undefined}
            height={image.height || undefined}
            loading="lazy"
            decoding="async"
            fetchPriority={index < 3 ? 'auto' : 'low'}
            onLoad={() => setLoaded(true)}
            onError={() => setErrored(true)}
            className={`h-full w-full object-cover transition-all duration-300 group-hover:scale-[1.03] ${
              loaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100" />

        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-2.5 inline-flex h-7 w-7 items-center justify-center rounded-md bg-black/55 text-white opacity-0 backdrop-blur-xs transition-opacity duration-200 group-hover:opacity-100"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </span>

        {image.caption && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 truncate px-2.5 py-2 text-[11px] font-medium text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            {image.caption}
          </div>
        )}
      </button>

      <a
        href={image.downloadUrl}
        download={image.originalName || `event-photo-${image.id}.webp`}
        title={`Download photo (${formatBytesCompact(image.sizeBytes)})`}
        aria-label={`Download photo ${index + 1}${image.caption ? `: ${image.caption}` : ''}`}
        onClick={(e) => e.stopPropagation()}
        className="absolute right-2.5 top-2.5 inline-flex h-7 w-7 items-center justify-center rounded-md bg-black/60 text-white opacity-90 backdrop-blur-xs transition hover:bg-black/85 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-white sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
      >
        <Download className="h-3.5 w-3.5" />
      </a>
    </div>
  );
};

export const EventGallerySection: React.FC<EventGallerySectionProps> = ({
  images,
  eventTitle,
  accentColor = '#DC2626',
}) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const chrome = useMediaLightboxChrome(activeIndex !== null);
  const chromeVisible = chrome.visible;
  const [fullLoadedUrl, setFullLoadedUrl] = useState<string | null>(null);
  const [fullErroredUrl, setFullErroredUrl] = useState<string | null>(null);

  const saveData = useMemo(() => isSaveDataEnabled(), []);
  const totalThumbBytes = useMemo(
    () => images.reduce((sum, img) => sum + (img.thumbSizeBytes || 0), 0),
    [images],
  );

  const activeImage =
    activeIndex !== null && activeIndex >= 0 && activeIndex < images.length
      ? images[activeIndex]
      : null;

  const closeLightbox = useCallback(() => {
    setActiveIndex(null);
  }, []);

  const showPrev = useCallback(() => {
    setActiveIndex((idx) => {
      if (idx === null || images.length === 0) return null;
      return (idx - 1 + images.length) % images.length;
    });
  }, [images.length]);

  const showNext = useCallback(() => {
    setActiveIndex((idx) => {
      if (idx === null || images.length === 0) return null;
      return (idx + 1) % images.length;
    });
  }, [images.length]);

  const gestures = useMediaViewerGestures({
    enabled: activeIndex !== null,
    resetKey: activeImage?.url ?? activeIndex,
    allowZoom: true,
    allowHorizontalNav: images.length > 1,
    allowDismiss: true,
    onNext: showNext,
    onPrev: showPrev,
    onDismiss: closeLightbox,
    onSwipeUp: chrome.show,
    onSingleTap: chrome.toggle,
  });

  // Keyboard navigation & body scroll lock when lightbox is open
  useEffect(() => {
    if (activeIndex === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeLightbox();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        showPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        showNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeIndex, closeLightbox, showPrev, showNext]);

  // Gently prefetch adjacent full-size WebP variants only when user is NOT on Save-Data
  useEffect(() => {
    if (activeIndex === null || saveData || images.length <= 1) return;
    const targets = [
      images[(activeIndex + 1) % images.length]?.url,
      images[(activeIndex - 1 + images.length) % images.length]?.url,
    ].filter(Boolean) as string[];
    const preloaders = targets.map((src) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      return img;
    });
    return () => {
      preloaders.forEach((img) => {
        img.src = '';
      });
    };
  }, [activeIndex, images, saveData]);

  if (images.length === 0) return null;

  const isFullReady = Boolean(activeImage && fullLoadedUrl === activeImage.url);
  const isFullBroken = Boolean(activeImage && fullErroredUrl === activeImage.url);

  return (
    <section aria-labelledby="event-gallery-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Images className="h-4 w-4 text-neutral-500 dark:text-neutral-400" aria-hidden />
          <h2
            id="event-gallery-heading"
            className="text-xs font-semibold text-neutral-600 dark:text-neutral-400"
          >
            Event gallery
          </h2>
          <span className="font-mono text-[11px] font-semibold text-neutral-400 tabular-nums dark:text-neutral-500">
            {images.length} {images.length === 1 ? 'photo' : 'photos'}
          </span>
        </div>

        <span className="text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
          {saveData ? 'Low-data mode · ' : ''}
          Optimized WebP{totalThumbBytes > 0 ? ` (${formatBytesCompact(totalThumbBytes)} total)` : ''}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
        {images.map((image, idx) => (
          <GalleryThumbTile
            key={image.id}
            image={image}
            index={idx}
            onOpen={() => setActiveIndex(idx)}
          />
        ))}
      </div>

      {activeImage && activeIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${eventTitle} photo ${activeIndex + 1} of ${images.length}`}
          className="fixed inset-0 z-[90] flex flex-col bg-neutral-950/96 text-white backdrop-blur-sm transition-opacity duration-150"
          style={
            gestures.dismissProgress > 0
              ? {backgroundColor: `rgba(10, 10, 10, ${Math.max(0.25, 0.96 - gestures.dismissProgress * 0.65)})`}
              : undefined
          }
          onClick={() => {
            if (!gestures.shouldSuppressBackdropClick()) closeLightbox();
          }}
        >
          {/* Slim overlay top toolbar (hide / show) */}
          <div
            className={`absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 border-b border-white/10 bg-black/70 px-3 py-1.5 backdrop-blur-md transition-all duration-200 sm:px-4 ${
              chromeVisible
                ? 'translate-y-0 opacity-100'
                : 'pointer-events-none -translate-y-full opacity-0'
            }`}
            onClick={(e) => e.stopPropagation()}
            onMouseEnter={chrome.onChromePointerEnter}
            onMouseLeave={chrome.onChromePointerLeave}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-300">
                <span className="font-mono tabular-nums text-white">
                  {activeIndex + 1} / {images.length}
                </span>
                {activeImage.width > 0 && activeImage.height > 0 && (
                  <>
                    <span aria-hidden="true" className="text-neutral-600">
                      ·
                    </span>
                    <span className="font-mono text-[10px] text-neutral-400 tabular-nums">
                      {activeImage.width}×{activeImage.height}
                    </span>
                  </>
                )}
              </div>
              <div className="truncate text-[11px] text-neutral-400">{eventTitle}</div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <a
                href={activeImage.downloadUrl}
                download={activeImage.originalName || `event-photo-${activeImage.id}.webp`}
                title={
                  activeImage.sizeBytes > 0
                    ? `Download photo (${formatBytesCompact(activeImage.sizeBytes)})`
                    : 'Download photo'
                }
                aria-label="Download photo"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white"
              >
                <Download className="h-3.5 w-3.5" />
              </a>

              <button
                type="button"
                onClick={chrome.hide}
                title="Hide controls bar"
                aria-label="Hide controls bar"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white"
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={closeLightbox}
                title="Close (Esc)"
                aria-label="Close gallery viewer"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:border-red-500 hover:bg-red-600 focus-visible:outline-2 focus-visible:outline-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {!chromeVisible && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                chrome.show();
              }}
              title="Show controls bar"
              aria-label="Show controls bar"
              className="absolute right-2.5 top-2 z-30 inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/80"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Main progressive photo stage */}
          <div
            className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden p-2 sm:p-4"
            onClick={() => {
              if (!gestures.shouldSuppressBackdropClick()) closeLightbox();
            }}
            {...gestures.handlers}
          >
            {images.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  showPrev();
                }}
                aria-label="Previous photo"
                className={`absolute left-2 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/85 focus-visible:outline-2 focus-visible:outline-white sm:left-3 ${
                  chromeVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
                }`}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}

            <div
              className="relative flex max-h-full max-w-full cursor-pointer items-center justify-center will-change-transform"
              style={gestures.stageTransformStyle}
              onClick={gestures.handleMediaClick}
              onDoubleClick={gestures.handleMediaDoubleClick}
            >
              {/* Instant cached thumbnail base layer while high-res WebP loads */}
              <img
                src={activeImage.thumbUrl}
                alt=""
                aria-hidden="true"
                className={`max-h-[96vh] max-w-[96vw] rounded-lg object-contain transition-opacity duration-200 ${
                  isFullReady ? 'opacity-0' : 'opacity-90 blur-[2px]'
                }`}
              />

              {/* Crisp full-size optimized WebP */}
              {!isFullBroken && (
                <img
                  key={activeImage.url}
                  src={activeImage.url}
                  alt={activeImage.caption || `${eventTitle} photo ${activeIndex + 1}`}
                  decoding="async"
                  fetchPriority="high"
                  onLoad={() => setFullLoadedUrl(activeImage.url)}
                  onError={() => setFullErroredUrl(activeImage.url)}
                  className={`absolute max-h-[96vh] max-w-[96vw] rounded-lg object-contain shadow-2xl transition-opacity duration-200 ${
                    isFullReady ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              )}

              {!isFullReady && !isFullBroken && (
                <div
                  role="status"
                  aria-busy="true"
                  aria-label="Loading full photo"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center p-8"
                >
                  <span className="sr-only">Loading full photo</span>
                  <div className="flex h-[56vh] w-[min(78vw,720px)] items-center justify-center rounded-xl bg-white/10 animate-pulse">
                    <Loader2 className="h-5 w-5 animate-spin text-white/70" aria-hidden />
                  </div>
                </div>
              )}
            </div>

            {images.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  showNext();
                }}
                aria-label="Next photo"
                className={`absolute right-2 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/85 focus-visible:outline-2 focus-visible:outline-white sm:right-3 ${
                  chromeVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
                }`}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Overlay bottom caption + filmstrip */}
          {(activeImage.caption || images.length > 1) && (
            <div
              className={`absolute inset-x-0 bottom-0 z-30 space-y-2 border-t border-white/10 bg-black/70 px-3 py-2 backdrop-blur-md transition-all duration-200 sm:px-4 ${
                chromeVisible
                  ? 'translate-y-0 opacity-100'
                  : 'pointer-events-none translate-y-full opacity-0'
              }`}
              onClick={(e) => e.stopPropagation()}
              onMouseEnter={chrome.onChromePointerEnter}
              onMouseLeave={chrome.onChromePointerLeave}
            >
              {activeImage.caption && (
                <p className="mx-auto max-w-2xl text-center text-xs leading-relaxed text-neutral-200">
                  {activeImage.caption}
                </p>
              )}

              {images.length > 1 && (
                <div className="flex items-center justify-center gap-1.5 overflow-x-auto pb-0.5">
                  {images.map((thumb, idx) => {
                    const selected = idx === activeIndex;
                    return (
                      <button
                        key={thumb.id}
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        aria-label={`Jump to photo ${idx + 1}`}
                        aria-current={selected ? 'true' : undefined}
                        style={selected ? {borderColor: accentColor} : undefined}
                        className={`h-10 w-12 shrink-0 overflow-hidden rounded-md border-2 transition ${
                          selected
                            ? 'opacity-100'
                            : 'border-transparent opacity-50 hover:opacity-85'
                        }`}
                      >
                        <img
                          src={thumb.thumbUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
