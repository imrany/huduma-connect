import dns from 'node:dns/promises';
import net from 'node:net';
import {validateKenyanSupportPhone} from '../src/lib/phone.ts';
import {checkTextAppropriateness, checkUrlSafety} from '../src/lib/profanityFilter.ts';
import {deriveDepartmentShortCode} from '../src/lib/shortCode.ts';

const MAX_HTML_BYTES = 512 * 1024;
const MAX_JSON_BYTES = 256 * 1024;
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const DEFAULT_DEADLINE_MS = 7000;
const POSITIVE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const NEGATIVE_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 300;

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const DIRECTORY_UA =
  'HudumaHubDirectoryService/1.0 (+https://hudumakenya.go.ke)';

export interface DepartmentLookupResult {
  found: boolean;
  name?: string;
  shortCode?: string;
  description?: string;
  companyEmail?: string;
  companyPhone?: string;
  serviceHours?: string;
  servicesOffered?: string;
  accentColor?: string;
  logoUrl?: string;
  websiteUrl?: string;
}

export interface WebKnowledgeSnippet {
  title: string;
  url: string;
  snippet: string;
  emails: string[];
  phones: string[];
  services: string[];
  serviceHours: string | null;
}

export interface DepartmentLiveGuideLink {
  label: string;
  url: string;
  kind:
    | 'portal'
    | 'services'
    | 'contact'
    | 'faq'
    | 'requirements'
    | 'updates'
    | 'downloads'
    | 'about';
}

export interface DepartmentLiveGuideFaq {
  question: string;
  answer: string;
}

export interface DepartmentLiveGuideUpdate {
  title: string;
  url?: string;
}

export interface DepartmentLiveGuide {
  found: boolean;
  fetchedAt: string;
  sourceName?: string;
  websiteUrl?: string;
  summary?: string;
  serviceHours?: string;
  contactEmails: string[];
  contactPhones: string[];
  services: string[];
  requirements: string[];
  updates: DepartmentLiveGuideUpdate[];
  faqs: DepartmentLiveGuideFaq[];
  helpfulLinks: DepartmentLiveGuideLink[];
}

export interface SafeLogoAsset {
  bytes: Buffer;
  contentType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | 'image/x-icon';
  ext: 'png' | 'jpg' | 'webp' | 'gif' | 'ico';
}

interface CacheEntry<T> {
  at: number;
  ttl: number;
  data: T;
}

const LIVE_GUIDE_POSITIVE_TTL_MS = 15 * 60 * 1000;
const LIVE_GUIDE_NEGATIVE_TTL_MS = 3 * 60 * 1000;
const LIVE_GUIDE_FORCE_COOLDOWN_MS = 60 * 1000;
const LIVE_GUIDE_DEADLINE_MS = 8500;

const deptCache = new Map<string, CacheEntry<DepartmentLookupResult>>();
const deptInFlight = new Map<string, Promise<DepartmentLookupResult>>();
const liveGuideCache = new Map<string, CacheEntry<DepartmentLiveGuide>>();
const liveGuideInFlight = new Map<string, Promise<DepartmentLiveGuide>>();

// ---------------------------------------------------------------------------
// Network safety & SSRF protection
// ---------------------------------------------------------------------------

export function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    return (
      v === '::' ||
      v === '::0' ||
      v === '::1' ||
      v.startsWith('fc') ||
      v.startsWith('fd') ||
      v.startsWith('fe80') ||
      v.startsWith('ff') ||
      v.startsWith('::ffff:') ||
      v.startsWith('64:ff9b:')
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
    (a === 192 && b === 0) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

export async function assertPublicUrl(target: URL): Promise<boolean> {
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return false;
  if (target.username || target.password) return false;
  if (target.port && target.port !== '80' && target.port !== '443') return false;

  const host = target.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return false;
  }
  if (net.isIP(host)) {
    return !isPrivateOrReservedIp(host);
  }
  try {
    const addresses = await dns.lookup(host, {all: true});
    if (addresses.length === 0 || addresses.some((a) => isPrivateOrReservedIp(a.address))) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function safeFetchWithRedirects(
  initialUrl: URL,
  deadlineAt: number,
  options: {
    userAgent: string;
    accept: string;
    maxHopTimeoutMs?: number;
    signal?: AbortSignal;
  },
): Promise<{response: globalThis.Response; finalUrl: URL} | null> {
  let current = initialUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (options.signal?.aborted) return null;
    if (!checkUrlSafety(current.href).allowed) return null;
    if (!(await assertPublicUrl(current))) return null;

    const remaining = deadlineAt - Date.now();
    if (remaining <= 200) return null;
    const hopTimeout = Math.min(remaining, options.maxHopTimeoutMs ?? 3800);
    const timeoutSignal = AbortSignal.timeout(hopTimeout);
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeoutSignal])
      : timeoutSignal;

    let response: globalThis.Response;
    try {
      response = await fetch(current, {
        redirect: 'manual',
        signal,
        headers: {
          'user-agent': options.userAgent,
          accept: options.accept,
          'accept-language': 'en-US,en;q=0.9',
        },
      });
    } catch {
      return null;
    }

    if (response.status >= 300 && response.status < 400) {
      void response.body?.cancel();
      const loc = response.headers.get('location');
      if (!loc) return null;
      try {
        current = new URL(loc, current);
      } catch {
        return null;
      }
      continue;
    }

    if (!checkUrlSafety(current.href).allowed) {
      void response.body?.cancel();
      return null;
    }
    return {response, finalUrl: current};
  }
  return null;
}

async function readBoundedText(response: globalThis.Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let out = '';
  let received = 0;
  try {
    while (received < maxBytes) {
      const {done, value} = await reader.read();
      if (done) break;
      const chunk =
        received + value.length > maxBytes ? value.subarray(0, maxBytes - received) : value;
      received += chunk.length;
      out += decoder.decode(chunk, {stream: true});
    }
    out += decoder.decode();
  } catch {
    // Return partial text if stream aborted mid-read after receiving meaningful bytes
  } finally {
    void reader.cancel();
  }
  return out;
}

async function readBoundedBuffer(
  response: globalThis.Response,
  maxBytes: number,
): Promise<Buffer | null> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      void response.body?.cancel();
      return null;
    }
  }
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) {
        void reader.cancel();
        return null;
      }
      chunks.push(Buffer.from(value));
    }
  } catch {
    return null;
  } finally {
    void reader.cancel();
  }
  return Buffer.concat(chunks, total);
}

async function fetchHtmlPage(
  url: URL,
  deadlineAt: number,
  signal?: AbortSignal,
): Promise<{html: string; finalUrl: URL} | null> {
  const attempt = async (target: URL) => {
    const remaining = deadlineAt - Date.now();
    if (remaining <= 400) return null;
    const res = await safeFetchWithRedirects(target, deadlineAt, {
      userAgent: BROWSER_UA,
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      maxHopTimeoutMs: Math.min(remaining, 4800),
      signal,
    });
    if (!res) return null;
    const ct = (res.response.headers.get('content-type') || '').toLowerCase();
    if (
      !res.response.ok ||
      (!ct.includes('text/html') && !ct.includes('application/xhtml+xml'))
    ) {
      void res.response.body?.cancel();
      return null;
    }
    const html = await readBoundedText(res.response, MAX_HTML_BYTES);
    if (!html || html.length < 150) return null;
    return {html, finalUrl: res.finalUrl};
  };

  const first = await attempt(url);
  if (first) return first;

  // Retry apex <-> www only when plenty of budget remains
  if (
    !signal?.aborted &&
    deadlineAt - Date.now() >= 2000 &&
    !net.isIP(url.hostname) &&
    url.hostname.includes('.')
  ) {
    const alt = new URL(url.href);
    alt.hostname = url.hostname.startsWith('www.')
      ? url.hostname.slice(4)
      : `www.${url.hostname}`;
    return attempt(alt);
  }
  return null;
}

async function fetchJsonSafe<T>(
  url: URL,
  deadlineAt: number,
  userAgent = DIRECTORY_UA,
  signal?: AbortSignal,
): Promise<T | null> {
  const res = await safeFetchWithRedirects(url, deadlineAt, {
    userAgent,
    accept: 'application/json',
    maxHopTimeoutMs: 2800,
    signal,
  });
  if (!res) return null;
  if (!res.response.ok) {
    void res.response.body?.cancel();
    return null;
  }
  const text = await readBoundedText(res.response, MAX_JSON_BYTES);
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Text, HTML & Structured Extraction Helpers
// ---------------------------------------------------------------------------

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'of',
  'in',
  'on',
  'at',
  'to',
  'by',
  'with',
  'from',
  'a',
  'an',
  'is',
  'are',
  'be',
  'or',
  'kenya',
  'kenyan',
  'official',
  'home',
  'welcome',
  'portal',
  'site',
  'website',
  'page',
  'department',
  'desk',
  'room',
  'counter',
  'services',
  'service',
  'office',
]);

function decodeEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;|&#x0*27;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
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

function stripTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  );
}

function parseAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_.:]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag)) !== null) {
    attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return attrs;
}

function isChallengeOrErrorText(text: string): boolean {
  return /^(just a moment|attention required|access denied|403 forbidden|404 not found|error|robot check|verify you are human|please wait|loading|redirecting|welcome to nginx|apache2|index of|under construction)/i.test(
    text.trim(),
  );
}

function isJunkText(text: string): boolean {
  return /(cookie|privacy policy|terms of (?:use|service)|skip to (?:main )?content|javascript (?:is )?(?:required|disabled)|all rights reserved|copyright \xa9|\u00a9\s*20\d\d|enable cookies|browser is out of date|toggle navigation|menu|sign in|log in)/i.test(
    text,
  );
}

function cleanDescription(raw: string, maxLen = 240): string | undefined {
  let text = decodeEntities(raw).replace(/\s+/g, ' ').trim();
  if (text.length < 25 || isChallengeOrErrorText(text) || isJunkText(text)) return undefined;
  if (text.length > maxLen) {
    const cut = text.slice(0, maxLen);
    const sentenceEnd = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '));
    if (sentenceEnd >= 80) {
      text = cut.slice(0, sentenceEnd + 1).trim();
    } else {
      const spaceEnd = cut.lastIndexOf(' ');
      text = `${(spaceEnd > 60 ? cut.slice(0, spaceEnd) : cut).trim()}…`;
    }
  }
  if (!checkTextAppropriateness(text).allowed) return undefined;
  return text;
}

function cleanSiteName(raw: string): string | undefined {
  let s = decodeEntities(raw).replace(/\s+/g, ' ').trim();
  if (!s || isChallengeOrErrorText(s)) return undefined;
  // Strip common title suffixes like "NSSF Kenya – Growing you for good" or "Home | KRA"
  const parts = s.split(/\s*[|\u2013\u2014]\s*|\s+-\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    const filtered = parts.filter(
      (p) => !/^(home|welcome|official website|official site|portal|kenya)$/i.test(p),
    );
    s = (filtered[0] || parts[0]).trim();
  }
  s = s.replace(/\s*\(kenya\)\s*$/i, '').trim();
  s = s.replace(/^home\s*[-–:|]\s*/i, '').trim();
  if (s.length < 2 || s.length > 120) return undefined;
  if (!checkTextAppropriateness(s).allowed) return undefined;
  return s;
}

function deriveAcronym(name: string): string {
  const code = deriveDepartmentShortCode(name.replace(/\(.*?\)/g, ' ').trim());
  return code && code !== 'GEN' ? code : '';
}

function isAcronymQuery(q: string): boolean {
  const compact = q.replace(/\bkenya\b/gi, '').trim();
  return /^[A-Za-z0-9]{2,6}$/.test(compact) && !STOP_WORDS.has(compact.toLowerCase());
}

const GENERIC_MATCH_WORDS = new Set([
  ...STOP_WORDS,
  'centre',
  'center',
  'branch',
  'hq',
  'headquarters',
  'building',
  'house',
  'plaza',
  'tower',
  'towers',
  'complex',
  'annex',
  'county',
  'town',
  'city',
  'hall',
  'station',
]);

const WEAK_ORG_WORDS = new Set([
  'ministry',
  'authority',
  'board',
  'commission',
  'fund',
  'national',
  'agency',
  'corporation',
  'directorate',
  'council',
  'institute',
  'bureau',
  'court',
  'republic',
  'government',
  'public',
  'state',
  'east',
  'west',
  'north',
  'south',
  'central',
]);

function scoreCandidateMatch(
  query: string,
  title: string,
  hostnameOrText = '',
  snippet = '',
): number {
  const qClean = query.trim().toLowerCase();
  const rawQTokens = qClean
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  const qTokens = rawQTokens.filter((t) => !GENERIC_MATCH_WORDS.has(t));
  const effectiveTokens = qTokens.length > 0 ? qTokens : rawQTokens;
  if (effectiveTokens.length === 0) return 0;

  const titleLower = title.toLowerCase();
  const titleWords = titleLower
    .replace(/\(.*?\)/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const titleWordSet = new Set(titleWords);
  const sigTitleWords = titleWords.filter((w) => !STOP_WORDS.has(w));
  const titleInitials = sigTitleWords.map((w) => w[0]).join('');
  const hostLower = hostnameOrText.toLowerCase().replace(/^www\./, '');
  const hostBase = hostLower.split('.')[0] || '';
  const hostTokens = new Set(hostLower.split(/[^a-z0-9]+/).filter(Boolean));
  const titleAndHostText = `${titleLower} ${hostLower}`;
  const snippetLower = snippet.toLowerCase();

  if (effectiveTokens.length === 1) {
    const tok = effectiveTokens[0];
    if (titleWordSet.has(tok)) return 90 + (titleLower.trim() === tok ? 10 : 0);
    if (hostBase === tok) return 85;
    if (hostBase.startsWith(tok) || (tok.length >= 4 && hostBase.includes(tok))) return 70;
    if (tok.length >= 2 && tok.length <= 6 && titleInitials === tok) return 80;
    if (tok.length >= 3 && titleInitials.startsWith(tok) && sigTitleWords.length <= tok.length + 1) {
      return 65;
    }
    const parenRe = new RegExp(`\\(${tok}\\)`, 'i');
    if (parenRe.test(titleLower)) return 75;
    if (parenRe.test(snippetLower) && !WEAK_ORG_WORDS.has(tok)) return 45;
    return 0;
  }

  // Multi-word queries MUST match against title and hostname only (never random snippet words)
  let hits = 0;
  let strongHits = 0;
  for (const tok of effectiveTokens) {
    const inTitleOrHost =
      titleWordSet.has(tok) ||
      hostTokens.has(tok) ||
      (tok.length >= 4 && hostBase.includes(tok));
    if (inTitleOrHost) {
      hits += 1;
      if (!WEAK_ORG_WORDS.has(tok)) strongHits += 1;
    }
  }

  const required = Math.ceil(effectiveTokens.length * 0.6);
  if (hits < required || strongHits === 0) return 0;

  let score = hits * 25 + strongHits * 15;
  if (hits === effectiveTokens.length) score += 30;
  if (titleAndHostText.includes(qClean)) score += 40;
  // Slightly prefer concise exact titles over long unrelated sub-articles
  score -= Math.min(20, Math.max(0, titleWords.length - effectiveTokens.length) * 2);
  return Math.max(1, score);
}

function queryMatchesCandidate(
  query: string,
  title: string,
  hostnameOrText = '',
  snippet = '',
): boolean {
  return scoreCandidateMatch(query, title, hostnameOrText, snippet) > 0;
}

const IGNORED_EMAIL_DOMAINS = new Set([
  'example.com',
  'example.org',
  'sentry.io',
  'wixpress.com',
  'wordpress.org',
  'wordpress.com',
  'w3.org',
  'schema.org',
  'googleapis.com',
  'cloudflare.com',
  'yourdomain.com',
  'domain.com',
]);

function extractEmails(html: string, siteHostname: string): string[] {
  const candidates = new Map<string, number>();
  const baseHost = siteHostname.toLowerCase().replace(/^www\./, '');

  const add = (raw: string, bonus: number) => {
    const email = raw.trim().toLowerCase().replace(/^mailto:/i, '').split('?')[0].trim();
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,12}$/.test(email)) return;
    if (/\.(png|jpg|jpeg|webp|gif|svg|css|js|ico|woff2?)$/i.test(email)) return;
    const domain = email.split('@')[1] || '';
    if (IGNORED_EMAIL_DOMAINS.has(domain)) return;
    if (/^(noreply|no-reply|donotreply|webmaster|postmaster|admin@example)/i.test(email)) return;
    if (/placeholder|yourname|test@/i.test(email)) return;

    let score = bonus;
    if (domain === baseHost || domain.endsWith(`.${baseHost}`)) score += 20;
    if (/^(customercare|customer\.care|support|info|help|helpdesk|contact|callcentre|callcenter|enquiries|inquiries|care|service)/i.test(email)) {
      score += 12;
    }
    const prev = candidates.get(email) ?? -100;
    if (score > prev) candidates.set(email, score);
  };

  for (const m of html.matchAll(/href\s*=\s*["']\s*mailto:([^"'?#\s>]+)/gi)) {
    add(decodeEntities(m[1]), 15);
  }
  const text = stripTags(html);
  for (const m of text.matchAll(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,12}\b/g)) {
    add(m[0], 5);
  }

  return [...candidates.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([email]) => email)
    .slice(0, 4);
}

function extractKenyanPhones(html: string): string[] {
  const found = new Map<string, number>();

  const add = (raw: string, bonus: number) => {
    const cleaned = raw.replace(/[\u2010-\u2015]/g, '-').trim();
    const check = validateKenyanSupportPhone(cleaned);
    if (!check.valid || !check.normalized) return;
    // Never treat leading-zero prefixes (e.g. 0800 from toll-free 0800 221 274) or calendar years as 4-digit hotlines
    if (/^\d{4}$/.test(check.normalized)) {
      if (check.normalized.startsWith('0')) return;
      const n = Number(check.normalized);
      if (n >= 1900 && n <= 2099) return;
    }
    const prev = found.get(check.normalized) ?? -100;
    if (bonus > prev) found.set(check.normalized, bonus);
  };

  for (const m of html.matchAll(/href\s*=\s*["']\s*tel:([^"'\s>]+)/gi)) {
    add(decodeEntities(m[1]), 30);
  }
  const text = stripTags(html);
  for (const m of text.matchAll(/(?:\+?254|0)[\s\-().]*(?:20|[17]\d|[456]\d)[\s\-().]*\d{3}[\s\-().]*\d{3,4}/g)) {
    add(m[0], 20);
  }
  // 4-digit non-zero-leading support shortcodes only when standalone and adjacent to hotline keywords
  for (const m of text.matchAll(/(?:call(?:\s+centre|\s+center)?|hotline|helpline|short\s*code|contact(?:\s+us)?|phone)\D{0,18}\b([1-9]\d{3})\b(?!\s*\d)/gi)) {
    add(m[1], 8);
  }

  return [...found.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([num]) => num)
    .slice(0, 4);
}

function extractServiceHours(html: string): string | undefined {
  const text = stripTags(html);
  const patterns = [
    /\b((?:Mon(?:day)?\s*(?:to|–|-|—|thru)\s*Fri(?:day)?|Monday\s*[-–]\s*Friday)[,:;\s]{1,4}\d{1,2}(?::\d{2}|\.\d{2})?\s*(?:AM|PM|am|pm)\s*(?:to|–|-|—)\s*\d{1,2}(?::\d{2}|\.\d{2})?\s*(?:AM|PM|am|pm))/,
    /\b(\d{1,2}(?::\d{2})?\s*(?:AM|PM|am|pm)\s*(?:to|–|-|—)\s*\d{1,2}(?::\d{2})?\s*(?:AM|PM|am|pm)\s*,?\s*(?:Mon(?:day)?\s*(?:to|–|-|—)\s*Fri(?:day)?))/,
    /\b(24\s*\/\s*7|24\s+hours(?:\s+a\s+day)?)\b/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m?.[1]) {
      const cleaned = m[1].replace(/\s+/g, ' ').trim();
      if (cleaned.length <= 80 && checkTextAppropriateness(cleaned).allowed) {
        return cleaned;
      }
    }
  }
  return undefined;
}

const NAV_NOISE_RE =
  /^(home|about|about us|contact|contact us|news|events|blog|media|careers|jobs|tenders|downloads|resources|gallery|faq|faqs|login|log in|sign in|sign up|register|portal|search|menu|close|more|read more|learn more|view all|see more|click here|privacy|privacy policy|terms|cookies?|sitemap|feedback|complaints?|whistleblower|board|management|leadership|history|mandate|vision|mission|overview|publications|reports|notices|press releases|vacancies|procurement|back to top|skip to|english|swahili|en|sw)$/i;

function isCleanServiceLabel(raw: string): boolean {
  const s = raw.replace(/\s+/g, ' ').trim();
  if (s.length < 4 || s.length > 52) return false;
  if (NAV_NOISE_RE.test(s)) return false;
  if (/^\d+$/.test(s)) return false;
  if (/^https?:\/\//i.test(s) || s.includes('@')) return false;
  if (/(copyright|\u00a9|cookie|browser|newsletter|subscribe|follow us|tweet|facebook|twitter|instagram|youtube|linkedin|whatsapp)/i.test(s)) {
    return false;
  }
  if (!checkTextAppropriateness(s).allowed) return false;
  return true;
}

function extractServicesFromHtml(html: string, isDedicatedServicesPage: boolean): string[] {
  const items: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const clean = decodeEntities(raw)
      .replace(/^[\u2022\-\*\d.)\s]+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    const key = clean.toLowerCase();
    if (!seen.has(key) && isCleanServiceLabel(clean)) {
      seen.add(key);
      items.push(clean);
    }
  };

  if (isDedicatedServicesPage) {
    // Prefer h2/h3/h4 cards & list items inside <main> or body on a services page
    const mainMatch = html.match(/<main\b[\s\S]*?<\/main>/i);
    const scope = mainMatch ? mainMatch[0] : html;
    for (const m of scope.matchAll(/<h[234][^>]*>([\s\S]*?)<\/h[234]>/gi)) {
      push(stripTags(m[1]));
      if (items.length >= 8) break;
    }
    if (items.length < 3) {
      for (const m of scope.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) {
        const txt = stripTags(m[1]);
        if (txt.length <= 48) push(txt);
        if (items.length >= 8) break;
      }
    }
  } else {
    // On homepage, look specifically inside a "Services" nav dropdown / submenu
    const dropdownRe =
      /<a\b[^>]*>[^<]*\b(?:our\s+)?services\b[^<]*<\/a>\s*<ul\b[^>]*>([\s\S]*?)<\/ul>/gi;
    for (const dm of html.matchAll(dropdownRe)) {
      for (const lm of dm[1].matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)) {
        push(stripTags(lm[1]));
        if (items.length >= 8) break;
      }
      if (items.length >= 3) break;
    }
    // Or a homepage section whose heading mentions "Our Services" / "Services"
    if (items.length < 2) {
      const secRe =
        /<h[1-4][^>]*>[^<]*\b(?:our\s+|key\s+|core\s+|citizen\s+|self[\s-]*)?services\b[^<]*<\/h[1-4]>([\s\S]{0,4000})/i;
      const sm = html.match(secRe);
      if (sm?.[1]) {
        for (const hm of sm[1].matchAll(/<h[345][^>]*>([\s\S]*?)<\/h[345]>/gi)) {
          push(stripTags(hm[1]));
          if (items.length >= 8) break;
        }
      }
    }
  }

  return items.slice(0, 7);
}

function resolveSafeHttpsImageUrl(raw: string, baseUrl: URL): string | null {
  try {
    const resolved = new URL(decodeEntities(raw.trim()), baseUrl.href);
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null;
    if (resolved.username || resolved.password) return null;
    if (resolved.port && resolved.port !== '80' && resolved.port !== '443') return null;
    if (!checkUrlSafety(resolved.href).allowed) return null;
    // Skip inline data URIs and raw SVGs for raster safety
    if (/\.svg(?:\?|$)/i.test(resolved.href)) return null;
    return resolved.href;
  } catch {
    return null;
  }
}

function extractLogoCandidates(html: string, baseUrl: URL): string[] {
  const scored = new Map<string, number>();
  const add = (raw: string | undefined, score: number) => {
    if (!raw || raw.startsWith('data:')) return;
    const url = resolveSafeHttpsImageUrl(raw, baseUrl);
    if (!url) return;
    if (/(sprite|pixel|tracking|badge|banner|slider|hero|whatsapp|facebook|twitter|youtube|instagram|linkedin|arrow|close|search)/i.test(url)) {
      return;
    }
    const prev = scored.get(url) ?? -100;
    if (score > prev) scored.set(url, score);
  };

  for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
    const attrs = parseAttrs(tag);
    const src = attrs.src || attrs['data-src'] || attrs['data-lazy-src'];
    if (!src) continue;
    const cls = (attrs.class || '').toLowerCase();
    const id = (attrs.id || '').toLowerCase();
    const alt = (attrs.alt || '').toLowerCase();
    const srcLower = src.toLowerCase();

    let score = 0;
    if (/custom-logo|site-logo|brand-logo|header-logo|navbar-brand|logo-img/.test(cls + ' ' + id)) {
      score += 50;
    } else if (/logo/.test(cls + ' ' + id)) {
      score += 35;
    }
    if (/logo|emblem|crest|seal/.test(srcLower)) score += 30;
    if (/logo/.test(alt)) score += 20;
    if (/\.png(?:\?|$)/i.test(srcLower)) score += 10;
    if (/\.webp(?:\?|$)/i.test(srcLower)) score += 8;
    if (/\.jpe?g(?:\?|$)/i.test(srcLower)) score += 5;

    if (score >= 30) add(src, score);
  }

  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    const attrs = parseAttrs(tag);
    const rel = (attrs.rel || '').toLowerCase();
    if (!attrs.href) continue;
    if (rel.includes('apple-touch-icon')) add(attrs.href, 28);
    else if (rel.includes('icon')) {
      const sizes = attrs.sizes || '';
      const large = /\b(128|180|192|256|512)x/i.test(sizes);
      add(attrs.href, large ? 24 : 14);
    }
  }

  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attrs = parseAttrs(tag);
    const key = (attrs.property || attrs.name || '').toLowerCase();
    if (key === 'og:image' || key === 'og:image:secure_url' || key === 'twitter:image') {
      add(attrs.content, 10);
    }
  }

  return [...scored.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([url]) => url)
    .slice(0, 5);
}

function extractBrandAccentColor(html: string): string | undefined {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attrs = parseAttrs(tag);
    if ((attrs.name || '').toLowerCase() === 'theme-color' && attrs.content) {
      const hex = attrs.content.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
        const r = Number.parseInt(hex.slice(1, 3), 16);
        const g = Number.parseInt(hex.slice(3, 5), 16);
        const b = Number.parseInt(hex.slice(5, 7), 16);
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        // Ignore pure white/black/near-gray theme colors
        if (max - min >= 28 && max >= 50 && min <= 220) {
          return hex.toLowerCase();
        }
      }
    }
  }
  return undefined;
}

interface JsonLdExtracted {
  name?: string;
  description?: string;
  email?: string;
  phone?: string;
  logo?: string;
  serviceHours?: string;
  services: string[];
}

function extractJsonLd(html: string): JsonLdExtracted {
  const out: JsonLdExtracted = {services: []};
  const blocks = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (Array.isArray(obj['@graph'])) visit(obj['@graph']);

    const typeStr = String(obj['@type'] || '');
    const isOrg = /(Organization|Government|Agency|Corporation|LocalBusiness|CivicStructure)/i.test(
      typeStr,
    );
    if (isOrg) {
      if (!out.name && typeof obj.name === 'string') out.name = obj.name;
      if (!out.description && typeof obj.description === 'string') out.description = obj.description;
      if (!out.email && typeof obj.email === 'string') out.email = obj.email;
      if (!out.phone && typeof obj.telephone === 'string') out.phone = obj.telephone;
      if (!out.logo) {
        if (typeof obj.logo === 'string') out.logo = obj.logo;
        else if (obj.logo && typeof obj.logo === 'object' && typeof (obj.logo as Record<string, unknown>).url === 'string') {
          out.logo = String((obj.logo as Record<string, unknown>).url);
        }
      }
      if (Array.isArray(obj.contactPoint)) {
        for (const cp of obj.contactPoint) {
          if (cp && typeof cp === 'object') {
            const c = cp as Record<string, unknown>;
            if (!out.phone && typeof c.telephone === 'string') out.phone = c.telephone;
            if (!out.email && typeof c.email === 'string') out.email = c.email;
          }
        }
      }
      if (!out.serviceHours && typeof obj.openingHours === 'string') {
        out.serviceHours = obj.openingHours;
      }
      if (Array.isArray(obj.serviceType)) {
        for (const st of obj.serviceType) {
          if (typeof st === 'string' && isCleanServiceLabel(st)) out.services.push(st.trim());
        }
      }
    }
  };
  for (const m of blocks) {
    try {
      visit(JSON.parse(m[1]));
    } catch {
      // ignore malformed JSON-LD
    }
  }
  return out;
}

interface ParsedPage {
  finalUrl: URL;
  title?: string;
  siteName?: string;
  description?: string;
  descriptionFromMeta: boolean;
  emails: string[];
  phones: string[];
  serviceHours?: string;
  services: string[];
  logoCandidates: string[];
  accentColor?: string;
  subLinks: {
    contact?: URL;
    services?: URL;
    about?: URL;
    faq?: URL;
    requirements?: URL;
    updates?: URL;
    downloads?: URL;
  };
  portalLinks: Array<{label: string; url: string}>;
}

function parseHtmlPage(html: string, finalUrl: URL, isServicesPage = false): ParsedPage {
  const metas = new Map<string, string>();
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attrs = parseAttrs(tag);
    const key = (attrs.property || attrs.name || '').trim().toLowerCase();
    if (key && attrs.content && !metas.has(key)) {
      metas.set(key, decodeEntities(attrs.content));
    }
  }

  const ld = extractJsonLd(html);
  const rawTitle = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const title = rawTitle ? cleanSiteName(rawTitle) : undefined;
  const siteName =
    (ld.name ? cleanSiteName(ld.name) : undefined) ||
    (metas.get('og:site_name') ? cleanSiteName(metas.get('og:site_name')!) : undefined) ||
    (metas.get('application-name') ? cleanSiteName(metas.get('application-name')!) : undefined) ||
    title;

  let description =
    (ld.description ? cleanDescription(ld.description) : undefined) ||
    (metas.get('og:description') ? cleanDescription(metas.get('og:description')!) : undefined) ||
    (metas.get('description') ? cleanDescription(metas.get('description')!) : undefined) ||
    (metas.get('twitter:description') ? cleanDescription(metas.get('twitter:description')!) : undefined);
  const descriptionFromMeta = Boolean(description);

  if (!description) {
    // Fallback to first substantive <p> paragraph inside main/body
    const bodyMatch = html.match(/<main\b[\s\S]*?<\/main>|<body\b[\s\S]*?<\/body>/i);
    const scope = bodyMatch ? bodyMatch[0] : html;
    for (const pm of scope.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
      const txt = stripTags(pm[1]);
      if (txt.length >= 60 && txt.length <= 420 && !isJunkText(txt)) {
        const cleaned = cleanDescription(txt);
        if (cleaned) {
          description = cleaned;
          break;
        }
      }
    }
  }

  const emails = extractEmails(html, finalUrl.hostname);
  if (ld.email && !emails.includes(ld.email.toLowerCase())) {
    const cleanEmail = ld.email.replace(/^mailto:/i, '').trim().toLowerCase();
    if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,12}$/.test(cleanEmail)) {
      emails.unshift(cleanEmail);
    }
  }

  const phones = extractKenyanPhones(html);
  if (ld.phone) {
    const check = validateKenyanSupportPhone(ld.phone);
    if (check.valid && check.normalized && !phones.includes(check.normalized)) {
      phones.unshift(check.normalized);
    }
  }

  const serviceHours =
    (ld.serviceHours && ld.serviceHours.length <= 80 ? ld.serviceHours : undefined) ||
    extractServiceHours(html);

  const services = [
    ...ld.services,
    ...extractServicesFromHtml(html, isServicesPage),
  ];

  const logoCandidates = extractLogoCandidates(html, finalUrl);
  if (ld.logo) {
    const ldLogo = resolveSafeHttpsImageUrl(ld.logo, finalUrl);
    if (ldLogo && !logoCandidates.includes(ldLogo)) logoCandidates.unshift(ldLogo);
  }

  // Discover same-origin /contact, /services, /about, /faq, /requirements, /news, /downloads links
  const subLinks: ParsedPage['subLinks'] = {};
  const portalLinks: Array<{label: string; url: string}> = [];
  const seenPortals = new Set<string>();
  for (const hm of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attrs = parseAttrs(hm[1]);
    const rawHref = (attrs.href || '').trim();
    if (!rawHref || /^(mailto:|tel:|javascript:|#)/i.test(rawHref)) continue;
    let resolved: URL;
    try {
      resolved = new URL(decodeEntities(rawHref), finalUrl.href);
    } catch {
      continue;
    }
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') continue;
    if (resolved.username || resolved.password) continue;
    if (resolved.port && resolved.port !== '80' && resolved.port !== '443') continue;
    if (!checkUrlSafety(resolved.href).allowed) continue;

    const anchorText = stripTags(hm[2]).replace(/\s+/g, ' ').trim();
    const p = resolved.pathname.toLowerCase();

    if (resolved.origin !== finalUrl.origin) {
      if (
        portalLinks.length < 3 &&
        /\.(go\.ke|or\.ke|ac\.ke)$/i.test(resolved.hostname) &&
        /(portal|itax|ecitizen|selfservice|self-service|e-?service|apply|online)/i.test(
          `${resolved.hostname} ${p} ${anchorText}`,
        ) &&
        !/\.(pdf|zip|docx?|xlsx?)$/i.test(p)
      ) {
        const key = resolved.origin + resolved.pathname;
        if (!seenPortals.has(key)) {
          seenPortals.add(key);
          const cleanLabel =
            anchorText.length >= 3 && anchorText.length <= 42 && !isJunkText(anchorText) && checkTextAppropriateness(anchorText).allowed
              ? anchorText
              : resolved.hostname.replace(/^www\./i, '');
          portalLinks.push({label: cleanLabel, url: resolved.href});
        }
      }
      continue;
    }

    if (/\.(css|js|png|jpg|jpeg|webp|gif|svg|pdf|zip|docx?|xlsx?)$/i.test(p)) {
      continue;
    }
    if (!subLinks.contact && /^\/(?:contact(?:-us)?|reach-us|get-in-touch|support|help)(?:\/|$)/.test(p)) {
      subLinks.contact = resolved;
    } else if (!subLinks.services && /^\/(?:our-)?services?(?:\/|$)/.test(p)) {
      subLinks.services = resolved;
    } else if (!subLinks.about && /^\/(?:about(?:-us)?|who-we-are|overview)(?:\/|$)/.test(p)) {
      subLinks.about = resolved;
    } else if (!subLinks.faq && /^\/(?:faqs?|frequently-asked(?:-questions)?|help-cent(?:re|er))(?:\/|$)/.test(p)) {
      subLinks.faq = resolved;
    } else if (
      !subLinks.requirements &&
      /^\/(?:requirements?|eligibility|how-to-apply|apply|documents?|procedures?|guidelines?)(?:\/|$)/.test(p)
    ) {
      subLinks.requirements = resolved;
    } else if (
      !subLinks.updates &&
      /^\/(?:news|notices?|announcements?|updates?|press(?:-releases)?|alerts?|advisories?)(?:\/|$)/.test(p)
    ) {
      subLinks.updates = resolved;
    } else if (!subLinks.downloads && /^\/(?:downloads?|forms?|resources?|publications?)(?:\/|$)/.test(p)) {
      subLinks.downloads = resolved;
    }
  }

  return {
    finalUrl,
    title,
    siteName,
    description,
    descriptionFromMeta,
    emails,
    phones,
    serviceHours,
    services,
    logoCandidates,
    accentColor: extractBrandAccentColor(html),
    subLinks,
    portalLinks,
  };
}

// ---------------------------------------------------------------------------
// Discovery Lanes: Algorithmic Domain Probe + Wikipedia/Wikidata
// ---------------------------------------------------------------------------

function buildCandidateOfficialUrls(query: string): URL[] {
  const cleaned = query
    .toLowerCase()
    .replace(/\b(kenya|department|desk|office|authority|service|services|national|ministry|of|the|for|and)\b/g, ' ')
    .trim();
  const rawTokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const sigTokens = rawTokens.filter((t) => !STOP_WORDS.has(t));

  const stems = new Set<string>();
  const derivedCode = deriveDepartmentShortCode(query).toLowerCase();
  if (derivedCode && derivedCode !== 'gen' && derivedCode.length >= 2 && derivedCode.length <= 6) {
    stems.add(derivedCode);
  }
  const singleCompact = cleaned.replace(/[^a-z0-9]/g, '');
  if (singleCompact.length >= 2 && singleCompact.length <= 16) stems.add(singleCompact);
  if (sigTokens.length >= 2) {
    const acronym = sigTokens.map((t) => t[0]).join('');
    if (acronym.length >= 2 && acronym.length <= 6) stems.add(acronym);
  }
  if (rawTokens.length === 1 && rawTokens[0].length >= 2 && rawTokens[0].length <= 16) {
    stems.add(rawTokens[0]);
  }

  const urls: URL[] = [];
  for (const stem of stems) {
    for (const host of [
      `www.${stem}.go.ke`,
      `www.${stem}.or.ke`,
      `www.${stem}.co.ke`,
      `${stem}.go.ke`,
      `${stem}.or.ke`,
      `${stem}.co.ke`,
    ]) {
      try {
        urls.push(new URL(`https://${host}/`));
      } catch {
        // ignore invalid candidate
      }
    }
  }
  return urls.slice(0, 8);
}

interface WikiEnrichment {
  name?: string;
  shortCode?: string;
  description?: string;
  websiteUrl?: string;
  email?: string;
  phone?: string;
  logoUrl?: string;
}

async function fetchWikiAndWikidata(
  query: string,
  deadlineAt: number,
  signal?: AbortSignal,
): Promise<WikiEnrichment | null> {
  const qNorm = query.trim();
  const searchQuery = /\bkenya\b/i.test(qNorm) ? qNorm : `${qNorm} Kenya`;
  const searchUrl = new URL('https://en.wikipedia.org/w/api.php');
  searchUrl.searchParams.set('action', 'query');
  searchUrl.searchParams.set('list', 'search');
  searchUrl.searchParams.set('srsearch', searchQuery);
  searchUrl.searchParams.set('format', 'json');
  searchUrl.searchParams.set('srlimit', '5');

  const searchRes = await fetchJsonSafe<{
    query?: {search?: Array<{title?: string; snippet?: string}>};
  }>(searchUrl, deadlineAt, DIRECTORY_UA, signal);

  const hits = searchRes?.query?.search || [];
  let bestTitle: string | null = null;
  let bestScore = 0;
  for (const hit of hits) {
    if (!hit.title) continue;
    const plainSnippet = stripTags(hit.snippet || '');
    const score = scoreCandidateMatch(qNorm, hit.title, '', plainSnippet);
    if (score > bestScore) {
      bestScore = score;
      bestTitle = hit.title;
    }
  }
  if (!bestTitle) return null;

  const detailUrl = new URL('https://en.wikipedia.org/w/api.php');
  detailUrl.searchParams.set('action', 'query');
  detailUrl.searchParams.set('prop', 'extracts|pageprops|extlinks');
  detailUrl.searchParams.set('exintro', '1');
  detailUrl.searchParams.set('explaintext', '1');
  detailUrl.searchParams.set('exsentences', '2');
  detailUrl.searchParams.set('ellimit', '15');
  detailUrl.searchParams.set('titles', bestTitle);
  detailUrl.searchParams.set('format', 'json');

  const detailRes = await fetchJsonSafe<{
    query?: {
      pages?: Record<
        string,
        {
          title?: string;
          extract?: string;
          pageprops?: {page_image?: string; wikibase_item?: string};
          extlinks?: Array<{'*'?: string}>;
        }
      >;
    };
  }>(detailUrl, deadlineAt, DIRECTORY_UA, signal);

  const page = detailRes?.query?.pages ? Object.values(detailRes.query.pages)[0] : undefined;
  if (!page?.title) return null;

  const out: WikiEnrichment = {
    name: cleanSiteName(page.title),
    description: page.extract ? cleanDescription(page.extract) : undefined,
  };
  if (out.name) {
    out.shortCode = isAcronymQuery(qNorm)
      ? qNorm.replace(/\bkenya\b/gi, '').trim().toUpperCase().slice(0, 6)
      : deriveAcronym(out.name);
  }

  // Pick a likely official homepage from external links
  for (const el of page.extlinks || []) {
    const raw = el['*'];
    if (!raw) continue;
    try {
      const u = new URL(raw);
      if (
        (u.hostname.endsWith('.go.ke') ||
          u.hostname.endsWith('.or.ke') ||
          u.hostname.endsWith('.co.ke') ||
          u.hostname.endsWith('.ac.ke')) &&
        !u.pathname.toLowerCase().endsWith('.pdf')
      ) {
        out.websiteUrl = `https://${u.hostname}/`;
        break;
      }
    } catch {
      // ignore
    }
  }

  // Parallel Wikidata claim lookup (official site, email, phone, acronym) + logo filename resolution
  const tasks: Promise<void>[] = [];

  const qid = page.pageprops?.wikibase_item;
  if (qid && /^Q\d+$/.test(qid)) {
    tasks.push(
      (async () => {
        const wdUrl = new URL('https://www.wikidata.org/w/api.php');
        wdUrl.searchParams.set('action', 'wbgetentities');
        wdUrl.searchParams.set('ids', qid);
        wdUrl.searchParams.set('props', 'claims');
        wdUrl.searchParams.set('format', 'json');
        const wd = await fetchJsonSafe<{
          entities?: Record<
            string,
            {claims?: Record<string, Array<{mainsnak?: {datavalue?: {value?: unknown}}}>>}
          >;
        }>(wdUrl, deadlineAt, DIRECTORY_UA, signal);
        const claims = wd?.entities?.[qid]?.claims;
        if (!claims) return;

        const firstStr = (prop: string): string | undefined => {
          const val = claims[prop]?.[0]?.mainsnak?.datavalue?.value;
          if (typeof val === 'string') return val.trim();
          if (val && typeof val === 'object' && typeof (val as {text?: unknown}).text === 'string') {
            return String((val as {text: string}).text).trim();
          }
          return undefined;
        };

        const officialSite = firstStr('P856');
        if (officialSite) {
          try {
            const parsed = new URL(officialSite);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
              parsed.protocol = 'https:';
              out.websiteUrl = parsed.href;
            }
          } catch {
            // ignore
          }
        }
        const emailRaw = firstStr('P968');
        if (emailRaw) {
          const em = emailRaw.replace(/^mailto:/i, '').trim().toLowerCase();
          if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,12}$/.test(em)) out.email = em;
        }
        const phoneRaw = firstStr('P1329');
        if (phoneRaw) {
          const check = validateKenyanSupportPhone(phoneRaw);
          if (check.valid && check.normalized) out.phone = check.normalized;
        }
        const shortName = firstStr('P1813');
        if (shortName && /^[A-Za-z0-9-]{2,6}$/.test(shortName) && shortName.toUpperCase() !== 'GEN') {
          out.shortCode = shortName.toUpperCase();
        }
      })(),
    );
  }

  const pageImage = page.pageprops?.page_image;
  if (pageImage && /(logo|emblem|seal|crest|coat_of_arms)/i.test(pageImage)) {
    tasks.push(
      (async () => {
        const imgApi = new URL('https://en.wikipedia.org/w/api.php');
        imgApi.searchParams.set('action', 'query');
        imgApi.searchParams.set('titles', `File:${pageImage}`);
        imgApi.searchParams.set('prop', 'imageinfo');
        imgApi.searchParams.set('iiprop', 'url|mime');
        imgApi.searchParams.set('iiurlwidth', '512');
        imgApi.searchParams.set('format', 'json');
        const info = await fetchJsonSafe<{
          query?: {
            pages?: Record<string, {imageinfo?: Array<{url?: string; thumburl?: string; mime?: string}>}>;
          };
        }>(imgApi, deadlineAt, DIRECTORY_UA, signal);
        const ii = info?.query?.pages ? Object.values(info.query.pages)[0]?.imageinfo?.[0] : undefined;
        if (!ii) return;
        const candidate = ii.thumburl || ii.url;
        if (candidate && !/\.svg(?:\?|$)/i.test(candidate)) {
          try {
            const parsed = new URL(candidate);
            if (parsed.protocol === 'https:' && checkUrlSafety(parsed.href).allowed) {
              out.logoUrl = parsed.href;
            }
          } catch {
            // ignore
          }
        }
      })(),
    );
  }

  await Promise.all(tasks);
  return out;
}

function parseDirectUrl(raw: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (!/^(?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)+\b/i.test(trimmed)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!checkUrlSafety(u.href).allowed) return null;
    return u;
  } catch {
    return null;
  }
}

async function probeCandidateSites(
  query: string,
  candidates: URL[],
  deadlineAt: number,
  outerSignal?: AbortSignal,
): Promise<{html: string; finalUrl: URL; parsed: ParsedPage} | null> {
  if (candidates.length === 0) return null;
  const controller = new AbortController();
  const signal = outerSignal
    ? AbortSignal.any([outerSignal, controller.signal])
    : controller.signal;

  try {
    const winner = await Promise.any(
      candidates.map(async (url) => {
        const fetched = await fetchHtmlPage(url, Math.min(deadlineAt, Date.now() + 4800), signal);
        if (!fetched) throw new Error('miss');
        const parsed = parseHtmlPage(fetched.html, fetched.finalUrl, false);
        const matchOk = queryMatchesCandidate(
          query,
          parsed.siteName || parsed.title || '',
          fetched.finalUrl.hostname,
          parsed.description || '',
        );
        if (!matchOk || (!parsed.description && !parsed.emails.length && !parsed.phones.length && !parsed.logoCandidates.length)) {
          throw new Error('no-match');
        }
        return {...fetched, parsed};
      }),
    );
    controller.abort();
    return winner;
  } catch {
    return null;
  }
}

function storeCache(key: string, data: DepartmentLookupResult) {
  if (deptCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = deptCache.keys().next().value;
    if (oldest) deptCache.delete(oldest);
  }
  const hasRichDetails = Boolean(
    data.companyEmail || data.companyPhone || data.logoUrl || data.servicesOffered,
  );
  const ttl = !data.found
    ? NEGATIVE_CACHE_TTL_MS
    : hasRichDetails
      ? POSITIVE_CACHE_TTL_MS
      : 2 * 60 * 1000;
  deptCache.set(key, {
    at: Date.now(),
    ttl,
    data,
  });
}

// ---------------------------------------------------------------------------
// Public API: Department Desk Auto-Fill & Reusable Live Web Knowledge
// ---------------------------------------------------------------------------

function resolveParentProgramQuery(query: string): string | null {
  if (/\bhuduma\s+cent(?:re|er)s?\b/i.test(query) && query.toLowerCase() !== 'huduma kenya') {
    return 'Huduma Kenya';
  }
  return null;
}

export async function lookupDepartmentProfile(
  rawQuery: string,
): Promise<DepartmentLookupResult> {
  const query = String(rawQuery || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  if (query.length < 2) return {found: false};

  const cacheKey = query.toLowerCase();
  const hit = deptCache.get(cacheKey);
  if (hit && Date.now() - hit.at < hit.ttl) {
    return hit.data;
  }

  const inflight = deptInFlight.get(cacheKey);
  if (inflight) return inflight;

  const task = (async (): Promise<DepartmentLookupResult> => {
    const deadlineAt = Date.now() + DEFAULT_DEADLINE_MS;
    const directUrl = parseDirectUrl(query);

    let siteResult: {html: string; finalUrl: URL; parsed: ParsedPage} | null = null;
    let wiki: WikiEnrichment | null = null;

    if (directUrl) {
      const fetched = await fetchHtmlPage(directUrl, deadlineAt);
      if (fetched) {
        siteResult = {
          ...fetched,
          parsed: parseHtmlPage(fetched.html, fetched.finalUrl, false),
        };
      }
    } else {
      const candidates = buildCandidateOfficialUrls(query);
      const [probed, wikiRes] = await Promise.all([
        probeCandidateSites(query, candidates, deadlineAt),
        fetchWikiAndWikidata(query, deadlineAt),
      ]);
      siteResult = probed;
      wiki = wikiRes;

      // If direct probe missed but Wikipedia/Wikidata gave us the official URL, scrape it live
      if (!siteResult && wiki?.websiteUrl && deadlineAt - Date.now() > 800) {
        try {
          const officialUrl = new URL(wiki.websiteUrl);
          const fetched = await fetchHtmlPage(officialUrl, deadlineAt);
          if (fetched) {
            siteResult = {
              ...fetched,
              parsed: parseHtmlPage(fetched.html, fetched.finalUrl, false),
            };
          }
        } catch {
          // ignore
        }
      }
    }

    // Fetch up to 3 same-origin subpages (/contact, /services, /about) in parallel
    let contactPage: ParsedPage | null = null;
    let servicesPage: ParsedPage | null = null;
    let aboutPage: ParsedPage | null = null;

    if (siteResult && deadlineAt - Date.now() > 600) {
      const {subLinks} = siteResult.parsed;
      const [cRes, sRes, aRes] = await Promise.all([
        subLinks.contact ? fetchHtmlPage(subLinks.contact, deadlineAt) : Promise.resolve(null),
        subLinks.services ? fetchHtmlPage(subLinks.services, deadlineAt) : Promise.resolve(null),
        subLinks.about && !siteResult.parsed.description
          ? fetchHtmlPage(subLinks.about, deadlineAt)
          : Promise.resolve(null),
      ]);
      if (cRes) contactPage = parseHtmlPage(cRes.html, cRes.finalUrl, false);
      if (sRes) servicesPage = parseHtmlPage(sRes.html, sRes.finalUrl, true);
      if (aRes) aboutPage = parseHtmlPage(aRes.html, aRes.finalUrl, false);
    }

    if (!siteResult && !wiki) {
      const parentQuery = !directUrl ? resolveParentProgramQuery(query) : null;
      if (parentQuery && parentQuery.toLowerCase() !== cacheKey && deadlineAt - Date.now() > 600) {
        const parentResult = await lookupDepartmentProfile(parentQuery);
        if (parentResult.found) {
          storeCache(cacheKey, parentResult);
          return parentResult;
        }
      }
      const empty: DepartmentLookupResult = {found: false};
      storeCache(cacheKey, empty);
      return empty;
    }

    const emailPool = [
      ...(contactPage?.emails || []),
      ...(siteResult?.parsed.emails || []),
      ...(aboutPage?.emails || []),
      ...(wiki?.email ? [wiki.email] : []),
    ];
    const phonePool = [
      ...(contactPage?.phones || []),
      ...(siteResult?.parsed.phones || []),
      ...(aboutPage?.phones || []),
      ...(wiki?.phone ? [wiki.phone] : []),
    ];
    const servicePool = [
      ...(servicesPage?.services || []),
      ...(siteResult?.parsed.services || []),
    ];
    const dedupServices: string[] = [];
    const seenSvc = new Set<string>();
    for (const s of servicePool) {
      const k = s.toLowerCase();
      if (!seenSvc.has(k)) {
        seenSvc.add(k);
        dedupServices.push(s);
      }
      if (dedupServices.length >= 7) break;
    }

    const description =
      (siteResult?.parsed.descriptionFromMeta ? siteResult.parsed.description : undefined) ||
      (aboutPage?.descriptionFromMeta ? aboutPage.description : undefined) ||
      wiki?.description ||
      siteResult?.parsed.description ||
      aboutPage?.description ||
      contactPage?.description;

    const resolvedName = wiki?.name || siteResult?.parsed.siteName || siteResult?.parsed.title;
    const shortCode =
      (isAcronymQuery(query)
        ? query.replace(/\bkenya\b/gi, '').trim().toUpperCase().slice(0, 6)
        : undefined) ||
      wiki?.shortCode ||
      (resolvedName ? deriveAcronym(resolvedName) : undefined);

    const companyEmail = emailPool[0];
    const companyPhone = phonePool[0];
    const serviceHours =
      contactPage?.serviceHours ||
      siteResult?.parsed.serviceHours ||
      aboutPage?.serviceHours;
    const servicesOffered = dedupServices.length > 0 ? dedupServices.join(', ') : undefined;
    const logoUrl = siteResult?.parsed.logoCandidates[0] || wiki?.logoUrl;
    const accentColor = siteResult?.parsed.accentColor;
    const websiteUrl = siteResult?.finalUrl.href || wiki?.websiteUrl;

    const hasUsefulData = Boolean(
      description || companyEmail || companyPhone || servicesOffered || logoUrl,
    );
    if (!hasUsefulData) {
      const empty: DepartmentLookupResult = {found: false};
      storeCache(cacheKey, empty);
      return empty;
    }

    const result: DepartmentLookupResult = {
      found: true,
      name: resolvedName,
      shortCode: shortCode && shortCode !== 'GEN' ? shortCode : undefined,
      description,
      companyEmail,
      companyPhone,
      serviceHours,
      servicesOffered,
      accentColor,
      logoUrl,
      websiteUrl,
    };
    storeCache(cacheKey, result);
    return result;
  })()
    .catch((): DepartmentLookupResult => ({found: false}))
    .finally(() => {
      deptInFlight.delete(cacheKey);
    });

  deptInFlight.set(cacheKey, task);
  return task;
}

/**
 * Reusable live web knowledge lookup for automated desk responses and
 * admin/manager private chat (when enabled in the admin console).
 */
export async function queryLiveWebKnowledge(rawQuery: string): Promise<WebKnowledgeSnippet | null> {
  const profile = await lookupDepartmentProfile(rawQuery);
  if (!profile.found || !profile.websiteUrl) return null;
  return {
    title: profile.name || rawQuery.trim(),
    url: profile.websiteUrl,
    snippet: profile.description || '',
    emails: profile.companyEmail ? [profile.companyEmail] : [],
    phones: profile.companyPhone ? [profile.companyPhone] : [],
    services: profile.servicesOffered
      ? profile.servicesOffered
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
    serviceHours: profile.serviceHours || null,
  };
}

// ---------------------------------------------------------------------------
// Live Public Department Guide Extraction (Real-Time Citizen Guidance)
// ---------------------------------------------------------------------------

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
  'mail.com',
  'aol.com',
  'zoho.com',
]);

function extractDomainFromEmail(email?: string | null): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.lastIndexOf('@');
  if (at <= 0 || at === trimmed.length - 1) return null;
  const domain = trimmed.slice(at + 1);
  if (!domain.includes('.') || FREE_EMAIL_DOMAINS.has(domain)) return null;
  if (!/^[a-z0-9.-]+\.[a-z]{2,12}$/.test(domain)) return null;
  return domain;
}

function cleanSnippetLine(raw: string, minLen: number, maxLen: number): string | null {
  const txt = decodeEntities(raw)
    .replace(/^[\u2022\-\*\d.)\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (txt.length < minLen || txt.length > maxLen) return null;
  if (isChallengeOrErrorText(txt) || isJunkText(txt) || NAV_NOISE_RE.test(txt)) return null;
  if (/^https?:\/\//i.test(txt) || txt.includes('@')) return null;
  if (!checkTextAppropriateness(txt).allowed) return null;
  return txt;
}

function extractRequirementsFromHtml(html: string, isDedicatedPage: boolean): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const clean = cleanSnippetLine(raw, 12, 160);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };

  const mainMatch = html.match(/<main\b[\s\S]*?<\/main>/i);
  const scope = mainMatch ? mainMatch[0] : html;

  // Prefer list items right after requirement/eligibility headings
  const headingRe =
    /<h[1-5][^>]*>[^<]*\b(?:requirements?|required\s+documents?|what\s+to\s+bring|eligibility|how\s+to\s+apply|documents?\s+needed|you\s+will\s+need|prerequisites?)\b[^<]*<\/h[1-5]>([\s\S]{0,3500})/gi;
  for (const m of scope.matchAll(headingRe)) {
    for (const lm of m[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) {
      push(stripTags(lm[1]));
      if (out.length >= 6) return out;
    }
  }

  if (isDedicatedPage && out.length < 3) {
    for (const lm of scope.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) {
      const txt = stripTags(lm[1]);
      if (/(id|card|passport|certificate|copy|copies|original|pin|form|fee|receipt|proof|letter|number|application|document|registration)/i.test(txt)) {
        push(txt);
      }
      if (out.length >= 6) break;
    }
  }

  return out;
}

function extractUpdatesFromHtml(
  html: string,
  baseUrl: URL,
  isDedicatedPage: boolean,
): DepartmentLiveGuideUpdate[] {
  const out: DepartmentLiveGuideUpdate[] = [];
  const seen = new Set<string>();

  const push = (rawTitle: string, rawHref?: string) => {
    const title = cleanSnippetLine(rawTitle, 18, 120);
    if (!title) return;
    const key = title.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);

    let url: string | undefined;
    if (rawHref && !/^(mailto:|tel:|javascript:|#)/i.test(rawHref.trim())) {
      try {
        const resolved = new URL(decodeEntities(rawHref.trim()), baseUrl.href);
        if (
          (resolved.protocol === 'https:' || resolved.protocol === 'http:') &&
          !resolved.username &&
          !resolved.password &&
          checkUrlSafety(resolved.href).allowed
        ) {
          url = resolved.href;
        }
      } catch {
        url = undefined;
      }
    }
    out.push({title, ...(url ? {url} : {})});
  };

  const mainMatch = html.match(/<main\b[\s\S]*?<\/main>/i);
  const scope = mainMatch ? mainMatch[0] : html;

  // Prefer headings containing links inside articles or dedicated news/notices pages
  const chunks = isDedicatedPage
    ? [scope]
    : [...scope.matchAll(/<article\b[\s\S]*?<\/article>/gi)].map((m) => m[0]);

  if (chunks.length === 0 && !isDedicatedPage) {
    const noticeSec = scope.match(
      /<h[1-4][^>]*>[^<]*\b(?:latest\s+)?(?:news|notices?|announcements?|updates?|press\s+releases?|advisories?)\b[^<]*<\/h[1-4]>([\s\S]{0,5000})/i,
    );
    if (noticeSec?.[1]) chunks.push(noticeSec[1]);
  }

  for (const chunk of chunks) {
    for (const m of chunk.matchAll(
      /<h[234][^>]*>[\s\S]*?<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/h[234]>/gi,
    )) {
      push(stripTags(m[2]), m[1]);
      if (out.length >= 5) return out;
    }
    if (out.length < 3) {
      for (const m of chunk.matchAll(
        /<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi,
      )) {
        const href = m[1];
        if (!/(news|notice|announcement|update|press|advisory|alert|public-notice)/i.test(href)) {
          continue;
        }
        push(stripTags(m[2]), href);
        if (out.length >= 5) return out;
      }
    }
  }

  return out;
}

function extractFaqsFromHtml(html: string): DepartmentLiveGuideFaq[] {
  const out: DepartmentLiveGuideFaq[] = [];
  const seen = new Set<string>();
  const push = (rawQ: string, rawA: string) => {
    const question = cleanSnippetLine(rawQ, 12, 140);
    const answer = cleanSnippetLine(rawA, 20, 320);
    if (!question || !answer) return;
    const key = question.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({question, answer});
  };

  // JSON-LD FAQPage schema
  for (const m of html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const parsed = JSON.parse(m[1]) as unknown;
      const visit = (node: unknown) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          node.forEach(visit);
          return;
        }
        const obj = node as Record<string, unknown>;
        if (Array.isArray(obj['@graph'])) visit(obj['@graph']);
        if (String(obj['@type'] || '').toLowerCase() === 'faqpage' && Array.isArray(obj.mainEntity)) {
          for (const item of obj.mainEntity) {
            if (!item || typeof item !== 'object') continue;
            const q = item as Record<string, unknown>;
            const name = typeof q.name === 'string' ? q.name : '';
            const ansObj = q.acceptedAnswer as Record<string, unknown> | undefined;
            const text = ansObj && typeof ansObj.text === 'string' ? stripTags(ansObj.text) : '';
            push(name, text);
            if (out.length >= 5) return;
          }
        }
      };
      visit(parsed);
    } catch {
      // ignore malformed JSON-LD
    }
    if (out.length >= 5) return out;
  }

  // HTML <details><summary>Q</summary>A</details>
  for (const m of html.matchAll(
    /<details\b[^>]*>\s*<summary\b[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi,
  )) {
    push(stripTags(m[1]), stripTags(m[2]));
    if (out.length >= 5) break;
  }

  return out;
}

function storeLiveGuideCache(key: string, data: DepartmentLiveGuide) {
  if (liveGuideCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = liveGuideCache.keys().next().value;
    if (oldest) liveGuideCache.delete(oldest);
  }
  const hasRich = Boolean(
    data.summary ||
      data.requirements.length ||
      data.updates.length ||
      data.faqs.length ||
      data.services.length ||
      data.helpfulLinks.length,
  );
  liveGuideCache.set(key, {
    at: Date.now(),
    ttl: data.found && hasRich ? LIVE_GUIDE_POSITIVE_TTL_MS : LIVE_GUIDE_NEGATIVE_TTL_MS,
    data,
  });
}

export async function fetchDepartmentLiveGuide(input: {
  name: string;
  shortCode?: string | null;
  companyEmail?: string | null;
  forceRefresh?: boolean;
}): Promise<DepartmentLiveGuide> {
  const query = String(input.name || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  const shortCode = String(input.shortCode || '').trim().slice(0, 12);
  const emailDomain = extractDomainFromEmail(input.companyEmail);
  const cacheKey = `${query.toLowerCase()}|${shortCode.toLowerCase()}|${emailDomain || ''}`;

  if (query.length < 2) {
    return {
      found: false,
      fetchedAt: new Date().toISOString(),
      contactEmails: [],
      contactPhones: [],
      services: [],
      requirements: [],
      updates: [],
      faqs: [],
      helpfulLinks: [],
    };
  }

  const cached = liveGuideCache.get(cacheKey);
  if (cached) {
    const age = Date.now() - cached.at;
    if (!input.forceRefresh && age < cached.ttl) {
      return cached.data;
    }
    if (input.forceRefresh && age < LIVE_GUIDE_FORCE_COOLDOWN_MS) {
      return cached.data;
    }
  }

  const inflight = liveGuideInFlight.get(cacheKey);
  if (inflight) return inflight;

  const task = (async (): Promise<DepartmentLiveGuide> => {
    const deadlineAt = Date.now() + LIVE_GUIDE_DEADLINE_MS;
    const candidates: URL[] = [];
    if (emailDomain) {
      for (const host of [`www.${emailDomain}`, emailDomain]) {
        try {
          candidates.push(new URL(`https://${host}/`));
        } catch {
          // ignore
        }
      }
    }
    for (const url of buildCandidateOfficialUrls(query)) {
      if (!candidates.some((c) => c.hostname === url.hostname)) {
        candidates.push(url);
      }
    }
    if (shortCode && shortCode.toUpperCase() !== 'GEN') {
      for (const url of buildCandidateOfficialUrls(shortCode)) {
        if (!candidates.some((c) => c.hostname === url.hostname)) {
          candidates.push(url);
        }
      }
    }

    const [probed, wiki] = await Promise.all([
      probeCandidateSites(query, candidates.slice(0, 10), deadlineAt),
      fetchWikiAndWikidata(query, deadlineAt),
    ]);
    let siteResult = probed;

    if (!siteResult && wiki?.websiteUrl && deadlineAt - Date.now() > 900) {
      try {
        const officialUrl = new URL(wiki.websiteUrl);
        const fetched = await fetchHtmlPage(officialUrl, deadlineAt);
        if (fetched) {
          siteResult = {
            ...fetched,
            parsed: parseHtmlPage(fetched.html, fetched.finalUrl, false),
          };
        }
      } catch {
        // ignore
      }
    }

    if (!siteResult && !wiki) {
      const parentQuery = resolveParentProgramQuery(query);
      if (parentQuery && parentQuery.toLowerCase() !== query.toLowerCase() && deadlineAt - Date.now() > 1000) {
        const parentGuide = await fetchDepartmentLiveGuide({
          name: parentQuery,
          forceRefresh: false,
        });
        if (parentGuide.found) {
          storeLiveGuideCache(cacheKey, parentGuide);
          return parentGuide;
        }
      }
      const empty: DepartmentLiveGuide = {
        found: false,
        fetchedAt: new Date().toISOString(),
        contactEmails: [],
        contactPhones: [],
        services: [],
        requirements: [],
        updates: [],
        faqs: [],
        helpfulLinks: [],
      };
      storeLiveGuideCache(cacheKey, empty);
      return empty;
    }

    // Fetch up to 4 informative same-origin subpages in parallel
    let contactRaw: {html: string; finalUrl: URL; parsed: ParsedPage} | null = null;
    let servicesRaw: {html: string; finalUrl: URL; parsed: ParsedPage} | null = null;
    let reqRaw: {html: string; finalUrl: URL; parsed: ParsedPage} | null = null;
    let faqRaw: {html: string; finalUrl: URL; parsed: ParsedPage} | null = null;
    let updatesRaw: {html: string; finalUrl: URL; parsed: ParsedPage} | null = null;

    if (siteResult && deadlineAt - Date.now() > 700) {
      const {subLinks} = siteResult.parsed;
      const [cRes, sRes, rRes, fRes, uRes] = await Promise.all([
        subLinks.contact ? fetchHtmlPage(subLinks.contact, deadlineAt) : Promise.resolve(null),
        subLinks.services ? fetchHtmlPage(subLinks.services, deadlineAt) : Promise.resolve(null),
        subLinks.requirements
          ? fetchHtmlPage(subLinks.requirements, deadlineAt)
          : Promise.resolve(null),
        subLinks.faq ? fetchHtmlPage(subLinks.faq, deadlineAt) : Promise.resolve(null),
        subLinks.updates ? fetchHtmlPage(subLinks.updates, deadlineAt) : Promise.resolve(null),
      ]);
      if (cRes) contactRaw = {...cRes, parsed: parseHtmlPage(cRes.html, cRes.finalUrl, false)};
      if (sRes) servicesRaw = {...sRes, parsed: parseHtmlPage(sRes.html, sRes.finalUrl, true)};
      if (rRes) reqRaw = {...rRes, parsed: parseHtmlPage(rRes.html, rRes.finalUrl, false)};
      if (fRes) faqRaw = {...fRes, parsed: parseHtmlPage(fRes.html, fRes.finalUrl, false)};
      if (uRes) updatesRaw = {...uRes, parsed: parseHtmlPage(uRes.html, uRes.finalUrl, false)};
    }

    const dedupeStrings = (arr: string[], limit: number): string[] => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const item of arr) {
        const clean = item.trim();
        const key = clean.toLowerCase();
        if (!clean || seen.has(key)) continue;
        seen.add(key);
        out.push(clean);
        if (out.length >= limit) break;
      }
      return out;
    };

    const contactEmails = dedupeStrings(
      [
        ...(contactRaw?.parsed.emails || []),
        ...(siteResult?.parsed.emails || []),
        ...(wiki?.email ? [wiki.email] : []),
      ],
      3,
    );
    const contactPhones = dedupeStrings(
      [
        ...(contactRaw?.parsed.phones || []),
        ...(siteResult?.parsed.phones || []),
        ...(wiki?.phone ? [wiki.phone] : []),
      ],
      3,
    );
    const serviceHours =
      contactRaw?.parsed.serviceHours ||
      siteResult?.parsed.serviceHours ||
      reqRaw?.parsed.serviceHours;
    const services = dedupeStrings(
      [...(servicesRaw?.parsed.services || []), ...(siteResult?.parsed.services || [])],
      8,
    );

    const requirements = dedupeStrings(
      [
        ...(reqRaw ? extractRequirementsFromHtml(reqRaw.html, true) : []),
        ...(servicesRaw ? extractRequirementsFromHtml(servicesRaw.html, false) : []),
        ...(siteResult ? extractRequirementsFromHtml(siteResult.html, false) : []),
      ],
      6,
    );

    const updatesPool: DepartmentLiveGuideUpdate[] = [
      ...(updatesRaw ? extractUpdatesFromHtml(updatesRaw.html, updatesRaw.finalUrl, true) : []),
      ...(siteResult ? extractUpdatesFromHtml(siteResult.html, siteResult.finalUrl, false) : []),
    ];
    const updates: DepartmentLiveGuideUpdate[] = [];
    const seenUpdates = new Set<string>();
    for (const u of updatesPool) {
      const key = u.title.toLowerCase();
      if (seenUpdates.has(key)) continue;
      seenUpdates.add(key);
      updates.push(u);
      if (updates.length >= 5) break;
    }

    const faqsPool: DepartmentLiveGuideFaq[] = [
      ...(faqRaw ? extractFaqsFromHtml(faqRaw.html) : []),
      ...(siteResult ? extractFaqsFromHtml(siteResult.html) : []),
    ];
    const faqs: DepartmentLiveGuideFaq[] = [];
    const seenFaqs = new Set<string>();
    for (const f of faqsPool) {
      const key = f.question.toLowerCase();
      if (seenFaqs.has(key)) continue;
      seenFaqs.add(key);
      faqs.push(f);
      if (faqs.length >= 5) break;
    }

    const helpfulLinks: DepartmentLiveGuideLink[] = [];
    const seenLinks = new Set<string>();
    const addLink = (label: string, rawUrl: string | undefined, kind: DepartmentLiveGuideLink['kind']) => {
      if (!rawUrl) return;
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return;
        if (!checkUrlSafety(parsed.href).allowed) return;
        const key = parsed.origin + parsed.pathname.replace(/\/+$/, '');
        if (seenLinks.has(key)) return;
        seenLinks.add(key);
        helpfulLinks.push({label, url: parsed.href, kind});
      } catch {
        // ignore
      }
    };

    if (siteResult) {
      for (const portal of siteResult.parsed.portalLinks) {
        addLink(portal.label, portal.url, 'portal');
      }
      addLink('Online Services', siteResult.parsed.subLinks.services?.href, 'services');
      addLink('Requirements & How to Apply', siteResult.parsed.subLinks.requirements?.href, 'requirements');
      addLink('FAQs & Help', siteResult.parsed.subLinks.faq?.href, 'faq');
      addLink('Forms & Downloads', siteResult.parsed.subLinks.downloads?.href, 'downloads');
      addLink('Notices & Updates', siteResult.parsed.subLinks.updates?.href, 'updates');
      addLink('Contact Official Desk', siteResult.parsed.subLinks.contact?.href, 'contact');
      addLink('About Department', siteResult.parsed.subLinks.about?.href, 'about');
    }

    const summary =
      (siteResult?.parsed.descriptionFromMeta ? siteResult.parsed.description : undefined) ||
      wiki?.description ||
      siteResult?.parsed.description ||
      servicesRaw?.parsed.description;
    const websiteUrl = siteResult?.finalUrl.href || wiki?.websiteUrl;
    const sourceName = wiki?.name || siteResult?.parsed.siteName || siteResult?.parsed.title;

    const guide: DepartmentLiveGuide = {
      found: Boolean(
        summary ||
          services.length ||
          requirements.length ||
          updates.length ||
          faqs.length ||
          helpfulLinks.length ||
          contactEmails.length ||
          contactPhones.length ||
          websiteUrl,
      ),
      fetchedAt: new Date().toISOString(),
      sourceName,
      websiteUrl,
      summary,
      serviceHours,
      contactEmails,
      contactPhones,
      services,
      requirements,
      updates,
      faqs,
      helpfulLinks: helpfulLinks.slice(0, 7),
    };
    storeLiveGuideCache(cacheKey, guide);
    return guide;
  })()
    .catch(
      (): DepartmentLiveGuide => ({
        found: false,
        fetchedAt: new Date().toISOString(),
        contactEmails: [],
        contactPhones: [],
        services: [],
        requirements: [],
        updates: [],
        faqs: [],
        helpfulLinks: [],
      }),
    )
    .finally(() => {
      liveGuideInFlight.delete(cacheKey);
    });

  liveGuideInFlight.set(cacheKey, task);
  return task;
}

// ---------------------------------------------------------------------------
// Safe Raster Logo Fetcher (Magic-Byte Verified, Blocks SVG/HTML/SSRF)
// ---------------------------------------------------------------------------

function sniffRasterImageType(
  buf: Buffer,
): Pick<SafeLogoAsset, 'contentType' | 'ext'> | null {
  if (buf.length < 12) return null;
  // PNG
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return {contentType: 'image/png', ext: 'png'};
  }
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return {contentType: 'image/jpeg', ext: 'jpg'};
  }
  // GIF
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return {contentType: 'image/gif', ext: 'gif'};
  }
  // WebP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return {contentType: 'image/webp', ext: 'webp'};
  }
  // ICO
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
    return {contentType: 'image/x-icon', ext: 'ico'};
  }
  return null;
}

export async function fetchSafeLogoAsset(rawUrl: string): Promise<SafeLogoAsset | null> {
  let target: URL;
  try {
    target = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }
  if (target.protocol !== 'https:' && target.protocol !== 'http:') return null;
  if (/\.svg(?:\?|$)/i.test(target.href)) return null;

  const deadlineAt = Date.now() + 4500;
  const res = await safeFetchWithRedirects(target, deadlineAt, {
    userAgent: BROWSER_UA,
    accept: 'image/png,image/jpeg,image/webp,image/gif,image/x-icon;q=0.9,*/*;q=0.1',
    maxHopTimeoutMs: 4000,
  });
  if (!res || !res.response.ok) {
    void res?.response.body?.cancel();
    return null;
  }

  const ct = (res.response.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('svg') || ct.includes('html') || ct.includes('xml') || ct.includes('javascript')) {
    void res.response.body?.cancel();
    return null;
  }

  const bytes = await readBoundedBuffer(res.response, MAX_LOGO_BYTES);
  if (!bytes || bytes.length < 32) return null;

  const kind = sniffRasterImageType(bytes);
  if (!kind) return null;

  return {bytes, ...kind};
}
