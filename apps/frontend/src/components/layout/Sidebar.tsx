import { LocalizedText } from '@/components/ui/LocalizedText';
import { AppIcon } from './AppIcon';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { NavLink } from 'react-router-dom';
import { useAuthStore } from '@/store/auth.store';

interface SidebarProps {
  isMobileOpen: boolean;
  isDesktopOpen: boolean;
  setIsMobileOpen: (isOpen: boolean) => void;
}

const REPORT_PERMISSIONS = [
  'report:landed_cost_shipment:read',
  'report:landed_cost_item:read',
  'report:landed_cost_supplier:read',
  'report:import_cost_summary:read',
  'report:lc_status:read',
  'report:customs_duty:read',
  'report:shipment_status:read',
  'report:cost_variance:read',
  'report:supplier_performance:read',
  'admin:all',
];

const linkBase =
  'group flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] font-medium transition-all duration-150';
const navClass = ({ isActive }: { isActive: boolean }) =>
  `${linkBase} ${
    isActive
      ? 'bg-teal-500/15 text-teal-200 ring-1 ring-inset ring-teal-400/25 shadow-xs'
      : 'text-slate-300/90 hover:bg-white/[0.06] hover:text-white'
  }`;

export function Sidebar({
  isMobileOpen,
  isDesktopOpen,
  setIsMobileOpen,
}: SidebarProps) {
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const user = useAuthStore((state) => state.user);
  const close = () => setIsMobileOpen(false);

  const hasAny = (perms: string[]) => perms.some((p) => hasPermission(p));

  const canSeeProcurement = hasAny([
    'suppliers:read',
    'items:read',
    'po:read',
    'lc:read',
  ]);
  const canSeeLogistics = hasAny(['shipment:read', 'customs:read']);
  const canSeeCosting = hasAny([
    'cost:read',
    'grn:read',
    'variance:read',
    ...REPORT_PERMISSIONS,
  ]);
  const canSeeAdmin = hasAny([
    'users:read',
    'roles:read',
    'roles:write',
    'settings:read',
    'rates:read',
    'tariffs:read',
    'audit:read',
  ]);

  const item = (path: string, label: string, icon: string, end = false) => (
    <NavLink to={path} end={end} className={navClass} onClick={close}>
      <AppIcon
        name={icon}
        className="h-[17px] w-[17px] shrink-0 opacity-85 transition-opacity group-hover:opacity-100"
      />
      <span className="truncate">
        <LocalizedText text={label} />
      </span>
    </NavLink>
  );

  const sectionLabel = (label: string) => (
    <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[.16em] text-slate-400/80">
      <LocalizedText text={label} />
    </p>
  );

  return (
    <>
      {isMobileOpen && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-[2px] md:hidden"
          onClick={close}
        />
      )}
      <aside
        id="main-navigation"
        className={`fixed inset-y-0 left-0 z-40 flex w-[268px] flex-col overflow-hidden border-r border-white/10 bg-[#0b1322] text-white shadow-2xl transition-[width,transform] duration-300 md:relative md:z-auto md:translate-x-0 md:shadow-none ${isMobileOpen ? 'translate-x-0' : '-translate-x-full'} ${isDesktopOpen ? 'md:w-[268px]' : 'md:w-0 md:border-r-0'}`}
      >
        <div className="flex h-[76px] shrink-0 items-center justify-between border-b border-white/10 bg-gradient-to-r from-white/[0.03] to-transparent px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal-500 text-slate-950 shadow-lg shadow-teal-950/40 ring-1 ring-teal-300/40">
              <AppIcon name="ship" className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-white">
                <LocalizedText text="Cost Buildup" />
              </p>
              <p className="mt-0.5 truncate text-[10px] font-semibold uppercase tracking-[.16em] text-teal-300/80">
                <LocalizedText text="Import & Landed Cost" />
              </p>
            </div>
          </div>
          <button
            className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white md:hidden"
            onClick={close}
            aria-label="Close navigation"
          >
            <AppIcon name="close" className="h-5 w-5" />
          </button>
        </div>

        <nav
          aria-label="Main navigation"
          className="flex-1 space-y-5 overflow-y-auto px-3 py-5"
        >
          <div className="space-y-1">
            {sectionLabel('Overview')}
            {item('/', 'Dashboard', 'dashboard', true)}
          </div>

          {canSeeProcurement && (
            <div className="space-y-1">
              {sectionLabel('Procurement')}
              <PermissionGate permission="suppliers:read">
                {item('/suppliers', 'Suppliers', 'suppliers')}
              </PermissionGate>
              <PermissionGate permission="items:read">
                {item('/items', 'Items', 'items')}
              </PermissionGate>
              <PermissionGate permission="po:read">
                {item('/purchase-orders', 'Purchase Orders', 'orders')}
              </PermissionGate>
              <PermissionGate permission="lc:read">
                {item('/letters-of-credit', 'Letters of Credit', 'bank')}
              </PermissionGate>
            </div>
          )}

          {canSeeLogistics && (
            <div className="space-y-1">
              {sectionLabel('Logistics & Customs')}
              <PermissionGate permission="shipment:read">
                {item('/shipments', 'Shipments', 'ship')}
              </PermissionGate>
              <PermissionGate permission="customs:read">
                {item('/customs', 'Customs', 'customs')}
              </PermissionGate>
            </div>
          )}

          {canSeeCosting && (
            <div className="space-y-1">
              {sectionLabel('Costing & Warehouse')}
              <PermissionGate permission="cost:read">
                {item('/cost-buildup', 'Cost Buildup', 'costs')}
                {item('/landed-cost', 'Landed Cost', 'layers')}
              </PermissionGate>
              <PermissionGate permission="grn:read">
                {item('/goods-receipts', 'Goods Receipts', 'receipt')}
              </PermissionGate>
              <PermissionGate permission="variance:read">
                {item('/variances', 'Variances', 'variance')}
              </PermissionGate>
              <PermissionGate permission={REPORT_PERMISSIONS}>
                {item('/reports', 'Reports', 'reports')}
              </PermissionGate>
            </div>
          )}

          {canSeeAdmin && (
            <div className="space-y-1 border-t border-white/10 pt-4">
              {sectionLabel('Administration')}
              <PermissionGate permission="users:read">
                {item('/admin/users', 'Users', 'users')}
              </PermissionGate>
              <PermissionGate permission={['roles:read', 'roles:write']}>
                {item('/admin/permission-catalog', 'Permission Catalog', 'shield')}
              </PermissionGate>
              <PermissionGate permission="settings:read">
                {item('/admin/settings', 'Settings', 'settings')}
                {item('/admin/cost-categories', 'Cost Categories', 'costs')}
              </PermissionGate>
              <PermissionGate permission="rates:read">
                {item('/admin/nbe-rates', 'NBE Rates', 'rates')}
              </PermissionGate>
              <PermissionGate permission="tariffs:read">
                {item('/admin/tariffs', 'Tariffs', 'tariffs')}
              </PermissionGate>
              <PermissionGate permission="audit:read">
                {item('/audit', 'Audit Logs', 'audit')}
              </PermissionGate>
            </div>
          )}
        </nav>

        <div className="mx-3 mb-3 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-xs text-slate-400">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-semibold text-slate-200">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              <LocalizedText text="Active workspace" />
            </span>
            {user?.roleName && (
              <span className="truncate rounded bg-teal-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-teal-300">
                {user.roleName}
              </span>
            )}
          </div>
          <LocalizedText text="End-to-end import tracking & landed cost ledger." />
        </div>
      </aside>
    </>
  );
}
