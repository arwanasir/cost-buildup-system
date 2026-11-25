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
      className="relative rounded-full p-1.5 text-gray-500 transition hover:bg-gray-100 hover:text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 sm:p-2"
    >
      <svg
        className="h-5 w-5 sm:h-6 sm:w-6"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
        />
      </svg>
      {count > 0 && (
        <span className="absolute top-1 right-1 inline-flex items-center justify-center px-1.5 py-0.5 text-xs font-bold leading-none text-white transform translate-x-1/4 -translate-y-1/4 bg-red-600 rounded-full">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}
