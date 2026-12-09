import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCustomsDeclarations } from '../api';
import {
  Badge,
  Button,
  Input,
  PageHeader,
  PermissionGate,
  Skeleton,
} from '@/components/ui';
import { formatAmount4 } from '@/lib/money';

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'assessed', label: 'Assessed' },
  { id: 'paid', label: 'Paid' },
  { id: 'released', label: 'Released' },
];

export function CustomsListPage() {
  const localize = useUiText();
  const [statusTab, setStatusTab] = useState('all');
  const [search, setSearch] = useState('');

  const { data: declarations, isLoading } = useCustomsDeclarations({
    status: statusTab === 'all' ? undefined : statusTab,
  });
  const needle = search.trim().toLowerCase();
  const visibleDeclarations = needle
    ? declarations?.filter((decl) =>
        `${decl.declarationNumber ?? ''} ${decl.clearingAgent ?? ''}`
          .toLowerCase()
          .includes(needle),
      )
    : declarations;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customs Declarations"
        description="Track HS code duty assessments, tax payments, and customs release status."
      >
        <PermissionGate permission="customs:write">
          <Link to="/customs/new">
            <Button variant="primary">
              <LocalizedText text={'New Declaration'} />
            </Button>
          </Link>
        </PermissionGate>
      </PageHeader>

      <div className="bg-white shadow-sm rounded-lg border border-gray-200">
        <div className="p-4 border-b border-gray-200 flex flex-col md:flex-row gap-4 items-center justify-between">
          <div className="flex flex-wrap gap-2">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setStatusTab(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-colors ${
                  statusTab === tab.id
                    ? 'bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-200'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                {localize(tab.label)}
              </button>
            ))}
          </div>

          <div className="w-full md:w-64">
            <Input
              placeholder={localize('Search by declaration no. or agent...')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {isLoading ? (
          <div className="p-4">
            <Skeleton className="h-48" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th
                    scope="col"
                    className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                  >
                    <LocalizedText
                      text={'\n                    Decl #\n                  '}
                    />
                  </th>
                  <th
                    scope="col"
                    className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                  >
                    <LocalizedText
                      text={'\n                    Date\n                  '}
                    />
                  </th>
                  <th
                    scope="col"
                    className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                  >
                    <LocalizedText
                      text={'\n                    Agent\n                  '}
                    />
                  </th>
                  <th
                    scope="col"
                    className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                  >
                    <LocalizedText
                      text={
                        '\n                    CIF (ETB)\n                  '
                      }
                    />
                  </th>
                  <th
                    scope="col"
                    className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                  >
                    <LocalizedText
                      text={
                        '\n                    Total Tax (ETB)\n                  '
                      }
                    />
                  </th>
                  <th
                    scope="col"
                    className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                  >
                    <LocalizedText
                      text={'\n                    Status\n                  '}
                    />
                  </th>
                  <th scope="col" className="relative px-6 py-3">
                    <span className="sr-only">
                      <LocalizedText text={'Actions'} />
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {visibleDeclarations?.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-6 py-10 text-center text-gray-500"
                    >
                      <LocalizedText
                        text={
                          '\n                      No declarations found matching the current filters.\n                    '
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  visibleDeclarations?.map((decl) => (
                    <tr key={decl.id} className="hover:bg-gray-50">
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-primary-600">
                        <Link to={`/customs/${decl.id}`}>
                          {decl.declarationNumber}
                        </Link>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {decl.declarationDate}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {decl.clearingAgent || '-'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-medium">
                        {formatAmount4(decl.cifValueEtb)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-bold">
                        {formatAmount4(decl.totalAssessmentEtb)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <Badge
                          variant={
                            decl.status === 'released'
                              ? 'success'
                              : decl.status === 'paid'
                                ? 'primary'
                                : decl.status === 'assessed'
                                  ? 'warning'
                                  : 'secondary'
                          }
                        >
                          {localize(decl.status.replaceAll('_', ' '))}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                        <Link
                          to={`/customs/${decl.id}`}
                          className="text-primary-600 hover:text-primary-900"
                        >
                          <LocalizedText
                            text={
                              '\n                          Manage\n                        '
                            }
                          />
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
