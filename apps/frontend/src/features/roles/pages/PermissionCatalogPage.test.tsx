import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test/utils';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/store/auth.store';
import { PermissionCatalogPage } from './PermissionCatalogPage';

vi.mock('@/lib/api-client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

const mockRoles = [
  {
    code: 'procurement_officer',
    name: 'Procurement Officer',
    description: 'Creates suppliers and POs',
    isSystem: true,
    permissions: ['suppliers:read', 'po:read'],
    userCount: 1,
  },
  {
    code: 'import_coordinator',
    name: 'Import Coordinator',
    description: 'Custom role',
    isSystem: false,
    permissions: ['shipment:read'],
    userCount: 0,
  },
];

const mockCatalog = [
  {
    code: 'suppliers:read',
    module: 'Suppliers',
    label: 'View Suppliers',
    description: 'View supplier directory',
  },
  {
    code: 'suppliers:write',
    module: 'Suppliers',
    label: 'Manage Suppliers',
    description: 'Create and edit suppliers',
  },
  {
    code: 'po:read',
    module: 'Purchase Orders',
    label: 'View Purchase Orders',
    description: 'View purchase orders',
  },
  {
    code: 'shipment:read',
    module: 'Import Shipments',
    label: 'View Import Shipments',
    description: 'View shipments',
  },
];

const mockUsers = [
  {
    id: 'user-1',
    email: 'importer@company.com',
    fullName: 'Import Specialist',
    role: 'procurement_officer',
    roleName: 'Procurement Officer',
    permissions: ['suppliers:read', 'po:read'],
    isActive: true,
  },
];

describe('PermissionCatalogPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAuthStore.setState({
      user: {
        id: 'admin-1',
        email: 'admin@company.com',
        fullName: 'System Admin',
        role: 'system_admin',
      },
      permissions: ['admin:all'],
      accessToken: 'test-token',
      initialized: true,
    });

    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url === '/roles') return { data: mockRoles };
      if (url === '/permissions') return { data: mockCatalog };
      if (url === '/users') return { data: mockUsers };
      return { data: {} };
    });
  });

  afterEach(() => {
    useAuthStore.setState({
      user: null,
      permissions: [],
      accessToken: null,
      initialized: false,
    });
  });

  it('displays roles, toggles permission checkboxes, and saves changes', async () => {
    vi.mocked(api.put).mockResolvedValueOnce({ data: {} });

    renderWithProviders(<PermissionCatalogPage />);

    expect(await screen.findByText('Permission Catalog')).toBeInTheDocument();
    expect(await screen.findByText('Manage Suppliers')).toBeInTheDocument();

    const checkbox = screen.getByLabelText(/Manage Suppliers/i) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);

    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Save Permissions/i }));

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith(
        '/roles/procurement_officer/permissions',
        {
          permissions: ['po:read', 'suppliers:read', 'suppliers:write'],
        },
      );
    });
  });

  it('creates a new dynamic role from the modal', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({
      data: {
        code: 'logistics_lead',
        name: 'Logistics Lead',
        permissions: [],
      },
    });

    renderWithProviders(<PermissionCatalogPage />);

    expect(await screen.findByText('Permission Catalog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Create Role/i }));

    fireEvent.change(screen.getByPlaceholderText('e.g. Import Coordinator'), {
      target: { value: 'Logistics Lead' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: /Create Role/i })[1]);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/roles', {
        name: 'Logistics Lead',
        code: 'logistics_lead',
        description: undefined,
        permissions: [],
      });
    });
  });

  it('inspects effective user access and reassigns user role via dropdown', async () => {
    vi.mocked(api.patch).mockResolvedValueOnce({ data: {} });

    renderWithProviders(<PermissionCatalogPage />);

    fireEvent.click(
      await screen.findByRole('button', { name: /Users & Effective Access/i }),
    );

    const roleSelect = (await screen.findByLabelText(
      'Role for Import Specialist',
    )) as HTMLSelectElement;
    expect(roleSelect.value).toBe('procurement_officer');

    fireEvent.change(roleSelect, { target: { value: 'import_coordinator' } });

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/users/user-1', {
        role: 'import_coordinator',
      });
    });
  });
});
