import {eq} from 'drizzle-orm';
import type {Request} from 'express';
import {db, getDepartmentBySlug} from '../src/db/index.ts';
import {centreEvents} from '../src/db/schema.ts';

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
  siteName: string;
  noindex: boolean;
  jsonLd: Record<string, unknown> | null;
}

const DEFAULT_OG_IMAGE_PATH = '/og-image.png';
const DEFAULT_SITE_NAME = 'Huduma Hub';
const DEFAULT_DESCRIPTION =
  'Real-time citizen service rooms, private Huduma Centre department desks, centre events, and offline-first PWA support.';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeJsonLd(payload: Record<string, unknown>): string {
  return JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function truncateText(text: string | null | undefined, maxLen = 165): string {
  const normalized = (text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return DEFAULT_DESCRIPTION;
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

export function resolveRequestOrigin(req: Request): string {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const protoRaw = Array.isArray(forwardedProto)
    ? forwardedProto[0]
    : typeof forwardedProto === 'string'
      ? forwardedProto.split(',')[0]
      : req.protocol || 'http';
  const proto = protoRaw.trim() || 'http';

  const forwardedHost = req.headers['x-forwarded-host'];
  const hostRaw = Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : typeof forwardedHost === 'string'
      ? forwardedHost.split(',')[0]
      : req.get('host') || '';
  const host = hostRaw.trim();
  if (!host) return '';
  return `${proto}://${host}`;
}

function toAbsoluteUrl(pathOrUrl: string | null | undefined, fallbackPath: string, origin: string): string {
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
    ? `${centreName} — Huduma Hub`
    : 'Huduma Hub — Citizen Service & Department Hub';
  const description = truncateText(
    branding.centerDescription?.trim() ||
      `Real-time citizen service rooms and private ${centreName} department channels with offline-first PWA support.`,
    220,
  );

  return {
    id: '/',
    name,
    short_name: 'Huduma Hub',
    description,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    theme_color: '#FFFFFF',
    background_color: '#FFFFFF',
    categories: ['government', 'communication', 'utilities'],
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

  const deptMatch = pathname.match(/^\/departments\/([^/]+)\/?$/i);
  if (deptMatch) {
    const slug = decodeURIComponent(deptMatch[1] || '').trim();
    try {
      const dept = slug ? await getDepartmentBySlug(slug) : null;
      if (dept && !dept.isGeneral && dept.roomType !== 'custom' && dept.isApproved) {
        const isBlocked = Boolean(dept.isBlocked);
        const isPublic = Boolean(dept.isPublic);
        const title = `${dept.name}${dept.shortCode ? ` (${dept.shortCode})` : ''} — ${centreName} | Huduma Hub`;
        const description = isBlocked
          ? `Department desk status and information at ${centreName}.`
          : truncateText(
              dept.description?.trim() ||
                dept.servicesOffered?.trim() ||
                `Private 1-to-1 citizen inquiries, counter details, and room rules for ${dept.name} at ${centreName}.`,
            );
        const canonicalUrl = toAbsoluteUrl(`/departments/${dept.slug}`, '/departments', origin);
        const imageUrl = toAbsoluteUrl(
          dept.logoUrl || defaultImage,
          DEFAULT_OG_IMAGE_PATH,
          origin,
        );
        return {
          title,
          description,
          canonicalUrl,
          ogType: 'profile',
          imageUrl,
          imageAlt: `${dept.name} — ${centreName}`,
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
  ): ServerSeoPayload => {
    const title = `${ev.title} — ${centreName} Events | Huduma Hub`;
    const venueName = ev.location?.trim() || centreName;
    const reqSuffix = ev.requirements?.trim()
      ? ` Bring: ${ev.requirements.trim()}.`
      : '';
    const description = truncateText(
      ev.summary?.trim() ||
        `${ev.category} on ${ev.eventDate} at ${venueName}.${reqSuffix}`,
    );
    const canonicalUrl = toAbsoluteUrl(`/events/${ev.id}`, '/events', origin);
    const imageUrl = toAbsoluteUrl(
      ev.coverImageUrl || defaultImage,
      DEFAULT_OG_IMAGE_PATH,
      origin,
    );
    const startDate =
      !ev.isAllDay && ev.startTime
        ? `${ev.eventDate}T${ev.startTime}:00+03:00`
        : ev.eventDate;
    const endDate =
      !ev.isAllDay && ev.endTime
        ? `${ev.eventDate}T${ev.endTime}:00+03:00`
        : undefined;

    return {
      title,
      description,
      canonicalUrl,
      ogType: 'article',
      imageUrl,
      imageAlt: ev.title,
      siteName: DEFAULT_SITE_NAME,
      noindex: !ev.isPublished,
      jsonLd: {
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
        ...(typeof ev.capacity === 'number' && ev.capacity > 0
          ? {maximumAttendeeCapacity: ev.capacity}
          : {}),
        url: canonicalUrl,
        image: imageUrl,
      },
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
          return buildEventSeoPayload(ev);
        }
      } catch {
        // Fallback below if DB unavailable
      }
    }
    return {
      title: `Centre Event — ${centreName} | Huduma Hub`,
      description: `Schedule, venue, attendance, and RSVP details at ${centreName}.`,
      canonicalUrl: toAbsoluteUrl(pathname, '/events', origin),
      ogType: 'article',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `${centreName} Event`,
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
          return buildEventSeoPayload(ev);
        }
      } catch {
        // Fallback below
      }
    }
    return {
      title: `Centre Events & Service Clinics — ${centreName} | Huduma Hub`,
      description: `Upcoming mobile desks, outreach clinics, and citizen announcements at ${centreName}.`,
      canonicalUrl: toAbsoluteUrl('/events', '/events', origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `${centreName} Events`,
      siteName: DEFAULT_SITE_NAME,
      noindex: true,
      jsonLd: null,
    };
  }

  if (pathname === '/info') {
    const canonicalUrl = toAbsoluteUrl('/info', '/info', origin);
    const description =
      'Explore how Huduma Hub connects Kenyan citizens, reception #chatrooms, and private 1-to-1 government department desks with offline-first PWA access.';
    return {
      title: `About Huduma Hub — ${centreName} Citizen Service & Department Hub`,
      description,
      canonicalUrl,
      ogType: 'website',
      imageUrl: toAbsoluteUrl(branding.heroImageUrl || DEFAULT_OG_IMAGE_PATH, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: 'Huduma Hub — Real-Time Citizen Service & Department Hub',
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
      title: `Privacy Policy — ${centreName} | Huduma Hub`,
      description: `How Huduma Hub at ${centreName} collects, protects, and handles citizen personal data under the Kenya Data Protection Act, 2019.`,
      canonicalUrl: toAbsoluteUrl('/privacy', '/privacy', origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `Privacy Policy — ${centreName} | Huduma Hub`,
      siteName: DEFAULT_SITE_NAME,
      noindex: false,
      jsonLd: null,
    };
  }

  if (pathname === '/terms') {
    return {
      title: `Terms & Conditions — ${centreName} | Huduma Hub`,
      description: `Rules and service terms for citizens and government officers using Huduma Hub at ${centreName} under the Laws of the Republic of Kenya.`,
      canonicalUrl: toAbsoluteUrl('/terms', '/terms', origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `Terms & Conditions — ${centreName} | Huduma Hub`,
      siteName: DEFAULT_SITE_NAME,
      noindex: false,
      jsonLd: null,
    };
  }

  if (pathname === '/login') {
    return {
      title: `Sign In — ${centreName} | Huduma Hub`,
      description: `Sign in to your citizen or department officer account at ${centreName} on Huduma Hub.`,
      canonicalUrl: toAbsoluteUrl('/login', '/login', origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `Sign In — ${centreName} | Huduma Hub`,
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
          ? `Register Department Desk — ${centreName} | Huduma Hub`
          : `Citizen Registration — ${centreName} | Huduma Hub`,
      description:
        mode === 'department'
          ? `Register an official government department service desk at ${centreName} on Huduma Hub.`
          : `Create your citizen account to message reception and department desks privately at ${centreName}.`,
      canonicalUrl: toAbsoluteUrl('/register', '/register', origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `${centreName} — Huduma Hub Registration`,
      siteName: DEFAULT_SITE_NAME,
      noindex: false,
      jsonLd: null,
    };
  }

  const isPrivateWorkspaceRoute =
    pathname === '/departments' ||
    pathname.startsWith('/channels/') ||
    pathname.startsWith('/chatrooms/') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/settings') ||
    pathname === '/department-settings' ||
    pathname.startsWith('/poster');

  if (isPrivateWorkspaceRoute) {
    return {
      title: `${centreName} — Huduma Hub Workspace`,
      description: `Authenticated citizen service workspace and desk console for ${centreName}.`,
      canonicalUrl: toAbsoluteUrl(pathname, pathname, origin),
      ogType: 'website',
      imageUrl: toAbsoluteUrl(defaultImage, DEFAULT_OG_IMAGE_PATH, origin),
      imageAlt: `${centreName} — Huduma Hub`,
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
    title: `${centreName} — Huduma Hub Citizen Service Directory`,
    description: centreDesc,
    canonicalUrl,
    ogType: 'website',
    imageUrl,
    imageAlt: `${centreName} — Huduma Hub Citizen Service Directory`,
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
