import {useEffect, useId} from 'react';

export interface SeoMeta {
  title: string;
  description: string;
  path?: string;
  canonicalUrl?: string;
  ogType?: 'website' | 'article' | 'profile';
  image?: string | null;
  imageAlt?: string;
  imageWidth?: number;
  imageHeight?: number;
  siteName?: string;
  noindex?: boolean;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>> | null;
}

export interface RouteBrandingHint {
  centerName?: string;
  centerLocation?: string;
  centerDescription?: string;
  serviceHours?: string;
  supportEmail?: string;
  supportPhone?: string;
  logoUrl?: string | null;
  heroImageUrl?: string | null;
}

const DEFAULT_OG_IMAGE_PATH = '/og-image.png';
const DEFAULT_SITE_NAME = 'Huduma Guide';
const DEFAULT_DESCRIPTION =
  'Huduma Centre service directory with required documents checklists, statutory fees, Service Charter turnaround timelines, and optional live desk support.';

const activePageSeoRegistry = new Map<symbol, string>();

export function hasRegisteredPageSeo(pathname: string): boolean {
  for (const registeredPath of activePageSeoRegistry.values()) {
    if (registeredPath === pathname) {
      return true;
    }
  }
  return false;
}

export function truncateSeoText(text: string | null | undefined, maxLen = 160): string {
  const normalized = (text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return DEFAULT_DESCRIPTION;
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

export function resolveSeoUrl(
  pathOrUrl: string | null | undefined,
  fallbackPath = DEFAULT_OG_IMAGE_PATH,
  origin?: string,
): string {
  const baseOrigin =
    origin || (typeof window !== 'undefined' && window.location ? window.location.origin : '');
  const raw = (pathOrUrl || '').trim();

  if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) {
    const cleanFallback = fallbackPath.startsWith('/') ? fallbackPath : `/${fallbackPath}`;
    return baseOrigin ? `${baseOrigin}${cleanFallback}` : cleanFallback;
  }

  if (/^https?:\/\//i.test(raw)) {
    return raw;
  }

  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  return baseOrigin ? `${baseOrigin}${normalized}` : normalized;
}

function upsertMetaTag(attrName: 'name' | 'property', attrValue: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function removeMetaTag(attrName: 'name' | 'property', attrValue: string): void {
  const el = document.head.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`);
  if (el) el.remove();
}

function upsertLinkTag(rel: string, href: string): void {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function upsertJsonLd(jsonLd: SeoMeta['jsonLd']): void {
  const existing = document.getElementById('huduma-jsonld') as HTMLScriptElement | null;
  if (!jsonLd) {
    if (existing) existing.remove();
    return;
  }
  const script = existing || document.createElement('script');
  script.id = 'huduma-jsonld';
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify(jsonLd);
  if (!existing) {
    document.head.appendChild(script);
  }
}

export function applyDocumentSeo(meta: SeoMeta): void {
  if (typeof document === 'undefined') return;

  const siteName = (meta.siteName || DEFAULT_SITE_NAME).trim() || DEFAULT_SITE_NAME;
  const title = (meta.title || siteName).trim();
  const description = truncateSeoText(meta.description, 165);
  const currentPath =
    meta.path || (typeof window !== 'undefined' ? window.location.pathname : '/');
  const canonicalUrl =
    meta.canonicalUrl || resolveSeoUrl(currentPath, currentPath || '/');
  const imageUrl = resolveSeoUrl(meta.image, DEFAULT_OG_IMAGE_PATH);
  const imageAlt = meta.imageAlt || title;
  const robots = meta.noindex ? 'noindex, nofollow' : 'index, follow';

  document.title = title;

  upsertMetaTag('name', 'description', description);
  upsertMetaTag('name', 'robots', robots);
  upsertMetaTag('name', 'apple-mobile-web-app-title', siteName);
  upsertLinkTag('canonical', canonicalUrl);

  upsertMetaTag('property', 'og:type', meta.ogType || 'website');
  upsertMetaTag('property', 'og:locale', 'en_KE');
  upsertMetaTag('property', 'og:site_name', siteName);
  upsertMetaTag('property', 'og:title', title);
  upsertMetaTag('property', 'og:description', description);
  upsertMetaTag('property', 'og:url', canonicalUrl);
  upsertMetaTag('property', 'og:image', imageUrl);
  if (meta.imageWidth && meta.imageHeight) {
    upsertMetaTag('property', 'og:image:width', String(meta.imageWidth));
    upsertMetaTag('property', 'og:image:height', String(meta.imageHeight));
  } else {
    removeMetaTag('property', 'og:image:width');
    removeMetaTag('property', 'og:image:height');
  }
  upsertMetaTag('property', 'og:image:alt', imageAlt);

  upsertMetaTag('name', 'twitter:card', 'summary_large_image');
  upsertMetaTag('name', 'twitter:title', title);
  upsertMetaTag('name', 'twitter:description', description);
  upsertMetaTag('name', 'twitter:image', imageUrl);
  upsertMetaTag('name', 'twitter:image:alt', imageAlt);

  upsertJsonLd(meta.jsonLd ?? null);
}

export function getDefaultRouteSeo(pathname: string, branding?: RouteBrandingHint): SeoMeta {
  const centreName = branding?.centerName?.trim() || 'Huduma Centre';
  const locationSuffix = branding?.centerLocation?.trim()
    ? ` in ${branding.centerLocation.trim()}`
    : '';
  const heroOrLogo = branding?.heroImageUrl || branding?.logoUrl || DEFAULT_OG_IMAGE_PATH;

  if (pathname === '/centre' || pathname === '/') {
    return {
      title: `${centreName} — Service & Requirements Directory | Huduma Guide`,
      description:
        branding?.centerDescription?.trim() ||
        `Browse department service desks, required documents checklists, statutory fees, and Service Charter timelines at ${centreName}${locationSuffix}.`,
      path: pathname === '/' ? '/centre' : pathname,
      image: heroOrLogo,
      imageAlt: `${centreName} — Service & Requirements Directory`,
      siteName: 'Huduma Guide',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'GovernmentOffice',
        name: centreName,
        description:
          branding?.centerDescription?.trim() ||
          `Service directory, document checklists, turnaround timelines, and statutory fees at ${centreName}.`,
        url: resolveSeoUrl('/centre', '/centre'),
        image: resolveSeoUrl(heroOrLogo, DEFAULT_OG_IMAGE_PATH),
        ...(branding?.centerLocation ? {address: branding.centerLocation} : {}),
        ...(branding?.serviceHours ? {openingHours: branding.serviceHours} : {}),
        ...(branding?.supportPhone ? {telephone: branding.supportPhone} : {}),
        ...(branding?.supportEmail ? {email: branding.supportEmail} : {}),
      },
    };
  }

  if (pathname === '/info') {
    return {
      title: 'About Huduma Guide — Service & Requirements Directory',
      description:
        'See how Huduma Guide helps Kenyan citizens check required documents, turnaround times, statutory fees, counter locations, and outreach events before visiting a Huduma Centre.',
      path: '/info',
      image: DEFAULT_OG_IMAGE_PATH,
      imageAlt: 'Huduma Guide — Service & Requirements Directory',
      siteName: 'Huduma Guide',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'Huduma Guide',
        applicationCategory: 'GovernmentService',
        operatingSystem: 'All',
        description: DEFAULT_DESCRIPTION,
        url: resolveSeoUrl('/info', '/info'),
      },
    };
  }

  if (pathname === '/privacy') {
    return {
      title: `Privacy Policy — Huduma Guide (${centreName})`,
      description: `How Huduma Guide at ${centreName} collects, encrypts, and protects citizen data under the Kenya Data Protection Act, 2019.`,
      path: '/privacy',
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/terms') {
    return {
      title: `Terms & Conditions — Huduma Guide (${centreName})`,
      description: `Rules and service terms for citizens and government officers using Huduma Guide at ${centreName} under Kenyan law.`,
      path: '/terms',
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/login') {
    return {
      title: `Sign In — ${centreName} | Huduma Guide`,
      description: `Sign in to your Huduma Guide citizen or department officer account at ${centreName} using your password, quick passcode, or face check.`,
      path: '/login',
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/register') {
    return {
      title: `Create Account — ${centreName} | Huduma Guide`,
      description: `Register as a citizen or request an official agency desk at ${centreName} on Huduma Guide.`,
      path: '/register',
      siteName: 'Huduma Guide',
    };
  }

  if (pathname.startsWith('/departments/')) {
    const slug = pathname.slice('/departments/'.length).split('/')[0] || 'department';
    return {
      title: `${slug.toUpperCase()} Desk — ${centreName} | Huduma Guide`,
      description: `View required documents, turnaround timelines, statutory fees, counter location, and service hours for ${slug} at ${centreName}.`,
      path: pathname,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/departments') {
    return {
      title: `Service Desks Directory — ${centreName} | Huduma Guide`,
      description: `Browse active Huduma Centre department counters and Service Charter requirements at ${centreName}.`,
      path: '/departments',
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/events') {
    return {
      title: `Centre Events & Service Clinics — ${centreName} | Huduma Guide`,
      description: `Browse upcoming mobile service desks, outreach clinics, and citizen announcements at ${centreName} on Huduma Guide.`,
      path: '/events',
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (/^\/events\/[^/]+$/.test(pathname)) {
    return {
      title: `Centre Event — ${centreName} | Huduma Guide`,
      description: `View event schedule, venue, required documents, and RSVP availability at ${centreName} on Huduma Guide.`,
      path: pathname,
      ogType: 'website',
      noindex: false,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname.startsWith('/channels/') && pathname.endsWith('/rules')) {
    const slug = pathname.slice('/channels/'.length, -'/rules'.length);
    return {
      title: `Edit Chatroom (#${slug || 'general'}) — ${centreName} | Huduma Guide`,
      description: `Manage room visibility, description, and service rules for #${slug || 'general'}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/dm' || pathname.startsWith('/dm/')) {
    return {
      title: `Direct Messages — ${centreName} | Huduma Guide`,
      description: `Private 1-on-1 direct messaging workspace at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname.startsWith('/channels/')) {
    const slug = pathname.slice('/channels/'.length).split('/')[0] || 'general';
    return {
      title: `#${slug} — ${centreName} | Huduma Guide`,
      description: `Live citizen support and service desk workspace at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname.startsWith('/chatrooms/') && pathname.endsWith('/members')) {
    return {
      title: `Chatroom Members — ${centreName} | Huduma Guide`,
      description: `Manage members and access permissions for this centre chatroom at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/messages') {
    return {
      title: `Messages & Moderation — ${centreName} Admin | Huduma Guide`,
      description: `Review and moderate live citizen inquiries and lobby communications at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/departments/new') {
    return {
      title: `Add Service Desk — ${centreName} Admin | Huduma Guide`,
      description: `Create a new Huduma Centre service desk and assign a lead department officer at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/departments') {
    return {
      title: `Service Desks — ${centreName} Admin | Huduma Guide`,
      description: `Approve, manage, and monitor Huduma Centre department service desks at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/chatrooms/new') {
    return {
      title: `Create Chatroom — ${centreName} Admin | Huduma Guide`,
      description: `Create a public or private centre chatroom at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/chatrooms') {
    return {
      title: `Manage Chatrooms — ${centreName} Admin | Huduma Guide`,
      description: `Administer public and private centre chatrooms at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/events/new') {
    return {
      title: `Create Event — ${centreName} Admin | Huduma Guide`,
      description: `Create and publish a new Huduma Centre event or outreach clinic at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (/^\/admin\/events\/[^/]+\/rsvps$/.test(pathname)) {
    return {
      title: `Event RSVPs & Invites — ${centreName} Admin | Huduma Guide`,
      description: `Manage event attendees, direct invitations, and RSVPs at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/events') {
    return {
      title: `Manage Events — ${centreName} Admin | Huduma Guide`,
      description: `Publish and schedule Huduma Centre events and outreach clinics at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/broadcasts/new') {
    return {
      title: `New Announcement — ${centreName} Admin | Huduma Guide`,
      description: `Send a centre-wide announcement to push subscribers and email recipients at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/broadcasts') {
    return {
      title: `Broadcasts & Email Log — ${centreName} Admin | Huduma Guide`,
      description: `Send official centre-wide broadcasts and inspect email delivery logs at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/posters') {
    return {
      title: `QR Posters — ${centreName} Admin | Huduma Guide`,
      description: `Preview and print QR check-in posters for ${centreName} entrance and department desks.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/users/new') {
    return {
      title: `Create Account — ${centreName} Admin | Huduma Guide`,
      description: `Provision a new citizen, department officer, or manager account at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/users') {
    return {
      title: `Users Directory — ${centreName} Admin | Huduma Guide`,
      description: `Search, manage roles, and administer user accounts at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname.startsWith('/admin/users/')) {
    return {
      title: `Edit User Account — ${centreName} Admin | Huduma Guide`,
      description: `Review user account verification, permissions, and status at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/verifications') {
    return {
      title: `Verifications & Compliance Queues — ${centreName} Admin | Huduma Guide`,
      description: `Review National ID verifications, phone changes, data exports, and desk access grants at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/audit-log') {
    return {
      title: `Compliance Audit Trail — ${centreName} Admin | Huduma Guide`,
      description: `Inspect tamper-evident security, consent, and data access logs at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/settings/delivery') {
    return {
      title: `Email & Alerts Settings — ${centreName} Admin | Huduma Guide`,
      description: `Configure SMTP email transport and browser push alerts for ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/settings/privacy') {
    return {
      title: `Biometrics & DPA Settings — ${centreName} Admin | Huduma Guide`,
      description: `Configure face verification policy and Kenya DPA compliance details for ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/settings') {
    return {
      title: `Centre & Appearance Settings — ${centreName} Admin | Huduma Guide`,
      description: `Configure centre profile, emblem, theme policy, and sign-up rules for ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/admin/settings/database') {
    return {
      title: `Database & Backups — ${centreName} Admin | Huduma Guide`,
      description: `Manage database backups, automated 24-hour snapshots, and storage health for ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname.startsWith('/admin/sponsors')) {
    return {
      title: `Partners & Campaigns — ${centreName} Admin | Huduma Guide`,
      description: `Manage Huduma Centre local partners, scheduled campaigns, and analytics at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/partners' || pathname.startsWith('/partners/')) {
    return {
      title: `Centre Partner — ${centreName} | Huduma Guide`,
      description: `View local Huduma Centre partner information, hours, and active community offers at ${centreName}.`,
      path: pathname,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/partner') {
    return {
      title: `Partner Portal — ${centreName} | Huduma Guide`,
      description: `View partner campaign performance and engagement metrics at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname.startsWith('/admin')) {
    return {
      title: `Admin Console — ${centreName} | Huduma Guide`,
      description: `Centre administration console for departments, users, events, and configuration at ${centreName}.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/settings/national-id') {
    return {
      title: `National ID Verification — Settings | Huduma Guide`,
      description: `Verify your Kenyan National ID, Alien ID, or Refugee ID for trusted citizen service access.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/settings/delete-account') {
    return {
      title: `Delete Account — Settings | Huduma Guide`,
      description: `Permanently delete your Huduma Guide account and personal records.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/settings') {
    return {
      title: `Account Settings — Huduma Guide`,
      description: `Manage your Huduma Guide profile, privacy grants, security passcode, face verification, and push notifications.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname === '/department-settings') {
    return {
      title: `Department Desk Settings — ${centreName} | Huduma Guide`,
      description: `Update your department counter hours, services offered, visibility, and rules.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  if (pathname.startsWith('/poster')) {
    return {
      title: `QR Poster Studio — ${centreName} | Huduma Guide`,
      description: `Design and print A4 QR code check-in posters for ${centreName} reception and department counters.`,
      path: pathname,
      noindex: true,
      siteName: 'Huduma Guide',
    };
  }

  return {
    title: `${centreName} — Huduma Guide`,
    description: DEFAULT_DESCRIPTION,
    path: pathname,
    siteName: 'Huduma Guide',
  };
}

export interface EventSeoInput {
  id: number;
  title: string;
  summary?: string | null;
  category?: string | null;
  location?: string | null;
  eventDate: string;
  startTime?: string | null;
  endTime?: string | null;
  isAllDay?: boolean;
  requirements?: string | null;
  coverImageUrl?: string | null;
  capacity?: number | null;
  rsvpCount?: number;
  isPublished?: boolean;
  isCancelled?: boolean;
}

function formatClientIsoTime(rawTime: string | null | undefined): string {
  const clean = (rawTime || '').trim();
  if (!clean) return '';
  if (/^\d{2}:\d{2}$/.test(clean)) return `${clean}:00`;
  if (/^\d{2}:\d{2}:\d{2}$/.test(clean)) return clean;
  return '';
}

function formatClientReadableDate(eventDate: string): string {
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

function truncateSeoAtWord(text: string, maxLen = 160): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  const sliced = normalized.slice(0, Math.max(0, maxLen - 1)).trimEnd();
  const lastSpace = sliced.lastIndexOf(' ');
  const clean = lastSpace > Math.floor(maxLen * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${clean.trimEnd()}…`;
}

export function buildEventDetailSeoMeta(params: {
  ev: EventSeoInput | null;
  eventId: string | number;
  centreName: string;
  branding?: RouteBrandingHint;
  isLoading: boolean;
}): SeoMeta {
  const {ev, eventId, centreName, branding, isLoading} = params;
  const usesDefaultOgBanner = !branding?.heroImageUrl && !branding?.logoUrl;

  if (!ev) {
    const rawFallbackImg =
      branding?.heroImageUrl || branding?.logoUrl || DEFAULT_OG_IMAGE_PATH;
    return {
      title: `Centre Event — ${centreName} | Huduma Guide`,
      description: `View event schedule, venue, required documents, and RSVP availability at ${centreName} on Huduma Guide.`,
      path: `/events/${eventId}`,
      canonicalUrl: resolveSeoUrl(`/events/${eventId}`, '/events'),
      ogType: 'website',
      image: rawFallbackImg,
      ...(usesDefaultOgBanner ? {imageWidth: 1200, imageHeight: 630} : {}),
      imageAlt: `${centreName} Event`,
      noindex: !isLoading,
      siteName: DEFAULT_SITE_NAME,
      jsonLd: null,
    };
  }

  const cleanTitle = ev.title.trim() || 'Centre Event';
  const withCentre = `${cleanTitle} — ${centreName}`;
  const title =
    withCentre.length <= 60
      ? withCentre
      : truncateSeoAtWord(`${cleanTitle} | ${DEFAULT_SITE_NAME}`, 60);

  const venueName = ev.location?.trim() || centreName;
  const dateStr = formatClientReadableDate(ev.eventDate);
  const timeStr = ev.isAllDay
    ? 'All day'
    : ev.startTime
      ? `${ev.startTime}${ev.endTime ? `–${ev.endTime}` : ''}`
      : '';
  const whenWhere = `${dateStr}${timeStr ? ` (${timeStr})` : ''} at ${venueName}`;
  const summary = (ev.summary || '').replace(/\s+/g, ' ').trim();
  const req = (ev.requirements || '').replace(/\s+/g, ' ').trim();

  let description: string;
  if (summary) {
    const base = `${summary.replace(/[.!?]+$/, '')}. ${whenWhere}.`;
    if (base.length >= 120) {
      description = truncateSeoAtWord(base, 160);
    } else {
      const withReq = req ? `${base} Bring: ${req}.` : base;
      description =
        withReq.length >= 120
          ? truncateSeoAtWord(withReq, 160)
          : truncateSeoAtWord(`${withReq} View details and RSVP on Huduma Guide.`, 160);
    }
  } else {
    description = truncateSeoAtWord(
      `${ev.category || 'Centre Event'} on ${whenWhere}.${req ? ` Bring: ${req}.` : ''} View event schedule and RSVP on Huduma Guide.`,
      160,
    );
  }

  const canonicalUrl = resolveSeoUrl(`/events/${ev.id}`, '/events');
  const rawImage =
    ev.coverImageUrl || branding?.heroImageUrl || branding?.logoUrl || DEFAULT_OG_IMAGE_PATH;
  const imageUrl = resolveSeoUrl(rawImage, DEFAULT_OG_IMAGE_PATH);
  const isDefaultBanner = !ev.coverImageUrl && usesDefaultOgBanner;

  const startIso = !ev.isAllDay ? formatClientIsoTime(ev.startTime) : '';
  const endIso = !ev.isAllDay ? formatClientIsoTime(ev.endTime) : '';
  const startDate = startIso ? `${ev.eventDate}T${startIso}+03:00` : ev.eventDate;
  const endDate = endIso ? `${ev.eventDate}T${endIso}+03:00` : undefined;
  const isFull = Boolean(
    typeof ev.capacity === 'number' &&
      ev.capacity > 0 &&
      (ev.rsvpCount ?? 0) >= ev.capacity,
  );

  return {
    title,
    description,
    path: `/events/${ev.id}`,
    canonicalUrl,
    ogType: 'website',
    image: rawImage,
    ...(isDefaultBanner ? {imageWidth: 1200, imageHeight: 630} : {}),
    imageAlt: `${ev.title} — ${centreName}`,
    noindex: ev.isPublished === false,
    siteName: DEFAULT_SITE_NAME,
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
          ...(branding?.centerLocation?.trim()
            ? {address: branding.centerLocation.trim()}
            : {}),
        },
        organizer: {
          '@type': 'GovernmentOrganization',
          name: centreName,
          ...(branding?.supportEmail?.trim() ? {email: branding.supportEmail.trim()} : {}),
          ...(branding?.supportPhone?.trim() ? {telephone: branding.supportPhone.trim()} : {}),
        },
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'KES',
          availability:
            ev.isCancelled || isFull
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
            item: resolveSeoUrl('/centre', '/centre'),
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Centre Events',
            item: resolveSeoUrl('/events', '/events'),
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
}

export function hasMatchingServerEventSeo(eventId: string | number): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const script = document.getElementById('huduma-jsonld');
    if (!script?.textContent) return false;
    const parsed = JSON.parse(script.textContent) as unknown;
    const nodes = Array.isArray(parsed) ? parsed : [parsed];
    return nodes.some((node) => {
      if (!node || typeof node !== 'object') return false;
      const obj = node as Record<string, unknown>;
      return (
        obj['@type'] === 'Event' &&
        typeof obj.url === 'string' &&
        obj.url.endsWith(`/events/${eventId}`)
      );
    });
  } catch {
    return false;
  }
}

export function useDocumentSeo(meta: SeoMeta | null | undefined, registeredPath?: string): void {
  const ownerId = useId();
  const serialized = meta ? JSON.stringify(meta) : '';

  useEffect(() => {
    const token = Symbol(ownerId);
    const pathKey =
      registeredPath ||
      meta?.path ||
      (typeof window !== 'undefined' ? window.location.pathname : '/');
    if (meta) {
      activePageSeoRegistry.set(token, pathKey);
      applyDocumentSeo(meta);
    }
    return () => {
      activePageSeoRegistry.delete(token);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized, ownerId, registeredPath]);
}
