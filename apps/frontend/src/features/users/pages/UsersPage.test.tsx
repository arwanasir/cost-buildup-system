import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test/utils';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/store/auth.store';
import { UsersPage } from './UsersPage';

vi.mock('@/lib/api-client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

describe('UsersPage', () => {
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
      if (url === '/users') {
        return {
          data: [
            {
              id: 'user-1',
              email: 'importer@company.com',
              fullName: 'Import Specialist',
              role: 'procurement_officer',
              roleName: 'Procurement Officer',
              permissions: ['po:read'],
              isActive: true,
            },
          ],
        };
      }
      if (url === '/roles') {
        return {
          data: [
            {
              code: 'procurement_officer',
              name: 'Procurement Officer',
              description: 'Procurement operations',
              isSystem: true,
              permissions: ['po:read'],
              userCount: 1,
            },
            {
              code: 'custom_coordinator',
              name: 'Custom Coordinator',
              description: 'Handles shipments and customs',
              isSystem: false,
              permissions: ['shipment:read', 'customs:read'],
              userCount: 0,
            },
          ],
        };
      }
      return { data: [] };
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

  it('loads dynamic roles from the API and creates a user with a custom role', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: {} });

    renderWithProviders(<UsersPage />);

    expect(await screen.findByText('Import Specialist')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add User' }));

    expect(await screen.findByText('Custom Coordinator')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Full Name'), {
      target: { value: 'New Coordinator' },
    });
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'coord@company.com' },
    });
    fireEvent.change(screen.getByLabelText('Role'), {
      target: { value: 'custom_coordinator' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create User' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/users',
        expect.objectContaining({
          email: 'coord@company.com',
          fullName: 'New Coordinator',
          role: 'custom_coordinator',
        }),
      );
    });
  });
});
