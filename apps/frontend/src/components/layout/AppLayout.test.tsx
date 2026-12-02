import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/utils';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/store/auth.store';
import { AppLayout } from './AppLayout';

vi.mock('@/lib/api-client', () => ({
  api: {
    get: vi.fn(),
  },
}));

describe('AppLayout sidebar toggle', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: { count: 0 } });
    useAuthStore.setState({
      user: {
        id: 'admin-1',
        email: 'admin@company.com',
        fullName: 'System Admin',
        role: 'system_admin',
        roleName: 'System Admin',
      },
      permissions: ['admin:all'],
      accessToken: 'test-token',
      initialized: true,
    });

    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('min-width: 768px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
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

  it('collapses desktop sidebar to an icon rail instead of hiding completely', () => {
    const { container } = renderWithProviders(<AppLayout />);
    const aside = container.querySelector('#main-navigation');
    expect(aside).toBeTruthy();
    expect(aside?.getAttribute('data-collapsed')).toBe('false');
    expect(aside?.className).toContain('md:w-[268px]');

    const toggleButton = screen.getByRole('button', {
      name: /Toggle navigation/i,
    });
    fireEvent.click(toggleButton);

    expect(aside?.getAttribute('data-collapsed')).toBe('true');
    expect(aside?.className).toContain('md:w-[76px]');
    expect(aside?.className).not.toContain('md:w-0');

    const dashboardLink = screen.getByRole('link', { name: 'Dashboard' });
    expect(dashboardLink.getAttribute('title')).toBe('Dashboard');

    fireEvent.click(toggleButton);
    expect(aside?.getAttribute('data-collapsed')).toBe('false');
    expect(aside?.className).toContain('md:w-[268px]');
  });
});
