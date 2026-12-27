import axios from 'axios';
import { API_BASE, getStoredToken } from '../api.js';

function getAuthHeaders(extra = {}) {
  const token = getStoredToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

/**
 * Upload a document with real file upload and progress tracking
 */
export async function uploadDocument({
  file,
  documentName,
  category,
  currentUser,
  onUploadProgress
}) {
  if (!file) {
    throw new Error("Please select a file to upload.");
  }

  // Validate file size (15MB max)
  const MAX_SIZE = 15 * 1024 * 1024;
  if (file.size > MAX_SIZE) {
    throw new Error(`File size (${(file.size / (1024 * 1024)).toFixed(1)}MB) exceeds maximum limit of 15MB.`);
  }

  // Validate allowed extensions
  const allowed = ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png'];
  const ext = '.' + (file.name.split('.').pop() || '').toLowerCase();
  if (!allowed.includes(ext)) {
    throw new Error("Unsupported format. Allowed formats: PDF, DOC, DOCX, JPG, PNG");
  }

  if (onUploadProgress) onUploadProgress(50);
  const fileDataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
  const meta = {
    originalFileName: file.name,
    mimeType: file.type || undefined,
    fileDataUrl,
  };
  if (String(file.type || '').toLowerCase() === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    meta.pdfDataUrl = fileDataUrl;
  }
  const response = await axios.post(
    `${API_BASE}/v1/documents`,
    {
      employeeId: currentUser?.employeeId || currentUser?.id || undefined,
      name: documentName?.trim() || file.name,
      category: category || 'General',
      fileSize: `${Math.max(0.1, file.size / (1024 * 1024)).toFixed(1)} MB`,
      meta,
    },
    { headers: getAuthHeaders({ 'Content-Type': 'application/json' }) }
  );
  if (onUploadProgress) onUploadProgress(100);
  return response.data;
}

/**
 * Fetch documents with role-based filtering
 */
export async function fetchDocuments({ currentUser, category, search } = {}) {
  try {
    const params = new URLSearchParams();
    if (currentUser?.employeeId || currentUser?.id) {
      const roleStr = String(currentUser.systemRole || currentUser.role || '').toUpperCase();
      if (!['HR', 'HR_ADMIN', 'ADMIN', 'MANAGER'].includes(roleStr)) {
        params.append('employeeId', currentUser.employeeId || currentUser.id);
      }
    }
    const response = await axios.get(`${API_BASE}/v1/documents?${params.toString()}`, {
      headers: getAuthHeaders()
    });
    let docs = response.data?.data || response.data?.documents || [];
    if (category && category !== 'All') {
      docs = docs.filter((d) => d.category === category);
    }
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      docs = docs.filter((d) => `${d.name} ${d.employeeName || ''} ${d.category}`.toLowerCase().includes(q));
    }
    return docs;
  } catch (err) {
    console.error("Failed to fetch documents:", err);
    return [];
  }
}

/**
 * Delete a document
 */
export async function deleteDocument({ documentId }) {
  const response = await axios.delete(`${API_BASE}/v1/documents/${encodeURIComponent(documentId)}`, {
    headers: getAuthHeaders()
  });
  return response.data;
}

/**
 * Helper to get download URL
 */
export function getDocumentDownloadUrl(documentId) {
  return `${API_BASE}/v1/documents/${encodeURIComponent(documentId)}/file?download=true`;
}

/**
 * Helper to get view URL
 */
export function getDocumentViewUrl(documentId) {
  return `${API_BASE}/v1/documents/${encodeURIComponent(documentId)}/file`;
}

/**
 * Candidate Document Verification APIs
 */

export async function fetchCandidates() {
  try {
    const response = await axios.get(`${API_BASE}/v1/onboarding/candidates`, {
      headers: getAuthHeaders()
    });
    return response.data?.data || response.data?.candidates || [];
  } catch (err) {
    console.error("Failed to fetch candidates from backend:", err);
    return [];
  }
}

export async function fetchCandidate(candidateId) {
  const list = await fetchCandidates();
  return list.find((c) => c.id === candidateId) || null;
}

export async function verifyCandidateDocument({ candidateId, docKey, action }) {
  const response = await axios.patch(
    `${API_BASE}/v1/onboarding/candidates/${encodeURIComponent(candidateId)}`,
    {
      documents: {
        [docKey]: { status: action === 'approve' ? 'Approved' : 'Rejected' }
      }
    },
    { headers: getAuthHeaders() }
  );
  return response.data;
}

export function getCandidateDocViewUrl(candidateId, docKey) {
  return `${API_BASE}/v1/onboarding/candidates/${encodeURIComponent(candidateId)}/documents/${encodeURIComponent(docKey)}/view`;
}

export function getCandidateDocDownloadUrl(candidateId, docKey) {
  return `${API_BASE}/v1/onboarding/candidates/${encodeURIComponent(candidateId)}/documents/${encodeURIComponent(docKey)}/download`;
}

export async function downloadCandidateDocumentFile(candidateId, docKey, fileName) {
  const response = await axios.get(getCandidateDocDownloadUrl(candidateId, docKey), {
    headers: getAuthHeaders(),
    responseType: 'blob'
  });
  const blobUrl = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fileName || `${docKey}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

export async function reuploadCandidateDocument({ candidateId, docKey, fileName, mimeType, fileDataBase64 }) {
  const response = await axios.post(
    `${API_BASE}/v1/onboarding/candidates/${encodeURIComponent(candidateId)}/documents/${encodeURIComponent(docKey)}/reupload`,
    { fileName, mimeType, fileDataBase64 },
    { headers: getAuthHeaders() }
  );
  return response.data;
}
