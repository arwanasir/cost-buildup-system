import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useCallback, useState } from 'react';

interface FileDropzoneProps {
  onFileAccepted: (file: File) => void;
  accept?: string;
}

export function FileDropzone({ onFileAccepted, accept }: FileDropzoneProps) {
  const [isDragActive, setIsDragActive] = useState(false);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') setIsDragActive(true);
    else if (e.type === 'dragleave') setIsDragActive(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragActive(false);
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        onFileAccepted(e.dataTransfer.files[0]);
      }
    },
    [onFileAccepted],
  );

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      onFileAccepted(e.target.files[0]);
    }
  };

  return (
    <div
      className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-all duration-200 ${
        isDragActive
          ? 'border-[var(--app-accent)] bg-[var(--app-accent)]/5 shadow-[0_0_0_4px_var(--app-accent-muted)]'
          : 'border-[var(--app-border)] bg-[var(--app-canvas)] hover:border-[var(--app-accent)]/50 hover:bg-[var(--app-accent)]/[0.02]'
      }`}
      onDragEnter={handleDrag}
      onDragLeave={handleDrag}
      onDragOver={handleDrag}
      onDrop={handleDrop}
    >
      {/* Upload icon */}
      <div className={`mb-4 grid h-14 w-14 place-items-center rounded-2xl transition-colors ${isDragActive ? 'bg-[var(--app-accent)]/15' : 'bg-[var(--app-surface)]'}`}>
        <svg
          className={`h-7 w-7 transition-colors ${isDragActive ? 'text-[var(--app-accent)]' : 'text-[var(--app-muted)]'}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
        </svg>
      </div>

      <p className="text-sm font-medium text-[var(--app-fg)]">
        <label className="cursor-pointer text-[var(--app-accent)] hover:underline focus-within:underline">
          <span>
            <LocalizedText text="Click to upload" />
          </span>
          <input
            type="file"
            className="sr-only"
            accept={accept}
            onChange={handleChange}
          />
        </label>
        {' '}
        <span className="text-[var(--app-muted)]">
          <LocalizedText text="or drag and drop" />
        </span>
      </p>

      {accept && (
        <p className="mt-1.5 text-xs text-[var(--app-muted)]">{accept}</p>
      )}
    </div>
  );
}
