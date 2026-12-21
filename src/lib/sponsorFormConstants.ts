import type {
  AdAudienceSegment,
  AdDateMode,
  AdDaypart,
  AdEventMode,
  AdPlacement,
  SponsorCategory,
  SponsorTier,
} from './api.ts';

export const SPONSOR_CATEGORIES: SponsorCategory[] = [
  'Restaurant & Food',
  'Banking & Finance',
  'Telecom',
  'Health & Pharmacy',
  'Transport & Mobility',
  'Education',
  'Retail',
  'Civic Partner',
  'Other',
];

export const SPONSOR_TIERS: Array<{value: SponsorTier; label: string; hint: string}> = [
  {value: 'platinum', label: 'Platinum', hint: 'Highest priority (+30)'},
  {value: 'gold', label: 'Gold', hint: 'Strong boost (+20)'},
  {value: 'silver', label: 'Silver', hint: 'Standard boost (+10)'},
  {value: 'community', label: 'Community', hint: 'Baseline partner'},
];

export const DAYPART_OPTIONS: Array<{value: AdDaypart; label: string; hours: string}> = [
  {value: 'all_day', label: 'All day', hours: '00:00–23:59'},
  {value: 'breakfast', label: 'Breakfast / Morning', hours: '05:30–10:30'},
  {value: 'lunch', label: 'Lunch', hours: '11:30–15:00'},
  {value: 'afternoon', label: 'Afternoon', hours: '15:00–17:30'},
  {value: 'evening', label: 'Evening', hours: '17:30–21:30'},
  {value: 'night', label: 'Night / Late', hours: '21:30–05:30'},
  {value: 'custom', label: 'Custom window', hours: 'Set HH:MM–HH:MM'},
];

export const WEEKDAYS: Array<{value: number; short: string; label: string}> = [
  {value: 0, short: 'Sun', label: 'Sunday'},
  {value: 1, short: 'Mon', label: 'Monday'},
  {value: 2, short: 'Tue', label: 'Tuesday'},
  {value: 3, short: 'Wed', label: 'Wednesday'},
  {value: 4, short: 'Thu', label: 'Thursday'},
  {value: 5, short: 'Fri', label: 'Friday'},
  {value: 6, short: 'Sat', label: 'Saturday'},
];

export const DATE_MODE_OPTIONS: Array<{value: AdDateMode; label: string; hint: string}> = [
  {value: 'any', label: 'Any date', hint: 'Normal schedule'},
  {value: 'weekdays_only', label: 'Working weekdays only', hint: 'Skips weekends & holidays'},
  {value: 'weekends_only', label: 'Weekends only', hint: 'Sat & Sun'},
  {value: 'holidays_only', label: 'Kenyan public holidays only', hint: 'Optional holiday selection'},
  {value: 'non_holidays_only', label: 'Pause on public holidays', hint: 'Normal days only'},
  {value: 'specific_dates', label: 'Specific dates only', hint: 'Exact YYYY-MM-DD list'},
];

export const EVENT_MODE_OPTIONS: Array<{value: AdEventMode; label: string}> = [
  {value: 'any', label: 'Any day (auto-boost if event partner)'},
  {value: 'during_event', label: 'Only during a centre event today'},
  {value: 'event_partner_only', label: 'Only when sponsor backs an event'},
  {value: 'specific_events', label: 'Only for selected events'},
];

export const ROOM_TYPE_OPTIONS: Array<{value: 'general' | 'department' | 'custom'; label: string}> =
  [
    {value: 'general', label: 'General lobby'},
    {value: 'department', label: 'Departments'},
    {value: 'custom', label: 'Custom rooms'},
  ];

export const EMPTY_SPONSOR_FORM = {
  name: '',
  slug: '',
  tagline: '',
  description: '',
  category: 'Restaurant & Food' as SponsorCategory,
  tier: 'gold' as SponsorTier,
  websiteUrl: '',
  contactPhone: '',
  contactEmail: '',
  location: '',
  county: '',
  accentColor: '#059669',
  sortOrder: '0',
  showOnCentrePage: true,
  isActive: true,
  removeLogo: false,
  removeBannerImage: false,
};

export const EMPTY_CAMPAIGN_FORM = {
  sponsorId: '',
  title: '',
  headline: '',
  body: '',
  ctaLabel: 'Learn more',
  targetUrl: '',
  placement: 'both' as AdPlacement,
  daypart: 'lunch' as AdDaypart,
  startTime: '11:30',
  endTime: '15:00',
  daysOfWeek: [0, 1, 2, 3, 4, 5, 6] as number[],
  targetChannelSlugs: [] as string[],
  priority: '60',
  startDate: '',
  endDate: '',
  dateMode: 'any' as AdDateMode,
  targetHolidayKeys: [] as string[],
  targetMoments: [] as string[],
  includeHolidayEve: false,
  specificDatesText: '',
  targetAudiences: [] as AdAudienceSegment[],
  targetCountiesText: '',
  targetRoomTypes: [] as Array<'general' | 'department' | 'custom'>,
  targetEventMode: 'any' as AdEventMode,
  targetEventIds: [] as number[],
  targetEventCategories: [] as string[],
  boostWhenEventPartner: true,
  rotationWeight: '1',
  dailyImpressionCap: '',
  contextNote: '',
  isActive: true,
  removeImage: false,
};

export function tierBadgeClass(tier: SponsorTier): string {
  switch (tier) {
    case 'platinum':
      return 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900';
    case 'gold':
      return 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300';
    case 'silver':
      return 'bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200';
    default:
      return 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300';
  }
}

export function tierLabel(tier: SponsorTier): string {
  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

export function formatDayList(days: number[]): string {
  if (!days || days.length === 0 || days.length === 7) return 'Every day';
  const sorted = [...days].sort((a, b) => a - b);
  return sorted.map((d) => WEEKDAYS.find((w) => w.value === d)?.short ?? String(d)).join(', ');
}

export function deriveSlugPreview(rawSlug: string, name: string): string {
  const source = (rawSlug.trim() || name.trim()).toLowerCase();
  const cleaned = source
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || 'partner-slug';
}
