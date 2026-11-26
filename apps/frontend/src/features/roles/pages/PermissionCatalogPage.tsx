import React, { useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  FormError,
  Input,
  Modal,
  PermissionGate,
  Select,
  Skeleton,
  Toast,
} from '@/components/ui';
import { LocalizedText } from '@/components/ui/LocalizedText';
import { useUiText } from '@/lib/ui-text';
import { useAuthStore } from '@/store/auth.store';
import { useUpdateUser, useUsers, type User } from '@/features/users/api';
import {
  useCreateRole,
  useDeleteRole,
  usePermissionCatalog,
  useRoles,
  useUpdateRole,
  useUpdateRolePermissions,
  type PermissionCatalogItem,
  type RoleItem,
} from '../api';

type ActiveTab = 'roles' | 'users';

function slugifyRoleName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);
}

function groupPermissionsByModule(
  catalog: PermissionCatalogItem[],
  search: string,
): Array<{ module: string; items: PermissionCatalogItem[] }> {
  const query = search.trim().toLowerCase();
  const filtered = query
    ? catalog.filter(
        (item) =>
          item.label.toLowerCase().includes(query) ||
          item.code.toLowerCase().includes(query) ||
          item.module.toLowerCase().includes(query) ||
          item.description.toLowerCase().includes(query),
      )
    : catalog;

  const grouped = new Map<string, PermissionCatalogItem[]>();
  for (const item of filtered) {
    const existing = grouped.get(item.module) ?? [];
    existing.push(item);
    grouped.set(item.module, existing);
  }

  return Array.from(grouped.entries()).map(([module, items]) => ({
    module,
    items,
  }));
}

export function PermissionCatalogPage() {
  const localize = useUiText();
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const canEditRoles = hasPermission('roles:write');
  const canViewUsers =
    hasPermission('users:read') ||
    hasPermission('users:write') ||
    hasPermission('roles:read');
  const canEditUsers = hasPermission('users:write');

  const {
    data: roles = [],
    isLoading: rolesLoading,
    isError: rolesError,
    refetch: refetchRoles,
  } = useRoles();
  const {
    data: catalog = [],
    isLoading: catalogLoading,
    isError: catalogError,
    refetch: refetchCatalog,
  } = usePermissionCatalog();
  const { data: users = [], isLoading: usersLoading } = useUsers({
    enabled: canViewUsers,
  });

  const createRoleMutation = useCreateRole();
  const updateRoleMutation = useUpdateRole();
  const updatePermissionsMutation = useUpdateRolePermissions();
  const deleteRoleMutation = useDeleteRole();
  const updateUserMutation = useUpdateUser();

  const [activeTab, setActiveTab] = useState<ActiveTab>('roles');
  const [selectedRoleCode, setSelectedRoleCode] = useState<string>('');
  const [draftPermissions, setDraftPermissions] = useState<string[]>([]);
  const [permissionSearch, setPermissionSearch] = useState('');

  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [userSearch, setUserSearch] = useState('');
  const [userAccessSearch, setUserAccessSearch] = useState('');

  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleItem | null>(null);
  const [roleName, setRoleName] = useState('');
  const [roleCode, setRoleCode] = useState('');
  const [roleCodeTouched, setRoleCodeTouched] = useState(false);
  const [roleDescription, setRoleDescription] = useState('');
  const [templateRoleCode, setTemplateRoleCode] = useState('');

  const [deletingRole, setDeletingRole] = useState<RoleItem | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);

  useEffect(() => {
    if (roles.length > 0 && !roles.some((r) => r.code === selectedRoleCode)) {
      setSelectedRoleCode(roles[0].code);
    }
  }, [roles, selectedRoleCode]);

  const selectedRole = useMemo(
    () => roles.find((r) => r.code === selectedRoleCode) ?? null,
    [roles, selectedRoleCode],
  );

  useEffect(() => {
    if (selectedRole) {
      setDraftPermissions([...selectedRole.permissions].sort());
    } else {
      setDraftPermissions([]);
    }
  }, [selectedRole]);

  useEffect(() => {
    if (users.length > 0 && !users.some((u) => u.id === selectedUserId)) {
      setSelectedUserId(users[0].id);
    }
  }, [users, selectedUserId]);

  const selectedUser: User | null = useMemo(
    () => users.find((u) => u.id === selectedUserId) ?? null,
    [users, selectedUserId],
  );

  const selectedUserRole = useMemo(
    () =>
      selectedUser
        ? roles.find((r) => r.code === selectedUser.role) ?? null
        : null,
    [roles, selectedUser],
  );

  const effectiveUserPermissions = useMemo(() => {
    const perms =
      selectedUser?.permissions ?? selectedUserRole?.permissions ?? [];
    return new Set(perms);
  }, [selectedUser, selectedUserRole]);

  const groupedCatalog = useMemo(
    () => groupPermissionsByModule(catalog, permissionSearch),
    [catalog, permissionSearch],
  );

  const groupedUserCatalog = useMemo(
    () => groupPermissionsByModule(catalog, userAccessSearch),
    [catalog, userAccessSearch],
  );

  const filteredUsers = useMemo(() => {
    const query = userSearch.trim().toLowerCase();
    if (!query) return users;
    return users.filter(
      (user) =>
        user.fullName.toLowerCase().includes(query) ||
        user.email.toLowerCase().includes(query) ||
        user.role.toLowerCase().includes(query) ||
        (user.roleName || '').toLowerCase().includes(query),
    );
  }, [users, userSearch]);

  const isDirty = useMemo(() => {
    if (!selectedRole) return false;
    const saved = [...selectedRole.permissions].sort();
    const current = [...draftPermissions].sort();
    if (saved.length !== current.length) return true;
    return saved.some((code, idx) => code !== current[idx]);
  }, [selectedRole, draftPermissions]);

  const draftHasAdminAll = draftPermissions.includes('admin:all');
  const isSystemAdminRole = selectedRole?.code === 'system_admin';

  const togglePermission = (code: string) => {
    if (!canEditRoles || !selectedRole) return;
    if (isSystemAdminRole && code === 'admin:all') return;

    setDraftPermissions((prev) =>
      prev.includes(code)
        ? prev.filter((item) => item !== code)
        : [...prev, code].sort(),
    );
  };

  const toggleModulePermissions = (items: PermissionCatalogItem[]) => {
    if (!canEditRoles || !selectedRole) return;
    const codes = items.map((item) => item.code);
    const allChecked = codes.every((code) => draftPermissions.includes(code));

    setDraftPermissions((prev) => {
      if (allChecked) {
        return prev.filter(
          (code) =>
            !codes.includes(code) ||
            (isSystemAdminRole && code === 'admin:all'),
        );
      }
      const next = new Set(prev);
      for (const code of codes) next.add(code);
      return Array.from(next).sort();
    });
  };

  const handleSavePermissions = async () => {
    if (!selectedRole) return;
    try {
      await updatePermissionsMutation.mutateAsync({
        code: selectedRole.code,
        permissions: draftPermissions,
      });
      setToast({
        message: `Permissions updated for "${selectedRole.name}".`,
        type: 'success',
      });
    } catch (error: any) {
      setToast({
        message:
          error?.response?.data?.message || 'Failed to update permissions.',
        type: 'error',
      });
    }
  };

  const openCreateRoleModal = () => {
    setEditingRole(null);
    setRoleName('');
    setRoleCode('');
    setRoleCodeTouched(false);
    setRoleDescription('');
    setTemplateRoleCode('');
    setIsRoleModalOpen(true);
  };

  const openEditRoleModal = (role: RoleItem) => {
    setEditingRole(role);
    setRoleName(role.name);
    setRoleCode(role.code);
    setRoleCodeTouched(true);
    setRoleDescription(role.description || '');
    setTemplateRoleCode('');
    setIsRoleModalOpen(true);
  };

  const handleRoleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleName.trim()) return;

    try {
      if (editingRole) {
        await updateRoleMutation.mutateAsync({
          code: editingRole.code,
          data: {
            name: roleName.trim(),
            description: roleDescription.trim(),
          },
        });
        setToast({
          message: `Role "${roleName.trim()}" updated.`,
          type: 'success',
        });
      } else {
        const template = roles.find((r) => r.code === templateRoleCode);
        const initialPermissions = template ? [...template.permissions] : [];
        const res = await createRoleMutation.mutateAsync({
          name: roleName.trim(),
          code: roleCode.trim() || undefined,
          description: roleDescription.trim() || undefined,
          permissions: initialPermissions,
        });
        const createdCode = res.data?.code || slugifyRoleName(roleName);
        setSelectedRoleCode(createdCode);
        setToast({
          message: `Role "${roleName.trim()}" created. Select permissions below and click Save.`,
          type: 'success',
        });
      }
      setIsRoleModalOpen(false);
    } catch {
      // Error surfaced via FormError
    }
  };

  const handleDeleteRole = async () => {
    if (!deletingRole) return;
    try {
      await deleteRoleMutation.mutateAsync(deletingRole.code);
      setToast({
        message: `Role "${deletingRole.name}" deleted.`,
        type: 'success',
      });
      setDeletingRole(null);
    } catch (error: any) {
      setToast({
        message: error?.response?.data?.message || 'Failed to delete role.',
        type: 'error',
      });
      setDeletingRole(null);
    }
  };

  const handleQuickAssignRole = async (user: User, nextRoleCode: string) => {
    if (!nextRoleCode || nextRoleCode === user.role) return;
    try {
      await updateUserMutation.mutateAsync({
        id: user.id,
        data: { role: nextRoleCode },
      });
      const nextRoleName =
        roles.find((r) => r.code === nextRoleCode)?.name || nextRoleCode;
      setToast({
        message: `Assigned ${user.fullName} to "${nextRoleName}".`,
        type: 'success',
      });
    } catch (error: any) {
      setToast({
        message:
          error?.response?.data?.message || 'Failed to assign user role.',
        type: 'error',
      });
    }
  };

  if (rolesLoading || catalogLoading) {
    return <Skeleton className="h-[520px] w-full" />;
  }

  if (rolesError || catalogError) {
    return (
      <ErrorState
        message={localize('Failed to load permission catalog')}
        onRetry={() => {
          refetchRoles();
          refetchCatalog();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">
            <LocalizedText text={'Permission Catalog'} />
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            <LocalizedText
              text={
                'Create custom roles, choose module permissions with checkboxes, and assign users to roles.'
              }
            />
          </p>
        </div>
        <PermissionGate permission="roles:write">
          <Button onClick={openCreateRoleModal}>
            <LocalizedText text={'Create Role'} />
          </Button>
        </PermissionGate>
      </div>

      {/* View Switcher Tabs */}
      <div className="border-b border-gray-200">
        <nav className="-mb-px flex gap-6" aria-label="Permission catalog tabs">
          <button
            type="button"
            onClick={() => setActiveTab('roles')}
            className={`border-b-2 pb-3 text-sm font-medium transition-colors ${
              activeTab === 'roles'
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
            }`}
          >
            <LocalizedText text={'Roles & Permission Matrix'} />
            <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
              {roles.length}
            </span>
          </button>
          {canViewUsers && (
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`border-b-2 pb-3 text-sm font-medium transition-colors ${
                activeTab === 'users'
                  ? 'border-teal-600 text-teal-700'
                  : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
              }`}
            >
              <LocalizedText text={'Users & Effective Access'} />
              <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                {users.length}
              </span>
            </button>
          )}
        </nav>
      </div>

      {activeTab === 'roles' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Roles Sidebar List */}
          <div className="space-y-3 lg:col-span-4">
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-500">
                  <LocalizedText text={'Roles'} />
                </h2>
                <span className="text-xs text-gray-500">
                  {roles.length} <LocalizedText text={'total'} />
                </span>
              </div>
              <div className="space-y-2">
                {roles.map((role) => {
                  const isSelected = role.code === selectedRole?.code;
                  const isAdmin = role.permissions.includes('admin:all');
                  return (
                    <div
                      key={role.code}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedRoleCode(role.code)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedRoleCode(role.code);
                        }
                      }}
                      className={`cursor-pointer rounded-xl border p-3.5 transition-all ${
                        isSelected
                          ? 'border-teal-500 bg-teal-50/70 ring-1 ring-teal-500/30'
                          : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-gray-900">
                              {role.name}
                            </span>
                            <Badge variant={role.isSystem ? 'info' : 'success'}>
                              {role.isSystem ? 'System' : 'Custom'}
                            </Badge>
                          </div>
                          <p className="mt-0.5 font-mono text-xs text-gray-500">
                            {role.code}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-md bg-white px-2 py-0.5 text-xs font-medium text-gray-600 ring-1 ring-gray-200">
                          {role.userCount}{' '}
                          {role.userCount === 1 ? 'user' : 'users'}
                        </span>
                      </div>

                      {role.description && (
                        <p className="mt-2 line-clamp-2 text-xs text-gray-600">
                          {role.description}
                        </p>
                      )}

                      <div className="mt-2.5 flex items-center justify-between text-xs">
                        <span className="font-medium text-teal-700">
                          {isAdmin
                            ? localize('Full Access (admin:all)')
                            : `${role.permissions.length} / ${catalog.length} permissions`}
                        </span>
                        {canEditRoles && (
                          <div
                            className="flex items-center gap-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => openEditRoleModal(role)}
                              className="font-medium text-gray-600 hover:text-gray-900"
                            >
                              <LocalizedText text={'Edit'} />
                            </button>
                            {!role.isSystem && (
                              <button
                                type="button"
                                onClick={() => setDeletingRole(role)}
                                className="font-medium text-red-600 hover:text-red-800"
                              >
                                <LocalizedText text={'Delete'} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>

          {/* Selected Role Permission Checkboxes */}
          <div className="space-y-4 lg:col-span-8">
            {selectedRole ? (
              <Card className="p-5">
                <div className="flex flex-col gap-4 border-b border-gray-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-gray-900">
                        {selectedRole.name}
                      </h2>
                      <span className="rounded bg-gray-100 px-2 py-0.5 font-mono text-xs text-gray-600">
                        {selectedRole.code}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-gray-600">
                      {selectedRole.description ||
                        localize(
                          'Select the permissions this role can perform across the system.',
                        )}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-gray-500">
                      {draftPermissions.length} / {catalog.length}{' '}
                      <LocalizedText text={'enabled'} />
                    </span>
                    <PermissionGate permission="roles:write">
                      <Button
                        onClick={handleSavePermissions}
                        disabled={!isDirty}
                        isLoading={updatePermissionsMutation.isPending}
                      >
                        <LocalizedText text={'Save Permissions'} />
                      </Button>
                    </PermissionGate>
                  </div>
                </div>

                {draftHasAdminAll && (
                  <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
                    <strong>
                      <LocalizedText text={'Full System Access enabled:'} />
                    </strong>{' '}
                    <LocalizedText
                      text={
                        'Any role with admin:all automatically satisfies every permission check across the sidebar, pages, and backend APIs.'
                      }
                    />
                  </div>
                )}

                <div className="mt-4">
                  <Input
                    placeholder={localize(
                      'Filter permissions by module, label, or code...',
                    )}
                    value={permissionSearch}
                    onChange={(e) => setPermissionSearch(e.target.value)}
                  />
                </div>

                <div className="mt-5 space-y-4">
                  {groupedCatalog.map(({ module, items }) => {
                    const checkedCount = items.filter((item) =>
                      draftPermissions.includes(item.code),
                    ).length;
                    const allChecked = checkedCount === items.length;

                    return (
                      <div
                        key={module}
                        className="rounded-xl border border-gray-200 bg-gray-50/40 p-4"
                      >
                        <div className="mb-3 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-semibold text-gray-900">
                              <LocalizedText text={module} />
                            </h3>
                            <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-gray-600 ring-1 ring-gray-200">
                              {checkedCount}/{items.length}
                            </span>
                          </div>
                          {canEditRoles && (
                            <button
                              type="button"
                              onClick={() => toggleModulePermissions(items)}
                              className="text-xs font-semibold text-sky-700 hover:text-sky-900"
                            >
                              {allChecked
                                ? localize('Clear Module')
                                : localize('Select All')}
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {items.map((perm) => {
                            const checked = draftPermissions.includes(
                              perm.code,
                            );
                            const locked =
                              !canEditRoles ||
                              (isSystemAdminRole && perm.code === 'admin:all');

                            return (
                              <label
                                key={perm.code}
                                className={`flex items-start gap-3 rounded-lg border p-3 transition-colors ${
                                  checked
                                    ? 'border-teal-300 bg-white shadow-xs'
                                    : 'border-gray-200 bg-white/70'
                                } ${locked ? 'cursor-default opacity-80' : 'cursor-pointer hover:border-teal-300'}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={locked}
                                  onChange={() => togglePermission(perm.code)}
                                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-sm font-medium text-gray-900">
                                      <LocalizedText text={perm.label} />
                                    </span>
                                  </div>
                                  <p className="mt-0.5 font-mono text-[11px] text-gray-500">
                                    {perm.code}
                                  </p>
                                  <p className="mt-1 text-xs text-gray-600">
                                    <LocalizedText text={perm.description} />
                                  </p>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}

                  {groupedCatalog.length === 0 && (
                    <div className="rounded-lg border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
                      <LocalizedText
                        text={'No permissions match your search.'}
                      />
                    </div>
                  )}
                </div>
              </Card>
            ) : (
              <Card className="p-8 text-center text-sm text-gray-500">
                <LocalizedText text={'Select a role to view its permissions.'} />
              </Card>
            )}
          </div>
        </div>
      ) : (
        /* Users & Effective Permissions Catalog Tab */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <Card className="p-4">
              <div className="mb-3">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-500">
                  <LocalizedText text={'Users & Role Assignment'} />
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  <LocalizedText
                    text={
                      'Select a user to inspect what they can and cannot do, or switch their role from the dropdown.'
                    }
                  />
                </p>
              </div>
              <Input
                placeholder={localize('Search users by name, email, or role...')}
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
              />
              {usersLoading ? (
                <div className="mt-4">
                  <Skeleton className="h-48 w-full" />
                </div>
              ) : (
                <div className="mt-4 max-h-[560px] space-y-2.5 overflow-y-auto pr-1">
                  {filteredUsers.map((user) => {
                    const isSelected = user.id === selectedUser?.id;
                    return (
                      <div
                        key={user.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedUserId(user.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedUserId(user.id);
                          }
                        }}
                        className={`cursor-pointer rounded-xl border p-3.5 transition-all ${
                          isSelected
                            ? 'border-sky-500 bg-sky-50/70 ring-1 ring-sky-500/30'
                            : 'border-gray-200 bg-white hover:border-gray-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-gray-900">
                              {user.fullName}
                            </p>
                            <p className="truncate text-xs text-gray-500">
                              {user.email}
                            </p>
                          </div>
                          <Badge variant={user.isActive ? 'success' : 'danger'}>
                            {user.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </div>

                        <div
                          className="mt-3 flex items-center justify-between gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <label
                            htmlFor={`user-role-${user.id}`}
                            className="text-xs font-medium text-gray-600"
                          >
                            <LocalizedText text={'Assigned Role:'} />
                          </label>
                          {canEditUsers ? (
                            <select
                              id={`user-role-${user.id}`}
                              aria-label={`Role for ${user.fullName}`}
                              value={user.role}
                              disabled={updateUserMutation.isPending}
                              onChange={(e) =>
                                handleQuickAssignRole(user, e.target.value)
                              }
                              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-800 shadow-xs focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                            >
                              {roles.map((r) => (
                                <option key={r.code} value={r.code}>
                                  {r.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs font-semibold text-gray-800">
                              {user.roleName || user.role}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <div className="py-6 text-center text-sm text-gray-500">
                      <LocalizedText text={'No users match your search.'} />
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>

          <div className="space-y-4 lg:col-span-7">
            {selectedUser ? (
              <Card className="p-5">
                <div className="flex flex-col gap-3 border-b border-gray-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900">
                      {selectedUser.fullName}
                    </h2>
                    <p className="text-xs text-gray-500">
                      {selectedUser.email} ·{' '}
                      <span className="font-semibold text-sky-700">
                        {selectedUserRole?.name ||
                          selectedUser.roleName ||
                          selectedUser.role}
                      </span>
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSelectedRoleCode(selectedUser.role);
                      setActiveTab('roles');
                    }}
                  >
                    <LocalizedText text={'Customize Role Permissions'} />
                  </Button>
                </div>

                <div className="mt-4">
                  <Input
                    placeholder={localize(
                      'Filter capabilities in catalog...',
                    )}
                    value={userAccessSearch}
                    onChange={(e) => setUserAccessSearch(e.target.value)}
                  />
                </div>

                <div className="mt-4 space-y-4">
                  {groupedUserCatalog.map(({ module, items }) => (
                    <div
                      key={module}
                      className="rounded-xl border border-gray-200 bg-gray-50/40 p-4"
                    >
                      <h3 className="mb-2.5 text-sm font-semibold text-gray-900">
                        <LocalizedText text={module} />
                      </h3>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {items.map((perm) => {
                          const hasSuperuser =
                            effectiveUserPermissions.has('admin:all');
                          const allowed =
                            hasSuperuser ||
                            effectiveUserPermissions.has(perm.code);

                          return (
                            <label
                              key={perm.code}
                              className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs ${
                                allowed
                                  ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
                                  : 'border-gray-200 bg-white text-gray-500'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={allowed}
                                readOnly
                                disabled
                                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-emerald-600"
                              />
                              <div className="min-w-0">
                                <p className="font-medium">
                                  <LocalizedText text={perm.label} />
                                </p>
                                <p className="font-mono text-[10px] opacity-75">
                                  {perm.code}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            ) : (
              <Card className="p-8 text-center text-sm text-gray-500">
                <LocalizedText
                  text={'Select a user to inspect their effective permissions.'}
                />
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Role Modal */}
      <Modal
        isOpen={isRoleModalOpen}
        onClose={() => setIsRoleModalOpen(false)}
        title={editingRole ? 'Edit Role' : 'Create Dynamic Role'}
      >
        <form onSubmit={handleRoleSubmit} className="space-y-4">
          <FormError
            error={createRoleMutation.error || updateRoleMutation.error}
          />
          <Input
            label={localize('Role Name *')}
            value={roleName}
            onChange={(e) => {
              const nextName = e.target.value;
              setRoleName(nextName);
              if (!editingRole && !roleCodeTouched) {
                setRoleCode(slugifyRoleName(nextName));
              }
            }}
            placeholder="e.g. Import Coordinator"
            required
          />
          <Input
            label={localize('Role Code')}
            value={roleCode}
            disabled={!!editingRole}
            onChange={(e) => {
              setRoleCodeTouched(true);
              setRoleCode(e.target.value.toLowerCase());
            }}
            placeholder="e.g. import_coordinator"
          />
          <Input
            label={localize('Description')}
            value={roleDescription}
            onChange={(e) => setRoleDescription(e.target.value)}
            placeholder="Describe what users with this role handle..."
          />
          {!editingRole && (
            <Select
              label={localize('Copy Permissions From (Optional)')}
              value={templateRoleCode}
              onChange={(e) => setTemplateRoleCode(e.target.value)}
              options={[
                { label: 'Start empty (configure checkboxes next)', value: '' },
                ...roles.map((r) => ({
                  label: `${r.name} (${r.permissions.length} perms)`,
                  value: r.code,
                })),
              ]}
            />
          )}

          <div className="mt-5 flex justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsRoleModalOpen(false)}
            >
              <LocalizedText text={'Cancel'} />
            </Button>
            <Button
              type="submit"
              isLoading={
                createRoleMutation.isPending || updateRoleMutation.isPending
              }
            >
              <LocalizedText
                text={editingRole ? 'Save Changes' : 'Create Role'}
              />
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Role Confirm Dialog */}
      <ConfirmDialog
        isOpen={!!deletingRole}
        title={localize('Delete Custom Role')}
        message={`Are you sure you want to delete the "${deletingRole?.name}" role?`}
        confirmText={localize('Delete')}
        isDestructive
        isLoading={deleteRoleMutation.isPending}
        onConfirm={handleDeleteRole}
        onClose={() => setDeletingRole(null)}
      />

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}
