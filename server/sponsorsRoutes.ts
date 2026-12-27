import {and, asc, desc, eq, inArray, sql} from 'drizzle-orm';
import type {Express, Request, RequestHandler, Response} from 'express';
import {
  adDailyStats,
  centreEvents,
  departments,
  eventSponsors,
  sponsorAdCampaigns,
  sponsorManagers,
  sponsors,
  users,
  type AdDaypart,
  type AdPlacement,
  type RoomType,
  type SponsorCategory,
  type SponsorTier,
} from '../src/db/schema.ts';
import type {AppDatabase} from '../src/db/index.ts';
import {hasAdminRight} from '../src/lib/permissions.ts';
import type {AuthenticatedRequest} from './auth.ts';
import {
  AD_AUDIENCE_LABELS,
  AD_DAYPARTS,
  AD_EVENT_CATEGORIES,
  AD_PLACEMENTS,
  DAYPART_WINDOWS,
  KENYAN_HOLIDAY_CATALOG,
  MOMENT_LABELS,
  SPONSOR_CATEGORIES,
  SPONSOR_TIERS,
  TIER_SCORE_BOOST,
  evaluateCampaignEligibility,
  formatMinutesToHHMM,
  getCampaignWindowMeta,
  getEatClockContext,
  getUpcomingKenyanHolidays,
  normalizeAdDateMode,
  normalizeAdEventMode,
  normalizeHexAccent,
  normalizeSafeUrl,
  parseAudienceSegmentsJson,
  parseChannelSlugsJson,
  parseCountiesJson,
  parseDaysOfWeekJson,
  parseEventCategoriesJson,
  parseEventIdsJson,
  parseHHMMToMinutes,
  parseHolidayKeysJson,
  parseMomentKeysJson,
  parseRoomTypesJson,
  parseSpecificDatesJson,
  sanitizeSlug,
  selectBestAdCandidate,
  type ActiveEventContext,
  type AdAudienceContext,
} from './adsEngine.ts';
import {addDaysToIsoDate, diffDaysIsoDate} from './kenyanCalendar.ts';
import {createRateLimiter} from './rate-limit.ts';
import {sendPushToUsers} from './notifications.ts';
import {broadcastPartnerManagerUpdated} from './ws.ts';

interface MulterUploadedFile {
  filename: string;
}

interface OptionalViewerLike {
  role?: string;
  nationalIdStatus?: string;
  location?: string | null;
}

interface RegisterSponsorRoutesDeps {
  app: Express;
  db: AppDatabase;
  requireAuth: RequestHandler;
  requireRight: (key: 'canManageSettings') => RequestHandler;
  readOptionalAuthUser: (req: Request) => Promise<OptionalViewerLike | null>;
  logoUpload: {
    fields: (fields: Array<{name: string; maxCount?: number}>) => RequestHandler;
  };
  deleteOldLogoFile: (url?: string | null) => unknown;
  recordComplianceAudit: (args: {
    req: Request;
    actorUserId?: number | null;
    targetUserId?: number | null;
    category: 'governance' | 'security' | 'consent' | 'identity_access' | 'data_export' | 'erasure';
    action: string;
    summary: string;
  }) => Promise<void>;
  validateCleanFields: (fields: Array<{label: string; value: string}>) => {
    allowed: boolean;
    reason?: string | null;
  };
}

function parseBooleanInput(raw: unknown, fallback: boolean): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const v = raw.trim().toLowerCase();
    if (v === 'true' || v === '1' || v === 'yes' || v === 'on') return true;
    if (v === 'false' || v === '0' || v === 'no' || v === 'off') return false;
  }
  return fallback;
}

function parseOptionalDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

function normalizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 160);
  if (!trimmed) return '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : '';
}

function normalizeSponsorCategory(raw: unknown): SponsorCategory {
  const value = String(raw || '').trim() as SponsorCategory;
  return SPONSOR_CATEGORIES.includes(value) ? value : 'Other';
}

function normalizeSponsorTier(raw: unknown): SponsorTier {
  const value = String(raw || '').trim().toLowerCase() as SponsorTier;
  return SPONSOR_TIERS.includes(value) ? value : 'community';
}

function normalizeAdPlacement(raw: unknown): AdPlacement {
  const value = String(raw || '').trim().toLowerCase() as AdPlacement;
  return AD_PLACEMENTS.includes(value) ? value : 'banner';
}

function normalizeAdDaypart(raw: unknown): AdDaypart {
  const value = String(raw || '').trim().toLowerCase() as AdDaypart;
  return AD_DAYPARTS.includes(value) ? value : 'all_day';
}

function getUploadedFieldFile(req: Request, fieldName: string): MulterUploadedFile | undefined {
  const files = (req as Request & {files?: Record<string, MulterUploadedFile[]>}).files;
  return files?.[fieldName]?.[0];
}

function serializePublicSponsor(row: typeof sponsors.$inferSelect) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    category: row.category,
    tier: row.tier,
    logoUrl: row.logoUrl || null,
    bannerImageUrl: row.bannerImageUrl || null,
    websiteUrl: normalizeSafeUrl(row.websiteUrl),
    contactPhone: row.contactPhone,
    contactEmail: row.contactEmail,
    location: row.location,
    county: row.county,
    accentColor: row.accentColor || '#059669',
    showOnCentrePage: Boolean(row.showOnCentrePage),
    isActive: Boolean(row.isActive),
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function serializeCampaign(row: typeof sponsorAdCampaigns.$inferSelect) {
  const windowMeta = getCampaignWindowMeta(row);
  return {
    id: row.id,
    sponsorId: row.sponsorId,
    title: row.title,
    headline: row.headline,
    body: row.body,
    ctaLabel: row.ctaLabel,
    targetUrl: normalizeSafeUrl(row.targetUrl),
    imageUrl: row.imageUrl || null,
    placement: row.placement,
    daypart: row.daypart,
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    startTime: row.daypart === 'custom' ? formatMinutesToHHMM(row.startMinute ?? 0) : null,
    endTime: row.daypart === 'custom' ? formatMinutesToHHMM(row.endMinute ?? 0) : null,
    windowLabel: windowMeta.label,
    windowBadge: windowMeta.badge,
    daysOfWeek: parseDaysOfWeekJson(row.daysOfWeek),
    targetChannelSlugs: parseChannelSlugsJson(row.targetChannelSlugs),
    priority: row.priority,
    startDate: row.startDate || null,
    endDate: row.endDate || null,
    dateMode: normalizeAdDateMode(row.dateMode),
    targetHolidayKeys: parseHolidayKeysJson(row.targetHolidayKeys),
    targetMoments: parseMomentKeysJson(row.targetMoments),
    includeHolidayEve: Boolean(row.includeHolidayEve),
    specificDates: parseSpecificDatesJson(row.specificDates),
    targetAudiences: parseAudienceSegmentsJson(row.targetAudiences),
    targetCounties: parseCountiesJson(row.targetCounties),
    targetRoomTypes: parseRoomTypesJson(row.targetRoomTypes),
    targetEventMode: normalizeAdEventMode(row.targetEventMode),
    targetEventIds: parseEventIdsJson(row.targetEventIds),
    targetEventCategories: parseEventCategoriesJson(row.targetEventCategories),
    boostWhenEventPartner:
      row.boostWhenEventPartner === undefined || row.boostWhenEventPartner === null
        ? true
        : Boolean(row.boostWhenEventPartner),
    rotationWeight: Math.max(1, Math.min(10, Math.trunc(Number(row.rotationWeight) || 1))),
    dailyImpressionCap:
      typeof row.dailyImpressionCap === 'number' && row.dailyImpressionCap > 0
        ? row.dailyImpressionCap
        : null,
    contextNote: (row.contextNote || '').trim(),
    isActive: Boolean(row.isActive),
    impressions: row.impressions,
    clicks: row.clicks,
    ctr: row.impressions > 0 ? Math.round((row.clicks / row.impressions) * 1000) / 10 : 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function parseOptionalPositiveInt(raw: unknown, max: number): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Math.trunc(Number(raw));
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.min(max, num);
}

function detectDeviceFromRequest(req: Request): 'mobile' | 'desktop' | 'unknown' {
  const explicit = String(req.query.device || '').trim().toLowerCase();
  if (explicit === 'mobile' || explicit === 'desktop') return explicit;
  const ua = String(req.headers['user-agent'] || '');
  if (!ua) return 'unknown';
  return /Mobi|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)
    ? 'mobile'
    : 'desktop';
}

function buildAudienceContext(req: Request, viewer: OptionalViewerLike | null): AdAudienceContext {
  const device = detectDeviceFromRequest(req);
  if (!viewer) {
    return {
      isAuthenticated: false,
      role: 'guest',
      isVerifiedId: false,
      countyHint: '',
      device,
    };
  }
  const role: AdAudienceContext['role'] =
    viewer.role === 'admin' || viewer.role === 'manager' ? 'staff' : 'citizen';
  return {
    isAuthenticated: true,
    role,
    isVerifiedId: viewer.nationalIdStatus === 'verified',
    countyHint: String(viewer.location || '').trim().slice(0, 120),
    device,
  };
}

async function loadActiveEventsContext(
  db: AppDatabase,
  refDate: string,
  simulatedEventId?: number | null,
): Promise<ActiveEventContext[]> {
  const maxDate = addDaysToIsoDate(refDate, 7);
  const eventRows = await db
    .select({
      id: centreEvents.id,
      title: centreEvents.title,
      category: centreEvents.category,
      eventDate: centreEvents.eventDate,
      isPublished: centreEvents.isPublished,
      isCancelled: centreEvents.isCancelled,
    })
    .from(centreEvents)
    .where(and(eq(centreEvents.isPublished, true), eq(centreEvents.isCancelled, false)));

  const relevant = eventRows.filter((ev) => {
    if (simulatedEventId && ev.id === simulatedEventId) return true;
    return ev.eventDate >= refDate && ev.eventDate <= maxDate;
  });

  if (relevant.length === 0) return [];
  const relevantIds = relevant.map((ev) => ev.id);
  const linkRows = await db
    .select({eventId: eventSponsors.eventId, sponsorId: eventSponsors.sponsorId})
    .from(eventSponsors)
    .where(inArray(eventSponsors.eventId, relevantIds));

  const sponsorMap = new Map<number, number[]>();
  for (const link of linkRows) {
    const arr = sponsorMap.get(link.eventId) || [];
    arr.push(link.sponsorId);
    sponsorMap.set(link.eventId, arr);
  }

  return relevant
    .map((ev) => ({
      id: ev.id,
      title: ev.title,
      category: ev.category,
      eventDate: ev.eventDate,
      daysUntil:
        simulatedEventId && ev.id === simulatedEventId ? 0 : Math.max(0, diffDaysIsoDate(refDate, ev.eventDate)),
      sponsorIds: sponsorMap.get(ev.id) || [],
    }))
    .sort((a, b) => a.daysUntil - b.daysUntil);
}

async function loadTodayImpressionsMap(
  db: AppDatabase,
  statDate: string,
): Promise<Map<number, number>> {
  const rows = await db
    .select({
      campaignId: adDailyStats.campaignId,
      impressions: adDailyStats.impressions,
    })
    .from(adDailyStats)
    .where(eq(adDailyStats.statDate, statDate));
  return new Map(rows.map((r) => [r.campaignId, r.impressions || 0]));
}

async function ensureUniqueSponsorSlug(
  db: AppDatabase,
  preferred: string,
  excludeId?: number,
): Promise<string> {
  const base = sanitizeSlug(preferred) || 'huduma-partner';
  let candidate = base;
  for (let i = 0; i < 20; i++) {
    const existing = (
      await db
        .select({id: sponsors.id})
        .from(sponsors)
        .where(eq(sponsors.slug, candidate))
        .limit(1)
    )[0];
    if (!existing || (excludeId !== undefined && existing.id === excludeId)) {
      return candidate;
    }
    candidate = `${base}-${i + 2}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

async function bumpCampaignDailyStat(
  db: AppDatabase,
  campaignId: number,
  field: 'impressions' | 'clicks',
): Promise<void> {
  const clock = getEatClockContext();
  if (field === 'impressions') {
    await db
      .update(sponsorAdCampaigns)
      .set({impressions: sql`${sponsorAdCampaigns.impressions} + 1`})
      .where(eq(sponsorAdCampaigns.id, campaignId));
    await db
      .insert(adDailyStats)
      .values({campaignId, statDate: clock.date, impressions: 1, clicks: 0})
      .onConflictDoUpdate({
        target: [adDailyStats.campaignId, adDailyStats.statDate],
        set: {impressions: sql`${adDailyStats.impressions} + 1`},
      });
  } else {
    await db
      .update(sponsorAdCampaigns)
      .set({clicks: sql`${sponsorAdCampaigns.clicks} + 1`})
      .where(eq(sponsorAdCampaigns.id, campaignId));
    await db
      .insert(adDailyStats)
      .values({campaignId, statDate: clock.date, impressions: 0, clicks: 1})
      .onConflictDoUpdate({
        target: [adDailyStats.campaignId, adDailyStats.statDate],
        set: {clicks: sql`${adDailyStats.clicks} + 1`},
      });
  }
}

export function registerSponsorRoutes({
  app,
  db,
  requireAuth,
  requireRight,
  readOptionalAuthUser,
  logoUpload,
  deleteOldLogoFile,
  recordComplianceAudit,
  validateCleanFields,
}: RegisterSponsorRoutesDeps): void {
  const adTrackLimiter = createRateLimiter({
    keyPrefix: 'ad-track',
    windowMs: 60_000,
    max: 60,
    message: 'Too many ad tracking requests. Please slow down.',
  });

  const adServeLimiter = createRateLimiter({
    keyPrefix: 'ad-serve',
    windowMs: 60_000,
    max: 90,
    message: 'Too many ad requests. Please slow down.',
  });

  // =========================================================================
  // Public Partners / Sponsors Endpoints
  // =========================================================================

  app.get('/api/public/partners', async (_req: Request, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(sponsors)
        .where(and(eq(sponsors.isActive, true), eq(sponsors.showOnCentrePage, true)))
        .orderBy(asc(sponsors.sortOrder), asc(sponsors.name));

      const sorted = [...rows].sort((a, b) => {
        const tierDiff = (TIER_SCORE_BOOST[b.tier] ?? 0) - (TIER_SCORE_BOOST[a.tier] ?? 0);
        if (tierDiff !== 0) return tierDiff;
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.name.localeCompare(b.name);
      });

      res.json({
        partners: sorted.map((row) => ({
          id: row.id,
          slug: row.slug,
          name: row.name,
          tagline: row.tagline,
          category: row.category,
          tier: row.tier,
          logoUrl: row.logoUrl || null,
          accentColor: row.accentColor || '#059669',
          location: row.location,
          county: row.county,
        })),
      });
    } catch (err) {
      console.error('Failed to list public partners:', err);
      res.status(500).json({error: 'Unable to load partners right now.'});
    }
  });

  app.get('/api/public/partners/:slug', async (req: Request, res: Response) => {
    try {
      const slug = sanitizeSlug(String(req.params.slug || ''));
      if (!slug) {
        res.status(404).json({error: 'Partner not found'});
        return;
      }

      const sponsor = (
        await db
          .select()
          .from(sponsors)
          .where(and(eq(sponsors.slug, slug), eq(sponsors.isActive, true)))
          .limit(1)
      )[0];

      if (!sponsor) {
        res.status(404).json({error: 'Partner not found'});
        return;
      }

      const clock = getEatClockContext();
      const [campaignRows, otherRows] = await Promise.all([
        db
          .select()
          .from(sponsorAdCampaigns)
          .where(
            and(
              eq(sponsorAdCampaigns.sponsorId, sponsor.id),
              eq(sponsorAdCampaigns.isActive, true),
            ),
          )
          .orderBy(desc(sponsorAdCampaigns.priority), desc(sponsorAdCampaigns.id)),
        db
          .select()
          .from(sponsors)
          .where(and(eq(sponsors.isActive, true), eq(sponsors.showOnCentrePage, true)))
          .orderBy(asc(sponsors.sortOrder), asc(sponsors.name)),
      ]);

      const activePromotions = campaignRows
        .filter((c) => {
          if (c.startDate && c.startDate > clock.date) return false;
          if (c.endDate && c.endDate < clock.date) return false;
          return true;
        })
        .map((c) => {
          const bannerMatch = evaluateCampaignEligibility(c, sponsor, {
            clock,
            placement: c.placement === 'inline' ? 'inline' : 'banner',
            channelSlug: '',
          });
          return {
            id: c.id,
            title: c.title,
            headline: c.headline,
            body: c.body,
            ctaLabel: c.ctaLabel,
            targetUrl: normalizeSafeUrl(c.targetUrl) || normalizeSafeUrl(sponsor.websiteUrl),
            imageUrl: c.imageUrl || null,
            daypart: c.daypart,
            windowLabel: getCampaignWindowMeta(c).label,
            windowBadge: getCampaignWindowMeta(c).badge,
            isLiveRightNow: bannerMatch.eligible,
          };
        });

      const otherPartners = otherRows
        .filter((r) => r.id !== sponsor.id)
        .slice(0, 8)
        .map((r) => ({
          id: r.id,
          slug: r.slug,
          name: r.name,
          category: r.category,
          tier: r.tier,
          logoUrl: r.logoUrl || null,
          accentColor: r.accentColor || '#059669',
        }));

      res.json({
        partner: serializePublicSponsor(sponsor),
        promotions: activePromotions,
        otherPartners,
        clock,
      });
    } catch (err) {
      console.error('Failed to load partner profile:', err);
      res.status(500).json({error: 'Unable to load partner profile.'});
    }
  });

  // =========================================================================
  // Context-Aware Ads Serving & Aggregate Tracking
  // =========================================================================

  app.get('/api/ads/serve', adServeLimiter, async (req: Request, res: Response) => {
    try {
      const placementRaw = String(req.query.placement || 'banner').trim().toLowerCase();
      const placement: 'banner' | 'inline' = placementRaw === 'inline' ? 'inline' : 'banner';
      const channelSlug = sanitizeSlug(String(req.query.channel || ''));
      const excludeRaw = String(req.query.exclude || '').trim().slice(0, 500);
      const excludeIds = new Set(
        excludeRaw
          .split(',')
          .slice(0, 50)
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isInteger(n) && n > 0),
      );
      const excludeSponsorsRaw = String(req.query.excludeSponsors || '').trim().slice(0, 500);
      const excludeSponsorIds = new Set(
        excludeSponsorsRaw
          .split(',')
          .slice(0, 50)
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isInteger(n) && n > 0),
      );
      const strictRaw = String(req.query.strict || '').trim().toLowerCase();
      const strictExclude = strictRaw === '1' || strictRaw === 'true';

      const clock = getEatClockContext();
      const [viewer, activeSponsors, activeEvents, todayImpressionsMap, roomRow] =
        await Promise.all([
          readOptionalAuthUser(req).catch(() => null),
          db.select().from(sponsors).where(eq(sponsors.isActive, true)),
          loadActiveEventsContext(db, clock.date),
          loadTodayImpressionsMap(db, clock.date),
          channelSlug
            ? db
                .select({roomType: departments.roomType, isGeneral: departments.isGeneral})
                .from(departments)
                .where(eq(departments.slug, channelSlug))
                .limit(1)
                .then((rows) => rows[0] || null)
            : Promise.resolve(null),
        ]);

      if (activeSponsors.length === 0) {
        res.json({ad: null, clock});
        return;
      }

      const audience = buildAudienceContext(req, viewer);
      const roomType: RoomType | null = roomRow
        ? roomRow.isGeneral
          ? 'general'
          : (roomRow.roomType as RoomType)
        : null;

      const sponsorMap = new Map(activeSponsors.map((s) => [s.id, s]));
      const sponsorIds = activeSponsors.map((s) => s.id);
      const campaignRows = await db
        .select()
        .from(sponsorAdCampaigns)
        .where(
          and(
            eq(sponsorAdCampaigns.isActive, true),
            inArray(sponsorAdCampaigns.sponsorId, sponsorIds),
          ),
        );

      const eligible = campaignRows
        .map((campaign) => {
          const sponsor = sponsorMap.get(campaign.sponsorId);
          if (!sponsor) return null;
          const match = evaluateCampaignEligibility(campaign, sponsor, {
            clock,
            placement,
            channelSlug,
            roomType,
            audience,
            activeEvents,
            todayImpressions: todayImpressionsMap.get(campaign.id) || 0,
          });
          if (!match.eligible) return null;
          return {campaign, sponsor, match};
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item));

      const chosen = selectBestAdCandidate(eligible, excludeIds, {
        excludeSponsorIds,
        strictExclude,
      });
      if (!chosen) {
        res.json({ad: null, clock});
        return;
      }

      res.json({
        ad: {
          campaignId: chosen.campaign.id,
          sponsorId: chosen.sponsor.id,
          sponsorSlug: chosen.sponsor.slug,
          sponsorName: chosen.sponsor.name,
          sponsorLogoUrl: chosen.sponsor.logoUrl || null,
          sponsorCategory: chosen.sponsor.category,
          sponsorTier: chosen.sponsor.tier,
          accentColor: chosen.sponsor.accentColor || '#059669',
          headline: chosen.campaign.headline,
          body: chosen.campaign.body,
          ctaLabel: chosen.campaign.ctaLabel || 'Visit partner',
          targetUrl: chosen.match.resolvedTargetUrl,
          partnerPageUrl: `/partners/${encodeURIComponent(chosen.sponsor.slug)}`,
          imageUrl: chosen.campaign.imageUrl || null,
          placement,
          daypart: chosen.campaign.daypart,
          windowLabel: chosen.match.windowLabel,
          windowBadge: chosen.match.windowBadge,
          contextBadge: chosen.match.contextBadge,
          contextTag: chosen.match.contextTag,
          eventTitle: chosen.match.matchedEventTitle,
          holidayName: chosen.match.matchedHolidayName,
        },
        clock,
      });
    } catch (err) {
      console.error('Failed to serve context-aware ad:', err);
      res.status(500).json({error: 'Unable to load sponsor message.'});
    }
  });

  app.post(
    '/api/ads/:campaignId/impression',
    adTrackLimiter,
    async (req: Request, res: Response) => {
      const campaignId = Number(req.params.campaignId);
      if (!Number.isInteger(campaignId) || campaignId <= 0) {
        res.status(400).json({error: 'Invalid campaign ID'});
        return;
      }
      try {
        const existing = (
          await db
            .select({id: sponsorAdCampaigns.id})
            .from(sponsorAdCampaigns)
            .where(and(eq(sponsorAdCampaigns.id, campaignId), eq(sponsorAdCampaigns.isActive, true)))
            .limit(1)
        )[0];
        if (!existing) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        await bumpCampaignDailyStat(db, campaignId, 'impressions');
        res.json({ok: true});
      } catch (err) {
        console.error('Failed to record ad impression:', err);
        res.status(500).json({error: 'Unable to record impression.'});
      }
    },
  );

  app.post(
    '/api/ads/:campaignId/click',
    adTrackLimiter,
    async (req: Request, res: Response) => {
      const campaignId = Number(req.params.campaignId);
      if (!Number.isInteger(campaignId) || campaignId <= 0) {
        res.status(400).json({error: 'Invalid campaign ID'});
        return;
      }
      try {
        const campaign = (
          await db
            .select()
            .from(sponsorAdCampaigns)
            .where(and(eq(sponsorAdCampaigns.id, campaignId), eq(sponsorAdCampaigns.isActive, true)))
            .limit(1)
        )[0];
        if (!campaign) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        const sponsor = (
          await db
            .select()
            .from(sponsors)
            .where(and(eq(sponsors.id, campaign.sponsorId), eq(sponsors.isActive, true)))
            .limit(1)
        )[0];
        if (!sponsor) {
          res.status(404).json({error: 'Sponsor not found'});
          return;
        }
        await bumpCampaignDailyStat(db, campaignId, 'clicks');
        const safeUrl =
          normalizeSafeUrl(campaign.targetUrl) || `/partners/${encodeURIComponent(sponsor.slug)}`;
        res.json({ok: true, targetUrl: safeUrl});
      } catch (err) {
        console.error('Failed to record ad click:', err);
        res.status(500).json({error: 'Unable to record click.'});
      }
    },
  );

  // =========================================================================
  // Admin Sponsors & Time-Aware Ads Manager Endpoints
  // =========================================================================

  app.get(
    '/api/admin/sponsors',
    requireAuth,
    requireRight('canManageSettings'),
    async (_req: AuthenticatedRequest, res: Response) => {
      try {
        const clock = getEatClockContext();
        const [sponsorRows, campaignRows, managerRows, roomRows, eventRows, todayImpressionsMap, activeEvents] =
          await Promise.all([
            db.select().from(sponsors).orderBy(asc(sponsors.sortOrder), asc(sponsors.name)),
            db
              .select()
              .from(sponsorAdCampaigns)
              .orderBy(desc(sponsorAdCampaigns.priority), desc(sponsorAdCampaigns.id)),
            db
              .select({sponsorId: sponsorManagers.sponsorId})
              .from(sponsorManagers),
            db
              .select({
                id: departments.id,
                slug: departments.slug,
                name: departments.name,
                isGeneral: departments.isGeneral,
                roomType: departments.roomType,
              })
              .from(departments)
              .where(eq(departments.isBlocked, false))
              .orderBy(asc(departments.name)),
            db
              .select({
                id: centreEvents.id,
                title: centreEvents.title,
                category: centreEvents.category,
                eventDate: centreEvents.eventDate,
                isPublished: centreEvents.isPublished,
                isCancelled: centreEvents.isCancelled,
              })
              .from(centreEvents)
              .where(eq(centreEvents.isCancelled, false))
              .orderBy(desc(centreEvents.eventDate), asc(centreEvents.title))
              .limit(40),
            loadTodayImpressionsMap(db, clock.date),
            loadActiveEventsContext(db, clock.date),
          ]);

        const sponsorMap = new Map(sponsorRows.map((s) => [s.id, s]));
        const managerCountMap = new Map<number, number>();
        for (const m of managerRows) {
          managerCountMap.set(m.sponsorId, (managerCountMap.get(m.sponsorId) || 0) + 1);
        }

        const serializedCampaigns = campaignRows.map((c) => {
          const sponsor = sponsorMap.get(c.sponsorId);
          const todayImpressions = todayImpressionsMap.get(c.id) || 0;
          const bannerCheck = sponsor
            ? evaluateCampaignEligibility(c, sponsor, {
                clock,
                placement: c.placement === 'inline' ? 'inline' : 'banner',
                channelSlug: '',
                audience: {
                  isAuthenticated: true,
                  role: 'citizen',
                  isVerifiedId: true,
                  countyHint: sponsor.county || '',
                  device: 'desktop',
                },
                activeEvents,
                todayImpressions,
              })
            : null;
          return {
            ...serializeCampaign(c),
            todayImpressions,
            sponsorName: sponsor?.name || 'Unknown partner',
            sponsorSlug: sponsor?.slug || '',
            sponsorLogoUrl: sponsor?.logoUrl || null,
            sponsorTier: sponsor?.tier || 'community',
            isLiveNow: Boolean(sponsor?.isActive && c.isActive && bannerCheck?.eligible),
          };
        });

        const totalImpressions = campaignRows.reduce((sum, c) => sum + (c.impressions || 0), 0);
        const totalClicks = campaignRows.reduce((sum, c) => sum + (c.clicks || 0), 0);

        res.json({
          sponsors: sponsorRows.map((row) => ({
            ...serializePublicSponsor(row),
            campaignCount: campaignRows.filter((c) => c.sponsorId === row.id).length,
            activeCampaignCount: campaignRows.filter((c) => c.sponsorId === row.id && c.isActive).length,
            impressions: campaignRows
              .filter((c) => c.sponsorId === row.id)
              .reduce((sum, c) => sum + (c.impressions || 0), 0),
            clicks: campaignRows
              .filter((c) => c.sponsorId === row.id)
              .reduce((sum, c) => sum + (c.clicks || 0), 0),
            managerCount: managerCountMap.get(row.id) || 0,
          })),
          campaigns: serializedCampaigns,
          rooms: roomRows,
          events: eventRows.map((ev) => ({
            id: ev.id,
            title: ev.title,
            category: ev.category,
            eventDate: ev.eventDate,
            isPublished: Boolean(ev.isPublished),
          })),
          activeEvents,
          upcomingHolidays: getUpcomingKenyanHolidays(clock.date, 180),
          holidayCatalog: KENYAN_HOLIDAY_CATALOG,
          momentLabels: MOMENT_LABELS,
          audienceOptions: AD_AUDIENCE_LABELS,
          eventCategories: AD_EVENT_CATEGORIES,
          summary: {
            activeSponsors: sponsorRows.filter((s) => s.isActive).length,
            totalSponsors: sponsorRows.length,
            activeCampaigns: campaignRows.filter((c) => c.isActive).length,
            totalCampaigns: campaignRows.length,
            totalImpressions,
            totalClicks,
            ctr: totalImpressions > 0 ? Math.round((totalClicks / totalImpressions) * 1000) / 10 : 0,
          },
          clock,
          daypartPresets: DAYPART_WINDOWS,
        });
      } catch (err) {
        console.error('Failed to load admin sponsors overview:', err);
        res.status(500).json({error: 'Unable to load sponsors and campaigns.'});
      }
    },
  );

  app.post(
    '/api/admin/sponsors',
    requireAuth,
    requireRight('canManageSettings'),
    logoUpload.fields([
      {name: 'logo', maxCount: 1},
      {name: 'bannerImage', maxCount: 1},
    ]),
    async (req: AuthenticatedRequest, res: Response) => {
      const logoFile = getUploadedFieldFile(req, 'logo');
      const bannerFile = getUploadedFieldFile(req, 'bannerImage');
      const cleanup = () => {
        if (logoFile) deleteOldLogoFile(`/api/logos/${encodeURIComponent(logoFile.filename)}`);
        if (bannerFile) deleteOldLogoFile(`/api/logos/${encodeURIComponent(bannerFile.filename)}`);
      };

      try {
        const body = (req.body || {}) as Record<string, unknown>;
        const name = String(body.name || '').trim().slice(0, 120);
        const tagline = String(body.tagline || '').trim().slice(0, 180);
        const description = String(body.description || '').trim().slice(0, 2500);

        if (!name) {
          cleanup();
          res.status(400).json({error: 'Partner name is required.'});
          return;
        }

        const check = validateCleanFields([
          {label: 'Name', value: name},
          {label: 'Tagline', value: tagline},
          {label: 'Description', value: description},
        ]);
        if (!check.allowed) {
          cleanup();
          res.status(400).json({error: check.reason});
          return;
        }

        const rawWebsite = String(body.websiteUrl || '').trim();
        const websiteUrl = rawWebsite ? normalizeSafeUrl(rawWebsite) : '';
        if (rawWebsite && !websiteUrl) {
          cleanup();
          res.status(400).json({error: 'Website URL must start with http:// or https://.'});
          return;
        }

        const slug = await ensureUniqueSponsorSlug(
          db,
          typeof body.slug === 'string' && body.slug.trim() ? body.slug : name,
        );
        const nowIso = new Date().toISOString();
        const [created] = await db
          .insert(sponsors)
          .values({
            slug,
            name,
            tagline,
            description,
            category: normalizeSponsorCategory(body.category),
            tier: normalizeSponsorTier(body.tier),
            logoUrl: logoFile ? `/api/logos/${encodeURIComponent(logoFile.filename)}` : null,
            bannerImageUrl: bannerFile ? `/api/logos/${encodeURIComponent(bannerFile.filename)}` : null,
            websiteUrl,
            contactPhone: String(body.contactPhone || '').trim().slice(0, 40),
            contactEmail: normalizeEmail(body.contactEmail),
            location: String(body.location || '').trim().slice(0, 180),
            county: String(body.county || '').trim().slice(0, 80),
            accentColor: normalizeHexAccent(body.accentColor, '#059669'),
            showOnCentrePage: parseBooleanInput(body.showOnCentrePage, true),
            isActive: parseBooleanInput(body.isActive, true),
            sortOrder: Math.max(0, Math.min(999, Math.trunc(Number(body.sortOrder) || 0))),
            createdById: req.user!.id,
            createdAt: nowIso,
            updatedAt: nowIso,
          })
          .returning();

        await recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          category: 'governance',
          action: 'sponsor_created',
          summary: `${req.user!.name} added Huduma partner "${created.name}" (${created.tier}).`,
        });

        res.status(201).json({sponsor: serializePublicSponsor(created)});
      } catch (err) {
        cleanup();
        console.error('Failed to create sponsor:', err);
        res.status(500).json({error: 'Unable to save partner right now.'});
      }
    },
  );

  app.patch(
    '/api/admin/sponsors/:id',
    requireAuth,
    requireRight('canManageSettings'),
    logoUpload.fields([
      {name: 'logo', maxCount: 1},
      {name: 'bannerImage', maxCount: 1},
    ]),
    async (req: AuthenticatedRequest, res: Response) => {
      const logoFile = getUploadedFieldFile(req, 'logo');
      const bannerFile = getUploadedFieldFile(req, 'bannerImage');
      const cleanup = () => {
        if (logoFile) deleteOldLogoFile(`/api/logos/${encodeURIComponent(logoFile.filename)}`);
        if (bannerFile) deleteOldLogoFile(`/api/logos/${encodeURIComponent(bannerFile.filename)}`);
      };

      try {
        const sponsorId = Number(req.params.id);
        if (!Number.isInteger(sponsorId) || sponsorId <= 0) {
          cleanup();
          res.status(400).json({error: 'Invalid partner ID'});
          return;
        }
        const existing = (
          await db.select().from(sponsors).where(eq(sponsors.id, sponsorId)).limit(1)
        )[0];
        if (!existing) {
          cleanup();
          res.status(404).json({error: 'Partner not found'});
          return;
        }

        const body = (req.body || {}) as Record<string, unknown>;
        const name =
          body.name !== undefined ? String(body.name || '').trim().slice(0, 120) : existing.name;
        if (!name) {
          cleanup();
          res.status(400).json({error: 'Partner name is required.'});
          return;
        }

        const tagline =
          body.tagline !== undefined
            ? String(body.tagline || '').trim().slice(0, 180)
            : existing.tagline;
        const description =
          body.description !== undefined
            ? String(body.description || '').trim().slice(0, 2500)
            : existing.description;

        const check = validateCleanFields([
          {label: 'Name', value: name},
          {label: 'Tagline', value: tagline},
          {label: 'Description', value: description},
        ]);
        if (!check.allowed) {
          cleanup();
          res.status(400).json({error: check.reason});
          return;
        }

        let websiteUrl = existing.websiteUrl;
        if (body.websiteUrl !== undefined) {
          const rawWebsite = String(body.websiteUrl || '').trim();
          websiteUrl = rawWebsite ? normalizeSafeUrl(rawWebsite) : '';
          if (rawWebsite && !websiteUrl) {
            cleanup();
            res.status(400).json({error: 'Website URL must start with http:// or https://.'});
            return;
          }
        }

        let nextLogoUrl = existing.logoUrl;
        if (logoFile) {
          nextLogoUrl = `/api/logos/${encodeURIComponent(logoFile.filename)}`;
        } else if (parseBooleanInput(body.removeLogo, false)) {
          nextLogoUrl = null;
        }

        let nextBannerUrl = existing.bannerImageUrl;
        if (bannerFile) {
          nextBannerUrl = `/api/logos/${encodeURIComponent(bannerFile.filename)}`;
        } else if (parseBooleanInput(body.removeBannerImage, false)) {
          nextBannerUrl = null;
        }

        const slug =
          body.slug !== undefined && String(body.slug).trim()
            ? await ensureUniqueSponsorSlug(db, String(body.slug), existing.id)
            : existing.slug;

        const [updated] = await db
          .update(sponsors)
          .set({
            slug,
            name,
            tagline,
            description,
            category:
              body.category !== undefined
                ? normalizeSponsorCategory(body.category)
                : existing.category,
            tier: body.tier !== undefined ? normalizeSponsorTier(body.tier) : existing.tier,
            logoUrl: nextLogoUrl,
            bannerImageUrl: nextBannerUrl,
            websiteUrl,
            contactPhone:
              body.contactPhone !== undefined
                ? String(body.contactPhone || '').trim().slice(0, 40)
                : existing.contactPhone,
            contactEmail:
              body.contactEmail !== undefined
                ? normalizeEmail(body.contactEmail)
                : existing.contactEmail,
            location:
              body.location !== undefined
                ? String(body.location || '').trim().slice(0, 180)
                : existing.location,
            county:
              body.county !== undefined
                ? String(body.county || '').trim().slice(0, 80)
                : existing.county,
            accentColor:
              body.accentColor !== undefined
                ? normalizeHexAccent(body.accentColor, existing.accentColor || '#059669')
                : existing.accentColor,
            showOnCentrePage:
              body.showOnCentrePage !== undefined
                ? parseBooleanInput(body.showOnCentrePage, existing.showOnCentrePage)
                : existing.showOnCentrePage,
            isActive:
              body.isActive !== undefined
                ? parseBooleanInput(body.isActive, existing.isActive)
                : existing.isActive,
            sortOrder:
              body.sortOrder !== undefined
                ? Math.max(0, Math.min(999, Math.trunc(Number(body.sortOrder) || 0)))
                : existing.sortOrder,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(sponsors.id, existing.id))
          .returning();

        if (nextLogoUrl !== existing.logoUrl && existing.logoUrl) {
          deleteOldLogoFile(existing.logoUrl);
        }
        if (nextBannerUrl !== existing.bannerImageUrl && existing.bannerImageUrl) {
          deleteOldLogoFile(existing.bannerImageUrl);
        }

        await recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          category: 'governance',
          action: 'sponsor_updated',
          summary: `${req.user!.name} updated Huduma partner "${updated.name}".`,
        });

        res.json({sponsor: serializePublicSponsor(updated)});
      } catch (err) {
        cleanup();
        console.error('Failed to update sponsor:', err);
        res.status(500).json({error: 'Unable to update partner right now.'});
      }
    },
  );

  app.delete(
    '/api/admin/sponsors/:id',
    requireAuth,
    requireRight('canManageSettings'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const sponsorId = Number(req.params.id);
        if (!Number.isInteger(sponsorId) || sponsorId <= 0) {
          res.status(400).json({error: 'Invalid partner ID'});
          return;
        }
        const existing = (
          await db.select().from(sponsors).where(eq(sponsors.id, sponsorId)).limit(1)
        )[0];
        if (!existing) {
          res.status(404).json({error: 'Partner not found'});
          return;
        }

        const relatedCampaigns = await db
          .select({imageUrl: sponsorAdCampaigns.imageUrl})
          .from(sponsorAdCampaigns)
          .where(eq(sponsorAdCampaigns.sponsorId, sponsorId));

        await db.delete(sponsors).where(eq(sponsors.id, sponsorId));

        if (existing.logoUrl) deleteOldLogoFile(existing.logoUrl);
        if (existing.bannerImageUrl) deleteOldLogoFile(existing.bannerImageUrl);
        for (const c of relatedCampaigns) {
          if (c.imageUrl) deleteOldLogoFile(c.imageUrl);
        }

        await recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          category: 'governance',
          action: 'sponsor_deleted',
          summary: `${req.user!.name} removed Huduma partner "${existing.name}".`,
        });

        res.json({ok: true});
      } catch (err) {
        console.error('Failed to delete sponsor:', err);
        res.status(500).json({error: 'Unable to remove partner right now.'});
      }
    },
  );

  app.post(
    '/api/admin/sponsors/:id/campaigns',
    requireAuth,
    requireRight('canManageSettings'),
    logoUpload.fields([{name: 'image', maxCount: 1}]),
    async (req: AuthenticatedRequest, res: Response) => {
      const imageFile = getUploadedFieldFile(req, 'image');
      const cleanup = () => {
        if (imageFile) deleteOldLogoFile(`/api/logos/${encodeURIComponent(imageFile.filename)}`);
      };

      try {
        const sponsorId = Number(req.params.id);
        if (!Number.isInteger(sponsorId) || sponsorId <= 0) {
          cleanup();
          res.status(400).json({error: 'Invalid partner ID'});
          return;
        }
        const sponsor = (
          await db.select().from(sponsors).where(eq(sponsors.id, sponsorId)).limit(1)
        )[0];
        if (!sponsor) {
          cleanup();
          res.status(404).json({error: 'Partner not found'});
          return;
        }

        const body = (req.body || {}) as Record<string, unknown>;
        const title = String(body.title || '').trim().slice(0, 120);
        const headline = String(body.headline || '').trim().slice(0, 140);
        const adBody = String(body.body || '').trim().slice(0, 400);
        const ctaLabel = String(body.ctaLabel || 'Learn more').trim().slice(0, 40) || 'Learn more';

        if (!title || !headline) {
          cleanup();
          res.status(400).json({error: 'Campaign title and headline are required.'});
          return;
        }

        const contextNote = String(body.contextNote || '').trim().slice(0, 40);
        const check = validateCleanFields([
          {label: 'Title', value: title},
          {label: 'Headline', value: headline},
          {label: 'Message', value: adBody},
          {label: 'Context badge', value: contextNote},
        ]);
        if (!check.allowed) {
          cleanup();
          res.status(400).json({error: check.reason});
          return;
        }

        const rawTargetUrl = String(body.targetUrl || '').trim();
        const targetUrl = rawTargetUrl ? normalizeSafeUrl(rawTargetUrl) : '';
        if (rawTargetUrl && !targetUrl) {
          cleanup();
          res.status(400).json({error: 'Target URL must start with http://, https://, or /.'});
          return;
        }

        const daypart = normalizeAdDaypart(body.daypart);
        const startMinute =
          daypart === 'custom'
            ? (parseHHMMToMinutes(body.startTime ?? body.startMinute) ?? 11 * 60 + 30)
            : null;
        const endMinute =
          daypart === 'custom'
            ? (parseHHMMToMinutes(body.endTime ?? body.endMinute) ?? 15 * 60)
            : null;

        const nowIso = new Date().toISOString();
        const [created] = await db
          .insert(sponsorAdCampaigns)
          .values({
            sponsorId,
            title,
            headline,
            body: adBody,
            ctaLabel,
            targetUrl,
            imageUrl: imageFile ? `/api/logos/${encodeURIComponent(imageFile.filename)}` : null,
            placement: normalizeAdPlacement(body.placement),
            daypart,
            startMinute,
            endMinute,
            daysOfWeek: JSON.stringify(parseDaysOfWeekJson(body.daysOfWeek)),
            targetChannelSlugs: JSON.stringify(parseChannelSlugsJson(body.targetChannelSlugs)),
            priority: Math.max(1, Math.min(100, Math.trunc(Number(body.priority) || 50))),
            startDate: parseOptionalDate(body.startDate),
            endDate: parseOptionalDate(body.endDate),
            dateMode: normalizeAdDateMode(body.dateMode),
            targetHolidayKeys: JSON.stringify(parseHolidayKeysJson(body.targetHolidayKeys)),
            targetMoments: JSON.stringify(parseMomentKeysJson(body.targetMoments)),
            includeHolidayEve: parseBooleanInput(body.includeHolidayEve, false),
            specificDates: JSON.stringify(parseSpecificDatesJson(body.specificDates)),
            targetAudiences: JSON.stringify(parseAudienceSegmentsJson(body.targetAudiences)),
            targetCounties: JSON.stringify(parseCountiesJson(body.targetCounties)),
            targetRoomTypes: JSON.stringify(parseRoomTypesJson(body.targetRoomTypes)),
            targetEventMode: normalizeAdEventMode(body.targetEventMode),
            targetEventIds: JSON.stringify(parseEventIdsJson(body.targetEventIds)),
            targetEventCategories: JSON.stringify(parseEventCategoriesJson(body.targetEventCategories)),
            boostWhenEventPartner: parseBooleanInput(body.boostWhenEventPartner, true),
            rotationWeight: Math.max(1, Math.min(10, Math.trunc(Number(body.rotationWeight) || 1))),
            dailyImpressionCap: parseOptionalPositiveInt(body.dailyImpressionCap, 1_000_000),
            contextNote,
            isActive: parseBooleanInput(body.isActive, true),
            impressions: 0,
            clicks: 0,
            createdAt: nowIso,
            updatedAt: nowIso,
          })
          .returning();

        await recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          category: 'governance',
          action: 'sponsor_campaign_created',
          summary: `${req.user!.name} created ad campaign "${created.title}" for "${sponsor.name}".`,
        });

        res.status(201).json({campaign: serializeCampaign(created)});
      } catch (err) {
        cleanup();
        console.error('Failed to create ad campaign:', err);
        res.status(500).json({error: 'Unable to create campaign right now.'});
      }
    },
  );

  app.patch(
    '/api/admin/ad-campaigns/:campaignId',
    requireAuth,
    requireRight('canManageSettings'),
    logoUpload.fields([{name: 'image', maxCount: 1}]),
    async (req: AuthenticatedRequest, res: Response) => {
      const imageFile = getUploadedFieldFile(req, 'image');
      const cleanup = () => {
        if (imageFile) deleteOldLogoFile(`/api/logos/${encodeURIComponent(imageFile.filename)}`);
      };

      try {
        const campaignId = Number(req.params.campaignId);
        if (!Number.isInteger(campaignId) || campaignId <= 0) {
          cleanup();
          res.status(400).json({error: 'Invalid campaign ID'});
          return;
        }
        const existing = (
          await db
            .select()
            .from(sponsorAdCampaigns)
            .where(eq(sponsorAdCampaigns.id, campaignId))
            .limit(1)
        )[0];
        if (!existing) {
          cleanup();
          res.status(404).json({error: 'Campaign not found'});
          return;
        }

        const body = (req.body || {}) as Record<string, unknown>;
        const title =
          body.title !== undefined ? String(body.title || '').trim().slice(0, 120) : existing.title;
        const headline =
          body.headline !== undefined
            ? String(body.headline || '').trim().slice(0, 140)
            : existing.headline;
        const adBody =
          body.body !== undefined ? String(body.body || '').trim().slice(0, 400) : existing.body;

        if (!title || !headline) {
          cleanup();
          res.status(400).json({error: 'Campaign title and headline are required.'});
          return;
        }

        const contextNote =
          body.contextNote !== undefined
            ? String(body.contextNote || '').trim().slice(0, 40)
            : existing.contextNote;

        const check = validateCleanFields([
          {label: 'Title', value: title},
          {label: 'Headline', value: headline},
          {label: 'Message', value: adBody},
          {label: 'Context badge', value: contextNote},
        ]);
        if (!check.allowed) {
          cleanup();
          res.status(400).json({error: check.reason});
          return;
        }

        let targetUrl = existing.targetUrl;
        if (body.targetUrl !== undefined) {
          const rawTargetUrl = String(body.targetUrl || '').trim();
          targetUrl = rawTargetUrl ? normalizeSafeUrl(rawTargetUrl) : '';
          if (rawTargetUrl && !targetUrl) {
            cleanup();
            res.status(400).json({error: 'Target URL must start with http://, https://, or /.'});
            return;
          }
        }

        const daypart = body.daypart !== undefined ? normalizeAdDaypart(body.daypart) : existing.daypart;
        const startMinute =
          daypart === 'custom'
            ? (parseHHMMToMinutes(body.startTime ?? body.startMinute) ?? existing.startMinute ?? 11 * 60 + 30)
            : null;
        const endMinute =
          daypart === 'custom'
            ? (parseHHMMToMinutes(body.endTime ?? body.endMinute) ?? existing.endMinute ?? 15 * 60)
            : null;

        let nextImageUrl = existing.imageUrl;
        if (imageFile) {
          nextImageUrl = `/api/logos/${encodeURIComponent(imageFile.filename)}`;
        } else if (parseBooleanInput(body.removeImage, false)) {
          nextImageUrl = null;
        }

        const [updated] = await db
          .update(sponsorAdCampaigns)
          .set({
            title,
            headline,
            body: adBody,
            ctaLabel:
              body.ctaLabel !== undefined
                ? String(body.ctaLabel || 'Learn more').trim().slice(0, 40) || 'Learn more'
                : existing.ctaLabel,
            targetUrl,
            imageUrl: nextImageUrl,
            placement:
              body.placement !== undefined
                ? normalizeAdPlacement(body.placement)
                : existing.placement,
            daypart,
            startMinute,
            endMinute,
            daysOfWeek:
              body.daysOfWeek !== undefined
                ? JSON.stringify(parseDaysOfWeekJson(body.daysOfWeek))
                : existing.daysOfWeek,
            targetChannelSlugs:
              body.targetChannelSlugs !== undefined
                ? JSON.stringify(parseChannelSlugsJson(body.targetChannelSlugs))
                : existing.targetChannelSlugs,
            priority:
              body.priority !== undefined
                ? Math.max(1, Math.min(100, Math.trunc(Number(body.priority) || 50)))
                : existing.priority,
            startDate:
              body.startDate !== undefined ? parseOptionalDate(body.startDate) : existing.startDate,
            endDate:
              body.endDate !== undefined ? parseOptionalDate(body.endDate) : existing.endDate,
            dateMode:
              body.dateMode !== undefined ? normalizeAdDateMode(body.dateMode) : existing.dateMode,
            targetHolidayKeys:
              body.targetHolidayKeys !== undefined
                ? JSON.stringify(parseHolidayKeysJson(body.targetHolidayKeys))
                : existing.targetHolidayKeys,
            targetMoments:
              body.targetMoments !== undefined
                ? JSON.stringify(parseMomentKeysJson(body.targetMoments))
                : existing.targetMoments,
            includeHolidayEve:
              body.includeHolidayEve !== undefined
                ? parseBooleanInput(body.includeHolidayEve, existing.includeHolidayEve)
                : existing.includeHolidayEve,
            specificDates:
              body.specificDates !== undefined
                ? JSON.stringify(parseSpecificDatesJson(body.specificDates))
                : existing.specificDates,
            targetAudiences:
              body.targetAudiences !== undefined
                ? JSON.stringify(parseAudienceSegmentsJson(body.targetAudiences))
                : existing.targetAudiences,
            targetCounties:
              body.targetCounties !== undefined
                ? JSON.stringify(parseCountiesJson(body.targetCounties))
                : existing.targetCounties,
            targetRoomTypes:
              body.targetRoomTypes !== undefined
                ? JSON.stringify(parseRoomTypesJson(body.targetRoomTypes))
                : existing.targetRoomTypes,
            targetEventMode:
              body.targetEventMode !== undefined
                ? normalizeAdEventMode(body.targetEventMode)
                : existing.targetEventMode,
            targetEventIds:
              body.targetEventIds !== undefined
                ? JSON.stringify(parseEventIdsJson(body.targetEventIds))
                : existing.targetEventIds,
            targetEventCategories:
              body.targetEventCategories !== undefined
                ? JSON.stringify(parseEventCategoriesJson(body.targetEventCategories))
                : existing.targetEventCategories,
            boostWhenEventPartner:
              body.boostWhenEventPartner !== undefined
                ? parseBooleanInput(body.boostWhenEventPartner, existing.boostWhenEventPartner)
                : existing.boostWhenEventPartner,
            rotationWeight:
              body.rotationWeight !== undefined
                ? Math.max(1, Math.min(10, Math.trunc(Number(body.rotationWeight) || 1)))
                : existing.rotationWeight,
            dailyImpressionCap:
              body.dailyImpressionCap !== undefined
                ? parseOptionalPositiveInt(body.dailyImpressionCap, 1_000_000)
                : existing.dailyImpressionCap,
            contextNote,
            isActive:
              body.isActive !== undefined
                ? parseBooleanInput(body.isActive, existing.isActive)
                : existing.isActive,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(sponsorAdCampaigns.id, existing.id))
          .returning();

        if (nextImageUrl !== existing.imageUrl && existing.imageUrl) {
          deleteOldLogoFile(existing.imageUrl);
        }

        res.json({campaign: serializeCampaign(updated)});
      } catch (err) {
        cleanup();
        console.error('Failed to update ad campaign:', err);
        res.status(500).json({error: 'Unable to update campaign right now.'});
      }
    },
  );

  app.delete(
    '/api/admin/ad-campaigns/:campaignId',
    requireAuth,
    requireRight('canManageSettings'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const campaignId = Number(req.params.campaignId);
        if (!Number.isInteger(campaignId) || campaignId <= 0) {
          res.status(400).json({error: 'Invalid campaign ID'});
          return;
        }
        const existing = (
          await db
            .select()
            .from(sponsorAdCampaigns)
            .where(eq(sponsorAdCampaigns.id, campaignId))
            .limit(1)
        )[0];
        if (!existing) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        await db.delete(sponsorAdCampaigns).where(eq(sponsorAdCampaigns.id, campaignId));
        if (existing.imageUrl) deleteOldLogoFile(existing.imageUrl);
        res.json({ok: true});
      } catch (err) {
        console.error('Failed to delete ad campaign:', err);
        res.status(500).json({error: 'Unable to remove campaign right now.'});
      }
    },
  );

  // Admin simulator: test what the context-aware ads engine picks for any date, Kenyan holiday, EAT time, audience, county, device, event & channel.
  app.get(
    '/api/admin/ads/preview',
    requireAuth,
    requireRight('canManageSettings'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const placementRaw = String(req.query.placement || 'banner').trim().toLowerCase();
        const placement: 'banner' | 'inline' = placementRaw === 'inline' ? 'inline' : 'banner';
        const channelSlug = String(req.query.channel || '').trim().toLowerCase().slice(0, 64);
        const dateParam = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date.trim())
          ? req.query.date.trim()
          : null;
        const timeHHMM = typeof req.query.time === 'string' ? req.query.time.trim() : null;
        const dayParam = req.query.day !== undefined && req.query.day !== '' ? Number(req.query.day) : null;
        const dayOfWeek =
          dayParam !== null && Number.isInteger(dayParam) && dayParam >= 0 && dayParam <= 6
            ? dayParam
            : null;

        const audienceRoleRaw = String(req.query.audience || 'citizen').trim().toLowerCase();
        const audienceRole: AdAudienceContext['role'] =
          audienceRoleRaw === 'guest' || audienceRoleRaw === 'staff' ? audienceRoleRaw : 'citizen';
        const isVerifiedId = parseBooleanInput(req.query.verifiedId, true);
        const countyHint = String(req.query.county || '').trim().slice(0, 80);
        const deviceRaw = String(req.query.device || 'desktop').trim().toLowerCase();
        const device: AdAudienceContext['device'] = deviceRaw === 'mobile' ? 'mobile' : 'desktop';
        const simulatedEventId = parseOptionalPositiveInt(req.query.eventId, 1_000_000_000);

        const clock = getEatClockContext({date: dateParam, timeHHMM, dayOfWeek});
        const audience: AdAudienceContext = {
          isAuthenticated: audienceRole !== 'guest',
          role: audienceRole,
          isVerifiedId: audienceRole === 'guest' ? false : isVerifiedId,
          countyHint,
          device,
        };

        const [sponsorRows, campaignRows, activeEvents, todayImpressionsMap, roomRow] =
          await Promise.all([
            db.select().from(sponsors),
            db.select().from(sponsorAdCampaigns),
            loadActiveEventsContext(db, clock.date, simulatedEventId),
            loadTodayImpressionsMap(db, clock.date),
            channelSlug
              ? db
                  .select({roomType: departments.roomType, isGeneral: departments.isGeneral})
                  .from(departments)
                  .where(eq(departments.slug, channelSlug))
                  .limit(1)
                  .then((rows) => rows[0] || null)
              : Promise.resolve(null),
          ]);
        const sponsorMap = new Map(sponsorRows.map((s) => [s.id, s]));
        const roomType: RoomType | null = roomRow
          ? roomRow.isGeneral
            ? 'general'
            : (roomRow.roomType as RoomType)
          : null;

        const evaluated = campaignRows
          .map((campaign) => {
            const sponsor = sponsorMap.get(campaign.sponsorId);
            if (!sponsor) return null;
            const match = evaluateCampaignEligibility(campaign, sponsor, {
              clock,
              placement,
              channelSlug,
              roomType,
              audience,
              activeEvents,
              todayImpressions: todayImpressionsMap.get(campaign.id) || 0,
            });
            return {
              campaignId: campaign.id,
              title: campaign.title,
              headline: campaign.headline,
              sponsorName: sponsor.name,
              sponsorSlug: sponsor.slug,
              sponsorLogoUrl: sponsor.logoUrl || null,
              sponsorTier: sponsor.tier,
              daypart: campaign.daypart,
              placement: campaign.placement,
              windowLabel: match.windowLabel,
              windowBadge: match.windowBadge,
              contextBadge: match.contextBadge,
              contextTag: match.contextTag,
              eventTitle: match.matchedEventTitle,
              holidayName: match.matchedHolidayName,
              eligible: match.eligible,
              reason: match.reason || null,
              score: match.score,
              reasons: match.reasons,
              targetUrl: match.resolvedTargetUrl,
            };
          })
          .filter((row): row is NonNullable<typeof row> => Boolean(row))
          .sort((a, b) => {
            if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
            return b.score - a.score;
          });

        res.json({
          clock,
          placement,
          channelSlug,
          audience,
          activeEvents,
          winner: evaluated.find((e) => e.eligible) || null,
          candidates: evaluated,
        });
      } catch (err) {
        console.error('Failed to preview ads engine:', err);
        res.status(500).json({error: 'Unable to run ad simulator.'});
      }
    },
  );

  // ---------------------------------------------------------------------------
  // Partnership Role Assignment (Admin & Managers with Settings or Users right)
  // ---------------------------------------------------------------------------
  const canAssignSponsorManagers = (user?: AuthenticatedRequest['user']) =>
    Boolean(
      user &&
        (user.role === 'admin' ||
          (user.role === 'manager' &&
            (hasAdminRight(user, 'canManageSettings') || hasAdminRight(user, 'canManageUsers')))),
    );

  const requireSponsorAssignmentRight: RequestHandler = (req: AuthenticatedRequest, res, next) => {
    if (!canAssignSponsorManagers(req.user)) {
      res.status(403).json({error: 'You do not have permission to assign partnership managers.'});
      return;
    }
    next();
  };

  const canUserManageSponsor = async (userId: number, sponsorId: number): Promise<boolean> => {
    const link = (
      await db
        .select({id: sponsorManagers.id})
        .from(sponsorManagers)
        .where(and(eq(sponsorManagers.userId, userId), eq(sponsorManagers.sponsorId, sponsorId)))
        .limit(1)
    )[0];
    return Boolean(link);
  };

  // Searchable list of active user accounts for assigning partner managers.
  app.get(
    '/api/admin/sponsor-manager-candidates',
    requireAuth,
    requireSponsorAssignmentRight,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const search = String(req.query.q || '').trim().toLowerCase().slice(0, 80);
        const rows = await db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            role: users.role,
            avatarColor: users.avatarColor,
            avatarUrl: users.avatarUrl,
            isBlocked: users.isBlocked,
          })
          .from(users)
          .where(eq(users.isBlocked, false))
          .orderBy(asc(users.name));

        const filtered = search
          ? rows.filter(
              (u) =>
                u.name.toLowerCase().includes(search) ||
                u.email.toLowerCase().includes(search),
            )
          : rows;

        res.json({
          users: filtered.slice(0, 100).map((u) => ({
            id: u.id,
            name: u.name,
            email: u.email,
            role: u.role,
            avatarColor: u.avatarColor,
            avatarUrl: u.avatarUrl || null,
          })),
        });
      } catch (err) {
        console.error('Failed to list sponsor manager candidates:', err);
        res.status(500).json({error: 'Unable to load users right now.'});
      }
    },
  );

  app.get(
    '/api/admin/sponsors/:id/managers',
    requireAuth,
    requireSponsorAssignmentRight,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const sponsorId = Number(req.params.id);
        if (!Number.isInteger(sponsorId) || sponsorId <= 0) {
          res.status(400).json({error: 'Invalid partner ID'});
          return;
        }
        const sponsor = (
          await db.select({id: sponsors.id}).from(sponsors).where(eq(sponsors.id, sponsorId)).limit(1)
        )[0];
        if (!sponsor) {
          res.status(404).json({error: 'Partner not found'});
          return;
        }

        const rows = await db
          .select({
            id: sponsorManagers.id,
            sponsorId: sponsorManagers.sponsorId,
            userId: sponsorManagers.userId,
            createdAt: sponsorManagers.createdAt,
            name: users.name,
            email: users.email,
            role: users.role,
            avatarColor: users.avatarColor,
            avatarUrl: users.avatarUrl,
            isBlocked: users.isBlocked,
          })
          .from(sponsorManagers)
          .innerJoin(users, eq(sponsorManagers.userId, users.id))
          .where(eq(sponsorManagers.sponsorId, sponsorId))
          .orderBy(asc(users.name));

        res.json({managers: rows});
      } catch (err) {
        console.error('Failed to list sponsor managers:', err);
        res.status(500).json({error: 'Unable to load partner managers.'});
      }
    },
  );

  app.post(
    '/api/admin/sponsors/:id/managers',
    requireAuth,
    requireSponsorAssignmentRight,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const sponsorId = Number(req.params.id);
        const targetUserId = Number((req.body as Record<string, unknown> | undefined)?.userId);
        if (!Number.isInteger(sponsorId) || sponsorId <= 0) {
          res.status(400).json({error: 'Invalid partner ID'});
          return;
        }
        if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
          res.status(400).json({error: 'Please select a valid user account.'});
          return;
        }

        const [sponsor, targetUser] = await Promise.all([
          db
            .select({id: sponsors.id, name: sponsors.name})
            .from(sponsors)
            .where(eq(sponsors.id, sponsorId))
            .limit(1)
            .then((r) => r[0] || null),
          db
            .select({
              id: users.id,
              name: users.name,
              email: users.email,
              role: users.role,
              avatarColor: users.avatarColor,
              avatarUrl: users.avatarUrl,
              isBlocked: users.isBlocked,
            })
            .from(users)
            .where(eq(users.id, targetUserId))
            .limit(1)
            .then((r) => r[0] || null),
        ]);

        if (!sponsor) {
          res.status(404).json({error: 'Partner not found'});
          return;
        }
        if (!targetUser) {
          res.status(404).json({error: 'User account not found'});
          return;
        }
        if (targetUser.isBlocked) {
          res.status(400).json({error: 'Cannot assign a blocked account as a partner manager.'});
          return;
        }

        const existing = (
          await db
            .select({id: sponsorManagers.id, createdAt: sponsorManagers.createdAt})
            .from(sponsorManagers)
            .where(
              and(eq(sponsorManagers.sponsorId, sponsorId), eq(sponsorManagers.userId, targetUserId)),
            )
            .limit(1)
        )[0];

        if (existing) {
          res.json({
            manager: {
              id: existing.id,
              sponsorId,
              userId: targetUser.id,
              createdAt: existing.createdAt,
              name: targetUser.name,
              email: targetUser.email,
              role: targetUser.role,
              avatarColor: targetUser.avatarColor,
              avatarUrl: targetUser.avatarUrl || null,
              isBlocked: Boolean(targetUser.isBlocked),
            },
            alreadyAssigned: true,
          });
          return;
        }

        const nowIso = new Date().toISOString();
        const [created] = await db
          .insert(sponsorManagers)
          .values({
            sponsorId,
            userId: targetUserId,
            assignedById: req.user!.id,
            createdAt: nowIso,
          })
          .returning();

        await recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId: targetUser.id,
          category: 'governance',
          action: 'sponsor_manager_assigned',
          summary: `${req.user!.name} assigned ${targetUser.name} (${targetUser.email}) to manage partner "${sponsor.name}".`,
        });

        void sendPushToUsers(
          [targetUserId],
          {
            title: 'Partner Manager Role Granted',
            body: `You are now a manager for ${sponsor.name}. Tap to open the Partner Portal.`,
            tag: `partner-manager-${sponsorId}`,
            url: '/partner',
            alwaysShow: true,
          },
          {alwaysShow: true},
        ).catch(() => {});

        broadcastPartnerManagerUpdated({
          userId: targetUserId,
          sponsorId,
          sponsorName: sponsor.name,
          action: 'assigned',
        });

        res.status(201).json({
          manager: {
            id: created.id,
            sponsorId: created.sponsorId,
            userId: created.userId,
            createdAt: created.createdAt,
            name: targetUser.name,
            email: targetUser.email,
            role: targetUser.role,
            avatarColor: targetUser.avatarColor,
            avatarUrl: targetUser.avatarUrl || null,
            isBlocked: Boolean(targetUser.isBlocked),
          },
        });
      } catch (err) {
        console.error('Failed to assign sponsor manager:', err);
        res.status(500).json({error: 'Unable to assign partner manager right now.'});
      }
    },
  );

  app.delete(
    '/api/admin/sponsors/:id/managers/:userId',
    requireAuth,
    requireSponsorAssignmentRight,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const sponsorId = Number(req.params.id);
        const targetUserId = Number(req.params.userId);
        if (
          !Number.isInteger(sponsorId) ||
          sponsorId <= 0 ||
          !Number.isInteger(targetUserId) ||
          targetUserId <= 0
        ) {
          res.status(400).json({error: 'Invalid partner or user ID'});
          return;
        }

        const [sponsor, targetUser] = await Promise.all([
          db
            .select({id: sponsors.id, name: sponsors.name})
            .from(sponsors)
            .where(eq(sponsors.id, sponsorId))
            .limit(1)
            .then((r) => r[0] || null),
          db
            .select({id: users.id, name: users.name, email: users.email})
            .from(users)
            .where(eq(users.id, targetUserId))
            .limit(1)
            .then((r) => r[0] || null),
        ]);

        const deleted = await db
          .delete(sponsorManagers)
          .where(
            and(eq(sponsorManagers.sponsorId, sponsorId), eq(sponsorManagers.userId, targetUserId)),
          )
          .returning({id: sponsorManagers.id});

        if (deleted.length === 0) {
          res.status(404).json({error: 'Partnership assignment not found'});
          return;
        }

        await recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          targetUserId,
          category: 'governance',
          action: 'sponsor_manager_removed',
          summary: `${req.user!.name} removed ${targetUser?.name || `user #${targetUserId}`} from managing partner "${sponsor?.name || `#${sponsorId}`}".`,
        });

        broadcastPartnerManagerUpdated({
          userId: targetUserId,
          sponsorId,
          sponsorName: sponsor?.name || 'Partner',
          action: 'removed',
        });

        res.json({ok: true});
      } catch (err) {
        console.error('Failed to remove sponsor manager:', err);
        res.status(500).json({error: 'Unable to remove partner manager right now.'});
      }
    },
  );

  app.get(
    '/api/admin/users/:userId/sponsors',
    requireAuth,
    requireSponsorAssignmentRight,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const targetUserId = Number(req.params.userId);
        if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
          res.status(400).json({error: 'Invalid user ID'});
          return;
        }

        const [assignedRows, allSponsors] = await Promise.all([
          db
            .select({
              id: sponsorManagers.id,
              sponsorId: sponsorManagers.sponsorId,
              createdAt: sponsorManagers.createdAt,
              name: sponsors.name,
              slug: sponsors.slug,
              category: sponsors.category,
              tier: sponsors.tier,
              logoUrl: sponsors.logoUrl,
              isActive: sponsors.isActive,
            })
            .from(sponsorManagers)
            .innerJoin(sponsors, eq(sponsorManagers.sponsorId, sponsors.id))
            .where(eq(sponsorManagers.userId, targetUserId))
            .orderBy(asc(sponsors.name)),
          db
            .select({
              id: sponsors.id,
              name: sponsors.name,
              slug: sponsors.slug,
              category: sponsors.category,
              tier: sponsors.tier,
              logoUrl: sponsors.logoUrl,
              isActive: sponsors.isActive,
            })
            .from(sponsors)
            .orderBy(asc(sponsors.sortOrder), asc(sponsors.name)),
        ]);

        res.json({assignedSponsors: assignedRows, allSponsors});
      } catch (err) {
        console.error('Failed to load user partnerships:', err);
        res.status(500).json({error: 'Unable to load assigned partnerships.'});
      }
    },
  );

  // ---------------------------------------------------------------------------
  // Self-Service Partner Portal (strictly scoped to assigned sponsor_managers)
  // ---------------------------------------------------------------------------
  app.get(
    '/api/partner/me',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const userId = req.user!.id;
        const canManageAll =
          req.user!.role === 'admin' ||
          (req.user!.role === 'manager' && hasAdminRight(req.user, 'canManageSettings'));

        const links = await db
          .select({sponsorId: sponsorManagers.sponsorId})
          .from(sponsorManagers)
          .where(eq(sponsorManagers.userId, userId));

        const assignedIds = links.map((l) => l.sponsorId);
        if (assignedIds.length === 0) {
          res.json({
            isPartnerManager: false,
            canManageAllSponsors: canManageAll,
            sponsors: [],
            rooms: [],
            events: [],
            clock: getEatClockContext(),
            daypartPresets: DAYPART_WINDOWS,
          });
          return;
        }

        const clock = getEatClockContext();
        const [sponsorRows, campaignRows, roomRows, eventRows, todayImpressionsMap, activeEvents] =
          await Promise.all([
            db
              .select()
              .from(sponsors)
              .where(inArray(sponsors.id, assignedIds))
              .orderBy(asc(sponsors.sortOrder), asc(sponsors.name)),
            db
              .select()
              .from(sponsorAdCampaigns)
              .where(inArray(sponsorAdCampaigns.sponsorId, assignedIds))
              .orderBy(desc(sponsorAdCampaigns.isActive), desc(sponsorAdCampaigns.id)),
            db
              .select({
                id: departments.id,
                slug: departments.slug,
                name: departments.name,
                isGeneral: departments.isGeneral,
                roomType: departments.roomType,
              })
              .from(departments)
              .where(eq(departments.isBlocked, false))
              .orderBy(asc(departments.name)),
            db
              .select({
                id: centreEvents.id,
                title: centreEvents.title,
                category: centreEvents.category,
                eventDate: centreEvents.eventDate,
                isPublished: centreEvents.isPublished,
              })
              .from(centreEvents)
              .where(and(eq(centreEvents.isPublished, true), eq(centreEvents.isCancelled, false)))
              .orderBy(desc(centreEvents.eventDate), asc(centreEvents.title))
              .limit(40),
            loadTodayImpressionsMap(db, clock.date),
            loadActiveEventsContext(db, clock.date),
          ]);

        const sponsorMap = new Map(sponsorRows.map((s) => [s.id, s]));

        const enrichedSponsors = sponsorRows.map((row) => {
          const ownCampaigns = campaignRows
            .filter((c) => c.sponsorId === row.id)
            .map((c) => {
              const sponsor = sponsorMap.get(c.sponsorId);
              const todayImpressions = todayImpressionsMap.get(c.id) || 0;
              const check = sponsor
                ? evaluateCampaignEligibility(c, sponsor, {
                    clock,
                    placement: c.placement === 'inline' ? 'inline' : 'banner',
                    channelSlug: '',
                    audience: {
                      isAuthenticated: true,
                      role: 'citizen',
                      isVerifiedId: true,
                      countyHint: sponsor.county || '',
                      device: 'desktop',
                    },
                    activeEvents,
                    todayImpressions,
                  })
                : null;
              return {
                ...serializeCampaign(c),
                todayImpressions,
                isLiveNow: Boolean(sponsor?.isActive && c.isActive && check?.eligible),
              };
            });

          const totalImpressions = ownCampaigns.reduce((sum, c) => sum + (c.impressions || 0), 0);
          const totalClicks = ownCampaigns.reduce((sum, c) => sum + (c.clicks || 0), 0);

          return {
            ...serializePublicSponsor(row),
            campaignCount: ownCampaigns.length,
            activeCampaignCount: ownCampaigns.filter((c) => c.isActive).length,
            impressions: totalImpressions,
            clicks: totalClicks,
            ctr: totalImpressions > 0 ? Math.round((totalClicks / totalImpressions) * 1000) / 10 : 0,
            campaigns: ownCampaigns,
          };
        });

        res.json({
          isPartnerManager: enrichedSponsors.length > 0,
          canManageAllSponsors: canManageAll,
          sponsors: enrichedSponsors,
          rooms: roomRows,
          events: eventRows,
          clock,
          daypartPresets: DAYPART_WINDOWS,
        });
      } catch (err) {
        console.error('Failed to load partner portal overview:', err);
        res.status(500).json({error: 'Unable to load your partnership portal right now.'});
      }
    },
  );

  // Edit profile fields for an assigned partnership (strictly strips admin-only commercial fields).
  app.patch(
    '/api/partner/sponsors/:id',
    requireAuth,
    logoUpload.fields([
      {name: 'logo', maxCount: 1},
      {name: 'bannerImage', maxCount: 1},
    ]),
    async (req: AuthenticatedRequest, res: Response) => {
      const logoFile = getUploadedFieldFile(req, 'logo');
      const bannerFile = getUploadedFieldFile(req, 'bannerImage');
      const cleanup = () => {
        if (logoFile) deleteOldLogoFile(`/api/logos/${encodeURIComponent(logoFile.filename)}`);
        if (bannerFile) deleteOldLogoFile(`/api/logos/${encodeURIComponent(bannerFile.filename)}`);
      };

      try {
        const sponsorId = Number(req.params.id);
        if (!Number.isInteger(sponsorId) || sponsorId <= 0) {
          cleanup();
          res.status(400).json({error: 'Invalid partner ID'});
          return;
        }

        const isAllowed = await canUserManageSponsor(req.user!.id, sponsorId);
        if (!isAllowed) {
          cleanup();
          res.status(403).json({error: 'You are not assigned to manage this partnership.'});
          return;
        }

        const existing = (
          await db.select().from(sponsors).where(eq(sponsors.id, sponsorId)).limit(1)
        )[0];
        if (!existing) {
          cleanup();
          res.status(404).json({error: 'Partner not found'});
          return;
        }

        const body = (req.body || {}) as Record<string, unknown>;
        const name =
          body.name !== undefined ? String(body.name || '').trim().slice(0, 120) : existing.name;
        if (!name) {
          cleanup();
          res.status(400).json({error: 'Partner name is required.'});
          return;
        }

        const tagline =
          body.tagline !== undefined
            ? String(body.tagline || '').trim().slice(0, 180)
            : existing.tagline;
        const description =
          body.description !== undefined
            ? String(body.description || '').trim().slice(0, 2500)
            : existing.description;

        const check = validateCleanFields([
          {label: 'Name', value: name},
          {label: 'Tagline', value: tagline},
          {label: 'Description', value: description},
        ]);
        if (!check.allowed) {
          cleanup();
          res.status(400).json({error: check.reason});
          return;
        }

        let websiteUrl = existing.websiteUrl;
        if (body.websiteUrl !== undefined) {
          const rawWebsite = String(body.websiteUrl || '').trim();
          websiteUrl = rawWebsite ? normalizeSafeUrl(rawWebsite) : '';
          if (rawWebsite && !websiteUrl) {
            cleanup();
            res.status(400).json({error: 'Website URL must start with http:// or https://.'});
            return;
          }
        }

        let nextLogoUrl = existing.logoUrl;
        if (logoFile) {
          nextLogoUrl = `/api/logos/${encodeURIComponent(logoFile.filename)}`;
        } else if (parseBooleanInput(body.removeLogo, false)) {
          nextLogoUrl = null;
        }

        let nextBannerUrl = existing.bannerImageUrl;
        if (bannerFile) {
          nextBannerUrl = `/api/logos/${encodeURIComponent(bannerFile.filename)}`;
        } else if (parseBooleanInput(body.removeBannerImage, false)) {
          nextBannerUrl = null;
        }

        // Note: slug, tier, showOnCentrePage, isActive, and sortOrder are intentionally
        // excluded so partner managers cannot change commercial or visibility settings.
        const [updated] = await db
          .update(sponsors)
          .set({
            name,
            tagline,
            description,
            category:
              body.category !== undefined
                ? normalizeSponsorCategory(body.category)
                : existing.category,
            logoUrl: nextLogoUrl,
            bannerImageUrl: nextBannerUrl,
            websiteUrl,
            contactPhone:
              body.contactPhone !== undefined
                ? String(body.contactPhone || '').trim().slice(0, 40)
                : existing.contactPhone,
            contactEmail:
              body.contactEmail !== undefined
                ? normalizeEmail(body.contactEmail)
                : existing.contactEmail,
            location:
              body.location !== undefined
                ? String(body.location || '').trim().slice(0, 180)
                : existing.location,
            county:
              body.county !== undefined
                ? String(body.county || '').trim().slice(0, 80)
                : existing.county,
            accentColor:
              body.accentColor !== undefined
                ? normalizeHexAccent(body.accentColor, existing.accentColor || '#059669')
                : existing.accentColor,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(sponsors.id, existing.id))
          .returning();

        if (nextLogoUrl !== existing.logoUrl && existing.logoUrl) {
          deleteOldLogoFile(existing.logoUrl);
        }
        if (nextBannerUrl !== existing.bannerImageUrl && existing.bannerImageUrl) {
          deleteOldLogoFile(existing.bannerImageUrl);
        }

        await recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          category: 'governance',
          action: 'partner_sponsor_updated',
          summary: `Partner manager ${req.user!.name} updated partnership profile "${updated.name}".`,
        });

        res.json({sponsor: serializePublicSponsor(updated)});
      } catch (err) {
        cleanup();
        console.error('Failed to update partner profile:', err);
        res.status(500).json({error: 'Unable to update partnership profile right now.'});
      }
    },
  );

  // Create a campaign for an assigned partnership (commercial weights locked server-side).
  app.post(
    '/api/partner/sponsors/:id/campaigns',
    requireAuth,
    logoUpload.fields([{name: 'image', maxCount: 1}]),
    async (req: AuthenticatedRequest, res: Response) => {
      const imageFile = getUploadedFieldFile(req, 'image');
      const cleanup = () => {
        if (imageFile) deleteOldLogoFile(`/api/logos/${encodeURIComponent(imageFile.filename)}`);
      };

      try {
        const sponsorId = Number(req.params.id);
        if (!Number.isInteger(sponsorId) || sponsorId <= 0) {
          cleanup();
          res.status(400).json({error: 'Invalid partner ID'});
          return;
        }

        const isAllowed = await canUserManageSponsor(req.user!.id, sponsorId);
        if (!isAllowed) {
          cleanup();
          res.status(403).json({error: 'You are not assigned to manage this partnership.'});
          return;
        }

        const sponsor = (
          await db.select().from(sponsors).where(eq(sponsors.id, sponsorId)).limit(1)
        )[0];
        if (!sponsor) {
          cleanup();
          res.status(404).json({error: 'Partner not found'});
          return;
        }

        const body = (req.body || {}) as Record<string, unknown>;
        const title = String(body.title || '').trim().slice(0, 120);
        const headline = String(body.headline || '').trim().slice(0, 140);
        const adBody = String(body.body || '').trim().slice(0, 400);
        const ctaLabel = String(body.ctaLabel || 'Learn more').trim().slice(0, 40) || 'Learn more';

        if (!title || !headline) {
          cleanup();
          res.status(400).json({error: 'Campaign title and headline are required.'});
          return;
        }

        const contextNote = String(body.contextNote || '').trim().slice(0, 40);
        const check = validateCleanFields([
          {label: 'Title', value: title},
          {label: 'Headline', value: headline},
          {label: 'Message', value: adBody},
          {label: 'Context badge', value: contextNote},
        ]);
        if (!check.allowed) {
          cleanup();
          res.status(400).json({error: check.reason});
          return;
        }

        const rawTargetUrl = String(body.targetUrl || '').trim();
        const targetUrl = rawTargetUrl ? normalizeSafeUrl(rawTargetUrl) : '';
        if (rawTargetUrl && !targetUrl) {
          cleanup();
          res.status(400).json({error: 'Target URL must start with http://, https://, or /.'});
          return;
        }

        const daypart = normalizeAdDaypart(body.daypart);
        const startMinute =
          daypart === 'custom'
            ? (parseHHMMToMinutes(body.startTime ?? body.startMinute) ?? 11 * 60 + 30)
            : null;
        const endMinute =
          daypart === 'custom'
            ? (parseHHMMToMinutes(body.endTime ?? body.endMinute) ?? 15 * 60)
            : null;

        const nowIso = new Date().toISOString();
        const [created] = await db
          .insert(sponsorAdCampaigns)
          .values({
            sponsorId,
            title,
            headline,
            body: adBody,
            ctaLabel,
            targetUrl,
            imageUrl: imageFile ? `/api/logos/${encodeURIComponent(imageFile.filename)}` : null,
            placement: normalizeAdPlacement(body.placement),
            daypart,
            startMinute,
            endMinute,
            daysOfWeek: JSON.stringify(parseDaysOfWeekJson(body.daysOfWeek)),
            targetChannelSlugs: JSON.stringify(parseChannelSlugsJson(body.targetChannelSlugs)),
            // Locked commercial defaults for partner-created campaigns.
            priority: 50,
            startDate: parseOptionalDate(body.startDate),
            endDate: parseOptionalDate(body.endDate),
            dateMode: normalizeAdDateMode(body.dateMode),
            targetHolidayKeys: JSON.stringify(parseHolidayKeysJson(body.targetHolidayKeys)),
            targetMoments: JSON.stringify(parseMomentKeysJson(body.targetMoments)),
            includeHolidayEve: parseBooleanInput(body.includeHolidayEve, false),
            specificDates: JSON.stringify(parseSpecificDatesJson(body.specificDates)),
            targetAudiences: JSON.stringify(parseAudienceSegmentsJson(body.targetAudiences)),
            targetCounties: JSON.stringify(parseCountiesJson(body.targetCounties)),
            targetRoomTypes: JSON.stringify(parseRoomTypesJson(body.targetRoomTypes)),
            targetEventMode: normalizeAdEventMode(body.targetEventMode),
            targetEventIds: JSON.stringify(parseEventIdsJson(body.targetEventIds)),
            targetEventCategories: JSON.stringify(parseEventCategoriesJson(body.targetEventCategories)),
            boostWhenEventPartner: true,
            rotationWeight: 1,
            dailyImpressionCap: null,
            contextNote,
            isActive: parseBooleanInput(body.isActive, true),
            impressions: 0,
            clicks: 0,
            createdAt: nowIso,
            updatedAt: nowIso,
          })
          .returning();

        await recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          category: 'governance',
          action: 'partner_campaign_created',
          summary: `Partner manager ${req.user!.name} created campaign "${created.title}" for "${sponsor.name}".`,
        });

        res.status(201).json({campaign: serializeCampaign(created)});
      } catch (err) {
        cleanup();
        console.error('Failed to create partner campaign:', err);
        res.status(500).json({error: 'Unable to create campaign right now.'});
      }
    },
  );

  // Update a campaign owned by an assigned partnership (strict ownership + stripped commercial fields).
  app.patch(
    '/api/partner/campaigns/:campaignId',
    requireAuth,
    logoUpload.fields([{name: 'image', maxCount: 1}]),
    async (req: AuthenticatedRequest, res: Response) => {
      const imageFile = getUploadedFieldFile(req, 'image');
      const cleanup = () => {
        if (imageFile) deleteOldLogoFile(`/api/logos/${encodeURIComponent(imageFile.filename)}`);
      };

      try {
        const campaignId = Number(req.params.campaignId);
        if (!Number.isInteger(campaignId) || campaignId <= 0) {
          cleanup();
          res.status(400).json({error: 'Invalid campaign ID'});
          return;
        }
        const existing = (
          await db
            .select()
            .from(sponsorAdCampaigns)
            .where(eq(sponsorAdCampaigns.id, campaignId))
            .limit(1)
        )[0];
        if (!existing) {
          cleanup();
          res.status(404).json({error: 'Campaign not found'});
          return;
        }

        const isAllowed = await canUserManageSponsor(req.user!.id, existing.sponsorId);
        if (!isAllowed) {
          cleanup();
          res.status(403).json({error: 'You are not assigned to manage this campaign.'});
          return;
        }

        const body = (req.body || {}) as Record<string, unknown>;
        const title =
          body.title !== undefined ? String(body.title || '').trim().slice(0, 120) : existing.title;
        const headline =
          body.headline !== undefined
            ? String(body.headline || '').trim().slice(0, 140)
            : existing.headline;
        const adBody =
          body.body !== undefined ? String(body.body || '').trim().slice(0, 400) : existing.body;

        if (!title || !headline) {
          cleanup();
          res.status(400).json({error: 'Campaign title and headline are required.'});
          return;
        }

        const contextNote =
          body.contextNote !== undefined
            ? String(body.contextNote || '').trim().slice(0, 40)
            : existing.contextNote;

        const check = validateCleanFields([
          {label: 'Title', value: title},
          {label: 'Headline', value: headline},
          {label: 'Message', value: adBody},
          {label: 'Context badge', value: contextNote},
        ]);
        if (!check.allowed) {
          cleanup();
          res.status(400).json({error: check.reason});
          return;
        }

        let targetUrl = existing.targetUrl;
        if (body.targetUrl !== undefined) {
          const rawTargetUrl = String(body.targetUrl || '').trim();
          targetUrl = rawTargetUrl ? normalizeSafeUrl(rawTargetUrl) : '';
          if (rawTargetUrl && !targetUrl) {
            cleanup();
            res.status(400).json({error: 'Target URL must start with http://, https://, or /.'});
            return;
          }
        }

        const daypart = body.daypart !== undefined ? normalizeAdDaypart(body.daypart) : existing.daypart;
        const startMinute =
          daypart === 'custom'
            ? (parseHHMMToMinutes(body.startTime ?? body.startMinute) ?? existing.startMinute ?? 11 * 60 + 30)
            : null;
        const endMinute =
          daypart === 'custom'
            ? (parseHHMMToMinutes(body.endTime ?? body.endMinute) ?? existing.endMinute ?? 15 * 60)
            : null;

        let nextImageUrl = existing.imageUrl;
        if (imageFile) {
          nextImageUrl = `/api/logos/${encodeURIComponent(imageFile.filename)}`;
        } else if (parseBooleanInput(body.removeImage, false)) {
          nextImageUrl = null;
        }

        // sponsorId, priority, rotationWeight, and dailyImpressionCap are intentionally
        // excluded so partner managers cannot reassign or boost commercial settings.
        const [updated] = await db
          .update(sponsorAdCampaigns)
          .set({
            title,
            headline,
            body: adBody,
            ctaLabel:
              body.ctaLabel !== undefined
                ? String(body.ctaLabel || 'Learn more').trim().slice(0, 40) || 'Learn more'
                : existing.ctaLabel,
            targetUrl,
            imageUrl: nextImageUrl,
            placement:
              body.placement !== undefined
                ? normalizeAdPlacement(body.placement)
                : existing.placement,
            daypart,
            startMinute,
            endMinute,
            daysOfWeek:
              body.daysOfWeek !== undefined
                ? JSON.stringify(parseDaysOfWeekJson(body.daysOfWeek))
                : existing.daysOfWeek,
            targetChannelSlugs:
              body.targetChannelSlugs !== undefined
                ? JSON.stringify(parseChannelSlugsJson(body.targetChannelSlugs))
                : existing.targetChannelSlugs,
            startDate:
              body.startDate !== undefined ? parseOptionalDate(body.startDate) : existing.startDate,
            endDate:
              body.endDate !== undefined ? parseOptionalDate(body.endDate) : existing.endDate,
            dateMode:
              body.dateMode !== undefined ? normalizeAdDateMode(body.dateMode) : existing.dateMode,
            targetHolidayKeys:
              body.targetHolidayKeys !== undefined
                ? JSON.stringify(parseHolidayKeysJson(body.targetHolidayKeys))
                : existing.targetHolidayKeys,
            targetMoments:
              body.targetMoments !== undefined
                ? JSON.stringify(parseMomentKeysJson(body.targetMoments))
                : existing.targetMoments,
            includeHolidayEve:
              body.includeHolidayEve !== undefined
                ? parseBooleanInput(body.includeHolidayEve, existing.includeHolidayEve)
                : existing.includeHolidayEve,
            specificDates:
              body.specificDates !== undefined
                ? JSON.stringify(parseSpecificDatesJson(body.specificDates))
                : existing.specificDates,
            targetAudiences:
              body.targetAudiences !== undefined
                ? JSON.stringify(parseAudienceSegmentsJson(body.targetAudiences))
                : existing.targetAudiences,
            targetCounties:
              body.targetCounties !== undefined
                ? JSON.stringify(parseCountiesJson(body.targetCounties))
                : existing.targetCounties,
            targetRoomTypes:
              body.targetRoomTypes !== undefined
                ? JSON.stringify(parseRoomTypesJson(body.targetRoomTypes))
                : existing.targetRoomTypes,
            targetEventMode:
              body.targetEventMode !== undefined
                ? normalizeAdEventMode(body.targetEventMode)
                : existing.targetEventMode,
            targetEventIds:
              body.targetEventIds !== undefined
                ? JSON.stringify(parseEventIdsJson(body.targetEventIds))
                : existing.targetEventIds,
            targetEventCategories:
              body.targetEventCategories !== undefined
                ? JSON.stringify(parseEventCategoriesJson(body.targetEventCategories))
                : existing.targetEventCategories,
            contextNote,
            isActive:
              body.isActive !== undefined
                ? parseBooleanInput(body.isActive, existing.isActive)
                : existing.isActive,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(sponsorAdCampaigns.id, existing.id))
          .returning();

        if (nextImageUrl !== existing.imageUrl && existing.imageUrl) {
          deleteOldLogoFile(existing.imageUrl);
        }

        await recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          category: 'governance',
          action: 'partner_campaign_updated',
          summary: `Partner manager ${req.user!.name} updated campaign "${updated.title}".`,
        });

        res.json({campaign: serializeCampaign(updated)});
      } catch (err) {
        cleanup();
        console.error('Failed to update partner campaign:', err);
        res.status(500).json({error: 'Unable to update campaign right now.'});
      }
    },
  );

  // Delete a campaign owned by an assigned partnership.
  app.delete(
    '/api/partner/campaigns/:campaignId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const campaignId = Number(req.params.campaignId);
        if (!Number.isInteger(campaignId) || campaignId <= 0) {
          res.status(400).json({error: 'Invalid campaign ID'});
          return;
        }
        const existing = (
          await db
            .select()
            .from(sponsorAdCampaigns)
            .where(eq(sponsorAdCampaigns.id, campaignId))
            .limit(1)
        )[0];
        if (!existing) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }

        const isAllowed = await canUserManageSponsor(req.user!.id, existing.sponsorId);
        if (!isAllowed) {
          res.status(403).json({error: 'You are not assigned to delete this campaign.'});
          return;
        }

        await db.delete(sponsorAdCampaigns).where(eq(sponsorAdCampaigns.id, campaignId));
        if (existing.imageUrl) deleteOldLogoFile(existing.imageUrl);

        await recordComplianceAudit({
          req,
          actorUserId: req.user!.id,
          category: 'governance',
          action: 'partner_campaign_deleted',
          summary: `Partner manager ${req.user!.name} deleted campaign "${existing.title}".`,
        });

        res.json({ok: true});
      } catch (err) {
        console.error('Failed to delete partner campaign:', err);
        res.status(500).json({error: 'Unable to delete campaign right now.'});
      }
    },
  );
}
