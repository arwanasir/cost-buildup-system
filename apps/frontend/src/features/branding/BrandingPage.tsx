import React, { useEffect, useRef, useState } from 'react';
import { AxiosError } from 'axios';
import {
  useBranding,
  useRemoveLogo,
  useUpdateBranding,
  useUploadLogo,
} from './api';

const errorText = (err: unknown) => {
  if (err instanceof AxiosError) {
    const m = err.response?.data?.message;
    if (typeof m === 'string') return m;
  }
  return 'Could not save. Please try again.';
};

const LEVEL_TEXT = {
  none: 'Your plan lets you change the company name. Upgrade to Business for a logo, or Enterprise for a logo and colour.',
  logo: 'Your plan lets you change the name and logo. Upgrade to Enterprise for a custom colour.',
  full: 'Your plan includes the name, logo and colour.',
} as const;

/** Company admin: the name, logo and colour people in this company see. */
export function BrandingPage() {
  const { data, isLoading } = useBranding();
  const update = useUpdateBranding();
  const upload = useUploadLogo();
  const remove = useRemoveLogo();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#0f766e');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setName(data.name ?? '');
    setColor(data.primaryColor ?? '#0f766e');
  }, [data]);

  if (isLoading || !data) return <p className="p-6 text-sm">Loading…</p>;

  const run = async (job: () => Promise<unknown>, ok: string) => {
    setMessage(null);
    setError(null);
    try {
      await job();
      setMessage(ok);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const canLogo = data.level !== 'none';
  const canColor = data.level === 'full';

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-bold">Company branding</h1>
        <p className="mt-1 text-sm text-slate-600">{LEVEL_TEXT[data.level]}</p>
      </div>
      {message && (
        <p
          role="status"
          className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700"
        >
          {message}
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

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <label className="block text-sm font-medium">
          Company name
          <input
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            value={name}
            maxLength={200}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button
          className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          disabled={update.isPending}
          onClick={() =>
            run(() => update.mutateAsync({ name }), 'Company name saved.')
          }
        >
          Save name
        </button>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold">Logo</h2>
        {data.logoUrl && (
          <img
            src={data.logoUrl}
            alt="Company logo"
            className="h-16 w-auto rounded border border-slate-200 p-1"
          />
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg"
          aria-label="Logo file"
          disabled={!canLogo}
          className="block text-sm"
        />
        <p className="text-xs text-slate-500">PNG or JPG, up to 512 KB.</p>
        <div className="flex gap-2">
          <button
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            disabled={!canLogo || upload.isPending}
            onClick={() => {
              const file = fileRef.current?.files?.[0];
              if (!file) return setError('Choose a logo file first.');
              void run(() => upload.mutateAsync(file), 'Logo saved.');
            }}
          >
            Upload logo
          </button>
          {data.logoUrl && (
            <button
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              disabled={remove.isPending}
              onClick={() => run(() => remove.mutateAsync(), 'Logo removed.')}
            >
              Remove logo
            </button>
          )}
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <label className="block text-sm font-medium">
          Main colour
          <input
            type="color"
            aria-label="Main colour"
            className="mt-1 block h-10 w-20"
            value={color}
            disabled={!canColor}
            onChange={(e) => setColor(e.target.value)}
          />
        </label>
        <div className="flex gap-2">
          <button
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            disabled={!canColor || update.isPending}
            onClick={() =>
              run(
                () => update.mutateAsync({ primaryColor: color }),
                'Colour saved.',
              )
            }
          >
            Save colour
          </button>
          {data.primaryColor && (
            <button
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              onClick={() =>
                run(
                  () => update.mutateAsync({ primaryColor: null }),
                  'Default colour restored.',
                )
              }
            >
              Use default
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
