import {Check, Copy, Download, Printer} from 'lucide-react';
import QRCode from 'qrcode';
import React, {useMemo, useState} from 'react';
import {HudumaLogoMark} from '../../components/HudumaLogo.tsx';
import {QrCodeSvg} from '../../components/QrCodeSvg.tsx';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {useToast} from '../../context/ToastContext.tsx';
import {
  DIRECTORY_AGENCIES,
  DIRECTORY_SERVICES,
  HUDUMA_CONTACT_CHANNELS,
  type DeskStatus,
} from '../catalog.ts';
import {copyTextToClipboard} from '../clipboard.ts';
import {localizeAgency, localizeDeskStatus, localizeService} from '../localize.ts';
import {useDirectoryState} from '../store.ts';

type PosterMode = 'all' | 'entrance' | 'agency' | 'service';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

interface PosterCardData {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  meta: string;
  counter: string;
  status: DeskStatus;
  url: string;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

async function downloadPosterPng(
  card: PosterCardData,
  footerText: string,
  statusLabel?: string,
): Promise<void> {
  const width = 1200;
  const height = 620;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // White background + border
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Kenyan civic tricolor top bar
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, 0, width / 3, 18);
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(width / 3, 0, width / 3, 18);
  ctx.fillStyle = '#15803D';
  ctx.fillRect((width / 3) * 2, 0, width / 3, 18);

  ctx.strokeStyle = '#D4D4D4';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, width - 4, height - 4);

  // Left text column
  const left = 64;
  const textMaxW = 680;
  let y = 96;

  ctx.fillStyle = '#525252';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(card.eyebrow.toUpperCase().slice(0, 56), left, y);
  y += 58;

  ctx.fillStyle = '#0A0A0A';
  ctx.font = '700 44px "Plus Jakarta Sans", system-ui, sans-serif';
  const titleLines = wrapCanvasText(ctx, card.title, textMaxW, 2);
  for (const line of titleLines) {
    ctx.fillText(line, left, y);
    y += 54;
  }

  if (card.counter || (card.status !== 'open' && statusLabel)) {
    y += 6;
    ctx.fillStyle =
      card.status === 'unavailable'
        ? '#DC2626'
        : card.status === 'busy'
          ? '#B45309'
          : '#15803D';
    ctx.font = '700 24px "JetBrains Mono", monospace';
    const parts = [
      card.counter,
      card.status !== 'open' && statusLabel ? statusLabel : '',
    ].filter(Boolean);
    ctx.fillText(parts.join(' · '), left, y);
    y += 42;
  } else {
    y += 12;
  }

  ctx.fillStyle = '#404040';
  ctx.font = '400 24px "DM Sans", system-ui, sans-serif';
  const subLines = wrapCanvasText(ctx, card.subtitle, textMaxW, 3);
  for (const line of subLines) {
    ctx.fillText(line, left, y);
    y += 34;
  }

  y += 22;
  ctx.fillStyle = '#0A0A0A';
  ctx.font = '600 22px "DM Sans", system-ui, sans-serif';
  ctx.fillText(card.meta, left, y);

  // Footer rule
  ctx.strokeStyle = '#E5E5E5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, 515);
  ctx.lineTo(left + textMaxW, 515);
  ctx.stroke();

  ctx.fillStyle = '#525252';
  ctx.font = '600 18px "DM Sans", system-ui, sans-serif';
  ctx.fillText(footerText, left, 555);

  // QR code on the right
  const qrDataUrl = await QRCode.toDataURL(card.url, {
    width: 340,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {dark: '#0A0A0A', light: '#FFFFFF'},
  });
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('QR image load failed'));
    img.src = qrDataUrl;
  });

  const qrX = width - 404;
  const qrY = 140;
  ctx.strokeStyle = '#E5E5E5';
  ctx.lineWidth = 2;
  ctx.strokeRect(qrX - 12, qrY - 12, 364, 364);
  ctx.drawImage(img, qrX, qrY, 340, 340);

  const link = document.createElement('a');
  const safeId = card.id.replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
  link.download = `huduma-qr-${safeId}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export const QrPackPage: React.FC = () => {
  const {lang, t} = useLanguage();
  const toast = useToast();
  const {state} = useDirectoryState();
  const [mode, setMode] = useState<PosterMode>('all');
  const [agencyId, setAgencyId] = useState(DIRECTORY_AGENCIES[0]?.id ?? 'nrb');
  const [serviceId, setServiceId] = useState(DIRECTORY_SERVICES[0]?.id ?? 'nrb-new-id');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const selectedAgency = useMemo(
    () => DIRECTORY_AGENCIES.find((a) => a.id === agencyId) ?? DIRECTORY_AGENCIES[0],
    [agencyId],
  );
  const selectedService = useMemo(
    () => DIRECTORY_SERVICES.find((s) => s.id === serviceId) ?? DIRECTORY_SERVICES[0],
    [serviceId],
  );

  const cards: PosterCardData[] = useMemo(() => {
    const readStatus = (id: string): DeskStatus => {
      const s = state.counterOverrides[id]?.status;
      return s === 'busy' || s === 'unavailable' ? s : 'open';
    };

    const counterWord = lang === 'sw' ? 'Kaunta' : 'Counter';
    if (mode === 'entrance') {
      return [
        {
          id: 'entrance',
          eyebrow: state.centreProfile.centerName,
          title:
            lang === 'sw' ? 'Skani Kabla ya Kupanga Foleni' : 'Scan Before You Queue',
          subtitle:
            lang === 'sw'
              ? 'Angalia nyaraka halisi zinazohitajika, ada rasmi, na muda wa huduma kwa kila kaunta ndani ya kituo hiki.'
              : 'Check exact required documents, official fees, and turnaround times for every agency desk inside this centre.',
          meta:
            lang === 'sw'
              ? `Mashirika ${DIRECTORY_AGENCIES.length} · Huduma ${DIRECTORY_SERVICES.length} · Bure`
              : `${DIRECTORY_AGENCIES.length} agencies · ${DIRECTORY_SERVICES.length} services · Free`,
          counter: state.centreProfile.centerLocation,
          status: 'open',
          url: `${origin}/`,
        },
      ];
    }
    if (mode === 'agency' && selectedAgency) {
      const ag = localizeAgency(selectedAgency, lang);
      const ov = state.counterOverrides[ag.id];
      const counter = [
        ov?.counterNumber?.trim() ? `${counterWord} ${ov.counterNumber.trim()}` : '',
        ov?.floorWing?.trim() || '',
      ]
        .filter(Boolean)
        .join(' · ');
      return [
        {
          id: ag.id,
          eyebrow: `${ag.code} · ${state.centreProfile.centerName}`,
          title: ag.name,
          subtitle: ag.summary,
          meta:
            lang === 'sw'
              ? `Huduma ${ag.serviceCount} · ${ag.feeSummary} · Haraka zaidi: ${ag.fastestTimeline}`
              : `${ag.serviceCount} services · ${ag.feeSummary} · Fastest: ${ag.fastestTimeline}`,
          counter,
          status: readStatus(ag.id),
          url: `${origin}/?agency=${encodeURIComponent(ag.id)}`,
        },
      ];
    }
    if (mode === 'service' && selectedService) {
      const svc = localizeService(selectedService, lang);
      const ov = state.counterOverrides[svc.agencyId];
      const counter = [
        ov?.counterNumber?.trim() ? `${counterWord} ${ov.counterNumber.trim()}` : '',
        ov?.floorWing?.trim() || '',
      ]
        .filter(Boolean)
        .join(' · ');
      return [
        {
          id: svc.id,
          eyebrow: `${svc.agencyCode} · ${svc.agencyName}`,
          title: svc.name,
          subtitle: svc.summary,
          meta:
            lang === 'sw'
              ? `${svc.fee} · ${svc.timeline} · Nyaraka ${svc.requirements.length}`
              : `${svc.fee} · ${svc.timeline} · ${svc.requirements.length} required items`,
          counter,
          status: readStatus(svc.agencyId),
          url: `${origin}/?service=${encodeURIComponent(svc.id)}`,
        },
      ];
    }
    return DIRECTORY_AGENCIES.map((rawAg) => {
      const ag = localizeAgency(rawAg, lang);
      const ov = state.counterOverrides[ag.id];
      const counter = [
        ov?.counterNumber?.trim() ? `${counterWord} ${ov.counterNumber.trim()}` : '',
        ov?.floorWing?.trim() || '',
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        id: ag.id,
        eyebrow: `${ag.code} · ${state.centreProfile.centerName}`,
        title: ag.name,
        subtitle: ag.agency,
        meta:
          lang === 'sw'
            ? `Huduma ${ag.serviceCount} · ${ag.feeSummary}`
            : `${ag.serviceCount} services · ${ag.feeSummary}`,
        counter,
        status: readStatus(ag.id),
        url: `${origin}/?agency=${encodeURIComponent(ag.id)}`,
      };
    });
  }, [lang, mode, origin, selectedAgency, selectedService, state.centreProfile, state.counterOverrides]);

  const posterFooterText =
    lang === 'sw'
      ? `Malipo ya mtandao kupitia eCitizen  ·  Msaada ${HUDUMA_CONTACT_CHANNELS.helpline}  ·  Skani kufungua orodha`
      : `Cashless via eCitizen  ·  Helpline ${HUDUMA_CONTACT_CHANNELS.helpline}  ·  Scan to open checklist`;

  const handleCopyCardLink = async (card: PosterCardData) => {
    const ok = await copyTextToClipboard(card.url);
    if (ok) {
      setCopiedId(card.id);
      toast.success(t('Poster link copied.', 'Kiungo cha bango kimenakiliwa.'));
      window.setTimeout(() => setCopiedId(null), 1800);
    } else {
      toast.error(t('Could not copy link.', 'Imeshindwa kunakili kiungo.'));
    }
  };

  const handleDownloadCard = async (card: PosterCardData) => {
    setDownloadingId(card.id);
    try {
      await downloadPosterPng(
        card,
        posterFooterText,
        card.status !== 'open' ? localizeDeskStatus(card.status, lang) : undefined,
      );
      toast.success(t('PNG poster downloaded.', 'Bango la PNG limepakuliwa.'));
    } catch {
      toast.error(t('Could not generate poster image.', 'Imeshindwa kutengeneza picha.'));
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Screen-only controls */}
      <div className="border-b border-neutral-200 pb-6 print:hidden dark:border-neutral-800">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
              {state.centreProfile.centerName}
              <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden>
                ·
              </span>
              {t('Printable QR posters', 'Mabango ya QR ya kuchapisha')}
            </p>
            <h1
              className="mt-1.5 font-display text-3xl font-extrabold tracking-tight text-neutral-950 sm:text-4xl dark:text-white"
              style={{textWrap: 'balance'}}
            >
              {t('Counter QR Pack (A4)', 'Kifurushi cha QR za Kaunta (A4)')}
            </h1>
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-neutral-600 dark:text-neutral-400">
              {t(
                'Generate instant, login-free QR posters for your entrance, reception, or individual agency desks. Citizens scan once to view exact document checklists on their phones.',
                'Tengeneza mabango ya QR bila kuingia akaunti kwa ajili ya mlango mkuu au kaunta maalum. Mwananchi anaskani mara moja kuona orodha kamili ya nyaraka.',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-neutral-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
          >
            <Printer className="h-4 w-4" />
            <span>{t('Print A4', 'Chapisha A4')}</span>
          </button>
        </div>

        {/* Mode tabs */}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          {(
            [
              {
                id: 'all',
                label: t(
                  `All Counters Pack (${DIRECTORY_AGENCIES.length})`,
                  `Kaunta Zote (${DIRECTORY_AGENCIES.length})`,
                ),
              },
              {id: 'entrance', label: t('Main Entrance', 'Mlango Mkuu')},
              {id: 'agency', label: t('Single Agency', 'Shirika Moja')},
              {id: 'service', label: t('Single Service', 'Huduma Moja')},
            ] as const
          ).map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMode(tab.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${FOCUS} ${
                  active
                    ? 'border-neutral-950 bg-neutral-950 text-white dark:border-white dark:bg-white dark:text-neutral-950'
                    : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}

          {mode === 'agency' && (
            <select
              value={agencyId}
              onChange={(e) => setAgencyId(e.target.value)}
              aria-label="Choose agency"
              className="ml-0 h-8 rounded-lg border border-neutral-300 bg-white px-2.5 text-xs text-neutral-900 sm:ml-2 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
            >
              {DIRECTORY_AGENCIES.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name}
                </option>
              ))}
            </select>
          )}

          {mode === 'service' && (
            <select
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              aria-label="Choose service"
              className="ml-0 h-8 max-w-xs rounded-lg border border-neutral-300 bg-white px-2.5 text-xs text-neutral-900 sm:ml-2 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
            >
              {DIRECTORY_SERVICES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.agencyCode} — {s.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Printable sheet grid */}
      <div
        className={`mt-8 grid gap-5 print:mt-0 print:gap-4 ${
          mode === 'all'
            ? 'grid-cols-1 sm:grid-cols-2 print:grid-cols-2'
            : 'mx-auto max-w-xl grid-cols-1 print:max-w-none'
        }`}
      >
        {cards.map((card) => (
          <article
            key={card.id}
            className="break-inside-avoid overflow-hidden rounded-xl border border-neutral-300 bg-white text-neutral-950 print:rounded-lg print:border-neutral-400"
          >
            {/* Kenyan civic tricolor hairline */}
            <div className="grid h-1.5 grid-cols-3" aria-hidden>
              <span className="bg-neutral-950" />
              <span className="bg-red-600" />
              <span className="bg-green-700" />
            </div>

            <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between print:flex-row print:p-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <HudumaLogoMark className="h-5 w-5 shrink-0" />
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-neutral-600">
                    {card.eyebrow}
                  </span>
                </div>
                <h2 className="mt-2 font-display text-lg font-bold leading-snug text-neutral-950 print:text-base">
                  {card.title}
                </h2>
                {(card.counter || card.status !== 'open') && (
                  <p className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs font-bold">
                    {card.counter && <span className="text-green-800">{card.counter}</span>}
                    {card.status !== 'open' && (
                      <span
                        className={
                          card.status === 'unavailable' ? 'text-red-600' : 'text-amber-700'
                        }
                      >
                        {card.counter ? '· ' : ''}
                        {localizeDeskStatus(card.status, lang)}
                      </span>
                    )}
                  </p>
                )}
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
                  {card.subtitle}
                </p>
                <p className="mt-2.5 text-[11px] font-semibold text-neutral-900">
                  {card.meta}
                </p>
                <div className="mt-3 border-t border-neutral-200 pt-2 text-[10px] text-neutral-600">
                  <span className="font-semibold text-neutral-900">
                    {t('Cashless via eCitizen', 'Malipo ya mtandao kupitia eCitizen')}
                  </span>
                  <span className="mx-1.5 text-neutral-300" aria-hidden>
                    ·
                  </span>
                  <span>
                    {t('Helpline', 'Msaada')} {HUDUMA_CONTACT_CHANNELS.helpline}
                  </span>
                  <span className="mx-1.5 text-neutral-300" aria-hidden>
                    ·
                  </span>
                  <span>{t('Scan to open checklist', 'Skani kufungua orodha')}</span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => void handleCopyCardLink(card)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-2.5 text-[11px] font-semibold text-neutral-800 hover:bg-neutral-50 ${FOCUS}`}
                  >
                    {copiedId === card.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {copiedId === card.id
                        ? t('Copied', 'Imenakiliwa')
                        : t('Copy link', 'Nakili kiungo')}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={downloadingId === card.id}
                    onClick={() => void handleDownloadCard(card)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-2.5 text-[11px] font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-50 ${FOCUS}`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      {downloadingId === card.id
                        ? t('Generating…', 'Inatengeneza…')
                        : t('Download PNG', 'Pakua PNG')}
                    </span>
                  </button>
                </div>
              </div>

              <div className="shrink-0 self-center rounded-lg border border-neutral-200 bg-white p-2">
                <QrCodeSvg
                  value={card.url}
                  size={mode === 'all' ? 116 : 168}
                  fgColor="#0A0A0A"
                  bgColor="#FFFFFF"
                  ariaLabel={`QR code for ${card.title}`}
                />
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
