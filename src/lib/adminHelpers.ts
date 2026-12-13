import {useQuery, useQueryClient} from '@tanstack/react-query';
import {useNavigate} from '@tanstack/react-router';
import {useCallback, useEffect, useState} from 'react';
import {adminErrorText} from '../components/AdminUiPrimitives.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from './api.ts';
import {
  hasAdminRight,
  type ManagerPermissionKey,
  type ManagerPermissions,
} from './permissions.ts';
import {validateKenyanPhone, validateKenyanSupportPhone} from './phone.ts';

export const ADMIN_ROLE_LABELS: Record<string, string> = {
  admin: 'Administrator',
  manager: 'Centre manager',
  department: 'Department officer',
  citizen: 'Citizen',
};

export const DEFAULT_CENTRE_HOURS = 'Monday – Friday, 8:00 AM – 5:00 PM';

export function formatAdminDateTime(value: string | number | Date): string {
  return new Date(value).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function generateDepartmentAccessCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const chars = Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (n) => alphabet[n % alphabet.length],
  ).join('');
  return `HUDUMA-${chars.slice(0, 4)}-${chars.slice(4)}`;
}

export function permissionsMatchPreset(
  perms: ManagerPermissions,
  preset: ManagerPermissions,
): boolean {
  return (Object.keys(preset) as ManagerPermissionKey[]).every(
    (k) => Boolean(perms[k]) === Boolean(preset[k]),
  );
}

export function readSessionJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return fallback;
    return {...fallback, ...(JSON.parse(raw) as Partial<T>)};
  } catch {
    return fallback;
  }
}

export function validateVapidContactInput(
  subjectRaw: string,
  enabled: boolean,
  keySource?: string,
): string | null {
  const cleanSub = subjectRaw.trim();
  if (cleanSub) {
    if (cleanSub.startsWith('mailto:')) {
      const email = cleanSub.slice('mailto:'.length).trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return 'Enter a valid email address after mailto: for the notification contact.';
      }
    } else if (cleanSub.startsWith('https://')) {
      try {
        const parsed = new URL(cleanSub);
        if (parsed.protocol !== 'https:' || !parsed.hostname) {
          return 'Enter a valid https:// link for the notification contact.';
        }
      } catch {
        return 'Enter a valid https:// link for the notification contact.';
      }
    } else {
      return 'Notification contact must start with mailto: or https://.';
    }
  } else if (enabled && keySource !== 'env') {
    return 'Enter a notification contact (mailto: or https://) before enabling browser alerts.';
  }
  return null;
}

export function useAdminGuard(requiredRight?: ManagerPermissionKey) {
  const navigate = useNavigate();
  const toast = useToast();
  const {user, isAuthLoading, isOnline, emailSupported, developerEmail} = useHuduma();

  const isAdminAccount = user?.role === 'admin';
  const hasMonitorAccess = user?.role === 'admin' || user?.role === 'manager';
  const canModerateMessages = hasAdminRight(user, 'canModerateMessages');
  const canManageDepartments = hasAdminRight(user, 'canManageDepartments');
  const canManageChatrooms = hasAdminRight(user, 'canManageChatrooms');
  const canManageEvents = hasAdminRight(user, 'canManageEvents');
  const canManageUsers = hasAdminRight(user, 'canManageUsers');
  const canSendBroadcasts = hasAdminRight(user, 'canSendBroadcasts');
  const canManageSettings = hasAdminRight(user, 'canManageSettings');

  const hasRequiredRight = requiredRight ? hasAdminRight(user, requiredRight) : hasMonitorAccess;

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (!hasMonitorAccess) {
      void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
      return;
    }
    if (requiredRight && !hasAdminRight(user, requiredRight)) {
      toast.warning('You do not have permission to access that admin section.');
      void navigate({to: '/admin'});
    }
  }, [isAuthLoading, user, hasMonitorAccess, requiredRight, navigate, toast]);

  return {
    user,
    isAuthLoading,
    isOnline,
    emailSupported,
    developerEmail,
    isAdminAccount,
    hasMonitorAccess,
    hasRequiredRight,
    canModerateMessages,
    canManageDepartments,
    canManageChatrooms,
    canManageEvents,
    canManageUsers,
    canSendBroadcasts,
    canManageSettings,
    ready: Boolean(!isAuthLoading && user && hasMonitorAccess && hasRequiredRight),
  };
}

export function useAdminOverviewQuery(enabled: boolean, refetchInterval = 15000) {
  const {isOnline} = useHuduma();
  return useQuery({
    queryKey: ['admin-overview'],
    enabled: Boolean(enabled && isOnline),
    queryFn: () => api.getAdminOverview(),
    refetchInterval,
  });
}

export function useAdminRefresh() {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      queryClient.invalidateQueries({queryKey: ['channels']}),
      queryClient.invalidateQueries({queryKey: ['participants']}),
      queryClient.invalidateQueries({queryKey: ['bootstrap-status']}),
      queryClient.invalidateQueries({queryKey: ['admin-config']}),
      queryClient.invalidateQueries({queryKey: ['compliance-audit']}),
      queryClient.invalidateQueries({queryKey: ['admin-events']}),
      queryClient.invalidateQueries({queryKey: ['events']}),
    ]);
  }, [queryClient]);
}

export function useAdminActions() {
  const toast = useToast();
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const isBusy = useCallback((key: string) => busyKeys.has(key), [busyKeys]);

  const runAction = useCallback(
    async (
      key: string,
      task: () => Promise<string>,
      fallback: string,
      tone: 'success' | 'info' | 'warning' = 'success',
    ) => {
      setBusyKeys((prev) => new Set(prev).add(key));
      try {
        const message = await task();
        if (message) {
          if (tone === 'info') toast.info(message);
          else if (tone === 'warning') toast.warning(message);
          else toast.success(message);
        }
        return true;
      } catch (err) {
        toast.error(adminErrorText(err, fallback));
        return false;
      } finally {
        setBusyKeys((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [toast],
  );

  const checkPhone = useCallback(
    (value: string): string | null => {
      if (!value.trim()) return '';
      const result = validateKenyanPhone(value);
      if (!result.valid) {
        toast.warning(result.error || 'Enter a valid Kenyan phone number.');
        return null;
      }
      return result.normalized;
    },
    [toast],
  );

  const checkSupportPhone = useCallback(
    (value: string): string | null => {
      if (!value.trim()) return '';
      const result = validateKenyanSupportPhone(value);
      if (!result.valid) {
        toast.warning(
          result.error || 'Enter a valid Kenyan phone number or 4-digit support code.',
        );
        return null;
      }
      return result.normalized;
    },
    [toast],
  );

  return {isBusy, runAction, checkPhone, checkSupportPhone};
}
