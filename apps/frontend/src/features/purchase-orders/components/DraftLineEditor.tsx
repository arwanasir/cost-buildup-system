import { useState } from 'react';
import { useUiText } from '@/lib/ui-text';
import { Button, Input, Select, Modal, ConfirmDialog } from '@/components/ui';
import { useItems } from '@/features/items/api';
import {
  useAddPoLine,
  useUpdatePoLine,
  useRemovePoLine,
  type PurchaseOrder,
} from '../api';

type Props = {
  po: PurchaseOrder;
  onMessage: (m: string, t: 'success' | 'error') => void;
};

const errorMessage = (e: any) =>
  e?.response?.data?.message
    ? [].concat(e.response.data.message).join(' ')
    : e?.message || 'Request failed';

/**
 * FR-02.3: lines of a draft PO can be added, edited and removed before submission.
 */
export function DraftLineEditor({ po, onMessage }: Props) {
  const localize = useUiText();
  const addLine = useAddPoLine();
  const updateLine = useUpdatePoLine();
  const removeLine = useRemovePoLine();
  const { data: itemData } = useItems({ limit: 1000, isActive: true });
  const items = itemData?.data || [];

  const [editing, setEditing] = useState<any | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<any | null>(null);
  const [form, setForm] = useState({
    itemId: '',
    quantity: '',
    unitPrice: '',
    description: '',
  });

  const openAdd = () => {
    setForm({ itemId: '', quantity: '', unitPrice: '', description: '' });
    setAdding(true);
  };
  const openEdit = (line: any) => {
    setForm({
      itemId: line.itemId,
      quantity: String(parseFloat(line.quantity)),
      unitPrice: String(parseFloat(line.unitPrice)),
      description: line.description || '',
    });
    setEditing(line);
  };

  const save = async () => {
    const quantity = Number(form.quantity);
    const unitPrice = Number(form.unitPrice);
    if (!(quantity > 0) || !(unitPrice > 0)) {
      onMessage(localize('Quantity and unit price must be positive.'), 'error');
      return;
    }
    try {
      if (editing) {
        await updateLine.mutateAsync({
          poId: po.id,
          lineId: editing.id,
          data: {
            quantity,
            unitPrice,
            description: form.description || undefined,
          } as any,
        });
        setEditing(null);
      } else {
        const item = items.find((i) => i.id === form.itemId);
        if (!item) {
          onMessage(localize('Select an item.'), 'error');
          return;
        }
        await addLine.mutateAsync({
          poId: po.id,
          data: {
            itemId: item.id,
            quantity,
            unitPrice,
            unitOfMeasure: item.unitOfMeasure,
            description: form.description || undefined,
            hsCode: item.defaultHsCode || undefined,
          } as any,
        });
        setAdding(false);
      }
      onMessage(localize('PO line saved'), 'success');
    } catch (e) {
      onMessage(errorMessage(e), 'error');
    }
  };

  const confirmRemove = async () => {
    if (!removing) return;
    try {
      await removeLine.mutateAsync({ poId: po.id, lineId: removing.id });
      onMessage(localize('PO line removed'), 'success');
    } catch (e) {
      onMessage(errorMessage(e), 'error');
    }
    setRemoving(null);
  };

  const lines = ((po.poLines || []) as any[]).slice();

  return (
    <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium text-amber-900">
          {localize('Draft: edit lines before submitting for approval')}
        </p>
        <Button size="sm" variant="secondary" onClick={openAdd}>
          {localize('Add Line')}
        </Button>
      </div>
      <ul className="divide-y divide-amber-100 text-sm">
        {lines.map((l) => (
          <li key={l.id} className="flex items-center justify-between py-1">
            <span>
              {l.item?.name || l.itemId} — {parseFloat(l.quantity)}{' '}
              {l.unitOfMeasure} @ {parseFloat(l.unitPrice)} {po.currency}
            </span>
            <span className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => openEdit(l)}>
                {localize('Edit')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setRemoving(l)}>
                {localize('Remove')}
              </Button>
            </span>
          </li>
        ))}
      </ul>

      <Modal
        isOpen={adding || !!editing}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
        title={editing ? localize('Edit PO Line') : localize('Add PO Line')}
      >
        <div className="space-y-4">
          {!editing && (
            <Select
              label={localize('Item *')}
              options={[
                { label: '-- Select an item --', value: '' },
                ...items.map((i) => ({
                  label: `${i.itemCode} - ${i.name}`,
                  value: i.id,
                  translate: false,
                })),
              ]}
              value={form.itemId}
              onChange={(e: any) =>
                setForm({ ...form, itemId: e?.target?.value ?? e })
              }
            />
          )}
          <Input
            label={localize('Quantity *')}
            type="number"
            value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: e.target.value })}
          />
          <Input
            label={localize('Unit Price *')}
            type="number"
            value={form.unitPrice}
            onChange={(e) => setForm({ ...form, unitPrice: e.target.value })}
          />
          <Input
            label={localize('Description')}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setAdding(false);
                setEditing(null);
              }}
            >
              {localize('Cancel')}
            </Button>
            <Button
              onClick={save}
              isLoading={addLine.isPending || updateLine.isPending}
            >
              {localize('Save')}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={!!removing}
        title={localize('Remove PO line?')}
        message={localize('This line will be removed from the draft PO.')}
        onConfirm={confirmRemove}
        onClose={() => setRemoving(null)}
        isDestructive
      />
    </div>
  );
}
