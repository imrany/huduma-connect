import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import React from 'react';
import {api, type AppBranding} from '../lib/api.ts';

interface SiteFooterProps {
  branding?: AppBranding;
}

export const SiteFooter: React.FC<SiteFooterProps> = ({branding}) => {
  const year = new Date().getFullYear();
  const centerName = branding?.centerName;

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const centreIsConfigured = Boolean(bootstrap?.hasAdmin);

  return (
    <footer className="border-t border-neutral-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs text-neutral-600">
          <span className="font-semibold text-black">Powered by Huduma Hub</span>
          {centreIsConfigured && centerName && centerName !== 'Huduma Centre' && (
            <>
              <span className="mx-2 text-neutral-300" aria-hidden="true">
                ·
              </span>
              <span className="text-neutral-700">{centerName}</span>
            </>
          )}
          <span className="mx-2 text-neutral-300" aria-hidden="true">
            ·
          </span>
          <span>&copy; {year} Huduma Hub. All rights reserved.</span>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-neutral-600"
        >
          {centreIsConfigured && (
            <Link
              to="/centre"
              className="transition hover:text-black hover:underline whitespace-nowrap"
            >
              Huduma Centre
            </Link>
          )}
          <Link
            to="/info"
            className="transition hover:text-black hover:underline whitespace-nowrap"
          >
            About System
          </Link>
          <Link
            to="/privacy"
            className="transition hover:text-black hover:underline whitespace-nowrap"
          >
            Privacy Policy
          </Link>
          <Link
            to="/terms"
            className="transition hover:text-black hover:underline whitespace-nowrap"
          >
            Terms &amp; Conditions
          </Link>
          {centreIsConfigured ? (
            <>
              <Link
                to="/register"
                search={{mode: 'citizen'}}
                className="transition hover:text-black hover:underline whitespace-nowrap"
              >
                Register
              </Link>
              <Link
                to="/login"
                className="transition hover:text-black hover:underline whitespace-nowrap"
              >
                Sign In
              </Link>
            </>
          ) : (
            <Link
              to="/login"
              className="transition hover:text-black hover:underline whitespace-nowrap"
            >
              Start Setup
            </Link>
          )}
        </nav>
      </div>
    </footer>
  );
};
