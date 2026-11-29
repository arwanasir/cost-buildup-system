import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useRef, useState } from 'react';
import {
  type LetterOfCredit,
  type LcRequiredDocument,
  useMarkDocumentReceived,
  useUploadLcDocument,
} from '../api';
import { Badge, Button, PermissionGate } from '@/components/ui';

export function RequiredDocumentsChecklist({ lc }: { lc: LetterOfCredit }) {
  const localize = useUiText();
  const markDoc = useMarkDocumentReceived();
  const uploadDoc = useUploadLcDocument();
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [docError, setDocError] = useState<string | null>(null);
  const [uploadingDocId, setUploadingDocId] = useState<string | null>(null);

  const toggleDoc = async (doc: LcRequiredDocument) => {
    setDocError(null);
    if (!doc.isReceived && !doc.objectKey) {
      setDocError(
        localize(
          'Please upload the document file before marking it as received.',
        ),
      );
      return;
    }

    try {
      await markDoc.mutateAsync({
        id: lc.id,
        docId: doc.id,
        isReceived: !doc.isReceived,
      });
    } catch (e: any) {
      const msg =
        e?.response?.data?.message ||
        e?.message ||
        'Failed to update document status.';
      setDocError(Array.isArray(msg) ? msg.join(', ') : msg);
    }
  };

  const handleFileChange = async (
    docId: string,
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setDocError(null);
    setUploadingDocId(docId);
    try {
      await uploadDoc.mutateAsync({ id: lc.id, docId, file });
    } catch (e: any) {
      const msg =
        e?.response?.data?.message ||
        e?.message ||
        'Failed to upload document file.';
      setDocError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setUploadingDocId(null);
    }
  };

  const docs = lc.documents || [];

  return (
    <div className="bg-white shadow overflow-hidden sm:rounded-lg border border-gray-200">
      <div className="px-4 py-5 sm:px-6 flex justify-between items-center border-b border-gray-200">
        <h3 className="text-lg leading-6 font-medium text-gray-900">
          <LocalizedText text={'Customs & Shipping Documents'} />
        </h3>
        {docs.length > 0 && (
          <span className="text-xs font-medium text-gray-500">
            {docs.filter((d) => d.isReceived && d.objectKey).length} /{' '}
            {docs.length} <LocalizedText text={'Ready'} />
          </span>
        )}
      </div>
      <div className="px-4 py-5 space-y-4">
        {docError && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {docError}
          </div>
        )}

        <ul className="space-y-4">
          {docs.map((doc) => {
            const hasFile = Boolean(doc.objectKey || doc.fileName);
            const isUploading = uploadingDocId === doc.id;
            return (
              <li
                key={doc.id}
                className="p-3 border rounded-lg bg-gray-50 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-gray-900 uppercase">
                      <LocalizedText text={doc.documentType.replace(/_/g, ' ')} />
                    </span>
                    {doc.isRequired !== false && (
                      <Badge variant="info" className="text-[11px]">
                        <LocalizedText text={'Required'} />
                      </Badge>
                    )}
                    <Badge
                      variant={doc.isReceived ? 'success' : 'warning'}
                      className="text-[11px]"
                    >
                      <LocalizedText
                        text={doc.isReceived ? 'Received' : 'Pending'}
                      />
                    </Badge>
                  </div>

                  <PermissionGate permission="lc:write">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-medium ${doc.isReceived ? 'text-green-600' : 'text-gray-500'}`}
                      >
                        <LocalizedText
                          text={doc.isReceived ? 'RECEIVED' : 'PENDING'}
                        />
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(doc.isReceived)}
                        aria-label={`${localize(doc.documentType.replace(/_/g, ' '))} received`}
                        onClick={() => toggleDoc(doc)}
                        className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${doc.isReceived ? 'bg-green-600' : 'bg-gray-200'}`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${doc.isReceived ? 'translate-x-5' : 'translate-x-0'}`}
                        />
                      </button>
                    </div>
                  </PermissionGate>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-200/70">
                  <div className="text-xs text-gray-600 truncate max-w-[200px]">
                    {hasFile ? (
                      doc.url ? (
                        <a
                          href={doc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-teal-700 font-medium hover:underline"
                          title={doc.fileName || 'Uploaded document'}
                        >
                          {doc.fileName || localize('View uploaded file')}
                        </a>
                      ) : (
                        <span className="text-gray-700 font-medium">
                          {doc.fileName || localize('File uploaded')}
                        </span>
                      )
                    ) : (
                      <span className="text-amber-700 italic">
                        <LocalizedText text={'No file uploaded yet'} />
                      </span>
                    )}
                  </div>

                  <PermissionGate permission="lc:write">
                    <div>
                      <input
                        ref={(el) => {
                          fileInputRefs.current[doc.id] = el;
                        }}
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png"
                        className="hidden"
                        onChange={(e) => handleFileChange(doc.id, e)}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        isLoading={isUploading}
                        onClick={() => fileInputRefs.current[doc.id]?.click()}
                      >
                        <LocalizedText
                          text={hasFile ? 'Replace File' : 'Upload Document'}
                        />
                      </Button>
                    </div>
                  </PermissionGate>
                </div>
              </li>
            );
          })}
          {docs.length === 0 && (
            <p className="text-sm text-gray-500 text-center py-4">
              <LocalizedText
                text={
                  'No customs documents strictly required for this instrument.'
                }
              />
            </p>
          )}
        </ul>
      </div>
    </div>
  );
}
