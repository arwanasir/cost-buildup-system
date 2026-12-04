import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  useUsers,
  useCreateUser,
  useUpdateUser,
  useResetPassword,
  useDeactivateUser,
  type User,
} from '../api';
import { useRoles } from '@/features/roles/api';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Table,
  Button,
  Modal,
  Input,
  Select,
  ConfirmDialog,
  Badge,
  Skeleton,
  ErrorState,
  FormError,
  PermissionGate,
} from '@/components/ui';

// --- Schemas ---
const userSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2),
  role: z.string().min(1, 'Please select a role'),
  department: z.string().optional(),
  preferredLanguage: z.string().optional(),
  telegramChatId: z
    .string()
    .regex(/^$|^-?\d{1,20}$/, 'Enter a numeric Telegram chat ID')
    .optional(),
  temporaryPassword: z.string().optional(),
});

type UserFormData = z.infer<typeof userSchema>;

// --- Constants ---
const LANGUAGES = [
  { label: 'English', value: 'en' },
  { label: 'Amharic', value: 'am' },
];

// --- Main Component ---
export function UsersPage() {
  const localize = useUiText();
  // Modals state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [issuedPassword, setIssuedPassword] = useState<{
    email: string;
    password: string;
  } | null>(null);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  const [resetUser, setResetUser] = useState<User | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');

  const [deactivateUser, setDeactivateUser] = useState<User | null>(null);

  // Queries
  const { data: users, isLoading, isError, refetch } = useUsers();
  const { data: roles = [] } = useRoles();
  const createMutation = useCreateUser();
  const updateMutation = useUpdateUser();
  const resetMutation = useResetPassword();
  const deactivateMutation = useDeactivateUser();

  const roleOptions = useMemo(
    () =>
      roles.map((role) => ({
        label: role.name,
        value: role.code,
      })),
    [roles],
  );

  const roleMap = useMemo(
    () => new Map(roles.map((role) => [role.code, role])),
    [roles],
  );

  // Form Handling
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<UserFormData>({
    resolver: zodResolver(userSchema),
  });

  const selectedRoleCode = watch('role');
  const selectedRoleDetails = selectedRoleCode
    ? roleMap.get(selectedRoleCode)
    : undefined;

  const openCreate = () => {
    setEditingUser(null);
    reset({
      email: '',
      fullName: '',
      role: '',
      department: '',
      preferredLanguage: 'en',
      telegramChatId: '',
      temporaryPassword: '',
    });
    setIsFormOpen(true);
  };

  const openEdit = (user: User) => {
    setEditingUser(user);
    reset({
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      department: user.department || '',
      preferredLanguage: user.preferredLanguage || 'en',
      telegramChatId: user.telegramChatId || '',
      temporaryPassword: '', // Don't prefill passwords
    });
    setIsFormOpen(true);
  };

  const onSubmit = (data: UserFormData) => {
    if (editingUser) {
      updateMutation.mutate(
        { id: editingUser.id, data },
        { onSuccess: () => setIsFormOpen(false) },
      );
    } else {
      createMutation.mutate(data, {
        onSuccess: (res: any) => {
          setIsFormOpen(false);
          const generated = res?.data?.temporaryPassword;
          if (generated) {
            setIssuedPassword({ email: data.email, password: generated });
          }
        },
      });
    }
  };

  // Table Columns
  const columns = [
    { header: 'Name', accessor: 'fullName' as keyof User, sortable: true },
    { header: 'Email', accessor: 'email' as keyof User },
    {
      header: 'Role',
      accessor: (row: User) => {
        const matchedRole = roleMap.get(row.role);
        const permCount =
          row.permissions?.length ?? matchedRole?.permissions.length ?? 0;
        const isSuperuser =
          row.permissions?.includes('admin:all') ||
          matchedRole?.permissions.includes('admin:all');
        return (
          <div className="flex flex-col gap-0.5">
            <span className="font-medium text-gray-900">
              {row.roleName || matchedRole?.name || row.role.replace(/_/g, ' ')}
            </span>
            <span className="text-xs text-gray-500 font-mono">
              {isSuperuser
                ? `${row.role} · Full access`
                : `${row.role} · ${permCount} permissions`}
            </span>
          </div>
        );
      },
    },
    { header: 'Department', accessor: (row: User) => row.department || '-' },
    {
      header: 'Status',
      accessor: (row: User) => (
        <Badge variant={row.isActive ? 'success' : 'danger'}>
          <LocalizedText text={row.isActive ? 'Active' : 'Inactive'} />
        </Badge>
      ),
    },
    {
      header: 'Actions',
      accessor: (row: User) => (
        <PermissionGate permission="users:write">
          <div className="flex gap-2">
            <button
              onClick={() => openEdit(row)}
              className="text-blue-600 hover:text-blue-900 font-medium text-sm"
            >
              <LocalizedText text={'\n            Edit\n          '} />
            </button>
            <button
              onClick={() => setResetUser(row)}
              className="text-gray-600 hover:text-gray-900 font-medium text-sm"
            >
              <LocalizedText text={'\n            Reset PW\n          '} />
            </button>
            {row.isActive && (
              <button
                onClick={() => setDeactivateUser(row)}
                className="text-red-600 hover:text-red-900 font-medium text-sm"
              >
                <LocalizedText
                  text={'\n              Deactivate\n            '}
                />
              </button>
            )}
          </div>
        </PermissionGate>
      ),
    },
  ];

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (isError)
    return (
      <ErrorState
        message={localize('Failed to load users')}
        onRetry={() => refetch()}
      />
    );

  return (
    <div className="space-y-6">
      {issuedPassword && (
        <div
          role="status"
          className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <p className="font-semibold">
            <LocalizedText text={'Temporary password created'} />
          </p>
          <p className="mt-1">
            {issuedPassword.email}:{' '}
            <span className="font-mono font-semibold">
              {issuedPassword.password}
            </span>
          </p>
          <p className="mt-1">
            <LocalizedText
              text={
                'Share this with the user now. It will not be shown again.'
              }
            />
          </p>
          <button
            type="button"
            className="mt-2 underline"
            onClick={() => setIssuedPassword(null)}
          >
            <LocalizedText text={'Dismiss'} />
          </button>
        </div>
      )}
      <div className="sm:flex sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">
            <LocalizedText
              text={'\n            Users Management\n          '}
            />
          </h1>
          <p className="mt-2 text-sm text-gray-700">
            <LocalizedText
              text={
                '\n            Manage system users, roles, and access.\n          '
              }
            />
          </p>
        </div>
        <div className="mt-4 sm:mt-0 flex items-center gap-3">
          <PermissionGate permission={['roles:read', 'roles:write']}>
            <Link
              to="/admin/permission-catalog"
              className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              <LocalizedText text={'Permission Catalog'} />
            </Link>
          </PermissionGate>
          <PermissionGate permission="users:write">
            <Button onClick={openCreate}>
              <LocalizedText text={'Add User'} />
            </Button>
          </PermissionGate>
        </div>
      </div>

      <Table columns={columns} data={users || []} />

      {/* Create/Edit Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={editingUser ? 'Edit User' : 'Add New User'}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <FormError error={createMutation.error || updateMutation.error} />
          <Input
            label={localize('Full Name')}
            {...register('fullName')}
            error={errors.fullName?.message}
          />
          <Input
            label={localize('Email')}
            type="email"
            {...register('email')}
            error={errors.email?.message}
          />
          <Select
            label={localize('Role')}
            options={roleOptions}
            {...register('role')}
            error={errors.role?.message}
          />
          {selectedRoleDetails && (
            <div className="-mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <span className="font-semibold text-slate-800">
                {selectedRoleDetails.name}
              </span>
              {selectedRoleDetails.description
                ? ` — ${selectedRoleDetails.description}`
                : ''}
              <span className="ml-1.5 font-mono text-sky-700">
                (
                {selectedRoleDetails.permissions.includes('admin:all')
                  ? 'Full System Access'
                  : `${selectedRoleDetails.permissions.length} permissions`}
                )
              </span>
            </div>
          )}
          <Input
            label={localize('Department')}
            {...register('department')}
            error={errors.department?.message}
          />
          <Select
            label={localize('Preferred Language')}
            options={LANGUAGES}
            {...register('preferredLanguage')}
            error={errors.preferredLanguage?.message}
          />
          <Input
            label={localize('Telegram Chat ID (optional)')}
            {...register('telegramChatId')}
            error={errors.telegramChatId?.message}
            placeholder="e.g. 123456789 or -1001234567890"
          />
          <p className="-mt-2 text-xs text-gray-500">
            <LocalizedText
              text={
                'Users must start the configured Telegram bot first. Leave blank to disable Telegram delivery for this user.'
              }
            />
          </p>

          {!editingUser && (
            <Input
              label={localize('Temporary Password (leave blank to generate one)')}
              type="password"
              {...register('temporaryPassword')}
              error={errors.temporaryPassword?.message}
            />
          )}

          <div className="mt-5 sm:mt-6 sm:flex sm:flex-row-reverse">
            <Button
              type="submit"
              isLoading={createMutation.isPending || updateMutation.isPending}
              className="w-full sm:ml-3 sm:w-auto"
            >
              <LocalizedText
                text={editingUser ? 'Save Changes' : 'Create User'}
              />
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsFormOpen(false)}
              className="mt-3 w-full sm:mt-0 sm:w-auto"
            >
              <LocalizedText text={'\n              Cancel\n            '} />
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        isOpen={!!resetUser}
        onClose={() => setResetUser(null)}
        title={`Reset Password for ${resetUser?.fullName}`}
      >
        <div className="space-y-4">
          <Input
            label={localize('New Password')}
            type="password"
            value={resetPasswordVal}
            onChange={(e) => setResetPasswordVal(e.target.value)}
          />
          <div className="mt-5 sm:mt-6 sm:flex sm:flex-row-reverse">
            <Button
              onClick={() =>
                resetUser &&
                resetMutation.mutate(
                  { id: resetUser.id, newPassword: resetPasswordVal },
                  {
                    onSuccess: () => {
                      setResetUser(null);
                      setResetPasswordVal('');
                    },
                  },
                )
              }
              isLoading={resetMutation.isPending}
              disabled={!resetPasswordVal}
              className="w-full sm:ml-3 sm:w-auto"
            >
              <LocalizedText text={'\n              Reset\n            '} />
            </Button>
            <Button
              variant="secondary"
              onClick={() => setResetUser(null)}
              className="mt-3 w-full sm:mt-0 sm:w-auto"
            >
              <LocalizedText text={'\n              Cancel\n            '} />
            </Button>
          </div>
        </div>
      </Modal>

      {/* Deactivate Confirm */}
      <ConfirmDialog
        isOpen={!!deactivateUser}
        title={localize('Deactivate User')}
        message={`Are you sure you want to deactivate ${deactivateUser?.fullName}? They will immediately lose access to the system.`}
        confirmText={localize('Deactivate')}
        isDestructive
        isLoading={deactivateMutation.isPending}
        onConfirm={() =>
          deactivateUser &&
          deactivateMutation.mutate(deactivateUser.id, {
            onSuccess: () => setDeactivateUser(null),
          })
        }
        onClose={() => setDeactivateUser(null)}
      />
    </div>
  );
}
