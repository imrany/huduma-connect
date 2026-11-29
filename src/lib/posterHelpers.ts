import type {AppBranding, PosterSavedConfig} from './api.ts';
import type {CachedChannel} from './offlineDb.ts';
import type {PosterRenderData} from './posterCanvas.ts';

export type PosterTargetMode = 'centre' | 'department';

export interface PosterDefaults {
  headline: string;
  briefInfo: string;
  placementSubtitle: string;
  showContactFooter: boolean;
}

export function getPosterDefaults(
  posterMode: PosterTargetMode,
  activeDept: CachedChannel | null,
  branding?: AppBranding,
): PosterDefaults {
  if (posterMode === 'centre') {
    const centerTitle = branding?.centerName || 'Huduma Centre';
    return {
      headline: 'Join Our Digital Service Hub',
      briefInfo: `Connect directly with ${centerTitle} reception and agency counters on Huduma Hub. Ask questions in the public lobby, join specific department desks, and attach documents without waiting in line.`,
      placementSubtitle: branding?.centerLocation
        ? `${branding.centerLocation} · Main Entrance`
        : 'Main Entrance Reception',
      showContactFooter: true,
    };
  }
  if (activeDept) {
    const counterStr = activeDept.counterNumber
      ? `Counter ${activeDept.counterNumber.replace(/^counter\s+/i, '')}`
      : 'Service Desk';
    return {
      headline: `Chat Directly with ${activeDept.name}`,
      briefInfo: activeDept.servicesOffered
        ? `${activeDept.description} Services: ${activeDept.servicesOffered}`
        : activeDept.description ||
          `Scan to open a private 1-to-1 inquiry room with ${activeDept.name} officers.`,
      placementSubtitle: [
        counterStr,
        activeDept.floorWing,
        activeDept.officeLocation || branding?.centerLocation,
      ]
        .filter(Boolean)
        .join(' · '),
      showContactFooter: true,
    };
  }
  return {
    headline: '',
    briefInfo: '',
    placementSubtitle: '',
    showContactFooter: true,
  };
}

export function buildPosterRenderData(params: {
  posterMode: PosterTargetMode;
  activeDept: CachedChannel | null;
  branding?: AppBranding;
  savedConfig?: PosterSavedConfig | null;
  customHeadline?: string;
  customBriefInfo?: string;
  customPlacementSubtitle?: string;
}): PosterRenderData {
  const {
    posterMode,
    activeDept,
    branding,
    savedConfig,
    customHeadline,
    customBriefInfo,
    customPlacementSubtitle,
  } = params;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const centreName = branding?.centerName || 'Huduma Centre';
  const defaults = getPosterDefaults(posterMode, activeDept, branding);

  const headline = (customHeadline ?? savedConfig?.headline ?? defaults.headline).trim();
  const briefInfo = (customBriefInfo ?? savedConfig?.briefInfo ?? defaults.briefInfo).trim();
  const placementSubtitle = (
    customPlacementSubtitle ??
    savedConfig?.placementSubtitle ??
    defaults.placementSubtitle
  ).trim();

  if (posterMode === 'department' && activeDept) {
    const accentColor = activeDept.accentColor || '#DC2626';
    return {
      mode: 'department',
      kicker: `${activeDept.shortCode} Service Counter · ${centreName}`,
      title: activeDept.name,
      subtitle: placementSubtitle,
      briefInfo:
        briefInfo ||
        activeDept.description ||
        `Open a private 1-to-1 chat with ${activeDept.name}.`,
      placementLabel: headline || `Chat Directly with ${activeDept.name}`,
      scanTargetUrl: `${origin}/register?mode=citizen&join=${encodeURIComponent(activeDept.slug)}`,
      scanStepThree: `Join ${activeDept.shortCode} Chat Room`,
      footerLeft:
        [
          activeDept.serviceHours ? `Hours: ${activeDept.serviceHours}` : '',
          activeDept.companyPhone || branding?.supportPhone || '',
        ]
          .filter(Boolean)
          .join(' · ') || centreName,
      footerRight: activeDept.companyEmail || branding?.supportEmail || 'Private 1-to-1 Inquiry',
      logoUrl: activeDept.logoUrl || branding?.logoUrl || null,
      fallbackCode: activeDept.shortCode || 'DEPT',
      accentColor,
    };
  }

  return {
    mode: 'centre',
    kicker: 'Huduma Centre Entrance · Digital Service Access',
    title: centreName,
    subtitle: placementSubtitle,
    briefInfo:
      briefInfo ||
      `Welcome to ${centreName}. Scan to register or sign in to our Huduma Hub.`,
    placementLabel: headline || 'Join Our Huduma Hub',
    scanTargetUrl: `${origin}/register?mode=citizen`,
    scanStepThree: `Join ${centreName}`,
    footerLeft:
      [branding?.centerLocation || '', branding?.supportPhone || '']
        .filter(Boolean)
        .join(' · ') || 'Public Service Hub',
    footerRight: branding?.supportEmail || 'Public Lobby & Department Desks',
    logoUrl: branding?.logoUrl || null,
    fallbackCode: 'HC',
    accentColor: '#DC2626',
  };
}
