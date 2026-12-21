import React, { useState, useEffect, useCallback, useRef } from 'react';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { apiClient, hasBackendSession } from '../../../api/index.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import { syncEmployeesFromApi, generateNextEmployeeId } from '../services/employeeStore.js';
import { Avatar } from '../components/Avatar.jsx';
import { PrimaryButton, SecondaryButton } from '../components/Buttons.jsx';
import { Icon } from '../components/Icon.jsx';
import { CANONICAL_CANDIDATES_8 } from '../data/mockDb.js';

const LOGO_MARK_SRC = '/technomold-emblem.png';

const DEFAULT_CANDIDATE_ADDRESS = 'Flat 302, Sri Sai Residency, Madhapur, Hyderabad, Telangana - 500081';
const DEFAULT_PHONE = '+91 9876543210';
const DEFAULT_EMAIL = 'candidate@technomold.in';
const DEFAULT_LETTER_ADDRESS =
  'H-05, G-Floor, Modern Profound Tech Park, White Field Rd, Kondapur, Gachibowli, Hyderabad, Telangana 500084';

const isDocApprovedStatus = (status) => {
  const st = String(status || '').trim().toLowerCase();
  return st === 'approved' || st === 'verified';
};

const evaluateDocsState = (docs = []) => {
  const total = Array.isArray(docs) ? docs.length : 0;
  const approvedCount = total > 0 ? docs.filter((d) => isDocApprovedStatus(d?.status)).length : 0;
  const isAllApproved = total > 0 && approvedCount === total;
  const progress = total > 0 ? Math.round((approvedCount / total) * 100) : 0;
  return { isAllApproved, progress, approvedCount, total };
};

const isRealUploadedDoc = (doc) =>
  Boolean(
    doc &&
      (doc.isRealUpload ||
        doc.fileDataBase64 ||
        doc.fileDataUrl ||
        doc.pdfDataUrl ||
        doc?.meta?.fileDataUrl ||
        doc?.meta?.pdfDataUrl ||
        doc.hasFileContent)
  );

const normalizeDocCollection = (raw) => {
  if (Array.isArray(raw)) return raw.filter((d) => d && typeof d === 'object');
  if (raw && typeof raw === 'object') {
    return Object.entries(raw)
      .filter(([, v]) => v && typeof v === 'object')
      .map(([k, v]) => ({ key: v.key || k, ...v }));
  }
  return [];
};

const CompanyLogoHeader = () => (
  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
    <img
      src={LOGO_MARK_SRC}
      alt="TechnoMold Emblem"
      crossOrigin="anonymous"
      style={{
        height: '42px',
        width: '42px',
        objectFit: 'contain',
        display: 'block',
        flexShrink: 0,
      }}
      onError={(e) => {
        if (!e.currentTarget.dataset.fallback) {
          e.currentTarget.dataset.fallback = '1';
          e.currentTarget.src = '/technomold-mark.png';
        } else {
          e.currentTarget.style.display = 'none';
        }
      }}
    />
    <div style={{ lineHeight: 1.15 }}>
      <div
        style={{
          fontSize: '20px',
          fontWeight: '800',
          letterSpacing: '0.2px',
          fontFamily: 'Arial, sans-serif',
        }}
      >
        <span style={{ color: '#111827' }}>Techno</span>
        <span style={{ color: '#dc2626' }}>mold</span>
      </div>
      <div
        style={{
          fontSize: '9.5px',
          fontWeight: '700',
          letterSpacing: '1.7px',
          color: '#334155',
          textTransform: 'uppercase',
          marginTop: '2px',
          fontFamily: 'Arial, sans-serif',
        }}
      >
        IT SOLUTIONS PVT LTD
      </div>
    </div>
  </div>
);

const PageTopStrip = ({ pageText, candidateName, employeeId }) => (
  <div
    style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderBottom: '1px solid #cbd5e1',
      paddingBottom: '7px',
      marginBottom: '16px',
      fontSize: '10.5px',
      color: '#4b5563',
    }}
  >
    <div>
      <strong>Appointment Letter</strong> — {candidateName} ({employeeId})
    </div>
    <div style={{ fontWeight: '700', color: '#111827' }}>{pageText}</div>
  </div>
);

export const OnboardingView = ({ onTriggerToast }) => {
  const [candidates, setCandidates] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const [viewingDoc, setViewingDoc] = useState(null);
  const [appointmentCandidate, setAppointmentCandidate] = useState(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [activatingCand, setActivatingCand] = useState(null);
  const [activateForm, setActivateForm] = useState({
    id: '',
    workEmail: '',
    department: 'Engineering',
    designation: '',
    password: 'Employee@123',
  });
  const [isActivating, setIsActivating] = useState(false);
  const letterRef = useRef();

  const loadCandidatesData = useCallback(async () => {
    try {
      setIsLoading(true);
      let list = [];
      let isDemoFallback = false;
      let onbRows = [];
      let empDocRows = [];
      let empRows = [];

      if (hasBackendSession()) {
        const [stateRes, onbRes, docsRes, empsRes] = await Promise.allSettled([
          apiClient.get('/state/'),
          apiClient.get('/v1/onboarding/candidates'),
          apiClient.get('/v1/documents'),
          apiClient.get('/v1/employees'),
        ]);
        if (stateRes.status === 'fulfilled') {
          const remoteUsers = stateRes.value?.data?.hrms_registered_users;
          if (remoteUsers) {
            const parsedRemote = typeof remoteUsers === 'string' ? JSON.parse(remoteUsers) : remoteUsers;
            if (Array.isArray(parsedRemote) && parsedRemote.length > 0) {
              list = parsedRemote;
              localStorage.setItem('hrms_registered_users', JSON.stringify(parsedRemote));
            }
          }
        }
        if (onbRes.status === 'fulfilled' && Array.isArray(onbRes.value?.data)) {
          onbRows = onbRes.value.data;
        }
        if (docsRes.status === 'fulfilled' && Array.isArray(docsRes.value?.data)) {
          empDocRows = docsRes.value.data;
        }
        if (empsRes.status === 'fulfilled' && Array.isArray(empsRes.value?.data)) {
          empRows = empsRes.value.data;
        }
      }
      const stored = localStorage.getItem('hrms_registered_users');
      if (list.length === 0 && stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) list = parsed;
        } catch (e) {}
      }

      if (list.length === 0 && onbRows.length > 0) {
        list = onbRows.map((row) => ({
          id: row?.offer?.candidateId || row.id,
          onboardingId: row.id,
          employeeId: row?.offer?.employeeId || '',
          name: row.name,
          email: row.email,
          role: row.role || row.roleTitle,
          dept: row.department,
          joiningDate: row.joiningDate,
          isOfferAccepted: String(row.status || '').toLowerCase().includes('accepted'),
          documents: normalizeDocCollection(row.documents).filter(isRealUploadedDoc),
        }));
      }

      if (list.length === 0 && !hasBackendSession()) {
        list = CANONICAL_CANDIDATES_8;
        isDemoFallback = true;
      }

      const employeesByEmail = new Map();
      for (const emp of empRows) {
        const empEmail = String(emp?.work_email || emp?.workEmail || emp?.email || '').trim().toLowerCase();
        if (empEmail && emp?.id) {
          const bucket = employeesByEmail.get(empEmail) || [];
          bucket.push(emp);
          employeesByEmail.set(empEmail, bucket);
        }
      }

      const merged = list.map((cand, idx) => {
        const cleanCandEmail = String(cand.email || '').trim().toLowerCase();
        const matchingOnb = onbRows.find((r) => {
          const rEmail = String(r.email || '').trim().toLowerCase();
          const rCandId = String(r?.offer?.candidateId || '').trim();
          return (
            (cand.onboardingId && r.id === cand.onboardingId) ||
            (cand.id && (r.id === cand.id || (rCandId && rCandId === cand.id))) ||
            (cleanCandEmail && rEmail && rEmail === cleanCandEmail)
          );
        });
        const matchedEmployees = cleanCandEmail ? employeesByEmail.get(cleanCandEmail) || [] : [];

        const stateDocs = normalizeDocCollection(cand.documents);
        const onbDocs = matchingOnb ? normalizeDocCollection(matchingOnb.documents) : [];

        const candEmpIds = new Set(
          [
            cand.employeeId,
            cand.id,
            cand.offer?.employeeId,
            matchingOnb?.offer?.employeeId,
            ...matchedEmployees.map((e) => e.id),
          ]
            .filter(Boolean)
            .map((v) => String(v).trim().toUpperCase())
        );
        const matchedEmpDocs = empDocRows
          .filter((d) => {
            const empId = String(d?.employeeId || '').trim().toUpperCase();
            if (!empId || !candEmpIds.has(empId)) return false;
            const isHrOffer =
              String(d?.category || '').toLowerCase() === 'employment' &&
              String(d?.uploadedBy || '').toUpperCase() === 'HR';
            return !isHrOffer;
          })
          .map((d) => ({
            id: d.id,
            documentId: d.id,
            key: d.id,
            label: d.name || d.fileName || 'Uploaded Document',
            fileName: d.fileName || d.name || 'document',
            mimeType: d.mimeType || d.meta?.mimeType || '',
            fileSize: d.formattedSize || d.size || '',
            fileDataUrl: d.meta?.fileDataUrl || d.meta?.pdfDataUrl || '',
            fileDataBase64: d.meta?.fileDataBase64 || '',
            docType: d.category || 'Document',
            holderName: d.employeeName || cand.name,
            status: d.status === 'Verified' ? 'Approved' : d.status || 'Pending',
            isRealUpload: true,
            hasFileContent: Boolean(d.hasFileContent || d.meta?.fileDataUrl || d.meta?.pdfDataUrl),
            uploadedAt: d.createdAt || d.uploadDate,
          }));

        let docs = [];
        if (isDemoFallback) {
          docs = stateDocs;
        } else {
          const docMap = new Map();
          for (const d of [...stateDocs, ...onbDocs, ...matchedEmpDocs]) {
            if (!isRealUploadedDoc(d)) continue;
            const dedupeKey = String(d.key || d.documentId || d.id || d.fileName || '').trim();
            if (!dedupeKey) continue;
            const prev = docMap.get(dedupeKey);
            docMap.set(dedupeKey, {
              ...(prev || {}),
              ...d,
              status: d.status || prev?.status || 'Pending',
              isRealUpload: true,
              fileName: String(d.fileName || d.label || 'document').replace(/^sample_/i, ''),
            });
          }
          docs = Array.from(docMap.values());
        }

        const { isAllApproved, progress } = evaluateDocsState(docs);

        return {
          ...cand,
          onboardingId: cand.onboardingId || matchingOnb?.id,
          email: cand.email || matchingOnb?.email || DEFAULT_EMAIL,
          phone: cand.phone || DEFAULT_PHONE,
          address: cand.address || DEFAULT_CANDIDATE_ADDRESS,
          documents: docs,
          progress,
          isAllApproved,
          employeeId: matchedEmployees[0]?.id || cand.employeeId || cand.id || `EMP2026${101 + idx}`,
          annualCTC: cand.annualCTC || '4,50,000',
          role: cand.role || matchingOnb?.role || 'Associate Software Engineer',
          dept: cand.dept || matchingOnb?.department || 'Engineering',
          isAppointmentReleased: isAllApproved ? (cand.isAppointmentReleased ?? false) : false,
        };
      });

      setCandidates(merged);
    } catch (err) {
      console.error('Error loading onboarding data:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCandidatesData();
    const handleUpdate = () => loadCandidatesData();
    window.addEventListener('hrms-users-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    const unsubLive = subscribeLiveSync(['state', 'employees', 'documents'], handleUpdate);
    return () => {
      window.removeEventListener('hrms-users-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      unsubLive?.();
    };
  }, [loadCandidatesData]);

  const handleVerifyDocument = (docIndex, newStatus) => {
    if (!selectedCandidate) return;

    const updatedDocs = [...selectedCandidate.documents];
    updatedDocs[docIndex] = { ...updatedDocs[docIndex], status: newStatus };

    const { isAllApproved, progress } = evaluateDocsState(updatedDocs);

    const updatedCand = {
      ...selectedCandidate,
      documents: updatedDocs,
      isAllApproved,
      progress,
      isAppointmentReleased: isAllApproved ? selectedCandidate.isAppointmentReleased : false,
    };

    const updatedList = candidates.map((c) => (c.id === updatedCand.id ? updatedCand : c));
    setSelectedCandidate(updatedCand);
    if (viewingDoc && viewingDoc.docIndex === docIndex) {
      setViewingDoc({ ...updatedDocs[docIndex], docIndex });
    }
    setCandidates(updatedList);
    localStorage.setItem('hrms_registered_users', JSON.stringify(updatedList));
    if (hasBackendSession()) {
      apiClient.put('/state/hrms_registered_users', { value: updatedList }).catch(() => {});
      const linkedDocId = updatedDocs[docIndex]?.documentId;
      if (linkedDocId) {
        apiClient
          .patch(`/v1/documents/${encodeURIComponent(linkedDocId)}`, {
            status: newStatus === 'Approved' ? 'Verified' : newStatus,
          })
          .catch(() => {});
      }
    }

    onTriggerToast?.(`Document marked as ${newStatus}`);
  };

  const handleReleaseAppointment = (cand) => {
    const { isAllApproved } = evaluateDocsState(cand?.documents);
    if (!isAllApproved) {
      onTriggerToast?.('All documents must be verified and approved before releasing the appointment letter!');
      return;
    }

    const updated = candidates.map((c) =>
      c.id === cand.id ? { ...c, isAllApproved: true, isAppointmentReleased: true } : c
    );
    setCandidates(updated);
    localStorage.setItem('hrms_registered_users', JSON.stringify(updated));
    if (hasBackendSession()) {
      apiClient.put('/state/hrms_registered_users', { value: updated }).catch(() => {});
    }

    setAppointmentCandidate({ ...cand, isAllApproved: true, isAppointmentReleased: true });
    onTriggerToast?.(`Appointment Letter successfully released for ${cand.name}!`);
  };

  const openActivateEmployee = (cand) => {
    setActivatingCand(cand);
    setActivateForm({
      id: cand.employeeId || generateNextEmployeeId(),
      workEmail: (cand.email || '').toLowerCase(),
      department: cand.dept || 'Engineering',
      designation: cand.role || 'Employee',
      password: 'Employee@123',
    });
  };

  const handleActivateOnboarded = async (e) => {
    e.preventDefault();
    if (!activatingCand || isActivating) return;
    setIsActivating(true);
    try {
      const empId = activateForm.id.trim().toUpperCase();
      let createRes = null;
      if (hasBackendSession()) {
        createRes = await apiClient.post('/v1/employees', {
          id: empId,
          name: activatingCand.name,
          workEmail: activateForm.workEmail.trim().toLowerCase(),
          department: activateForm.department.trim(),
          designation: activateForm.designation.trim(),
          role: 'EMPLOYEE',
          joiningDate: activatingCand.joiningDate || undefined,
          password: activateForm.password.trim() || 'Employee@123',
          sendCredentialsEmail: true,
          loginUrl: `${window.location.origin}/login`,
          profile: { type: 'Full-Time', status: 'Active' },
        });
        syncEmployeesFromApi().catch(() => {});
      }
      const updated = candidates.map((c) =>
        c.id === activatingCand.id ? { ...c, employeeId: empId, isEmployeeCreated: true } : c
      );
      setCandidates(updated);
      localStorage.setItem('hrms_registered_users', JSON.stringify(updated));
      if (hasBackendSession()) {
        apiClient.put('/state/hrms_registered_users', { value: updated }).catch(() => {});
      }
      setActivatingCand(null);
      onTriggerToast?.(
        createRes?.emailSent
          ? `Activated ${activatingCand.name} (${empId}) & emailed credentials to ${activateForm.workEmail.trim().toLowerCase()}!`
          : `Activated ${activatingCand.name} (${empId}) — login password: ${activateForm.password.trim() || 'Employee@123'}`
      );
    } catch (err) {
      onTriggerToast?.(err?.data?.message || err?.message || 'Unable to activate employee account.');
    } finally {
      setIsActivating(false);
    }
  };

  const handleDownloadLetter = async () => {
    if (!letterRef.current || !appointmentCandidate || isDownloading) return;

    try {
      setIsDownloading(true);
      onTriggerToast?.('Generating PDF...');

      const pages = Array.from(letterRef.current.querySelectorAll('.letter-page'));
      const pdf = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' });
      const pdfW = pdf.internal.pageSize.getWidth();
      const margin = 18;
      const usableW = pdfW - margin * 2;

      for (let i = 0; i < pages.length; i++) {
        const pageEl = pages[i];
        const canvas = await html2canvas(pageEl, {
          scale: 2,
          useCORS: true,
          backgroundColor: '#ffffff',
        });

        const imgData = canvas.toDataURL('image/png');
        const drawW = usableW;
        const drawH = (canvas.height * drawW) / canvas.width;

        if (i > 0) pdf.addPage();
        pdf.addImage(imgData, 'PNG', margin, margin, drawW, drawH);
      }

      const safeName = String(appointmentCandidate.name || 'Candidate')
        .trim()
        .replace(/[^a-z0-9]+/gi, '_');

      pdf.save(`Appointment_Letter_${safeName}.pdf`);
      onTriggerToast?.(`Downloaded Appointment_Letter_${safeName}.pdf`);
    } catch (err) {
      console.error('PDF download error:', err);
      onTriggerToast?.('Failed to generate PDF. Please try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  const cand = appointmentCandidate;

  return (
    <div className="hr-admin-page flex flex-col gap-3 text-left w-full min-w-0">
      <div className="glass-card !p-3 border border-line">
        <div className="hr-admin-toolbar border-b border-line pb-3 flex justify-between items-center">
          <h3 className="text-sm font-bold text-ink">Onboarding & Candidate Document Verification</h3>
          <span className="text-xs text-muted">{candidates.length} candidates in pipeline</span>
        </div>

        {isLoading ? (
          <div className="p-12 text-center text-muted">Loading onboarding candidates...</div>
        ) : candidates.length === 0 ? (
          <div className="p-10 text-center text-xs text-muted">
            No candidates in onboarding yet. Generate an Offer Letter in Recruitment to move a candidate here.
          </div>
        ) : (
          <div className="flex flex-col gap-3 mt-3">
            {candidates.map((item, i) => {
              const { isAllApproved, progress, approvedCount, total } = evaluateDocsState(item.documents);
              const canRelease = isAllApproved;

              return (
                <div
                  key={item.id || i}
                  className="p-3 rounded-xl border bg-surface2/40 border-line grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_170px_220px] xl:items-center gap-3 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <Avatar name={item.name} className="w-10 h-10 shrink-0" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-ink text-sm">{item.name}</span>
                        <span className="text-accent font-semibold text-[11px]">({item.employeeId || item.id})</span>
                        {canRelease ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-good/15 text-good font-semibold">
                            All Docs Approved ✓
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-warn/15 text-warn font-semibold">
                            Approval Pending ({approvedCount}/{total})
                          </span>
                        )}
                      </div>
                      <div className="text-muted text-xs mt-0.5">
                        Role: <span className="text-ink font-semibold">{item.role}</span> · CTC:{' '}
                        <span className="font-num text-ink">₹{item.annualCTC}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-muted">Verification Progress</span>
                      <span className="font-bold font-num">{progress}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-surface overflow-hidden">
                      <div className="h-full bg-accent transition-all" style={{ width: `${progress}%` }} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center xl:justify-end gap-2">
                    <SecondaryButton
                      onClick={async () => {
                        const link = `${window.location.origin}/onboarding/upload?id=${encodeURIComponent(item.onboardingId || item.id)}`;
                        try { await navigator.clipboard.writeText(link); } catch {}
                        onTriggerToast?.(`Copied KYC upload link for ${item.name}: ${link}`);
                      }}
                      className="text-xs"
                    >
                      Copy Upload Link
                    </SecondaryButton>
                    <SecondaryButton onClick={() => setSelectedCandidate(item)} className="text-xs">
                      Verify Docs ({total})
                    </SecondaryButton>

                    {canRelease && item.isAppointmentReleased ? (
                      <>
                        <PrimaryButton onClick={() => setAppointmentCandidate(item)} className="text-xs bg-good">
                          View Letter
                        </PrimaryButton>
                        {item.isEmployeeCreated ? (
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-good font-semibold text-[11px]">
                            Onboarded ✓
                          </span>
                        ) : (
                          <PrimaryButton type="button" onClick={() => openActivateEmployee(item)} className="text-xs">
                            Activate Account
                          </PrimaryButton>
                        )}
                      </>
                    ) : (
                      <PrimaryButton
                        type="button"
                        onClick={() => handleReleaseAppointment(item)}
                        disabled={!canRelease}
                        className="text-xs"
                        style={{
                          opacity: canRelease ? 1 : 0.45,
                          cursor: canRelease ? 'pointer' : 'not-allowed',
                        }}
                      >
                        {canRelease ? 'Release Appointment' : 'Approve Docs First'}
                      </PrimaryButton>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* DOCUMENT VERIFICATION MODAL */}
      {selectedCandidate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          onClick={() => setSelectedCandidate(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-surface border border-line p-6 flex flex-col gap-5 text-ink text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between pb-3 border-b border-line">
              <div>
                <h2 className="font-bold text-base">Verify Submitted Documents — {selectedCandidate.name}</h2>
                <div className="text-[11px] text-muted mt-0.5">
                  {selectedCandidate.email || DEFAULT_EMAIL} · {selectedCandidate.phone || DEFAULT_PHONE}
                </div>
              </div>
              <button onClick={() => setSelectedCandidate(null)}>
                <Icon name="x" className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              {(selectedCandidate.documents || []).length === 0 ? (
                <div className="p-5 rounded-xl border border-dashed border-line bg-surface2/60 text-center text-muted text-xs space-y-1.5">
                  <div className="font-semibold text-ink">No Documents Uploaded Yet</div>
                  <div>
                    Only documents actually uploaded by the candidate are listed here. Use{' '}
                    <strong>Copy Upload Link</strong> so the candidate can upload Aadhaar, PAN, Education, or Bank documents.
                  </div>
                </div>
              ) : (
                (selectedCandidate.documents || []).map((doc, idx) => {
                  const isApproved = isDocApprovedStatus(doc.status);
                  return (
                    <div
                      key={doc.key || doc.id || idx}
                      className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                        isApproved ? 'bg-good/5 border-good/30' : 'bg-surface2'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-ink">{doc.label || doc.name || doc.fileName}</span>
                          {doc.isRealUpload && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-500 text-[10px] font-semibold">
                              Uploaded ✓
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-muted">
                          Uploaded File: {doc.fileName || 'document.pdf'}{doc.fileSize ? ` · ${doc.fileSize}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10.5px] font-semibold ${
                            isApproved ? 'bg-good/15 text-good' : 'bg-warn/15 text-warn'
                          }`}
                        >
                          {doc.status}
                        </span>
                        <button
                          type="button"
                          onClick={() => setViewingDoc({ ...doc, docIndex: idx })}
                          className="px-2.5 py-1 rounded bg-surface border border-line text-ink hover:bg-surface2 font-medium"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVerifyDocument(idx, 'Approved')}
                          className="px-2.5 py-1 rounded bg-good text-white font-medium"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVerifyDocument(idx, 'Rejected')}
                          className="px-2.5 py-1 rounded bg-bad text-white font-medium"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-line">
              <SecondaryButton onClick={() => setSelectedCandidate(null)}>Close</SecondaryButton>
            </div>
          </div>
        </div>
      )}

      {/* DOCUMENT VIEWER MODAL */}
      {viewingDoc && selectedCandidate && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setViewingDoc(null)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-surface border border-line p-6 flex flex-col gap-4 text-ink text-xs shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center pb-3 border-b border-line">
              <div>
                <h3 className="font-bold text-sm text-ink">{viewingDoc.label}</h3>
                <div className="text-[11px] text-muted">{viewingDoc.fileName}</div>
              </div>
              <button onClick={() => setViewingDoc(null)}>
                <Icon name="x" className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl border border-line bg-white text-gray-900 p-5 flex flex-col gap-3">
              <div className="flex justify-between items-center border-b border-gray-200 pb-2.5">
                <span className="font-bold text-xs uppercase tracking-wider text-gray-700">
                  {viewingDoc.docType || 'Onboarding Document'}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded bg-gray-100 text-gray-700 font-semibold">
                  {viewingDoc.status}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div>
                  <span className="text-gray-500">Candidate Name:</span>{' '}
                  <strong className="text-gray-900">{viewingDoc.holderName || selectedCandidate.name}</strong>
                </div>
                <div>
                  <span className="text-gray-500">Document No:</span>{' '}
                  <strong className="text-gray-900">{viewingDoc.docNumber || 'DOC-001'}</strong>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-gray-500">Issued By:</span>{' '}
                  <strong className="text-gray-900">{viewingDoc.issuedBy || 'Issuing Authority'}</strong>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-gray-500">Address:</span>{' '}
                  <span className="text-gray-800">
                    {selectedCandidate.address || DEFAULT_CANDIDATE_ADDRESS}
                  </span>
                </div>
              </div>

              <div className="mt-1 p-3 rounded-lg bg-gray-50 border border-dashed border-gray-300 text-gray-700 text-xs">
                {viewingDoc.fileDataBase64 || viewingDoc.fileDataUrl || viewingDoc.meta?.fileDataUrl || viewingDoc.meta?.pdfDataUrl
                  ? viewingDoc.summary || `Uploaded document (${viewingDoc.fileName}).`
                  : 'Placeholder entry only — candidate has not uploaded a real file yet. Use "Copy Upload Link" and send it to the candidate.'}
              </div>

              {(() => {
                const mime = viewingDoc.mimeType || (String(viewingDoc.fileName || '').toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
                const inlineUrl = viewingDoc.fileDataUrl || viewingDoc.meta?.fileDataUrl || viewingDoc.meta?.pdfDataUrl || '';
                const dataUrl = inlineUrl || (viewingDoc.fileDataBase64 ? `data:${mime};base64,${viewingDoc.fileDataBase64}` : '');
                if (!dataUrl) return null;
                const isImg = mime.startsWith('image/') || dataUrl.startsWith('data:image/');
                const isPdf = mime === 'application/pdf' || dataUrl.startsWith('data:application/pdf');
                return (
                  <div className="mt-2 flex flex-col gap-2">
                    {isImg && (
                      <img
                        src={dataUrl}
                        alt={viewingDoc.fileName || viewingDoc.label}
                        className="max-h-72 w-auto object-contain rounded-lg border border-gray-200 mx-auto"
                      />
                    )}
                    {isPdf && (
                      <iframe
                        src={dataUrl}
                        title={viewingDoc.fileName || viewingDoc.label}
                        className="w-full h-72 rounded-lg border border-gray-200"
                      />
                    )}
                    <div className="flex justify-end">
                      <a
                        href={dataUrl}
                        download={viewingDoc.fileName || `${viewingDoc.key || 'document'}.pdf`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-700 text-white font-semibold hover:brightness-110"
                      >
                        Download Uploaded File
                      </a>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-line">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleVerifyDocument(viewingDoc.docIndex, 'Approved')}
                  className="px-3 py-1.5 rounded bg-good text-white font-medium"
                >
                  Approve Document
                </button>
                <button
                  type="button"
                  onClick={() => handleVerifyDocument(viewingDoc.docIndex, 'Rejected')}
                  className="px-3 py-1.5 rounded bg-bad text-white font-medium"
                >
                  Reject Document
                </button>
              </div>
              <SecondaryButton onClick={() => setViewingDoc(null)}>Close</SecondaryButton>
            </div>
          </div>
        </div>
      )}

      {/* APPOINTMENT LETTER MODAL (3 PAGES) */}
      {cand && evaluateDocsState(cand.documents).isAllApproved && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md">
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-surface border border-line p-5 flex flex-col gap-4 text-ink text-xs">
            <div className="flex justify-between items-center pb-2.5 border-b border-line">
              <h3 className="font-bold text-sm">Official Appointment Letter Preview (3 Pages)</h3>
              <div className="flex gap-2">
                <PrimaryButton onClick={handleDownloadLetter} icon="download" disabled={isDownloading}>
                  {isDownloading ? 'Downloading PDF...' : 'Download PDF'}
                </PrimaryButton>
                <button onClick={() => setAppointmentCandidate(null)}>
                  <Icon name="x" className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div
              ref={letterRef}
              style={{
                backgroundColor: '#f1f5f9',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                fontFamily: 'Arial, sans-serif',
                fontSize: '12px',
                lineHeight: '1.5',
                color: '#111827',
              }}
            >
              {/* PAGE 1 OF 3 */}
              <div
                className="letter-page"
                style={{
                  backgroundColor: 'var(--card-bg, #ffffff)',
                  padding: '28px 34px',
                  boxSizing: 'border-box',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    borderBottom: '1.5px solid #111827',
                    paddingBottom: '10px',
                    marginBottom: '14px',
                  }}
                >
                  <CompanyLogoHeader />
                  <div style={{ textAlign: 'right', fontSize: '10.5px', color: '#4b5563', lineHeight: 1.4 }}>
                    <div style={{ fontWeight: '700', color: '#111827' }}>Page 1 of 3</div>
                    <div>H-05, G-Floor, Modern Profound Tech Park, White Field Rd</div>
                    <div>Kondapur, Gachibowli, Hyderabad, Telangana - 500084</div>
                    <div>+91 9493945440 | hr@technomold-careers.com</div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', fontSize: '11.5px' }}>
                  <div>
                    <strong>Ref No:</strong> TM/HR/APPT/2026/{cand.employeeId}
                  </div>
                  <div>
                    <strong>Date:</strong> {new Date().toLocaleDateString('en-GB')}
                  </div>
                </div>

                <div style={{ marginBottom: '12px', fontSize: '11.5px', lineHeight: 1.45 }}>
                  <strong>To,</strong>
                  <br />
                  <strong>{cand.name}</strong> (Employee ID: {cand.employeeId})
                  <br />
                  {cand.address || DEFAULT_CANDIDATE_ADDRESS}
                  <br />
                  {cand.phone || DEFAULT_PHONE} | {cand.email || DEFAULT_EMAIL}
                </div>

                <div style={{ fontWeight: 'bold', fontSize: '13px', marginBottom: '10px', color: '#111827' }}>
                  Subject: Letter of Appointment for the position of {cand.role}
                </div>

                <p style={{ margin: '0 0 8px 0' }}>
                  Dear <strong>{cand.name?.split(' ')[0]}</strong>,
                </p>

                <p style={{ margin: '0 0 12px 0', textAlign: 'justify' }}>
                  Following your interview rounds, offer acceptance, and successful verification of your submitted onboarding
                  documents, we are pleased to formally appoint you with <strong>TechnoMold IT Solutions PVT LTD</strong> as{' '}
                  <strong>{cand.role}</strong> in the <strong>{cand.dept}</strong> department, with effect from{' '}
                  <strong>{cand.joiningDate || 'Immediate'}</strong>. Your employment with the Company will be governed by
                  the terms, conditions, and policies set forth below.
                </p>

                <div style={{ marginBottom: '14px' }}>
                  <strong>1. Job Role, Reporting & Work Location</strong>
                  <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                    <li style={{ marginBottom: '4px' }}>
                      <strong>Designation:</strong> {cand.role}
                    </li>
                    <li style={{ marginBottom: '4px' }}>
                      <strong>Department:</strong> {cand.dept}
                    </li>
                    <li style={{ marginBottom: '4px' }}>
                      <strong>Work Location:</strong> {cand.workLocation || DEFAULT_LETTER_ADDRESS}
                    </li>
                    <li style={{ marginBottom: '4px' }}>
                      <strong>Standard Working Hours:</strong> 9:30 AM to 6:30 PM, Monday to Friday (subject to
                      project/operational requirements).
                    </li>
                    <li>
                      <strong>Transfer / Deputation:</strong> The Company reserves the right to transfer or depute you to any
                      office, client site, or project location in India as per business requirements.
                    </li>
                  </ul>
                </div>

                <div>
                  <strong>2. Compensation, Payroll & Statutory Deductions</strong>
                  <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                    <li style={{ marginBottom: '4px' }}>
                      <strong>Annual CTC:</strong> Your confirmed Cost to Company (CTC) will be{' '}
                      <strong>₹{cand.annualCTC}/-</strong> per annum.
                    </li>
                    <li style={{ marginBottom: '4px' }}>
                      <strong>Salary Disbursement:</strong> Remuneration will be credited monthly in arrears on or before
                      the 5th working day of the succeeding month, subject to applicable statutory deductions including
                      Income Tax (TDS), Provident Fund (PF), and other applicable taxes.
                    </li>
                    <li>
                      <strong>Expenses:</strong> Official travel or business expenses pre-approved in writing by management
                      will be reimbursed against valid bills as per company policy.
                    </li>
                  </ul>
                </div>
              </div>

              {/* PAGE 2 OF 3 */}
              <div
                className="letter-page"
                style={{
                  backgroundColor: 'var(--card-bg, #ffffff)',
                  padding: '28px 34px',
                  boxSizing: 'border-box',
                }}
              >
                <PageTopStrip
                  pageText="Page 2 of 3"
                  candidateName={cand.name}
                  employeeId={cand.employeeId}
                />

                <div style={{ marginBottom: '16px' }}>
                  <strong>3. Probation Period & Confirmation</strong>
                  <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                    <li style={{ marginBottom: '4px' }}>
                      You will serve an initial probation period of <strong>six (6) months</strong> from your date of
                      joining.
                    </li>
                    <li style={{ marginBottom: '4px' }}>
                      Your performance, technical delivery, attendance, and adherence to company values will be reviewed
                      during this period.
                    </li>
                    <li>
                      The Company may extend the probation period if required and will issue written confirmation upon
                      satisfactory completion.
                    </li>
                  </ul>
                </div>

                <div style={{ marginBottom: '16px' }}>
                  <strong>4. Leave & Attendance Policy</strong>
                  <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                    <li style={{ marginBottom: '4px' }}>
                      During probation, you will be eligible for <strong>1 Casual Leave</strong> per completed month of
                      service.
                    </li>
                    <li style={{ marginBottom: '4px' }}>
                      Upon confirmation, leave entitlements will follow the prevailing HR Leave Policy, including Casual
                      Leave, Sick Leave, Earned/Paid Leave, and notified company holidays.
                    </li>
                    <li>
                      Unplanned absence without prior intimation or valid approval may lead to loss of pay and
                      disciplinary action.
                    </li>
                  </ul>
                </div>

                <div style={{ marginBottom: '16px' }}>
                  <strong>5. Notice Period & Termination</strong>
                  <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                    <li style={{ marginBottom: '4px' }}>
                      <strong>During Probation:</strong> Either you or the Company may terminate employment by giving{' '}
                      <strong>15 days'</strong> prior written notice or salary in lieu thereof.
                    </li>
                    <li style={{ marginBottom: '4px' }}>
                      <strong>Post Confirmation:</strong> Either party must give <strong>60 days' (2 months')</strong>{' '}
                      prior written notice (or notice pay at the Company's discretion) upon resignation or termination.
                    </li>
                    <li>
                      <strong>Summary Termination:</strong> Employment may be terminated immediately without notice or
                      severance in cases of fraud, breach of confidentiality, data misuse, gross misconduct, or
                      adverse findings in background verification.
                    </li>
                  </ul>
                </div>

                <div>
                  <strong>6. Confidentiality & Non-Disclosure</strong>
                  <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                    <li style={{ marginBottom: '4px' }}>
                      During and after your employment, you must keep strictly confidential all non-public information
                      relating to TechnoMold IT Solutions PVT LTD, its clients, business plans, pricing, architecture,
                      credentials, and internal processes.
                    </li>
                    <li>
                      Confidential information must not be shared with unauthorized persons, external AI tools, or personal
                      storage without explicit written approval.
                    </li>
                  </ul>
                </div>
              </div>

              {/* PAGE 3 OF 3 */}
              <div
                className="letter-page"
                style={{
                  backgroundColor: 'var(--card-bg, #ffffff)',
                  padding: '28px 34px',
                  boxSizing: 'border-box',
                }}
              >
                <PageTopStrip
                  pageText="Page 3 of 3"
                  candidateName={cand.name}
                  employeeId={cand.employeeId}
                />

                <div style={{ marginBottom: '16px' }}>
                  <strong>7. Intellectual Property (IP) Rights</strong>
                  <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                    <li style={{ marginBottom: '4px' }}>
                      All software code, designs, documentation, inventions, processes, and work products created or
                      contributed to by you during employment—whether during office hours or using Company resources—shall
                      remain the sole and exclusive property of <strong>TechnoMold IT Solutions PVT LTD</strong>.
                    </li>
                    <li>
                      You agree to execute any necessary assignment documents to perfect the Company's ownership rights.
                    </li>
                  </ul>
                </div>

                <div style={{ marginBottom: '16px' }}>
                  <strong>8. Code of Conduct, Information Security & Background Verification</strong>
                  <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                    <li style={{ marginBottom: '4px' }}>
                      You must comply with the Company's Code of Conduct, IT acceptable use policy, data privacy rules,
                      and workplace respect/anti-harassment standards at all times.
                    </li>
                    <li style={{ marginBottom: '4px' }}>
                      This appointment remains subject to satisfactory completion and clearance of background and
                      reference verification. Any false information or suppression of facts may result in immediate
                      termination.
                    </li>
                    <li>
                      Upon exit, you must return all Company assets, laptops, ID cards, access credentials, and documents
                      prior to full-and-final settlement.
                    </li>
                  </ul>
                </div>

                <div style={{ marginBottom: '22px' }}>
                  <strong>9. Governing Law & Jurisdiction</strong>
                  <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                    <li>
                      This Appointment Letter shall be governed by the laws of India, and any disputes arising hereunder
                      shall be subject to the jurisdiction of the courts in <strong>Hyderabad, Telangana</strong>.
                    </li>
                  </ul>
                </div>

                <div style={{ marginBottom: '24px' }}>
                  <p style={{ margin: '0 0 4px 0' }}>Sincerely,</p>
                  <p style={{ margin: '0 0 26px 0' }}>
                    <strong>For TechnoMold IT Solutions PVT LTD</strong>
                  </p>
                  <p style={{ margin: 0, fontStyle: 'italic', color: '#374151', fontSize: '11.5px' }}>
                    (Authorized Signatory)
                  </p>
                  <p style={{ margin: '2px 0 0 0', fontWeight: 'bold', fontSize: '13px' }}>
                    R . Vinay
                  </p>
                  <p style={{ margin: 0, color: '#4b5563', fontSize: '11.5px' }}>HR Manager</p>
                </div>

                <div
                  style={{
                    border: '1px solid #d1d5db',
                    borderRadius: '6px',
                    padding: '16px 18px',
                    backgroundColor: '#f9fafb',
                  }}
                >
                  <h4 style={{ margin: '0 0 6px 0', fontSize: '12.5px', color: '#111827' }}>
                    Candidate Acceptance & Declaration
                  </h4>
                  <p style={{ margin: '0 0 16px 0', textAlign: 'justify', fontSize: '11.5px' }}>
                    I, <strong>{cand.name}</strong>, have read, understood, and accept all the terms and conditions set
                    forth in this Appointment Letter and agree to abide by the policies of TechnoMold IT Solutions PVT
                    LTD.
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '20px', fontSize: '11.5px' }}>
                    <div>
                      <strong>Signature:</strong> ___________________________
                    </div>
                    <div>
                      <strong>Date:</strong> ___________________________
                    </div>
                  </div>
                  <div style={{ marginTop: '10px', fontSize: '11px', color: '#4b5563' }}>
                    <strong>Candidate Name:</strong> {cand.name}  |  <strong>Employee ID:</strong>{' '}
                    {cand.employeeId}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {activatingCand && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md" onClick={() => setActivatingCand(null)}>
          <div className="w-full max-w-md rounded-2xl bg-surface border border-line p-5 text-ink text-xs space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center pb-2 border-b border-line">
              <h3 className="font-bold text-sm">Activate Employee — {activatingCand.name}</h3>
              <button type="button" onClick={() => setActivatingCand(null)} className="text-muted hover:text-ink font-bold text-base cursor-pointer">×</button>
            </div>
            <form onSubmit={handleActivateOnboarded} className="space-y-3">
              <div>
                <label className="block font-semibold text-muted mb-1">Employee ID *</label>
                <input type="text" required value={activateForm.id} onChange={(e) => setActivateForm({ ...activateForm, id: e.target.value })} className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-ink" />
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">Work / Login Email *</label>
                <input type="email" required value={activateForm.workEmail} onChange={(e) => setActivateForm({ ...activateForm, workEmail: e.target.value })} className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-ink" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-muted mb-1">Department</label>
                  <input type="text" required value={activateForm.department} onChange={(e) => setActivateForm({ ...activateForm, department: e.target.value })} className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-ink" />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Designation</label>
                  <input type="text" required value={activateForm.designation} onChange={(e) => setActivateForm({ ...activateForm, designation: e.target.value })} className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-ink" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">Initial Login Password *</label>
                <input type="text" required value={activateForm.password} onChange={(e) => setActivateForm({ ...activateForm, password: e.target.value })} className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-ink" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-line">
                <SecondaryButton type="button" onClick={() => setActivatingCand(null)}>Cancel</SecondaryButton>
                <PrimaryButton type="submit" disabled={isActivating}>{isActivating ? 'Activating...' : 'Create Employee & Account'}</PrimaryButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default OnboardingView;