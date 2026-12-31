import {and, eq} from 'drizzle-orm';
import type {Request} from 'express';
import {db, getDepartmentBySlug} from '../src/db/index.ts';
import {centreEvents, departments, eventRsvps} from '../src/db/schema.ts';
import {sql} from 'drizzle-orm';

export interface ServerBranding {
  appName: string;
  centerName: string;
  centerLocation: string;
  supportEmail: string;
  supportPhone: string;
  centerDescription: string;
  serviceHours: string;
  logoUrl: string | null;
  heroImageUrl: string | null;
}

export interface ServerSeoPayload {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType: 'website' | 'article' | 'profile';
  imageUrl: string;
  imageAlt: string;
  imageWidth?: number;
  imageHeight?: number;
  siteName: string;
  noindex: boolean;
  jsonLd: Record<string, unknown> | Array<Record<string, unknown>> | null;
}

const DEFAULT_OG_IMAGE_PATH = '/og-image.png';
const DEFAULT_SITE_NAME = 'Huduma Guide';
const DEFAULT_DESCRIPTION =
  'Real-time citizen service rooms, private Huduma Centre department desks, centre events, and offline-first PWA support.';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeJsonLd(
  payload: Record<string, unknown> | Array<Record<string, unknown>>,
): string {
  return JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function truncateText(text: string | null | undefined, maxLen = 160): string {
  const normalized = (text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return DEFAULT_DESCRIPTION;
  if (normalized.length <= maxLen) return normalized;
  const sliced = normalized.slice(0, Math.max(0, maxLen - 1)).trimEnd();
  const lastSpace = sliced.lastIndexOf(' ');
  const clean = lastSpace > Math.floor(maxLen * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${clean.trimEnd()}…`;
}

function formatIsoTimePart(rawTime: string | null | undefined): string {
  const clean = (rawTime || '').trim();
  if (!clean) return '';
  if (/^\d{2}:\d{2}$/.test(clean)) return `${clean}:00`;
  if (/^\d{2}:\d{2}:\d{2}$/.test(clean)) return clean;
  return '';
}

function formatReadableEventDate(eventDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return eventDate;
  const parsed = new Date(`${eventDate}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return eventDate;
  return parsed.toLocaleDateString('en-KE', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function buildEventTitle(eventTitle: string, centreName: string): string {
  const cleanTitle = eventTitle.trim() || 'Centre Event';
  const withCentre = `${cleanTitle} — ${centreName}`;
  if (withCentre.length <= 60) return withCentre;
  const withBrand = `${cleanTitle} | ${DEFAULT_SITE_NAME}`;
  if (withBrand.length <= 60) return withBrand;
  return truncateText(withBrand, 60);
}

function buildEventDescription(
  ev: typeof centreEvents.$inferSelect,
  centreName: string,
): string {
  const venue = ev.location?.trim() || centreName;
  const dateStr = formatReadableEventDate(ev.eventDate);
  const timeStr = ev.isAllDay
    ? 'All day'
    : ev.startTime
      ? `${ev.startTime}${ev.endTime ? `–${ev.endTime}` : ''}`
      : '';
  const whenWhere = `${dateStr}${timeStr ? ` (${timeStr})` : ''} at ${venue}`;
  const summary = (ev.summary || '').replace(/\s+/g, ' ').trim();
  const req = (ev.requirements || '').replace(/\s+/g, ' ').trim();

  if (summary) {
    const base = `${summary.replace(/[.!?]+$/, '')}. ${whenWhere}.`;
    if (base.length >= 120) return truncateText(base, 160);
    const withReq = req ? `${base} Bring: ${req}.` : base;
    if (withReq.length >= 120) return truncateText(withReq, 160);
    return truncateText(`${withReq} View details and RSVP on Huduma Guide.`, 160);
  }

  const base = `${ev.category || 'Centre Event'} on ${whenWhere}.${req ? ` Bring: ${req}.` : ''} View event schedule and RSVP on Huduma Guide.`;
  return truncateText(base, 160);
}

export function resolveRequestOrigin(req: Request): string {
  const forwardedHost = req.headers['x-forwarded-host'];
  const rawHost = Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : typeof forwardedHost === 'string'
      ? forwardedHost.split(',')[0]
      : req.get('host') || '';
  const host = rawHost.trim();
  const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);

  const envAppUrl = process.env.APP_URL?.trim();
  if (envAppUrl && /^https?:\/\//i.test(envAppUrl) && (!isLocalHost || !host)) {
    try {
      return new URL(envAppUrl).origin;
    } catch {
      // ignore invalid APP_URL and fall back to request headers
    }
  }

  const forwardedProto = req.headers['x-forwarded-proto'];
  const protoRaw = Array.isArray(forwardedProto)
    ? forwardedProto[0]
    : typeof forwardedProto === 'string'
      ? forwardedProto.split(',')[0]
      : req.protocol || 'http';
  const proto = protoRaw.trim() || 'http';

  if (!host) return '';
  return `${proto}://${host}`;
}

function toAbsoluteUrl(
  pathOrUrl: string | null | undefined,
  fallbackPath: string,
  origin: string,
): string {
  const raw = (pathOrUrl || '').trim();
  if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) {
    const cleanFallback = fallbackPath.startsWith('/') ? fallbackPath : `/${fallbackPath}`;
    return origin ? `${origin}${cleanFallback}` : cleanFallback;
  }
  if (/^https?:\/\//i.test(raw)) {
    return raw;
  }
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  return origin ? `${origin}${normalized}` : normalized;
}

export function buildDynamicManifest(branding: ServerBranding) {
  const centreName = branding.centerName?.trim() || 'Huduma Centre';
  const hasCustomCentre = centreName && centreName !== 'Huduma Centre';
  const name = hasCustomCentre
    ? `${centreName} — Huduma Guide`
    : 'Huduma Guide — Service & Requirements Directory';
  const description = truncateText(
    branding.centerDescription?.trim() ||
      `${centreName} service directory with required document checklists, Service Charter turnaround timelines, official fees, and offline-first PWA support.`,
    220,
  );

  return {
    id: '/',
    name,
    short_name: 'Huduma Guide',
    description,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    theme_color: '#FFFFFF',
    background_color: '#FFFFFF',
    categories: ['government', 'utilities', 'productivity'],
    share_target: {
      action: '/share-target',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: {
        title: 'title',
        text: 'text',
        url: 'url',
        files: [
          {
            name: 'media',
            accept: [
              'image/*',
              'video/*',
              'audio/*',
              'application/pdf',
              'text/plain',
              'text/csv',
              'application/msword',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              '.jpg',
              '.jpeg',
              '.png',
              '.gif',
              '.webp',
              '.mp4',
              '.mov',
              '.m4v',
              '.mkv',
              '.avi',
              '.3gp',
              '.mp3',
              '.wav',
              '.ogg',
              '.opus',
              '.m4a',
              '.aac',
              '.webm',
              '.pdf',
              '.txt',
              '.csv',
              '.doc',
              '.docx',
            ],
          },
        ],
      },
    },
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}

export async function resolveServerSeo(
  req: Request,
  branding: ServerBranding,
): Promise<ServerSeoPayload> {
  const origin = resolveRequestOrigin(req);
  const pathname = req.path || '/';
  const centreName = branding.centerName?.trim() || 'Huduma Centre';
  const defaultImage = branding.heroImageUrl || branding.logoUrl || DEFAULT_OG_IMAGE_PATH;
  const usesDefaultOgBanner = !branding.heroImageUrl && !branding.logoUrl;

  const deptMatch = pathname.match(/^\/departments\/([^/]+)\/?$/i);
  if (deptMatch) {
    const slug = decodeURIComponent(deptMatch[1] || '').trim();
    try {
      const dept = slug ? await getDepartmentBySlug(slug) : null;
      if (dept && !dept.isGeneral && dept.roomType !== 'custom' && dept.isApproved) {
        const isBlocked = Boolean(dept.isBlocked);
        const isPublic = Boolean(dept.isPublic);
        const title = `${dept.name}${dept.shortCode ? ` (${dept.shortCode})` : ''} — ${centreName} | Huduma Guide`;
        const description = isBlocked
          ? `Department desk status and information at ${centreName}.`
          : truncateText(
              dept.description?.trim() ||
                dept.servicesOffered?.trim() ||
                `Private 1-to-1 citizen inquiries, counter details, and room rules for ${dept.name} at ${centreName}.`,
            );
        const canonicalUrl = toAbsoluteUrl(`/departments/${dept.slug}`, '/departments', origin);
        const rawDeptImg = dept.logoUrl || defaultImage;
        const imageUrl = toAbsoluteUrl(rawDeptImg, DEFAULT_OG_IMAGE_PATH, origin);
        const isDefaultBanner = !dept.logoUrl && usesDefaultOgBanner;
        return {
          title,
          description,
          canonicalUrl,
          ogType: 'profile',
          imageUrl,
          imageAlt: `${dept.name} — ${centreName}`,
          ...(isDefaultBanner ? {imageWidth: 1200, imageHeight: 630} : {}),
          siteName: DEFAULT_SITE_NAME,
          noindex: isBlocked || !isPublic,
          jsonLd:
            !isBlocked && isPublic
              ? {
                  '@context': 'https://schema.org',
                  '@type': 'GovernmentService',
                  name: dept.name,
                  ...(dept.shortCode ? {alternateName: dept.shortCode} : {}),
                  description,
                  url: canonicalUrl,
                  serviceOperator: {
                    '@type': 'GovernmentOrganization',
                    name: centreName,
                  },
                  areaServed: 'KE',
                  ...(dept.serviceHours ? {hoursAvailable: dept.serviceHours} : {}),
                }
              : null,
        };
      }
    } catch {
      // Fallback to generic department metadata below if DB unavailable during startup
    }
  }

  const buildEventSeoPayload = (
    ev: typeof centreEvents.$inferSelect,
    rsvpCount = 0,
  ): ServerSeoPayload => {
    const title = buildEventTitle(ev.title, centreName);
    const venueName = ev.location?.trim() || centreName;
    const description = buildEventDescription(ev, centreName);
    const canonicalUrl = toAbsoluteUrl(`/events/${ev.id}`, '/events', origin);
    const rawEventImage = ev.coverImageUrl || defaultImage;
    const imageUrl = toAbsoluteUrl(rawEventImage, DEFAULT_OG_IMAGE_PATH, origin);
    const isDefaultBanner = !ev.coverImageUrl && usesDefaultOgBanner;

    const startTimeIso = !ev.isAllDay ? formatIsoTimePart(ev.startTime) : '';
    const endTimeIso = !ev.isAllDay ? formatIsoTimePart(ev.endTime) : '';
    const startDate = startTimeIso ? `${ev.eventDate}T${startTimeIso}+03:00` : ev.eventDate;
    const endDate = endTimeIso ? `${ev.eventDate}T${endTimeIso}+03:00` : undefined;
    const isFull = Boolean(typeof ev.capacity === 'number' && ev.capacity > 0 && rsvpCount >= ev.capacity);

    return {
      title,
      description,
      canonicalUrl,
      ogType: 'website',
      imageUrl,
      imageAlt: `${ev.title} — ${centreName}`,
      ...(isDefaultBanner ? {imageWidth: 1200, imageHeight: 630} : {}),
      siteName: DEFAULT_SITE_NAME,
      noindex: !ev.isPublished,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'Event',
          name: ev.title,
          description,
          startDate,
          ...(endDate ? {endDate} : {}),
          eventStatus: ev.isCancelled
            ? 'https://schema.org/EventCancelled'
            : 'https://schema.org/EventScheduled',
          eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
          isAccessibleForFree: true,
          ...(ev.category ? {keywords: ev.category} : {}),
          location: {
            '@type': 'Place',
            name: venueName,
            ...(branding.centerLocation?.trim() ? {address: branding.centerLocation.trim()} : {}),
          },
          organizer: {
            '@type': 'GovernmentOrganization',
            name: centreName,
            ...(branding.supportEmail?.trim() ? {email: branding.supportEmail.trim()} : {}),
            ...(branding.supportPhone?.trim() ? {telephone: branding.supportPhone.trim()} : {}),
          },
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'KES',
            availability: ev.isCancelled || isFull
              ? 'https://schema.org/SoldOut'
              : 'https://schema.org/InStock',
            url: canonicalUrl,
          },
          ...(typeof ev.capacity === 'number' && ev.capacity > 0
            ? {maximumAttendeeCapacity: ev.capacity}
            : {}),
          url: canonicalUrl,
          image: [imageUrl],
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: centreName,
              item: toAbsoluteUrl('/centre', '/centre', origin),
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: 'Centre Events',
              item: toAbsoluteUrl('/events', '/events', origin),
            },
            {
              '@type': 'ListItem',
              position: 3,
              name: ev.title,
              item: canonicalUrl,
            },
          ],
        },
      ],
    };
  };

  const eventDetailMatch = pathname.match(/^\/events\/(\d+)\/?$/i);
  if (eventDetailMatch) {
    const rawEventId = Number(eventDetailMatch[1]);
    if (Number.isFinite(rawEventId) && rawEventId > 0) {
      try {
        const ev = (
          await db.select().from(centreEvents).where(eq(centreEvents.id, rawEventId))
        )[0];
        if (ev && ev.isPublished) {
          const rsvpCount =
            (
              await db
                .select({count: sql<number>`cast(count(*) as integer)`})
                .from(eventRsvps)
                .where(eq(eventRsvps.eventId, ev.id))
            )[0]?.count || 0;
          return buildEventSeoPayload(ev, rsvpCount);
        }
      } catch {
        // Fallback below if DB unavailable
      }
    }
    return {
      title: `Centre Event — ${centreName} | Huduma Guide`,
      description: `View event schedule, venue, required documents, and RSVP availability at ${centreName} on Huduma Guide.`,
      canonicalUrl: toAbsoluteUrl(pathname, '/events', origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `${centreName} Event`,
      ...(usesDefaultOgBanner ? {imageWidth: 1200, imageHeight: 630} : {}),
      siteName: DEFAULT_SITE_NAME,
      noindex: true,
      jsonLd: null,
    };
  }

  if (pathname === '/events') {
    const rawEventId = typeof req.query.event === 'string' ? Number(req.query.event) : NaN;
    if (Number.isFinite(rawEventId) && rawEventId > 0) {
      try {
        const ev = (
          await db.select().from(centreEvents).where(eq(centreEvents.id, rawEventId))
        )[0];
        if (ev && ev.isPublished) {
          const rsvpCount =
            (
              await db
                .select({count: sql<number>`cast(count(*) as integer)`})
                .from(eventRsvps)
                .where(eq(eventRsvps.eventId, ev.id))
            )[0]?.count || 0;
          return buildEventSeoPayload(ev, rsvpCount);
        }
      } catch {
        // Fallback below
      }
    }
    return {
      title: `Centre Events & Service Clinics — ${centreName} | Huduma Guide`,
      description: `Browse upcoming mobile service desks, outreach clinics, and citizen announcements at ${centreName} on Huduma Guide.`,
      canonicalUrl: toAbsoluteUrl('/events', '/events', origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `${centreName} Events`,
      ...(usesDefaultOgBanner ? {imageWidth: 1200, imageHeight: 630} : {}),
      siteName: DEFAULT_SITE_NAME,
      noindex: true,
      jsonLd: null,
    };
  }

  if (pathname === '/info') {
    const canonicalUrl = toAbsoluteUrl('/info', '/info', origin);
    const description =
      'See how Huduma Guide helps Kenyan citizens check required documents, turnaround timelines, official fees, counter locations, and outreach events before visiting a Huduma Centre.';
    return {
      title: `About Huduma Guide — ${centreName} Service & Requirements Directory`,
      description,
      canonicalUrl,
      ogType: 'website',
      imageUrl: toAbsoluteUrl(branding.heroImageUrl || DEFAULT_OG_IMAGE_PATH, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: 'Huduma Guide — Service & Requirements Directory',
      ...(!branding.heroImageUrl ? {imageWidth: 1200, imageHeight: 630} : {}),
      siteName: DEFAULT_SITE_NAME,
      noindex: false,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: DEFAULT_SITE_NAME,
        applicationCategory: 'GovernmentService',
        operatingSystem: 'All',
        description,
        url: canonicalUrl,
      },
    };
  }

  if (pathname === '/privacy') {
    return {
      title: `Privacy Policy — ${centreName} | Huduma Guide`,
      description: `How Huduma Guide at ${centreName} collects, protects, and handles citizen personal data under the Kenya Data Protection Act, 2019.`,
      canonicalUrl: toAbsoluteUrl('/privacy', '/privacy', origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `Privacy Policy — ${centreName} | Huduma Guide`,
      ...(usesDefaultOgBanner ? {imageWidth: 1200, imageHeight: 630} : {}),
      siteName: DEFAULT_SITE_NAME,
      noindex: false,
      jsonLd: null,
    };
  }

  if (pathname === '/terms') {
    return {
      title: `Terms & Conditions — ${centreName} | Huduma Guide`,
      description: `Rules and service terms for citizens and government officers using Huduma Guide at ${centreName} under the Laws of the Republic of Kenya.`,
      canonicalUrl: toAbsoluteUrl('/terms', '/terms', origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `Terms & Conditions — ${centreName} | Huduma Guide`,
      ...(usesDefaultOgBanner ? {imageWidth: 1200, imageHeight: 630} : {}),
      siteName: DEFAULT_SITE_NAME,
      noindex: false,
      jsonLd: null,
    };
  }

  if (pathname === '/login') {
    return {
      title: `Sign In — ${centreName} | Huduma Guide`,
      description: `Sign in to your citizen or department officer account at ${centreName} on Huduma Guide.`,
      canonicalUrl: toAbsoluteUrl('/login', '/login', origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `Sign In — ${centreName} | Huduma Guide`,
      ...(usesDefaultOgBanner ? {imageWidth: 1200, imageHeight: 630} : {}),
      siteName: DEFAULT_SITE_NAME,
      noindex: false,
      jsonLd: null,
    };
  }

  if (pathname === '/register') {
    const mode = req.query.mode === 'department' ? 'department' : 'citizen';
    return {
      title:
        mode === 'department'
          ? `Register Department Desk — ${centreName} | Huduma Guide`
          : `Citizen Registration — ${centreName} | Huduma Guide`,
      description:
        mode === 'department'
          ? `Register an official government department service desk at ${centreName} on Huduma Guide.`
          : `Create your citizen account to message reception and department desks privately at ${centreName}.`,
      canonicalUrl: toAbsoluteUrl('/register', '/register', origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `${centreName} — Huduma Guide Registration`,
      ...(usesDefaultOgBanner ? {imageWidth: 1200, imageHeight: 630} : {}),
      siteName: DEFAULT_SITE_NAME,
      noindex: false,
      jsonLd: null,
    };
  }

  if (pathname === '/partners' || pathname.startsWith('/partners/')) {
    return {
      title: `Centre Partner — ${centreName} | Huduma Guide`,
      description: `View local Huduma Centre partner information, hours, and active community offers at ${centreName}.`,
      canonicalUrl: toAbsoluteUrl(pathname, '/centre', origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `Centre Partner — ${centreName} | Huduma Guide`,
      ...(usesDefaultOgBanner ? {imageWidth: 1200, imageHeight: 630} : {}),
      siteName: DEFAULT_SITE_NAME,
      noindex: false,
      jsonLd: null,
    };
  }

  const isPrivateWorkspaceRoute =
    pathname === '/departments' ||
    pathname === '/partner' ||
    pathname === '/dm' ||
    pathname.startsWith('/dm/') ||
    pathname.startsWith('/channels/') ||
    pathname.startsWith('/chatrooms/') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/settings') ||
    pathname === '/department-settings' ||
    pathname.startsWith('/poster') ||
    pathname.startsWith('/share-target');

  if (isPrivateWorkspaceRoute) {
    return {
      title: `${centreName} — Huduma Guide Workspace`,
      description: `Authenticated citizen service workspace and desk console for ${centreName}.`,
      canonicalUrl: toAbsoluteUrl(pathname, pathname, origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `${centreName} — Huduma Guide`,
      ...(usesDefaultOgBanner ? {imageWidth: 1200, imageHeight: 630} : {}),
      siteName: DEFAULT_SITE_NAME,
      noindex: true,
      jsonLd: null,
    };
  }

  const locationSuffix = branding.centerLocation?.trim()
    ? ` (${branding.centerLocation.trim()})`
    : '';
  const centreDesc = truncateText(
    branding.centerDescription?.trim() ||
      `Browse live Huduma Centre department desks, public reception #chatrooms, and upcoming citizen events at ${centreName}${locationSuffix}.`,
  );
  const canonicalUrl = toAbsoluteUrl(pathname === '/' ? '/centre' : pathname, '/centre', origin);
  const imageUrl = toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin);

  return {
    title: `${centreName} — Huduma Guide Citizen Service Directory`,
    description: centreDesc,
    canonicalUrl,
    ogType: 'website',
    imageUrl,
    imageAlt: `${centreName} — Huduma Guide Citizen Service Directory`,
    ...(usesDefaultOgBanner ? {imageWidth: 1200, imageHeight: 630} : {}),
    siteName: DEFAULT_SITE_NAME,
    noindex: false,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'GovernmentOffice',
      name: centreName,
      description: centreDesc,
      url: canonicalUrl,
      image: imageUrl,
      ...(branding.centerLocation ? {address: branding.centerLocation} : {}),
      ...(branding.serviceHours ? {openingHours: branding.serviceHours} : {}),
      ...(branding.supportPhone ? {telephone: branding.supportPhone} : {}),
      ...(branding.supportEmail ? {email: branding.supportEmail} : {}),
    },
  };
}

export async function buildSitemapXml(req: Request): Promise<string> {
  const origin = resolveRequestOrigin(req);
  const staticPaths = ['/centre', '/info', '/privacy', '/terms', '/login', '/register'];

  const urls: Array<{loc: string; lastmod?: string; changefreq?: string; priority?: string}> =
    staticPaths.map((p) => ({
      loc: toAbsoluteUrl(p, p, origin),
      changefreq: p === '/centre' ? 'daily' : 'monthly',
      priority: p === '/centre' ? '1.0' : '0.7',
    }));

  try {
    const publicDepts = await db
      .select({slug: departments.slug})
      .from(departments)
      .where(
        and(
          eq(departments.isGeneral, false),
          eq(departments.roomType, 'department'),
          eq(departments.isApproved, true),
          eq(departments.isBlocked, false),
          eq(departments.isPublic, true),
        ),
      );
    for (const d of publicDepts) {
      urls.push({
        loc: toAbsoluteUrl(`/departments/${d.slug}`, '/departments', origin),
        changefreq: 'weekly',
        priority: '0.8',
      });
    }

    const publishedEvents = await db
      .select({id: centreEvents.id, updatedAt: centreEvents.updatedAt, createdAt: centreEvents.createdAt})
      .from(centreEvents)
      .where(eq(centreEvents.isPublished, true));
    for (const ev of publishedEvents) {
      const rawDate = (ev.updatedAt || ev.createdAt || '').slice(0, 10);
      urls.push({
        loc: toAbsoluteUrl(`/events/${ev.id}`, '/events', origin),
        ...(rawDate ? {lastmod: rawDate} : {}),
        changefreq: 'weekly',
        priority: '0.8',
      });
    }
  } catch {
    // Return static paths if DB is temporarily unavailable
  }

  const entries = urls
    .map((u) => {
      const parts = [`    <loc>${escapeXml(u.loc)}</loc>`];
      if (u.lastmod) parts.push(`    <lastmod>${escapeXml(u.lastmod)}</lastmod>`);
      if (u.changefreq) parts.push(`    <changefreq>${u.changefreq}</changefreq>`);
      if (u.priority) parts.push(`    <priority>${u.priority}</priority>`);
      return `  <url>\n${parts.join('\n')}\n  </url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

export function injectSeoIntoHtml(html: string, seo: ServerSeoPayload): string {
  const safeTitle = escapeHtml(seo.title);
  const safeDesc = escapeHtml(seo.description);
  const safeRobots = seo.noindex ? 'noindex, nofollow' : 'index, follow';
  const safeCanonical = escapeHtml(seo.canonicalUrl);
  const safeSiteName = escapeHtml(seo.siteName);
  const safeImage = escapeHtml(seo.imageUrl);
  const safeImageAlt = escapeHtml(seo.imageAlt);
  const safeOgType = escapeHtml(seo.ogType);

  let out = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(/<meta\b[^>]*\bname=["']?description["']?[^>]*>\s*/gi, '')
    .replace(/<meta\b[^>]*\bname=["']?robots["']?[^>]*>\s*/gi, '')
    .replace(/<meta\b[^>]*\bname=["']?apple-mobile-web-app-title["']?[^>]*>\s*/gi, '')
    .replace(/<link\b[^>]*\brel=["']?canonical["']?[^>]*>\s*/gi, '')
    .replace(/<meta\b[^>]*\bproperty=["']?og:[^"'\s>]+["']?[^>]*>\s*/gi, '')
    .replace(/<meta\b[^>]*\bname=["']?twitter:[^"'\s>]+["']?[^>]*>\s*/gi, '')
    .replace(/<script\b[^>]*\bid=["']?huduma-jsonld["']?[^>]*>[\s\S]*?<\/script>\s*/gi, '');

  const seoHeadBlock = [
    `<meta name="description" content="${safeDesc}" />`,
    `<meta name="robots" content="${safeRobots}" />`,
    `<meta name="apple-mobile-web-app-title" content="${safeSiteName}" />`,
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<meta property="og:type" content="${safeOgType}" />`,
    `<meta property="og:locale" content="en_KE" />`,
    `<meta property="og:site_name" content="${safeSiteName}" />`,
    `<meta property="og:title" content="${safeTitle}" />`,
    `<meta property="og:description" content="${safeDesc}" />`,
    `<meta property="og:url" content="${safeCanonical}" />`,
    `<meta property="og:image" content="${safeImage}" />`,
    ...(seo.imageWidth ? [`<meta property="og:image:width" content="${seo.imageWidth}" />`] : []),
    ...(seo.imageHeight ? [`<meta property="og:image:height" content="${seo.imageHeight}" />`] : []),
    `<meta property="og:image:alt" content="${safeImageAlt}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    `<meta name="twitter:image" content="${safeImage}" />`,
    `<meta name="twitter:image:alt" content="${safeImageAlt}" />`,
    ...(seo.jsonLd
      ? [`<script id="huduma-jsonld" type="application/ld+json">${escapeJsonLd(seo.jsonLd)}</script>`]
      : []),
  ].join('\n    ');

  if (/<\/head>/i.test(out)) {
    out = out.replace(/<\/head>/i, `    ${seoHeadBlock}\n  </head>`);
  }
  return out;
}
