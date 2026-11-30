import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { AppIcon } from './AppIcon';
import { useAuthStore } from '@/store/auth.store';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { NotificationBell } from '@/components/ui/NotificationBell';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { LocalizedText } from '@/components/ui/LocalizedText';
import { useTranslation } from 'react-i18next';
import { useUiText } from '@/lib/ui-text';

function initials(name?: string) {
  return (name || 'User')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export function AppLayout() {
  const { t } = useTranslation();
  const localize = useUiText();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState(true);
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const displayName = user?.fullName?.trim() || user?.email || 'User';
  const roleName =
    user?.roleName?.trim() || (user?.role || '').replaceAll('_', ' ');

  const toggleSidebar = () => {
    if (window.matchMedia('(min-width: 768px)').matches) {
      setIsDesktopSidebarOpen((isOpen) => !isOpen);
      return;
    }
    setIsMobileSidebarOpen((isOpen) => !isOpen);
  };

  return (
    <div className="app-shell flex h-dvh min-h-0 overflow-hidden">
      <Sidebar
        isMobileOpen={isMobileSidebarOpen}
        isDesktopOpen={isDesktopSidebarOpen}
        setIsMobileOpen={setIsMobileSidebarOpen}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* ── Topbar ── */}
        <header className="app-topbar relative z-20 flex min-h-[64px] shrink-0 items-center justify-between gap-3 border-b border-[var(--app-border)] bg-[var(--app-surface)] px-4 shadow-sm sm:px-6">
          {/* Subtle gradient overlay */}
          <div
            className="pointer-events-none absolute inset-0 opacity-40"
            aria-hidden="true"
            style={{
              background:
                'linear-gradient(90deg, var(--app-accent-muted) 0%, transparent 50%)',
            }}
          />

          {/* Left: hamburger + breadcrumb */}
          <div className="relative flex min-w-0 items-center gap-3">
            <button
              className="app-icon-button -ml-1 shrink-0"
              onClick={toggleSidebar}
              aria-label={localize('Toggle navigation')}
              title={localize('Toggle navigation')}
              aria-controls="main-navigation"
            >
              <AppIcon name="menu" className="h-5 w-5" />
            </button>

            <div className="hidden min-w-0 sm:block">
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[var(--app-accent)]">
                <LocalizedText text="Import Operations" />
              </p>
              <p className="mt-0.5 truncate text-[13px] font-semibold text-[var(--app-fg)]">
                <LocalizedText text="Cost Buildup Management" />
              </p>
            </div>
          </div>

          {/* Right: controls */}
          <div className="relative flex shrink-0 items-center gap-1 sm:gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
            <NotificationBell />

            {/* Divider */}
            <div className="mx-1 hidden h-7 w-px bg-[var(--app-border)] sm:block" />

            {/* User card */}
            <div className="flex min-w-0 items-center gap-2.5">
              {/* Avatar */}
              <div className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white shadow-md sm:h-9 sm:w-9 sm:text-xs"
                style={{
                  background:
                    'linear-gradient(135deg, var(--app-accent) 0%, #0d9488 100%)',
                }}
              >
                {initials(displayName)}
                {/* Online dot */}
                <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[var(--app-surface)] bg-emerald-400 shadow-[0_0_6px_#34d399]" />
              </div>

              {/* Name / role */}
              <div className="hidden min-w-0 max-w-[150px] md:block">
                <p className="truncate text-[13px] font-semibold leading-tight text-[var(--app-fg)]">
                  {displayName}
                </p>
                <p className="truncate text-[11px] capitalize leading-tight text-[var(--app-muted)]">
                  {localize(roleName)}
                </p>
              </div>
            </div>

            {/* Logout */}
            <button
              onClick={() => logout()}
              aria-label={t('common.logout')}
              title={t('common.logout')}
              className="ml-1 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-[var(--app-muted)] transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400 sm:px-3"
            >
              <AppIcon name="logout" className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">{t('common.logout')}</span>
            </button>
          </div>
        </header>

        {/* ── Main content ── */}
        <main className="app-main min-h-0 flex-1 overflow-x-hidden overflow-y-auto focus:outline-none">
          <div className="animate-fade-in app-content mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8 xl:px-9">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
