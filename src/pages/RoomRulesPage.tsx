import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams} from '@tanstack/react-router';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  EyeOff,
  Globe,
  Hash,
  Lock,
  RotateCcw,
  Save,
  ScrollText,
  Sparkles,
  Users,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {
  ChatroomMembersDialog,
  type ChatroomMembersTarget,
} from '../components/ChatroomMembersDialog.tsx';
import {DepartmentIcon} from '../components/DepartmentIcon.tsx';
import {CentreLogo} from '../components/HudumaLogo.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {RoomRulesContent, canEditRoomRules} from '../components/RoomRulesView.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Textarea} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {hasAdminRight} from '../lib/permissions.ts';

const GENERAL_STARTER_RULES = [
  '1. Treat citizens, service officers, and fellow visitors with respect.',
  '2. Keep #general focused on Huduma Centre announcements, directions, and general guidance.',
  '3. Never share personal passwords, PINs, or sensitive payment credentials publicly.',
  '4. Open a private chat inside the specific department room for case-specific or ID inquiries.',
].join('\n');

const DEPARTMENT_STARTER_RULES = [
  '1. Provide clear details of the service you need so the desk officer can assist promptly.',
  '2. Keep documents and photos legible; do not upload unrelated files.',
  '3. Only share National ID or phone numbers when requested inside this private department thread.',
  '4. Expect replies during official desk service hours; urgent issues can be escalated at the counter.',
].join('\n');

export const RoomRulesPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {channelId} = useParams({strict: false}) as {channelId?: string};
  const slug = channelId || 'general';
  const {user, isAuthLoading, isOnline} = useHuduma();
  const toast = useToast();

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
  });

  const {
    data: rulesData,
    isLoading,
    error: fetchError,
  } = useQuery({
    queryKey: ['channel-rules', slug],
    enabled: Boolean(user && slug),
    queryFn: () => api.getChannelRules(slug),
  });

  const channel = rulesData?.channel;
  const canEdit = canEditRoomRules(user, channel);
  const backNav = useGoBack(
    `/channels/${slug}`,
    channel?.isGeneral
      ? '#general'
      : channel?.roomType === 'custom'
        ? `#${channel.name}`
        : channel?.name || 'chat',
    {
      isAuthenticated: Boolean(user),
      centreName: bootstrap?.branding?.centerName,
    },
  );

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [rules, setRules] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [memberMgmtRoom, setMemberMgmtRoom] = useState<ChatroomMembersTarget | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);

  const isCustomRoom = channel?.roomType === 'custom';
  const isDeptRoom = Boolean(channel && !channel.isGeneral && !isCustomRoom);
  const canManageCentreRooms = hasAdminRight(user, 'canManageChatrooms');
  const canManageDepts = hasAdminRight(user, 'canManageDepartments');
  const canRenameRoom = Boolean(
    channel && (isDeptRoom ? canManageDepts : canManageCentreRooms),
  );

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (channel && !canEdit) {
      toast.warning(
        channel.isGeneral || isCustomRoom
          ? 'You do not have permission to edit centre chatrooms.'
          : 'Only assigned department desk managers or authorized centre administrators can edit this chatroom.',
      );
      void navigate({to: '/channels/$channelId', params: {channelId: channel.slug}});
    }
  }, [user, isAuthLoading, channel, isCustomRoom, canEdit, navigate, toast]);

  useEffect(() => {
    if (!channel) return;
    setName(channel.name || '');
    setDescription(channel.description || '');
    setRules(channel.rules || '');
    setIsPublic(channel.isPublic !== false);
    setSavedBanner(false);
    setErrorMsg(null);
  }, [channel]);

  const cleanEditedName = name.trim().replace(/^#+/, '').trim();

  const previewChannel = useMemo(() => {
    if (!channel) return null;
    return {
      ...channel,
      name: canRenameRoom && cleanEditedName ? cleanEditedName : channel.name,
      description,
      rules,
      isPublic,
    };
  }, [channel, canRenameRoom, cleanEditedName, description, rules, isPublic]);

  const hasChanges = Boolean(
    channel &&
      ((canRenameRoom && cleanEditedName !== (channel.name || '')) ||
        description !== (channel.description || '') ||
        rules !== (channel.rules || '') ||
        isPublic !== (channel.isPublic !== false)),
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel || !canEdit || saving || !isOnline) return;
    if (canRenameRoom && !cleanEditedName) {
      setErrorMsg('Chatroom name cannot be empty.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setSavedBanner(false);
    try {
      await api.updateChannelRules(channel.slug, {
        ...(canRenameRoom ? {name: cleanEditedName} : {}),
        description,
        rules,
        isPublic,
      });
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['channel-rules', channel.slug]}),
        queryClient.invalidateQueries({queryKey: ['channels']}),
        queryClient.invalidateQueries({queryKey: ['messages']}),
        queryClient.invalidateQueries({queryKey: ['department-settings', channel.slug]}),
        queryClient.invalidateQueries({queryKey: ['public-department', channel.slug]}),
        queryClient.invalidateQueries({queryKey: ['bootstrap-status']}),
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      ]);
      setSavedBanner(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save chatroom settings';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (isAuthLoading || !user) return null;

  const branding = bootstrap?.branding;
  const centreName = branding?.centerName || 'Huduma Hub';
  const accent = isDeptRoom && channel?.accentColor ? channel.accentColor : '#DC2626';
  const liveDisplayName = (canRenameRoom && cleanEditedName) || channel?.name || '';

  return (
    <div className="min-h-screen bg-white text-black dark:bg-neutral-950 dark:text-neutral-100">
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white/95 backdrop-blur-xs dark:border-neutral-800 dark:bg-neutral-950/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={backNav.goBack}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 hover:text-black dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{backNav.label}</span>
            </button>

            {channel && (
              <div className="flex min-w-0 items-center gap-2.5">
                <div
                  className="hidden h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100 sm:flex dark:border-neutral-800 dark:bg-neutral-900"
                  style={
                    isDeptRoom && !channel.logoUrl
                      ? {borderColor: accent, color: accent}
                      : undefined
                  }
                >
                  {channel.isGeneral ? (
                    <CentreLogo
                      logoUrl={channel.logoUrl || branding?.logoUrl}
                      centerName={centreName}
                      alt={centreName}
                      size="sm"
                      framed={false}
                      className="h-full w-full border-0"
                    />
                  ) : isCustomRoom ? (
                    <Hash className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />
                  ) : channel.logoUrl ? (
                    <MediaImage
                      src={channel.logoUrl}
                      alt=""
                      wrapperClassName="h-full w-full"
                      placeholderContent={<DepartmentIcon name={channel.iconName} className="h-4 w-4 opacity-50" />}
                      fallback={<DepartmentIcon name={channel.iconName} className="h-4 w-4" />}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <DepartmentIcon name={channel.iconName} className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <h1 className="truncate font-display text-base font-bold text-black dark:text-white">
                    {channel.isGeneral
                      ? 'Edit #general chatroom'
                      : isCustomRoom
                        ? `Edit #${liveDisplayName}`
                        : `Edit ${liveDisplayName}`}
                  </h1>
                </div>
              </div>
            )}
          </div>

          {channel && isDeptRoom && (
            <Link
              to="/departments/$slug"
              params={{slug: channel.slug}}
              className="hidden items-center gap-1 text-xs font-semibold text-neutral-600 hover:text-black sm:inline-flex dark:text-neutral-400 dark:hover:text-white"
            >
              <span>Public desk page</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <OfflineBanner />

        {isLoading ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="h-96 animate-pulse rounded-2xl border border-neutral-200 bg-neutral-50 lg:col-span-7 dark:border-neutral-800 dark:bg-neutral-900" />
            <div className="h-96 animate-pulse rounded-2xl border border-neutral-200 bg-neutral-50 lg:col-span-5 dark:border-neutral-800 dark:bg-neutral-900" />
          </div>
        ) : fetchError || !channel ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            <p className="font-semibold">
              {fetchError instanceof Error ? fetchError.message : 'Unable to load this room.'}
            </p>
            <Link
              to="/channels/$channelId"
              params={{channelId: 'general'}}
              className="mt-3 inline-flex items-center gap-1.5 font-semibold underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Return to #general</span>
            </Link>
          </div>
        ) : !canEdit ? null : (
          <div className="grid gap-8 lg:grid-cols-12">
            {/* Editor */}
            <form onSubmit={handleSave} className="space-y-6 lg:col-span-7">
              <div className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 dark:border-neutral-800 dark:bg-neutral-900/40">
                <div className="flex items-start justify-between gap-4 border-b border-neutral-100 pb-4 dark:border-neutral-800">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      {channel.isGeneral || isCustomRoom ? (
                        <Hash className="h-3.5 w-3.5" />
                      ) : (
                        <ScrollText className="h-3.5 w-3.5" />
                      )}
                      <span>Edit Chatroom</span>
                    </div>
                    <h2 className="mt-1 font-display text-xl font-bold text-black dark:text-white">
                      {channel.isGeneral
                        ? `#general${liveDisplayName ? ` · ${liveDisplayName}` : ''}`
                        : isCustomRoom
                          ? `#${liveDisplayName}`
                          : liveDisplayName}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                      Update chatroom details, access &amp; visibility, description, and rules. Changes publish immediately.
                    </p>
                  </div>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                  >
                    {errorMsg}
                  </div>
                )}

                {savedBanner && (
                  <div
                    role="status"
                    className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Check className="h-4 w-4" />
                      <span>Chatroom settings, access &amp; guidelines saved and synced live.</span>
                    </span>
                    <Link
                      to="/channels/$channelId"
                      params={{channelId: channel.slug}}
                      className="font-semibold underline"
                    >
                      Open room
                    </Link>
                  </div>
                )}

                <div className="mt-5 space-y-5">
                  {canRenameRoom && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <label
                          htmlFor="room-name-input"
                          className="text-sm font-semibold text-black dark:text-white"
                        >
                          {channel.isGeneral
                            ? 'Lobby Title'
                            : isCustomRoom
                              ? 'Chatroom Name'
                              : 'Department Room Name'}
                        </label>
                        <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                          {name.length}/120
                        </span>
                      </div>
                      {isCustomRoom ? (
                        <div className="relative">
                          <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                          <Input
                            id="room-name-input"
                            required
                            maxLength={120}
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="e.g. youth-clinic-coordinators"
                            className="w-full py-2 pl-8 pr-3 text-sm"
                          />
                        </div>
                      ) : (
                        <Input
                          id="room-name-input"
                          required
                          maxLength={120}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder={
                            channel.isGeneral ? 'General Lobby' : 'Department room name'
                          }
                        />
                      )}
                      <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                        {channel.isGeneral
                          ? 'Shown alongside #general in room info panels.'
                          : 'Updates the room name shown in the channel list, chat header, and Rules & Description panel.'}
                      </p>
                    </div>
                  )}

                  <div>
                    <div className="mb-1.5 text-sm font-semibold text-black dark:text-white">
                      Access &amp; Visibility
                    </div>
                    {channel.isGeneral || isCustomRoom ? (
                      <div className="space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label
                            className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-xs transition ${
                              isPublic
                                ? 'border-emerald-600 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30'
                                : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600'
                            }`}
                          >
                            <input
                              type="radio"
                              name="room-access-visibility"
                              checked={isPublic}
                              onChange={() => setIsPublic(true)}
                              className="mt-0.5 h-4 w-4 accent-emerald-600"
                            />
                            <div>
                              <div className="flex items-center gap-1.5 font-bold text-black dark:text-white">
                                <Globe className="h-3.5 w-3.5 text-emerald-600" />
                                <span>Public for all users</span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                Visible to every registered citizen, department officer, manager, and administrator.
                              </p>
                            </div>
                          </label>
                          <label
                            className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-xs transition ${
                              !isPublic
                                ? 'border-red-600 bg-red-50/50 dark:border-red-500 dark:bg-red-950/30'
                                : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600'
                            }`}
                          >
                            <input
                              type="radio"
                              name="room-access-visibility"
                              checked={!isPublic}
                              onChange={() => setIsPublic(false)}
                              className="mt-0.5 h-4 w-4 accent-red-600"
                            />
                            <div>
                              <div className="flex items-center gap-1.5 font-bold text-black dark:text-white">
                                <Lock className="h-3.5 w-3.5 text-red-600" />
                                <span>Private (selected users only)</span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                Only added members and the centre administrator can see and participate here.
                              </p>
                            </div>
                          </label>
                        </div>

                        {!isPublic && canManageCentreRooms && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                            <span className="text-neutral-700 dark:text-neutral-300">
                              Invited members:{' '}
                              <span className="font-semibold text-black dark:text-white">
                                {channel.memberCount ?? 0}
                              </span>
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!isOnline}
                              onClick={() =>
                                setMemberMgmtRoom({
                                  id: channel.id,
                                  name: liveDisplayName || channel.name,
                                  isGeneral: channel.isGeneral,
                                  isPublic,
                                })
                              }
                            >
                              <Users className="h-3.5 w-3.5" />
                              <span>Manage room members</span>
                            </Button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label
                            className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-xs transition ${
                              isPublic
                                ? 'border-emerald-600 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30'
                                : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600'
                            }`}
                          >
                            <input
                              type="radio"
                              name="dept-directory-visibility"
                              checked={isPublic}
                              onChange={() => setIsPublic(true)}
                              className="mt-0.5 h-4 w-4 accent-emerald-600"
                            />
                            <div>
                              <div className="flex items-center gap-1.5 font-bold text-black dark:text-white">
                                <Globe className="h-3.5 w-3.5 text-emerald-600" />
                                <span>Public directory</span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                Listed in the centre directory and citizen onboarding so anyone can join.
                              </p>
                            </div>
                          </label>
                          <label
                            className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-xs transition ${
                              !isPublic
                                ? 'border-red-600 bg-red-50/50 dark:border-red-500 dark:bg-red-950/30'
                                : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600'
                            }`}
                          >
                            <input
                              type="radio"
                              name="dept-directory-visibility"
                              checked={!isPublic}
                              onChange={() => setIsPublic(false)}
                              className="mt-0.5 h-4 w-4 accent-red-600"
                            />
                            <div>
                              <div className="flex items-center gap-1.5 font-bold text-black dark:text-white">
                                <EyeOff className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-300" />
                                <span>Unlisted (link &amp; QR only)</span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                Hidden from public directory browsing; reachable via direct link, QR poster, or existing threads.
                              </p>
                            </div>
                          </label>
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          Citizen conversations inside a department desk always remain private 1-to-1 inquiry threads.
                        </p>
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label
                        htmlFor="room-description-input"
                        className="text-sm font-semibold text-black dark:text-white"
                      >
                        Room Description
                      </label>
                      <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                        {description.length}/600
                      </span>
                    </div>
                    <Textarea
                      id="room-description-input"
                      rows={3}
                      maxLength={600}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={
                        channel.isGeneral
                          ? `Describe what visitors and officers should expect in ${centreName}'s #general room.`
                          : `Describe the services, scope, and purpose of ${channel.name}.`
                      }
                    />
                    <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                      Displayed in the chat header summary and at the top of the room info side panel.
                    </p>
                  </div>

                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="room-rules-input"
                        className="text-sm font-semibold text-black dark:text-white"
                      >
                        Chatroom Rules
                      </label>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setRules((prev) => {
                              const starter =
                                channel.isGeneral || isCustomRoom
                                  ? GENERAL_STARTER_RULES
                                  : DEPARTMENT_STARTER_RULES;
                              return prev.trim() ? `${prev.trim()}\n${starter}` : starter;
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Insert starter rules</span>
                        </button>
                        <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                          {rules.length}/6000
                        </span>
                      </div>
                    </div>
                    <Textarea
                      id="room-rules-input"
                      rows={10}
                      maxLength={6000}
                      value={rules}
                      onChange={(e) => setRules(e.target.value)}
                      placeholder={
                        '1. Keep inquiries polite and relevant to Huduma services.\n2. Share documents clearly and never post sensitive PINs.\n3. Use @mentions to reach specific officers or departments.'
                      }
                      className="font-sans leading-relaxed"
                    />
                    <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                      Enter one rule per line. Numbered or bulleted lines are formatted into numbered cards automatically.
                    </p>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-5 dark:border-neutral-800">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!hasChanges || saving}
                    onClick={() => {
                      setName(channel.name || '');
                      setDescription(channel.description || '');
                      setRules(channel.rules || '');
                      setIsPublic(channel.isPublic !== false);
                      setSavedBanner(false);
                      setErrorMsg(null);
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset changes</span>
                  </Button>

                  <div className="flex items-center gap-2.5">
                    <Link
                      to="/channels/$channelId"
                      params={{channelId: channel.slug}}
                      className="inline-flex items-center rounded-lg border border-neutral-200 px-4 py-2 text-sm font-medium text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      Cancel
                    </Link>
                    <Button
                      type="submit"
                      disabled={saving || !isOnline}
                      style={isDeptRoom ? {backgroundColor: accent, borderColor: accent} : undefined}
                    >
                      <Save className="h-4 w-4" />
                      <span>{saving ? 'Saving…' : 'Save chatroom'}</span>
                    </Button>
                  </div>
                </div>
              </div>
            </form>

            {/* Live Side-Panel Preview */}
            <div className="lg:col-span-5">
              <div className="sticky top-20 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-5 sm:p-6 dark:border-neutral-800 dark:bg-neutral-900/50">
                <div className="mb-4 flex items-center justify-between border-b border-neutral-200 pb-3 dark:border-neutral-800">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      Live Viewer Preview
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                      How members see this room in the Rules &amp; Description panel
                    </p>
                  </div>
                </div>

                {previewChannel && (
                  <RoomRulesContent channel={previewChannel} branding={branding} />
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      <ChatroomMembersDialog
        room={memberMgmtRoom}
        onClose={() => setMemberMgmtRoom(null)}
        isOnline={isOnline}
        currentUserId={user.id}
        onMembersChanged={async () => {
          if (channel) {
            await queryClient.invalidateQueries({queryKey: ['channel-rules', channel.slug]});
          }
        }}
      />
    </div>
  );
};
