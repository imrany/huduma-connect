import dns from 'node:dns/promises';
import net from 'node:net';
import type {Request, Response} from 'express';

const MAX_BYTES = 512 * 1024; // enough for <head>
const cache = new Map<string, {at: number; data: unknown}>();
const TTL_MS = 60 * 60 * 1000;

function isPrivateAddress(ip: string): boolean {
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    return v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:');
  }
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 10 || a === 127 || a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

const meta = (html: string, key: string) =>
  html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)["']`, 'i'))?.[1] ??
  html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key}["']`, 'i'))?.[1] ??
  null;

export async function linkPreviewHandler(req: Request, res: Response) {
  // Require a signed-in user here so the endpoint can't be used as an open proxy.
  let url: URL;
  try {
    url = new URL(String(req.query.url || ''));
  } catch {
    return res.json(null);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return res.json(null);

  const hit = cache.get(url.href);
  if (hit && Date.now() - hit.at < TTL_MS) return res.json(hit.data);

  try {
    // Resolve first and refuse private ranges. For full protection, also connect to the
    // resolved IP (or use an SSRF-safe HTTP agent) so DNS can't change between check and fetch.
    const addresses = await dns.lookup(url.hostname, {all: true});
    if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) return res.json(null);

    const response = await fetch(url, {
      redirect: 'error', // a redirect could point at a private address
      signal: AbortSignal.timeout(4000),
      headers: {'user-agent': 'HudumaHubLinkPreview/1.0', accept: 'text/html'},
    });
    if (!response.ok || !(response.headers.get('content-type') || '').includes('text/html')) {
      return res.json(null);
    }

    const reader = response.body?.getReader();
    let html = '';
    let received = 0;
    while (reader && received < MAX_BYTES) {
      const {done, value} = await reader.read();
      if (done) break;
      received += value.length;
      html += new TextDecoder().decode(value, {stream: true});
      if (html.includes('</head>')) break;
    }
    void reader?.cancel();

    const image = meta(html, 'og:image');
    const data = {
      url: url.href,
      title: meta(html, 'og:title') ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ?? null,
      description: meta(html, 'og:description') ?? meta(html, 'description'),
      siteName: meta(html, 'og:site_name'),
      // Only pass https images through; consider proxying them so readers' IPs aren't exposed.
      imageUrl: image && /^https:\/\//i.test(image) ? image : null,
    };
    cache.set(url.href, {at: Date.now(), data});
    return res.json(data);
  } catch {
    return res.json(null);
  }
}