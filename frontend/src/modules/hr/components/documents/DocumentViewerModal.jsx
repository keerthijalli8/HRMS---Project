import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../Icon.jsx';
import { API_BASE, getStoredToken } from '../../api.js';
import {
  getCandidateDocViewUrl,
  getCandidateDocDownloadUrl
} from '../../services/documentService.js';

function resolveExt(doc) {
  if (doc?.fileType) return String(doc.fileType).toUpperCase();
  const rawName = String(doc?.meta?.originalFileName || doc?.fileName || doc?.name || '').trim();
  if (rawName.includes('.')) {
    return rawName.split('.').pop().toUpperCase();
  }
  const mime = String(doc?.mimeType || doc?.meta?.mimeType || '').toLowerCase();
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'JPG';
  if (mime.includes('png')) return 'PNG';
  if (mime.includes('webp')) return 'WEBP';
  return 'PDF';
}

function dataUrlToBlob(dataUrl) {
  const [header, b64] = String(dataUrl).split(',', 2);
  const mimeMatch = header.match(/^data:([^;]+)/i);
  const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export const DocumentViewerModal = ({
  document: doc,
  isOpen,
  onClose
}) => {
  const [objectUrl, setObjectUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  useEffect(() => {
    if (!isOpen || !doc) {
      setObjectUrl('');
      setPreviewError('');
      setLoading(false);
      return;
    }

    let revoked = false;
    let activeBlobUrl = '';

    const inlineDataUrl =
      doc?.meta?.pdfDataUrl ||
      doc?.meta?.fileDataUrl ||
      (doc?.fileDataBase64
        ? `data:${doc.mimeType || 'application/pdf'};base64,${doc.fileDataBase64}`
        : null);

    if (typeof inlineDataUrl === 'string' && inlineDataUrl.startsWith('data:')) {
      try {
        const blob = dataUrlToBlob(inlineDataUrl);
        activeBlobUrl = URL.createObjectURL(blob);
        setObjectUrl(activeBlobUrl);
        setPreviewError('');
        setLoading(false);
      } catch {
        setObjectUrl(inlineDataUrl);
        setPreviewError('');
        setLoading(false);
      }
      return () => {
        if (activeBlobUrl) URL.revokeObjectURL(activeBlobUrl);
      };
    }

    if (doc.candidateId && doc.key) {
      setObjectUrl(doc.viewUrl || getCandidateDocViewUrl(doc.candidateId, doc.key));
      setPreviewError('');
      setLoading(false);
      return undefined;
    }

    if (!doc.id) {
      setPreviewError('No uploaded file data is attached to this record yet.');
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    setPreviewError('');
    const token = getStoredToken();
    fetch(`${API_BASE}/v1/documents/${encodeURIComponent(doc.id)}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(async (res) => {
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(
            errBody?.message ||
              'No file binary attached to this older record. Re-upload the file to view it.'
          );
        }
        return res.blob();
      })
      .then((blob) => {
        if (revoked) return;
        activeBlobUrl = URL.createObjectURL(blob);
        setObjectUrl(activeBlobUrl);
      })
      .catch((err) => {
        if (!revoked) {
          setObjectUrl('');
          setPreviewError(err?.message || 'Unable to load document preview.');
        }
      })
      .finally(() => {
        if (!revoked) setLoading(false);
      });

    return () => {
      revoked = true;
      if (activeBlobUrl) URL.revokeObjectURL(activeBlobUrl);
    };
  }, [isOpen, doc]);

  if (!isOpen || !doc) return null;

  const ext = resolveExt(doc);
  const isImage = ext === 'JPG' || ext === 'JPEG' || ext === 'PNG' || ext === 'WEBP';
  const isPdf = ext === 'PDF';
  const fileName = doc.fileName || doc.meta?.originalFileName || doc.name || `document.${ext.toLowerCase()}`;
  const downloadHref =
    objectUrl ||
    doc?.meta?.pdfDataUrl ||
    doc?.meta?.fileDataUrl ||
    (doc.candidateId && doc.key ? getCandidateDocDownloadUrl(doc.candidateId, doc.key) : '');

  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="glass-card !p-0 w-full max-w-4xl max-h-[92vh] flex flex-col border border-line shadow-2xl relative animate-in fade-in zoom-in-95 duration-150 text-left">
        
        {/* Header */}
        <div className="p-4 border-b border-line flex items-center justify-between bg-surface/90">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-accent/15 border border-accent/30 text-accent flex items-center justify-center">
              <Icon name="file-text" className="w-5 h-5" />
            </div>
            <div>
              <div className="font-display font-bold text-ink text-sm sm:text-base flex items-center gap-2">
                <span>{doc.name}</span>
                <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-surface2 border border-line text-accent">
                  {ext}
                </span>
              </div>
              <div className="text-[11px] text-muted">
                {doc.category} • Uploaded by {doc.uploaderName || doc.employeeName || 'Employee'} ({doc.uploaderId || doc.employeeId || '—'}) on {doc.formattedDate || doc.uploadDate || 'Recent'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {downloadHref && (
              <a
                href={downloadHref}
                download={fileName}
                className="px-3 py-1.5 rounded-lg bg-surface2 border border-line text-xs font-semibold text-accent hover:border-accent transition flex items-center gap-1.5"
              >
                <Icon name="download" className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Download</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink transition cursor-pointer"
            >
              <Icon name="x" className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Preview */}
        <div className="flex-1 min-h-[420px] max-h-[70vh] bg-surface2/30 flex items-center justify-center overflow-auto p-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 text-muted text-xs">
              <Icon name="loader" className="w-6 h-6 animate-spin text-accent" />
              <span>Loading document preview...</span>
            </div>
          ) : previewError || !objectUrl ? (
            <div className="flex flex-col items-center justify-center gap-3 text-center p-8 max-w-md">
              <div className="w-16 h-16 rounded-2xl bg-surface2 border border-line text-accent flex items-center justify-center">
                <Icon name="file-text" className="w-8 h-8" />
              </div>
              <div>
                <div className="font-semibold text-ink text-sm">{fileName}</div>
                <div className="text-xs text-muted mt-1.5 leading-relaxed">
                  {previewError || 'No file binary attached to this record. Please re-upload the document to preview it.'}
                </div>
              </div>
            </div>
          ) : isPdf ? (
            <iframe
              src={objectUrl}
              title={doc.name}
              className="w-full h-[65vh] rounded-lg border border-line bg-white"
            />
          ) : isImage ? (
            <img
              src={objectUrl}
              alt={doc.name}
              className="max-h-[65vh] max-w-full object-contain rounded-lg shadow-lg border border-line"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 text-center p-8">
              <div className="w-16 h-16 rounded-2xl bg-surface2 border border-line text-accent flex items-center justify-center">
                <Icon name="file-text" className="w-8 h-8" />
              </div>
              <div>
                <div className="font-semibold text-ink text-sm">{fileName}</div>
                <div className="text-xs text-muted mt-1">
                  Preview not available in-browser for {ext} files. Please download the file to inspect.
                </div>
              </div>
              {downloadHref && (
                <a
                  href={downloadHref}
                  download={fileName}
                  className="mt-2 px-4 py-2 rounded-lg bg-accent text-on-accent font-semibold text-xs flex items-center gap-2 shadow-lg"
                >
                  <Icon name="download" className="w-4 h-4" />
                  <span>Download File ({doc.formattedSize || doc.size || 'File'})</span>
                </a>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-line flex items-center justify-between text-[11px] text-muted bg-surface/90">
          <span>Storage: Persistent Backend Database</span>
          <span>Size: {doc.formattedSize || doc.size || '—'}</span>
        </div>
      </div>
    </div>,
    document.body
  );
};
