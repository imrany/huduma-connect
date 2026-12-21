import {useQuery} from '@tanstack/react-query';
import {Link, useParams} from '@tanstack/react-router';
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  Globe,
  Handshake,
  Mail,
  MapPin,
  Phone,
} from 'lucide-react';
import React, {useState} from 'react';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Card} from '../components/ui/card.tsx';
import {api, type SponsorTier} from '../lib/api.ts';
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

export const PartnerPublicPage: React.FC = () => {
  const {slug} = useParams({from: '/partners/$slug'});
  const [logoFailed, setLogoFailed] = useState(false);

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

  const partner = data?.partner;
  const promotions = data?.promotions || [];
  const otherPartners = data?.otherPartners || [];
  const accent = partner?.accentColor || '#059669';
  const websiteHref = safeExternalUrl(partner?.websiteUrl);
  const centerName = bootstrap?.branding?.centerName || 'Huduma Centre';

  useDocumentSeo(
    {
      title: partner
        ? `${partner.name} — Huduma Partner`
        : 'Partner — Huduma Hub',
      description:
        partner?.tagline ||
        partner?.description?.slice(0, 155) ||
        `Verified sponsor supporting citizen services at ${centerName}.`,
      path: `/partners/${slug}`,
      image: partner?.bannerImageUrl || partner?.logoUrl || '/og-image.png',
    },
    `/partners/${slug}`,
  );

  const handlePromoClick = async (campaignId: number, fallbackUrl: string | null) => {
    try {
      const res = await api.recordAdClick(campaignId);
      const nextUrl = safeExternalUrl(res.targetUrl) || fallbackUrl;
      if (!nextUrl) return;
      if (nextUrl.startsWith('/')) return;
      window.open(nextUrl, '_blank', 'noopener,noreferrer');
    } catch {
      if (fallbackUrl && !fallbackUrl.startsWith('/')) {
        window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
      }
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col">
        <SiteHeader branding={bootstrap?.branding} activeTab="none" />
        <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
          <div className="h-52 animate-pulse rounded-2xl bg-neutral-200 dark:bg-neutral-800" />
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            <div className="h-44 animate-pulse rounded-xl bg-neutral-100 md:col-span-2 dark:bg-neutral-900" />
            <div className="h-44 animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-900" />
          </div>
        </main>
        <SiteFooter branding={bootstrap?.branding} />
      </div>
    );
  }

  if (isError || !partner) {
    return (
      <div className="flex min-h-screen flex-col">
        <SiteHeader branding={bootstrap?.branding} activeTab="none" />
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 py-20 text-center">
          <Handshake className="h-10 w-10 text-neutral-400" aria-hidden />
          <h1 className="mt-4 font-display text-2xl font-bold text-black dark:text-white">
            Partner page not found
          </h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
            This partner may have been updated or is no longer active on {centerName}.
          </p>
          <Link
            to="/centre"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-black px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-black"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            <span>Back to {centerName}</span>
          </Link>
        </main>
        <SiteFooter branding={bootstrap?.branding} />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col text-black dark:text-neutral-100">
      <SiteHeader branding={bootstrap?.branding} activeTab="none" />

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8 sm:py-10">
        <Link
          to="/centre"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          <span>Back to {centerName}</span>
        </Link>

        {/* Partner Hero */}
        <section className="relative mt-4 overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-900 text-white dark:border-neutral-800">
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
                background: `linear-gradient(135deg, ${accent} 0%, #111827 72%)`,
              }}
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/25"
          />

          <div className="relative z-10 flex flex-col gap-5 p-6 sm:flex-row sm:items-end sm:p-8">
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

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-neutral-200">
                <span className="inline-flex items-center gap-1 rounded bg-white/15 px-2 py-0.5 backdrop-blur-xs">
                  <Handshake className="h-3 w-3" aria-hidden />
                  <span>{tierDisplay(partner.tier)}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>{partner.category}</span>
                {(partner.location || partner.county) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" aria-hidden />
                      {[partner.location, partner.county].filter(Boolean).join(', ')}
                    </span>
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
                <p className="mt-1.5 max-w-2xl text-sm text-neutral-200">{partner.tagline}</p>
              )}
            </div>

            {websiteHref && (
              <a
                href={websiteHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black shadow transition hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white [@media(pointer:coarse)]:min-h-[40px]"
              >
                <Globe className="h-3.5 w-3.5" aria-hidden />
                <span>Visit website</span>
                <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            )}
          </div>
        </section>

        <div className="mt-7 grid gap-6 lg:grid-cols-3">
          {/* Main column */}
          <div className="space-y-6 lg:col-span-2">
            <Card className="p-6">
              <h2
                className="font-display text-lg font-bold text-black dark:text-white"
                style={{textWrap: 'balance'}}
              >
                About {partner.name}
              </h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                {partner.description ||
                  `${partner.name} partners with ${centerName} to help fund digital citizen support and community connectivity under Huduma.`}
              </p>
              <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-emerald-200">
                <Handshake className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                <p>
                  This sponsor helps fund {centerName} under Huduma so citizens can keep accessing
                  live reception chatrooms, service desk updates, and event reminders at no cost.
                </p>
              </div>
            </Card>

            {promotions.length > 0 && (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-black dark:text-white">
                    Featured offers &amp; campaigns
                  </h2>
                  {data?.clock && (
                    <span className="inline-flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400">
                      <Clock className="h-3.5 w-3.5" aria-hidden />
                      <span className="font-mono tabular-nums">{data.clock.timeLabel} EAT</span>
                    </span>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {promotions.map((promo) => {
                    const promoUrl = safeExternalUrl(promo.targetUrl);
                    return (
                      <Card key={promo.id} className="flex flex-col overflow-hidden">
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
                        <div className="flex flex-1 flex-col p-4">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span
                              className={`font-semibold ${
                                promo.isLiveRightNow
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-neutral-500 dark:text-neutral-400'
                              }`}
                            >
                              {promo.isLiveRightNow ? 'Live now' : promo.windowBadge}
                            </span>
                            <span className="font-mono text-neutral-500 tabular-nums dark:text-neutral-400">
                              {promo.windowLabel}
                            </span>
                          </div>
                          <h3 className="mt-1.5 text-sm font-bold text-black dark:text-white">
                            {promo.headline}
                          </h3>
                          {promo.body && (
                            <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                              {promo.body}
                            </p>
                          )}
                          {promoUrl && (
                            <div className="mt-auto pt-3">
                              <button
                                type="button"
                                onClick={() => void handlePromoClick(promo.id, promoUrl)}
                                className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:border-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 [@media(pointer:coarse)]:min-h-[38px] dark:border-neutral-700 dark:bg-neutral-950 dark:text-white dark:hover:border-neutral-500"
                              >
                                <span>{promo.ctaLabel || 'Learn more'}</span>
                                <ExternalLink className="h-3 w-3" aria-hidden />
                              </button>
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
          <div className="space-y-4">
            <Card className="p-5">
              <h2 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                Contact &amp; location
              </h2>
              <dl className="mt-3 space-y-3 text-xs">
                {(partner.location || partner.county) && (
                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" aria-hidden />
                    <div>
                      <dt className="font-semibold text-black dark:text-white">Location</dt>
                      <dd className="text-neutral-600 dark:text-neutral-400">
                        {[partner.location, partner.county].filter(Boolean).join(', ')}
                      </dd>
                    </div>
                  </div>
                )}
                {partner.contactPhone && (
                  <div className="flex items-start gap-2.5">
                    <Phone className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" aria-hidden />
                    <div>
                      <dt className="font-semibold text-black dark:text-white">Phone</dt>
                      <dd>
                        <a
                          href={`tel:${partner.contactPhone.replace(/\s+/g, '')}`}
                          className="font-mono text-neutral-700 hover:underline dark:text-neutral-300"
                        >
                          {partner.contactPhone}
                        </a>
                      </dd>
                    </div>
                  </div>
                )}
                {partner.contactEmail && (
                  <div className="flex items-start gap-2.5">
                    <Mail className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" aria-hidden />
                    <div>
                      <dt className="font-semibold text-black dark:text-white">Email</dt>
                      <dd>
                        <a
                          href={`mailto:${partner.contactEmail}`}
                          className="break-all text-neutral-700 hover:underline dark:text-neutral-300"
                        >
                          {partner.contactEmail}
                        </a>
                      </dd>
                    </div>
                  </div>
                )}
                {websiteHref && (
                  <div className="flex items-start gap-2.5">
                    <Globe className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" aria-hidden />
                    <div>
                      <dt className="font-semibold text-black dark:text-white">Website</dt>
                      <dd>
                        <a
                          href={websiteHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 break-all text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          <span>{websiteHref.replace(/^https?:\/\//i, '').replace(/\/$/, '')}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                        </a>
                      </dd>
                    </div>
                  </div>
                )}
                {!partner.location &&
                  !partner.county &&
                  !partner.contactPhone &&
                  !partner.contactEmail &&
                  !websiteHref && (
                    <p className="text-neutral-500 dark:text-neutral-400">
                      Contact details have not been published yet.
                    </p>
                  )}
              </dl>
            </Card>

            {otherPartners.length > 0 && (
              <Card className="p-5">
                <h2 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                  More Huduma partners
                </h2>
                <div className="mt-3 space-y-2">
                  {otherPartners.map((other) => (
                    <Link
                      key={other.id}
                      to="/partners/$slug"
                      params={{slug: other.slug}}
                      className="flex items-center gap-2.5 rounded-lg p-1.5 transition hover:bg-neutral-100 dark:hover:bg-neutral-800/70"
                    >
                      {other.logoUrl ? (
                        <img
                          src={other.logoUrl}
                          alt=""
                          className="h-8 w-8 shrink-0 rounded-md border border-neutral-200 bg-white object-contain p-0.5 dark:border-neutral-700"
                        />
                      ) : (
                        <div
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[10px] font-bold text-white"
                          style={{backgroundColor: other.accentColor || '#059669'}}
                        >
                          {other.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-black dark:text-white">
                          {other.name}
                        </div>
                        <div className="truncate text-[10px] text-neutral-500 dark:text-neutral-400">
                          {other.category}
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </Card>
            )}
          </div>
        </div>
      </main>

      <SiteFooter branding={bootstrap?.branding} />
    </div>
  );
};
