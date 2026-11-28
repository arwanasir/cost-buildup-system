import { LocalizedText } from '@/components/ui/LocalizedText';
import React from 'react';
import { useShipmentAllocations, useShipmentCostEntries } from '../api';
import { useCostCategories } from '@/features/cost-categories/api';
import { Table, Badge } from '@/components/ui';
import { formatAmount4 } from '@/lib/money';

export function AllocationDrawer({
  shipmentId,
  isOpen,
  onClose,
}: {
  shipmentId: string;
  isOpen: boolean;
  onClose: () => void;
}) {
  const { data: allocations, isLoading } = useShipmentAllocations(shipmentId);
  const { data: entries } = useShipmentCostEntries(shipmentId);
  const { data: categories } = useCostCategories();

  if (!isOpen) return null;

  // Group allocations by Shipment Item while displaying human-readable item names
  const groupedByItem = (allocations || []).reduce((acc: any, alloc: any) => {
    const groupKey =
      alloc.shipmentItemId || alloc.itemDetail?.itemId || 'Unknown Item';
    if (!acc[groupKey])
      acc[groupKey] = {
        itemName:
          alloc.itemName ||
          alloc.itemDetail?.item?.name ||
          alloc.itemDetail?.itemId ||
          'Unknown Item',
        itemCode: alloc.itemCode || alloc.itemDetail?.item?.itemCode || null,
        itemDetail: alloc.itemDetail,
        allocations: [],
        totalAllocated: 0,
      };
    acc[groupKey].allocations.push(alloc);
    acc[groupKey].totalAllocated += parseFloat(alloc.allocatedEtb || 0);
    return acc;
  }, {});

  return (
    <>
      <div
        className="fixed inset-0 bg-black/30 z-40 transition-opacity"
        onClick={onClose}
      />
      <div className="fixed inset-y-0 right-0 w-[600px] bg-white shadow-xl z-50 flex flex-col transform transition-transform duration-300">
        <div className="flex items-center justify-between p-4 border-b">
          <h2 className="text-xl font-bold">
            <LocalizedText text={'Allocation Results'} />
          </h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-800 text-2xl leading-none"
          >
            <LocalizedText text={'\n            &times;\n          '} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-gray-50">
          {isLoading ? (
            <p className="text-center text-gray-500">
              <LocalizedText text={'Loading allocations...'} />
            </p>
          ) : allocations?.length === 0 ? (
            <p className="text-center text-gray-500">
              <LocalizedText
                text={
                  '\n              No allocations found. Run the allocation engine first.\n            '
                }
              />
            </p>
          ) : (
            <div className="space-y-6">
              {Object.entries(groupedByItem).map(
                ([groupKey, group]: [string, any]) => (
                  <div
                    key={groupKey}
                    className="bg-white border rounded-md shadow-sm overflow-hidden"
                  >
                    <div className="p-3 bg-gray-100 border-b flex justify-between items-center">
                      <div>
                        <h4 className="font-bold text-gray-800">
                          {group.itemName}
                          {group.itemCode && (
                            <span className="ml-2 text-xs font-normal text-gray-500">
                              ({group.itemCode})
                            </span>
                          )}
                        </h4>
                        <div className="text-xs text-gray-500 mt-1 flex space-x-3">
                          <span>
                            <LocalizedText text={'CI:'} />{' '}
                            {formatAmount4(group.itemDetail?.ciValueEtb)}{' '}
                            <LocalizedText text={'ETB'} />
                          </span>
                          {group.itemDetail?.weightKg && (
                            <span>
                              <LocalizedText text={'Wt: '} />
                              {group.itemDetail.weightKg}{' '}
                              <LocalizedText text={' kg'} />
                            </span>
                          )}
                          {group.itemDetail?.volumeCbm && (
                            <span>
                              <LocalizedText text={'Vol: '} />
                              {group.itemDetail.volumeCbm}{' '}
                              <LocalizedText text={' cbm'} />
                            </span>
                          )}
                          {(group.itemDetail?.shippedQuantity ||
                            group.itemDetail?.quantity) && (
                            <span>
                              <LocalizedText text={'Qty: '} />
                              {group.itemDetail.shippedQuantity ??
                                group.itemDetail.quantity}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-gray-500 uppercase tracking-wider">
                          <LocalizedText
                            text={
                              '\n                          Total Allocated\n                        '
                            }
                          />
                        </div>
                        <div className="font-bold text-blue-700">
                          <LocalizedText
                            text={'\n                          ETB'}
                          />
                          <LocalizedText text={' '} />
                          {group.totalAllocated.toLocaleString(undefined, {
                            minimumFractionDigits: 4,
                            maximumFractionDigits: 4,
                          })}
                        </div>
                      </div>
                    </div>

                    <Table>
                      <thead>
                        <tr>
                          <th className="px-3 py-2 text-left text-xs text-gray-500">
                            <LocalizedText
                              text={
                                '\n                            Cost Entry\n                          '
                              }
                            />
                          </th>
                          <th className="px-3 py-2 text-left text-xs text-gray-500">
                            <LocalizedText
                              text={
                                '\n                            Method\n                          '
                              }
                            />
                          </th>
                          <th className="px-3 py-2 text-right text-xs text-gray-500">
                            <LocalizedText
                              text={
                                '\n                            Allocated (ETB)\n                          '
                              }
                            />
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {group.allocations.map((alloc: any) => {
                          const entry = entries?.find(
                            (e) => e.id === alloc.costEntryId,
                          );
                          const categoryName =
                            alloc.costCategoryName ||
                            entry?.costCategory?.name ||
                            categories?.find(
                              (category) =>
                                category.id === entry?.costCategoryId,
                            )?.name ||
                            'Unknown Cost';

                          return (
                            <tr key={alloc.id} className="hover:bg-gray-50">
                              <td className="px-3 py-2 text-sm">
                                {categoryName}
                                {alloc.isResidualHolder && (
                                  <Badge
                                    variant="warning"
                                    className="ml-2 text-[10px]"
                                  >
                                    <LocalizedText
                                      text={
                                        '\n                                    Residual\n                                  '
                                      }
                                    />
                                  </Badge>
                                )}
                              </td>
                              <td className="px-3 py-2 text-xs text-gray-500">
                                {alloc.allocationMethod.replace('_', ' ')}
                              </td>
                              <td className="px-3 py-2 text-sm text-right font-medium">
                                {parseFloat(alloc.allocatedEtb).toLocaleString(
                                  undefined,
                                  {
                                    minimumFractionDigits: 4,
                                    maximumFractionDigits: 4,
                                  },
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </Table>
                  </div>
                ),
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
