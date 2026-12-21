// src/services/documentService.js
// Mock only. Replace with real API; enforce scope and rules on the server.

import { apiClient, hasBackendSession } from '../../../api/index.js';
import { INITIAL_DOCUMENTS } from '../data/employee.js';

const STORAGE_DOCS_KEY = 'hrms_emp_documents';

function load() {
  const defaultDocs = hasBackendSession() ? [] : INITIAL_DOCUMENTS;
  try {
    const raw = localStorage.getItem(STORAGE_DOCS_KEY);
    return raw ? JSON.parse(raw) : defaultDocs;
  } catch {
    return defaultDocs;
  }
}

function save(docs) {
  localStorage.setItem(STORAGE_DOCS_KEY, JSON.stringify(docs));
}

export const documentService = {
  async getDocuments() {
    if (hasBackendSession()) {
      try {
        const res = await apiClient.get('/v1/documents');
        const rows = Array.isArray(res?.data) ? res.data : [];
        save(rows);
        return rows;
      } catch (err) {
        console.warn('Failed to fetch documents from backend:', err);
        return load();
      }
    }
    await new Promise(r => setTimeout(r, 200));
    return load();
  },

  async uploadDocument(fileData) {
    if (hasBackendSession()) {
      const meta = {
        originalFileName: fileData.name,
        mimeType: fileData.mimeType || undefined,
      };
      if (fileData.fileDataUrl) {
        meta.fileDataUrl = fileData.fileDataUrl;
        if (String(fileData.mimeType || '').toLowerCase() === 'application/pdf' || String(fileData.name || '').toLowerCase().endsWith('.pdf')) {
          meta.pdfDataUrl = fileData.fileDataUrl;
        }
      }
      const res = await apiClient.post('/v1/documents', {
        name: fileData.name,
        category: fileData.category || 'Personal',
        fileSize: fileData.size || '1.2 MB',
        expiryDate: fileData.expiryDate || undefined,
        meta,
      });
      if (res?.data) {
        const docs = load();
        save([res.data, ...docs.filter(d => d.id !== res.data.id)]);
        return res.data;
      }
    }
    await new Promise(r => setTimeout(r, 500));
    const docs = load();
    const newDoc = {
      id: 'DOC-' + Date.now(),
      name: fileData.name,
      category: fileData.category,
      uploadedBy: 'Me',
      uploadDate: new Date().toISOString().slice(0, 10),
      size: fileData.size || '1.2 MB',
      status: 'Pending verification',
      expiryDate: fileData.expiryDate || null,
      readOnly: false
    };

    const updated = [newDoc, ...docs];
    save(updated);
    return newDoc;
  },

  async deleteDocument(id) {
    if (hasBackendSession() && String(id).startsWith('DOC_')) {
      await apiClient.delete(`/v1/documents/${encodeURIComponent(id)}`);
      const docs = load();
      save(docs.filter(d => d.id !== id));
      return true;
    }
    await new Promise(r => setTimeout(r, 300));
    const docs = load();
    const doc = docs.find(d => d.id === id);

    if (!doc) throw new Error('Document not found');
    if (doc.readOnly || doc.uploadedBy !== 'Me') {
      throw new Error('Authorized HR documents cannot be deleted.');
    }
    if (doc.status === 'Verified') {
      throw new Error('Verified documents cannot be deleted.');
    }

    const updated = docs.filter(d => d.id !== id);
    save(updated);
    return true;
  }
};

export default documentService;

