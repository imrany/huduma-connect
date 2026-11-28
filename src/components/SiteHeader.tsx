import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  ArrowRight,
  ChevronDown,
  LogOut,
  MessageSquare,
  Settings,
  Shield,
} from 'lucide-react';
import React from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api, type AppBranding} from '../lib/api.ts';
import {HudumaLogo, HudumaWordmark} from './HudumaLogo.tsx';
import {UserAvatar} from './ui/avatar.tsx';
import {Button} from './ui/button.tsx';
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from './ui/dropdown-menu.tsx';

export type NavTabKey = 'login' | 'citizen' | 'department' | 'info' | 'centre' | 'none';

interface SiteHeaderProps {
  branding?: AppBranding;
  activeTab?: NavTabKey;
  isFirstRunSetup?: boolean;
  joinSlug?: string;
}

export const SiteHeader: React.FC<SiteHeaderProps> = ({
  activeTab = 'none',
  isFirstRunSetup = false,
  joinSlug,
}) => {
  const navigate = useNavigate();
  const {user, logout} = useHuduma();

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const centreIsConfigured = Boolean(bootstrap?.hasAdmin);
  const effectiveFirstRunSetup = isFirstRunSetup || Boolean(bootstrap && !bootstrap.hasAdmin);

  const renderPrimaryControl = () => {
    if (user) {
      const roleTitle =
        user.role === 'admin'
          ? 'Primary Administrator'
          : user.role === 'manager'
            ? 'Manager (Monitor)'
            : user.role === 'department'
              ? 'Department Officer'
              : 'Citizen Account';

      return (
        <DropdownMenu
          align="right"
          label="Account actions"
          menuClassName="w-60"
          trigger={({open, toggle}) => (
            <button
              type="button"
              onClick={toggle}
              aria-expanded={open}
              aria-haspopup="menu"
              className="flex h-9 items-center gap-2 rounded-lg border border-neutral-200 bg-white pr-2.5 pl-1.5 text-xs font-semibold text-black transition hover:border-neutral-400 focus:outline-none whitespace-nowrap shrink-0"
            >
              <UserAvatar
                name={user.name}
                color={user.avatarColor}
                src={user.avatarUrl}
                size="xs"
              />
              <span className="hidden max-w-[120px] truncate sm:inline">{user.name}</span>
              <span className="sm:hidden">Account</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-neutral-500 transition-transform ${
                  open ? 'rotate-180 text-red-600' : ''
                }`}
              />
            </button>
          )}
        >
          {({close}) => (
            <>
              <div className="border-b border-neutral-100 px-3.5 py-2.5">
                <div className="truncate text-xs font-bold text-black">{user.name}</div>
                <div className="mt-0.5 text-[11px] font-medium text-red-600">{roleTitle}</div>
              </div>

              <DropdownMenuItem
                icon={<MessageSquare className="h-3.5 w-3.5 text-red-600" />}
                onClick={() => {
                  close();
                  void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
                }}
              >
                Open Workspace
              </DropdownMenuItem>

              {(user.role === 'admin' || user.role === 'manager') && (
                <DropdownMenuItem
                  icon={<Shield className="h-3.5 w-3.5 text-neutral-700" />}
                  onClick={() => {
                    close();
                    void navigate({to: '/admin'});
                  }}
                >
                  Admin Console
                </DropdownMenuItem>
              )}

              <DropdownMenuItem
                icon={<Settings className="h-3.5 w-3.5 text-neutral-700" />}
                onClick={() => {
                  close();
                  void navigate({to: '/settings'});
                }}
              >
                Account Settings
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem
                danger
                icon={<LogOut className="h-3.5 w-3.5 text-red-600" />}
                onClick={() => {
                  close();
                  logout();
                  void navigate({to: '/login'});
                }}
              >
                Sign Out
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenu>
      );
    }

    if (effectiveFirstRunSetup) {
      if (activeTab === 'login') {
        return (
          <Button variant="outline" size="sm" onClick={() => void navigate({to: '/info'})}>
            <span>About System</span>
          </Button>
        );
      }
      return (
        <Button size="sm" onClick={() => void navigate({to: '/login'})}>
          <span>Start Setup</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      );
    }

    if (activeTab === 'login') {
      return null;
    }

    return (
      <Button
        size="sm"
        onClick={() =>
          void navigate({
            to: '/login',
            search: joinSlug ? {join: joinSlug} : undefined,
          })
        }
      >
        <span>Sign In</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </Button>
    );
  };

  return (
    <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:gap-8 sm:px-6">
        <Link
          to={user ? '/channels/$channelId' : centreIsConfigured ? '/centre' : '/info'}
          params={user ? {channelId: 'general'} : ({} as never)}
          className="flex min-w-0 items-center gap-2 whitespace-nowrap shrink-0"
        >
          <HudumaLogo alt="Huduma Hub" size="sm" />
          <HudumaWordmark className="hidden text-base min-[440px]:inline sm:text-lg" />
        </Link>

        {centreIsConfigured && (
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-4 text-xs font-medium text-neutral-600 sm:gap-6 sm:text-sm"
          >
            <Link
              to="/centre"
              className={`transition hover:text-black whitespace-nowrap shrink-0 ${
                activeTab === 'centre' ? 'font-semibold text-black' : ''
              }`}
            >
              Huduma Centre
            </Link>
            <Link
              to="/info"
              className={`transition hover:text-black whitespace-nowrap shrink-0 ${
                activeTab === 'info' ? 'font-semibold text-black' : ''
              }`}
            >
              About System
            </Link>
          </nav>
        )}

        <div className="flex items-center gap-3 shrink-0">{renderPrimaryControl()}</div>
      </div>
    </header>
  );
};
