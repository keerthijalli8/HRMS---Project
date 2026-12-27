import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../Icon.jsx';
import {
  verifyCandidateDocument,
  reuploadCandidateDocument,
  getCandidateDocViewUrl,
  getCandidateDocDownloadUrl,
  downloadCandidateDocumentFile
} from '../../services/documentService.js';

export const CandidateVerificationModal = ({
  candidate,
  isOpen,
  onClose,
  currentUser,
  onStatusUpdated,
  onViewDocument,
  onTriggerToast
}) => {
  const [localCandidate, setLocalCandidate] = useState(candidate);
  const [rejectingDoc, setRejectingDoc] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectionError, setRejectionError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  
  // Undo state for approval action (5-second window)
  const [undoToastInfo, setUndoToastInfo] = useState(null); // { docKey, timerId }

  useEffect(() => {
    setLocalCandidate(candidate);
  }, [candidate]);

  if (!isOpen || !localCandidate) return null;

  const role = (currentUser?.systemRole || currentUser?.role || 'hr').toLowerCase();
  const isHR = !currentUser || role.includes('hr') || role.includes('admin') || role.includes('lead') || role.includes('manager');

  const candId = localCandidate.id || localCandidate.employeeId;
  const documents = localCandidate.onboarding?.documents || [];
  
  const pendingOrRejectedDocs = documents.filter(d => (d.status || '').toLowerCase() !== 'approved');

  const requiredDocs = documents.filter(d => d.required);
  const approvedCount = requiredDocs.filter(d => (d.status || '').toLowerCase() === 'approved').length;
  const rejectedCount = requiredDocs.filter(d => (d.status || '').toLowerCase() === 'rejected').length;
  const pendingCount = requiredDocs.filter(d => {
    const s = (d.status || '').toLowerCase();
    return s !== 'approved' && s !== 'rejected';
  }).length;

  const archiveToRepository = (doc) => {
    try {
      const repoKey = "hrms_document_repository";
      const existing = JSON.parse(localStorage.getItem(repoKey) || "[]");
      const docEntryId = `repo-${candId}-${doc.key}`;
      
      const newRepoItem = {
        id: docEntryId,
        name: `${localCandidate.name} - ${doc.label}`,
        title: doc.label,
        fileName: doc.fileName || `${localCandidate.name}_${doc.label}.pdf`,
        fileType: "PDF",
        category: doc.category || "Onboarding & KYC",
        uploaderName: localCandidate.name,
        uploaderId: candId,
        department: localCandidate.dept || localCandidate.department || "Engineering",
        status: "Approved",
        verifiedBy: currentUser?.name || "HR Manager",
        verifiedAt: new Date().toISOString(),
        formattedSize: doc.formattedSize || "450 KB",
        formattedDate: new Date().toLocaleDateString("en-IN", { day: '2-digit', month: 'short', year: 'numeric' }),
        viewUrl: getCandidateDocViewUrl(candId, doc.key),
        downloadUrl: getCandidateDocDownloadUrl(candId, doc.key)
      };

      const filtered = existing.filter(item => item.id !== docEntryId);
      localStorage.setItem(repoKey, JSON.stringify([newRepoItem, ...filtered]));
      window.dispatchEvent(new CustomEvent("hrms-documents-updated"));
    } catch (e) {
      console.warn("Repository sync error:", e);
    }
  };

  const removeFromRepository = (docKey) => {
    try {
      const repoKey = "hrms_document_repository";
      const existing = JSON.parse(localStorage.getItem(repoKey) || "[]");
      const docEntryId = `repo-${candId}-${docKey}`;
      const filtered = existing.filter(item => item.id !== docEntryId);
      localStorage.setItem(repoKey, JSON.stringify(filtered));
      window.dispatchEvent(new CustomEvent("hrms-documents-updated"));
    } catch (e) {
      console.warn("Repository remove error:", e);
    }
  };

  const broadcastCandidateUpdate = (updatedCand) => {
    if (!updatedCand) return;
    try {
      const stored = localStorage.getItem("hrms_registered_users");
      let list = stored ? JSON.parse(stored) : [];
      if (Array.isArray(list)) {
        const targetId = updatedCand.id || updatedCand.employeeId;
        const idx = list.findIndex(u => u.id === targetId || u.employeeId === targetId);
        if (idx !== -1) {
          list[idx] = {
            ...list[idx],
            ...updatedCand,
            documents: (updatedCand.onboarding?.documents || []).map(d => ({
              key: d.key,
              label: d.label,
              status: (d.status || '').toLowerCase() === 'approved' ? 'verified' : (d.status || '').toLowerCase(),
              fileName: d.fileName,
              size: d.size,
              rejectReason: d.rejectReason || ''
            }))
          };
          localStorage.setItem("hrms_registered_users", JSON.stringify(list));
        }
      }
      window.dispatchEvent(new CustomEvent("hrms-users-updated"));
    } catch (e) {
      console.warn("Could not sync localStorage hrms_registered_users:", e);
    }
  };

  const applyLocalFallbackUpdate = (docKey, newStatus, reason = '') => {
    const updatedDocs = documents.map(d => {
      if (d.key === docKey) {
        return {
          ...d,
          status: newStatus,
          rejectReason: reason,
          verifiedBy: currentUser?.name || 'HR Manager'
        };
      }
      return d;
    });

    const allReqApproved = updatedDocs.filter(d => d.required).every(d => (d.status || '').toLowerCase() === 'approved');
    const anyRejected = updatedDocs.some(d => (d.status || '').toLowerCase() === 'rejected');

    const nextAccessStatus = anyRejected
      ? 'docs_rejected'
      : allReqApproved
      ? 'docs_approved'
      : 'docs_review';

    const newHistoryEntry = {
      action: newStatus === 'Approved' ? `Approved ${docKey}` : `Rejected ${docKey}`,
      detail: reason || 'Verified by HR & Archived to Repository',
      by: currentUser?.name || 'HR Manager',
      role: currentUser?.systemRole || 'HR',
      at: new Date().toISOString()
    };

    return {
      ...localCandidate,
      accessStatus: nextAccessStatus,
      onboarding: {
        ...(localCandidate.onboarding || {}),
        documents: updatedDocs,
        history: [newHistoryEntry, ...(localCandidate.onboarding?.history || [])]
      }
    };
  };

  // Handle Undo Approval within 5 seconds
  const handleUndoApprove = (docKey) => {
    if (undoToastInfo && undoToastInfo.timerId) {
      clearTimeout(undoToastInfo.timerId);
    }

    const updatedDocs = documents.map(d => {
      if (d.key === docKey) {
        return { ...d, status: 'Pending', rejectReason: '' };
      }
      return d;
    });

    const revertedCand = {
      ...localCandidate,
      accessStatus: 'docs_review',
      onboarding: {
        ...(localCandidate.onboarding || {}),
        documents: updatedDocs
      }
    };

    removeFromRepository(docKey);
    setLocalCandidate(revertedCand);
    broadcastCandidateUpdate(revertedCand);
    onStatusUpdated?.(revertedCand);
    setUndoToastInfo(null);
    onTriggerToast?.("Approval undone successfully.");
  };

  const handleApprove = async (doc) => {
    if (!isHR) {
      onTriggerToast?.('Only HR or Admin users have permission to verify documents.');
      return;
    }

    // Clear any existing active undo timer
    if (undoToastInfo && undoToastInfo.timerId) {
      clearTimeout(undoToastInfo.timerId);
    }

    try {
      setIsSubmitting(true);
      let updatedCand = null;

      try {
        const res = await verifyCandidateDocument({
          candidateId: candId,
          docKey: doc.key,
          action: 'approve',
          reason: '',
          currentUser
        });
        updatedCand = res?.data || res?.candidate;
      } catch (serviceErr) {
        updatedCand = applyLocalFallbackUpdate(doc.key, 'Approved');
      }

      if (!updatedCand) {
        updatedCand = applyLocalFallbackUpdate(doc.key, 'Approved');
      }

      archiveToRepository(doc);

      setLocalCandidate(updatedCand);
      broadcastCandidateUpdate(updatedCand);
      onStatusUpdated?.(updatedCand);

      // Start 5-second Undo Timer
      const timerId = setTimeout(() => {
        setUndoToastInfo(null);
      }, 5000);

      setUndoToastInfo({
        docKey: doc.key,
        docLabel: doc.label,
        timerId
      });

      const remainingPending = (updatedCand.onboarding?.documents || []).filter(
        d => (d.status || '').toLowerCase() !== 'approved'
      );
      if (remainingPending.length === 0) {
        setTimeout(() => {
          onClose?.();
        }, 5000); // Close after undo window expires if all approved
      }
    } catch (err) {
      onTriggerToast?.(err?.message || 'Failed to approve document');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenRejectDialog = (doc) => {
    if (!isHR) {
      onTriggerToast?.('Only HR or Admin users have permission to verify documents.');
      return;
    }
    setRejectingDoc(doc);
    setRejectionReason(doc.rejectReason || '');
    setRejectionError('');
  };

  const handleConfirmReject = async () => {
    if (!rejectingDoc) return;

    if (!rejectionReason || !rejectionReason.trim()) {
      setRejectionError('Rejection reason is mandatory. Please provide a clear explanation for the candidate.');
      return;
    }

    const cleanReason = rejectionReason.trim();

    try {
      setIsSubmitting(true);
      let updatedCand = null;

      try {
        const res = await verifyCandidateDocument({
          candidateId: candId,
          docKey: rejectingDoc.key,
          action: 'reject',
          reason: cleanReason,
          currentUser
        });
        updatedCand = res?.data || res?.candidate;
        onTriggerToast?.(res?.message || `"${rejectingDoc.label}" was marked as rejected.`);
      } catch (serviceErr) {
        updatedCand = applyLocalFallbackUpdate(rejectingDoc.key, 'Rejected', cleanReason);
        onTriggerToast?.(`"${rejectingDoc.label}" was marked as rejected.`);
      }

      if (!updatedCand) {
        updatedCand = applyLocalFallbackUpdate(rejectingDoc.key, 'Rejected', cleanReason);
      }

      setLocalCandidate(updatedCand);
      setRejectingDoc(null);
      setRejectionReason('');
      setRejectionError('');
      broadcastCandidateUpdate(updatedCand);
      onStatusUpdated?.(updatedCand);
    } catch (err) {
      onTriggerToast?.(err?.message || 'Failed to reject document');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSimulateReupload = async (doc) => {
    try {
      setIsSubmitting(true);
      const nextVer = (doc.version || 1) + 1;
      const cleanLabel = doc.label.replace(/\s+/g, '_');
      const newFileName = `${localCandidate.name.split(' ')[0]}_${cleanLabel}_v${nextVer}.pdf`;

      let updatedCand = null;
      try {
        const res = await reuploadCandidateDocument({
          candidateId: candId,
          docKey: doc.key,
          fileName: newFileName
        });
        updatedCand = res?.data || res?.candidate;
        onTriggerToast?.(res?.message || `Corrected version uploaded for "${doc.label}".`);
      } catch (serviceErr) {
        const updatedDocs = documents.map(d =>
          d.key === doc.key
            ? { ...d, status: 'Pending', fileName: newFileName, version: nextVer, rejectReason: '' }
            : d
        );
        updatedCand = {
          ...localCandidate,
          accessStatus: 'docs_review',
          onboarding: { ...(localCandidate.onboarding || {}), documents: updatedDocs }
        };
        onTriggerToast?.(`Corrected version uploaded for "${doc.label}".`);
      }

      if (updatedCand) {
        setLocalCandidate(updatedCand);
        broadcastCandidateUpdate(updatedCand);
        onStatusUpdated?.(updatedCand);
      }
    } catch (err) {
      onTriggerToast?.(err?.message || 'Failed to re-upload document');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderCandidateStatusBadge = (status) => {
    const s = (status || '').toLowerCase();
    if (s === 'docs_approved') {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-good/15 text-good border border-good/30">
          <Icon name="check-circle" className="w-3.5 h-3.5" />
          <span>docs_approved (All Verified)</span>
        </span>
      );
    }
    if (s === 'docs_rejected') {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-bad/15 text-bad border border-bad/30">
          <Icon name="alert-triangle" className="w-3.5 h-3.5" />
          <span>docs_rejected (Correction Required)</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-warn/15 text-warn border border-warn/30">
        <Icon name="clock" className="w-3.5 h-3.5" />
        <span>docs_review (In Review)</span>
      </span>
    );
  };

  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="glass-card !p-0 w-full max-w-6xl max-h-[94vh] flex flex-col border border-line shadow-2xl relative animate-in fade-in zoom-in-95 duration-150 text-left overflow-hidden bg-surface">
        
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-line flex items-center justify-between bg-surface shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-accent/15 border border-accent/30 text-accent flex items-center justify-center shrink-0">
              <Icon name="user-check" className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="font-display font-bold text-ink text-base sm:text-lg">
                  Candidate Document Verification: {localCandidate.name}
                </h3>
                {renderCandidateStatusBadge(localCandidate.accessStatus)}
              </div>
              <div className="text-xs text-muted mt-0.5 flex items-center gap-3 flex-wrap">
                <span>Candidate ID: <strong className="text-accent font-data">{candId}</strong></span>
                <span>Role: <strong className="text-ink">{localCandidate.role || localCandidate.designation}</strong></span>
                <span>Dept: <strong className="text-ink">{localCandidate.dept || localCandidate.department}</strong></span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink transition shrink-0 cursor-pointer"
          >
            <Icon name="x" className="w-4 h-4" />
          </button>
        </div>

        {/* Verification Summary Tracker Banner */}
        <div className="px-5 py-3 border-b border-line bg-surface2/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="text-muted font-medium">Verification Summary:</span>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-good bg-good/10 px-2.5 py-0.5 rounded-lg border border-good/20">
                <Icon name="check-circle" className="w-3.5 h-3.5" />
                <span>{approvedCount} Approved (In Repository)</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-warn bg-warn/10 px-2.5 py-0.5 rounded-lg border border-warn/20">
                <Icon name="clock" className="w-3.5 h-3.5" />
                <span>{pendingCount} Pending</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-bad bg-bad/10 px-2.5 py-0.5 rounded-lg border border-bad/20">
                <Icon name="alert-circle" className="w-3.5 h-3.5" />
                <span>{rejectedCount} Rejected</span>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowHistory(!showHistory)}
            className="text-[11px] text-accent hover:underline flex items-center gap-1 font-semibold cursor-pointer"
          >
            <Icon name="history" className="w-3.5 h-3.5" />
            <span>{showHistory ? 'Hide Audit Trail' : 'View Audit Trail'}</span>
          </button>
        </div>

        {/* Verification History Section */}
        {showHistory && (
          <div className="p-4 border-b border-line bg-surface/80 max-h-48 overflow-y-auto shrink-0">
            <h4 className="font-semibold text-xs text-ink mb-2">Immutable Verification Audit Trail</h4>
            {localCandidate.onboarding?.history?.length > 0 ? (
              <div className="divide-y divide-line/40 text-[11px]">
                {localCandidate.onboarding.history.map((h, idx) => (
                  <div key={idx} className="py-1.5 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-ink">{h.action}</span>
                      {h.detail && <span className="text-muted ml-1.5">— {h.detail}</span>}
                    </div>
                    <div className="text-right whitespace-nowrap text-muted font-data text-[10.5px] shrink-0">
                      <span>{h.by} • {new Date(h.at).toLocaleDateString("en-IN", { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-muted text-xs">No verification history recorded yet.</p>
            )}
          </div>
        )}

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-4 relative">
          
          {/* 5-SECOND UNDO TOAST BANNER */}
          {undoToastInfo && (
            <div className="p-3 rounded-xl bg-surface2 border border-accent/40 shadow-lg flex items-center justify-between gap-3 text-xs animate-in slide-in-from-top-2">
              <div className="flex items-center gap-2">
                <Icon name="check-circle" className="w-4 h-4 text-good shrink-0" />
                <span>
                  <strong>"{undoToastInfo.docLabel}"</strong> approved and archived to Document Repository.
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleUndoApprove(undoToastInfo.docKey)}
                className="px-3 py-1 rounded-lg bg-accent text-on-accent font-bold text-xs hover:opacity-95 transition cursor-pointer shadow-sm"
              >
                Undo (5s)
              </button>
            </div>
          )}

          <div className="glass-card !p-0 border border-line rounded-xl overflow-hidden flex flex-col">
            <div className="w-full overflow-x-auto pb-2" style={{ minHeight: '220px' }}>
              <table className="w-full min-w-[940px] text-left text-xs divide-y divide-line">
                <thead className="bg-surface2/80 border-b border-line text-muted uppercase text-[10.5px] font-semibold sticky top-0 z-10">
                  <tr>
                    <th className="py-3 px-4 w-[220px]">Document & Type</th>
                    <th className="py-3 px-4 w-[260px]">File Details & Version</th>
                    <th className="py-3 px-4 w-[120px]">Uploaded Date</th>
                    <th className="py-3 px-4 w-[140px]">Status</th>
                    <th className="py-3 px-4 w-[280px] text-right pr-6">Manual Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dashed divide-line bg-surface">
                  {pendingOrRejectedDocs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-good font-semibold">
                        All documents for {localCandidate.name} have been approved and archived to the Document Repository!
                      </td>
                    </tr>
                  ) : (
                    pendingOrRejectedDocs.map((doc) => {
                      const docStatus = (doc.status || 'Pending').toLowerCase();
                      const isRejected = docStatus === 'rejected';
                      const docVersion = doc.version || 1;

                      return (
                        <tr key={doc.key} className="hover:bg-surface2/40 transition">
                          <td className="py-3.5 px-4 align-top">
                            <div className="flex items-start gap-2.5">
                              <div className="w-8 h-8 rounded-lg bg-surface2 border border-line flex items-center justify-center text-accent shrink-0 mt-0.5">
                                <Icon name="file-text" className="w-4 h-4" />
                              </div>
                              <div>
                                <div className="font-semibold text-ink flex items-center gap-1.5 flex-wrap">
                                  <span>{doc.label}</span>
                                  {doc.required && (
                                    <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-accent2/20 text-accent2 border border-accent2/40">
                                      Mandatory
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-muted mt-0.5">
                                  {doc.category || 'Official Proof'}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 align-top">
                            <div className="font-data text-ink text-[11.5px] flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-surface2 border border-line text-accent font-bold">
                                PDF
                              </span>
                              <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-accent/15 border border-accent/30 text-accent font-bold">
                                v{docVersion}
                              </span>
                              <span className="truncate max-w-[200px]" title={doc.fileName}>
                                {doc.fileName || 'Pending upload'}
                              </span>
                            </div>
                            <div className="text-[10.5px] text-muted font-data mt-0.5">
                              Size: {doc.formattedSize || '450 KB'}
                            </div>

                            {isRejected && doc.rejectReason && (
                              <div className="mt-2 p-2.5 rounded-lg bg-bad/15 border border-bad/30 text-[11px] text-bad flex items-start gap-2">
                                <Icon name="alert-circle" className="w-4 h-4 shrink-0 mt-0.5 text-bad" />
                                <div className="min-w-0">
                                  <span className="font-bold uppercase tracking-wider text-[10px] block text-bad">
                                    Rejection Reason:
                                  </span>
                                  <span className="text-ink font-medium">{doc.rejectReason}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleSimulateReupload(doc)}
                                    disabled={isSubmitting}
                                    className="mt-2 px-2.5 py-1 rounded bg-bad text-white text-[10.5px] font-semibold transition flex items-center gap-1 cursor-pointer"
                                  >
                                    <Icon name="upload" className="w-3 h-3" />
                                    <span>Simulate Candidate Correction Upload (v{docVersion + 1})</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-4 font-data text-muted whitespace-nowrap align-top">
                            {doc.formattedDate || '13 Nov 2026'}
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap align-top">
                            {isRejected ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-bad/15 text-bad border border-bad/30">
                                <Icon name="x" className="w-3 h-3" />
                                <span>Rejected</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-warn/15 text-warn border border-warn/30">
                                <Icon name="clock" className="w-3 h-3" />
                                <span>Pending Review</span>
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-4 text-right whitespace-nowrap align-top pr-6">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onViewDocument && onViewDocument({
                                    id: `cand-${candId}-${doc.key}`,
                                    candidateId: candId,
                                    key: doc.key,
                                    name: `${localCandidate.name} - ${doc.label}`,
                                    fileName: doc.fileName,
                                    fileType: 'PDF',
                                    category: doc.category || 'Onboarding Document',
                                    uploaderName: localCandidate.name,
                                    uploaderId: candId,
                                    formattedSize: doc.formattedSize || '450 KB',
                                    formattedDate: doc.formattedDate || '13 Nov 2026',
                                    viewUrl: getCandidateDocViewUrl(candId, doc.key),
                                    downloadUrl: getCandidateDocDownloadUrl(candId, doc.key)
                                  });
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-accent hover:border-accent font-semibold text-[11px] transition flex items-center gap-1 cursor-pointer"
                              >
                                <Icon name="eye" className="w-3.5 h-3.5" />
                                <span>View</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  downloadCandidateDocumentFile(
                                    candId,
                                    doc.key,
                                    doc.fileName || `${localCandidate.name}_${doc.label}.pdf`
                                  ).catch((err) => {
                                    onTriggerToast?.(err?.message || 'Unable to download candidate document.');
                                  });
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-ink hover:text-accent hover:border-accent font-semibold text-[11px] transition flex items-center gap-1 cursor-pointer"
                              >
                                <Icon name="download" className="w-3.5 h-3.5" />
                                <span>Download</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleApprove(doc)}
                                disabled={isSubmitting}
                                className="px-3 py-1.5 rounded-lg bg-good text-white hover:brightness-110 active:scale-[0.98] font-semibold text-[11px] transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                              >
                                <Icon name="check" className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleOpenRejectDialog(doc)}
                                disabled={isSubmitting}
                                className={`px-3 py-1.5 rounded-lg font-semibold text-[11px] transition flex items-center gap-1.5 shadow-sm cursor-pointer ${
                                  isRejected
                                    ? 'bg-bad/20 text-bad border border-bad/40'
                                    : 'bg-bad text-white hover:brightness-110 active:scale-[0.98]'
                                }`}
                              >
                                <Icon name="x" className="w-3.5 h-3.5" />
                                <span>{isRejected ? 'Rejected' : 'Reject'}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-line flex items-center justify-between bg-surface shrink-0">
          <div className="text-[11px] text-muted">
            Approved documents are immediately moved to the Document Repository.
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-surface2 border border-line text-xs font-semibold text-ink hover:border-accent transition cursor-pointer"
          >
            Close Window
          </button>
        </div>
      </div>

      {/* REJECT DOCUMENT POPUP */}
      {rejectingDoc && (
        <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card !p-5 max-w-lg w-full border border-bad/50 shadow-2xl relative animate-in fade-in zoom-in-95 text-left bg-surface">
            <div className="flex items-center gap-3 text-bad mb-3">
              <div className="w-10 h-10 rounded-xl bg-bad/15 border border-bad/30 flex items-center justify-center shrink-0">
                <Icon name="alert-triangle" className="w-5 h-5 text-bad" />
              </div>
              <div>
                <h3 className="font-display font-bold text-ink text-base">Reject Document</h3>
                <p className="text-xs text-muted">Mandatory audit verification & candidate notification</p>
              </div>
            </div>

            <div className="mb-3">
              <label className="block text-[11px] font-semibold text-ink mb-1">
                Rejection Reason <span className="text-bad font-bold">*</span>
              </label>
              <textarea
                rows={4}
                value={rejectionReason}
                onChange={(e) => {
                  setRejectionReason(e.target.value);
                  if (rejectionError) setRejectionError('');
                }}
                placeholder="Enter the reason for rejecting this document..."
                className={`w-full p-3 rounded-xl bg-surface2 border text-xs text-ink placeholder:text-muted focus:outline-none transition ${
                  rejectionError ? 'border-bad ring-1 ring-bad/50' : 'border-line focus:border-bad'
                }`}
                autoFocus
              />
              {rejectionError && (
                <div className="mt-1.5 text-xs text-bad flex items-center gap-1 font-semibold">
                  <Icon name="alert-circle" className="w-3.5 h-3.5 shrink-0" />
                  <span>{rejectionError}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => {
                  setRejectingDoc(null);
                  setRejectionReason('');
                  setRejectionError('');
                }}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl bg-surface2 border border-line text-xs font-semibold text-muted hover:text-ink transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                disabled={isSubmitting}
                className="px-5 py-2 rounded-xl bg-bad hover:bg-bad/90 text-white font-semibold text-xs transition flex items-center gap-1.5 shadow-lg cursor-pointer"
              >
                <Icon name="x" className="w-3.5 h-3.5" />
                <span>Confirm Rejection</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
};