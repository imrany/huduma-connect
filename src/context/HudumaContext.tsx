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
  type ChatReaction,
} from '../lib/offlineDb.ts';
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

interface HudumaContextValue {
  user: UserProfile | null;
  isAuthLoading: boolean;
  isOnline: boolean;
  wsConnected: boolean;
  onlineUserIds: number[];
  typingUsers: TypingUser[];
  outboxCount: number;
  isSyncingOutbox: boolean;
  emailSupported: boolean;
  webpushSupported: boolean;
  maxMessageMediaMb: number;
  maxMessageMediaBytes: number;
  faceVerificationMode: FaceVerificationMode;
  faceVerificationAutoSupported: boolean;
  faceAuthEnabled: boolean;
  developerEmail: string;
  centerName: string | null;
  workspaceBooted: boolean;
  splashStage: string;
  splashProgress: number;
  setWorkspaceBootStatus: (stage: string, progress: number) => void;
  completeWorkspaceBoot: () => void;
  themeMode: ThemeMode;
  themeForced: boolean;
  userThemePreference: ThemeMode;
  effectiveTheme: 'light' | 'dark';
  setUserThemePreference: (mode: ThemeMode) => void;
  signInWithSession: (token: string, profile: UserProfile) => void;
  refreshUser: () => Promise<void>;
  logout: () => void;
  sendTyping: (channelId: number, channelIsGeneral: boolean, citizenId: number | null) => void;
  stopTyping: (channelId: number, channelIsGeneral: boolean, citizenId: number | null) => void;
  syncOutbox: () => Promise<void>;
  refreshOutboxCount: () => Promise<void>;
}

const USER_THEME_STORAGE_KEY = 'huduma-user-theme';

function readStoredUserTheme(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(USER_THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // ignore storage errors
  }
  return 'system';
}

const HudumaContext = createContext<HudumaContextValue | null>(null);

export function HudumaProvider({children}: {children: React.ReactNode}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const isOnline = useOnlineStatus();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<number[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [outboxCount, setOutboxCount] = useState(0);
  const [isSyncingOutbox, setIsSyncingOutbox] = useState(false);
  const [workspaceBooted, setWorkspaceBooted] = useState(false);
  const [splashStage, setSplashStage] = useState('Restoring your session…');
  const [splashProgress, setSplashProgress] = useState(0.2);
  const splashMinUntilRef = useRef<number>(0);
  const splashFinishTimerRef = useRef<number | null>(null);
  const [userThemePreference, setUserThemeState] = useState<ThemeMode>(readStoredUserTheme);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );
  const wsRef = useRef<WebSocket | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const toastRef = useRef(toast);

  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);

  const clearSplashTimer = useCallback(() => {
    if (splashFinishTimerRef.current !== null) {
      window.clearTimeout(splashFinishTimerRef.current);
      splashFinishTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearSplashTimer(), [clearSplashTimer]);

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    staleTime: 60_000,
    retry: false,
  });

  const emailSupported = Boolean(bootstrap?.capabilities?.emailSupported);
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
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#0a0a0a' : '#FFFFFF');
    }
  }, [effectiveTheme]);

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
        } else {
          setAuthToken(null);
          setUser(null);
        }
      })
      .catch(() => {
        // Keep current in-memory state on transient offline network error
      })
      .finally(() => {
        if (active) setIsAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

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
    if (!user || !isOnline || isSyncingOutbox) return;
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
      setIsSyncingOutbox(false);
    }
  }, [user, isOnline, isSyncingOutbox, refreshOutboxCount, queryClient]);

  useEffect(() => {
    void refreshOutboxCount();
  }, [refreshOutboxCount]);

  useEffect(() => {
    if (isOnline && user) {
      void syncOutbox();
    }
  }, [isOnline, user, syncOutbox]);

  // Clean expired typing indicators every 1s
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setTypingUsers((prev) => prev.filter((t) => t.expiresAt > now));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Listen for Service Worker push messages so open clients play notification sound + toast
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | {type?: string; payload?: {title?: string; body?: string}}
        | undefined;
      if (data?.type === 'HUDUMA_PUSH_RECEIVED') {
        const title = data.payload?.title || 'Huduma Hub Alert';
        const body = data.payload?.body || 'New activity in your service desk.';
        toastRef.current.info(body, {title});
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, []);

  // Clear local auth session immediately if an active API call detects server-side revocation
  useEffect(() => {
    const handleSessionRevoked = (event: Event) => {
      const detail = (event as CustomEvent<string | undefined>).detail;
      clearSplashTimer();
      setWorkspaceBooted(false);
      setSplashStage('Restoring your session…');
      setSplashProgress(0.2);
      setAuthToken(null);
      setUser(null);
      setIsAuthLoading(false);
      setOnlineUserIds([]);
      setTypingUsers([]);
      queryClient.clear();
      toastRef.current.warning(
        detail || 'Your session ended or was replaced on another verified device.',
        {title: 'Session Ended'},
      );
    };
    window.addEventListener('huduma:session-revoked', handleSessionRevoked);
    return () => window.removeEventListener('huduma:session-revoked', handleSessionRevoked);
  }, [queryClient, clearSplashTimer]);

  // Safety timeout so an unusually slow secondary query never locks the user on the boot splash
  useEffect(() => {
    if (!user || workspaceBooted) return;
    const timer = window.setTimeout(() => {
      clearSplashTimer();
      setWorkspaceBooted(true);
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [user, workspaceBooted, clearSplashTimer]);

  // WebSocket Lifecycle
  useEffect(() => {
    const token = getAuthToken();
    if (!user || !isOnline) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (cancelled) return;
      const wsUrl = resolveWsUrl('/ws', token ? {token} : undefined);
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!cancelled) setWsConnected(true);
      };

      ws.onclose = (ev) => {
        if (ev.code === 4003) {
          cancelled = true;
          setAuthToken(null);
          setUser(null);
          setOnlineUserIds([]);
          setTypingUsers([]);
          queryClient.clear();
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
            message?: ChatMessage;
            messageId?: number;
            channelId?: number;
            reactions?: ChatReaction[];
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
          };

          type CachedMessagesPayload = {
            channel: unknown;
            messages: ChatMessage[];
            pinnedMessages?: ChatMessage[];
            pagination?: {hasMore: boolean; nextBeforeId: number | null; limit: number};
          };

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
            const incoming = payload.message;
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
            if (incoming.senderId !== user.id && incoming.senderRole !== 'system') {
              const preview =
                incoming.content?.trim() ||
                (incoming.attachments && incoming.attachments.length > 1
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
          } else if (payload.type === 'message:updated' && payload.message) {
            const updated = payload.message;
            queryClient.setQueriesData<CachedMessagesPayload>(
              {queryKey: ['messages']},
              (old) => {
                if (!old) return old;
                const prevPinned = old.pinnedMessages || [];
                const nextPinned = updated.isPinned
                  ? [updated, ...prevPinned.filter((p) => p.id !== updated.id)]
                  : prevPinned.filter((p) => p.id !== updated.id);
                return {
                  ...old,
                  pinnedMessages: nextPinned,
                  messages: old.messages.map((m) => {
                    if (m.id === updated.id) return updated;
                    if (m.replyTo?.id === updated.id) {
                      return {
                        ...m,
                        replyTo: {...m.replyTo, content: updated.content},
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
          } else if (payload.type === 'event:updated') {
            void queryClient.invalidateQueries({queryKey: ['events']});
            void queryClient.invalidateQueries({queryKey: ['admin-events']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
          } else if (payload.type === 'config:updated') {
            void queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
            void queryClient.invalidateQueries({queryKey: ['admin-config']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
          } else if (payload.type === 'phone-change:updated') {
            void queryClient.invalidateQueries({queryKey: ['phone-change-requests']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
            if (payload.userId === user.id) {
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
          } else if (payload.type === 'face-verification:updated') {
            void queryClient.invalidateQueries({queryKey: ['face-verifications']});
            void queryClient.invalidateQueries({queryKey: ['my-face-verifications']});
            void queryClient.invalidateQueries({queryKey: ['inquiries']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
          } else if (payload.type === 'national-id:updated') {
            void queryClient.invalidateQueries({queryKey: ['my-national-id-status']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
            void queryClient.invalidateQueries({queryKey: ['inquiries']});
            if (payload.userId === user.id) {
              void api
                .me()
                .then((res) => setUser(res.user))
                .catch(() => {});
            }
          } else if (payload.type === 'data-export:updated') {
            void queryClient.invalidateQueries({queryKey: ['my-data-export-requests']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
          } else if (payload.type === 'dept-data-access:updated') {
            void queryClient.invalidateQueries({queryKey: ['inquiries']});
            void queryClient.invalidateQueries({queryKey: ['face-verifications']});
            void queryClient.invalidateQueries({queryKey: ['admin-overview']});
          }
        } catch {
          // ignore invalid frame
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
    };
  }, [user, isOnline, queryClient]);

  const setWorkspaceBootStatus = useCallback((stage: string, progress: number) => {
    setSplashStage(stage);
    setSplashProgress((prev) => Math.max(prev, Math.min(0.95, progress)));
  }, []);

  const completeWorkspaceBoot = useCallback(() => {
    if (workspaceBooted || splashFinishTimerRef.current !== null) return;
    setSplashStage('Workspace ready');
    setSplashProgress(1);
    const remaining = Math.max(180, splashMinUntilRef.current - Date.now());
    splashFinishTimerRef.current = window.setTimeout(() => {
      splashFinishTimerRef.current = null;
      setWorkspaceBooted(true);
    }, remaining);
  }, [workspaceBooted]);

  const signInWithSession = useCallback(
    (token: string, profile: UserProfile) => {
      clearSplashTimer();
      splashMinUntilRef.current = Date.now() + 700;
      setWorkspaceBooted(false);
      setSplashStage('Signing in and preparing your workspace…');
      setSplashProgress(0.32);
      setAuthToken(token);
      setUser(profile);
      setIsAuthLoading(false);
    },
    [clearSplashTimer],
  );

  const refreshUser = useCallback(async () => {
    const res = await api.me();
    setUser(res.user);
  }, []);

  const logout = useCallback(() => {
    void api.logoutSession().catch(() => {});
    clearSplashTimer();
    setWorkspaceBooted(false);
    setSplashStage('Restoring your session…');
    setSplashProgress(0.2);
    setAuthToken(null);
    setUser(null);
    setIsAuthLoading(false);
    setOnlineUserIds([]);
    setTypingUsers([]);
    queryClient.clear();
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
            key.startsWith('admin-add-')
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

  return (
    <HudumaContext.Provider
      value={{
        user,
        isAuthLoading,
        isOnline,
        wsConnected,
        onlineUserIds,
        typingUsers,
        outboxCount,
        isSyncingOutbox,
        emailSupported,
        webpushSupported,
        maxMessageMediaMb,
        maxMessageMediaBytes,
        faceVerificationMode,
        faceVerificationAutoSupported,
        faceAuthEnabled,
        developerEmail,
        centerName,
        workspaceBooted,
        splashStage,
        splashProgress,
        setWorkspaceBootStatus,
        completeWorkspaceBoot,
        themeMode,
        themeForced,
        userThemePreference,
        effectiveTheme,
        setUserThemePreference,
        signInWithSession,
        refreshUser,
        logout,
        sendTyping,
        stopTyping,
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
