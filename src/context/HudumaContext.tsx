import {useQuery, useQueryClient} from '@tanstack/react-query';
import React, {createContext, useCallback, useContext, useEffect, useRef, useState} from 'react';
import {
  api,
  getAuthToken,
  resolveWsUrl,
  setAuthToken,
  type FaceVerificationMode,
  type ThemeMode,
  type UserProfile,
  type UserRole,
} from '../lib/api.ts';
import {clearAllFaceCaptureBridgeState} from '../lib/faceCaptureBridge.ts';
import {
  clearAllOfflineCache,
  getOutboxMessages,
  removeOutboxMessage,
  type ChatMessage,
  type ChatPoll,
  type ChatReaction,
  type DirectConversation,
  type DirectMessage,
} from '../lib/offlineDb.ts';
import {
  syncWebPushSubscriptionIfPermitted,
  unsubscribeFromWebPush,
} from '../lib/pushClient.ts';
import {
  clearAllPwaCache,
  readCachedBootstrap,
  readCachedSessionUser,
  writeCachedBootstrap,
  writeCachedSessionUser,
} from '../lib/pwaCache.ts';
import {getUiThemeMetaColor, isUiThemeId, type UiThemeId} from '../lib/themes.ts';
import {useOnlineStatus} from '../lib/useOnlineStatus.ts';
import {useToast} from './ToastContext.tsx';

export interface TypingUser {
  userId: number;
  userName: string;
  userRole: UserRole;
  channelId: number;
  citizenId: number | null;
  expiresAt: number;
}

export interface DmTypingUser {
  userId: number;
  userName: string;
  userRole: UserRole;
  conversationId: number;
  expiresAt: number;
}

interface HudumaContextValue {
  user: UserProfile | null;
  isAuthLoading: boolean;
  isBootstrapLoading: boolean;
  isOnline: boolean;
  wsConnected: boolean;
  onlineUserIds: number[];
  typingUsers: TypingUser[];
  dmTypingUsers: DmTypingUser[];
  outboxCount: number;
  isSyncingOutbox: boolean;
  emailSupported: boolean;
  smtpTested: boolean;
  signupEmailVerificationEnabled: boolean;
  webpushSupported: boolean;
  maxMessageMediaMb: number;
  maxMessageMediaBytes: number;
  faceVerificationMode: FaceVerificationMode;
  faceVerificationAutoSupported: boolean;
  faceAuthEnabled: boolean;
  citizenToCitizenDmEnabled: boolean;
  developerEmail: string;
  centerName: string | null;
  themeMode: ThemeMode;
  themeForced: boolean;
  userThemePreference: ThemeMode;
  effectiveTheme: 'light' | 'dark';
  setUserThemePreference: (mode: ThemeMode) => void;
  uiTheme: UiThemeId;
  setUiTheme: (theme: UiThemeId) => void;
  doodleBackdropScope: DoodleBackdropScope;
  setDoodleBackdropScope: (scope: DoodleBackdropScope) => void;
  doodleBackdropEnabled: boolean;
  setDoodleBackdropEnabled: (enabled: boolean) => void;
  videoStreamChunkMb: number;
  setVideoStreamChunkMb: (mb: number) => void;
  signInWithSession: (token: string, profile: UserProfile) => void;
  lastLoginAt: number;
  refreshUser: () => Promise<void>;
  logout: () => void;
  sendTyping: (channelId: number, channelIsGeneral: boolean, citizenId: number | null) => void;
  stopTyping: (channelId: number, channelIsGeneral: boolean, citizenId: number | null) => void;
  sendDmTyping: (conversationId: number) => void;
  stopDmTyping: (conversationId: number) => void;
  sendWsMessage: (payload: Record<string, unknown>) => boolean;
  subscribeWsEvents: (handler: (payload: Record<string, unknown>) => void) => () => void;
  syncOutbox: () => Promise<void>;
  refreshOutboxCount: () => Promise<void>;
}

export type DoodleBackdropScope = 'off' | 'chat' | 'all';

export const VIDEO_STREAM_CHUNK_MB_PRESETS = [0.5, 1, 2, 4, 8] as const;

const USER_THEME_STORAGE_KEY = 'huduma-user-theme';
const USER_UI_THEME_STORAGE_KEY = 'huduma-ui-theme';
const USER_DOODLE_BACKDROP_STORAGE_KEY = 'huduma-doodle-backdrop';
const USER_DOODLE_BACKDROP_SCOPE_STORAGE_KEY = 'huduma-doodle-backdrop-scope';
const USER_VIDEO_STREAM_MB_STORAGE_KEY = 'huduma-video-stream-mb';

function readStoredUserTheme(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(USER_THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // ignore storage errors
  }
  return 'system';
}

function readStoredUiTheme(): UiThemeId {
  try {
    const raw = window.localStorage.getItem(USER_UI_THEME_STORAGE_KEY);
    if (isUiThemeId(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return 'classic';
}

function readStoredDoodleBackdropScope(): DoodleBackdropScope {
  try {
    const scopeRaw = window.localStorage.getItem(USER_DOODLE_BACKDROP_SCOPE_STORAGE_KEY);
    if (scopeRaw === 'chat' || scopeRaw === 'all') {
      return 'chat';
    }
    if (scopeRaw === 'off') {
      return 'off';
    }
    if (window.localStorage.getItem(USER_DOODLE_BACKDROP_STORAGE_KEY) === 'true') {
      return 'chat';
    }
  } catch {
    // ignore storage errors
  }
  return 'off';
}

function readStoredVideoStreamChunkMb(): number {
  try {
    const raw = window.localStorage.getItem(USER_VIDEO_STREAM_MB_STORAGE_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (
        Number.isFinite(parsed) &&
        (VIDEO_STREAM_CHUNK_MB_PRESETS as readonly number[]).includes(parsed)
      ) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  try {
    const nav = navigator as Navigator & {
      connection?: {saveData?: boolean; effectiveType?: string};
    };
    if (
      nav.connection?.saveData ||
      nav.connection?.effectiveType === 'slow-2g' ||
      nav.connection?.effectiveType === '2g'
    ) {
      return 0.5;
    }
  } catch {
    // ignore connection hint errors
  }
  return 2;
}

const HudumaContext = createContext<HudumaContextValue | null>(null);

export function HudumaProvider({children}: {children: React.ReactNode}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const isOnline = useOnlineStatus();
  const [user, setUser] = useState<UserProfile | null>(() => readCachedSessionUser());
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(() => !readCachedSessionUser());
  const [lastLoginAt, setLastLoginAt] = useState<number>(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<number[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [dmTypingUsers, setDmTypingUsers] = useState<DmTypingUser[]>([]);
  const [outboxCount, setOutboxCount] = useState(0);
  const [isSyncingOutbox, setIsSyncingOutbox] = useState(false);
  const [userThemePreference, setUserThemeState] = useState<ThemeMode>(readStoredUserTheme);
  const [uiTheme, setUiThemeState] = useState<UiThemeId>(readStoredUiTheme);
  const [doodleBackdropScope, setDoodleBackdropScopeState] = useState<DoodleBackdropScope>(
    readStoredDoodleBackdropScope,
  );
  const doodleBackdropEnabled = doodleBackdropScope !== 'off';
  const [videoStreamChunkMb, setVideoStreamChunkMbState] = useState<number>(
    readStoredVideoStreamChunkMb,
  );
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );
  const wsRef = useRef<WebSocket | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const lastDmTypingSentRef = useRef<number>(0);
  const syncingOutboxRef = useRef(false);
  const toastRef = useRef(toast);

  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);

  const {data: bootstrap, isLoading: isBootstrapLoading} = useQuery({
    queryKey: ['bootstrap-status'],
    initialData: () => readCachedBootstrap(),
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      const res = await api.getBootstrapStatus();
      writeCachedBootstrap(res);
      return res;
    },
    staleTime: 60_000,
    retry: false,
  });

  const emailSupported = Boolean(bootstrap?.capabilities?.emailSupported);
  const smtpTested = Boolean(bootstrap?.capabilities?.smtpTested);
  const signupEmailVerificationEnabled = Boolean(
    bootstrap?.capabilities?.signupEmailVerificationEnabled ?? (emailSupported && smtpTested),
  );
  const webpushSupported = Boolean(bootstrap?.capabilities?.webpushSupported);
  const rawMaxMediaMb = bootstrap?.capabilities?.maxMessageMediaMb;
  const maxMessageMediaMb =
    typeof rawMaxMediaMb === 'number' && Number.isFinite(rawMaxMediaMb) && rawMaxMediaMb >= 1
      ? Math.round(rawMaxMediaMb)
      : 5;
  const maxMessageMediaBytes = maxMessageMediaMb * 1024 * 1024;
  const faceVerificationMode: FaceVerificationMode =
    bootstrap?.capabilities?.faceVerificationMode === 'manual' ? 'manual' : 'auto';
  const faceVerificationAutoSupported = Boolean(
    bootstrap?.capabilities?.faceVerificationAutoSupported,
  );
  const faceAuthEnabled = bootstrap?.capabilities?.faceAuthEnabled !== false;
  const citizenToCitizenDmEnabled =
    bootstrap?.capabilities?.citizenToCitizenDmEnabled === true;
  const citizenToCitizenDmEnabledRef = useRef(citizenToCitizenDmEnabled);
  useEffect(() => {
    citizenToCitizenDmEnabledRef.current = citizenToCitizenDmEnabled;
    if (!isBootstrapLoading && !citizenToCitizenDmEnabled) {
      setDmTypingUsers([]);
      queryClient.removeQueries({queryKey: ['dm-conversations']});
      queryClient.removeQueries({queryKey: ['dm-messages']});
      queryClient.removeQueries({queryKey: ['dm-users']});
    }
  }, [citizenToCitizenDmEnabled, isBootstrapLoading, queryClient]);
  const wsEventListenersRef = useRef<Set<(payload: Record<string, unknown>) => void>>(new Set());
  const developerEmail = bootstrap?.developerEmail || 'imranmat254@gmail.com';
  const centerName = bootstrap?.branding?.centerName ?? null;
  const themeMode: ThemeMode = bootstrap?.theme?.mode ?? 'system';
  const themeForced = Boolean(bootstrap?.theme?.forced);

  const activeThemeChoice: ThemeMode = themeForced ? themeMode : userThemePreference;
  const effectiveTheme: 'light' | 'dark' =
    activeThemeChoice === 'dark'
      ? 'dark'
      : activeThemeChoice === 'light'
        ? 'light'
        : systemDark
          ? 'dark'
          : 'light';

  const setUserThemePreference = useCallback((mode: ThemeMode) => {
    setUserThemeState(mode);
    try {
      window.localStorage.setItem(USER_THEME_STORAGE_KEY, mode);
    } catch {
      // ignore storage errors
    }
  }, []);

  const setUiTheme = useCallback((theme: UiThemeId) => {
    setUiThemeState(theme);
    try {
      window.localStorage.setItem(USER_UI_THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, []);

  const setDoodleBackdropScope = useCallback((scope: DoodleBackdropScope) => {
    const normalized: DoodleBackdropScope = scope === 'all' ? 'chat' : scope;
    setDoodleBackdropScopeState(normalized);
    try {
      window.localStorage.setItem(USER_DOODLE_BACKDROP_SCOPE_STORAGE_KEY, normalized);
      window.localStorage.setItem(
        USER_DOODLE_BACKDROP_STORAGE_KEY,
        normalized === 'off' ? 'false' : 'true',
      );
    } catch {
      // ignore storage errors
    }
  }, []);

  const setDoodleBackdropEnabled = useCallback(
    (enabled: boolean) => {
      setDoodleBackdropScope(enabled ? 'chat' : 'off');
    },
    [setDoodleBackdropScope],
  );

  const setVideoStreamChunkMb = useCallback((mb: number) => {
    const normalized = (VIDEO_STREAM_CHUNK_MB_PRESETS as readonly number[]).includes(mb) ? mb : 2;
    setVideoStreamChunkMbState(normalized);
    try {
      window.localStorage.setItem(USER_VIDEO_STREAM_MB_STORAGE_KEY, String(normalized));
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const isDark = effectiveTheme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    if (uiTheme === 'classic') {
      document.documentElement.removeAttribute('data-ui-theme');
    } else {
      document.documentElement.setAttribute('data-ui-theme', uiTheme);
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', getUiThemeMetaColor(uiTheme, effectiveTheme));
    }
  }, [effectiveTheme, uiTheme]);

  // Restore persistent session from HttpOnly cookie across page reloads / browser restarts
  useEffect(() => {
    let active = true;
    void api
      .restoreSession()
      .then((res) => {
        if (!active) return;
        if (res.authenticated && res.token && res.user) {
          setAuthToken(res.token);
          setUser(res.user);
          writeCachedSessionUser(res.user);
        } else {
          setAuthToken(null);
          setUser(null);
          queryClient.clear();
          clearAllPwaCache();
          void clearAllOfflineCache().catch(() => {});
        }
      })
      .catch(() => {
        // Keep current in-memory / PWA-cached state on transient offline network error
      })
      .finally(() => {
        if (active) setIsAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [queryClient]);

  const refreshOutboxCount = useCallback(async () => {
    if (!user) {
      setOutboxCount(0);
      return;
    }
    try {
      const items = await getOutboxMessages(user.id);
      setOutboxCount(items.length);
    } catch {
      setOutboxCount(0);
    }
  }, [user]);

  const syncOutbox = useCallback(async () => {
    if (!user || !isOnline || syncingOutboxRef.current) return;
    let items: Awaited<ReturnType<typeof getOutboxMessages>> = [];
    try {
      items = await getOutboxMessages(user.id);
    } catch {
      return;
    }
    if (items.length === 0) {
      setOutboxCount(0);
      return;
    }
    syncingOutboxRef.current = true;
    setIsSyncingOutbox(true);
    let syncedCount = 0;
    try {
      for (const item of items) {
        try {
          await api.sendMessage({
            slug: item.channelSlug,
            content: item.content,
            citizenId: item.citizenId,
            recipientId: item.recipientId,
            replyToMessageId: item.replyToMessageId,
            sendAsDepartment: item.sendAsDepartment,
            clientTempId: item.clientTempId,
            files: item.files,
            file: item.fileBlob,
            fileName: item.fileName,
          });
          await removeOutboxMessage(item.clientTempId);
          syncedCount += 1;
        } catch {
          // Stop flushing if network drops mid-sync
          break;
        }
      }
      await refreshOutboxCount();
      await queryClient.invalidateQueries({queryKey: ['messages']});
      await queryClient.invalidateQueries({queryKey: ['channels']});
      if (syncedCount > 0) {
        toastRef.current.success(
          `Synced ${syncedCount} offline message${syncedCount === 1 ? '' : 's'}.`,
          {title: 'Back Online'},
        );
      }
    } finally {
      syncingOutboxRef.current = false;
      setIsSyncingOutbox(false);
    }
  }, [user, isOnline, refreshOutboxCount, queryClient]);

  useEffect(() => {
    void refreshOutboxCount();
  }, [refreshOutboxCount]);

  useEffect(() => {
    if (!isOnline || !user) return;
    void syncOutbox();
    void queryClient.invalidateQueries({refetchType: 'active'});

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void syncOutbox();
      }
    };
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);
    return () => {
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [isOnline, user, syncOutbox, queryClient]);

  useEffect(() => {
    if (!isOnline || !user || outboxCount === 0) return;
    const retryTimer = window.setInterval(() => {
      void syncOutbox();
    }, 15_000);
    return () => window.clearInterval(retryTimer);
  }, [isOnline, user, outboxCount, syncOutbox]);

  // Clean expired typing indicators every 1s
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setTypingUsers((prev) => prev.filter((t) => t.expiresAt > now));
      setDmTypingUsers((prev) => prev.filter((t) => t.expiresAt > now));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Re-sync rotated browser push subscriptions reported by the Service Worker.
  const pushUserId = user?.id ?? null;
  const pushUserPref = Boolean(user?.pushNotifications);
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | {
            type?: string;
            subscription?: PushSubscriptionJSON;
          }
        | undefined;
      if (data?.type === 'HUDUMA_PUSH_SUBSCRIPTION_CHANGED' && pushUserId && pushUserPref) {
        if (data.subscription?.endpoint && data.subscription?.keys?.p256dh && data.subscription?.keys?.auth) {
          void api.subscribePush(data.subscription).catch(() => {});
        } else {
          void syncWebPushSubscriptionIfPermitted().catch(() => {});
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, [pushUserId, pushUserPref]);

  // Keep browser Web Push subscription synced whenever user allows push and browser permission is granted
  useEffect(() => {
    if (!pushUserId || !pushUserPref || !webpushSupported || !isOnline) return;
    void syncWebPushSubscriptionIfPermitted().catch(() => {});
  }, [pushUserId, pushUserPref, webpushSupported, isOnline]);

  // Clear local auth session immediately if an active API call detects server-side revocation
  useEffect(() => {
    const handleSessionRevoked = (event: Event) => {
      const detail = (event as CustomEvent<string | undefined>).detail;
      setAuthToken(null);
      setUser(null);
      setIsAuthLoading(false);
      setOnlineUserIds([]);
      setTypingUsers([]);
      setDmTypingUsers([]);
      queryClient.clear();
      clearAllPwaCache();
      void clearAllOfflineCache().catch(() => {});
      toastRef.current.warning(
        detail || 'Your session ended or was replaced on another verified device.',
        {title: 'Session Ended'},
      );
    };
    window.addEventListener('huduma:session-revoked', handleSessionRevoked);
    return () => window.removeEventListener('huduma:session-revoked', handleSessionRevoked);
  }, [queryClient]);

  // WebSocket Lifecycle
  const wsUserId = user?.id ?? null;
  useEffect(() => {
    const token = getAuthToken();
    if (!wsUserId || !isOnline) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | undefined;
    let lastActiveSent: boolean | null = null;

    const isWindowActivelyInUse = (): boolean =>
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible' &&
      (typeof document.hasFocus !== 'function' || document.hasFocus());

    const pushPresenceState = (force = false) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const active = isWindowActivelyInUse();
      if (!force && lastActiveSent === active) return;
      lastActiveSent = active;
      try {
        ws.send(JSON.stringify({type: 'presence:state', active}));
      } catch {
        // ignore closed socket
      }
    };

    const connect = () => {
      if (cancelled) return;
      const initialActive = isWindowActivelyInUse() ? '1' : '0';
      const wsUrl = resolveWsUrl('/ws', {
        ...(token ? {token} : {}),
        active: initialActive,
      });
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!cancelled) {
          setWsConnected(true);
          pushPresenceState(true);
        }
      };

      ws.onclose = (ev) => {
        if (ev.code === 4003) {
          cancelled = true;
          setAuthToken(null);
          setUser(null);
          setOnlineUserIds([]);
          setTypingUsers([]);
          setDmTypingUsers([]);
          queryClient.clear();
          clearAllPwaCache();
          void clearAllOfflineCache().catch(() => {});
          setWsConnected(false);
          toastRef.current.warning(
            ev.reason || 'Your session ended or was revoked. Please sign in again.',
            {
              title: 'Session Ended',
            },
          );
          return;
        }
        if (!cancelled) {
          setWsConnected(false);
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data as string) as {
            type: string;
            message?: ChatMessage | DirectMessage;
            messageId?: number;
            channelId?: number;
            conversationId?: number;
            reactions?: ChatReaction[];
            poll?: ChatPoll;
            actorUserId?: number;
            onlineUserIds?: number[];
            joined?: number[];
            left?: number[];
            userId?: number;
            userName?: string;
            userRole?: UserRole;
            citizenId?: number | null;
            status?: 'open' | 'resolved' | string;
            targetVersion?: string | null;
            restarting?: boolean;
            sponsorId?: number;
            sponsorName?: string;
            action?: 'assigned' | 'removed';
          };

          type CachedMessagesPayload = {
            channel: unknown;
            messages: ChatMessage[];
            pinnedMessages?: ChatMessage[];
            pagination?: {hasMore: boolean; nextBeforeId: number | null; limit: number};
          };

          type CachedDmMessagesPayload = {
            conversation: DirectConversation;
            messages: DirectMessage[];
            pagination: {hasMore: boolean; nextBeforeId: number | null; limit: number};
          };

          if (payload.type.startsWith('call:')) {
            for (const listener of wsEventListenersRef.current) {
              try {
                listener(payload as Record<string, unknown>);
              } catch {
                // ignore listener errors
              }
            }
            return;
          }

          if (payload.type === 'presence:update' && payload.onlineUserIds) {
            setOnlineUserIds(payload.onlineUserIds);
          } else if (payload.type === 'presence:delta') {
            const joined = payload.joined || [];
            const leftSet = new Set(payload.left || []);
            if (joined.length > 0 || leftSet.size > 0) {
              setOnlineUserIds((prev) => {
                const next = new Set(prev.filter((id) => !leftSet.has(id)));
                for (const id of joined) next.add(id);
                return Array.from(next);
              });
            }
          } else if (payload.type === 'message:created' && payload.message) {
            const incoming = payload.message as ChatMessage;
            for (const q of queryClient.getQueryCache().findAll({queryKey: ['messages']})) {
              const qSelectedCitizen = q.queryKey[2];
              if (
                typeof qSelectedCitizen === 'number' &&
                typeof incoming.citizenId === 'number' &&
                qSelectedCitizen !== incoming.citizenId
              ) {
                continue;
              }
              queryClient.setQueryData<CachedMessagesPayload>(q.queryKey, (old) => {
                if (!old) return old;
                const firstChannelId =
                  (old.channel as {id?: number} | undefined)?.id ?? incoming.channelId;
                if (firstChannelId !== incoming.channelId) return old;
                const exists = old.messages.some(
                  (m) =>
                    m.id === incoming.id ||
                    (incoming.clientTempId && m.clientTempId === incoming.clientTempId),
                );
                if (exists) {
                  return {
                    ...old,
                    messages: old.messages.map((m) =>
                      incoming.clientTempId && m.clientTempId === incoming.clientTempId
                        ? incoming
                        : m,
                    ),
                  };
                }
                return {
                  ...old,
                  messages: [...old.messages, incoming],
                };
              });
            }
            if (incoming.senderId !== wsUserId && incoming.senderRole !== 'system') {
              const preview =
                incoming.content?.trim() ||
                (incoming.poll
                  ? `Poll: ${incoming.poll.question}`
                  : incoming.attachments && incoming.attachments.length > 1
                    ? `Sent ${incoming.attachments.length} attachments`
                    : incoming.attachmentName
                      ? `Sent ${incoming.attachmentName}`
                      : 'Sent an attachment');
              const toastSender =
                incoming.sendAsDepartment && incoming.senderDepartmentName
                  ? `${incoming.senderDepartmentName}${incoming.senderDepartmentShortCode ? ` (${incoming.senderDepartmentShortCode})` : ''}`
                  : incoming.senderName || 'New Message';
              toastRef.current.info(
                preview.length > 90 ? `${preview.slice(0, 90)}…` : preview,
                {title: toastSender},
              );
            }
            void queryClient.invalidateQueries({queryKey: ['channels']});
            void queryClient.invalidateQueries({queryKey: ['inquiries']});
          } else if (
            payload.type === 'reaction:updated' &&
            typeof payload.messageId === 'number' &&
            payload.reactions
          ) {
            queryClient.setQueriesData<CachedMessagesPayload>(
              {queryKey: ['messages']},
              (old) => {
                if (!old) return old;
                return {
                  ...old,
                  messages: old.messages.map((m) =>
                    m.id === payload.messageId
                      ? {...m, reactions: payload.reactions!}
                      : m,
                  ),
                };
              },
            );
          } else if (payload.type === 'poll:updated' && payload.poll) {
            const incomingPoll = payload.poll;
            const resolvePollForUser = (existing?: ChatPoll | null): ChatPoll => {
              let nextMyOptionIds: number[];
              if (!incomingPoll.isAnonymous) {
                nextMyOptionIds = incomingPoll.options
                  .filter((opt) => opt.voters?.some((v) => v.id === wsUserId))
                  .map((opt) => opt.id);
              } else if (payload.actorUserId === wsUserId) {
                nextMyOptionIds = incomingPoll.myOptionIds || [];
              } else {
                nextMyOptionIds = existing?.myOptionIds ?? [];
              }
              return {
                ...incomingPoll,
                myOptionIds: nextMyOptionIds,
              };
            };
            queryClient.setQueriesData<CachedMessagesPayload>(
              {queryKey: ['messages']},
              (old) => {
                if (!old) return old;
                return {
                  ...old,
                  pinnedMessages: old.pinnedMessages?.map((p) =>
                    p.id === incomingPoll.messageId
                      ? {
                          ...p,
                          editedAt: incomingPoll.editedAt ?? p.editedAt ?? null,
                          poll: resolvePollForUser(p.poll),
                        }
                      : p,
                  ),
                  messages: old.messages.map((m) =>
                    m.id === incomingPoll.messageId
                      ? {
                          ...m,
                          editedAt: incomingPoll.editedAt ?? m.editedAt ?? null,
                          poll: resolvePollForUser(m.poll),
                        }
                      : m,
                  ),
                };
              },
            );
          } else if (payload.type === 'message:updated' && payload.message) {
            const updated = payload.message as ChatMessage;
            const resolveUpdatedMessageForUser = (existing?: ChatMessage | null): ChatMessage => {
              if (!updated.poll) return updated;
              const incomingPoll = updated.poll;
              let nextMyOptionIds: number[];
              if (!incomingPoll.isAnonymous) {
                nextMyOptionIds = incomingPoll.options
                  .filter((opt) => opt.voters?.some((v) => v.id === wsUserId))
                  .map((opt) => opt.id);
              } else if (payload.actorUserId === wsUserId) {
                nextMyOptionIds = incomingPoll.myOptionIds || [];
              } else {
                const validOptionIds = new Set(incomingPoll.options.map((o) => o.id));
                nextMyOptionIds = (existing?.poll?.myOptionIds ?? []).filter((id) =>
                  validOptionIds.has(id),
                );
              }
              return {
                ...updated,
                poll: {
                  ...incomingPoll,
                  myOptionIds: nextMyOptionIds,
                },
              };
            };
            queryClient.setQueriesData<CachedMessagesPayload>(
              {queryKey: ['messages']},
              (old) => {
                if (!old) return old;
                const prevPinned = old.pinnedMessages || [];
                const existingPinned = prevPinned.find((p) => p.id === updated.id);
                const resolvedForPin = resolveUpdatedMessageForUser(
                  existingPinned || old.messages.find((m) => m.id === updated.id),
                );
                const nextPinned = updated.isPinned
                  ? [resolvedForPin, ...prevPinned.filter((p) => p.id !== updated.id)]
                  : prevPinned.filter((p) => p.id !== updated.id);
                return {
                  ...old,
                  pinnedMessages: nextPinned,
                  messages: old.messages.map((m) => {
                    if (m.id === updated.id) return resolveUpdatedMessageForUser(m);
                    if (m.replyTo?.id === updated.id) {
                      return {
                        ...m,
                        replyTo: {
                          ...m.replyTo,
                          content:
                            updated.content ||
                            (updated.poll ? `Poll: ${updated.poll.question}` : m.replyTo.content),
                        },
                      };
                    }
                    return m;
                  }),
                };
              },
            );
          } else if (
            payload.type === 'message:deleted' &&
            typeof payload.messageId === 'number'
          ) {
            queryClient.setQueriesData<CachedMessagesPayload>(
              {queryKey: ['messages']},
              (old) => {
                if (!old) return old;
                return {
                  ...old,
                  pinnedMessages: (old.pinnedMessages || []).filter(
                    (p) => p.id !== payload.messageId,
                  ),
                  messages: old.messages.filter((m) => m.id !== payload.messageId),
                };
              },
            );
          } else if (payload.type === 'inquiry:status') {
            void queryClient.invalidateQueries({queryKey: ['messages']});
            void queryClient.invalidateQueries({queryKey: ['inquiries']});
            void queryClient.invalidateQueries({queryKey: ['channels']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
          } else if (
            payload.type === 'typing:start' &&
            typeof payload.userId === 'number' &&
            typeof payload.channelId === 'number'
          ) {
            setTypingUsers((prev) => {
              const filtered = prev.filter(
                (t) => !(t.userId === payload.userId && t.channelId === payload.channelId),
              );
              return [
                ...filtered,
                {
                  userId: payload.userId!,
                  userName: payload.userName || 'Someone',
                  userRole: payload.userRole || 'citizen',
                  channelId: payload.channelId!,
                  citizenId: payload.citizenId ?? null,
                  expiresAt: Date.now() + 4000,
                },
              ];
            });
          } else if (payload.type === 'typing:stop' && typeof payload.userId === 'number') {
            setTypingUsers((prev) =>
              prev.filter(
                (t) =>
                  !(
                    t.userId === payload.userId &&
                    (typeof payload.channelId !== 'number' || t.channelId === payload.channelId)
                  ),
              ),
            );
          } else if (payload.type === 'department:updated') {
            void queryClient.invalidateQueries({queryKey: ['channels']});
            void queryClient.invalidateQueries({queryKey: ['participants']});
            void queryClient.invalidateQueries({queryKey: ['inquiries']});
            void queryClient.invalidateQueries({queryKey: ['channel-officers']});
            void queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
            void queryClient.invalidateQueries({queryKey: ['department-settings']});
            void queryClient.invalidateQueries({queryKey: ['channel-rules']});
            void queryClient.invalidateQueries({queryKey: ['public-department']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
            void queryClient.invalidateQueries({queryKey: ['admin-attention']});
          } else if (payload.type === 'event:updated') {
            void queryClient.invalidateQueries({queryKey: ['events']});
            void queryClient.invalidateQueries({queryKey: ['admin-events']});
            void queryClient.invalidateQueries({queryKey: ['admin-event-rsvps']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
            void queryClient.invalidateQueries({queryKey: ['admin-attention']});
          } else if (payload.type === 'config:updated') {
            void queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
            void queryClient.invalidateQueries({queryKey: ['admin-config']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
          } else if (payload.type === 'phone-change:updated') {
            void queryClient.invalidateQueries({queryKey: ['phone-change-requests']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
            void queryClient.invalidateQueries({queryKey: ['admin-attention']});
            if (payload.userId === wsUserId) {
              void api
                .me()
                .then((res) => setUser(res.user))
                .catch(() => {});
            }
          } else if (payload.type === 'inquiry:triage') {
            void queryClient.invalidateQueries({queryKey: ['inquiries']});
            void queryClient.invalidateQueries({queryKey: ['messages']});
            void queryClient.invalidateQueries({queryKey: ['channels']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
            void queryClient.invalidateQueries({queryKey: ['admin-attention']});
          } else if (payload.type === 'face-verification:updated') {
            void queryClient.invalidateQueries({queryKey: ['face-verifications']});
            void queryClient.invalidateQueries({queryKey: ['my-face-verifications']});
            void queryClient.invalidateQueries({queryKey: ['phone-change-requests']});
            void queryClient.invalidateQueries({queryKey: ['inquiries']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
            void queryClient.invalidateQueries({queryKey: ['admin-attention']});
            if (payload.userId === wsUserId) {
              void api
                .me()
                .then((res) => setUser(res.user))
                .catch(() => {});
            }
          } else if (payload.type === 'national-id:updated') {
            void queryClient.invalidateQueries({queryKey: ['my-national-id-status']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
            void queryClient.invalidateQueries({queryKey: ['admin-attention']});
            void queryClient.invalidateQueries({queryKey: ['inquiries']});
            if (payload.userId === wsUserId) {
              void api
                .me()
                .then((res) => setUser(res.user))
                .catch(() => {});
            }
          } else if (payload.type === 'data-export:updated') {
            void queryClient.invalidateQueries({queryKey: ['my-data-export-requests']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
            void queryClient.invalidateQueries({queryKey: ['admin-attention']});
          } else if (payload.type === 'partner-manager:updated') {
            void queryClient.invalidateQueries({queryKey: ['partner-portal-me']});
            void queryClient.invalidateQueries({queryKey: ['admin-user-sponsors']});
            void queryClient.invalidateQueries({queryKey: ['admin-sponsors']});
            if (payload.userId === wsUserId) {
              if (payload.action === 'assigned') {
                toastRef.current.success(
                  `You have been granted manager access for "${payload.sponsorName || 'a partner'}". Partner portal is now unlocked in your menu.`,
                  {duration: 8000},
                );
              } else if (payload.action === 'removed') {
                toastRef.current.info(
                  `Manager access for "${payload.sponsorName || 'a partner'}" has been revoked.`,
                );
              }
            }
          } else if (payload.type === 'dept-data-access:updated') {
            void queryClient.invalidateQueries({queryKey: ['inquiries']});
            void queryClient.invalidateQueries({queryKey: ['face-verifications']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
            void queryClient.invalidateQueries({queryKey: ['my-department-data-access']});
          } else if (payload.type === 'admin:attention') {
            void queryClient.invalidateQueries({queryKey: ['admin-attention']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
          } else if (
            citizenToCitizenDmEnabledRef.current &&
            payload.type === 'dm:message:created' &&
            payload.message
          ) {
            const incoming = payload.message as DirectMessage;
            setDmTypingUsers((prev) =>
              prev.filter(
                (t) =>
                  !(t.userId === incoming.senderId && t.conversationId === incoming.conversationId),
              ),
            );
            queryClient.setQueriesData<CachedDmMessagesPayload>(
              {queryKey: ['dm-messages', incoming.conversationId]},
              (old) => {
                if (!old) return old;
                const exists = old.messages.some(
                  (m) =>
                    m.id === incoming.id ||
                    (incoming.clientTempId && m.clientTempId === incoming.clientTempId),
                );
                if (exists) {
                  return {
                    ...old,
                    messages: old.messages.map((m) =>
                      incoming.clientTempId && m.clientTempId === incoming.clientTempId
                        ? incoming
                        : m,
                    ),
                  };
                }
                return {
                  ...old,
                  messages: [...old.messages, incoming],
                };
              },
            );
            const activeDmPath =
              typeof window !== 'undefined' &&
              window.location.pathname === `/dm/${incoming.conversationId}`;
            const cachedDmList = queryClient.getQueryData<{conversations: DirectConversation[]}>([
              'dm-conversations',
              wsUserId,
            ]);
            const isMutedConv = Boolean(
              cachedDmList?.conversations.find((c) => c.id === incoming.conversationId)?.isMuted,
            );
            if (incoming.senderId !== wsUserId && !activeDmPath && !isMutedConv) {
              const preview =
                incoming.content?.trim() ||
                (incoming.attachments && incoming.attachments.length > 1
                  ? `Sent ${incoming.attachments.length} attachments`
                  : incoming.attachmentName
                    ? `Sent ${incoming.attachmentName}`
                    : 'Sent an attachment');
              toastRef.current.info(
                preview.length > 90 ? `${preview.slice(0, 90)}…` : preview,
                {title: incoming.senderName || 'Private Message'},
              );
            }
            void queryClient.invalidateQueries({queryKey: ['dm-conversations']});
          } else if (
            citizenToCitizenDmEnabledRef.current &&
            payload.type === 'dm:message:updated' &&
            payload.message
          ) {
            const updated = payload.message as DirectMessage;
            queryClient.setQueriesData<CachedDmMessagesPayload>(
              {queryKey: ['dm-messages', updated.conversationId]},
              (old) => {
                if (!old) return old;
                return {
                  ...old,
                  messages: old.messages.map((m) => {
                    if (m.id === updated.id) return updated;
                    if (m.replyTo?.id === updated.id) {
                      return {
                        ...m,
                        replyTo: {
                          ...m.replyTo,
                          content: updated.content || m.replyTo.content,
                        },
                      };
                    }
                    return m;
                  }),
                };
              },
            );
            void queryClient.invalidateQueries({queryKey: ['dm-conversations']});
          } else if (
            citizenToCitizenDmEnabledRef.current &&
            payload.type === 'dm:message:deleted' &&
            typeof payload.conversationId === 'number' &&
            typeof payload.messageId === 'number'
          ) {
            queryClient.setQueriesData<CachedDmMessagesPayload>(
              {queryKey: ['dm-messages', payload.conversationId]},
              (old) => {
                if (!old) return old;
                return {
                  ...old,
                  messages: old.messages.filter((m) => m.id !== payload.messageId),
                };
              },
            );
            void queryClient.invalidateQueries({queryKey: ['dm-conversations']});
          } else if (
            citizenToCitizenDmEnabledRef.current &&
            payload.type === 'dm:reaction:updated' &&
            typeof payload.conversationId === 'number' &&
            typeof payload.messageId === 'number' &&
            payload.reactions
          ) {
            queryClient.setQueriesData<CachedDmMessagesPayload>(
              {queryKey: ['dm-messages', payload.conversationId]},
              (old) => {
                if (!old) return old;
                return {
                  ...old,
                  messages: old.messages.map((m) =>
                    m.id === payload.messageId ? {...m, reactions: payload.reactions!} : m,
                  ),
                };
              },
            );
          } else if (
            citizenToCitizenDmEnabledRef.current &&
            payload.type === 'dm:typing:start' &&
            typeof payload.userId === 'number' &&
            typeof payload.conversationId === 'number'
          ) {
            setDmTypingUsers((prev) => {
              const filtered = prev.filter(
                (t) => !(t.userId === payload.userId && t.conversationId === payload.conversationId),
              );
              return [
                ...filtered,
                {
                  userId: payload.userId!,
                  userName: payload.userName || 'Someone',
                  userRole: payload.userRole || 'citizen',
                  conversationId: payload.conversationId!,
                  expiresAt: Date.now() + 4000,
                },
              ];
            });
          } else if (
            citizenToCitizenDmEnabledRef.current &&
            payload.type === 'dm:typing:stop' &&
            typeof payload.userId === 'number'
          ) {
            setDmTypingUsers((prev) =>
              prev.filter(
                (t) =>
                  !(
                    t.userId === payload.userId &&
                    (typeof payload.conversationId !== 'number' ||
                      t.conversationId === payload.conversationId)
                  ),
              ),
            );
          }
        } catch {
          // ignore invalid frame
        }
      };
    };

    connect();

    const onVisibilityOrFocusChange = () => pushPresenceState(false);
    const onPageHide = () => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        lastActiveSent = false;
        try {
          ws.send(JSON.stringify({type: 'presence:state', active: false}));
        } catch {
          // ignore
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityOrFocusChange);
    window.addEventListener('focus', onVisibilityOrFocusChange);
    window.addEventListener('blur', onVisibilityOrFocusChange);
    window.addEventListener('pageshow', onVisibilityOrFocusChange);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityOrFocusChange);
      window.removeEventListener('focus', onVisibilityOrFocusChange);
      window.removeEventListener('blur', onVisibilityOrFocusChange);
      window.removeEventListener('pageshow', onVisibilityOrFocusChange);
      window.removeEventListener('pagehide', onPageHide);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
    };
  }, [wsUserId, isOnline, queryClient]);

  const signInWithSession = useCallback((token: string, profile: UserProfile) => {
    setAuthToken(token);
    setUser(profile);
    writeCachedSessionUser(profile);
    setIsAuthLoading(false);
    setLastLoginAt(Date.now());
  }, []);

  const refreshUser = useCallback(async () => {
    const res = await api.me();
    setUser(res.user);
    writeCachedSessionUser(res.user);
  }, []);

  const logout = useCallback(() => {
    const tokenSnapshot = getAuthToken();
    void unsubscribeFromWebPush()
      .catch(() => {})
      .finally(() => {
        void api.logoutSession().catch(() => {});
        if (tokenSnapshot && getAuthToken() === tokenSnapshot) {
          setAuthToken(null);
        }
      });
    setUser(null);
    setIsAuthLoading(false);
    setLastLoginAt(0);
    setOnlineUserIds([]);
    setTypingUsers([]);
    setDmTypingUsers([]);
    queryClient.clear();
    clearAllPwaCache();
    clearAllFaceCaptureBridgeState();
    void clearAllOfflineCache().catch(() => {});
    if (typeof window !== 'undefined') {
      try {
        for (const key of Object.keys(window.sessionStorage)) {
          if (
            key.startsWith('reg-') ||
            key.startsWith('login-') ||
            key.startsWith('huduma_face_capture_') ||
            key.startsWith('huduma-route-draft:') ||
            key.startsWith('admin-add-') ||
            key.startsWith('huduma-admin-briefing-')
          ) {
            window.sessionStorage.removeItem(key);
          }
        }
      } catch {
        // ignore storage errors
      }
    }
  }, [queryClient]);

  const sendTyping = useCallback(
    (channelId: number, channelIsGeneral: boolean, citizenId: number | null) => {
      const now = Date.now();
      if (now - lastTypingSentRef.current < 1200) return;
      lastTypingSentRef.current = now;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'typing:start',
            channelId,
            channelIsGeneral,
            citizenId,
          }),
        );
      }
    },
    [],
  );

  const stopTyping = useCallback(
    (channelId: number, channelIsGeneral: boolean, citizenId: number | null) => {
      lastTypingSentRef.current = 0;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'typing:stop',
            channelId,
            channelIsGeneral,
            citizenId,
          }),
        );
      }
    },
    [],
  );

  const sendDmTyping = useCallback((conversationId: number) => {
    if (!citizenToCitizenDmEnabledRef.current) return;
    const now = Date.now();
    if (now - lastDmTypingSentRef.current < 1200) return;
    lastDmTypingSentRef.current = now;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'dm:typing:start',
          conversationId,
        }),
      );
    }
  }, []);

  const stopDmTyping = useCallback((conversationId: number) => {
    lastDmTypingSentRef.current = 0;
    if (!citizenToCitizenDmEnabledRef.current) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'dm:typing:stop',
          conversationId,
        }),
      );
    }
  }, []);

  const sendWsMessage = useCallback((payload: Record<string, unknown>): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }, []);

  const subscribeWsEvents = useCallback(
    (handler: (payload: Record<string, unknown>) => void): (() => void) => {
      wsEventListenersRef.current.add(handler);
      return () => {
        wsEventListenersRef.current.delete(handler);
      };
    },
    [],
  );

  return (
    <HudumaContext.Provider
      value={{
        user,
        isAuthLoading,
        isBootstrapLoading,
        isOnline,
        wsConnected,
        onlineUserIds,
        typingUsers,
        dmTypingUsers,
        outboxCount,
        isSyncingOutbox,
        emailSupported,
        smtpTested,
        signupEmailVerificationEnabled,
        webpushSupported,
        maxMessageMediaMb,
        maxMessageMediaBytes,
        faceVerificationMode,
        faceVerificationAutoSupported,
        faceAuthEnabled,
        citizenToCitizenDmEnabled,
        developerEmail,
        centerName,
        themeMode,
        themeForced,
        userThemePreference,
        effectiveTheme,
        setUserThemePreference,
        uiTheme,
        setUiTheme,
        doodleBackdropScope,
        setDoodleBackdropScope,
        doodleBackdropEnabled,
        setDoodleBackdropEnabled,
        videoStreamChunkMb,
        setVideoStreamChunkMb,
        signInWithSession,
        lastLoginAt,
        refreshUser,
        logout,
        sendTyping,
        stopTyping,
        sendDmTyping,
        stopDmTyping,
        sendWsMessage,
        subscribeWsEvents,
        syncOutbox,
        refreshOutboxCount,
      }}
    >
      {children}
    </HudumaContext.Provider>
  );
}

export function useHuduma() {
  const ctx = useContext(HudumaContext);
  if (!ctx) {
    throw new Error('useHuduma must be used inside HudumaProvider');
  }
  return ctx;
}
