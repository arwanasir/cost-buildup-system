import { useStackedTables } from './useStackedTables';
import { useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { AppIcon } from './AppIcon';
import { useAuthStore } from '@/store/auth.store';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { NotificationBell } from '@/components/ui/NotificationBell';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { LocalizedText } from '@/components/ui/LocalizedText';
import { useTranslation } from 'react-i18next';
import { useUiText } from '@/lib/ui-text';
import { BrandingApplier } from '@/features/branding/BrandingApplier';

function initials(name?: string) {
  return (name || 'User')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

const ROUTE_TITLES: [string, string][] = [
  ['/letters-of-credit', 'Letters of Credit'],
  ['/purchase-orders', 'Purchase Orders'],
  ['/goods-receipts', 'Goods Receipts'],
  ['/cost-buildup', 'Cost Buildup'],
  ['/landed-cost', 'Landed Cost'],
  ['/shipments', 'Shipments'],
  ['/suppliers', 'Suppliers'],
  ['/supplier-payments', 'Supplier Payments'],
  ['/customs', 'Customs'],
  ['/variances', 'Variances'],
  ['/reports', 'Reports'],
  ['/items', 'Items'],
  ['/notifications', 'Notifications'],
  ['/audit', 'Audit Logs'],
  ['/admin/users', 'Users'],
  ['/admin/permission-catalog', 'Permission Catalog'],
  ['/admin/cost-categories', 'Cost Categories'],
  ['/admin/nbe-rates', 'NBE Rates'],
  ['/admin/tariffs', 'Tariffs'],
  ['/admin/settings', 'Settings'],
];

function resolvePageLabel(pathname: string): string {
  if (pathname === '/') return 'Workflow Overview';
  const match = ROUTE_TITLES.find(([prefix]) => pathname.startsWith(prefix));
  return match ? match[1] : 'Cost Buildup Management';
}

export function AppLayout() {
  const { t } = useTranslation();
  const localize = useUiText();
  const { pathname } = useLocation();
  useStackedTables();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState(
    () => window.innerWidth >= 1024,
  );
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const displayName = user?.fullName?.trim() || user?.email || 'User';
  const roleName =
    user?.roleName?.trim() || (user?.role || '').replaceAll('_', ' ');
  const currentSection = resolvePageLabel(pathname);

  const toggleSidebar = () => {
    if (window.matchMedia('(min-width: 768px)').matches) {
      setIsDesktopSidebarOpen((isOpen) => !isOpen);
      return;
    }
    setIsMobileSidebarOpen((isOpen) => !isOpen);
  };

  return (
    <div className="app-shell flex h-dvh min-h-0 overflow-hidden">
      <BrandingApplier />
      <Sidebar
        isMobileOpen={isMobileSidebarOpen}
        isDesktopOpen={isDesktopSidebarOpen}
        setIsMobileOpen={setIsMobileSidebarOpen}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* ── Topbar ── */}
        <header
          className="app-topbar relative z-20 flex h-[68px] shrink-0 items-center justify-between gap-3 border-b px-4 sm:px-6"
          style={{
            borderColor: 'var(--app-line)',
          }}
        >
          {/* Left: hamburger + dynamic breadcrumb */}
          <div className="relative flex min-w-0 items-center gap-3">
            <button
              className="app-icon-button -ml-1 shrink-0 cursor-pointer"
              onClick={toggleSidebar}
              aria-label={localize('Toggle navigation')}
              title={localize('Toggle navigation')}
              aria-controls="main-navigation"
            >
              <AppIcon name="menu" className="h-5 w-5" />
            </button>

            <div className="hidden min-w-0 lg:block">
              <p
                className="text-[10px] font-bold uppercase tracking-[.18em]"
                style={{ color: 'var(--app-accent)' }}
              >
                <LocalizedText text="Import Operations" />
              </p>
              <p
                className="mt-0.5 truncate text-[13.5px] font-semibold"
                style={{ color: 'var(--app-ink)' }}
              >
                <LocalizedText text={currentSection} />
              </p>
            </div>
          </div>

          {/* Right: controls */}
          <div className="relative flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <LanguageSwitcher />
            <ThemeToggle />
            <NotificationBell />

            {/* Divider */}
            <div
              className="mx-1 hidden h-7 w-px sm:block"
              style={{ backgroundColor: 'var(--app-line)' }}
            />

            {/* User card */}
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white shadow-sm sm:h-9 sm:w-9 sm:text-xs"
                style={{
                  background: 'linear-gradient(135deg, #0f766e 0%, #0d9488 100%)',
                }}
              >
                {initials(displayName)}
                <span
                  className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 bg-emerald-400"
                  style={{ borderColor: 'var(--app-surface)' }}
                />
              </div>

              <div className="hidden min-w-0 max-w-[160px] md:block">
                <p
                  className="truncate text-[13px] font-semibold leading-tight"
                  style={{ color: 'var(--app-ink)' }}
                >
                  {displayName}
                </p>
                <p
                  className="truncate text-[11px] capitalize leading-tight"
                  style={{ color: 'var(--app-muted)' }}
                >
                  {localize(roleName)}
                </p>
              </div>
            </div>

            <Link
              to="/change-password"
              title="Change password"
              className="ml-1 rounded-lg px-2 py-1.5 text-sm font-medium hover:bg-slate-500/10"
              style={{ color: 'var(--app-muted)' }}
            >
              <span className="hidden sm:inline">Password</span>
              <AppIcon name="shield" className="h-4 w-4 sm:hidden" />
            </Link>

            {/* Logout */}
            <button
              onClick={() => logout()}
              aria-label={t('common.logout')}
              title={t('common.logout')}
              className="ml-1 inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium transition hover:bg-rose-500/10 hover:text-rose-500 sm:px-3"
              style={{ color: 'var(--app-muted)' }}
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
