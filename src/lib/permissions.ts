import type {UserRole} from './api.ts';

export interface ManagerPermissions {
  canParticipateInChat: boolean;
  canModerateMessages: boolean;
  canManageDepartments: boolean;
  canManageChatrooms: boolean;
  canManageEvents: boolean;
  canSendBroadcasts: boolean;
  canManageUsers: boolean;
  canManageSettings: boolean;
}

export type ManagerPermissionKey = keyof ManagerPermissions;

export const DEFAULT_MANAGER_PERMISSIONS: ManagerPermissions = {
  canParticipateInChat: false,
  canModerateMessages: false,
  canManageDepartments: false,
  canManageChatrooms: false,
  canManageEvents: false,
  canSendBroadcasts: false,
  canManageUsers: false,
  canManageSettings: false,
};

export const ALL_MANAGER_PERMISSIONS: ManagerPermissions = {
  canParticipateInChat: true,
  canModerateMessages: true,
  canManageDepartments: true,
  canManageChatrooms: true,
  canManageEvents: true,
  canSendBroadcasts: true,
  canManageUsers: true,
  canManageSettings: true,
};

export const MANAGER_PERMISSION_KEYS: ReadonlyArray<ManagerPermissionKey> = [
  'canParticipateInChat',
  'canModerateMessages',
  'canManageDepartments',
  'canManageChatrooms',
  'canManageEvents',
  'canSendBroadcasts',
  'canManageUsers',
  'canManageSettings',
];

export const MANAGER_PERMISSION_ITEMS: ReadonlyArray<{
  key: ManagerPermissionKey;
  label: string;
  description: string;
}> = [
  {
    key: 'canParticipateInChat',
    label: 'Chat & inquiry replies',
    description: 'Send messages, react, and mark citizen inquiries open or resolved.',
  },
  {
    key: 'canModerateMessages',
    label: 'Message moderation',
    description: 'Pin or unpin messages and remove non-media messages from rooms.',
  },
  {
    key: 'canManageDepartments',
    label: 'Departments & desks',
    description: 'Create, approve, block, edit rules/settings, and remove service desks.',
  },
  {
    key: 'canManageChatrooms',
    label: 'Centre chatrooms',
    description: 'Create, edit, block, or delete #general/topic rooms and manage members.',
  },
  {
    key: 'canManageEvents',
    label: 'Centre events',
    description: 'Create, edit, publish, cancel, and delete public Huduma Centre events.',
  },
  {
    key: 'canSendBroadcasts',
    label: 'Centre broadcasts',
    description: 'Publish official centre-wide announcements to #general, push, and email.',
  },
  {
    key: 'canManageUsers',
    label: 'User accounts & requests',
    description: 'Create or edit citizen/officer accounts, block users, and approve phone updates.',
  },
  {
    key: 'canManageSettings',
    label: 'Centre profile & settings',
    description: 'Edit centre details, emblem, sign-up policy, upload limits, and mail/push config.',
  },
];

export const MANAGER_PERMISSION_PRESETS: ReadonlyArray<{
  id: 'readonly' | 'moderator' | 'operations' | 'full';
  label: string;
  permissions: ManagerPermissions;
}> = [
  {
    id: 'readonly',
    label: 'Read-only monitor',
    permissions: {...DEFAULT_MANAGER_PERMISSIONS},
  },
  {
    id: 'moderator',
    label: 'Chat & events',
    permissions: {
      ...DEFAULT_MANAGER_PERMISSIONS,
      canParticipateInChat: true,
      canModerateMessages: true,
      canManageChatrooms: true,
      canManageEvents: true,
    },
  },
  {
    id: 'operations',
    label: 'Operations manager',
    permissions: {
      canParticipateInChat: true,
      canModerateMessages: true,
      canManageDepartments: true,
      canManageChatrooms: true,
      canManageEvents: true,
      canSendBroadcasts: true,
      canManageUsers: false,
      canManageSettings: false,
    },
  },
  {
    id: 'full',
    label: 'Full manager',
    permissions: {...ALL_MANAGER_PERMISSIONS},
  },
];

export function parsePermissions(raw: unknown): ManagerPermissions {
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          obj = parsed as Record<string, unknown>;
        }
      } catch {
        obj = null;
      }
    }
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }

  const next: ManagerPermissions = {...DEFAULT_MANAGER_PERMISSIONS};
  if (obj) {
    for (const key of MANAGER_PERMISSION_KEYS) {
      if (typeof obj[key] === 'boolean') {
        next[key] = obj[key] as boolean;
      }
    }
  }
  return next;
}

export function serializePermissions(raw: unknown): string {
  return JSON.stringify(parsePermissions(raw));
}

export function resolveUserPermissions(
  user?: {role?: UserRole | string; permissions?: Partial<ManagerPermissions> | null} | null,
): ManagerPermissions {
  if (!user) return {...DEFAULT_MANAGER_PERMISSIONS};
  if (user.role === 'admin') return {...ALL_MANAGER_PERMISSIONS};
  if (user.role === 'manager') return parsePermissions(user.permissions);
  return {...DEFAULT_MANAGER_PERMISSIONS};
}

export function hasAdminRight(
  user:
    | {role?: UserRole | string; permissions?: Partial<ManagerPermissions> | null}
    | null
    | undefined,
  key: ManagerPermissionKey,
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'manager') return false;
  return resolveUserPermissions(user)[key];
}

export function countGrantedRights(
  perms: Partial<ManagerPermissions> | null | undefined,
): number {
  const resolved = parsePermissions(perms);
  return MANAGER_PERMISSION_KEYS.reduce((sum, key) => sum + (resolved[key] ? 1 : 0), 0);
}

export function formatManagerRightsSummary(
  role: UserRole | string,
  perms?: Partial<ManagerPermissions> | null,
): string {
  if (role === 'admin') return 'Full administrator rights';
  if (role !== 'manager') return '';
  const count = countGrantedRights(perms);
  if (count === 0) return 'Read-only monitor';
  if (count === MANAGER_PERMISSION_KEYS.length) return 'All manager rights';
  return `${count} of ${MANAGER_PERMISSION_KEYS.length} rights`;
}

export function getManagerPermissionLabel(key: ManagerPermissionKey): string {
  return MANAGER_PERMISSION_ITEMS.find((item) => item.key === key)?.label || key;
}
