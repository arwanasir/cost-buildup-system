import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AxiosError } from 'axios';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '@/lib/api-client';

const schema = z
  .object({
    newPassword: z.string().min(8, 'Use at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The two passwords do not match',
  });

type FormData = z.infer<typeof schema>;

/** Where the link in the welcome email lands: the owner chooses a password. */
export function ActivatePage({
  mode = 'activate',
}: {
  mode?: 'activate' | 'reset';
}) {
  const reset = mode === 'reset';
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (data: FormData) => {
    setError(null);
    try {
      await api.post('/auth/reset-password', {
        token,
        newPassword: data.newPassword,
      });
      setDone(true);
    } catch (err) {
      const status = err instanceof AxiosError ? err.response?.status : 0;
      setError(
        status === 401
          ? 'This link is invalid or has expired. Ask for a new email.'
          : 'Could not set the password. Please try again.',
      );
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-lg">
        <h1 className="text-xl font-bold text-slate-900">
          {reset ? 'Choose a new password' : 'Activate your workspace'}
        </h1>
        {!token ? (
          <p
            role="alert"
            className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700"
          >
            This link is incomplete. Open the link from your email
            again.
          </p>
        ) : done ? (
          <>
            <p className="text-sm text-slate-600">
              Your password is set. You can now sign in with your email address
              and the new password.
            </p>
            <Link
              to="/login"
              className="inline-block rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
            >
              Go to sign in
            </Link>
          </>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <p className="text-sm text-slate-600">
              {reset
                ? 'Choose a new password for your account.'
                : 'Choose a password to finish setting up your account.'}
            </p>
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
                ['newPassword', 'New password'],
                ['confirmPassword', 'Confirm password'],
              ] as const
            ).map(([name, label]) => (
              <label
                key={name}
                className="block text-sm font-medium text-slate-700"
              >
                {label}
                <input
                  type="password"
                  autoComplete="new-password"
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
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {isSubmitting ? 'Saving…' : reset ? 'Save password' : 'Activate'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
