import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api-client';
import { useUiText } from '@/lib/ui-text';
import { useAuthStore } from '@/store/auth.store';

export function NotificationBell() {
  const localize = useUiText();
  const userId = useAuthStore((state) => state.user?.id);
  const { data } = useQuery({
    queryKey: ['notifications', userId, 'unread-count'],
    queryFn: async ({ signal }) => {
      const res = await api.get('/notifications/unread-count', {
        signal,
        timeout: 12000,
      });
      const count = Number(res.data?.count ?? res.data?.unreadCount);
      if (!Number.isFinite(count) || count < 0) {
        throw new Error('Notification count response is invalid');
      }
      return count;
    },
    enabled: !!userId,
    retry: 1,
    retryDelay: 1000,
    refetchInterval: 60000,
  });

  const count = data || 0;
  const label = localize('Notifications');

  return (
    <Link
      to="/notifications"
      aria-label={label}
      title={label}
      className="app-icon-button relative"
    >
      {/* Bell icon */}
      <svg
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"
        />
      </svg>

      {/* Badge */}
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-[var(--app-accent)] px-1 text-[10px] font-bold leading-none text-white shadow-sm">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}
