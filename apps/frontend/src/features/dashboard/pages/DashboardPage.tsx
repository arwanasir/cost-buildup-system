import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api-client';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuthStore } from '@/store/auth.store';
import { AppIcon } from '@/components/layout/AppIcon';
import { useCapabilities } from '@/features/system/api';

function DashboardCard({
  title,
  value,
  color,
  accentBar,
  iconBg,
  iconName,
  hint,
  to,
  isLoading,
  isError,
  onRetry,
}: {
  title: string;
  value: number | string;
  color: string;
  accentBar: string;
  iconBg: string;
  iconName: string;
  hint: string;
  to?: string;
  isLoading: boolean;
  isError: boolean;
  onRetry?: () => void;
}) {
  const localize = useUiText();

  if (isLoading) {
    return <Skeleton className="h-40 w-full rounded-2xl" />;
  }

  const className = isError
    ? 'group block min-h-40 rounded-2xl border border-rose-300/70 bg-[var(--app-surface)] p-5 shadow-xs transition'
    : `group block min-h-40 rounded-2xl border border-[var(--app-line)] bg-[var(--app-surface)] p-5 shadow-xs transition duration-150 ${
        to
          ? 'hover:-translate-y-0.5 hover:border-[var(--app-accent)]/60 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600'
          : ''
      }`;

  const content = isError ? (
    <>
      <div className="mb-5 h-1.5 w-10 rounded-full bg-rose-500" />
      <h3 className="text-sm font-medium text-[var(--app-muted)]">{title}</h3>
      <p className="mt-3 text-sm text-rose-600">
        <LocalizedText text={'Error loading data'} />
      </p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-2 text-xs font-semibold text-rose-600 underline hover:text-rose-700"
        >
          <LocalizedText text={'Retry'} />
        </button>
      )}
    </>
  ) : (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="mb-4 flex items-center justify-between gap-3">
          <span className={`h-1.5 w-10 rounded-full ${accentBar}`} />
          <span
            className={`grid h-10 w-10 place-items-center rounded-xl ${iconBg}`}
          >
            <AppIcon name={iconName} className="h-[19px] w-[19px]" />
          </span>
        </div>
        <h3 className="text-[13px] font-semibold leading-5 text-[var(--app-muted)]">
          {title}
        </h3>
        <p
          className={`mt-2 text-[34px] font-extrabold leading-none tracking-tight tabular-nums ${color}`}
        >
          {value}
        </p>
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-[var(--app-line)] pt-3 text-xs text-[var(--app-muted)]">
        <span>{localize(hint)}</span>
        {to && (
          <span
            aria-hidden="true"
            className="font-semibold text-[var(--app-accent)] transition group-hover:translate-x-1"
          >
            →
          </span>
        )}
      </div>
    </div>
  );

  return to ? (
    <Link to={to} aria-label={title} className={className}>
      {content}
    </Link>
  ) : (
    <div aria-label={title} className={className}>
      {content}
    </div>
  );
}

export function DashboardPage() {
  const { erpIntegration } = useCapabilities();
  const localize = useUiText();
  const user = useAuthStore((state) => state.user);
  const hasPermission = useAuthStore((state) => state.hasPermission);

  const canReadPurchaseOrders = hasPermission('po:read');
  const canWritePurchaseOrders = hasPermission('po:write');
  const canReadLettersOfCredit = hasPermission('lc:read');
  const canReadShipments = hasPermission('shipment:read');
  const canWriteShipments = hasPermission('shipment:write');
  const canReadCustoms = hasPermission('customs:read');
  const canReadCosts = hasPermission('cost:read');
  const canReadGrn = hasPermission('grn:read');
  const canReadVariances = hasPermission('variance:read');
  const canManageRoles =
    hasPermission('roles:read') || hasPermission('roles:write');

  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryError,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ['dashboard', 'summary'],
    queryFn: async () => {
      const res = await api.get('/dashboard/summary');
      return res.data.data || res.data;
    },
    retry: 2,
    retryDelay: 1000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: (query) => (query.state.status === 'error' ? 5000 : false),
  });

  const pipelineSteps = [
    {
      label: 'Purchase order',
      to: canReadPurchaseOrders ? '/purchase-orders' : undefined,
    },
    {
      label: 'Letter of credit',
      to: canReadLettersOfCredit ? '/letters-of-credit' : undefined,
    },
    { label: 'Shipment', to: canReadShipments ? '/shipments' : undefined },
    { label: 'Customs', to: canReadCustoms ? '/customs' : undefined },
    { label: 'Landed cost', to: canReadCosts ? '/landed-cost' : undefined },
    { label: 'Goods receipt', to: canReadGrn ? '/goods-receipts' : undefined },
  ];

  const pendingAttentionCount =
    Number(summary?.pendingPurchaseOrders ?? 0) +
    Number(summary?.expiringLettersOfCredit ?? 0) +
    Number(summary?.registersPendingFinalisation ?? 0) +
    Number(summary?.pendingVariances ?? 0) +
    Number(summary?.failedGoodsReceipts ?? 0);

  return (
    <div className="space-y-7">
      {summaryError && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span>
            <LocalizedText text={'Dashboard data could not be loaded.'} />
          </span>
          <button
            onClick={() => void refetchSummary()}
            className="ml-4 font-semibold underline hover:text-rose-900"
          >
            <LocalizedText text={'Retry'} />
          </button>
        </div>
      )}
      <section className="workflow-hero relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b1322] via-[#102033] to-[#0f3b3c] px-6 py-7 text-white shadow-xl shadow-slate-900/15 sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full border-[38px] border-teal-400/10" />
        <div className="pointer-events-none absolute -bottom-28 right-24 h-60 w-60 rounded-full bg-teal-400/15 blur-3xl" />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="text-[10px] font-bold uppercase tracking-[.2em] text-teal-300">
                {localize('Import operations')}
              </p>
              {(user?.roleName || user?.role) && (
                <span className="rounded-full border border-teal-400/30 bg-teal-400/15 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-teal-200">
                  {user.roleName || user.role.replaceAll('_', ' ')}
                </span>
              )}
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              <LocalizedText text={'Workflow Overview'} />
            </h1>
            <p className="mt-2 text-sm text-slate-300 sm:text-base">
              {localize('Welcome')},{' '}
              {user?.fullName?.trim() || user?.email || localize('User')}.{' '}
              {localize(
                'Monitor imports from purchase order to goods receipt.',
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canWritePurchaseOrders && (
              <Link
                to="/purchase-orders"
                className="inline-flex items-center gap-2 rounded-xl bg-teal-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-teal-400"
              >
                <AppIcon name="orders" className="h-4 w-4" />
                <LocalizedText text={'Purchase Orders'} />
              </Link>
            )}
            {canWriteShipments && (
              <Link
                to="/shipments/new"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/15"
              >
                <AppIcon name="plus" className="h-4 w-4" />
                <LocalizedText text={'New Shipment'} />
              </Link>
            )}
            {canReadCosts && (
              <Link
                to="/landed-cost"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/15"
              >
                <AppIcon name="layers" className="h-4 w-4" />
                <LocalizedText text={'Landed Cost'} />
              </Link>
            )}
            {canManageRoles && (
              <Link
                to="/admin/permission-catalog"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/15"
              >
                <AppIcon name="shield" className="h-4 w-4" />
                <LocalizedText text={'Permission Catalog'} />
              </Link>
            )}
          </div>
        </div>

        <div className="relative mt-6 flex flex-wrap items-center gap-2 border-t border-white/10 pt-5 text-xs font-medium text-slate-200 sm:gap-3">
          {pipelineSteps.map((step, index) => {
            const inner = (
              <>
                <span className="grid h-6 w-6 place-items-center rounded-full border border-teal-300/35 bg-teal-400/15 text-[10px] font-bold text-teal-200">
                  {index + 1}
                </span>
                <span className="hidden sm:inline">{localize(step.label)}</span>
              </>
            );
            return (
              <span key={step.label} className="inline-flex items-center gap-2">
                {step.to ? (
                  <Link
                    to={step.to}
                    className="inline-flex items-center gap-2 rounded-lg px-1.5 py-1 transition hover:bg-white/10"
                  >
                    {inner}
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-2 px-1.5 py-1 opacity-75">
                    {inner}
                  </span>
                )}
                {index < pipelineSteps.length - 1 && (
                  <span className="hidden text-slate-500 sm:inline">›</span>
                )}
              </span>
            );
          })}
        </div>
      </section>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {localize('Operations at a glance')}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {localize('Current workload and items that may need attention.')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!summaryLoading && !summaryError && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                pendingAttentionCount > 0
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  pendingAttentionCount > 0 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
              />
              {pendingAttentionCount > 0
                ? `${pendingAttentionCount} ${localize('action items active')}`
                : localize('All queues clear')}
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <DashboardCard
          title={localize('POs Pending Approval')}
          value={summary?.pendingPurchaseOrders ?? 0}
          color="text-amber-600"
          accentBar="bg-amber-500"
          iconBg="bg-amber-50 text-amber-700"
          iconName="orders"
          hint="Awaiting tier sign-off"
          to={
            canReadPurchaseOrders
              ? '/purchase-orders?status=pending_approval'
              : undefined
          }
          isLoading={summaryLoading}
          isError={summaryError}
          onRetry={() => void refetchSummary()}
        />

        <DashboardCard
          title={localize('LCs Expiring (30 days)')}
          value={summary?.expiringLettersOfCredit ?? 0}
          color="text-rose-600"
          accentBar="bg-rose-500"
          iconBg="bg-rose-50 text-rose-700"
          iconName="bank"
          hint="Requires amendment or settlement"
          to={canReadLettersOfCredit ? '/letters-of-credit' : undefined}
          isLoading={summaryLoading}
          isError={summaryError}
        />

        <DashboardCard
          title={localize('Shipments at Customs')}
          value={summary?.shipmentsAtCustoms ?? 0}
          color="text-teal-700"
          accentBar="bg-teal-500"
          iconBg="bg-teal-50 text-teal-700"
          iconName="ship"
          hint="Pending assessment or release"
          to={canReadShipments ? '/shipments' : undefined}
          isLoading={summaryLoading}
          isError={summaryError}
        />

        <DashboardCard
          title={localize('Registers Pending Finalisation')}
          value={summary?.registersPendingFinalisation ?? 0}
          color="text-sky-700"
          accentBar="bg-sky-500"
          iconBg="bg-sky-50 text-sky-700"
          iconName="layers"
          hint="Ready for landed cost lock"
          to={canReadCosts ? '/landed-cost' : undefined}
          isLoading={summaryLoading}
          isError={summaryError}
        />

        <DashboardCard
          title={localize('Variances Pending')}
          value={summary?.pendingVariances ?? 0}
          color="text-orange-600"
          accentBar="bg-orange-500"
          iconBg="bg-orange-50 text-orange-700"
          iconName="variance"
          hint="Above tolerance threshold"
          to={canReadVariances ? '/variances' : undefined}
          isLoading={summaryLoading}
          isError={summaryError}
        />

        {erpIntegration && (
          <DashboardCard
            title={localize('GRNs Posting Failed')}
            value={summary?.failedGoodsReceipts ?? 0}
            color="text-rose-600"
            accentBar="bg-rose-500"
            iconBg="bg-rose-50 text-rose-700"
            iconName="receipt"
            hint="Needs ERP sync retry"
            to={canReadGrn ? '/goods-receipts' : undefined}
            isLoading={summaryLoading}
            isError={summaryError}
          />
        )}
      </div>
    </div>
  );
}
