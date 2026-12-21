import {Link, useNavigate, useSearch} from '@tanstack/react-router';
import {Globe, Hash, ListChecks, Lock, Plus, Search} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FIELD,
  ADMIN_ROLE_LABELS,
  ADMIN_ROW_NEUTRAL,
  AdminField,
} from '../components/AdminUiPrimitives.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Textarea} from '../components/ui/input.tsx';
import {
  useAdminActions,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
} from '../lib/adminHelpers.ts';
import {api} from '../lib/api.ts';

const GENERAL_STARTER_RULES = [
  '1. Treat citizens, service officers, and fellow visitors with respect.',
  '2. Keep #general focused on Huduma Centre announcements, directions, and general guidance.',
  '3. Never share personal passwords, PINs, or sensitive payment credentials publicly.',
  '4. Open a private chat inside the specific department room for case-specific or ID inquiries.',
].join('\n');

const CUSTOM_ROOM_STARTER_RULES = [
  '1. Keep discussions focused on this room’s purpose and Huduma Centre services.',
  '2. Treat citizens, service officers, and fellow members with respect.',
  '3. Never share personal passwords, PINs, or sensitive payment credentials publicly.',
  '4. Use @mentions to notify specific officers or departments when needed.',
].join('\n');

export const AdminChatroomCreatePage: React.FC = () => {
  const navigate = useNavigate();
  const search = useSearch({from: '/admin-shell/admin/chatrooms/new'});
  const {user, ready, isOnline} = useAdminGuard('canManageChatrooms');
  const {data} = useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();
  const {isBusy, runAction} = useAdminActions();

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const appliedTypeRef = useRef<string | undefined>(undefined);

  const [chatroomForm, setChatroomForm] = useState({
    name: '',
    description: '',
    rules: '',
    isGeneral: false,
    isPublic: false,
  });
  const [chatroomInitialMemberIds, setChatroomInitialMemberIds] = useState<number[]>([]);
  const [chatroomInitialSearch, setChatroomInitialSearch] = useState('');
  const [chatroomFormError, setChatroomFormError] = useState<string | null>(null);

  const allUsers = data?.users || [];
  const customChatrooms = data?.customChatrooms || [];
  const generalRoom = useMemo(
    () => customChatrooms.find((r) => r.isGeneral) || null,
    [customChatrooms],
  );

  useEffect(() => {
    if (!ready) return;
    if (appliedTypeRef.current === search.type) return;
    appliedTypeRef.current = search.type;
    if (search.type === 'general' && !generalRoom) {
      setChatroomForm({
        name: 'General Lobby',
        description:
          'Centre reception lobby for citizens, department officers, and administrators.',
        rules: '',
        isGeneral: true,
        isPublic: true,
      });
    } else if (search.type === 'room') {
      setChatroomForm((prev) => ({
        ...prev,
        isGeneral: false,
      }));
    }
    window.setTimeout(() => {
      nameInputRef.current?.focus({preventScroll: true});
    }, 60);
  }, [ready, search.type, generalRoom]);

  const activeChatroomUsers = useMemo(
    () => allUsers.filter((u) => !u.isBlocked && u.id !== user?.id),
    [allUsers, user?.id],
  );

  const filteredInitialChatroomUsers = useMemo(() => {
    const q = chatroomInitialSearch.trim().toLowerCase();
    if (!q) return activeChatroomUsers;
    return activeChatroomUsers.filter((u) =>
      [u.name, u.email, u.phone, u.nationalId, ADMIN_ROLE_LABELS[u.role] || u.role].some((v) =>
        v?.toLowerCase().includes(q),
      ),
    );
  }, [activeChatroomUsers, chatroomInitialSearch]);

  if (!ready) return null;

  const handleCreateChatroom = async (e: React.FormEvent) => {
    e.preventDefault();
    setChatroomFormError(null);
    const cleanName = chatroomForm.name.trim().replace(/^#+/, '').trim();
    const cleanDesc = chatroomForm.description.trim();
    if (!cleanName || !cleanDesc) {
      setChatroomFormError('Chatroom name and description are required.');
      return;
    }

    const form = new FormData();
    form.append('name', cleanName);
    form.append('description', cleanDesc);
    form.append('rules', chatroomForm.rules);
    form.append('isPublic', String(chatroomForm.isPublic));
    if (chatroomForm.isGeneral && !generalRoom) {
      form.append('isGeneral', 'true');
    }
    if (!chatroomForm.isPublic) {
      form.append('memberIds', JSON.stringify(chatroomInitialMemberIds));
    }

    const ok = await runAction(
      'create-chatroom',
      async () => {
        await api.createChatroom(form);
        await refreshAll();
        return chatroomForm.isGeneral && !generalRoom
          ? '#general chatroom created.'
          : 'Chatroom created.';
      },
      'Failed to create chatroom',
    );
    if (ok) {
      void navigate({to: '/admin/chatrooms'});
    }
  };

  return (
    <AdminLayout
      title={chatroomForm.isGeneral && !generalRoom ? 'Create #general chatroom' : 'Create chatroom'}
      description="Configure a public centre reception lobby or a private coordination room with optional initial members."
      breadcrumbs={[
        {label: 'Operations'},
        {label: 'Chatrooms', to: '/admin/chatrooms'},
        {label: 'Create chatroom'},
      ]}
      maxWidthClassName="max-w-4xl"
    >
      <form
        onSubmit={(e) => void handleCreateChatroom(e)}
        className="space-y-6 border-t border-neutral-200 pt-6 dark:border-neutral-800"
      >
        {!generalRoom && (
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() =>
                setChatroomForm((p) => ({
                  ...p,
                  isGeneral: false,
                  name: p.isGeneral && p.name === 'General Lobby' ? '' : p.name,
                }))
              }
              className={`rounded-xl border px-4 py-3 text-left transition ${
                !chatroomForm.isGeneral
                  ? 'border-red-600 bg-red-50/50 dark:border-red-500 dark:bg-red-950/30'
                  : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-black dark:text-white">
                <Hash className="h-3.5 w-3.5 text-red-600" />
                <span>Custom chatroom</span>
              </div>
              <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                Topic room, clinic group, or staff coordination channel.
              </p>
            </button>
            <button
              type="button"
              onClick={() =>
                setChatroomForm((p) => ({
                  ...p,
                  isGeneral: true,
                  name: p.name.trim() ? p.name : 'General Lobby',
                  description: p.description.trim()
                    ? p.description
                    : 'Centre reception lobby for citizens, department officers, and administrators.',
                  isPublic: true,
                }))
              }
              className={`rounded-xl border px-4 py-3 text-left transition ${
                chatroomForm.isGeneral
                  ? 'border-emerald-600 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30'
                  : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-black dark:text-white">
                <Hash className="h-3.5 w-3.5 text-emerald-600" />
                <span>#general reception chatroom</span>
              </div>
              <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                Main centre reception room (#general) with public or private access.
              </p>
            </button>
          </div>
        )}

        <div className="space-y-2">
          <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            Access &amp; visibility *
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-xs transition ${
                chatroomForm.isPublic
                  ? 'border-emerald-600 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30'
                  : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600'
              }`}
            >
              <input
                type="radio"
                name="chatroom-visibility"
                checked={chatroomForm.isPublic}
                onChange={() => setChatroomForm((p) => ({...p, isPublic: true}))}
                className="mt-0.5 h-4 w-4 accent-emerald-600"
              />
              <div>
                <div className="flex items-center gap-1.5 font-bold text-black dark:text-white">
                  <Globe className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Public for all users</span>
                </div>
                <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                  Every registered citizen, department officer, manager, and admin can see and join
                  this chatroom.
                </p>
              </div>
            </label>
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-xs transition ${
                !chatroomForm.isPublic
                  ? 'border-red-600 bg-red-50/50 dark:border-red-500 dark:bg-red-950/30'
                  : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600'
              }`}
            >
              <input
                type="radio"
                name="chatroom-visibility"
                checked={!chatroomForm.isPublic}
                onChange={() => setChatroomForm((p) => ({...p, isPublic: false}))}
                className="mt-0.5 h-4 w-4 accent-red-600"
              />
              <div>
                <div className="flex items-center gap-1.5 font-bold text-black dark:text-white">
                  <Lock className="h-3.5 w-3.5 text-red-600" />
                  <span>Private (selected users only)</span>
                </div>
                <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                  Only you and specific users you add can see and participate in this room.
                </p>
              </div>
            </label>
          </div>
        </div>

        <div className="grid gap-4">
          <AdminField label="Chatroom name *">
            <div className="relative">
              <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <Input
                ref={nameInputRef}
                required
                placeholder={chatroomForm.isGeneral ? 'general' : 'e.g. youth-clinic-coordinators'}
                value={chatroomForm.name}
                onChange={(e) => setChatroomForm((p) => ({...p, name: e.target.value}))}
                className="w-full py-2 pl-8 pr-3 text-sm"
              />
            </div>
          </AdminField>

          <AdminField label="Purpose / description *">
            <Input
              required
              placeholder="What this channel is used for"
              value={chatroomForm.description}
              onChange={(e) => setChatroomForm((p) => ({...p, description: e.target.value}))}
              className={ADMIN_FIELD}
            />
          </AdminField>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="admin-room-rules-input"
                className="text-xs font-medium text-neutral-700 dark:text-neutral-300"
              >
                Room guidelines (optional)
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setChatroomForm((p) => {
                      const starter = p.isGeneral
                        ? GENERAL_STARTER_RULES
                        : CUSTOM_ROOM_STARTER_RULES;
                      return {
                        ...p,
                        rules: p.rules.trim() ? `${p.rules.trim()}\n${starter}` : starter,
                      };
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                >
                  <ListChecks className="h-3.5 w-3.5" aria-hidden />
                  <span>Insert starter rules</span>
                </button>
                <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                  {chatroomForm.rules.length}/6000
                </span>
              </div>
            </div>
            <Textarea
              id="admin-room-rules-input"
              rows={8}
              maxLength={6000}
              value={chatroomForm.rules}
              onChange={(e) => setChatroomForm((p) => ({...p, rules: e.target.value}))}
              placeholder={
                '1. Keep inquiries polite and relevant to Huduma services.\n2. Share documents clearly and never post sensitive PINs.\n3. Use @mentions to reach specific officers or departments.'
              }
              className="font-sans leading-relaxed"
            />
            <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
              Enter one rule per line. Numbered or bulleted lines are formatted into numbered cards
              automatically.
            </p>
          </div>
        </div>

        {!chatroomForm.isPublic && (
          <div className="space-y-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-black dark:text-white">
                  Initial members ({chatroomInitialMemberIds.length} selected)
                </div>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Pick citizens, department officers, or managers to grant access right away. You can
                  also add or remove members anytime later.
                </p>
              </div>
              {chatroomInitialMemberIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setChatroomInitialMemberIds([])}
                  className="text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                >
                  Clear selection
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
              <Input
                type="search"
                value={chatroomInitialSearch}
                onChange={(e) => setChatroomInitialSearch(e.target.value)}
                placeholder="Filter users by name, email, phone, or role"
                className="w-full py-1.5 pl-8 pr-3 text-xs"
              />
            </div>

            <div className="max-h-52 divide-y divide-neutral-200 overflow-y-auto border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
              {filteredInitialChatroomUsers.length === 0 ? (
                <div className="p-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  No matching active users found.
                </div>
              ) : (
                filteredInitialChatroomUsers.map((u) => {
                  const checked = chatroomInitialMemberIds.includes(u.id);
                  return (
                    <label
                      key={u.id}
                      className="flex cursor-pointer items-center gap-3 px-2 py-2 text-xs hover:bg-neutral-100/50 dark:hover:bg-neutral-900/40"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setChatroomInitialMemberIds((prev) =>
                            prev.includes(u.id)
                              ? prev.filter((id) => id !== u.id)
                              : [...prev, u.id],
                          )
                        }
                        className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                      />
                      <UserAvatar
                        name={u.name}
                        color={u.avatarColor}
                        src={u.avatarUrl}
                        size="xs"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-black dark:text-white">
                          {u.name}
                        </div>
                        <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                          {ADMIN_ROLE_LABELS[u.role] || u.role} · {u.email}
                        </div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        )}

        {chatroomForm.isPublic && (
          <p className="rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-300">
            All registered users at this Huduma Centre can open and chat in a public room immediately
            after it is created.
          </p>
        )}

        {chatroomFormError && (
          <div
            role="alert"
            className="rounded-lg bg-red-50/80 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
          >
            {chatroomFormError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-200 pt-5 dark:border-neutral-800">
          <Link to="/admin/chatrooms" className={ADMIN_ROW_NEUTRAL}>
            Cancel
          </Link>
          <Button type="submit" size="sm" disabled={isBusy('create-chatroom') || !isOnline}>
            <Plus className="h-3.5 w-3.5" />
            <span>
              {isBusy('create-chatroom')
                ? 'Creating…'
                : chatroomForm.isGeneral && !generalRoom
                  ? 'Create #general chatroom'
                  : 'Create chatroom'}
            </span>
          </Button>
        </div>
      </form>
    </AdminLayout>
  );
};
