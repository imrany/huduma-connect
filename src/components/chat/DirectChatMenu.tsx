import {
  Bell,
  BellOff,
  CheckCheck,
  Eraser,
  Link2,
  Mail,
  MessageCircle,
  Pin,
  PinOff,
  Trash2,
  User,
} from 'lucide-react';
import React from 'react';
import type {DirectConversation} from '../../lib/offlineDb.ts';
import {Button} from '../ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog.tsx';
import type {MenuEntry} from './MessageContextMenu.tsx';

export type DirectChatConfirmState = {
  conv: DirectConversation;
  mode: 'clear' | 'delete';
};

/** Keeps pinned private chats at the top while preserving recent-activity ordering within each group. */
export function sortDirectConversations(list: DirectConversation[]): DirectConversation[] {
  return [...list].sort((a, b) => {
    const aPinned = Boolean(a.isPinned);
    const bPinned = Boolean(b.isPinned);
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    const aTime = a.lastMessageAt || a.createdAt || '';
    const bTime = b.lastMessageAt || b.createdAt || '';
    if (aTime !== bTime) return bTime.localeCompare(aTime);
    return b.id - a.id;
  });
}

export function buildDirectChatMenuEntries(options: {
  conv: DirectConversation;
  currentUserId: number;
  isActive: boolean;
  isProfileOpen?: boolean;
  isOnline: boolean;
  onOpen: () => void;
  onViewProfile: () => void;
  onMarkRead: () => void;
  onMarkUnread: () => void;
  onTogglePin: () => void;
  onToggleMute: () => void;
  onCopyLink: () => void;
  onClearMessages: () => void;
  onDeleteChat: () => void;
}): MenuEntry[] {
  const {
    conv,
    currentUserId,
    isActive,
    isProfileOpen = false,
    isOnline,
    onOpen,
    onViewProfile,
    onMarkRead,
    onMarkUnread,
    onTogglePin,
    onToggleMute,
    onCopyLink,
    onClearMessages,
    onDeleteChat,
  } = options;

  const canMarkUnread = Boolean(
    conv.unreadCount === 0 && conv.lastMessage && conv.lastMessage.senderId !== currentUserId,
  );
  const hasMessages = Boolean(conv.lastMessage);

  const items: MenuEntry[] = [{id: 'dm-heading', heading: conv.peer.name}];

  if (!isActive) {
    items.push({
      id: 'dm-open',
      label: 'Open chat',
      icon: <MessageCircle />,
      onSelect: onOpen,
    });
  }

  items.push({
    id: 'dm-profile',
    label: isActive && isProfileOpen ? 'Hide profile' : 'View profile',
    icon: <User />,
    onSelect: onViewProfile,
  });

  items.push({id: 'dm-sep-state', separator: true});

  if (conv.unreadCount > 0) {
    items.push({
      id: 'dm-mark-read',
      label: 'Mark as read',
      icon: <CheckCheck />,
      disabled: !isOnline,
      onSelect: onMarkRead,
    });
  } else if (canMarkUnread) {
    items.push({
      id: 'dm-mark-unread',
      label: 'Mark as unread',
      icon: <Mail />,
      disabled: !isOnline,
      onSelect: onMarkUnread,
    });
  }

  items.push(
    {
      id: 'dm-toggle-pin',
      label: conv.isPinned ? 'Unpin chat' : 'Pin chat',
      icon: conv.isPinned ? <PinOff /> : <Pin />,
      disabled: !isOnline,
      onSelect: onTogglePin,
    },
    {
      id: 'dm-toggle-mute',
      label: conv.isMuted ? 'Unmute notifications' : 'Mute notifications',
      icon: conv.isMuted ? <Bell /> : <BellOff />,
      disabled: !isOnline,
      onSelect: onToggleMute,
    },
    {
      id: 'dm-copy-link',
      label: 'Copy chat link',
      icon: <Link2 />,
      onSelect: onCopyLink,
    },
  );

  items.push(
    {id: 'dm-sep-danger', separator: true},
    {
      id: 'dm-clear',
      label: 'Clear messages',
      danger: true,
      icon: <Eraser />,
      disabled: !isOnline || !hasMessages,
      onSelect: onClearMessages,
    },
    {
      id: 'dm-delete',
      label: 'Delete chat',
      danger: true,
      icon: <Trash2 />,
      disabled: !isOnline,
      onSelect: onDeleteChat,
    },
  );

  return items;
}

export function renderDirectChatRowTrailing(conv: DirectConversation): React.ReactNode {
  const showPin = Boolean(conv.isPinned);
  const showMute = Boolean(conv.isMuted);
  const hasUnread = conv.unreadCount > 0;
  const roleLabel =
    !showPin && !showMute && !hasUnread
      ? conv.peer.departmentShortCode
        ? conv.peer.departmentShortCode
        : conv.peer.role === 'admin'
          ? 'Admin'
          : conv.peer.role === 'manager'
            ? 'Manager'
            : null
      : null;

  if (!showPin && !showMute && !hasUnread && !roleLabel) return null;

  return (
    <span className="flex shrink-0 items-center gap-1">
      {showPin && (
        <Pin
          className="h-3 w-3 text-neutral-400 dark:text-neutral-500"
          aria-label="Pinned chat"
        />
      )}
      {showMute && (
        <BellOff
          className="h-3 w-3 text-neutral-400 dark:text-neutral-500"
          aria-label="Muted chat"
        />
      )}
      {hasUnread ? (
        <span
          className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold text-white tabular-nums ${
            showMute ? 'bg-neutral-400 dark:bg-neutral-600' : 'bg-emerald-600'
          }`}
        >
          {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
        </span>
      ) : roleLabel ? (
        <span
          className={
            conv.peer.departmentShortCode
              ? 'font-mono text-[10px] font-semibold text-neutral-400 dark:text-neutral-500'
              : 'text-[10px] font-medium text-neutral-400 dark:text-neutral-500'
          }
        >
          {roleLabel}
        </span>
      ) : null}
    </span>
  );
}

export const DirectChatConfirmDialog: React.FC<{
  target: DirectChatConfirmState | null;
  busy: boolean;
  isOnline: boolean;
  onClose: () => void;
  onConfirm: () => void;
}> = ({target, busy, isOnline, onClose, onConfirm}) => {
  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      maxWidthClassName="max-w-md"
    >
      {target && (
        <>
          <DialogHeader onClose={() => !busy && onClose()}>
            <DialogTitle>
              {target.mode === 'clear'
                ? `Clear messages with ${target.conv.peer.name}?`
                : `Delete chat with ${target.conv.peer.name}?`}
            </DialogTitle>
            <DialogDescription>
              {target.mode === 'clear'
                ? `This clears the message history in this chat from your view. ${target.conv.peer.name} will keep their copy of the conversation.`
                : `This removes this chat from your list and clears its message history for you. ${target.conv.peer.name} will keep their copy, and the chat will reappear if a new message is sent.`}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              {target.mode === 'clear'
                ? 'Cleared messages cannot be restored to your view.'
                : 'You can start a new chat with this person anytime from your private chats list.'}
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={busy || !isOnline}
              onClick={onConfirm}
            >
              {target.mode === 'clear' ? (
                <Eraser className="h-3.5 w-3.5" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              <span>
                {busy
                  ? 'Working…'
                  : target.mode === 'clear'
                    ? 'Clear messages'
                    : 'Delete chat'}
              </span>
            </Button>
          </DialogFooter>
        </>
      )}
    </Dialog>
  );
};
