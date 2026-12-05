import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AxiosError } from 'axios';
import { useNavigate } from 'react-router-dom';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/store/auth.store';

const schema = z
  .object({
    oldPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z.string().min(8, 'Use at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The two new passwords do not match',
  });

type FormData = z.infer<typeof schema>;

export function ChangePasswordPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const [error, setError] = useState<string | null>(null);
  const forced = !!user?.mustChangePassword;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (data: FormData) => {
    setError(null);
    try {
      await api.post('/auth/change-password', {
        oldPassword: data.oldPassword,
        newPassword: data.newPassword,
      });
      // The server signs out other devices; this session stays valid.
      useAuthStore.setState((s) => ({
        user: s.user ? { ...s.user, mustChangePassword: false } : s.user,
      }));
      navigate('/', { replace: true });
    } catch (err) {
      const message =
        err instanceof AxiosError ? err.response?.data?.message : undefined;
      setError(
        Array.isArray(message)
          ? message.join(' ')
          : message || 'Could not change the password. Please try again.',
      );
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-8">
      <form
        onSubmit={handleSubmit(onSubmit)}
        className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-lg"
      >
        <h1 className="text-xl font-bold text-slate-900">
          {forced ? 'Set a new password' : 'Change password'}
        </h1>
        {forced && (
          <p className="text-sm text-slate-600">
            You are using a temporary password. Choose your own password to
            continue.
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700"
          >
            {error}
          </p>
        )}
        {(
          [
            ['oldPassword', 'Current (temporary) password'],
            ['newPassword', 'New password'],
            ['confirmPassword', 'Confirm new password'],
          ] as const
        ).map(([name, label]) => (
          <label
            key={name}
            className="block text-sm font-medium text-slate-700"
          >
            {label}
            <input
              type="password"
              autoComplete={
                name === 'oldPassword' ? 'current-password' : 'new-password'
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              {...register(name)}
            />
            {errors[name] && (
              <span className="mt-1 block text-xs text-rose-600">
                {errors[name]?.message}
              </span>
            )}
          </label>
        ))}
        <div className="flex items-center justify-between gap-3 pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {isSubmitting ? 'Saving…' : 'Save password'}
          </button>
          {forced ? (
            <button
              type="button"
              onClick={() => logout()}
              className="text-sm text-slate-500 underline"
            >
              Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="text-sm text-slate-500 underline"
            >
              Cancel
            </button>
          )}
        </div>
      </form>
    </main>
  );
}
