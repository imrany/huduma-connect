import {Link, useNavigate} from '@tanstack/react-router';
import {ArrowRight} from 'lucide-react';
import React from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import type {AppBranding} from '../lib/api.ts';
import {HudumaLogo} from './HudumaLogo.tsx';
import {PWAInstallButton} from './PWAInstallButton.tsx';
import {Button} from './ui/button.tsx';

export type NavTabKey = 'login' | 'citizen' | 'department' | 'info' | 'none';

interface SiteHeaderProps {
  branding?: AppBranding;
  activeTab?: NavTabKey;
  isFirstRunSetup?: boolean;
  onSelectAuthMode?: (mode: 'login' | 'citizen' | 'department') => void;
  joinSlug?: string;
}

export const SiteHeader: React.FC<SiteHeaderProps> = ({
  branding,
  activeTab = 'none',
  isFirstRunSetup = false,
  onSelectAuthMode,
  joinSlug,
}) => {
  const navigate = useNavigate();
  const {user} = useHuduma();
  const appTitle = branding?.appName || 'Huduma Hub';

  const renderModeLink = (
    tab: 'login' | 'citizen' | 'department',
    label: string,
    mobile = false,
  ) => {
    const isActive = activeTab === tab;
    if (onSelectAuthMode) {
      return (
        <button
          type="button"
          onClick={() => onSelectAuthMode(tab)}
          className={
            mobile
              ? `text-xs font-semibold whitespace-nowrap ${
                  isActive ? 'text-red-600' : 'text-neutral-600'
                }`
              : `border-b-2 py-1 text-sm font-medium transition whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-red-600 text-black'
                    : 'border-transparent text-neutral-600 hover:text-black'
                }`
          }
        >
          {label}
        </button>
      );
    }

    return (
      <Link
        to="/login"
        search={joinSlug ? {mode: tab, join: joinSlug} : {mode: tab}}
        className={
          mobile
            ? `text-xs font-semibold whitespace-nowrap ${
                isActive ? 'text-red-600' : 'text-neutral-600'
              }`
            : `border-b-2 py-1 text-sm font-medium transition whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-red-600 text-black'
                  : 'border-transparent text-neutral-600 hover:text-black'
              }`
        }
      >
        {label}
      </Link>
    );
  };

  return (
    <header className="border-b border-neutral-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
        {/* Zone 1: Brand Emblem & Name */}
        <Link to="/info" className="flex items-center gap-3 shrink-0">
          <HudumaLogo logoUrl={branding?.logoUrl} alt={appTitle} size="sm" />
          <span className="font-display text-base font-bold tracking-tight text-black whitespace-nowrap">
            {appTitle}
          </span>
        </Link>

        {/* Zone 2: Clean Single-Line Text Navigation (About System always rightmost) */}
        <nav className="hidden items-center gap-6 md:flex">
          {!isFirstRunSetup && !user && (
            <>
              {renderModeLink('login', 'Sign In')}
              {renderModeLink('citizen', 'Citizen Account')}
              {renderModeLink('department', 'Department Registration')}
            </>
          )}
          {activeTab === 'info' ? (
            <span className="border-b-2 border-red-600 py-1 text-sm font-medium text-black whitespace-nowrap shrink-0">
              About System
            </span>
          ) : (
            <Link
              to="/info"
              className="border-b-2 border-transparent py-1 text-sm font-medium text-neutral-600 transition hover:text-black whitespace-nowrap shrink-0"
            >
              About System
            </Link>
          )}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          <PWAInstallButton />
          {user ? (
            <Button
              size="sm"
              onClick={() =>
                void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
              }
            >
              <span>Open Workspace</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <Link to="/login" search={joinSlug ? {mode: 'login', join: joinSlug} : {mode: 'login'}}>
              <Button size="sm">
                <span>{isFirstRunSetup ? 'Start Setup' : 'Portal Sign In'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Mobile Sub-Nav */}
      <div className="flex items-center justify-between gap-5 overflow-x-auto border-t border-neutral-100 px-6 py-2.5 md:hidden">
        <div className="flex items-center gap-5">
          {!isFirstRunSetup && !user && (
            <>
              {renderModeLink('login', 'Sign In', true)}
              {renderModeLink('citizen', 'Citizen Account', true)}
              {renderModeLink('department', 'Department', true)}
            </>
          )}
        </div>
        <Link
          to="/info"
          className={`text-xs font-semibold whitespace-nowrap ${
            activeTab === 'info' ? 'text-red-600' : 'text-neutral-600'
          }`}
        >
          About System
        </Link>
      </div>
    </header>
  );
};
