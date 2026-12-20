import dns from 'node:dns/promises';
import net from 'node:net';
import type {Request, Response} from 'express';
import {checkTextAppropriateness, checkUrlSafety} from '../src/lib/profanityFilter.ts';

const MAX_BYTES = 1280 * 1024; // enough for large <head> tags (e.g. YouTube)
const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 8000;
const MAX_CACHE_ENTRIES = 500;
const cache = new Map<string, {at: number; data: LinkPreviewPayload}>();
const TTL_MS = 60 * 60 * 1000;

export interface LinkPreviewPayload {
  url: string;
  title: string | null;
  description: string | null;
  siteName: string | null;
  imageUrl: string | null;
}

export type InternalLinkResolution =
  | LinkPreviewPayload
  | {skipExternalFetch: true}
  | null;

export type InternalLinkResolver = (
  url: URL,
  req: Request,
) => InternalLinkResolution | Promise<InternalLinkResolution>;

function isPrivateAddress(ip: string): boolean {
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    return (
      v === '::' ||
      v === '::0' ||
      v === '::1' ||
      v.startsWith('fc') ||
      v.startsWith('fd') ||
      v.startsWith('fe80') ||
      v.startsWith('::ffff:')
    );
  }
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

async function assertPublicUrl(target: URL): Promise<boolean> {
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return false;
  if (target.username || target.password) return false;

  const host = target.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return false;
  }

  if (net.isIP(host)) {
    return !isPrivateAddress(host);
  }

  try {
    const addresses = await dns.lookup(host, {all: true});
    if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;|&#x0*27;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function parseTagAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z_:][-a-zA-Z0-9_.:]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(tag)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = val;
  }
  return attrs;
}

function extractMetaMap(html: string): Map<string, string> {
  const map = new Map<string, string>();
  const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of metaTags) {
    const attrs = parseTagAttributes(tag);
    const key = (attrs.property || attrs.name || '').trim().toLowerCase();
    const content = attrs.content;
    if (key && typeof content === 'string' && content.trim() && !map.has(key)) {
      map.set(key, decodeHtmlEntities(content));
    }
  }
  return map;
}

function isBotChallengeTitle(title: string | null): boolean {
  if (!title) return false;
  return /^(just a moment|attention required|before you continue to youtube|access denied|robot check|cookie check|sign in|verify you are human)/i.test(
    title.trim(),
  );
}

function isYoutubeUrl(target: URL): boolean {
  const host = target.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  return (
    host === 'youtube.com' ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com' ||
    host === 'music.youtube.com'
  );
}

async function fetchYoutubeOembed(
  target: URL,
  deadlineAt: number,
): Promise<LinkPreviewPayload | null> {
  const remainingMs = deadlineAt - Date.now();
  if (remainingMs <= 400) return null;

  const oembedUrl = new URL('https://www.youtube.com/oembed');
  oembedUrl.searchParams.set('url', target.href);
  oembedUrl.searchParams.set('format', 'json');

  if (!(await assertPublicUrl(oembedUrl))) return null;

  try {
    const response = await fetch(oembedUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(Math.min(remainingMs, 4500)),
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; HudumaHubLinkPreview/1.0)',
        accept: 'application/json',
      },
    });
    if (!response.ok) {
      void response.body?.cancel();
      return null;
    }
    const json = (await response.json()) as {
      title?: string;
      author_name?: string;
      provider_name?: string;
      thumbnail_url?: string;
    };
    if (!json.title && !json.thumbnail_url) return null;

    let imageUrl: string | null = null;
    if (json.thumbnail_url) {
      try {
        const resolved = new URL(json.thumbnail_url);
        if (resolved.protocol === 'https:') {
          imageUrl = resolved.href;
        }
      } catch {
        imageUrl = null;
      }
    }

    return {
      url: target.href,
      title: json.title ? json.title.trim() : null,
      description: json.author_name ? `Video by ${json.author_name.trim()}` : null,
      siteName: json.provider_name?.trim() || 'YouTube',
      imageUrl,
    };
  } catch {
    return null;
  }
}

async function fetchWithSafeRedirects(
  initialUrl: URL,
  userAgent: string,
  deadlineAt: number,
): Promise<{response: globalThis.Response; finalUrl: URL} | null> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!checkUrlSafety(currentUrl.href).allowed) {
      return null;
    }
    if (!(await assertPublicUrl(currentUrl))) {
      return null;
    }

    const remainingMs = deadlineAt - Date.now();
    if (remainingMs <= 200) return null;

    const response = await fetch(currentUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(remainingMs),
      headers: {
        'user-agent': userAgent,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'en-US,en;q=0.9',
      },
    });

    if (response.status >= 300 && response.status < 400) {
      void response.body?.cancel();
      const location = response.headers.get('location');
      if (!location) return null;
      try {
        currentUrl = new URL(location, currentUrl);
      } catch {
        return null;
      }
      continue;
    }

    return {response, finalUrl: currentUrl};
  }

  return null;
}

async function fetchHtmlWithFallback(
  url: URL,
  deadlineAt: number,
): Promise<{response: globalThis.Response; finalUrl: URL} | null> {
  const defaultUa = 'Mozilla/5.0 (compatible; HudumaHubLinkPreview/1.0)';
  const browserUa =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

  let result: {response: globalThis.Response; finalUrl: URL} | null = null;
  try {
    result = await fetchWithSafeRedirects(url, defaultUa, deadlineAt);
    if (result && (result.response.status === 403 || result.response.status === 406)) {
      void result.response.body?.cancel();
      result = await fetchWithSafeRedirects(url, browserUa, deadlineAt);
    }
    return result;
  } catch {
    // Retry bare apex domains with www. when TLS cert only matches *.domain or www.domain (e.g. kra.go.ke)
    if (!url.hostname.startsWith('www.') && url.hostname.includes('.') && !net.isIP(url.hostname)) {
      try {
        const wwwUrl = new URL(url.href);
        wwwUrl.hostname = `www.${url.hostname}`;
        result = await fetchWithSafeRedirects(wwwUrl, browserUa, deadlineAt);
        return result;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function storeInCache(key: string, data: LinkPreviewPayload) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, {at: Date.now(), data});
}

export function createLinkPreviewHandler(resolveInternalUrl?: InternalLinkResolver) {
  return async function linkPreviewHandler(req: Request, res: Response) {
    // Require a signed-in user here so the endpoint can't be used as an open proxy.
    let url: URL;
    try {
      url = new URL(String(req.query.url || ''));
    } catch {
      return res.json(null);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return res.json(null);

    if (resolveInternalUrl) {
      try {
        const internal = await resolveInternalUrl(url, req);
        if (internal) {
          if ('skipExternalFetch' in internal && internal.skipExternalFetch) {
            return res.json(null);
          }
          return res.json(internal);
        }
      } catch {
        // Fall through to normal cache/outbound lookup
      }
    }

    if (!checkUrlSafety(url.href).allowed) {
      return res.json(null);
    }

    const hit = cache.get(url.href);
    if (hit && Date.now() - hit.at < TTL_MS) return res.json(hit.data);

    try {
      const deadlineAt = Date.now() + REQUEST_TIMEOUT_MS;

      // YouTube frequently serves an EU GDPR consent page to cloud IPs; oEmbed resolves cleanly.
      if (isYoutubeUrl(url)) {
        const yt = await fetchYoutubeOembed(url, deadlineAt);
        if (yt) {
          const ytText = [yt.title, yt.description, yt.siteName].filter(Boolean).join(' ');
          if (!checkTextAppropriateness(ytText).allowed) {
            return res.json(null);
          }
          storeInCache(url.href, yt);
          return res.json(yt);
        }
      }

      const result = await fetchHtmlWithFallback(url, deadlineAt);
      if (!result) return res.json(null);

      const {response, finalUrl} = result;
      if (!checkUrlSafety(finalUrl.href).allowed) {
        void response.body?.cancel();
        return res.json(null);
      }
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (
        !response.ok ||
        (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml'))
      ) {
        void response.body?.cancel();
        return res.json(null);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let html = '';
      let received = 0;
      while (reader && received < MAX_BYTES) {
        const {done, value} = await reader.read();
        if (done) break;
        received += value.length;
        html += decoder.decode(value, {stream: true});
        if (/<\/head>/i.test(html)) break;
      }
      html += decoder.decode();
      void reader?.cancel();

      const metas = extractMetaMap(html);
      const rawTitleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
      const titleCandidate =
        metas.get('og:title') ??
        metas.get('twitter:title') ??
        metas.get('title') ??
        (rawTitleTag ? decodeHtmlEntities(rawTitleTag) || null : null);
      const title = titleCandidate && !isBotChallengeTitle(titleCandidate) ? titleCandidate : null;

      const description =
        metas.get('og:description') ??
        metas.get('twitter:description') ??
        metas.get('description') ??
        null;

      const siteName =
        metas.get('og:site_name') ??
        metas.get('application-name') ??
        null;

      const rawImage =
        metas.get('og:image:secure_url') ??
        metas.get('og:image:url') ??
        metas.get('og:image') ??
        metas.get('twitter:image') ??
        metas.get('twitter:image:src') ??
        null;

      let imageUrl: string | null = null;
      if (rawImage) {
        try {
          const resolved = new URL(rawImage, finalUrl.href);
          if (resolved.protocol === 'https:' && checkUrlSafety(resolved.href).allowed) {
            imageUrl = resolved.href;
          }
        } catch {
          imageUrl = null;
        }
      }

      if (!title && !description && !imageUrl) {
        return res.json(null);
      }

      const metadataText = [title, description, siteName].filter(Boolean).join(' ');
      if (metadataText && !checkTextAppropriateness(metadataText).allowed) {
        return res.json(null);
      }

      const data: LinkPreviewPayload = {
        url: finalUrl.href,
        title,
        description,
        siteName,
        imageUrl,
      };
      storeInCache(url.href, data);
      return res.json(data);
    } catch {
      return res.json(null);
    }
  };
}

export const linkPreviewHandler = createLinkPreviewHandler();