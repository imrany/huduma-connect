import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import {MotionConfig} from 'motion/react';
import {HudumaProvider, useHuduma} from './context/HudumaContext.tsx';
import {AdminDashboardPage} from './pages/AdminDashboardPage.tsx';
import {ChatWorkspacePage} from './pages/ChatWorkspacePage.tsx';
import {DepartmentPublicPage} from './pages/DepartmentPublicPage.tsx';
import {DepartmentSettingsPage} from './pages/DepartmentSettingsPage.tsx';
import {InfoPage} from './pages/InfoPage.tsx';
import {LoginPage} from './pages/LoginPage.tsx';
import {PosterStudioPage} from './pages/PosterStudioPage.tsx';
import {SettingsPage} from './pages/SettingsPage.tsx';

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

function IndexRedirect() {
  const {user} = useHuduma();
  if (user) {
    return <Navigate to="/channels/$channelId" params={{channelId: 'general'}} />;
  }
  return <Navigate to="/login" />;
}

const rootRoute = createRootRoute({
  component: () => <Outlet />,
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
  ): {mode?: 'login' | 'citizen' | 'department'; join?: string} => {
    const out: {mode?: 'login' | 'citizen' | 'department'; join?: string} = {};
    if (search.mode === 'citizen' || search.mode === 'department' || search.mode === 'login') {
      out.mode = search.mode;
    }
    if (typeof search.join === 'string' && search.join.trim()) {
      out.join = search.join.trim();
    }
    return out;
  },
  component: LoginPage,
});

const infoRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/info',
  component: InfoPage,
});

const departmentPublicRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/departments/$slug',
  component: DepartmentPublicPage,
});

const channelRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/channels/$channelId',
  component: ChatWorkspacePage,
});

const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin',
  component: AdminDashboardPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage,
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

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  infoRoute,
  departmentPublicRoute,
  channelRoute,
  adminRoute,
  settingsRoute,
  departmentSettingsRoute,
  posterRoute,
]);

const router = createRouter({
  routeTree,
  defaultNotFoundComponent: IndexRedirect,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <HudumaProvider>
          <RouterProvider router={router} />
        </HudumaProvider>
      </MotionConfig>
    </QueryClientProvider>
  );
}
