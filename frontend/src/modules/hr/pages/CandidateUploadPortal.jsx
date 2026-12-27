import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

const DOC_SLOTS = [
  { key: 'govt_id', label: 'Aadhaar / Government ID', hint: 'Front & back PDF or clear photo' },
  { key: 'pan_card', label: 'PAN Card', hint: 'PDF or clear photo' },
  { key: 'education', label: 'Educational Certificates', hint: 'Degree certificate / marks memo (PDF or image)' },
  { key: 'bank_proof', label: 'Bank Account & Cancelled Cheque', hint: 'Cancelled cheque or passbook front page' },
];

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT_RE = /\.(pdf|png|jpg|jpeg|webp|doc|docx)$/i;

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',', 2)[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function formatSize(bytes) {
  const kb = Math.max(1, Math.round((bytes || 0) / 1024));
  return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
}

export function CandidateUploadPortal() {
  const [searchParams] = useSearchParams();
  const lookupId = (searchParams.get('id') || '').trim();
  const emailParam = (searchParams.get('email') || '').trim();
  const tokenParam = (searchParams.get('token') || '').trim();

  const [loading, setLoading] = useState(Boolean(lookupId));
  const [loadNotice, setLoadNotice] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    email: emailParam,
    phone: '',
    address: '',
    role: '',
    department: '',
    joiningDate: '',
  });
  const [acceptOffer, setAcceptOffer] = useState(true);
  const [selectedFiles, setSelectedFiles] = useState({});
  const [existingDocs, setExistingDocs] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedInfo, setSubmittedInfo] = useState(null);

  useEffect(() => {
    if (!lookupId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const params = new URLSearchParams();
        if (emailParam) params.set('email', emailParam);
        if (tokenParam) params.set('token', tokenParam);
        const query = params.toString() ? `?${params.toString()}` : '';
        const res = await fetch(`/api/v1/onboarding/public/${encodeURIComponent(lookupId)}${query}`, {
          headers: tokenParam ? { 'X-Onboarding-Token': tokenParam } : undefined,
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!cancelled) {
            setLoadNotice(payload?.message || 'Enter your details below to upload onboarding documents.');
          }
          return;
        }
        const d = payload?.data || {};
        if (!cancelled) {
          setFormData({
            name: d.name || '',
            email: d.email || emailParam || '',
            phone: d.phone || '',
            address: d.address || '',
            role: d.role || '',
            department: d.department || '',
            joiningDate: d.joiningDate || '',
          });
          setExistingDocs(Array.isArray(d.documents) ? d.documents : []);
        }
      } catch {
        if (!cancelled) {
          setLoadNotice('Could not reach server to pre-fill details. You can still enter your name and email below.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lookupId, emailParam]);

  const handleFileChange = (key, e) => {
    setErrorMsg('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_EXT_RE.test(file.name || '')) {
      setErrorMsg(`"${file.name}" is not supported. Upload PDF, JPG, PNG, or DOC/DOCX.`);
      e.target.value = '';
      return;
    }
    if (file.size <= 0) {
      setErrorMsg(`"${file.name}" appears to be empty.`);
      e.target.value = '';
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg(`"${file.name}" is too large (max 5 MB per file).`);
      e.target.value = '';
      return;
    }
    setSelectedFiles((prev) => ({ ...prev, [key]: file }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!formData.name.trim() || !formData.email.trim()) {
      setErrorMsg('Full Name and Email Address are required.');
      return;
    }
    const entries = Object.entries(selectedFiles);
    if (entries.length === 0) {
      setErrorMsg('Please select at least one document file to upload.');
      return;
    }

    setSubmitting(true);
    try {
      const documents = await Promise.all(
        entries.map(async ([key, file]) => {
          const slot = DOC_SLOTS.find((s) => s.key === key);
          const fileDataBase64 = await readFileAsBase64(file);
          return {
            key,
            label: slot?.label || key,
            fileName: file.name,
            mimeType: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream'),
            fileSize: formatSize(file.size),
            fileDataBase64,
          };
        })
      );

      const targetId = lookupId || formData.email.trim().toLowerCase();
      const postQuery = tokenParam ? `?token=${encodeURIComponent(tokenParam)}` : '';
      const res = await fetch(`/api/v1/onboarding/public/${encodeURIComponent(targetId)}/documents${postQuery}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(tokenParam ? { 'X-Onboarding-Token': tokenParam } : {}),
        },
        body: JSON.stringify({
          name: formData.name.trim(),
          email: formData.email.trim().toLowerCase(),
          phone: formData.phone.trim() || undefined,
          address: formData.address.trim() || undefined,
          acceptOffer,
          documents,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(result?.message || result?.detail || 'Failed to upload documents.');
      }

      // Also update same-browser localStorage cache cleanly if present
      try {
        const cleanEmail = formData.email.trim().toLowerCase();
        const existing = JSON.parse(localStorage.getItem('hrms_registered_users') || '[]');
        const idx = existing.findIndex(
          (item) => String(item.email || '').trim().toLowerCase() === cleanEmail
        );
        const nowIso = new Date().toISOString();
        const isRealDoc = (d) =>
          Boolean(d && (d.isRealUpload || d.fileDataBase64 || d.fileDataUrl || d.pdfDataUrl));
        const prevDocs =
          idx >= 0 && Array.isArray(existing[idx].documents)
            ? existing[idx].documents.filter(isRealDoc)
            : [];
        const docRecords = DOC_SLOTS.map((slot) => {
          const uploaded = documents.find((d) => d.key === slot.key);
          const prevDoc = prevDocs.find((d) => d.key === slot.key);
          if (uploaded) {
            return {
              ...uploaded,
              status: 'Pending',
              isRealUpload: true,
              uploadedAt: nowIso,
            };
          }
          return prevDoc || null;
        }).filter(Boolean);
        const nextRecord = {
          ...(idx >= 0 ? existing[idx] : {}),
          id: result.onboardingId || targetId,
          name: formData.name.trim(),
          email: cleanEmail,
          role: formData.role || (idx >= 0 ? existing[idx].role : 'Employee'),
          dept: formData.department || (idx >= 0 ? existing[idx].dept : 'Engineering'),
          joiningDate: formData.joiningDate || (idx >= 0 ? existing[idx].joiningDate : ''),
          isOfferAccepted: acceptOffer,
          documents: docRecords,
          isAllApproved: false,
          isAppointmentReleased: false,
        };
        const nextList = idx >= 0
          ? existing.map((item, i) => (i === idx ? nextRecord : item))
          : [nextRecord, ...existing];
        localStorage.setItem('hrms_registered_users', JSON.stringify(nextList));
        window.dispatchEvent(new Event('hrms-users-updated'));
      } catch {
        // Ignore storage errors on external devices
      }

      setSubmittedInfo({
        count: documents.length,
        files: documents.map((d) => `${d.label}: ${d.fileName}`),
        accepted: acceptOffer,
      });
    } catch (err) {
      setErrorMsg(err?.message || 'Could not upload documents. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedInfo) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-lg p-7 text-center">
          <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 font-bold text-xl flex items-center justify-center mx-auto mb-3">
            ✓
          </div>
          <h2 className="text-xl font-bold text-slate-900">Onboarding Documents Uploaded!</h2>
          <p className="text-sm text-slate-600 mt-2">
            Thank you, <strong>{formData.name}</strong>. Your {submittedInfo.count} document(s) have been submitted
            {submittedInfo.accepted ? ' and your offer acceptance has been recorded' : ''}. HR will verify them and release your Appointment Letter shortly.
          </p>
          <ul className="mt-4 text-left text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 text-slate-700">
            {submittedInfo.files.map((item) => (
              <li key={item}>• {item}</li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              setSubmittedInfo(null);
              setSelectedFiles({});
            }}
            className="mt-5 px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:brightness-110 cursor-pointer"
          >
            Upload / Replace Another Document
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="w-full max-w-2xl mx-auto rounded-2xl bg-white border border-slate-200 shadow-md overflow-hidden">
        <div className="bg-emerald-800 text-white px-6 py-5">
          <div className="text-xs uppercase tracking-wider text-emerald-200 font-semibold">
            TechnoMold IT Solutions PVT LTD
          </div>
          <h1 className="text-xl font-bold mt-1">Candidate Onboarding & KYC Upload Portal</h1>
          <p className="text-xs text-emerald-100 mt-1">
            Upload your verification documents below so HR can verify them and release your Appointment Letter.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-slate-800">
          {loading && (
            <div className="p-3 rounded-xl bg-slate-100 text-xs text-slate-600">
              Loading your onboarding details...
            </div>
          )}
          {loadNotice && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
              {loadNotice}
            </div>
          )}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
              {errorMsg}
            </div>
          )}

          {(formData.role || formData.department || formData.joiningDate) && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div><span className="text-emerald-700 block text-[10px] uppercase font-bold">Role</span><strong>{formData.role || 'Employee'}</strong></div>
              <div><span className="text-emerald-700 block text-[10px] uppercase font-bold">Department</span><strong>{formData.department || 'Engineering'}</strong></div>
              <div><span className="text-emerald-700 block text-[10px] uppercase font-bold">Joining Date</span><strong>{formData.joiningDate || 'TBD'}</strong></div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Enter your full name"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-700"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Email ID *</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="Enter your offer email"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-700"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Phone Number</label>
              <input
                type="text"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="+91 ..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Current Address</label>
              <input
                type="text"
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                placeholder="City, State"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-700"
              />
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200 pt-4">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              KYC Documents (PDF / JPG / PNG / DOC — Max 5 MB each)
            </div>
            {DOC_SLOTS.map((slot, index) => {
              const picked = selectedFiles[slot.key];
              const existing = existingDocs.find((d) => d.key === slot.key);
              return (
                <div
                  key={slot.key}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {index + 1}. {slot.label}
                    </div>
                    <div className="text-[11px] text-slate-500">{slot.hint}</div>
                    {picked ? (
                      <div className="text-[11px] font-semibold text-emerald-700 mt-1">
                        Selected: {picked.name} ({formatSize(picked.size)})
                      </div>
                    ) : existing?.isRealUpload ? (
                      <div className="text-[11px] font-semibold text-sky-700 mt-1">
                        Already Uploaded: {existing.fileName} ({existing.status || 'Pending'})
                      </div>
                    ) : null}
                  </div>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
                    onChange={(e) => handleFileChange(slot.key, e)}
                    className="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-emerald-700 file:text-white file:font-semibold hover:file:brightness-110 cursor-pointer"
                  />
                </div>
              );
            })}
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptOffer}
              onChange={(e) => setAcceptOffer(e.target.checked)}
              className="mt-0.5 accent-emerald-700"
            />
            <span>
              I accept the Offer Letter &amp; employment terms and confirm that the uploaded documents are genuine.
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 text-white text-sm font-bold hover:brightness-110 transition cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Uploading Documents...' : 'Submit Onboarding Documents'}
          </button>
        </form>
      </div>
    </div>
  );
}
