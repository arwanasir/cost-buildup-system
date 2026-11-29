import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/utils';
import { SuppliersListPage } from '../SuppliersListPage';
import { useAuthStore } from '@/store/auth.store';

const API_URL = 'http://localhost:3000/api/v1';

describe('SuppliersListPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: 'user-1',
        email: 'admin@company.com',
        fullName: 'Admin',
        role: 'system_admin',
        permissions: ['suppliers:read', 'suppliers:write'],
      },
      accessToken: 'test-token',
      isAuthenticated: true,
    });
  });

  it('calls DELETE /suppliers/:id/deactivate when deactivating an active supplier', async () => {
    let deactivatedId: string | null = null;
    let activeFlag = true;

    server.use(
      http.get(`${API_URL}/suppliers`, () => {
        return HttpResponse.json({
          data: activeFlag
            ? [
                {
                  id: 'sup-123',
                  name: 'Test Vendor',
                  country: 'China',
                  defaultCurrency: 'USD',
                  leadTimeDays: 30,
                  isActive: true,
                  bankAccounts: [],
                  createdAt: '2026-11-01T00:00:00.000Z',
                },
              ]
            : [],
          meta: { page: 1, limit: 10 },
        });
      }),
      http.delete(
        `${API_URL}/suppliers/sup-123/deactivate`,
        ({ params }) => {
          deactivatedId = String(params.id || 'sup-123');
          activeFlag = false;
          return HttpResponse.json({
            message: 'Supplier deactivated successfully',
          });
        },
      ),
    );

    renderWithProviders(<SuppliersListPage />);

    expect(await screen.findByText('Test Vendor')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));

    const confirmButtons = await screen.findAllByRole('button', {
      name: 'Deactivate',
    });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() => {
      expect(deactivatedId).toBe('sup-123');
    });
  });
});
