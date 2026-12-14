import {useQueryClient} from '@tanstack/react-query';
import {useRouter, useRouterState} from '@tanstack/react-router';
import {useCallback, useMemo} from 'react';
import type {CachedChannel} from './offlineDb.ts';

const STORAGE_KEY = 'huduma-nav-history';
const LAST_HREF_KEY = 'huduma-nav-last-href';
const ADMIN_RETURN_KEY = 'huduma-admin-return-href';
const MAX_HISTORY = 30;

let memoryHistory: string[] = [];
let memoryLastHref: string | null = null;
let memoryAdminReturnHref: string | null = null;

function normalizePathname(href: string): string {
  const idx = href.search(/[?#]/);
  const raw = idx === -1 ? href : href.slice(0, idx) || '/';
  return raw.length > 1 ? raw.replace(/\/+$/, '') : raw;
}

function readStack(): string[] {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return memoryHistory;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const clean = parsed.filter((item): item is string => typeof item === 'string' && item.startsWith('/'));
      memoryHistory = clean;
      return clean;
    }
  } catch {
    // Ignore storage access errors
  }
  return memoryHistory;
}

function writeStack(next: string[]): void {
  const trimmed = next.slice(-MAX_HISTORY);
  memoryHistory = trimmed;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage access errors
  }
}

function readLastHref(): string | null {
  if (memoryLastHref) return memoryLastHref;
  try {
    const raw = window.sessionStorage.getItem(LAST_HREF_KEY);
    if (raw && raw.startsWith('/')) {
      memoryLastHref = raw;
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return memoryLastHref;
}

function writeLastHref(href: string | null): void {
  memoryLastHref = href;
  try {
    if (href) {
      window.sessionStorage.setItem(LAST_HREF_KEY, href);
    } else {
      window.sessionStorage.removeItem(LAST_HREF_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

function readAdminReturnHref(): string | null {
  try {
    const raw = window.sessionStorage.getItem(ADMIN_RETURN_KEY);
    if (raw && raw.startsWith('/')) {
      memoryAdminReturnHref = raw;
      return raw;
    }
    if (raw === null) {
      memoryAdminReturnHref = null;
      return null;
    }
  } catch {
    // Ignore storage access errors
  }
  return memoryAdminReturnHref;
}

function writeAdminReturnHref(href: string | null): void {
  memoryAdminReturnHref = href;
  try {
    if (href) {
      window.sessionStorage.setItem(ADMIN_RETURN_KEY, href);
    } else {
      window.sessionStorage.removeItem(ADMIN_RETURN_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

const ADMIN_ORIGIN_BOUNDARIES = new Set(['/', '/login', '/register']);

export function isProtectedPathname(pathname: string): boolean {
  return (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/settings') ||
    pathname === '/department-settings' ||
    pathname === '/events' ||
    pathname.startsWith('/events/') ||
    pathname === '/departments' ||
    pathname.startsWith('/chatrooms') ||
    pathname.startsWith('/channels') ||
    pathname.startsWith('/poster')
  );
}

export function recordVisitedRoute(href: string): void {
  if (!href || !href.startsWith('/')) return;
  const pathname = normalizePathname(href);
  if (pathname === '/') return;
  if (pathname === '/events' && /[?&]event=/.test(href)) return;

  const prevHref = readLastHref();
  if (prevHref !== href) {
    const prevPath = prevHref ? normalizePathname(prevHref) : null;
    if (pathname === '/admin') {
      writeAdminReturnHref(null);
    } else if (pathname.startsWith('/admin/')) {
      if (prevPath === '/admin') {
        writeAdminReturnHref(null);
      } else if (prevHref && prevPath && !prevPath.startsWith('/admin') && !ADMIN_ORIGIN_BOUNDARIES.has(prevPath)) {
        writeAdminReturnHref(prevHref);
      }
    } else {
      writeAdminReturnHref(null);
    }
    writeLastHref(href);
  }

  const stack = [...readStack()];
  if (stack[stack.length - 1] === href) return;
  if (stack.length >= 2 && stack[stack.length - 2] === href) {
    stack.pop();
    writeStack(stack);
    return;
  }
  stack.push(href);
  writeStack(stack);
}

function popStackTo(targetHref: string): void {
  const stack = [...readStack()];
  const idx = stack.lastIndexOf(targetHref);
  if (idx >= 0) {
    writeStack(stack.slice(0, idx + 1));
  }
}

/**
 * Returns the previous non-`/admin` href an `/admin/...` subpage was opened
 * from, or `null` when on `/admin` Overview or entered via `/admin` (so the
 * full admin console sidebar & navbar stay visible).
 */
export function findAdminWorkplaceOrigin(currentHref: string): string | null {
  const currentPath = normalizePathname(currentHref);
  if (currentPath === '/admin') return null;
  return readAdminReturnHref();
}

function titleFromSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function describeRouteLabel(
  href: string,
  options?: {centreName?: string; channels?: CachedChannel[]},
): string {
  const pathname = normalizePathname(href);
  if (pathname === '/admin') return 'Admin Overview';
  if (pathname === '/admin/messages') return 'Messages & Moderation';
  if (pathname === '/admin/departments') return 'Service Desks';
  if (pathname === '/admin/departments/new') return 'Add Service Desk';
  if (pathname === '/admin/chatrooms') return 'Centre Chatrooms';
  if (pathname === '/admin/chatrooms/new') return 'Create Chatroom';
  if (pathname === '/admin/events') return 'Centre Events';
  if (pathname === '/admin/events/new') return 'Create Event';
  if (/^\/admin\/events\/[^/]+\/rsvps$/.test(pathname)) return 'Event RSVPs & Invites';
  if (pathname === '/admin/broadcasts') return 'Broadcasts & Email Log';
  if (pathname === '/admin/broadcasts/new') return 'New Announcement';
  if (pathname === '/admin/posters') return 'QR Posters';
  if (pathname === '/admin/users') return 'Users Directory';
  if (pathname === '/admin/users/new') return 'Create Account';
  if (/^\/admin\/users\/[^/]+\/edit$/.test(pathname)) return 'Edit Account';
  if (pathname === '/admin/verifications') return 'Verifications & Requests';
  if (pathname === '/admin/audit-log') return 'Compliance Audit Trail';
  if (pathname === '/admin/settings') return 'Centre & Appearance Settings';
  if (pathname === '/admin/settings/delivery') return 'Email & Alert Settings';
  if (pathname === '/admin/settings/privacy') return 'Biometrics & DPA Settings';
  if (pathname === '/settings') return 'Settings';
  if (pathname === '/settings/national-id') return 'National ID Verification';
  if (pathname === '/settings/delete-account') return 'Delete Account';
  if (pathname === '/department-settings') return 'Desk Settings';
  if (pathname === '/events') return 'Centre Events';
  if (/^\/events\/[^/]+$/.test(pathname)) return 'Event Details';
  if (pathname === '/departments') return 'Service Departments';
  if (/^\/chatrooms\/[^/]+\/members$/.test(pathname)) return 'Room Members';
  if (pathname === '/poster/edit') return 'Edit Poster';
  if (pathname === '/poster') return 'Poster';
  if (pathname === '/info') return 'About System';
  if (pathname === '/centre') return options?.centreName || 'Huduma Centre';
  if (pathname === '/login') return 'Sign In';
  if (pathname === '/register') return 'Registration';
  if (pathname === '/privacy') return 'Privacy Policy';
  if (pathname === '/terms') return 'Terms of Service';

  const rulesMatch = /^\/channels\/([^/]+)\/rules$/.exec(pathname);
  if (rulesMatch) {
    const slug = decodeURIComponent(rulesMatch[1]);
    if (slug === 'general') return '#general Rules';
    const ch = options?.channels?.find((c) => c.slug === slug);
    return `${ch?.name || titleFromSlug(slug)} Rules`;
  }

  const channelMatch = /^\/channels\/([^/]+)$/.exec(pathname);
  if (channelMatch) {
    const slug = decodeURIComponent(channelMatch[1]);
    if (slug === 'general') return '#general';
    const ch = options?.channels?.find((c) => c.slug === slug);
    return ch?.name || titleFromSlug(slug);
  }

  const deptMatch = /^\/departments\/([^/]+)$/.exec(pathname);
  if (deptMatch) {
    const slug = decodeURIComponent(deptMatch[1]);
    const ch = options?.channels?.find((c) => c.slug === slug);
    return ch?.name || titleFromSlug(slug);
  }

  return 'previous page';
}

export function useGoBack(
  fallbackHref: string,
  fallbackLabel: string,
  options?: {
    isAuthenticated?: boolean;
    centreName?: string;
    ignorePathnames?: string[];
    overrideHref?: string | null;
  },
) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const currentHref = useRouterState({select: (s) => s.location.href});
  const currentPathname = normalizePathname(currentHref);

  const cachedChannels = useMemo(() => {
    const entries = queryClient.getQueriesData<{channels?: CachedChannel[]}>({
      queryKey: ['channels'],
    });
    for (const [, value] of entries) {
      if (value?.channels?.length) return value.channels;
    }
    return undefined;
  }, [queryClient]);

  const previousHref = useMemo(() => {
    const stack = readStack();
    const ignoreSet = new Set(options?.ignorePathnames || []);
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      const candidate = stack[i];
      const candidatePath = normalizePathname(candidate);
      if (candidatePath === '/' || candidatePath === currentPathname) continue;
      if (ignoreSet.has(candidatePath)) continue;
      if (!options?.isAuthenticated && isProtectedPathname(candidatePath)) continue;
      return candidate;
    }
    return null;
  }, [currentPathname, options?.isAuthenticated, options?.ignorePathnames]);

  const resolvedPrevHref = options?.overrideHref ?? previousHref;
  const targetHref = resolvedPrevHref || fallbackHref;
  const label = resolvedPrevHref
    ? `Back to ${describeRouteLabel(resolvedPrevHref, {
        centreName: options?.centreName,
        channels: cachedChannels,
      })}`
    : `Back to ${fallbackLabel}`;

  const goBack = useCallback(() => {
    if (resolvedPrevHref) {
      popStackTo(resolvedPrevHref);
    }
    void router.navigate({href: targetHref});
  }, [resolvedPrevHref, router, targetHref]);

  return {
    targetHref,
    hasPrevious: Boolean(resolvedPrevHref),
    label,
    goBack,
  };
}
