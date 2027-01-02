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
      headline: 'Check Requirements Before You Queue',
      briefInfo: `Scan to open the ${centerTitle} Service Directory on Huduma Guide. Browse every agency counter, check required documents, confirm Service Charter timelines, and verify official cashless eCitizen fees — no sign-in required.`,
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
      headline: `${activeDept.name} Checklist & Fees`,
      briefInfo: activeDept.servicesOffered
        ? `${activeDept.description} Services: ${activeDept.servicesOffered}`
        : activeDept.description ||
          `Scan to view ${activeDept.name} offered services, required documents, turnaround timelines, and official fees.`,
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
        `Scan to inspect required documents and Service Charter fees for ${activeDept.name}.`,
      placementLabel: headline || `${activeDept.name} Checklist & Fees`,
      scanTargetUrl: `${origin}/departments/${encodeURIComponent(activeDept.slug)}`,
      scanStepThree: `View ${activeDept.shortCode} Requirements`,
      footerLeft:
        [
          activeDept.serviceHours ? `Hours: ${activeDept.serviceHours}` : '',
          activeDept.companyPhone || branding?.supportPhone || '',
        ]
          .filter(Boolean)
          .join(' · ') || centreName,
      footerRight: activeDept.companyEmail || branding?.supportEmail || 'Service Charter Directory',
      logoUrl: activeDept.logoUrl || branding?.logoUrl || null,
      fallbackCode: activeDept.shortCode || 'DEPT',
      accentColor,
    };
  }

  return {
    mode: 'centre',
    kicker: 'Huduma Centre Entrance · Service Directory',
    title: centreName,
    subtitle: placementSubtitle,
    briefInfo:
      briefInfo ||
      `Welcome to ${centreName}. Scan to check required documents, turnaround timelines, and official fees on Huduma Guide.`,
    placementLabel: headline || 'Check Requirements Before You Queue',
    scanTargetUrl: `${origin}/centre`,
    scanStepThree: 'Open Service Directory',
    footerLeft:
      [branding?.centerLocation || '', branding?.supportPhone || '']
        .filter(Boolean)
        .join(' · ') || 'Public Service Directory',
    footerRight: branding?.supportEmail || 'Cashless via eCitizen · Helpline 1919',
    logoUrl: branding?.logoUrl || null,
    fallbackCode: 'HG',
    accentColor: '#DC2626',
  };
}
