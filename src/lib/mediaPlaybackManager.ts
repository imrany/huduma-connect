/**
 * Coordinates HTMLMediaElement playback across chat videos, music/audio, voice notes, and previews
 * so only one multimedia element plays at a time, and provides bounded Range chunk streaming helpers
 * for large images, music/audio, videos, and large downloadable content.
 */

const registeredElements = new Set<HTMLMediaElement>();
let activeMediaElement: HTMLMediaElement | null = null;

/**
 * Registers a media element for coordinated playback control and returns a cleanup callback.
 */
export function registerMediaElement(el: HTMLMediaElement): () => void {
  registeredElements.add(el);
  return () => {
    registeredElements.delete(el);
    if (activeMediaElement === el) {
      activeMediaElement = null;
    }
  };
}

/**
 * Claims active playback for `el`, immediately pausing any other registered video or audio
 * that is currently playing or unpaused.
 */
export function claimMediaPlayback(el: HTMLMediaElement): void {
  registeredElements.add(el);
  activeMediaElement = el;
  for (const candidate of registeredElements) {
    if (candidate === el) continue;
    if (!candidate.paused && !candidate.ended) {
      try {
        candidate.pause();
      } catch {
        // Ignore browser pause error on detached element
      }
    }
  }
}

/**
 * Releases `el` if it was the currently active element (e.g. on pause, end, or unmount).
 */
export function releaseMediaPlayback(el: HTMLMediaElement): void {
  if (activeMediaElement === el) {
    activeMediaElement = null;
  }
}

/**
 * Pauses all registered media elements (e.g. when changing channels, threads, or opening lightbox).
 */
export function pauseAllMedia(except?: HTMLMediaElement | null): void {
  for (const candidate of registeredElements) {
    if (except && candidate === except) continue;
    if (!candidate.paused && !candidate.ended) {
      try {
        candidate.pause();
      } catch {
        // Ignore browser pause error on detached element
      }
    }
  }
  if (!except) {
    activeMediaElement = null;
  } else if (activeMediaElement !== except) {
    activeMediaElement = null;
  }
}

export function readPreferredMediaStreamMb(overrideMb?: number): number {
  if (typeof overrideMb === 'number' && Number.isFinite(overrideMb) && overrideMb > 0) {
    return overrideMb;
  }
  try {
    const raw = window.localStorage.getItem('huduma-video-stream-mb');
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= 0.25 && parsed <= 16) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  try {
    const nav = navigator as Navigator & {
      connection?: {saveData?: boolean; effectiveType?: string};
    };
    if (
      nav.connection?.saveData ||
      nav.connection?.effectiveType === 'slow-2g' ||
      nav.connection?.effectiveType === '2g'
    ) {
      return 0.5;
    }
  } catch {
    // ignore connection hint errors
  }
  return 2;
}

/**
 * Appends the user's configured streaming chunk window (`streamMb`) to signed `/api/uploads/` URLs
 * without altering the path/filename/signature tokens.
 */
export function withStreamChunkParam(src: string | null | undefined, streamMb: number): string {
  if (!src) return '';
  if (
    src.startsWith('blob:') ||
    src.startsWith('data:') ||
    !/\/api\/uploads\//.test(src)
  ) {
    return src;
  }
  if (!Number.isFinite(streamMb) || streamMb <= 0) return src;
  const normalizedMb = Math.round(streamMb * 100) / 100;
  try {
    const isAbsolute = /^https?:\/\//i.test(src);
    const parsed = new URL(src, isAbsolute ? undefined : 'https://huduma.local');
    parsed.searchParams.set('streamMb', String(normalizedMb));
    return isAbsolute ? parsed.toString() : `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return src;
  }
}

/**
 * Streams a file/image/document/media URL in bounded sequential HTTP Range bursts capped to `streamMb` MB.
 * Falls back cleanly to single-response download if the origin responds with HTTP 200 instead of 206.
 */
export async function streamAssetInChunks(
  url: string,
  options?: {
    streamMb?: number;
    headers?: Record<string, string>;
    credentials?: RequestCredentials;
    signal?: AbortSignal;
    onProgress?: (loadedBytes: number, totalBytes: number | null) => void;
  },
): Promise<{blob: Blob; contentType: string}> {
  const effectiveMb = readPreferredMediaStreamMb(options?.streamMb);
  const chunkBytes = Math.max(256 * 1024, Math.round(effectiveMb * 1024 * 1024));
  const streamUrl = withStreamChunkParam(url, effectiveMb);

  const chunks: BlobPart[] = [];
  let offset = 0;
  let totalBytes: number | null = null;
  let contentType = 'application/octet-stream';

  while (true) {
    if (options?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const endRequest = offset + chunkBytes - 1;
    const reqHeaders = new Headers(options?.headers);
    reqHeaders.set('Range', `bytes=${offset}-${endRequest}`);

    const res = await fetch(streamUrl, {
      method: 'GET',
      headers: reqHeaders,
      credentials: options?.credentials ?? 'same-origin',
      signal: options?.signal,
    });

    if (!res.ok && res.status !== 206) {
      throw new Error(`Stream request failed (${res.status})`);
    }

    const ctHeader = res.headers.get('content-type');
    if (ctHeader && ctHeader !== 'application/octet-stream') {
      contentType = ctHeader;
    }

    if (res.status === 200) {
      const fullBlob = await res.blob();
      options?.onProgress?.(fullBlob.size, fullBlob.size);
      return {blob: fullBlob, contentType: fullBlob.type || contentType};
    }

    const buf = await res.arrayBuffer();
    const contentRange = res.headers.get('content-range') || '';
    const match = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(contentRange.trim());

    chunks.push(buf);
    if (match) {
      const rangeEnd = Number(match[2]);
      const parsedTotal = match[3] === '*' ? null : Number(match[3]);
      if (parsedTotal !== null && Number.isFinite(parsedTotal)) {
        totalBytes = parsedTotal;
      }
      offset = Math.max(offset + buf.byteLength, rangeEnd + 1);
      options?.onProgress?.(offset, totalBytes);
      if (buf.byteLength === 0 || (totalBytes !== null && offset >= totalBytes)) {
        break;
      }
    } else {
      offset += buf.byteLength;
      options?.onProgress?.(offset, totalBytes);
      if (buf.byteLength < chunkBytes) {
        break;
      }
    }
  }

  return {
    blob: new Blob(chunks, {type: contentType}),
    contentType,
  };
}
