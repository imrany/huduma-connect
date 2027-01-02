import {
  Link,
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from '@tanstack/react-router';
import React, {useEffect} from 'react';
import {Toaster} from './components/Toaster.tsx';
import {LanguageProvider} from './context/LanguageContext.tsx';
import {ToastProvider} from './context/ToastContext.tsx';
import {DirectoryShell} from './directory/components/DirectoryShell.tsx';
import {AgenciesPage} from './directory/pages/AgenciesPage.tsx';
import {CharterPage} from './directory/pages/CharterPage.tsx';
import {DirectoryHomePage} from './directory/pages/DirectoryHomePage.tsx';
import {ManageCentrePage} from './directory/pages/ManageCentrePage.tsx';
import {QrPackPage} from './directory/pages/QrPackPage.tsx';
import {VisitPlannerPage} from './directory/pages/VisitPlannerPage.tsx';
import {applyThemeToDocument, readDirectoryState, writeDirectoryState} from './directory/store.ts';
import {fetchPublicDirectorySync} from './directory/syncApi.ts';
import {writeCentreAdvisories} from './lib/directoryLocalState.ts';

// Apply saved theme immediately before first paint of the route tree
if (typeof window !== 'undefined') {
  applyThemeToDocument(readDirectoryState().themeMode);
}

class DirectoryErrorBoundary extends React.Component<
  {children: React.ReactNode},
  {hasError: boolean; message: string}
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Something went wrong.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-white px-6 text-center text-neutral-950 dark:bg-neutral-950 dark:text-neutral-100">
          <h1 className="font-display text-2xl font-bold">Unable to load Huduma Guide</h1>
          <p className="mt-2 max-w-md text-sm text-neutral-600 dark:text-neutral-400">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.assign('/')}
            className="mt-6 rounded-lg bg-neutral-950 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
          >
            Return to Directory
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const NotFoundView: React.FC = () => (
  <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center">
    <p className="font-mono text-xs uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
      404 · Page not found
    </p>
    <h1 className="mt-2 font-display text-2xl font-bold text-neutral-950 dark:text-white">
      We could not find that page
    </h1>
    <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
      Use the service directory to search requirements, official fees, and turnaround timelines.
    </p>
    <Link
      to="/"
      className="mt-6 rounded-lg bg-neutral-950 px-4 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
    >
      Back to Service Directory
    </Link>
  </div>
);

const rootRoute = createRootRoute({
  component: () => (
    <DirectoryShell>
      <Outlet />
    </DirectoryShell>
  ),
  notFoundComponent: NotFoundView,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  validateSearch: (
    raw: Record<string, unknown>,
  ): {
    q?: string;
    agency?: string;
    service?: string;
    fee?: 'free' | 'cashless' | 'statutory';
  } => {
    const out: {
      q?: string;
      agency?: string;
      service?: string;
      fee?: 'free' | 'cashless' | 'statutory';
    } = {};
    if (typeof raw.q === 'string' && raw.q) out.q = raw.q;
    if (typeof raw.agency === 'string' && raw.agency) out.agency = raw.agency;
    if (typeof raw.service === 'string' && raw.service) out.service = raw.service;
    if (raw.fee === 'free' || raw.fee === 'cashless' || raw.fee === 'statutory') {
      out.fee = raw.fee;
    }
    return out;
  },
  component: DirectoryHomePage,
});

const agenciesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/agencies',
  component: AgenciesPage,
});

const visitRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/visit',
  validateSearch: (raw: Record<string, unknown>): {items?: string} =>
    typeof raw.items === 'string' && raw.items ? {items: raw.items} : {},
  component: VisitPlannerPage,
});

const charterRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/charter',
  component: CharterPage,
});

const helpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/help',
  component: CharterPage,
});

const qrRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/qr',
  component: QrPackPage,
});

const manageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/manage',
  validateSearch: (raw: Record<string, unknown>): {tab?: string} =>
    typeof raw.tab === 'string' ? {tab: raw.tab} : {},
  component: ManageCentrePage,
});

// Legacy URL redirects so old QR posters and bookmarks never break
const legacyRedirects = [
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/centre',
    beforeLoad: () => {
      throw redirect({to: '/', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/departments',
    beforeLoad: () => {
      throw redirect({to: '/agencies', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/departments/$slug',
    beforeLoad: ({params}) => {
      throw redirect({to: '/', search: {q: params.slug}, replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/poster',
    beforeLoad: () => {
      throw redirect({to: '/qr', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/poster/edit',
    beforeLoad: () => {
      throw redirect({to: '/qr', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/admin',
    beforeLoad: () => {
      throw redirect({to: '/manage', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/admin/$',
    beforeLoad: () => {
      throw redirect({to: '/manage', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/info',
    beforeLoad: () => {
      throw redirect({to: '/charter', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/proposal',
    beforeLoad: () => {
      throw redirect({to: '/charter', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/events',
    beforeLoad: () => {
      throw redirect({to: '/', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/channels/$channelId',
    beforeLoad: () => {
      throw redirect({to: '/', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/dm',
    beforeLoad: () => {
      throw redirect({to: '/', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/dm/$conversationId',
    beforeLoad: () => {
      throw redirect({to: '/', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/login',
    beforeLoad: () => {
      throw redirect({to: '/manage', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/register',
    beforeLoad: () => {
      throw redirect({to: '/', replace: true});
    },
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings',
    beforeLoad: () => {
      throw redirect({to: '/manage', replace: true});
    },
  }),
];

const routeTree = rootRoute.addChildren([
  indexRoute,
  agenciesRoute,
  visitRoute,
  charterRoute,
  helpRoute,
  qrRoute,
  manageRoute,
  ...legacyRedirects,
]);

const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  scrollRestoration: true,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

export default function App() {
  // Hydrate shared Centre Manager updates (advisories, counters, profile) when online;
  // offline-first: the UI renders instantly from local cache and never blocks on network.
  useEffect(() => {
    let active = true;
    void fetchPublicDirectorySync().then((payload) => {
      if (!active || !payload) return;
      if (payload.centreProfile) {
        writeDirectoryState((prev) => ({
          ...prev,
          centreProfile: {
            ...prev.centreProfile,
            ...payload.centreProfile,
          },
        }));
      }
      if (payload.counterOverrides && Object.keys(payload.counterOverrides).length > 0) {
        writeDirectoryState((prev) => ({
          ...prev,
          counterOverrides: {
            ...prev.counterOverrides,
            ...payload.counterOverrides,
          },
        }));
      }
      if (payload.updatedAt) {
        writeCentreAdvisories(payload.advisories);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <DirectoryErrorBoundary>
      <LanguageProvider>
        <ToastProvider>
          <RouterProvider router={router} />
          <Toaster />
        </ToastProvider>
      </LanguageProvider>
    </DirectoryErrorBoundary>
  );
}
