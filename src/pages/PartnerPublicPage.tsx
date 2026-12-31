import {useQuery} from '@tanstack/react-query';
import {Link, useParams} from '@tanstack/react-router';
import {
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  Globe,
  Handshake,
  Mail,
  MapPin,
  Phone,
} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Card} from '../components/ui/card.tsx';
import {Skeleton} from '../components/ui/skeleton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api, type SponsorTier} from '../lib/api.ts';
import {hasAdminRight} from '../lib/permissions.ts';
import {useDocumentSeo} from '../lib/seo.ts';

function safeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function tierDisplay(tier: SponsorTier): string {
  if (tier === 'platinum') return 'Platinum partner';
  if (tier === 'gold') return 'Gold partner';
  if (tier === 'silver') return 'Silver partner';
  return 'Community partner';
}

function formatHost(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
}

export const PartnerPublicPage: React.FC = () => {
  const {slug} = useParams({from: '/partners/$slug'});
  const [logoFailed, setLogoFailed] = useState(false);
  const [failedPartnerLogos, setFailedPartnerLogos] = useState<Record<number, boolean>>({});
  const [copiedField, setCopiedField] = useState<'phone' | 'email' | null>(null);

  useEffect(() => {
    setLogoFailed(false);
    setCopiedField(null);
  }, [slug]);

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const {data, isLoading, isError} = useQuery({
    queryKey: ['public-partner', slug],
    queryFn: () => api.getPublicPartnerDetail(slug),
    retry: 1,
  });

  const {user} = useHuduma();

  const {data: partnerAccess} = useQuery({
    queryKey: ['partner-portal-me', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getMyPartnerOverview(),
    staleTime: 60_000,
    retry: false,
  });

  const branding = bootstrap?.branding;
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);
  const partner = data?.partner;
  const promotions = data?.promotions || [];
  const otherPartners = data?.otherPartners || [];
  const accent = partner?.accentColor || '#059669';
  const websiteHref = safeExternalUrl(partner?.websiteUrl);
  const isAssignedToThisPartner = Boolean(
    partner && partnerAccess?.sponsors.some((s) => s.id === partner.id),
  );
  const canEditInAdmin = Boolean(
    user && (user.role === 'admin' || (user.role === 'manager' && hasAdminRight(user, 'canManageSettings'))),
  );
  const centerName = branding?.centerName || 'Huduma Centre';

  useDocumentSeo(
    {
      title: partner ? `${partner.name} — Huduma Partner` : 'Partner — Huduma Guide',
      description:
        partner?.tagline ||
        partner?.description?.slice(0, 155) ||
        `Verified sponsor supporting citizen services at ${centerName}.`,
      path: `/partners/${slug}`,
      image: partner?.bannerImageUrl || partner?.logoUrl || '/og-image.png',
    },
    `/partners/${slug}`,
  );

  const handleCopy = async (field: 'phone' | 'email', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((current) => (current === field ? null : current));
      }, 2000);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col">
        <SiteHeader
          branding={branding}
          activeTab="none"
          isFirstRunSetup={isFirstRunSetup}
          floating
          hideExplore
        />
        <main
          className="mx-auto w-full max-w-6xl flex-1 px-4 pt-20 pb-12 sm:px-6 lg:pt-24 lg:pb-16"
          role="status"
          aria-busy="true"
          aria-label="Loading partner profile"
        >
          <Skeleton className="h-64 rounded-2xl" />
          <div className="mt-7 grid gap-6 lg:grid-cols-3">
            <Skeleton className="h-52 rounded-xl lg:col-span-2" />
            <Skeleton className="h-52 rounded-xl" />
          </div>
        </main>
        <SiteFooter branding={branding} />
      </div>
    );
  }

  if (isError || !partner) {
    return (
      <div className="flex min-h-screen flex-col">
        <SiteHeader
          branding={branding}
          activeTab="none"
          isFirstRunSetup={isFirstRunSetup}
          floating
          hideExplore
        />
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 pt-24 pb-20 text-center">
          <Handshake className="h-10 w-10 text-neutral-400" aria-hidden />
          <h1
            className="mt-4 font-display text-2xl font-bold text-black dark:text-white"
            style={{textWrap: 'balance'}}
          >
            Partner profile unavailable
          </h1>
          <p className="mt-2 max-w-md text-sm text-neutral-600 dark:text-neutral-400">
            This partner profile may have been updated or is no longer active on {centerName}.
          </p>
          <Link
            to="/centre"
            className="mt-6 inline-flex h-9 items-center gap-1.5 rounded-lg border border-black bg-black px-4 text-xs font-semibold whitespace-nowrap text-white transition hover:bg-white hover:text-black focus-visible:bg-white focus-visible:text-black dark:border-white dark:bg-white dark:text-black dark:hover:bg-black dark:hover:text-white dark:focus-visible:bg-black dark:focus-visible:text-white"
          >
            <span>Explore {centerName}</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </main>
        <SiteFooter branding={branding} />
      </div>
    );
  }

  const locationSummary = [partner.location, partner.county].filter(Boolean).join(', ');
  const hasContactDetails = Boolean(
    locationSummary || partner.contactPhone || partner.contactEmail || websiteHref,
  );

  return (
    <div className="flex min-h-screen flex-col text-black dark:text-neutral-100">
      <SiteHeader
        branding={branding}
        activeTab="none"
        isFirstRunSetup={isFirstRunSetup}
        floating
        hideExplore
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-20 pb-12 sm:px-6 lg:pt-24 lg:pb-16">
        {/* Partner Hero */}
        <section className="relative flex min-h-[236px] flex-col justify-end overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-950 text-white sm:min-h-[268px] dark:border-neutral-800">
          {partner.bannerImageUrl ? (
            <MediaImage
              src={partner.bannerImageUrl}
              alt=""
              referrerPolicy="no-referrer"
              wrapperClassName="absolute inset-0 h-full w-full"
              className="h-full w-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="absolute inset-0"
              style={{
                background: `linear-gradient(135deg, ${accent} 0%, #0f172a 72%)`,
              }}
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/25"
          />

          <div className="relative z-10 flex flex-col gap-5 p-6 sm:flex-row sm:items-end sm:justify-between sm:p-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-5">
              {partner.logoUrl && !logoFailed ? (
                <MediaImage
                  src={partner.logoUrl}
                  alt={partner.name}
                  referrerPolicy="no-referrer"
                  wrapperClassName="h-20 w-20 shrink-0 rounded-xl border border-white/25 bg-white p-2 shadow-lg sm:h-24 sm:w-24"
                  onError={() => setLogoFailed(true)}
                  className="h-full w-full object-contain"
                />
              ) : (
                <div
                  className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-white/25 font-display text-2xl font-bold text-white shadow-lg sm:h-24 sm:w-24"
                  style={{backgroundColor: accent}}
                >
                  {partner.name.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-neutral-200">
                  <span className="font-semibold text-white">{tierDisplay(partner.tier)}</span>
                  <span aria-hidden="true" className="text-white/45">
                    ·
                  </span>
                  <span>{partner.category}</span>
                  {locationSummary && (
                    <>
                      <span aria-hidden="true" className="text-white/45">
                        ·
                      </span>
                      <span>{locationSummary}</span>
                    </>
                  )}
                </div>

                <h1
                  className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-4xl"
                  style={{textWrap: 'balance'}}
                >
                  {partner.name}
                </h1>

                {partner.tagline && (
                  <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-neutral-200">
                    {partner.tagline}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-end">
              {isAssignedToThisPartner && (
                <Link
                  to="/partner"
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-white/35 bg-black/55 px-3.5 text-xs font-semibold whitespace-nowrap text-white backdrop-blur transition hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white [@media(pointer:coarse)]:min-h-[40px]"
                >
                  <Handshake className="h-3.5 w-3.5" aria-hidden />
                  <span>Manage partnership</span>
                </Link>
              )}
              {!isAssignedToThisPartner && canEditInAdmin && (
                <Link
                  to="/admin/sponsors/$sponsorId/edit"
                  params={{sponsorId: String(partner.id)}}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-white/35 bg-black/55 px-3.5 text-xs font-semibold whitespace-nowrap text-white backdrop-blur transition hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white [@media(pointer:coarse)]:min-h-[40px]"
                >
                  <span>Edit partner</span>
                </Link>
              )}
              {websiteHref ? (
              <a
                href={websiteHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-transparent bg-white px-3.5 text-xs font-semibold whitespace-nowrap text-black shadow transition hover:border-white/50 hover:bg-black hover:text-white focus-visible:border-white/60 focus-visible:bg-black focus-visible:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:self-end [@media(pointer:coarse)]:min-h-[40px]"
              >
                <Globe className="h-3.5 w-3.5" aria-hidden />
                <span>Visit website</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
              </a>
            ) : partner.contactPhone ? (
              <a
                href={`tel:${partner.contactPhone.replace(/\s+/g, '')}`}
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-transparent bg-white px-3.5 text-xs font-semibold whitespace-nowrap text-black shadow transition hover:border-white/50 hover:bg-black hover:text-white focus-visible:border-white/60 focus-visible:bg-black focus-visible:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:self-end [@media(pointer:coarse)]:min-h-[40px]"
              >
                <Phone className="h-3.5 w-3.5" aria-hidden />
                <span>Call partner</span>
              </a>
            ) : partner.contactEmail ? (
              <a
                href={`mailto:${partner.contactEmail}`}
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-transparent bg-white px-3.5 text-xs font-semibold whitespace-nowrap text-black shadow transition hover:border-white/50 hover:bg-black hover:text-white focus-visible:border-white/60 focus-visible:bg-black focus-visible:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:self-end [@media(pointer:coarse)]:min-h-[40px]"
              >
                <Mail className="h-3.5 w-3.5" aria-hidden />
                <span>Email partner</span>
              </a>
            ) : null}
            </div>
          </div>
        </section>

        <div className="mt-7 grid items-start gap-6 lg:grid-cols-3 lg:gap-7">
          {/* Main column */}
          <div className="space-y-7 lg:col-span-2">
            <Card className="p-6 sm:p-7">
              <h2
                className="font-display text-lg font-bold text-black dark:text-white"
                style={{textWrap: 'balance'}}
              >
                About {partner.name}
              </h2>
              <p className="mt-3 max-w-[68ch] whitespace-pre-line text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                {partner.description ||
                  `${partner.name} partners with ${centerName} to help fund digital citizen support and community connectivity under Huduma.`}
              </p>

              <div className="mt-6 flex items-start gap-2.5 border-t border-neutral-200 pt-4 text-xs leading-relaxed text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                <Handshake
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden
                />
                <p>
                  This sponsor helps fund {centerName} under Huduma so citizens can access the
                  service directory, requirements checklists, and event reminders at no cost.
                </p>
              </div>
            </Card>

            {promotions.length > 0 && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <h2
                      className="font-display text-lg font-bold text-black dark:text-white"
                      style={{textWrap: 'balance'}}
                    >
                      Featured offers &amp; campaigns
                    </h2>
                    <span className="text-xs font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
                      {promotions.length}
                    </span>
                  </div>
                  {data?.clock && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                      <Clock className="h-3.5 w-3.5" aria-hidden />
                      <span className="font-mono tabular-nums">{data.clock.timeLabel} EAT</span>
                    </span>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {promotions.map((promo) => {
                    const promoUrl = safeExternalUrl(promo.targetUrl);
                    return (
                      <Card
                        key={promo.id}
                        className="flex flex-col overflow-hidden transition hover:border-neutral-300 dark:hover:border-neutral-700"
                      >
                        {promo.imageUrl && (
                          <div className="aspect-[16/9] w-full shrink-0 overflow-hidden border-b border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-950">
                            <MediaImage
                              src={promo.imageUrl}
                              alt={promo.headline}
                              referrerPolicy="no-referrer"
                              wrapperClassName="h-full w-full"
                              className="h-full w-full object-cover"
                            />
                          </div>
                        )}
                        <div className="flex flex-1 flex-col p-5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span
                              className={`inline-flex items-center gap-1.5 font-semibold ${
                                promo.isLiveRightNow
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-neutral-500 dark:text-neutral-400'
                              }`}
                            >
                              {promo.isLiveRightNow && (
                                <span
                                  aria-hidden="true"
                                  className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                                />
                              )}
                              <span>{promo.isLiveRightNow ? 'Live now' : promo.windowBadge}</span>
                            </span>
                            <span className="font-mono text-neutral-500 tabular-nums dark:text-neutral-400">
                              {promo.windowLabel}
                            </span>
                          </div>

                          <h3 className="mt-2 font-display text-sm font-bold text-black dark:text-white">
                            {promo.headline}
                          </h3>

                          {promo.body && (
                            <p className="mt-1.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                              {promo.body}
                            </p>
                          )}

                          {promoUrl && (
                            <div className="mt-auto pt-4">
                              {promoUrl.startsWith('/') ? (
                                <Link
                                  to={promoUrl}
                                  onClick={() => api.recordAdClickBeacon(promo.id)}
                                  className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 [@media(pointer:coarse)]:min-h-[38px] dark:border-neutral-700 dark:bg-neutral-950 dark:text-white dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black"
                                >
                                  <span>{promo.ctaLabel || 'Learn more'}</span>
                                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                                </Link>
                              ) : (
                                <a
                                  href={promoUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={() => api.recordAdClickBeacon(promo.id)}
                                  className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 [@media(pointer:coarse)]:min-h-[38px] dark:border-neutral-700 dark:bg-neutral-950 dark:text-white dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black"
                                >
                                  <span>{promo.ctaLabel || 'Learn more'}</span>
                                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </Card>
                    );
                  })}
                </div>
              </section>
            )}
          </div>

          {/* Sidebar */}
          <aside className="space-y-5">
            <Card className="p-5 sm:p-6">
              <h2 className="text-xs font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
                Contact &amp; location
              </h2>

              {hasContactDetails ? (
                <dl className="mt-4 divide-y divide-neutral-100 text-xs dark:divide-neutral-800">
                  {locationSummary && (
                    <div className="flex items-start gap-2.5 pb-3.5 first:pt-0">
                      <MapPin
                        className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400"
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <dt className="font-semibold text-black dark:text-white">Location</dt>
                        <dd className="mt-0.5 leading-relaxed text-neutral-600 dark:text-neutral-400">
                          {locationSummary}
                        </dd>
                      </div>
                    </div>
                  )}

                  {partner.contactPhone && (
                    <div className="flex items-start gap-2.5 py-3.5 first:pt-0 last:pb-0">
                      <Phone
                        className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400"
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <dt className="font-semibold text-black dark:text-white">Phone</dt>
                        <dd className="mt-0.5 flex items-center justify-between gap-2">
                          <a
                            href={`tel:${partner.contactPhone.replace(/\s+/g, '')}`}
                            className="font-mono text-neutral-700 tabular-nums hover:text-black hover:underline dark:text-neutral-300 dark:hover:text-white"
                          >
                            {partner.contactPhone}
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleCopy('phone', partner.contactPhone)}
                            aria-label="Copy phone number"
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                          >
                            {copiedField === 'phone' ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                            ) : (
                              <Copy className="h-3.5 w-3.5" aria-hidden />
                            )}
                          </button>
                        </dd>
                      </div>
                    </div>
                  )}

                  {partner.contactEmail && (
                    <div className="flex items-start gap-2.5 py-3.5 first:pt-0 last:pb-0">
                      <Mail
                        className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400"
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <dt className="font-semibold text-black dark:text-white">Email</dt>
                        <dd className="mt-0.5 flex items-start justify-between gap-2">
                          <a
                            href={`mailto:${partner.contactEmail}`}
                            className="break-all text-neutral-700 hover:text-black hover:underline dark:text-neutral-300 dark:hover:text-white"
                          >
                            {partner.contactEmail}
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleCopy('email', partner.contactEmail)}
                            aria-label="Copy email address"
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                          >
                            {copiedField === 'email' ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                            ) : (
                              <Copy className="h-3.5 w-3.5" aria-hidden />
                            )}
                          </button>
                        </dd>
                      </div>
                    </div>
                  )}

                  {websiteHref && (
                    <div className="flex items-start gap-2.5 pt-3.5 first:pt-0">
                      <Globe
                        className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400"
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <dt className="font-semibold text-black dark:text-white">Website</dt>
                        <dd className="mt-0.5">
                          <a
                            href={websiteHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 break-all font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                          >
                            <span>{formatHost(websiteHref)}</span>
                            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          </a>
                        </dd>
                      </div>
                    </div>
                  )}
                </dl>
              ) : (
                <p className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">
                  Contact details have not been published yet.
                </p>
              )}
            </Card>

            {otherPartners.length > 0 && (
              <Card className="p-5 sm:p-6">
                <h2 className="text-xs font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
                  More Huduma partners
                </h2>
                <div className="mt-3 -mx-2 space-y-1">
                  {otherPartners.map((other) => {
                    const showLogo = Boolean(other.logoUrl && !failedPartnerLogos[other.id]);
                    return (
                      <Link
                        key={other.id}
                        to="/partners/$slug"
                        params={{slug: other.slug}}
                        className="group flex items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-neutral-100 dark:hover:bg-neutral-800/70"
                      >
                        {showLogo ? (
                          <img
                            src={other.logoUrl || ''}
                            alt=""
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedPartnerLogos((prev) => ({...prev, [other.id]: true}))
                            }
                            className="h-9 w-9 shrink-0 rounded-lg border border-neutral-200 bg-white object-contain p-1 dark:border-neutral-700"
                          />
                        ) : (
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white"
                            style={{backgroundColor: other.accentColor || '#059669'}}
                          >
                            {other.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-black group-hover:underline dark:text-white">
                            {other.name}
                          </div>
                          <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                            {other.category}
                          </div>
                        </div>
                        <ArrowUpRight
                          className="h-3.5 w-3.5 shrink-0 text-neutral-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-neutral-700 dark:group-hover:text-neutral-200"
                          aria-hidden
                        />
                      </Link>
                    );
                  })}
                </div>
              </Card>
            )}
          </aside>
        </div>
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
