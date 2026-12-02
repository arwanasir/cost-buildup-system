import React from 'react';
import { PageHeader } from '@/components/ui';
import { SupplierPaymentsPanel } from '../components/SupplierPaymentsPanel';

export function SupplierPaymentsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Finance & Treasury"
        title="Supplier Payments"
        description="Record full or partial supplier invoice payments against currency-matched bank accounts and inspect immutable payment audit history."
      />
      <SupplierPaymentsPanel />
    </div>
  );
}
