import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import React from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api, type AppBranding} from '../lib/api.ts';

interface SiteFooterProps {
  branding?: AppBranding;
}

export const SiteFooter: React.FC<SiteFooterProps> = ({branding}) => {
  const {user, isAuthLoading} = useHuduma();
  const year = new Date().getFullYear();
  const centerName = branding?.centerName;

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const centreIsConfigured = Boolean(bootstrap?.hasAdmin);

  return (
    <footer className="border-t border-neutral-200 bg-white/85 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-950/85">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs text-neutral-600 dark:text-neutral-400">
          <span className="font-semibold text-black dark:text-white">Powered by Huduma Guide</span>
          {centreIsConfigured && centerName && centerName !== 'Huduma Centre' && (
            <>
              <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden="true">
                ·
              </span>
              <span className="text-neutral-700 dark:text-neutral-300">{centerName}</span>
            </>
          )}
          <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden="true">
            ·
          </span>
          <span>&copy; {year} Huduma Guide. All rights reserved.</span>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-neutral-600 dark:text-neutral-400"
        >
          {centreIsConfigured && (
            <Link
              to="/centre"
              className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
            >
              Service Directory
            </Link>
          )}
          <Link
            to="/charter"
            className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
          >
            Service Charter
          </Link>
          <Link
            to="/proposal"
            className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
          >
            Pitch Proposal
          </Link>
          <Link
            to="/info"
            className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
          >
            About
          </Link>
          <Link
            to="/privacy"
            className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
          >
            Privacy Policy
          </Link>
          <Link
            to="/terms"
            className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
          >
            Terms &amp; Conditions
          </Link>
          {!isAuthLoading &&
            !user &&
            (centreIsConfigured ? (
              <>
                <Link
                  to="/register"
                  search={{mode: 'citizen'}}
                  className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
                >
                  Register
                </Link>
                <Link
                  to="/login"
                  className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
                >
                  Sign In
                </Link>
              </>
            ) : (
              <Link
                to="/login"
                className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
              >
                Start Setup
              </Link>
            ))}
        </nav>
      </div>
    </footer>
  );
};
