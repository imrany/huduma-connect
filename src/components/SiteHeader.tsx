import {Link, useNavigate} from '@tanstack/react-router';
import {ArrowRight} from 'lucide-react';
import React from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import type {AppBranding} from '../lib/api.ts';
import {HudumaLogo, HudumaWordmark} from './HudumaLogo.tsx';
import {PWAInstallButton} from './PWAInstallButton.tsx';
import {Button} from './ui/button.tsx';

export type NavTabKey = 'login' | 'citizen' | 'department' | 'info' | 'centre' | 'none';

interface SiteHeaderProps {
  branding?: AppBranding;
  activeTab?: NavTabKey;
  isFirstRunSetup?: boolean;
  onSelectAuthMode?: (mode: 'login' | 'citizen' | 'department') => void;
  joinSlug?: string;
}

export const SiteHeader: React.FC<SiteHeaderProps> = ({
  activeTab = 'none',
  isFirstRunSetup = false,
  onSelectAuthMode,
  joinSlug,
}) => {
  const navigate = useNavigate();
  const {user} = useHuduma();

  const handleModeSelect = (tab: 'login' | 'citizen' | 'department') => {
    if (onSelectAuthMode) {
      onSelectAuthMode(tab);
      return;
    }
    void navigate({
      to: '/login',
      search: joinSlug ? {mode: tab, join: joinSlug} : {mode: tab},
    });
  };

  const renderPrimaryCta = () => {
    if (user) {
      return (
        <Button
          size="sm"
          onClick={() =>
            void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
          }
        >
          <span>Open Workspace</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      );
    }

    if (isFirstRunSetup) {
      if (onSelectAuthMode) {
        return (
          <Link to="/info">
            <Button variant="outline" size="sm">
              <span>About System</span>
            </Button>
          </Link>
        );
      }
      return (
        <Link to="/login" search={{mode: 'login'}}>
          <Button size="sm">
            <span>Start Setup</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </Link>
      );
    }

    if (onSelectAuthMode && activeTab === 'login') {
      return (
        <Button size="sm" onClick={() => handleModeSelect('citizen')}>
          <span>Register Citizen</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      );
    }

    return (
      <Button size="sm" onClick={() => handleModeSelect('login')}>
        <span>Sign In</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </Button>
    );
  };

  return (
    <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:gap-6 sm:px-6">
        <Link to="/info" className="flex min-w-0 items-center gap-2.5 shrink-0">
          <HudumaLogo alt="Huduma Hub" size="sm" />
          <HudumaWordmark className="text-base sm:text-lg" />
        </Link>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden sm:block">
            <PWAInstallButton />
          </div>
          {renderPrimaryCta()}
        </div>
      </div>
    </header>
  );
};
