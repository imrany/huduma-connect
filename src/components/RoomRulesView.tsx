import {Link} from '@tanstack/react-router';
import {
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  ExternalLink,
  EyeOff,
  Globe,
  Hash,
  Lock,
  MapPin,
  Pencil,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect} from 'react';
import type {AppBranding, UserProfile} from '../lib/api.ts';
import type {CachedChannel} from '../lib/offlineDb.ts';
import {hasAdminRight} from '../lib/permissions.ts';
import {useHorizontalSwipe} from '../lib/touchGestures.ts';
import {DepartmentCharterServices} from './DepartmentCharterServices.tsx';
import {resolveDepartmentServiceRequirements} from '../data/hudumaServiceCharter.ts';
import {DepartmentIcon} from './DepartmentIcon.tsx';
import {parseServicesList} from './DepartmentServicesEditor.tsx';
import {CentreLogo} from './HudumaLogo.tsx';
import {MediaImage} from './MediaPlaceholder.tsx';
import {Button} from './ui/button.tsx';

export function canEditRoomRules(
  user: Pick<UserProfile, 'role' | 'departmentId' | 'permissions'> | null | undefined,
  room: Pick<CachedChannel, 'id' | 'isGeneral' | 'roomType' | 'isBlocked'> | null | undefined,
): boolean {
  if (!user || !room) return false;
  if (user.role === 'admin') return true;
  const isCentreRoom = room.isGeneral || room.roomType === 'custom';
  if (isCentreRoom) {
    return hasAdminRight(user, 'canManageChatrooms');
  }
  if (hasAdminRight(user, 'canManageDepartments')) {
    return true;
  }
  if (user.role === 'department') {
    return user.departmentId === room.id && !room.isBlocked;
  }
  return false;
}

export function parseRoomRules(raw?: string | null): string[] {
  if (!raw) return [];
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.replace(/^(?:\d+[.)]\s*|[-*•]\s+)/, '').trim())
    .filter(Boolean);
}

export const RoomRulesContent: React.FC<{
  channel: Pick<
    CachedChannel,
    | 'id'
    | 'slug'
    | 'name'
    | 'shortCode'
    | 'description'
    | 'rules'
    | 'logoUrl'
    | 'iconName'
    | 'accentColor'
    | 'isGeneral'
    | 'roomType'
    | 'isPublic'
    | 'isBlocked'
    | 'memberCount'
    | 'counterNumber'
    | 'floorWing'
    | 'officeLocation'
    | 'serviceHours'
    | 'servicesOffered'
  >;
  branding?: AppBranding | null;
}> = ({channel, branding}) => {
  const isCustomRoom = channel.roomType === 'custom';
  const isDept = !channel.isGeneral && !isCustomRoom;
  const accent = isDept && channel.accentColor ? channel.accentColor : '#DC2626';
  const centreName = branding?.centerName || 'Huduma Guide';
  const rulesList = parseRoomRules(channel.rules);
  const servicesList = isDept ? parseServicesList(channel.servicesOffered) : [];
  const deskLocation = [
    channel.counterNumber ? `Counter ${channel.counterNumber.replace(/^counter\s+/i, '')}` : '',
    channel.floorWing || '',
    channel.officeLocation || '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3.5">
        <div
          className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
          style={
            isDept && !channel.logoUrl
              ? {borderColor: accent, color: accent}
              : undefined
          }
        >
          {channel.isGeneral ? (
            <CentreLogo
              logoUrl={channel.logoUrl || branding?.logoUrl}
              centerName={centreName}
              alt={centreName}
              size="md"
              framed={false}
              className="h-full w-full border-0"
            />
          ) : isCustomRoom ? (
            <Hash className="h-5 w-5" />
          ) : channel.logoUrl ? (
            <MediaImage
              src={channel.logoUrl}
              alt={channel.name}
              wrapperClassName="h-full w-full"
              placeholderContent={<DepartmentIcon name={channel.iconName} className="h-5 w-5 opacity-50" />}
              fallback={<DepartmentIcon name={channel.iconName} className="h-5 w-5" />}
              className="h-full w-full bg-white object-contain p-1 dark:bg-neutral-950"
            />
          ) : (
            <DepartmentIcon name={channel.iconName} className="h-5 w-5" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-lg font-bold text-black dark:text-white">
              {channel.isGeneral
                ? '#general'
                : isCustomRoom
                  ? `#${channel.name}`
                  : channel.name}
            </h3>
            {isDept && channel.shortCode ? (
              <span
                className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-white"
                style={{backgroundColor: accent}}
              >
                {channel.shortCode}
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                  channel.isPublic === false
                    ? 'bg-neutral-200/80 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                }`}
              >
                {channel.isPublic === false ? (
                  <Lock className="h-2.5 w-2.5" aria-hidden />
                ) : (
                  <Globe className="h-2.5 w-2.5" aria-hidden />
                )}
                <span>{channel.isPublic === false ? 'Private' : 'Public'}</span>
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            {channel.isGeneral
              ? `${centreName}${channel.name.trim() && channel.name.trim().toLowerCase() !== 'general' ? ` · ${channel.name.trim()}` : ''} · ${channel.isPublic === false ? 'Private reception lobby' : 'Public reception lobby'}`
              : isCustomRoom
                ? `${centreName} · ${channel.isPublic === false ? 'Private chatroom' : 'Public chatroom'}`
                : `${centreName} · Service desk room`}
          </p>
        </div>
      </div>

      {isDept && (deskLocation || channel.serviceHours) && (
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
          <div className="h-0.5 w-full" style={{backgroundColor: accent}} aria-hidden />
          <div className="space-y-1.5 px-3.5 py-3">
            {deskLocation && (
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{color: accent}} />
                <span>{deskLocation}</span>
              </div>
            )}
            {channel.serviceHours && (
              <div className="flex items-start gap-2">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{color: accent}} />
                <span>{channel.serviceHours}</span>
              </div>
            )}
          </div>
        </div>
      )}

      <section aria-labelledby="room-description-heading">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-400">
          <BookOpen className="h-3.5 w-3.5" aria-hidden />
          <h4 id="room-description-heading">Room description</h4>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 text-sm leading-relaxed text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900/70 dark:text-neutral-200">
          {channel.description?.trim() ? (
            <p className="whitespace-pre-wrap">{channel.description.trim()}</p>
          ) : (
            <p className="italic text-neutral-500 dark:text-neutral-400">
              No description has been set for this room yet.
            </p>
          )}
        </div>
      </section>

      {isDept && (() => {
        const {entries} = resolveDepartmentServiceRequirements(
          {
            name: channel.name,
            shortCode: channel.shortCode,
            slug: channel.slug,
            description: channel.description,
          },
          servicesList,
        );
        if (entries.length === 0) return null;
        return (
          <section aria-labelledby="room-services-heading">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                <Briefcase className="h-3.5 w-3.5" aria-hidden />
                <h4 id="room-services-heading">Services &amp; requirements</h4>
              </div>
              <div className="flex items-center gap-2.5 text-[11px]">
                <span className="font-mono text-neutral-500 tabular-nums dark:text-neutral-400">
                  {entries.length}
                </span>
                <Link
                  to="/charter"
                  className="font-semibold hover:underline"
                  style={{color: accent}}
                >
                  Charter
                </Link>
              </div>
            </div>
            <DepartmentCharterServices
              scopeKey={`room-${channel.slug}`}
              entries={entries}
              accentColor={accent}
              compact
              showSearch={false}
              showCharterLink={false}
            />
          </section>
        );
      })()}

      <section aria-labelledby="room-access-heading">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-400">
          <Users className="h-3.5 w-3.5" aria-hidden />
          <h4 id="room-access-heading">Access &amp; visibility</h4>
        </div>
        <div className="space-y-2.5 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 text-xs dark:border-neutral-800 dark:bg-neutral-900/70">
          {isDept ? (
            <>
              <div className="flex items-start gap-2.5">
                {channel.isPublic === false ? (
                  <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-neutral-600 dark:text-neutral-300" aria-hidden />
                ) : (
                  <Globe className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-black dark:text-white">
                    {channel.isPublic === false
                      ? 'Unlisted — Direct link & QR only'
                      : 'Public directory — Open to all citizens'}
                  </div>
                  <p className="mt-0.5 leading-relaxed text-neutral-600 dark:text-neutral-400">
                    {channel.isPublic === false
                      ? 'Hidden from public directory browsing. Citizens can reach this desk via direct link, QR poster, or existing chats.'
                      : 'Listed in the centre directory and citizen onboarding so anyone can open an inquiry.'}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 border-t border-neutral-200/80 pt-2.5 dark:border-neutral-800">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500 dark:text-neutral-400" aria-hidden />
                <div className="min-w-0">
                  <div className="font-semibold text-black dark:text-white">
                    Private 1-to-1 desk threads
                  </div>
                  <p className="mt-0.5 leading-relaxed text-neutral-600 dark:text-neutral-400">
                    Citizens only view their own conversation with assigned desk officers; centre administrators and managers have oversight access.
                  </p>
                </div>
              </div>
            </>
          ) : (
            <div className="flex items-start gap-2.5">
              {channel.isPublic === false ? (
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden />
              ) : (
                <Globe className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
              )}
              <div className="min-w-0">
                <div className="font-semibold text-black dark:text-white">
                  {channel.isPublic === false
                    ? 'Private — Invited members only'
                    : 'Public — Open to all centre users'}
                </div>
                <p className="mt-0.5 leading-relaxed text-neutral-600 dark:text-neutral-400">
                  {channel.isPublic === false
                    ? `Only added members${typeof channel.memberCount === 'number' ? ` (${channel.memberCount} ${channel.memberCount === 1 ? 'member' : 'members'})` : ''} and the centre administrator can view and participate in this chatroom.`
                    : 'Visible to all registered citizens, department officers, managers, and administrators.'}
                </p>
              </div>
            </div>
          )}

          {channel.isBlocked && (
            <div className="flex items-start gap-2.5 border-t border-red-200/80 pt-2.5 text-red-700 dark:border-red-900/50 dark:text-red-300">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div className="min-w-0">
                <div className="font-semibold">Suspended by administration</div>
                <p className="mt-0.5 leading-relaxed">
                  Messaging in this room is currently restricted by the centre administrator.
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="room-rules-heading">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-400">
            <ScrollText className="h-3.5 w-3.5" aria-hidden />
            <h4 id="room-rules-heading">Chatroom rules &amp; guidelines</h4>
          </div>
          {rulesList.length > 0 && (
            <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
              {rulesList.length} {rulesList.length === 1 ? 'rule' : 'rules'}
            </span>
          )}
        </div>

        {rulesList.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 bg-white px-4 py-6 text-center dark:border-neutral-700 dark:bg-neutral-900/40">
            <ShieldCheck
              className="mx-auto h-6 w-6 text-neutral-400 dark:text-neutral-500"
              aria-hidden
            />
            <p className="mt-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
              No specific rules have been posted yet.
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Keep conversations respectful, concise, and relevant to Huduma services.
            </p>
          </div>
        ) : (
          <ol className="space-y-2.5">
            {rulesList.map((rule, index) => (
              <li
                key={`${index}-${rule.slice(0, 18)}`}
                className="flex items-start gap-3 rounded-xl border border-neutral-200 bg-white px-3.5 py-3 text-sm leading-relaxed text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
              >
                <span
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold text-white"
                  style={{backgroundColor: accent}}
                >
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap">{rule}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
};

export const RoomRulesDrawer: React.FC<{
  channel: CachedChannel | null;
  branding?: AppBranding | null;
  canEdit: boolean;
  onClose: () => void;
}> = ({channel, branding, canEdit, onClose}) => {
  const {dragOffsetX, handlers: swipeHandlers} = useHorizontalSwipe({
    enabled: Boolean(channel),
    allowLeft: false,
    allowRight: true,
    onSwipeRight: onClose,
  });

  useEffect(() => {
    if (!channel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [channel, onClose]);

  return (
    <AnimatePresence>
      {channel && (
        <motion.div
          initial={{opacity: 0}}
          animate={{opacity: 1}}
          exit={{opacity: 0}}
          transition={{duration: 0.16}}
          onClick={onClose}
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
        >
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={`${channel.isGeneral ? '#general' : channel.roomType === 'custom' ? `#${channel.name}` : channel.name} rules and description`}
            initial={{x: '100%'}}
            animate={{x: Math.max(0, dragOffsetX)}}
            exit={{x: '100%'}}
            transition={
              dragOffsetX > 0
                ? {duration: 0}
                : {duration: 0.22, ease: [0.22, 1, 0.36, 1]}
            }
            onClick={(e) => e.stopPropagation()}
            {...swipeHandlers}
            className="flex h-full w-full max-w-md flex-col border-l border-neutral-200 bg-white text-black shadow-2xl dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
          >
            <div className="flex items-center justify-between gap-3 border-b border-neutral-200 px-5 py-3.5 dark:border-neutral-800">
              <div className="min-w-0">
                <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  Room information
                </div>
                <h2 className="truncate font-display text-base font-bold text-black dark:text-white">
                  {channel.isGeneral
                    ? '#general'
                    : channel.roomType === 'custom'
                      ? `#${channel.name}`
                      : channel.name}{' '}
                  · Rules &amp; Description
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close rules panel"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-500 transition hover:bg-neutral-100 hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              <RoomRulesContent channel={channel} branding={branding} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-neutral-200 bg-neutral-50 px-5 py-3.5 dark:border-neutral-800 dark:bg-neutral-900/70">
              {canEdit ? (
                <>
                  <Link
                    to="/channels/$channelId/rules"
                    params={{channelId: channel.slug}}
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-700"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit chatroom</span>
                  </Link>
                  <a
                    href={`/channels/${encodeURIComponent(channel.slug)}/rules`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                  >
                    <span>New tab</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </>
              ) : (
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {channel.isGeneral || channel.roomType === 'custom'
                    ? 'Managed by the Huduma Centre administrator.'
                    : `Managed by ${channel.name} desk officers and the centre administrator.`}
                </p>
              )}
              <Button variant="outline" size="sm" onClick={onClose}>
                Close
              </Button>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
