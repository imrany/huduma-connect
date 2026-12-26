import {QueryClient, QueryClientProvider, useQuery} from '@tanstack/react-query';
import {
  createRootRoute,
  createRoute,
  createRouter,
  type ErrorComponentProps,
  Navigate,
  Outlet,
  redirect,
  RouterProvider,
  useRouterState,
} from '@tanstack/react-router';
import {motion, MotionConfig} from 'motion/react';
import {useEffect, useRef} from 'react';
import {Toaster} from './components/Toaster.tsx';
import {AdminAttentionReminder} from './components/AdminAttentionReminder.tsx';
import {AdminShell} from './components/AdminLayout.tsx';
import {AppErrorBoundary} from './components/AppErrorBoundary.tsx';
import {ChatDoodleBackdrop} from './components/chat/ChatDoodleBackdrop.tsx';
import {FaceCaptureModal} from './components/FaceCaptureModal.tsx';
import {OfflineNoticeDialog} from './components/OfflineNoticeDialog.tsx';
import {PushNotificationReminder} from './components/PushNotificationReminder.tsx';
import {VerificationReminder} from './components/VerificationReminder.tsx';
import {HudumaProvider, useHuduma} from './context/HudumaContext.tsx';
import {ToastProvider} from './context/ToastContext.tsx';
import {VoiceCallProvider} from './context/VoiceCallContext.tsx';
import {api} from './lib/api.ts';
import {PAGE_TRANSITION} from './lib/motion.ts';
import {recordVisitedRoute} from './lib/navigationHistory.ts';
import {
  hydrateQueryClientFromPwaCache,
  readCachedBootstrap,
  writeCachedBootstrap,
} from './lib/pwaCache.ts';
import {applyDocumentSeo, getDefaultRouteSeo, hasRegisteredPageSeo} from './lib/seo.ts';
import {AdminAuditLogPage} from './pages/AdminAuditLogPage.tsx';
import {AdminBroadcastCreatePage} from './pages/AdminBroadcastCreatePage.tsx';
import {AdminBroadcastsPage} from './pages/AdminBroadcastsPage.tsx';
import {AdminChatroomCreatePage} from './pages/AdminChatroomCreatePage.tsx';
import {AdminChatroomsPage} from './pages/AdminChatroomsPage.tsx';
import {AdminDashboardPage} from './pages/AdminDashboardPage.tsx';
import {AdminDepartmentCreatePage} from './pages/AdminDepartmentCreatePage.tsx';
import {AdminDepartmentsPage} from './pages/AdminDepartmentsPage.tsx';
import {AdminEventCreatePage} from './pages/AdminEventCreatePage.tsx';
import {AdminEventRsvpsPage} from './pages/AdminEventRsvpsPage.tsx';
import {AdminEventsPage} from './pages/AdminEventsPage.tsx';
import {AdminMessagesPage} from './pages/AdminMessagesPage.tsx';
import {AdminPostersPage} from './pages/AdminPostersPage.tsx';
import {AdminSettingsCentrePage} from './pages/AdminSettingsCentrePage.tsx';
import {AdminSettingsDatabasePage} from './pages/AdminSettingsDatabasePage.tsx';
import {AdminSettingsDeliveryPage} from './pages/AdminSettingsDeliveryPage.tsx';
import {AdminSettingsPrivacyPage} from './pages/AdminSettingsPrivacyPage.tsx';
import {AdminSponsorCampaignDeletePage} from './pages/AdminSponsorCampaignDeletePage.tsx';
import {AdminSponsorCampaignFormPage} from './pages/AdminSponsorCampaignFormPage.tsx';
import {AdminSponsorCreatePage} from './pages/AdminSponsorCreatePage.tsx';
import {AdminSponsorDeletePage} from './pages/AdminSponsorDeletePage.tsx';
import {AdminSponsorEditPage} from './pages/AdminSponsorEditPage.tsx';
import {AdminSponsorsPage} from './pages/AdminSponsorsPage.tsx';
import {AdminUserCreatePage} from './pages/AdminUserCreatePage.tsx';
import {AdminUserEditPage} from './pages/AdminUserEditPage.tsx';
import {AdminUsersPage} from './pages/AdminUsersPage.tsx';
import {AdminVerificationsPage} from './pages/AdminVerificationsPage.tsx';
import {CentreEventDetailPage} from './pages/CentreEventDetailPage.tsx';
import {CentreEventsPage} from './pages/CentreEventsPage.tsx';
import {CentrePublicPage} from './pages/CentrePublicPage.tsx';
import {ChatroomMembersPage} from './pages/ChatroomMembersPage.tsx';
import {ChatWorkspacePage} from './pages/ChatWorkspacePage.tsx';
import {DeleteAccountPage} from './pages/DeleteAccountPage.tsx';
import {DepartmentPublicPage} from './pages/DepartmentPublicPage.tsx';
import {DepartmentsDirectoryPage} from './pages/DepartmentsDirectoryPage.tsx';
import {DepartmentSettingsPage} from './pages/DepartmentSettingsPage.tsx';
import {DirectMessagesPage} from './pages/DirectMessagesPage.tsx';
import {InfoPage} from './pages/InfoPage.tsx';
import {LoginPage} from './pages/LoginPage.tsx';
import {NationalIdVerificationPage} from './pages/NationalIdVerificationPage.tsx';
import {PartnerPortalPage} from './pages/PartnerPortalPage.tsx';
import {PartnerPublicPage} from './pages/PartnerPublicPage.tsx';
import {PosterEditPage} from './pages/PosterEditPage.tsx';
import {PosterStudioPage} from './pages/PosterStudioPage.tsx';
import {PrivacyPolicyPage} from './pages/PrivacyPolicyPage.tsx';
import {RegisterPage} from './pages/RegisterPage.tsx';
import {RoomRulesPage} from './pages/RoomRulesPage.tsx';
import {SettingsPage} from './pages/SettingsPage.tsx';
import {ShareTargetPage} from './pages/ShareTargetPage.tsx';
import {TermsPage} from './pages/TermsPage.tsx';
import {CustomErrorPage} from './pages/ErrorPage.tsx';
import {CustomNotFoundPage} from './pages/NotFoundPage.tsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: 'offlineFirst',
      staleTime: 1000 * 30,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

hydrateQueryClientFromPwaCache(queryClient);

function IndexRedirect() {
  const {user, isAuthLoading} = useHuduma();
  const {data: bootstrap, isLoading: isBootstrapLoading} = useQuery({
    queryKey: ['bootstrap-status'],
    initialData: () => readCachedBootstrap(),
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      const res = await api.getBootstrapStatus();
      writeCachedBootstrap(res);
      return res;
    },
    retry: 1,
  });

  if (isAuthLoading || (!user && isBootstrapLoading)) {
    return null;
  }
  if (user) {
    return <Navigate to="/channels/$channelId" params={{channelId: 'general'}} />;
  }
  if (bootstrap && !bootstrap.hasAdmin) {
    return <Navigate to="/login" />;
  }
  return <Navigate to="/centre" />;
}

function AnimatedRootShell() {
  const pathname = useRouterState({select: (s) => s.location.pathname});
  const href = useRouterState({select: (s) => s.location.href});
  const hasMountedRef = useRef(false);
  useEffect(() => {
    hasMountedRef.current = true;
  }, []);
  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    initialData: () => readCachedBootstrap(),
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      const res = await api.getBootstrapStatus();
      writeCachedBootstrap(res);
      return res;
    },
    staleTime: 1000 * 60,
    retry: 1,
  });
  useEffect(() => {
    if (!hasRegisteredPageSeo(pathname)) {
      applyDocumentSeo(getDefaultRouteSeo(pathname, bootstrap?.branding));
    }
  }, [pathname, bootstrap?.branding]);
  const lastRecordedHrefRef = useRef<string | null>(null);
  if (lastRecordedHrefRef.current !== href) {
    recordVisitedRoute(href);
    lastRecordedHrefRef.current = href;
  }
  const {doodleBackdropScope} = useHuduma();
  const isChatWorkspace =
    (pathname.startsWith('/channels/') &&
      !pathname.endsWith('/rules') &&
      !pathname.endsWith('/members')) ||
    pathname === '/dm' ||
    pathname.startsWith('/dm/');
  const topRouteKey = pathname.endsWith('/rules')
    ? pathname
    : pathname.startsWith('/channels/')
      ? '/channels'
      : pathname === '/dm' || pathname.startsWith('/dm/')
        ? '/dm'
        : pathname === '/admin' || pathname.startsWith('/admin/')
          ? '/admin'
          : pathname;

  return (
    <>
      {doodleBackdropScope === 'all' && !isChatWorkspace && (
        <ChatDoodleBackdrop
          variant="app"
          className="fixed inset-0 z-0 bg-neutral-50 dark:bg-neutral-950 print:hidden"
        />
      )}
      {hasMountedRef.current && (
        <motion.div
          key={`route-bar-${topRouteKey}`}
          initial={{scaleX: 0, opacity: 0.9}}
          animate={{scaleX: 1, opacity: 0}}
          transition={{duration: 0.32, ease: [0.16, 1, 0.3, 1]}}
          style={{transformOrigin: 'left center'}}
          className="pointer-events-none fixed top-0 right-0 left-0 z-50 h-0.5 bg-red-600 print:hidden"
        />
      )}
      <motion.div
        key={topRouteKey}
        initial={hasMountedRef.current ? {opacity: 0, y: 10} : false}
        animate={{opacity: 1, y: 0}}
        transition={PAGE_TRANSITION}
        className="relative z-10 print:transform-none print:opacity-100"
      >
        <Outlet />
      </motion.div>
      <AdminAttentionReminder />
      <VerificationReminder />
      <PushNotificationReminder />
    </>
  );
}

function RouterErrorPage({error, reset, info}: ErrorComponentProps) {
  return (
    <CustomErrorPage
      error={error}
      info={info}
      reset={() => {
        reset();
        void router.invalidate();
      }}
    />
  );
}

const rootRoute = createRootRoute({
  component: AnimatedRootShell,
  errorComponent: RouterErrorPage,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: IndexRedirect,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    mode?: 'login' | 'citizen' | 'department';
    join?: string;
    pendingDept?: string;
    returnTo?: 'register-department' | 'share-target';
  } => {
    const out: {
      mode?: 'login' | 'citizen' | 'department';
      join?: string;
      pendingDept?: string;
      returnTo?: 'register-department' | 'share-target';
    } = {};
    if (search.mode === 'citizen' || search.mode === 'department' || search.mode === 'login') {
      out.mode = search.mode;
    }
    if (typeof search.join === 'string' && search.join.trim()) {
      out.join = search.join.trim();
    }
    if (typeof search.pendingDept === 'string' && search.pendingDept.trim()) {
      out.pendingDept = search.pendingDept.trim();
    }
    if (search.returnTo === 'register-department' || search.returnTo === 'share-target') {
      out.returnTo = search.returnTo;
    }
    return out;
  },
  component: LoginPage,
});

const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/register',
  validateSearch: (
    search: Record<string, unknown>,
  ): {mode?: 'citizen' | 'department'; join?: string} => {
    const out: {mode?: 'citizen' | 'department'; join?: string} = {};
    if (search.mode === 'citizen' || search.mode === 'department') {
      out.mode = search.mode;
    }
    if (typeof search.join === 'string' && search.join.trim()) {
      out.join = search.join.trim();
    }
    return out;
  },
  component: RegisterPage,
});

const infoRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/info',
  component: InfoPage,
});

const centreRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/centre',
  component: CentrePublicPage,
});

const privacyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/privacy',
  component: PrivacyPolicyPage,
});

const termsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/terms',
  component: TermsPage,
});

const departmentPublicRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/departments/$slug',
  component: DepartmentPublicPage,
});

const partnerPublicRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/partners/$slug',
  component: PartnerPublicPage,
});

const partnerPortalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/partner',
  component: PartnerPortalPage,
});

const channelRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/channels/$channelId',
  validateSearch: (
    search: Record<string, unknown>,
  ): {shareEvent?: number; citizenId?: number; shared?: string} => {
    const out: {shareEvent?: number; citizenId?: number; shared?: string} = {};
    const rawShareEvent = search.shareEvent;
    const parsedShareEvent =
      typeof rawShareEvent === 'number'
        ? rawShareEvent
        : typeof rawShareEvent === 'string'
          ? Number(rawShareEvent)
          : NaN;
    if (Number.isFinite(parsedShareEvent) && parsedShareEvent > 0) {
      out.shareEvent = parsedShareEvent;
    }
    const rawCitizen = search.citizenId;
    const parsedCitizen =
      typeof rawCitizen === 'number'
        ? rawCitizen
        : typeof rawCitizen === 'string'
          ? Number(rawCitizen)
          : NaN;
    if (Number.isFinite(parsedCitizen) && parsedCitizen > 0) {
      out.citizenId = parsedCitizen;
    }
    if (search.shared === '1') {
      out.shared = '1';
    }
    return out;
  },
  component: ChatWorkspacePage,
});

const dmIndexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/dm',
  component: DirectMessagesPage,
});

const dmConversationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/dm/$conversationId',
  validateSearch: (search: Record<string, unknown>): {quoteMsgId?: number; profile?: boolean} => {
    const out: {quoteMsgId?: number; profile?: boolean} = {};
    const rawQuote = search.quoteMsgId;
    const parsedQuote =
      typeof rawQuote === 'number'
        ? rawQuote
        : typeof rawQuote === 'string'
          ? Number(rawQuote)
          : NaN;
    if (Number.isFinite(parsedQuote) && parsedQuote > 0) {
      out.quoteMsgId = Math.trunc(parsedQuote);
    }
    if (search.profile === true || search.profile === '1' || search.profile === 'true') {
      out.profile = true;
    }
    return out;
  },
  component: DirectMessagesPage,
});

const channelRulesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/channels/$channelId/rules',
  component: RoomRulesPage,
});

const chatroomMembersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/chatrooms/$roomId/members',
  component: ChatroomMembersPage,
});

const eventsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/events',
  validateSearch: (search: Record<string, unknown>): {event?: number; returnTo?: string} => {
    const out: {event?: number; returnTo?: string} = {};
    const parsedEvent =
      typeof search.event === 'number'
        ? search.event
        : typeof search.event === 'string'
          ? Number(search.event)
          : NaN;
    if (Number.isFinite(parsedEvent) && parsedEvent > 0) {
      out.event = parsedEvent;
    }
    if (typeof search.returnTo === 'string' && search.returnTo.trim()) {
      out.returnTo = search.returnTo.trim();
    }
    return out;
  },
  beforeLoad: ({search}) => {
    if (search.event) {
      throw redirect({
        to: '/events/$eventId',
        params: {eventId: String(search.event)},
        search: search.returnTo ? {returnTo: search.returnTo} : {},
        replace: true,
      });
    }
  },
  component: CentreEventsPage,
});

const eventDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/events/$eventId',
  validateSearch: (search: Record<string, unknown>): {returnTo?: string} => {
    if (typeof search.returnTo === 'string' && search.returnTo.trim()) {
      return {returnTo: search.returnTo.trim()};
    }
    return {};
  },
  component: CentreEventDetailPage,
});

const departmentsDirectoryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/departments',
  component: DepartmentsDirectoryPage,
});

const adminShellRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'admin-shell',
  component: AdminShell,
});

const adminRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin',
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    tab?: 'communications' | 'departments' | 'users' | 'broadcasts' | 'posters' | 'settings';
    create?: 'department' | 'user';
  } => {
    const out: {
      tab?: 'communications' | 'departments' | 'users' | 'broadcasts' | 'posters' | 'settings';
      create?: 'department' | 'user';
    } = {};
    if (
      search.tab === 'communications' ||
      search.tab === 'departments' ||
      search.tab === 'users' ||
      search.tab === 'broadcasts' ||
      search.tab === 'posters' ||
      search.tab === 'settings'
    ) {
      out.tab = search.tab;
    }
    if (search.create === 'department' || search.create === 'user') {
      out.create = search.create;
    }
    return out;
  },
  component: AdminDashboardPage,
});

const adminMessagesRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/messages',
  component: AdminMessagesPage,
});

const adminDepartmentsRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/departments',
  component: AdminDepartmentsPage,
});

const adminDepartmentCreateRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/departments/new',
  component: AdminDepartmentCreatePage,
});

const adminBroadcastsRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/broadcasts',
  component: AdminBroadcastsPage,
});

const adminBroadcastCreateRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/broadcasts/new',
  component: AdminBroadcastCreatePage,
});

const adminPostersRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/posters',
  component: AdminPostersPage,
});

const adminUsersRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/users',
  component: AdminUsersPage,
});

const adminUserCreateRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/users/new',
  component: AdminUserCreatePage,
});

const adminVerificationsRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/verifications',
  component: AdminVerificationsPage,
});

const adminAuditLogRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/audit-log',
  component: AdminAuditLogPage,
});

const adminSettingsRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/settings',
  component: AdminSettingsCentrePage,
});

const adminSettingsDeliveryRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/settings/delivery',
  component: AdminSettingsDeliveryPage,
});

const adminSettingsPrivacyRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/settings/privacy',
  component: AdminSettingsPrivacyPage,
});

const adminSettingsDatabaseRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/settings/database',
  component: AdminSettingsDatabasePage,
});

const adminChatroomsRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/chatrooms',
  component: AdminChatroomsPage,
});

const adminChatroomCreateRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/chatrooms/new',
  validateSearch: (
    search: Record<string, unknown>,
  ): {type?: 'room' | 'general'} => {
    const out: {type?: 'room' | 'general'} = {};
    if (search.type === 'room' || search.type === 'general') {
      out.type = search.type;
    }
    return out;
  },
  component: AdminChatroomCreatePage,
});

const adminEventsRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/events',
  validateSearch: (search: Record<string, unknown>): {edit?: number} => {
    const parsed =
      typeof search.edit === 'number'
        ? search.edit
        : typeof search.edit === 'string'
          ? Number(search.edit)
          : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? {edit: parsed} : {};
  },
  component: AdminEventsPage,
});

const adminEventCreateRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/events/new',
  component: AdminEventCreatePage,
});

const adminEventRsvpsRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/events/$eventId/rsvps',
  component: AdminEventRsvpsPage,
});

const adminUserEditRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/users/$userId/edit',
  component: AdminUserEditPage,
});

const adminSponsorsRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/sponsors',
  validateSearch: (
    search: Record<string, unknown>,
  ): {tab?: 'partners' | 'campaigns' | 'simulator'} => {
    const tab = search.tab;
    if (tab === 'partners' || tab === 'campaigns' || tab === 'simulator') {
      return {tab};
    }
    return {};
  },
  component: AdminSponsorsPage,
});

const adminSponsorCreateRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/sponsors/new',
  component: AdminSponsorCreatePage,
});

const adminSponsorEditRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/sponsors/$sponsorId/edit',
  component: AdminSponsorEditPage,
});

const adminSponsorDeleteRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/sponsors/$sponsorId/delete',
  component: AdminSponsorDeletePage,
});

const adminSponsorCampaignCreateRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/sponsors/campaigns/new',
  validateSearch: (search: Record<string, unknown>): {sponsorId?: number} => {
    const raw = Number(search.sponsorId);
    return Number.isInteger(raw) && raw > 0 ? {sponsorId: raw} : {};
  },
  component: AdminSponsorCampaignFormPage,
});

const adminSponsorCampaignEditRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/sponsors/campaigns/$campaignId/edit',
  component: AdminSponsorCampaignFormPage,
});

const adminSponsorCampaignDeleteRoute = createRoute({
  getParentRoute: () => adminShellRoute,
  path: '/admin/sponsors/campaigns/$campaignId/delete',
  component: AdminSponsorCampaignDeletePage,
});

const adminInfoRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/info',
  beforeLoad: () => {
    throw redirect({to: '/info', replace: true});
  },
  component: InfoPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage,
});

const nationalIdVerificationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings/national-id',
  component: NationalIdVerificationPage,
});

const deleteAccountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings/delete-account',
  component: DeleteAccountPage,
});

const departmentSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/department-settings',
  component: DepartmentSettingsPage,
});

const posterRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/poster',
  validateSearch: (
    search: Record<string, unknown>,
  ): {type?: 'centre' | 'department'; dept?: string} => {
    const out: {type?: 'centre' | 'department'; dept?: string} = {};
    if (search.type === 'centre' || search.type === 'department') {
      out.type = search.type;
    }
    if (typeof search.dept === 'string' && search.dept.trim()) {
      out.dept = search.dept.trim();
    }
    return out;
  },
  component: PosterStudioPage,
});

const posterEditRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/poster/edit',
  validateSearch: (
    search: Record<string, unknown>,
  ): {type?: 'centre' | 'department'; dept?: string} => {
    const out: {type?: 'centre' | 'department'; dept?: string} = {};
    if (search.type === 'centre' || search.type === 'department') {
      out.type = search.type;
    }
    if (typeof search.dept === 'string' && search.dept.trim()) {
      out.dept = search.dept.trim();
    }
    return out;
  },
  component: PosterEditPage,
});

const shareTargetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/share-target',
  validateSearch: (
    search: Record<string, unknown>,
  ): {swFallback?: string; error?: string} => {
    const out: {swFallback?: string; error?: string} = {};
    if (search.swFallback === '1') out.swFallback = '1';
    if (search.error === '1') out.error = '1';
    return out;
  },
  component: ShareTargetPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  registerRoute,
  infoRoute,
  centreRoute,
  privacyRoute,
  termsRoute,
  departmentPublicRoute,
  partnerPublicRoute,
  partnerPortalRoute,
  departmentsDirectoryRoute,
  eventsRoute,
  eventDetailRoute,
  channelRoute,
  dmIndexRoute,
  dmConversationRoute,
  channelRulesRoute,
  chatroomMembersRoute,
  adminShellRoute.addChildren([
    adminRoute,
    adminMessagesRoute,
    adminDepartmentsRoute,
    adminDepartmentCreateRoute,
    adminChatroomsRoute,
    adminChatroomCreateRoute,
    adminEventsRoute,
    adminEventCreateRoute,
    adminEventRsvpsRoute,
    adminBroadcastsRoute,
    adminBroadcastCreateRoute,
    adminPostersRoute,
    adminSponsorsRoute,
    adminSponsorCreateRoute,
    adminSponsorEditRoute,
    adminSponsorDeleteRoute,
    adminSponsorCampaignCreateRoute,
    adminSponsorCampaignEditRoute,
    adminSponsorCampaignDeleteRoute,
    adminUsersRoute,
    adminUserCreateRoute,
    adminUserEditRoute,
    adminVerificationsRoute,
    adminAuditLogRoute,
    adminSettingsRoute,
    adminSettingsDeliveryRoute,
    adminSettingsPrivacyRoute,
    adminSettingsDatabaseRoute,
  ]),
  adminInfoRoute,
  settingsRoute,
  nationalIdVerificationRoute,
  deleteAccountRoute,
  departmentSettingsRoute,
  posterRoute,
  posterEditRoute,
  shareTargetRoute,
]);

const router = createRouter({
  routeTree,
  defaultNotFoundComponent: CustomNotFoundPage,
  defaultErrorComponent: RouterErrorPage,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

export default function App() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as {type?: string; url?: string} | undefined;
      if (data?.type === 'HUDUMA_NAVIGATE' && typeof data.url === 'string' && data.url.startsWith('/')) {
        void router.navigate({href: data.url});
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, []);

  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <MotionConfig reducedMotion="user">
          <ToastProvider>
            <HudumaProvider>
              <VoiceCallProvider>
                <RouterProvider router={router} />
                <FaceCaptureModal />
                <OfflineNoticeDialog />
                <Toaster />
              </VoiceCallProvider>
            </HudumaProvider>
          </ToastProvider>
        </MotionConfig>
      </QueryClientProvider>
    </AppErrorBoundary>
  );
}
