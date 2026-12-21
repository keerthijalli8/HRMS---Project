import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, API_BASE, hasBackendSession } from '../../../api/index.js';
import { buildHeaders } from '../../../api/client.js';
import { Icon } from './Icon.jsx';
import { openLinkedInJobShare, shareCareerLink } from '../../../utils/careersShare.js';
import { logEvent } from '../services/auditService.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import { syncEmployeesFromApi, generateNextEmployeeId } from '../services/employeeStore.js';
import {
  calculateSalaryBreakup,
  buildOfferPDF,
  buildOfferPdfBase64,
  buildOfferMailtoUrl,
  downloadOfferLetter,
  offerFileName,
  fmtNum,
  fmtDate,
} from '../utils/offerletter.js';

const INITIAL_JOBS = [
  { id: "JOB-101", title: "Senior React Developer", dept: "Engineering", type: "Full-Time", location: "Hyderabad / Remote", openings: 3, status: "Active" },
  { id: "JOB-102", title: "UI/UX Designer", dept: "Product & Design", type: "Full-Time", location: "Bengaluru", openings: 2, status: "Active" },
  { id: "JOB-103", title: "HR Operations Associate", dept: "HR & Operations", type: "Full-Time", location: "Hyderabad", openings: 1, status: "Active" }
];

const INITIAL_CANDIDATES = [
  { id: "CAND-01", name: "Rahul Deshmukh", role: "Senior React Developer", email: "rahul@example.com", stage: "Interview", rating: "4.8/5", expectedCtc: "" },
  { id: "CAND-02", name: "Neha Kulkarni", role: "UI/UX Designer", email: "neha@example.com", stage: "Hired", rating: "4.9/5", expectedCtc: "" },
  { id: "CAND-03", name: "Vikram Malhotra", role: "HR Operations Associate", email: "vikram@example.com", stage: "Applied", rating: "4.2/5", expectedCtc: "" }
];

const INITIAL_OFFERS = [
  { id: "OFF-2026-001", candidateName: "Kiran Kumar", email: "kiran.kumar@example.com", position: "React Developer", department: "Engineering", salary: "1200000", joiningDate: "2026-12-01", status: "Sent" },
  { id: "OFF-2026-002", candidateName: "Divya Sree", email: "divya.sree@example.com", position: "UI/UX Designer", department: "Product & Design", salary: "950000", joiningDate: "2026-12-10", status: "Accepted" }
];

const STAGES = ["Applied", "Screening", "Shortlisted", "Interview", "Selected", "Offer", "Offer Generated", "Offer Sent", "Offer Accepted", "Offer Declined", "Offer Expired", "Hired", "Rejected"];
const ADD_STAGES = ["Applied", "Screening", "Shortlisted", "Interview", "Selected", "Offer", "Hired"];
const OFFER_STATUSES = ["Generated", "Sent", "Accepted", "Declined", "Expired"];
const DEPARTMENTS = ["Engineering", "Product & Design", "HR & Operations", "Sales & Marketing"];

const STAGE_NEXT_STEP = {
  Applied: "Screening",
  Screening: "Shortlisted",
  Shortlisted: "Interview",
  Interview: "Selected",
  Selected: "Offer",
  "Offer Accepted": "Hired",
};

const PIPELINE_COLUMNS = [
  { key: "Applied", label: "Applied", stages: ["Applied"] },
  { key: "Screening", label: "Screening", stages: ["Screening"] },
  { key: "Shortlisted", label: "Shortlisted", stages: ["Shortlisted"] },
  { key: "Interview", label: "Interview", stages: ["Interview"] },
  { key: "Selected", label: "Selected", stages: ["Selected"] },
  { key: "Offer", label: "Offer Stage", stages: ["Offer", "Offer Generated", "Offer Sent", "Offer Accepted", "Offer Declined", "Offer Expired"] },
  { key: "Hired", label: "Hired", stages: ["Hired"] },
  { key: "Rejected", label: "Rejected", stages: ["Rejected"] },
];

const STAGE_FOR_OFFER = {
  Generated: "Offer Generated",
  Sent: "Offer Sent",
  Accepted: "Offer Accepted",
  Declined: "Offer Declined",
  Expired: "Offer Expired"
};

const inputCls = "w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-ink focus:outline-none focus:border-accent";

const todayISO = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};

const nextId = (prefix, list) => {
  const max = Math.max(0, ...list.map(x => parseInt(String(x.id).split('-').pop(), 10) || 0));
  return `${prefix}-${String(max + 1).padStart(3, '0')}`;
};

const normalizeOffer = (o) => ({
  address: "", band: "Band 5", level: "Level 5", workLocation: "Hyderabad", reportingTime: "12:00 pm",
  reportingManager: "", acceptBy: "", signatoryName: "Sreekanth", signatoryTitle: "HR Manager", hrEmail: "sreekanth@moldite.com",
  offerSourceMode: o?.uploadedOfferBase64 ? "upload" : "auto",
  uploadedOfferFileName: "", uploadedOfferMimeType: "", uploadedOfferBase64: "",
  candidateId: "", generatedOn: todayISO(), sentOn: "",
  ...o,
  status: o.status === "Draft" ? "Generated" : o.status
});

const OFFER_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
const OFFER_UPLOAD_EXT_RE = /\.(pdf|doc|docx)$/i;

function base64ToBlob(base64Str, mimeType = "application/pdf") {
  const cleaned = String(base64Str || "").includes(",")
    ? String(base64Str).split(",", 2)[1]
    : String(base64Str || "");
  const bin = atob(cleaned);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || "application/pdf" });
}

const stageBadge = (stage) => {
  if (stage === "Hired" || stage === "Offer Accepted" || stage === "Selected") return "bg-emerald-500/15 text-good border-emerald-500/30";
  if (stage === "Rejected" || stage === "Offer Declined" || stage === "Offer Expired") return "bg-rose-500/15 text-bad border-rose-500/30";
  if (stage.startsWith("Offer")) return "bg-amber-500/15 text-warn border-amber-500/30";
  if (stage === "Shortlisted") return "bg-accent/15 text-accent border-accent/40";
  return "bg-sky-500/15 text-accent border-sky-500/30";
};

const offerBadge = (status) => {
  if (status === "Accepted") return "bg-emerald-500/15 text-good border-emerald-500/30";
  if (status === "Declined" || status === "Expired") return "bg-rose-500/15 text-bad border-rose-500/30";
  if (status === "Generated") return "bg-amber-500/15 text-warn border-amber-500/30";
  return "bg-sky-500/15 text-accent border-sky-500/30";
};

const blankOfferForm = () => {
  let sig = { name: "Sreekanth", title: "HR Manager", email: "sreekanth@moldite.com" };
  try {
    const saved = JSON.parse(localStorage.getItem('nexora_offer_signatory') || 'null');
    if (saved) sig = { ...sig, ...saved };
  } catch {}
  return {
    id: "", employeeId: "", candidateId: "", candidateName: "", email: "", address: "",
    position: "", department: "Engineering", band: "Band 5", level: "Level 5",
    salary: "", joiningDate: "", acceptBy: "", reportingManager: "",
    workLocation: "Hyderabad", reportingTime: "12:00 pm",
    signatoryName: sig.name, signatoryTitle: sig.title, hrEmail: sig.email || "sreekanth@moldite.com",
    offerSourceMode: "auto", uploadedOfferFileName: "", uploadedOfferMimeType: "", uploadedOfferBase64: "",
    syncEmployeeInfo: true,
  };
};

export function Recruitment({ currentUser, onTriggerToast }) {
  const backend = hasBackendSession();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("candidates");
  const [pipelineView, setPipelineView] = useState("board"); // "board" | "table"
  const [stageFilter, setStageFilter] = useState("All");
  const [candSearch, setCandSearch] = useState("");
  const [candJobFilter, setCandJobFilter] = useState("All");

  const [jobs, setJobs] = useState(() => {
    if (backend) return [];
    try {
      const saved = localStorage.getItem('nexora_jobs');
      if (saved) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed.map(j => ({ ...j, status: "Active" })) : INITIAL_JOBS;
      }
      return INITIAL_JOBS;
    } catch {
      return INITIAL_JOBS;
    }
  });

  const [candidates, setCandidates] = useState(() => {
    if (backend) return [];
    try {
      const saved = localStorage.getItem('nexora_candidates');
      return saved ? JSON.parse(saved) : INITIAL_CANDIDATES;
    } catch { return INITIAL_CANDIDATES; }
  });

  const [offers, setOffers] = useState(() => {
    if (backend) return [];
    try {
      const saved = localStorage.getItem('nexora_offer_letters');
      return (saved ? JSON.parse(saved) : INITIAL_OFFERS).map(normalizeOffer);
    } catch { return INITIAL_OFFERS.map(normalizeOffer); }
  });

  const [isJobModalOpen, setIsJobModalOpen] = useState(false);
  const [isCandidateModalOpen, setIsCandidateModalOpen] = useState(false);
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);
  const [preview, setPreview] = useState(null);
  const [candidateDetail, setCandidateDetail] = useState(null);
  const [ackEmailDraft, setAckEmailDraft] = useState("");
  const [isSendingAck, setIsSendingAck] = useState(false);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectEmailDraft, setRejectEmailDraft] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [isRejecting, setIsRejecting] = useState(false);
  const [inviteTarget, setInviteTarget] = useState(null);
  const [inviteForm, setInviteForm] = useState({
    email: "",
    inviteType: "TECHNICAL_ASSESSMENT",
    roundName: "Round 1 — Technical Assessment",
    scheduledDate: todayISO(),
    scheduledTime: "11:00 AM",
    mode: "Online Coding / Technical Test",
    meetingLink: "",
    venue: "",
    interviewer: "",
    instructions: "",
    moveToInterview: true,
  });
  const [inviteError, setInviteError] = useState("");
  const [isSendingInvite, setIsSendingInvite] = useState(false);
  const [feedbackTarget, setFeedbackTarget] = useState(null);
  const [feedbackForm, setFeedbackForm] = useState({
    roundName: "Technical Interview",
    interviewer: "",
    score: 4,
    recommendation: "Strong Hire",
    comments: "",
  });
  const [feedbackError, setFeedbackError] = useState("");
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [hireTarget, setHireTarget] = useState(null);
  const [hireForm, setHireForm] = useState({
    id: "",
    name: "",
    workEmail: "",
    department: "Engineering",
    designation: "",
    phone: "",
    joiningDate: todayISO(),
    password: "Employee@123",
    role: "EMPLOYEE",
  });
  const [isActivating, setIsActivating] = useState(false);
  const [hireError, setHireError] = useState("");
  const [activatedCredentials, setActivatedCredentials] = useState(null);
  const [employeesList, setEmployeesList] = useState([]);
  const [isReleasingOfferId, setIsReleasingOfferId] = useState("");
  const [offerFormError, setOfferFormError] = useState("");
  const [offerDeliveryBanner, setOfferDeliveryBanner] = useState(null);
  const [isSyncingRecruitment, setIsSyncingRecruitment] = useState(false);
  const [recruitmentSyncError, setRecruitmentSyncError] = useState("");

  const blankJobForm = () => ({
    title: "",
    dept: "Engineering",
    type: "Full-Time",
    experience: "1–3 Years",
    workMode: "On-site",
    location: "Hyderabad",
    openings: 1,
    salaryRange: "",
    description: "",
    eligibilityCriteria: "",
    requirements: "",
    applicationDeadline: "",
  });

  const [jobForm, setJobForm] = useState(blankJobForm);
  const [editingJobId, setEditingJobId] = useState("");
  const [jobDetailView, setJobDetailView] = useState(null);
  const [isPostingJob, setIsPostingJob] = useState(false);
  const [jobError, setJobError] = useState("");
  const [lastPostedJob, setLastPostedJob] = useState(null);
  const [candidateForm, setCandidateForm] = useState({ jobId: "", name: "", role: "", email: "", phone: "", experience: "", address: "", references: "", stage: "Applied", rating: "4.5/5", expectedCtc: "" });
  const [offerForm, setOfferForm] = useState(blankOfferForm);

  const persistRemoteState = (key, value) => {
    if (!hasBackendSession()) return;
    apiClient.put(`/state/${encodeURIComponent(key)}`, { value }).catch(() => {});
  };

  const syncInFlightRef = React.useRef(false);
  const retryTimerRef = React.useRef(null);

  const syncRecruitment = React.useCallback(async (retryCount = 0) => {
    if (!hasBackendSession() || syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setIsSyncingRecruitment(true);
    try {
      const [jobsResult, appsResult, stateResult, empResult] = await Promise.allSettled([
        apiClient.get('/v1/recruitment/jobs'),
        apiClient.get('/v1/recruitment/applicants'),
        apiClient.get('/state/'),
        syncEmployeesFromApi(),
      ]);

      const errors = [];
      let shouldRetry = false;
      const isTransientProxyErr = (reason) =>
        !reason?.status || [502, 503, 504].includes(Number(reason.status));

      if (jobsResult.status === "fulfilled" && Array.isArray(jobsResult.value?.data)) {
        setJobs(jobsResult.value.data);
      } else if (jobsResult.status === "rejected") {
        if (isTransientProxyErr(jobsResult.reason)) shouldRetry = true;
        errors.push(
          jobsResult.reason?.data?.message || jobsResult.reason?.message || "Failed to load job openings"
        );
      }

      if (appsResult.status === "fulfilled" && Array.isArray(appsResult.value?.data)) {
        setCandidates(appsResult.value.data);
      } else if (appsResult.status === "rejected") {
        if (isTransientProxyErr(appsResult.reason)) shouldRetry = true;
        errors.push(
          appsResult.reason?.data?.message || appsResult.reason?.message || "Failed to load applicants"
        );
      }

      if (empResult.status === "fulfilled" && Array.isArray(empResult.value)) {
        setEmployeesList(empResult.value);
      }

      if (stateResult.status === "fulfilled") {
        const rawOffers = stateResult.value?.data?.nexora_offer_letters;
        if (rawOffers) {
          try {
            const parsed = typeof rawOffers === 'string' ? JSON.parse(rawOffers) : rawOffers;
            if (Array.isArray(parsed)) setOffers(parsed.map(normalizeOffer));
          } catch {}
        }
      }

      const uniqueErrors = Array.from(new Set(errors.filter(Boolean)));
      if (shouldRetry && retryCount < 3) {
        if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = window.setTimeout(() => {
          syncRecruitment(retryCount + 1);
        }, 800 * (retryCount + 1));
      } else {
        setRecruitmentSyncError(uniqueErrors.length ? uniqueErrors.join(" · ") : "");
      }
      if (!uniqueErrors.length) {
        setRecruitmentSyncError("");
      }
    } finally {
      syncInFlightRef.current = false;
      setIsSyncingRecruitment(false);
    }
  }, []);

  useEffect(() => {
    if (!hasBackendSession()) return;
    syncRecruitment(0);
    const unsub = subscribeLiveSync(['recruitment', 'employees'], () => syncRecruitment(0));
    const onFocus = () => syncRecruitment(0);
    window.addEventListener('focus', onFocus);
    return () => {
      unsub();
      window.removeEventListener('focus', onFocus);
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
    };
  }, [syncRecruitment]);

  useEffect(() => { if (!hasBackendSession()) localStorage.setItem('nexora_jobs', JSON.stringify(jobs)); }, [jobs]);
  useEffect(() => { if (!hasBackendSession()) localStorage.setItem('nexora_candidates', JSON.stringify(candidates)); }, [candidates]);
  useEffect(() => {
    if (!hasBackendSession()) {
      try { localStorage.setItem('nexora_offer_letters', JSON.stringify(offers)); } catch {}
    }
  }, [offers]);

  // Sync offer & candidate to Onboarding Dashboard with live Document Upload Portal Link
  const syncToOnboarding = (offer) => {
    try {
      const annual = calculateSalaryBreakup(offer.salary).annual || offer.salary;
      const lookupKey = offer.candidateId || offer.id;
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const portalLink = `${origin}/onboarding/upload?id=${encodeURIComponent(lookupKey)}`;
      const cleanEmail = String(offer.email || "").trim().toLowerCase();

      const existingOnboarding = JSON.parse(localStorage.getItem("hrms_registered_users") || "[]");
      const existingMatch = existingOnboarding.find(
        (e) =>
          (cleanEmail && String(e.email || "").trim().toLowerCase() === cleanEmail) ||
          (offer.candidateId && String(e.id || "") === String(offer.candidateId))
      );

      const isRealDoc = (d) =>
        Boolean(d && (d.isRealUpload || d.fileDataBase64 || d.fileDataUrl || d.pdfDataUrl));
      const mergedDocs =
        existingMatch && Array.isArray(existingMatch.documents)
          ? existingMatch.documents.filter(isRealDoc)
          : [];

      const onboardingRecord = {
        ...(existingMatch || {}),
        id: existingMatch?.id || offer.candidateId || `EMP-${Date.now().toString().slice(-4)}`,
        employeeId: existingMatch?.employeeId || offer.employeeId || `EMP-${Date.now().toString().slice(-4)}`,
        name: offer.candidateName,
        email: cleanEmail || offer.email,
        role: offer.position,
        dept: offer.department,
        annualCTC: String(annual),
        joiningDate: offer.joiningDate,
        isOfferAccepted: Boolean(existingMatch?.isOfferAccepted || offer.status === "Accepted"),
        uploadPortalLink: portalLink,
        documents: mergedDocs,
        isAllApproved: Boolean(existingMatch?.isAllApproved),
        isAppointmentReleased: Boolean(existingMatch?.isAppointmentReleased),
      };

      const filtered = existingOnboarding.filter(
        (e) => !(cleanEmail && String(e.email || "").trim().toLowerCase() === cleanEmail)
      );
      const updatedList = [onboardingRecord, ...filtered];
      
      localStorage.setItem("hrms_registered_users", JSON.stringify(updatedList));
      persistRemoteState("hrms_registered_users", updatedList);
      window.dispatchEvent(new Event("hrms-users-updated"));
    } catch (err) {
      console.error("Failed to sync candidate to onboarding:", err);
    }
  };

  const setOF = (key) => (e) => setOfferForm(f => ({ ...f, [key]: e.target.value }));
  const audit = (payload) => { try { logEvent({ category: "HR", module: "Recruitment", user: currentUser, ...payload }); } catch (e) {} };

  const openJobModal = (job = null) => {
    setJobError("");
    if (job) {
      setEditingJobId(job.id);
      setJobForm({
        title: job.title || "",
        dept: job.dept || job.department || "Engineering",
        type: job.type || job.employmentType || "Full-Time",
        experience: job.experience || "1–3 Years",
        workMode: job.workMode || "On-site",
        location: job.location || "Hyderabad",
        openings: Number(job.openings) || 1,
        salaryRange: job.salaryRange || "",
        description: job.description || "",
        eligibilityCriteria: job.eligibilityCriteria || "",
        requirements: job.requirements || "",
        applicationDeadline: job.applicationDeadline || "",
      });
    } else {
      setEditingJobId("");
      setJobForm(blankJobForm());
    }
    setIsJobModalOpen(true);
  };

  const handleCreateJob = async (e) => {
    e.preventDefault();
    if (isPostingJob) return;
    setJobError("");
    const title = jobForm.title.trim();
    const location = jobForm.location.trim();
    const experience = jobForm.experience.trim();
    const description = jobForm.description.trim();
    const eligibilityCriteria = jobForm.eligibilityCriteria.trim();
    const requirements = jobForm.requirements.trim();
    if (!title) {
      setJobError("Please enter a Job Title before posting.");
      return;
    }
    if (!experience) {
      setJobError("Please enter Experience Required before posting.");
      return;
    }
    if (!location) {
      setJobError("Please enter a Location before posting.");
      return;
    }
    if (!description) {
      setJobError("Please enter a Job Description before posting.");
      return;
    }
    if (!eligibilityCriteria) {
      setJobError("Please enter Eligibility Criteria before posting.");
      return;
    }
    if (!requirements) {
      setJobError("Please enter Required Skills & Qualifications before posting.");
      return;
    }

    const payload = {
      title,
      department: jobForm.dept,
      location,
      employmentType: jobForm.type,
      openings: Number(jobForm.openings) || 1,
      experience,
      workMode: jobForm.workMode,
      salaryRange: jobForm.salaryRange.trim() || undefined,
      description,
      eligibilityCriteria,
      requirements,
      applicationDeadline: jobForm.applicationDeadline || undefined,
    };

    if (hasBackendSession()) {
      setIsPostingJob(true);
      try {
        const isEditingBackend = Boolean(editingJobId && String(editingJobId).startsWith("JOB_"));
        const res = isEditingBackend
          ? await apiClient.patch(`/v1/recruitment/jobs/${encodeURIComponent(editingJobId)}`, payload)
          : await apiClient.post('/v1/recruitment/jobs', payload);
        const savedJob = res?.data || {
          id: res?.id || editingJobId || nextId("JOB", jobs),
          ...jobForm,
          title,
          location,
          experience,
          description,
          eligibilityCriteria,
          requirements,
          status: "Active",
        };
        setJobs(prev =>
          isEditingBackend
            ? prev.map(j => (j.id === savedJob.id ? savedJob : j))
            : [savedJob, ...prev.filter(j => j.id !== savedJob.id)]
        );
        audit({
          action: isEditingBackend ? "update_job" : "post_job",
          description: `${isEditingBackend ? "Updated" : "Posted"} job ${savedJob.title} (${savedJob.id})`,
        });
        setIsJobModalOpen(false);
        setEditingJobId("");
        setJobForm(blankJobForm());
        setActiveTab("jobs");
        setLastPostedJob(savedJob);
        onTriggerToast?.(
          isEditingBackend
            ? `Updated "${savedJob.title}" and synced to Public Careers.`
            : `Job "${savedJob.title}" published to Job Openings & Careers.`
        );
      } catch (err) {
        const errMsg = err?.data?.message || err?.data?.detail || err?.message || "Failed to save job opening.";
        setJobError(errMsg);
        onTriggerToast?.(errMsg);
      } finally {
        setIsPostingJob(false);
      }
      return;
    }
    if (editingJobId) {
      const updated = {
        id: editingJobId,
        ...jobForm,
        title,
        location,
        experience,
        description,
        eligibilityCriteria,
        requirements,
        status: "Active",
      };
      setJobs(prev => prev.map(j => (j.id === editingJobId ? updated : j)));
      setIsJobModalOpen(false);
      setEditingJobId("");
      setJobForm(blankJobForm());
      setLastPostedJob(updated);
      onTriggerToast?.(`Job "${updated.title}" updated successfully.`);
      return;
    }
    const tempId = nextId("JOB", jobs);
    const newJob = {
      id: tempId,
      ...jobForm,
      title,
      location,
      experience,
      description,
      eligibilityCriteria,
      requirements,
      status: "Active",
    };
    setJobs(prev => [newJob, ...prev]);
    setIsJobModalOpen(false);
    setJobForm(blankJobForm());
    setActiveTab("jobs");
    setLastPostedJob(newJob);
    onTriggerToast?.(`Job "${newJob.title}" posted successfully.`);
  };

  const handleCloseJob = async (job) => {
    if (!window.confirm(`Close and permanently remove "${job.title}" (${job.id})?`)) return;
    if (hasBackendSession() && String(job.id).startsWith('JOB_')) {
      try {
        await apiClient.delete(`/v1/recruitment/jobs/${encodeURIComponent(job.id)}`);
      } catch (err) {
        onTriggerToast?.(err?.data?.message || err?.message || "Failed to close job opening.");
        return;
      }
    }
    setJobs(prev => prev.filter(j => j.id !== job.id));
    setCandidates(prev => prev.filter(c => c.jobId !== job.id));
    onTriggerToast?.(`Job opening "${job.title}" (${job.id}) closed & removed.`);
  };

  const handleOpenCandidateModal = () => {
    const firstJob = jobs[0];
    setCandidateForm({
      jobId: firstJob?.id || "",
      name: "",
      role: firstJob?.title || "",
      email: "",
      phone: "",
      experience: "",
      address: "",
      references: "",
      stage: "Applied",
      rating: "4.5/5",
      expectedCtc: "",
    });
    setIsCandidateModalOpen(true);
  };

  const handleCreateCandidate = async (e) => {
    e.preventDefault();
    if (hasBackendSession()) {
      let targetJobId = candidateForm.jobId || jobs[0]?.id;
      if (!targetJobId) {
        onTriggerToast?.("Post at least one Job Opening before adding candidates.");
        setIsCandidateModalOpen(false);
        setActiveTab("jobs");
        openJobModal();
        return;
      }
      try {
        const res = await apiClient.post('/v1/recruitment/applicants', {
          jobId: targetJobId,
          fullName: candidateForm.name.trim(),
          email: candidateForm.email.trim().toLowerCase(),
          phone: candidateForm.phone.trim() || undefined,
          roleTitle: candidateForm.role.trim() || undefined,
          rating: candidateForm.rating,
          expectedCtc: candidateForm.expectedCtc.trim() || undefined,
          experience: candidateForm.experience.trim() || undefined,
          address: candidateForm.address.trim() || undefined,
          references: candidateForm.references.trim() || undefined,
          stage: candidateForm.stage,
        });
        const newCand = res?.data || { id: res?.id || nextId("CAND", candidates), ...candidateForm, jobId: targetJobId };
        setCandidates(prev => [newCand, ...prev]);
        audit({ action: "add_candidate", description: `Added candidate ${newCand.name} (${newCand.id})` });
        setIsCandidateModalOpen(false);
        setCandidateForm({ jobId: "", name: "", role: "", email: "", phone: "", experience: "", address: "", references: "", stage: "Applied", rating: "4.5/5", expectedCtc: "" });
        onTriggerToast?.("Candidate added to pipeline.");
      } catch (err) {
        onTriggerToast?.(err?.data?.message || err?.message || "Failed to add candidate.");
      }
      return;
    }
    const tempId = nextId("CAND", candidates);
    const newCand = { id: tempId, ...candidateForm };
    setCandidates(prev => [newCand, ...prev]);
    setIsCandidateModalOpen(false);
    setCandidateForm({ jobId: "", name: "", role: "", email: "", phone: "", experience: "", address: "", references: "", stage: "Applied", rating: "4.5/5", expectedCtc: "" });
    onTriggerToast?.("Candidate added successfully.");
  };

  const fetchApplicantDocBlob = async (cand, docKind) => {
    const headers = await buildHeaders({}, true);
    const res = await fetch(
      `${API_BASE}/v1/recruitment/applicants/${encodeURIComponent(cand.id)}/document/${docKind}`,
      { headers }
    );
    if (!res.ok) {
      const errPayload = await res.json().catch(() => ({}));
      throw new Error(errPayload?.message || `Failed to load ${docKind}.`);
    }
    const blob = await res.blob();
    return {
      blob,
      mimeType: res.headers.get("content-type") || blob.type || "",
    };
  };

  const handleDownloadApplicantDoc = async (cand, docKind) => {
    if (!hasBackendSession() || !String(cand.id || "").startsWith("APP_")) {
      onTriggerToast?.("Document downloads are available for backend applicant records.");
      return;
    }
    try {
      const { blob } = await fetchApplicantDocBlob(cand, docKind);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const fallbackName =
        docKind === "resume"
          ? cand.resumeFileName || `${cand.name || cand.id}_resume.pdf`
          : cand.coverLetterFileName || `${cand.name || cand.id}_cover_letter.txt`;
      a.download = fallbackName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      onTriggerToast?.(err?.message || "Unable to download candidate document.");
    }
  };

  const closeCandidateDetail = () => {
    setCandidateDetail((prev) => {
      if (prev?.previewUrl) window.URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  };

  const loadCandidateDocPreview = async (cand, docKind) => {
    setCandidateDetail((prev) => {
      if (prev?.previewUrl) window.URL.revokeObjectURL(prev.previewUrl);
      return {
        cand,
        docKind,
        previewUrl: "",
        previewMime: "",
        previewError: "",
        previewLoading: true,
      };
    });
    if (!hasBackendSession() || !String(cand.id || "").startsWith("APP_")) {
      setCandidateDetail((prev) =>
        prev ? { ...prev, previewLoading: false, previewError: "Document preview is available for saved backend applicants." } : null
      );
      return;
    }
    try {
      const { blob, mimeType } = await fetchApplicantDocBlob(cand, docKind);
      const lowerMime = String(mimeType).toLowerCase();
      const canInlinePreview = lowerMime.includes("pdf") || lowerMime.startsWith("text/");
      if (!canInlinePreview) {
        setCandidateDetail((prev) =>
          prev
            ? {
                ...prev,
                previewLoading: false,
                previewMime: mimeType,
                previewError: "Word files (.doc/.docx) cannot be previewed directly in browser; click Download above to open.",
              }
            : null
        );
        return;
      }
      const url = window.URL.createObjectURL(blob);
      setCandidateDetail((prev) => {
        if (!prev || prev.cand.id !== cand.id || prev.docKind !== docKind) {
          window.URL.revokeObjectURL(url);
          return prev;
        }
        return {
          ...prev,
          previewUrl: url,
          previewMime: mimeType,
          previewLoading: false,
          previewError: "",
        };
      });
    } catch (err) {
      setCandidateDetail((prev) =>
        prev
          ? { ...prev, previewLoading: false, previewError: err?.message || "Unable to load preview." }
          : null
      );
    }
  };

  const openCandidateDetail = (cand) => {
    setAckEmailDraft(cand.email || "");
    const initialDoc = cand.hasResume ? "resume" : cand.hasCoverLetter ? "cover_letter" : "";
    if (initialDoc) {
      loadCandidateDocPreview(cand, initialDoc);
    } else {
      setCandidateDetail({
        cand,
        docKind: "",
        previewUrl: "",
        previewMime: "",
        previewError: "",
        previewLoading: false,
      });
    }
  };

  const handleResendAcknowledgement = async () => {
    if (!candidateDetail?.cand || isSendingAck) return;
    const targetEmail = ackEmailDraft.trim().toLowerCase();
    if (!targetEmail) {
      onTriggerToast?.("Please enter a valid candidate email address.");
      return;
    }
    if (!hasBackendSession() || !String(candidateDetail.cand.id || "").startsWith("APP_")) {
      onTriggerToast?.("Acknowledgement resend requires a saved backend applicant record.");
      return;
    }
    setIsSendingAck(true);
    try {
      const res = await apiClient.post(
        `/v1/recruitment/applicants/${encodeURIComponent(candidateDetail.cand.id)}/resend-acknowledgement`,
        { email: targetEmail }
      );
      const updatedCand = res?.data || { ...candidateDetail.cand, email: targetEmail };
      setCandidates((prev) => prev.map((c) => (c.id === updatedCand.id ? { ...c, ...updatedCand } : c)));
      setCandidateDetail((prev) => (prev ? { ...prev, cand: { ...prev.cand, ...updatedCand } } : null));
      onTriggerToast?.(
        res?.emailSent
          ? `Acknowledgement email sent to ${updatedCand.email}.`
          : res?.emailMessage || "Applicant email updated, but SMTP send failed."
      );
    } catch (err) {
      onTriggerToast?.(err?.data?.message || err?.message || "Failed to resend acknowledgement email.");
    } finally {
      setIsSendingAck(false);
    }
  };

  const handleStageChange = async (cand, stage, options = {}) => {
    if (stage === "Rejected" && !options.confirmedReject) {
      setRejectEmailDraft(cand.email || "");
      setRejectReason("");
      setRejectTarget(cand);
      return false;
    }

    let apiRes = null;
    if (hasBackendSession() && String(cand.id).startsWith('APP_')) {
      try {
        apiRes = await apiClient.patch(`/v1/recruitment/applicants/${encodeURIComponent(cand.id)}`, {
          stage,
          email: options.email?.trim().toLowerCase() || undefined,
          rejectionReason: options.rejectionReason?.trim() || undefined,
          sendEmail: stage === "Rejected",
        });
      } catch (err) {
        onTriggerToast?.(err?.data?.message || err?.message || "Failed to update candidate stage.");
        return false;
      }
    }
    const nextEmail = options.email?.trim().toLowerCase() || cand.email;
    setCandidates(prev => prev.map(c => c.id === cand.id ? { ...c, stage, email: nextEmail } : c));
    setCandidateDetail((prev) =>
      prev && prev.cand.id === cand.id ? { ...prev, cand: { ...prev.cand, stage, email: nextEmail } } : prev
    );

    if (stage === "Rejected") {
      if (apiRes?.emailSent) {
        onTriggerToast?.(`Rejected ${cand.name} and emailed decision to ${nextEmail}.`);
      } else if (apiRes?.emailMessage) {
        onTriggerToast?.(`Rejected ${cand.name}. ${apiRes.emailMessage}`);
      } else {
        onTriggerToast?.(`${cand.name} marked as Rejected.`);
      }
    } else {
      onTriggerToast?.(`${cand.name} moved to "${stage}".`);
    }
    return true;
  };

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!rejectTarget || isRejecting) return;
    setIsRejecting(true);
    try {
      const ok = await handleStageChange(rejectTarget, "Rejected", {
        confirmedReject: true,
        email: rejectEmailDraft,
        rejectionReason: rejectReason,
      });
      if (ok) {
        setRejectTarget(null);
        setRejectEmailDraft("");
        setRejectReason("");
      }
    } finally {
      setIsRejecting(false);
    }
  };

  const openInviteModal = (cand, presetType = "TECHNICAL_ASSESSMENT") => {
    const isAssessment = presetType === "TECHNICAL_ASSESSMENT";
    setInviteError("");
    setInviteTarget(cand);
    setInviteForm({
      email: cand.email || "",
      inviteType: presetType,
      roundName: isAssessment ? "Round 1 — Technical Assessment" : "Round 1 — Technical Interview",
      scheduledDate: todayISO(),
      scheduledTime: "11:00 AM",
      mode: isAssessment ? "Online Coding / Technical Test" : "Online / Video Call",
      meetingLink: "",
      venue: "",
      interviewer: currentUser?.name || "",
      instructions: isAssessment
        ? "Please complete the assessment within the scheduled slot using a laptop with stable internet."
        : "Please join the call 10 minutes early and keep your resume/portfolio handy.",
      moveToInterview: true,
    });
  };

  const handleSendInterviewInvite = async (e) => {
    e.preventDefault();
    if (!inviteTarget || isSendingInvite) return;
    setInviteError("");
    const cleanEmail = inviteForm.email.trim().toLowerCase();
    if (!cleanEmail || !inviteForm.roundName.trim() || !inviteForm.scheduledDate || !inviteForm.scheduledTime.trim()) {
      setInviteError("Please fill email, round/assessment name, date, and time.");
      return;
    }

    if (!hasBackendSession() || !String(inviteTarget.id || "").startsWith("APP_")) {
      setCandidates((prev) =>
        prev.map((c) =>
          c.id === inviteTarget.id
            ? { ...c, stage: inviteForm.moveToInterview ? "Interview" : c.stage, email: cleanEmail }
            : c
        )
      );
      setInviteTarget(null);
      onTriggerToast?.("Updated locally (backend session needed to email interview invite).");
      return;
    }

    setIsSendingInvite(true);
    try {
      const res = await apiClient.post(
        `/v1/recruitment/applicants/${encodeURIComponent(inviteTarget.id)}/send-interview-invite`,
        {
          email: cleanEmail,
          inviteType: inviteForm.inviteType,
          roundName: inviteForm.roundName.trim(),
          scheduledDate: inviteForm.scheduledDate,
          scheduledTime: inviteForm.scheduledTime.trim(),
          mode: inviteForm.mode,
          meetingLink: inviteForm.meetingLink.trim() || undefined,
          venue: inviteForm.venue.trim() || undefined,
          interviewer: inviteForm.interviewer.trim() || undefined,
          instructions: inviteForm.instructions.trim() || undefined,
          moveToInterview: inviteForm.moveToInterview,
        }
      );
      const updatedCand = res?.data || {
        ...inviteTarget,
        email: cleanEmail,
        stage: inviteForm.moveToInterview ? "Interview" : inviteTarget.stage,
      };
      setCandidates((prev) => prev.map((c) => (c.id === updatedCand.id ? { ...c, ...updatedCand } : c)));
      setCandidateDetail((prev) =>
        prev && prev.cand.id === updatedCand.id ? { ...prev, cand: { ...prev.cand, ...updatedCand } } : prev
      );
      setInviteTarget(null);
      onTriggerToast?.(
        res?.emailSent
          ? `Sent ${inviteForm.roundName} invite to ${updatedCand.email}.`
          : res?.emailMessage || "Interview scheduled, but SMTP delivery failed."
      );
    } catch (err) {
      setInviteError(err?.data?.message || err?.data?.detail || err?.message || "Failed to send interview invite.");
    } finally {
      setIsSendingInvite(false);
    }
  };

  const openFeedbackModal = (cand) => {
    const scheduled = Array.isArray(cand.interviews) ? cand.interviews : [];
    const pendingRound = [...scheduled].reverse().find((r) => r.status !== "Completed");
    setFeedbackError("");
    setFeedbackTarget(cand);
    setFeedbackForm({
      roundName: pendingRound?.roundName || "Technical Interview",
      interviewer: pendingRound?.interviewer || currentUser?.name || "",
      score: 4,
      recommendation: "Strong Hire",
      comments: "",
    });
  };

  const handleSubmitFeedback = async (nextStage = "") => {
    if (!feedbackTarget || isSubmittingFeedback) return;
    setFeedbackError("");
    if (!feedbackForm.roundName.trim()) {
      setFeedbackError("Please enter the interview or assessment round name.");
      return;
    }

    const numericScore = Math.min(5, Math.max(1, Number(feedbackForm.score) || 4));
    const applyLocalFeedback = (serverCand = null) => {
      const targetId = feedbackTarget.id;
      const newEntry = {
        id: `FB_${Date.now()}`,
        roundName: feedbackForm.roundName.trim(),
        interviewer: feedbackForm.interviewer.trim() || currentUser?.name || "HR Panel",
        score: numericScore,
        recommendation: feedbackForm.recommendation,
        comments: feedbackForm.comments.trim(),
        createdAt: new Date().toISOString(),
      };
      setCandidates((prev) =>
        prev.map((c) => {
          if (c.id !== targetId) return c;
          if (serverCand) return { ...c, ...serverCand };
          const list = [...(Array.isArray(c.feedbacks) ? c.feedbacks : []), newEntry];
          const avg = list.reduce((acc, item) => acc + (Number(item.score) || 0), 0) / list.length;
          return {
            ...c,
            feedbacks: list,
            rating: `${avg.toFixed(1)}/5`,
            stage: nextStage || c.stage,
          };
        })
      );
      setCandidateDetail((prev) => {
        if (!prev || prev.cand.id !== targetId) return prev;
        if (serverCand) return { ...prev, cand: { ...prev.cand, ...serverCand } };
        const list = [...(Array.isArray(prev.cand.feedbacks) ? prev.cand.feedbacks : []), newEntry];
        const avg = list.reduce((acc, item) => acc + (Number(item.score) || 0), 0) / list.length;
        return {
          ...prev,
          cand: {
            ...prev.cand,
            feedbacks: list,
            rating: `${avg.toFixed(1)}/5`,
            stage: nextStage || prev.cand.stage,
          },
        };
      });
    };

    if (!hasBackendSession() || !String(feedbackTarget.id || "").startsWith("APP_")) {
      applyLocalFeedback(null);
      setFeedbackTarget(null);
      onTriggerToast?.(
        nextStage
          ? `Feedback saved & ${feedbackTarget.name} moved to ${nextStage}.`
          : `Interview feedback saved for ${feedbackTarget.name}.`
      );
      return;
    }

    setIsSubmittingFeedback(true);
    try {
      const res = await apiClient.post(
        `/v1/recruitment/applicants/${encodeURIComponent(feedbackTarget.id)}/feedback`,
        {
          roundName: feedbackForm.roundName.trim(),
          interviewer: feedbackForm.interviewer.trim() || undefined,
          score: numericScore,
          recommendation: feedbackForm.recommendation,
          comments: feedbackForm.comments.trim() || undefined,
          nextStage: nextStage || undefined,
          sendRejectionEmail: nextStage === "Rejected",
        }
      );
      applyLocalFeedback(res?.data || null);
      setFeedbackTarget(null);
      if (nextStage === "Rejected") {
        onTriggerToast?.(
          res?.emailSent
            ? `Feedback saved, ${feedbackTarget.name} rejected & emailed.`
            : `Feedback saved & ${feedbackTarget.name} marked Rejected.`
        );
      } else if (nextStage) {
        onTriggerToast?.(`Feedback (${numericScore}/5) saved & moved ${feedbackTarget.name} to ${nextStage}.`);
      } else {
        onTriggerToast?.(`Feedback (${numericScore}/5) saved for ${feedbackTarget.name}.`);
      }
    } catch (err) {
      setFeedbackError(err?.data?.message || err?.data?.detail || err?.message || "Failed to save interview feedback.");
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  const latestOfferFor = (candId, email = "") =>
    offers.find(o => (candId && o.candidateId === candId) || (email && o.email?.toLowerCase() === email.toLowerCase()));

  const openHireModal = (cand) => {
    const matchedOffer = latestOfferFor(cand.id, cand.email);
    const matchedJob = jobs.find(j => j.id === cand.jobId || j.title === cand.role);
    const cleanEmail = String(cand.email || "").trim().toLowerCase();
    const matchedEmp = employeesList.find(
      e => String(e.email || "").trim().toLowerCase() === cleanEmail
    );
    setIsActivating(false);
    setHireError("");
    setHireTarget(cand);
    setHireForm({
      existingEmployeeId: matchedEmp?.id || "",
      id: matchedEmp?.id || generateNextEmployeeId(),
      name: cand.name || matchedEmp?.name || "",
      workEmail: cleanEmail,
      department: matchedOffer?.department || matchedJob?.dept || matchedJob?.department || matchedEmp?.dept || "Engineering",
      designation: matchedOffer?.position || cand.role || matchedEmp?.designation || "Software Engineer",
      phone: cand.phone || matchedEmp?.mobile || "",
      joiningDate: matchedOffer?.joiningDate || matchedEmp?.joined || todayISO(),
      password: "Employee@123",
      role: matchedEmp?.rawRole || "EMPLOYEE",
    });
  };

  const handleActivateEmployee = async (e) => {
    e.preventDefault();
    if (!hireTarget || isActivating) return;
    setHireError("");
    const empId = hireForm.id.trim().toUpperCase();
    const cleanEmail = hireForm.workEmail.trim().toLowerCase();
    const initialPassword = hireForm.password.trim() || "Employee@123";
    if (!empId || !hireForm.name.trim() || !cleanEmail || !hireForm.department.trim() || !hireForm.designation.trim()) {
      setHireError("Please fill all required employee fields.");
      return;
    }

    setIsActivating(true);
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId = controller ? window.setTimeout(() => controller.abort(), 30000) : null;
    let createCompleted = false;
    try {
      let createRes = null;
      let resolvedId = empId;
      if (hasBackendSession()) {
        const reqOpts = controller ? { signal: controller.signal } : {};
        if (hireForm.existingEmployeeId) {
          resolvedId = hireForm.existingEmployeeId;
          createRes = await apiClient.post(
            `/v1/employees/${encodeURIComponent(resolvedId)}/send-credentials`,
            {
              password: initialPassword,
              role: hireForm.role,
              loginUrl: `${window.location.origin}/login`,
            },
            reqOpts
          );
        } else {
          createRes = await apiClient.post(
            '/v1/employees',
            {
              id: empId,
              name: hireForm.name.trim(),
              workEmail: cleanEmail,
              department: hireForm.department,
              designation: hireForm.designation.trim(),
              role: hireForm.role,
              phone: hireForm.phone.trim() || undefined,
              joiningDate: hireForm.joiningDate || undefined,
              password: initialPassword,
              sendCredentialsEmail: true,
              loginUrl: `${window.location.origin}/login`,
              profile: { type: "Full-Time", status: "Active" },
            },
            reqOpts
          );
        }
        createCompleted = true;
        if (timeoutId) window.clearTimeout(timeoutId);
        if (hireTarget.stage !== "Hired") {
          await handleStageChange(hireTarget, "Hired");
        }
        syncEmployeesFromApi().then((rows) => {
          if (Array.isArray(rows)) setEmployeesList(rows);
        }).catch(() => {});
      } else {
        setCandidates(prev => prev.map(c => c.id === hireTarget.id ? { ...c, stage: "Hired" } : c));
      }
      setActivatedCredentials({
        id: resolvedId,
        name: hireForm.name.trim(),
        email: cleanEmail,
        password: initialPassword,
        emailSent: Boolean(createRes?.emailSent),
        emailStatus: createRes?.emailStatus || "smtp_not_configured",
        mailtoUrl: createRes?.mailtoUrl || "",
        emailMessage: createRes?.emailMessage || "",
      });
      setHireTarget(null);
      setHireError("");
      onTriggerToast?.(
        createRes?.emailSent
          ? `${hireForm.name} (${resolvedId}) credentials emailed to ${cleanEmail}!`
          : `${hireForm.name} activated as ${resolvedId}!`
      );
    } catch (err) {
      let msg =
        err?.name === "AbortError"
          ? "Request timed out waiting for backend server (check if backend on port 5006 or SMTP mail server is slow)."
          : err?.data?.message || err?.data?.detail || err?.message || "Failed to create employee record.";
      if ((err?.name === "AbortError" || err?.status === 409) && hasBackendSession()) {
        try {
          const rows = await syncEmployeesFromApi();
          if (Array.isArray(rows)) {
            setEmployeesList(rows);
            const matched = rows.find(
              (emp) =>
                String(emp.id || "").trim().toUpperCase() === empId ||
                String(emp.email || "").trim().toLowerCase() === cleanEmail
            );
            if (matched) {
              setHireForm((prev) => ({
                ...prev,
                existingEmployeeId: matched.id,
                id: matched.id,
              }));
              if (err?.name === "AbortError") {
                msg = `Employee ${matched.id} was created in the database, but the server response timed out while sending the email. Click "Update Password & Email Login" to retry sending credentials.`;
              }
            }
          }
        } catch {
          // Ignore recovery sync errors and keep primary error message
        }
      }
      setHireError(msg);
      onTriggerToast?.(msg);
    } finally {
      if (!createCompleted && timeoutId) window.clearTimeout(timeoutId);
      setIsActivating(false);
    }
  };

  const openOfferForm = (cand = null, existingOffer = null) => {
    const base = blankOfferForm();
    setOfferFormError("");
    if (existingOffer) {
      setOfferForm({
        ...base,
        ...existingOffer,
        syncEmployeeInfo: existingOffer.syncEmployeeInfo ?? true,
      });
    } else if (cand) {
      const job = jobs.find(j => j.title === cand.role);
      const matchedEmp = employeesList.find(
        e => String(e.email || "").trim().toLowerCase() === String(cand.email || "").trim().toLowerCase()
      );
      setOfferForm({
        ...base,
        employeeId: matchedEmp?.id || "",
        candidateId: cand.id,
        candidateName: cand.name,
        email: cand.email || "",
        address: cand.address || matchedEmp?.address || "",
        position: cand.role || "",
        department: job?.dept || matchedEmp?.dept || base.department,
        workLocation: (job?.location || matchedEmp?.workLocation || "Hyderabad").split("/")[0].trim(),
        salary: cand.expectedCtc || matchedEmp?.ctc || "",
      });
    } else {
      setOfferForm(base);
    }
    setIsOfferModalOpen(true);
  };

  const applyRecipientSelection = (value) => {
    if (!value) return;
    if (value.startsWith("EMP:")) {
      const empId = value.slice(4);
      const emp = employeesList.find((e) => e.id === empId);
      if (!emp) return;
      setOfferForm((prev) => ({
        ...prev,
        employeeId: emp.id,
        candidateName: emp.name || prev.candidateName,
        email: emp.email || prev.email,
        department: emp.dept || prev.department,
        position: emp.designation || emp.jobRole || emp.role || prev.position,
        joiningDate: emp.joined || prev.joiningDate,
        workLocation: emp.workLocation || prev.workLocation,
        band: emp.band || prev.band,
        level: emp.level || prev.level,
        salary: emp.ctc || prev.salary,
        reportingManager: emp.reportingManager || prev.reportingManager,
      }));
      return;
    }
    if (value.startsWith("CAND:")) {
      const candId = value.slice(5);
      const cand = candidates.find((c) => c.id === candId);
      if (!cand) return;
      const job = jobs.find((j) => j.id === cand.jobId || j.title === cand.role);
      const matchedEmp = employeesList.find(
        (e) => String(e.email || "").trim().toLowerCase() === String(cand.email || "").trim().toLowerCase()
      );
      setOfferForm((prev) => ({
        ...prev,
        employeeId: matchedEmp?.id || "",
        candidateId: cand.id,
        candidateName: cand.name || prev.candidateName,
        email: cand.email || prev.email,
        address: cand.address || matchedEmp?.address || prev.address,
        position: cand.role || prev.position,
        department: job?.dept || job?.department || prev.department,
        workLocation: (job?.location || prev.workLocation || "Hyderabad").split("/")[0].trim(),
        salary: cand.expectedCtc || prev.salary,
      }));
    }
  };

  const upsertOfferRecord = (offerInput, statusOverride = null) => {
    const isEditing = Boolean(offerInput.id);
    const resolvedId = isEditing ? offerInput.id : nextId("OFF-2026", offers);
    const nextOffer = {
      ...offerInput,
      id: resolvedId,
      status: statusOverride || offerInput.status || "Generated",
      generatedOn: offerInput.generatedOn || todayISO(),
      sentOn: (statusOverride || offerInput.status) === "Sent" ? todayISO() : (offerInput.sentOn || ""),
    };
    const nextOffers = isEditing
      ? offers.map((o) => (o.id === resolvedId ? nextOffer : o))
      : [nextOffer, ...offers];
    setOffers(nextOffers);
    persistRemoteState("nexora_offer_letters", nextOffers);
    try {
      localStorage.setItem(
        'nexora_offer_signatory',
        JSON.stringify({ name: nextOffer.signatoryName, title: nextOffer.signatoryTitle, email: nextOffer.hrEmail })
      );
    } catch {}
    syncToOnboarding(nextOffer);
    return nextOffer;
  };

  const handleUploadOfferFile = (file) => {
    setOfferFormError("");
    if (!file) return;
    if (!OFFER_UPLOAD_EXT_RE.test(file.name || "")) {
      setOfferFormError("Uploaded offer letter must be a PDF, DOC, or DOCX file.");
      return;
    }
    if (file.size <= 0) {
      setOfferFormError("Uploaded offer letter file appears to be empty.");
      return;
    }
    if (file.size > OFFER_UPLOAD_MAX_BYTES) {
      setOfferFormError("Uploaded offer letter exceeds the 5 MB limit.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIdx = result.indexOf(",");
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      setOfferForm((prev) => ({
        ...prev,
        offerSourceMode: "upload",
        uploadedOfferFileName: file.name,
        uploadedOfferMimeType: file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream"),
        uploadedOfferBase64: base64,
      }));
      onTriggerToast?.(`Attached custom offer file: ${file.name}`);
    };
    reader.onerror = () => setOfferFormError("Unable to read the selected offer letter file.");
    reader.readAsDataURL(file);
  };

  const executeOfferReleaseAndEmail = async (offerObj, { syncEmployeeInfo = true } = {}) => {
    setIsReleasingOfferId(offerObj.id || "DRAFT");
    setOfferFormError("");
    try {
      const useUploaded = Boolean(offerObj.uploadedOfferBase64) && (offerObj.offerSourceMode === "upload" || !offerObj.salary);
      let pdfBase64 = useUploaded ? offerObj.uploadedOfferBase64 : "";
      let pdfFileName = useUploaded ? (offerObj.uploadedOfferFileName || offerFileName(offerObj)) : offerFileName(offerObj);
      let pdfMimeType = useUploaded ? (offerObj.uploadedOfferMimeType || "application/pdf") : "application/pdf";

      if (!pdfBase64) {
        try {
          pdfBase64 = buildOfferPdfBase64(offerObj);
        } catch (genErr) {
          if (offerObj.uploadedOfferBase64) {
            pdfBase64 = offerObj.uploadedOfferBase64;
            pdfFileName = offerObj.uploadedOfferFileName || offerFileName(offerObj);
            pdfMimeType = offerObj.uploadedOfferMimeType || "application/pdf";
            onTriggerToast?.("Auto-generate PDF had an issue; using your uploaded Offer Letter file automatically.");
          } else {
            throw new Error(
              genErr?.message || "Auto-generate Offer Letter PDF failed. Switch to 'Upload Offer Letter File' below to attach your PDF/DOC directly."
            );
          }
        }
      }

      let deliveryRes = null;

      if (hasBackendSession()) {
        deliveryRes = await apiClient.post('/v1/recruitment/offers/release', {
          ...offerObj,
          portalBaseUrl: window.location.origin,
          syncEmployeeInfo,
          sendEmail: true,
          pdfBase64,
          pdfFileName,
          pdfMimeType,
        });
        if (deliveryRes?.employeeUpdated) {
          syncEmployeesFromApi().then((rows) => {
            if (Array.isArray(rows)) setEmployeesList(rows);
          }).catch(() => {});
        }
      }

      const releasedOffer = upsertOfferRecord(
        {
          ...offerObj,
          employeeId: deliveryRes?.employeeId || offerObj.employeeId || "",
          emailStatus: deliveryRes?.emailStatus || (hasBackendSession() ? "sent" : "mailto_ready"),
        },
        "Sent"
      );

      if (releasedOffer.candidateId) {
        const targetCand = candidates.find(c => c.id === releasedOffer.candidateId);
        if (targetCand) handleStageChange(targetCand, STAGE_FOR_OFFER.Sent);
      }

      audit({
        action: "release_offer",
        description: `Released offer ${releasedOffer.id} to ${releasedOffer.email} (employeeUpdated=${Boolean(deliveryRes?.employeeUpdated)}, emailStatus=${deliveryRes?.emailStatus || "local"})`,
      });

      setOfferDeliveryBanner({
        offer: releasedOffer,
        emailSent: Boolean(deliveryRes?.emailSent),
        emailStatus: deliveryRes?.emailStatus || "smtp_not_configured",
        employeeUpdated: Boolean(deliveryRes?.employeeUpdated),
        employeeId: deliveryRes?.employeeId || releasedOffer.employeeId || null,
        documentId: deliveryRes?.documentId || null,
        mailtoUrl: deliveryRes?.mailtoUrl || buildOfferMailtoUrl(releasedOffer),
        message:
          deliveryRes?.message ||
          `Offer ${releasedOffer.id} released. Download the PDF or open your mail client to email ${releasedOffer.email}.`,
      });

      setIsOfferModalOpen(false);
      setOfferForm(blankOfferForm());
      setActiveTab("offers");
      onTriggerToast?.(
        deliveryRes?.emailSent
          ? `Offer ${releasedOffer.id} released & emailed to ${releasedOffer.email}!`
          : `Offer ${releasedOffer.id} released & saved to HRMS (${deliveryRes?.employeeUpdated ? "employee info updated" : "ready to email"}).`
      );
      return releasedOffer;
    } catch (err) {
      const msg = err?.data?.message || err?.data?.detail || err?.message || "Failed to release offer letter.";
      setOfferFormError(msg);
      onTriggerToast?.(msg);
      return null;
    } finally {
      setIsReleasingOfferId("");
    }
  };

  const handleCreateOffer = (e, { releaseNow = false } = {}) => {
    e?.preventDefault?.();
    setOfferFormError("");
    if (!offerForm.candidateName.trim() || !offerForm.email.trim() || !offerForm.position.trim()) {
      const msg = "Candidate/Employee name, email, and role/designation are required.";
      setOfferFormError(msg);
      onTriggerToast?.(msg);
      return;
    }
    const useUploadedOnly = offerForm.offerSourceMode === "upload" || Boolean(offerForm.uploadedOfferBase64);
    if (offerForm.offerSourceMode === "upload" && !offerForm.uploadedOfferBase64) {
      const msg = "Please upload an Offer Letter file (PDF / DOC / DOCX) or switch back to Auto-Generate PDF.";
      setOfferFormError(msg);
      onTriggerToast?.(msg);
      return;
    }
    const b = calculateSalaryBreakup(offerForm.salary);
    if (!b.annual && !useUploadedOnly) {
      const msg = "Enter a valid CTC (e.g. 6.5 LPA or 6,50,000), or upload an Offer Letter PDF below.";
      setOfferFormError(msg);
      onTriggerToast?.(msg);
      return;
    }
    if (b.warning && offerForm.offerSourceMode !== "upload") {
      setOfferFormError(b.warning);
      onTriggerToast?.(b.warning);
      return;
    }
    if (offerForm.acceptBy && offerForm.joiningDate && offerForm.acceptBy > offerForm.joiningDate) {
      const msg = "Accept-by date must be on or before the joining date.";
      setOfferFormError(msg);
      onTriggerToast?.(msg);
      return;
    }

    if (releaseNow) {
      const prepared = {
        ...offerForm,
        id: offerForm.id || nextId("OFF-2026", offers),
        generatedOn: offerForm.generatedOn || todayISO(),
      };
      executeOfferReleaseAndEmail(prepared, {
        syncEmployeeInfo: offerForm.syncEmployeeInfo !== false,
      });
      return;
    }

    const savedOffer = upsertOfferRecord(offerForm, offerForm.id ? offerForm.status : "Generated");
    if (savedOffer.candidateId && !offerForm.id) {
      const targetCand = candidates.find(c => c.id === savedOffer.candidateId);
      if (targetCand) handleStageChange(targetCand, STAGE_FOR_OFFER.Generated);
    }

    setIsOfferModalOpen(false);
    setOfferForm(blankOfferForm());
    setActiveTab("offers");

    try {
      handleDownloadOffer(savedOffer);
      onTriggerToast?.(`Offer ${savedOffer.id} saved & downloaded!`);
    } catch (err) {
      console.error(err);
      onTriggerToast?.("Offer saved and pushed to Onboarding, but file download failed.");
    }
  };

  const downloadBlobFile = (blob, fileName) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleUpdateOfferStatus = (offer, newStatus) => {
    if (newStatus === "Sent") {
      executeOfferReleaseAndEmail(offer, { syncEmployeeInfo: offer.syncEmployeeInfo !== false });
      return;
    }
    const nextOffers = offers.map(o => o.id === offer.id
      ? { ...o, status: newStatus }
      : o);
    setOffers(nextOffers);
    persistRemoteState("nexora_offer_letters", nextOffers);
    if (offer.candidateId) {
      const targetCand = candidates.find(c => c.id === offer.candidateId);
      if (targetCand) handleStageChange(targetCand, STAGE_FOR_OFFER[newStatus]);
    }

    syncToOnboarding({ ...offer, status: newStatus });
    onTriggerToast?.(`Offer ${offer.id} marked ${newStatus}.`);
  };

  const handleDownloadOffer = (offer) => {
    const downloadUploaded = () => {
      const mime = offer.uploadedOfferMimeType || "application/pdf";
      const fileName = offer.uploadedOfferFileName || offerFileName(offer);
      downloadBlobFile(base64ToBlob(offer.uploadedOfferBase64, mime), fileName);
    };
    if (offer.uploadedOfferBase64 && (offer.offerSourceMode === "upload" || !offer.salary)) {
      try { downloadUploaded(); }
      catch (err) { console.error(err); onTriggerToast?.("Could not download uploaded offer file."); }
      return;
    }
    try {
      downloadOfferLetter(offer);
    } catch (err) {
      console.error(err);
      if (offer.uploadedOfferBase64) {
        downloadUploaded();
        onTriggerToast?.("Auto-generate PDF failed; downloaded uploaded offer letter fallback.");
      } else {
        onTriggerToast?.("Could not generate the PDF. Edit this offer and upload a custom PDF file.");
      }
    }
  };

  const openPreview = (offer) => {
    const openUploadedPreview = () => {
      const mime = offer.uploadedOfferMimeType || "application/pdf";
      const nameLower = String(offer.uploadedOfferFileName || "").toLowerCase();
      if (mime.includes("pdf") || nameLower.endsWith(".pdf")) {
        const url = URL.createObjectURL(base64ToBlob(offer.uploadedOfferBase64, "application/pdf"));
        setPreview({ offer, url });
      } else {
        handleDownloadOffer(offer);
        onTriggerToast?.(`Downloaded ${offer.uploadedOfferFileName || "offer file"} (browser preview supports PDF directly).`);
      }
    };
    if (offer.uploadedOfferBase64 && (offer.offerSourceMode === "upload" || !offer.salary)) {
      try { openUploadedPreview(); }
      catch (err) { console.error(err); onTriggerToast?.("Could not preview uploaded offer file."); }
      return;
    }
    try {
      const url = URL.createObjectURL(buildOfferPDF(offer).output('blob'));
      setPreview({ offer, url });
    } catch (err) {
      console.error(err);
      if (offer.uploadedOfferBase64) {
        openUploadedPreview();
        onTriggerToast?.("Auto-generate preview failed; showing uploaded offer PDF.");
      } else {
        onTriggerToast?.("Could not generate the preview. Edit this offer and upload a PDF fallback.");
      }
    }
  };

  const closePreview = () => {
    if (preview?.url) URL.revokeObjectURL(preview.url);
    setPreview(null);
  };

  const formBreakup = calculateSalaryBreakup(offerForm.salary);
  const today = todayISO();

  const pipelineCounts = useMemo(() => ({
    openings: jobs.length,
    applied: candidates.filter(c => c.stage === "Applied").length,
    screening: candidates.filter(c => c.stage === "Screening").length,
    shortlisted: candidates.filter(c => c.stage === "Shortlisted").length,
    scheduled: candidates.filter(c => Array.isArray(c.interviews) && c.interviews.some(r => r.status !== "Completed")).length,
    interview: candidates.filter(c => c.stage === "Interview").length,
    feedback: candidates.filter(c => Array.isArray(c.feedbacks) && c.feedbacks.length > 0).length,
    selected: candidates.filter(c => c.stage === "Selected").length,
    offers: candidates.filter(c => String(c.stage || "").startsWith("Offer")).length,
    hired: candidates.filter(c => c.stage === "Hired" || c.stage === "Offer Accepted").length,
  }), [jobs, candidates]);

  const filteredCandidates = useMemo(() => {
    const q = candSearch.trim().toLowerCase();
    return candidates.filter((c) => {
      if (stageFilter !== "All" && c.stage !== stageFilter) return false;
      if (candJobFilter !== "All" && String(c.jobId || "") !== candJobFilter && String(c.role || "") !== candJobFilter) return false;
      if (q) {
        const hay = `${c.name || ""} ${c.email || ""} ${c.role || ""} ${c.id || ""} ${c.experience || ""} ${c.address || ""} ${c.references || ""} ${c.notes || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [candidates, stageFilter, candJobFilter, candSearch]);

  return (
    <div className="hr-admin-page flex flex-col gap-3 w-full min-w-0">
      {/* 10-STEP RECRUITMENT PIPELINE TRACKER */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5">
        {[
          { step: "1. Job Posting", label: "Openings", count: pipelineCounts.openings, onClick: () => setActiveTab("jobs"), active: activeTab === "jobs" },
          { step: "2. Application", label: "Applied", count: pipelineCounts.applied, onClick: () => { setActiveTab("candidates"); setStageFilter("Applied"); }, active: activeTab === "candidates" && stageFilter === "Applied" },
          { step: "3. Screening", label: "Resume Review", count: pipelineCounts.screening, onClick: () => { setActiveTab("candidates"); setStageFilter("Screening"); }, active: activeTab === "candidates" && stageFilter === "Screening" },
          { step: "4. Shortlisting", label: "Shortlisted", count: pipelineCounts.shortlisted, onClick: () => { setActiveTab("candidates"); setStageFilter("Shortlisted"); }, active: activeTab === "candidates" && stageFilter === "Shortlisted" },
          { step: "5. Scheduling", label: "Invites Sent", count: pipelineCounts.scheduled, onClick: () => { setActiveTab("candidates"); setStageFilter("All"); }, active: false },
          { step: "6. Interview", label: "Active Rounds", count: pipelineCounts.interview, onClick: () => { setActiveTab("candidates"); setStageFilter("Interview"); }, active: activeTab === "candidates" && stageFilter === "Interview" },
          { step: "7. Feedback", label: "Evaluated", count: pipelineCounts.feedback, onClick: () => { setActiveTab("candidates"); setStageFilter("Interview"); setPipelineView("table"); }, active: false },
          { step: "8. Selection", label: "Selected", count: pipelineCounts.selected, onClick: () => { setActiveTab("candidates"); setStageFilter("Selected"); }, active: activeTab === "candidates" && stageFilter === "Selected" },
          { step: "9. Offer Letter", label: "Offers", count: pipelineCounts.offers, onClick: () => setActiveTab("offers"), active: activeTab === "offers" },
          { step: "10. Onboarding", label: "Hired & KYC", count: pipelineCounts.hired, onClick: () => navigate("/hr/onboarding"), active: false },
        ].map((item) => (
          <button
            key={item.step}
            type="button"
            onClick={item.onClick}
            className={`px-2.5 py-1.5 rounded-lg border text-left transition cursor-pointer flex flex-col justify-between gap-0.5 min-w-0 ${
              item.active
                ? "border-accent bg-accent/10"
                : "border-line bg-surface/70 hover:border-accent/50"
            }`}
          >
            <div className="text-[9.5px] font-bold uppercase tracking-wide text-accent leading-tight break-words">{item.step}</div>
            <div className="flex items-baseline justify-between gap-1.5">
              <span className="text-[11px] font-semibold text-ink leading-tight break-words">{item.label}</span>
              <span className="text-xs font-num font-bold text-ink shrink-0">{item.count}</span>
            </div>
          </button>
        ))}
      </div>

      {activatedCredentials && (
        <div className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <strong className="text-good block">
              Employee Account Activated —{" "}
              {activatedCredentials.emailSent
                ? `Credentials Emailed to ${activatedCredentials.email}`
                : "Ready to Login"}
            </strong>
            <span className="text-ink">
              {activatedCredentials.name} · ID: <strong>{activatedCredentials.id}</strong> · Email: <strong>{activatedCredentials.email}</strong> · Password: <strong>{activatedCredentials.password}</strong>
            </span>
            {!activatedCredentials.emailSent && activatedCredentials.emailMessage && (
              <span className="block text-[11px] text-muted mt-0.5">{activatedCredentials.emailMessage}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!activatedCredentials.emailSent && activatedCredentials.mailtoUrl && (
              <a
                href={activatedCredentials.mailtoUrl}
                className="px-3 py-1 rounded-lg bg-accent text-on-accent font-semibold cursor-pointer"
              >
                Send Credentials via Mail App ↗
              </a>
            )}
            <button type="button" onClick={() => setActivatedCredentials(null)} className="px-2.5 py-1 rounded-lg bg-surface2 border border-line text-muted hover:text-ink cursor-pointer">Dismiss</button>
          </div>
        </div>
      )}

      {lastPostedJob && activeTab === "jobs" && (
        <div className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <strong className="text-good block">Job Opening Published Live</strong>
            <span className="text-ink">
              <strong>{lastPostedJob.title}</strong> ({lastPostedJob.id}) is now live in Job Openings &amp; on the Public Careers portal.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.open(`/careers?jobId=${encodeURIComponent(lastPostedJob.id)}`, "_blank", "noopener,noreferrer")}
              className="px-3 py-1.5 rounded-lg bg-accent text-on-accent font-semibold cursor-pointer"
            >
              Open in Public Careers ↗
            </button>
            <button
              type="button"
              onClick={async () => {
                await shareCareerLink({ job: lastPostedJob });
                onTriggerToast?.(`Copied direct apply link for "${lastPostedJob.title}".`);
              }}
              className="px-3 py-1.5 rounded-lg bg-surface2 border border-line text-ink font-semibold hover:border-accent cursor-pointer"
            >
              Share Link
            </button>
            <button
              type="button"
              onClick={async () => {
                await openLinkedInJobShare(lastPostedJob);
                onTriggerToast?.(`Opened LinkedIn & copied "${lastPostedJob.title}" post draft.`);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#0A66C2] text-white font-semibold hover:bg-[#004182] cursor-pointer"
            >
              Post to LinkedIn
            </button>
            <button
              type="button"
              onClick={() => setLastPostedJob(null)}
              className="px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-muted hover:text-ink cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {recruitmentSyncError && (
        <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-bad font-medium">
            Could not load some live recruitment data: {recruitmentSyncError}
          </span>
          <button
            type="button"
            onClick={() => syncRecruitment(0)}
            disabled={isSyncingRecruitment}
            className="px-3 py-1 rounded-lg bg-surface2 border border-line text-ink font-semibold hover:border-accent cursor-pointer disabled:opacity-60"
          >
            {isSyncingRecruitment ? "Refreshing..." : "Retry"}
          </button>
        </div>
      )}

      <div className="hr-admin-toolbar">
        {activeTab === "jobs" && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => openJobModal(null)} className="bg-accent text-on-accent px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg cursor-pointer flex items-center gap-1.5 hover:brightness-105 transition">
              <Icon name="briefcase" className="w-4 h-4" /><span>+ Post Job Opening</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await shareCareerLink();
                onTriggerToast?.(`Public Careers link copied: ${res.url}`);
              }}
              className="px-3.5 py-2.5 rounded-xl bg-surface2 border border-line text-xs font-semibold text-ink hover:border-accent cursor-pointer transition"
            >
              Copy Careers Link
            </button>
            <button
              type="button"
              onClick={async () => {
                await openLinkedInJobShare(null);
                onTriggerToast?.("Opened LinkedIn & copied Technomold Careers announcement.");
              }}
              className="px-3.5 py-2.5 rounded-xl bg-[#0A66C2] hover:bg-[#004182] text-white text-xs font-semibold cursor-pointer transition"
            >
              Post Careers on LinkedIn
            </button>
            <button
              type="button"
              onClick={() => window.open("/careers", "_blank", "noopener,noreferrer")}
              className="px-3.5 py-2.5 rounded-xl bg-surface2 border border-line text-xs font-semibold text-accent hover:border-accent cursor-pointer transition"
            >
              View Public Careers Page ↗
            </button>
          </div>
        )}
        {activeTab === "candidates" && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={candSearch}
              onChange={(e) => setCandSearch(e.target.value)}
              placeholder="Screen by name, skill, email..."
              className="bg-surface2 border border-line rounded-xl px-3 py-1.5 text-xs text-ink focus:outline-none focus:border-accent w-48 sm:w-56"
            />
            <select
              value={candJobFilter}
              onChange={(e) => setCandJobFilter(e.target.value)}
              className="bg-surface2 border border-line rounded-xl px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:border-accent cursor-pointer"
            >
              <option value="All" className="hr-admin-modal text-ink">All Job Roles</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id} className="hr-admin-modal text-ink">{j.title}</option>
              ))}
            </select>
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="bg-surface2 border border-line rounded-xl px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:border-accent cursor-pointer"
            >
              <option value="All" className="hr-admin-modal text-ink">All Stages</option>
              {STAGES.map((s) => (
                <option key={s} value={s} className="hr-admin-modal text-ink">{s}</option>
              ))}
            </select>
            <div className="flex bg-surface2/70 p-0.5 rounded-xl border border-line text-xs">
              <button type="button" onClick={() => setPipelineView("board")} className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${pipelineView === "board" ? "bg-accent text-on-accent" : "text-muted hover:text-ink"}`}>Board</button>
              <button type="button" onClick={() => setPipelineView("table")} className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${pipelineView === "table" ? "bg-accent text-on-accent" : "text-muted hover:text-ink"}`}>Table</button>
            </div>
            <button type="button" onClick={handleOpenCandidateModal} className="bg-accent text-on-accent px-4 py-2 rounded-xl text-xs font-semibold shadow-lg cursor-pointer flex items-center gap-1.5 hover:brightness-105 transition">
              <Icon name="users" className="w-4 h-4" /><span>+ Add Candidate</span>
            </button>
          </div>
        )}
        {activeTab === "offers" && (
          <button type="button" onClick={() => openOfferForm()} className="bg-accent text-on-accent px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg cursor-pointer flex items-center gap-1.5 hover:brightness-105 transition">
            <Icon name="file-text" className="w-4 h-4" /><span>+ Create Offer Letter</span>
          </button>
        )}
        <div className="hr-admin-tabs order-first flex flex-wrap bg-surface2/70 p-1 rounded-xl border border-line">
          <button type="button" onClick={() => setActiveTab("jobs")} className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${activeTab === "jobs" ? "bg-accent text-on-accent shadow" : "text-muted hover:text-ink"}`}>Job Openings ({jobs.length})</button>
          <button type="button" onClick={() => setActiveTab("candidates")} className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${activeTab === "candidates" ? "bg-accent text-on-accent shadow" : "text-muted hover:text-ink"}`}>Candidates Pipeline ({candidates.length})</button>
          <button type="button" onClick={() => setActiveTab("offers")} className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${activeTab === "offers" ? "bg-accent text-on-accent shadow" : "text-muted hover:text-ink"}`}>Offer Letters ({offers.length})</button>
          <button
            type="button"
            onClick={() => syncRecruitment(0)}
            disabled={isSyncingRecruitment}
            title="Refresh live recruitment data"
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-accent hover:bg-surface cursor-pointer disabled:opacity-60 transition"
          >
            {isSyncingRecruitment ? "Syncing..." : "↻ Refresh"}
          </button>
        </div>
      </div>

      {/* TAB 1: JOBS */}
      {activeTab === "jobs" && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {jobs.length === 0 ? (
            <div className="col-span-full glass-card p-10 border border-line/80 rounded-2xl text-center text-xs text-muted">
              No open job positions available. Click "+ Post Job Opening" to add one.
            </div>
          ) : (
            jobs.map(job => (
              <div key={job.id} className="glass-card !p-4 border border-line/80 rounded-xl flex flex-col justify-between gap-4">
                <div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[10px] font-mono font-bold text-accent">{job.id}</span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface2 border border-line text-ink">
                        {candidates.filter(c => c.jobId === job.id || c.role === job.title).length} Applicants
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold border bg-emerald-500/15 text-good border-emerald-500/30">Active</span>
                      <button type="button" onClick={() => openJobModal(job)} title="Edit Job Posting" className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold border bg-surface2 text-ink border-line hover:border-accent transition cursor-pointer">Edit</button>
                      <button type="button" onClick={() => handleCloseJob(job)} title="Close & Remove Job Opening" className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold border bg-rose-500/15 text-bad border-rose-500/30 hover:bg-rose-500 hover:text-white transition cursor-pointer">Close</button>
                    </div>
                  </div>
                  <h3 onClick={() => setJobDetailView(job)} className="text-base font-bold text-ink mt-2 hover:text-accent cursor-pointer transition">{job.title}</h3>
                  <p className="text-xs text-muted mt-0.5">
                    {job.dept || job.department} • {job.type || job.employmentType}{job.workMode ? ` • ${job.workMode}` : ""}
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {job.experience && (
                      <span className="px-2 py-0.5 rounded-md bg-surface2 border border-line text-[10.5px] font-medium text-ink">
                        Exp: {job.experience}
                      </span>
                    )}
                    {job.salaryRange && (
                      <span className="px-2 py-0.5 rounded-md bg-surface2 border border-line text-[10.5px] font-medium text-accent">
                        CTC: {job.salaryRange}
                      </span>
                    )}
                    {job.applicationDeadline && (
                      <span className="px-2 py-0.5 rounded-md bg-surface2 border border-line text-[10.5px] text-muted">
                        Apply by: {job.applicationDeadline}
                      </span>
                    )}
                  </div>
                  {job.description && (
                    <p className="text-[11px] text-muted mt-2 line-clamp-2" title={job.description}>
                      <strong className="text-ink">Description:</strong> {job.description}
                    </p>
                  )}
                  {job.eligibilityCriteria && (
                    <p className="text-[11px] text-muted mt-1 line-clamp-2" title={job.eligibilityCriteria}>
                      <strong className="text-ink">Eligibility:</strong> {job.eligibilityCriteria}
                    </p>
                  )}
                  {job.requirements && (
                    <p className="text-[11px] text-muted mt-1 line-clamp-2" title={job.requirements}>
                      <strong className="text-ink">Skills:</strong> {job.requirements}
                    </p>
                  )}
                </div>
                <div className="flex justify-between items-center pt-3 border-t border-line/50 text-xs text-muted gap-2 flex-wrap">
                  <span>📍 {job.location} · <strong className="text-ink">{job.openings} Open</strong></span>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    <button
                      type="button"
                      onClick={() => setJobDetailView(job)}
                      className="px-2.5 py-1 rounded-lg bg-accent/15 border border-accent/30 text-[10.5px] font-semibold text-accent hover:bg-accent hover:text-on-accent cursor-pointer transition"
                    >
                      View Job Details
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await shareCareerLink({ job });
                        onTriggerToast?.(`Copied direct apply link: ${res.url}`);
                      }}
                      className="px-2 py-0.5 rounded-lg bg-surface2 border border-line text-[10.5px] font-semibold text-accent hover:border-accent cursor-pointer"
                    >
                      Share Link
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await openLinkedInJobShare(job);
                        onTriggerToast?.(`Opened LinkedIn & copied "${job.title}" post draft.`);
                      }}
                      className="px-2 py-0.5 rounded-lg bg-[#0A66C2]/15 border border-[#0A66C2]/40 text-[10.5px] font-semibold text-[#0A66C2] hover:bg-[#0A66C2] hover:text-white cursor-pointer transition"
                    >
                      Post LinkedIn
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: CANDIDATES */}
      {activeTab === "candidates" && pipelineView === "board" && (
        <div className="flex gap-3 overflow-x-auto pb-2 items-start">
          {PIPELINE_COLUMNS.map(col => {
            const colCandidates = filteredCandidates.filter(c => col.stages.includes(c.stage));
            return (
              <div key={col.key} className="glass-card !p-3 border border-line/80 rounded-2xl flex flex-col gap-2.5 min-h-[260px] min-w-[265px] w-[265px] shrink-0">
                <div className="flex items-center justify-between pb-2 border-b border-line/50">
                  <span className="text-xs font-bold text-ink">{col.label}</span>
                  <span className="px-2 py-0.5 rounded-full bg-surface2 text-[10px] font-num font-bold text-accent">{colCandidates.length}</span>
                </div>
                <div className="flex flex-col gap-2.5">
                  {colCandidates.length === 0 ? (
                    <div className="py-8 text-center text-[11px] text-muted/70">No candidates</div>
                  ) : (
                    colCandidates.map(c => {
                      const offer = latestOfferFor(c.id, c.email);
                      const nextStage = STAGE_NEXT_STEP[c.stage];
                      return (
                        <div key={c.id} className="p-3 rounded-xl border border-line bg-surface2/50 space-y-2 text-xs">
                          <div>
                            <div className="font-bold text-ink truncate">{c.name}</div>
                            <div className="text-[11px] text-muted truncate">{c.role || "Applicant"}{c.experience ? ` · ${c.experience}` : ""}</div>
                            <div className="text-[10.5px] text-muted truncate">{c.email}{c.phone ? ` · ${c.phone}` : ""}</div>
                            {c.expectedCtc && (
                              <div className="text-[10px] text-muted mt-0.5">Expected CTC: <strong className="text-ink">{c.expectedCtc}</strong></div>
                            )}
                            {c.references && (
                              <div className="text-[10px] text-muted truncate" title={c.references}>Ref: <strong className="text-ink">{c.references}</strong></div>
                            )}
                            <div className="flex flex-wrap gap-1.5 mt-1.5">
                              <button
                                type="button"
                                onClick={() => openCandidateDetail(c)}
                                className="px-2 py-0.5 rounded-md bg-accent/15 border border-accent/30 text-[10px] font-semibold text-accent hover:bg-accent hover:text-on-accent cursor-pointer transition"
                              >
                                View Profile &amp; Resume
                              </button>
                              {c.hasResume && (
                                <button
                                  type="button"
                                  onClick={() => handleDownloadApplicantDoc(c, "resume")}
                                  className="px-2 py-0.5 rounded-md bg-surface border border-line text-[10px] font-semibold text-accent hover:border-accent cursor-pointer"
                                  title={c.resumeFileName || "Download Resume"}
                                >
                                  Resume ↓
                                </button>
                              )}
                              {c.hasCoverLetter && (
                                <button
                                  type="button"
                                  onClick={() => handleDownloadApplicantDoc(c, "cover_letter")}
                                  className="px-2 py-0.5 rounded-md bg-surface border border-line text-[10px] font-semibold text-ink hover:border-accent cursor-pointer"
                                  title={c.coverLetterFileName || "Download Cover Letter"}
                                >
                                  Cover Letter ↓
                                </button>
                              )}
                              {c.resumeUrl && (
                                <a
                                  href={c.resumeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-0.5 rounded-md bg-surface border border-line text-[10px] font-semibold text-muted hover:text-accent"
                                >
                                  Link ↗
                                </a>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${stageBadge(c.stage)}`}>{c.stage}</span>
                            <span className="text-[10.5px] font-num font-semibold text-accent">
                              {c.rating}{Array.isArray(c.interviews) && c.interviews.length > 0 ? ` · ${c.interviews.length} rd` : ""}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5 pt-1 border-t border-line/40">
                            {nextStage && (
                              <button
                                type="button"
                                onClick={() =>
                                  c.stage === "Shortlisted" && nextStage === "Interview"
                                    ? openInviteModal(c, "INTERVIEW")
                                    : handleStageChange(c, nextStage)
                                }
                                className="flex-1 px-2 py-1 rounded-lg bg-accent/15 text-accent border border-accent/30 hover:bg-accent hover:text-on-accent text-[10.5px] font-semibold transition cursor-pointer"
                              >
                                {c.stage === "Screening"
                                  ? "Shortlist →"
                                  : c.stage === "Shortlisted"
                                    ? "Schedule → Interview"
                                    : c.stage === "Interview"
                                      ? "Select ✓"
                                      : `Move → ${nextStage}`}
                              </button>
                            )}
                            {["Applied", "Screening", "Shortlisted", "Interview"].includes(c.stage) && (
                              <button
                                type="button"
                                onClick={() => openInviteModal(c, ["Shortlisted", "Interview"].includes(c.stage) ? "INTERVIEW" : "TECHNICAL_ASSESSMENT")}
                                className="px-2 py-1 rounded-lg bg-surface border border-line text-ink hover:border-accent text-[10.5px] font-semibold transition cursor-pointer"
                                title="Schedule Interview Round or Technical Assessment"
                              >
                                Invite ✉
                              </button>
                            )}
                            {["Shortlisted", "Interview", "Selected"].includes(c.stage) && (
                              <button
                                type="button"
                                onClick={() => openFeedbackModal(c)}
                                className="px-2 py-1 rounded-lg bg-amber-500/15 text-warn border border-amber-500/30 hover:bg-amber-500 hover:text-white text-[10.5px] font-semibold transition cursor-pointer"
                                title="Record Interview Feedback & Score"
                              >
                                Feedback ★
                              </button>
                            )}
                            {!["Hired", "Rejected"].includes(c.stage) && (
                              <button
                                type="button"
                                onClick={() => handleStageChange(c, "Rejected")}
                                className="px-2 py-1 rounded-lg bg-rose-500/15 text-bad border border-rose-500/30 hover:bg-rose-600 hover:text-white text-[10.5px] font-semibold transition cursor-pointer"
                              >
                                Reject
                              </button>
                            )}
                            {["Selected", "Offer"].includes(c.stage) && !offer && (
                              <button
                                type="button"
                                onClick={() => openOfferForm(c)}
                                className="flex-1 px-2 py-1 rounded-lg bg-accent text-on-accent text-[10.5px] font-semibold cursor-pointer"
                              >
                                Generate Offer
                              </button>
                            )}
                            {offer && (
                              <button
                                type="button"
                                onClick={() => openPreview(offer)}
                                className="px-2 py-1 rounded-lg bg-surface2 border border-line text-accent text-[10.5px] font-semibold cursor-pointer"
                              >
                                Offer PDF
                              </button>
                            )}
                            {["Offer Generated", "Offer Sent"].includes(c.stage) && offer && (
                              <button
                                type="button"
                                onClick={() => handleUpdateOfferStatus(offer, "Accepted")}
                                className="px-2 py-1 rounded-lg bg-emerald-500/15 text-good border border-emerald-500/30 text-[10.5px] font-semibold cursor-pointer"
                              >
                                Mark Accepted
                              </button>
                            )}
                            {["Offer Accepted", "Hired"].includes(c.stage) && (() => {
                              const matchedEmp = employeesList.find(
                                e => String(e.email || "").trim().toLowerCase() === String(c.email || "").trim().toLowerCase()
                              );
                              return matchedEmp ? (
                                <button
                                  type="button"
                                  onClick={() => openHireModal(c)}
                                  className="w-full px-2 py-1 rounded-lg bg-emerald-500/15 text-good border border-emerald-500/30 hover:bg-emerald-600 hover:text-white text-[10.5px] font-semibold transition cursor-pointer"
                                >
                                  Activated · {matchedEmp.id} (Email Login)
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openHireModal(c)}
                                  className="w-full px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10.5px] font-semibold hover:brightness-110 cursor-pointer"
                                >
                                  {c.stage === "Hired" ? "Create Login Account" : "Hire & Activate Employee"}
                                </button>
                              );
                            })()}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeTab === "candidates" && pipelineView === "table" && (
        <div className="glass-card border border-line/80 rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface2/60 border-b border-line text-muted uppercase text-[10px] font-semibold">
              <tr>
                <th className="p-4">Candidate ID & Name</th>
                <th className="p-4">Applied Role</th>
                <th className="p-4">Stage</th>
                <th className="p-4">Rating</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/40">
              {filteredCandidates.length === 0 ? (
                <tr><td colSpan={5} className="p-8 text-center text-muted">No candidates in this stage. Click &ldquo;+ Add Candidate&rdquo; to add one.</td></tr>
              ) : filteredCandidates.map(c => {
                const offer = latestOfferFor(c.id, c.email);
                return (
                  <tr key={c.id} className="hover:bg-surface2/30">
                    <td className="p-4">
                      <span className="font-semibold text-ink block">{c.name}</span>
                      <span className="text-[11px] text-muted block">{c.id} • {c.email}</span>
                      {(c.experience || c.references) && (
                        <span className="text-[10.5px] text-muted block mt-0.5">
                          {[c.experience ? `Exp: ${c.experience}` : "", c.references ? `Ref: ${c.references}` : ""].filter(Boolean).join(" · ")}
                        </span>
                      )}
                      {(c.hasResume || c.hasCoverLetter || c.resumeUrl) && (
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {c.hasResume && (
                            <button
                              type="button"
                              onClick={() => handleDownloadApplicantDoc(c, "resume")}
                              className="px-2 py-0.5 rounded-md bg-surface2 border border-line text-[10px] font-semibold text-accent hover:border-accent cursor-pointer"
                            >
                              Resume ↓
                            </button>
                          )}
                          {c.hasCoverLetter && (
                            <button
                              type="button"
                              onClick={() => handleDownloadApplicantDoc(c, "cover_letter")}
                              className="px-2 py-0.5 rounded-md bg-surface2 border border-line text-[10px] font-semibold text-ink hover:border-accent cursor-pointer"
                            >
                              Cover Letter ↓
                            </button>
                          )}
                          {c.resumeUrl && (
                            <a
                              href={c.resumeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-0.5 rounded-md bg-surface2 border border-line text-[10px] font-semibold text-muted hover:text-accent"
                            >
                              Profile ↗
                            </a>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="p-4 text-ink">{c.role}</td>
                    <td className="p-4">
                      <select
                        value={STAGES.includes(c.stage) ? c.stage : "Applied"}
                        onChange={(e) => handleStageChange(c, e.target.value)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border bg-transparent cursor-pointer focus:outline-none ${stageBadge(c.stage)}`}
                      >
                        {STAGES.map(s => <option key={s} value={s} className="hr-admin-modal text-ink">{s}</option>)}
                      </select>
                    </td>
                    <td className="p-4 font-num font-semibold text-accent">{c.rating}</td>
                    <td className="p-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openCandidateDetail(c)}
                        className="px-3 py-1 rounded-lg bg-surface2 border border-line text-ink hover:border-accent font-semibold cursor-pointer"
                      >
                        View Details
                      </button>
                      {["Applied", "Screening", "Shortlisted", "Interview"].includes(c.stage) && (
                        <button
                          type="button"
                          onClick={() => openInviteModal(c, ["Shortlisted", "Interview"].includes(c.stage) ? "INTERVIEW" : "TECHNICAL_ASSESSMENT")}
                          className="px-3 py-1 rounded-lg bg-accent/15 border border-accent/30 text-accent hover:bg-accent hover:text-on-accent font-semibold cursor-pointer transition"
                        >
                          Interview / Test ✉
                        </button>
                      )}
                      {["Shortlisted", "Interview", "Selected"].includes(c.stage) && (
                        <button
                          type="button"
                          onClick={() => openFeedbackModal(c)}
                          className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-warn hover:bg-amber-500 hover:text-white font-semibold cursor-pointer transition"
                        >
                          Feedback ★
                        </button>
                      )}
                      {!["Hired", "Rejected"].includes(c.stage) && (
                        <button
                          type="button"
                          onClick={() => handleStageChange(c, "Rejected")}
                          className="px-3 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-bad hover:bg-rose-600 hover:text-white font-semibold cursor-pointer transition"
                        >
                          Reject
                        </button>
                      )}
                      {offer && (
                        <button type="button" onClick={() => openPreview(offer)} className="px-3 py-1 rounded-lg bg-surface2 border border-line text-accent hover:border-accent font-semibold cursor-pointer">View Offer</button>
                      )}
                      {["Selected", "Offer"].includes(c.stage) && !offer && (
                        <button type="button" onClick={() => openOfferForm(c)} className="px-3 py-1 rounded-lg bg-accent text-on-accent font-semibold cursor-pointer hover:brightness-105">Generate Offer Letter</button>
                      )}
                      {["Offer Accepted", "Hired"].includes(c.stage) && (() => {
                        const matchedEmp = employeesList.find(
                          e => String(e.email || "").trim().toLowerCase() === String(c.email || "").trim().toLowerCase()
                        );
                        return (
                          <button
                            type="button"
                            onClick={() => openHireModal(c)}
                            className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                              matchedEmp
                                ? "bg-emerald-500/15 text-good border border-emerald-500/30 hover:bg-emerald-600 hover:text-white"
                                : "bg-emerald-600 text-white hover:brightness-110"
                            }`}
                          >
                            {matchedEmp ? `Activated · ${matchedEmp.id} (Email Login)` : "Activate Employee"}
                          </button>
                        );
                      })()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: OFFER LETTERS */}
      {activeTab === "offers" && (
        <div className="space-y-3">
          {offerDeliveryBanner && (
            <div className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${offerDeliveryBanner.emailSent ? "border-emerald-500/40 bg-emerald-500/10" : "border-amber-500/40 bg-amber-500/10"}`}>
              <div>
                <strong className={offerDeliveryBanner.emailSent ? "text-good block" : "text-warn block"}>
                  {offerDeliveryBanner.emailSent
                    ? `Offer Letter Emailed to ${offerDeliveryBanner.offer.email}`
                    : `Offer ${offerDeliveryBanner.offer.id} Released in HRMS`}
                </strong>
                <span className="text-ink">
                  {offerDeliveryBanner.message}
                  {offerDeliveryBanner.employeeUpdated && offerDeliveryBanner.employeeId
                    ? ` · Employee ${offerDeliveryBanner.employeeId} profile updated & Offer PDF saved to My Documents.`
                    : ""}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadOffer(offerDeliveryBanner.offer)}
                  className="px-3 py-1.5 rounded-lg bg-surface2 border border-line text-accent font-semibold cursor-pointer"
                >
                  Download PDF
                </button>
                {!offerDeliveryBanner.emailSent && offerDeliveryBanner.mailtoUrl && (
                  <a
                    href={offerDeliveryBanner.mailtoUrl}
                    className="px-3 py-1.5 rounded-lg bg-accent text-on-accent font-semibold cursor-pointer"
                  >
                    Send via Mail App ↗
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setOfferDeliveryBanner(null)}
                  className="px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-muted hover:text-ink cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
          <div className="glass-card border border-line/80 rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface2/60 border-b border-line text-muted uppercase text-[10px] font-semibold">
              <tr>
                <th className="p-4">Offer ID & Candidate</th>
                <th className="p-4">Position & Dept</th>
                <th className="p-4">Annual CTC</th>
                <th className="p-4">Joining / Accept By</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/40">
              {offers.map(offer => {
                const annual = calculateSalaryBreakup(offer.salary).annual;
                const pastDue = ["Generated", "Sent"].includes(offer.status) && offer.acceptBy && offer.acceptBy < today;
                return (
                  <tr key={offer.id} className="hover:bg-surface2/30">
                    <td className="p-4">
                      <span className="font-semibold text-ink block">{offer.candidateName}</span>
                      <span className="text-[11px] text-muted block">{offer.id} • {offer.email}</span>
                      {offer.uploadedOfferFileName && (
                        <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-surface2 border border-line text-[10px] font-semibold text-accent">
                          Uploaded: {offer.uploadedOfferFileName}
                        </span>
                      )}
                    </td>
                    <td className="p-4"><span className="text-ink block">{offer.position}</span><span className="text-[11px] text-muted">{offer.department}</span></td>
                    <td className="p-4 font-num font-semibold text-accent">₹{fmtNum(annual)} p.a.</td>
                    <td className="p-4 text-ink">
                      <span className="block">{fmtDate(offer.joiningDate)}</span>
                      <span className="text-[11px] text-muted">{offer.acceptBy ? `by ${fmtDate(offer.acceptBy)}` : "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border ${offerBadge(offer.status)}`}>{offer.status}</span>
                      {pastDue && <span className="ml-2 text-[10px] font-semibold text-bad">Past due</span>}
                    </td>
                    <td className="p-4 text-right space-x-2 whitespace-nowrap">
                      <button type="button" onClick={() => openPreview(offer)} className="px-3 py-1 rounded-lg bg-surface2 border border-line text-accent hover:border-accent font-semibold cursor-pointer">Preview</button>
                      <button type="button" onClick={() => handleDownloadOffer(offer)} className="px-3 py-1 rounded-lg bg-surface2 border border-line text-accent hover:border-accent font-semibold cursor-pointer">PDF</button>
                      <button
                        type="button"
                        onClick={async () => {
                          const link = `${window.location.origin}/onboarding/upload?id=${encodeURIComponent(offer.candidateId || offer.id)}`;
                          try { await navigator.clipboard.writeText(link); } catch {}
                          onTriggerToast?.(`Copied document upload link for ${offer.candidateName}: ${link}`);
                        }}
                        className="px-3 py-1 rounded-lg bg-surface2 border border-line text-ink hover:border-accent font-semibold cursor-pointer"
                        title="Copy candidate KYC upload link"
                      >
                        Upload Link
                      </button>
                      <button type="button" onClick={() => openOfferForm(null, offer)} className="px-3 py-1 rounded-lg bg-surface2 border border-line text-ink hover:border-accent font-semibold cursor-pointer">Edit</button>
                      <button
                        type="button"
                        disabled={isReleasingOfferId === offer.id}
                        onClick={() => executeOfferReleaseAndEmail(offer, { syncEmployeeInfo: offer.syncEmployeeInfo !== false })}
                        className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:brightness-110 cursor-pointer disabled:opacity-60"
                      >
                        {isReleasingOfferId === offer.id ? "Sending..." : offer.status === "Sent" ? "Resend Mail" : "Release & Send Mail"}
                      </button>
                      <select
                        value={offer.status}
                        onChange={(e) => handleUpdateOfferStatus(offer, e.target.value)}
                        className="bg-surface2 border border-line rounded-lg px-2 py-1 text-xs text-ink focus:outline-none cursor-pointer"
                      >
                        {OFFER_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* MODAL: JOB DETAILS VIEW (HR PREVIEW) */}
      {jobDetailView && (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[9999] flex items-center justify-center p-4"
          onClick={() => setJobDetailView(null)}
        >
          <div
            className="glass-card hr-admin-modal border border-line rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col font-sans"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-surface2/80 border-b border-line p-4 flex justify-between items-start gap-3 shrink-0">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10.5px] font-mono font-bold text-accent">{jobDetailView.id}</span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-good border border-emerald-500/30">Active</span>
                </div>
                <h3 className="font-bold text-base text-ink font-display mt-1">{jobDetailView.title}</h3>
                <p className="text-xs text-muted">
                  {jobDetailView.dept || jobDetailView.department} · {jobDetailView.type || jobDetailView.employmentType} · {jobDetailView.workMode || "On-site"} · {jobDetailView.location}
                </p>
              </div>
              <button type="button" onClick={() => setJobDetailView(null)} className="text-muted hover:text-ink text-xl font-bold px-2 cursor-pointer">×</button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 rounded-xl bg-surface2/50 border border-line">
                  <div className="text-[10px] uppercase text-muted font-semibold">Experience</div>
                  <div className="font-semibold text-ink mt-0.5">{jobDetailView.experience || "Not specified"}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-surface2/50 border border-line">
                  <div className="text-[10px] uppercase text-muted font-semibold">Compensation / CTC</div>
                  <div className="font-semibold text-accent mt-0.5">{jobDetailView.salaryRange || "As per standards"}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-surface2/50 border border-line">
                  <div className="text-[10px] uppercase text-muted font-semibold">Openings</div>
                  <div className="font-semibold text-ink mt-0.5">{jobDetailView.openings} Position{jobDetailView.openings === 1 ? "" : "s"}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-surface2/50 border border-line">
                  <div className="text-[10px] uppercase text-muted font-semibold">Apply By</div>
                  <div className="font-semibold text-ink mt-0.5">{jobDetailView.applicationDeadline || "Open till filled"}</div>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-surface2/40 border border-line space-y-1.5">
                <div className="text-[11px] font-bold text-ink uppercase tracking-wider">Job Description</div>
                <p className="text-ink/90 whitespace-pre-wrap leading-relaxed">{jobDetailView.description || "No job description added yet."}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-surface2/40 border border-line space-y-1.5">
                <div className="text-[11px] font-bold text-ink uppercase tracking-wider">Eligibility Criteria</div>
                <p className="text-ink/90 whitespace-pre-wrap leading-relaxed">{jobDetailView.eligibilityCriteria || "Click Edit Job Details to add formal degree, batch, or experience eligibility criteria."}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-surface2/40 border border-line space-y-1.5">
                <div className="text-[11px] font-bold text-ink uppercase tracking-wider">Required Skills &amp; Qualifications</div>
                <p className="text-ink/90 whitespace-pre-wrap leading-relaxed">{jobDetailView.requirements || "No skills listed yet."}</p>
              </div>
            </div>
            <div className="p-4 border-t border-line bg-surface2/60 flex flex-wrap justify-between items-center gap-2 shrink-0 text-xs">
              <button
                type="button"
                onClick={() => window.open(`/careers?jobId=${encodeURIComponent(jobDetailView.id)}`, "_blank", "noopener,noreferrer")}
                className="px-3.5 py-2 rounded-xl bg-surface2 border border-line text-accent font-semibold hover:border-accent cursor-pointer"
              >
                Preview on Public Careers ↗
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const j = jobDetailView;
                    setJobDetailView(null);
                    openJobModal(j);
                  }}
                  className="px-4 py-2 rounded-xl bg-accent text-on-accent font-semibold cursor-pointer"
                >
                  Edit Job Details
                </button>
                <button type="button" onClick={() => setJobDetailView(null)} className="px-4 py-2 rounded-xl bg-surface2 border border-line text-ink font-semibold cursor-pointer">Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: POST / EDIT JOB */}
      {isJobModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="glass-card hr-admin-modal border border-line rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col font-sans">
            <div className="bg-surface2/80 border-b border-line p-4 flex justify-between items-center shrink-0">
              <h3 className="font-semibold text-sm text-ink font-display">
                {editingJobId ? "Edit Job Opening" : "Post New Job Opening"}
              </h3>
              <button type="button" onClick={() => { setJobError(""); setEditingJobId(""); setIsJobModalOpen(false); }} className="text-muted hover:text-ink text-lg font-bold cursor-pointer">×</button>
            </div>
            <form noValidate onSubmit={handleCreateJob} className="p-5 space-y-3 text-xs overflow-y-auto">
              <div>
                <label className="block font-semibold text-muted mb-1">Job Title *</label>
                <input type="text" required placeholder="e.g. Senior Frontend Developer" value={jobForm.title} onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })} className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Department *</label>
                  <select value={jobForm.dept} onChange={(e) => setJobForm({ ...jobForm, dept: e.target.value })} className={inputCls}>
                    {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Job Type *</label>
                  <select value={jobForm.type} onChange={(e) => setJobForm({ ...jobForm, type: e.target.value })} className={inputCls}>
                    <option value="Full-Time">Full-Time</option>
                    <option value="Part-Time">Part-Time</option>
                    <option value="Contract">Contract</option>
                    <option value="Internship">Internship</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Experience Required *</label>
                  <input
                    type="text"
                    required
                    list="hr-job-exp-presets"
                    placeholder="e.g. 2–4 Years or Fresher"
                    value={jobForm.experience}
                    onChange={(e) => setJobForm({ ...jobForm, experience: e.target.value })}
                    className={inputCls}
                  />
                  <datalist id="hr-job-exp-presets">
                    <option value="Fresher (0–1 Years)" />
                    <option value="1–3 Years" />
                    <option value="3–5 Years" />
                    <option value="5–8 Years" />
                    <option value="8+ Years" />
                  </datalist>
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Work Mode *</label>
                  <select value={jobForm.workMode} onChange={(e) => setJobForm({ ...jobForm, workMode: e.target.value })} className={inputCls}>
                    <option value="On-site">On-site</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="Remote">Remote</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Location *</label>
                  <input type="text" required placeholder="e.g. Hyderabad / Bengaluru" value={jobForm.location} onChange={(e) => setJobForm({ ...jobForm, location: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Openings *</label>
                  <input type="number" min="1" required value={jobForm.openings} onChange={(e) => setJobForm({ ...jobForm, openings: parseInt(e.target.value) || 1 })} className={inputCls} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Salary / CTC Range (optional)</label>
                  <input type="text" placeholder="e.g. 6–10 LPA" value={jobForm.salaryRange} onChange={(e) => setJobForm({ ...jobForm, salaryRange: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Application Deadline (optional)</label>
                  <input type="date" min={today} value={jobForm.applicationDeadline} onChange={(e) => setJobForm({ ...jobForm, applicationDeadline: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">Job Description &amp; Responsibilities *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Describe daily responsibilities, team scope, projects, and key deliverables..."
                  value={jobForm.description}
                  onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">Eligibility Criteria *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="e.g. B.Tech / B.E / MCA in CS or IT (60%+), 1–3 years relevant experience, strong problem-solving, immediate or 30-day notice..."
                  value={jobForm.eligibilityCriteria}
                  onChange={(e) => setJobForm({ ...jobForm, eligibilityCriteria: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">Required Skills &amp; Tech Stack *</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Comma or line separated: React, FastAPI, PostgreSQL, REST APIs, Git..."
                  value={jobForm.requirements}
                  onChange={(e) => setJobForm({ ...jobForm, requirements: e.target.value })}
                  className={inputCls}
                />
              </div>
              {jobError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-bad text-xs font-medium">
                  {jobError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-line">
                <button type="button" disabled={isPostingJob} onClick={() => { setJobError(""); setEditingJobId(""); setIsJobModalOpen(false); }} className="bg-surface2 text-ink px-4 py-2 rounded-xl font-semibold border border-line cursor-pointer disabled:opacity-60">Cancel</button>
                <button type="submit" disabled={isPostingJob} className="bg-accent text-on-accent px-4 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-60">
                  {isPostingJob ? (editingJobId ? "Saving..." : "Posting...") : (editingJobId ? "Save Changes" : "Post Job")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD CANDIDATE */}
      {isCandidateModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="glass-card hr-admin-modal border border-line rounded-2xl shadow-2xl w-full max-w-md overflow-hidden font-sans">
            <div className="bg-surface2/80 border-b border-line p-4 flex justify-between items-center">
              <h3 className="font-semibold text-sm text-ink font-display">Add Candidate to Pipeline</h3>
              <button type="button" onClick={() => setIsCandidateModalOpen(false)} className="text-muted hover:text-ink text-lg font-bold cursor-pointer">×</button>
            </div>
            <form onSubmit={handleCreateCandidate} className="p-5 space-y-3.5 text-xs">
              {jobs.length > 0 && (
                <div>
                  <label className="block font-semibold text-muted mb-1">Job Opening *</label>
                  <select
                    required
                    value={candidateForm.jobId}
                    onChange={(e) => {
                      const selected = jobs.find(j => j.id === e.target.value);
                      setCandidateForm({
                        ...candidateForm,
                        jobId: e.target.value,
                        role: selected?.title || candidateForm.role,
                      });
                    }}
                    className={inputCls}
                  >
                    {jobs.map(j => (
                      <option key={j.id} value={j.id}>{j.title} ({j.dept})</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-semibold text-muted mb-1">Candidate Name *</label>
                <input type="text" required placeholder="e.g. Ananya Reddy" value={candidateForm.name} onChange={(e) => setCandidateForm({ ...candidateForm, name: e.target.value })} className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Email *</label>
                  <input type="email" required placeholder="ananya@example.com" value={candidateForm.email} onChange={(e) => setCandidateForm({ ...candidateForm, email: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Phone</label>
                  <input type="text" placeholder="+91 98765 43210" value={candidateForm.phone} onChange={(e) => setCandidateForm({ ...candidateForm, phone: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Applied Role *</label>
                  <input type="text" required placeholder="UI/UX Designer" value={candidateForm.role} onChange={(e) => setCandidateForm({ ...candidateForm, role: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Stage *</label>
                  <select value={candidateForm.stage} onChange={(e) => setCandidateForm({ ...candidateForm, stage: e.target.value })} className={inputCls}>
                    {ADD_STAGES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Total Experience</label>
                  <input type="text" placeholder="e.g. Fresher or 2.5 Years" value={candidateForm.experience} onChange={(e) => setCandidateForm({ ...candidateForm, experience: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Expected CTC (optional)</label>
                  <input type="text" placeholder="e.g. 8 LPA" value={candidateForm.expectedCtc} onChange={(e) => setCandidateForm({ ...candidateForm, expectedCtc: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">Address (optional)</label>
                <input type="text" placeholder="Residential address / city" value={candidateForm.address} onChange={(e) => setCandidateForm({ ...candidateForm, address: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">References / Referral (optional)</label>
                <input type="text" placeholder="Name, contact, or referral details" value={candidateForm.references} onChange={(e) => setCandidateForm({ ...candidateForm, references: e.target.value })} className={inputCls} />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-line">
                <button type="button" onClick={() => setIsCandidateModalOpen(false)} className="bg-surface2 text-ink px-4 py-2 rounded-xl font-semibold border border-line cursor-pointer">Cancel</button>
                <button type="submit" className="bg-accent text-on-accent px-4 py-2 rounded-xl font-semibold cursor-pointer">Add Candidate</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: GENERATE OFFER LETTER */}
      {isOfferModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="glass-card hr-admin-modal border border-line rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden font-sans flex flex-col max-h-[92vh]">
            <div className="bg-surface2/80 border-b border-line p-4 flex justify-between items-center">
              <h3 className="font-semibold text-sm text-ink font-display">
                {offerForm.id ? `Edit & Release Offer ${offerForm.id}` : "Generate & Release Offer Letter"}
                {offerForm.employeeId ? ` — ${offerForm.employeeId}` : offerForm.candidateId ? ` — ${offerForm.candidateId}` : ""}
              </h3>
              <button type="button" onClick={() => { setOfferFormError(""); setIsOfferModalOpen(false); }} className="text-muted hover:text-ink text-lg font-bold cursor-pointer">×</button>
            </div>
            <form onSubmit={(e) => handleCreateOffer(e, { releaseNow: false })} className="p-5 space-y-3.5 text-xs overflow-y-auto">
              <div className="p-2.5 rounded-xl bg-accent/10 border border-accent/30 text-[11px] text-ink leading-relaxed">
                Standard company template locked: <strong>Additional Benefits</strong>, <strong>Annexure-2 (Terms of Employment)</strong>, and <strong>Annexure-3 Checklist</strong> remain unchanged — only the selected <strong>Person Details</strong> and <strong>Salary / CTC Breakup</strong> update in the generated Offer Letter PDF.
              </div>
              {(employeesList.length > 0 || candidates.length > 0) && (
                <div>
                  <label className="block font-semibold text-muted mb-1">Load Employee or Candidate Info (optional)</label>
                  <select
                    defaultValue=""
                    onChange={(e) => applyRecipientSelection(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">-- Select Employee or Candidate to auto-fill --</option>
                    {employeesList.length > 0 && (
                      <optgroup label="Existing Employees (updates profile on release)">
                        {employeesList.map((emp) => (
                          <option key={emp.id} value={`EMP:${emp.id}`}>
                            {emp.name} ({emp.id}) · {emp.designation || emp.role} · {emp.email}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {candidates.length > 0 && (
                      <optgroup label="Pipeline Candidates">
                        {candidates.map((cand) => (
                          <option key={cand.id} value={`CAND:${cand.id}`}>
                            {cand.name} ({cand.stage}) · {cand.role} · {cand.email}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Candidate Full Name *</label>
                  <input type="text" required value={offerForm.candidateName} onChange={setOF("candidateName")} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Candidate Email *</label>
                  <input type="email" required value={offerForm.email} onChange={setOF("email")} className={inputCls} />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">Candidate Address (optional)</label>
                <input type="text" value={offerForm.address} onChange={setOF("address")} className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Role / Designation *</label>
                  <input type="text" required value={offerForm.position} onChange={setOF("position")} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Department</label>
                  <select value={offerForm.department} onChange={setOF("department")} className={inputCls}>
                    {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Annual CTC (INR / LPA) *</label>
                  <input type="text" required placeholder="e.g. 6.5 LPA" value={offerForm.salary} onChange={setOF("salary")} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Band</label>
                  <input type="text" value={offerForm.band} onChange={setOF("band")} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Level</label>
                  <input type="text" value={offerForm.level} onChange={setOF("level")} className={inputCls} />
                </div>
              </div>

              {formBreakup.annual > 0 && (
                <div className="border border-line rounded-xl overflow-hidden">
                  <div className="bg-surface2/60 px-3 py-1.5 text-[10px] font-semibold text-muted uppercase flex justify-between">
                    <span>Salary breakup preview</span><span>Annual CTC ₹{fmtNum(formBreakup.annual)}</span>
                  </div>
                  <table className="w-full text-[11px]">
                    <tbody className="divide-y divide-line/40">
                      {formBreakup.rows.map((r, i) => (
                        <tr key={i} className={r.total ? "font-bold text-accent" : r.bold ? "font-semibold text-ink" : "text-muted"}>
                          <td className="px-3 py-1">{r.label}</td>
                          <td className="px-3 py-1 text-right">{fmtNum(r.m)}/mo</td>
                          <td className="px-3 py-1 text-right">{fmtNum(r.a)}/yr</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {formBreakup.warning && <p className="px-3 py-2 text-[11px] text-bad border-t border-line">{formBreakup.warning}</p>}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Joining Date *</label>
                  <input type="date" required min={today} value={offerForm.joiningDate} onChange={setOF("joiningDate")} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Accept Offer By * (usually 3-7 days)</label>
                  <input type="date" required min={today} max={offerForm.joiningDate || undefined} value={offerForm.acceptBy} onChange={setOF("acceptBy")} className={inputCls} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Reporting Manager</label>
                  <input type="text" value={offerForm.reportingManager} onChange={setOF("reportingManager")} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Work Location</label>
                  <input type="text" value={offerForm.workLocation} onChange={setOF("workLocation")} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Reporting Time</label>
                  <input type="text" value={offerForm.reportingTime} onChange={setOF("reportingTime")} className={inputCls} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">HR Contact Person *</label>
                  <input type="text" required value={offerForm.signatoryName} onChange={setOF("signatoryName")} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">HR Contact Email</label>
                  <input type="email" value={offerForm.hrEmail || ""} onChange={setOF("hrEmail")} placeholder="sreekanth@moldite.com" className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Signatory Title</label>
                  <input type="text" value={offerForm.signatoryTitle} onChange={setOF("signatoryTitle")} className={inputCls} />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-surface2/50 border border-line space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold text-ink">Offer Letter PDF Source</div>
                    <div className="text-[10.5px] text-muted">
                      Auto-generate standard TechnoMold PDF or upload your own offer file as fallback/custom letter.
                    </div>
                  </div>
                  <div className="flex bg-surface p-0.5 rounded-xl border border-line text-[11px]">
                    <button
                      type="button"
                      onClick={() => setOfferForm((f) => ({ ...f, offerSourceMode: "auto" }))}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${offerForm.offerSourceMode !== "upload" ? "bg-accent text-on-accent" : "text-muted hover:text-ink"}`}
                    >
                      Auto-Generate PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => setOfferForm((f) => ({ ...f, offerSourceMode: "upload" }))}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${offerForm.offerSourceMode === "upload" ? "bg-accent text-on-accent" : "text-muted hover:text-ink"}`}
                    >
                      Upload Offer File
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line/60">
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-dashed border-accent/60 bg-accent/10 hover:bg-accent/20 text-accent font-semibold cursor-pointer transition text-[11px]">
                    <Icon name="upload" className="w-3.5 h-3.5" />
                    <span>{offerForm.uploadedOfferFileName ? "Replace Offer File" : "Upload Offer Letter (PDF / DOC / DOCX, max 5 MB)"}</span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        handleUploadOfferFile(file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {offerForm.uploadedOfferFileName && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-semibold text-good truncate max-w-[220px]" title={offerForm.uploadedOfferFileName}>
                        Attached: {offerForm.uploadedOfferFileName}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setOfferForm((f) => ({
                            ...f,
                            offerSourceMode: "auto",
                            uploadedOfferFileName: "",
                            uploadedOfferMimeType: "",
                            uploadedOfferBase64: "",
                          }))
                        }
                        className="text-bad hover:underline font-semibold cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <label className="flex items-center gap-2 pt-1 text-xs text-ink cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={offerForm.syncEmployeeInfo !== false}
                  onChange={(e) => setOfferForm((f) => ({ ...f, syncEmployeeInfo: e.target.checked }))}
                  className="accent-teal-600"
                />
                <span>Sync updated role, department, CTC &amp; joining date to Employee Profile + deliver PDF to Employee Documents &amp; Notifications</span>
              </label>

              {offerFormError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-bad text-xs font-medium">
                  {offerFormError}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-line">
                <button type="button" disabled={Boolean(isReleasingOfferId)} onClick={() => { setOfferFormError(""); setIsOfferModalOpen(false); }} className="bg-surface2 text-ink px-4 py-2 rounded-xl font-semibold border border-line cursor-pointer disabled:opacity-60">Cancel</button>
                <button type="submit" disabled={Boolean(isReleasingOfferId)} className="bg-surface2 text-accent px-4 py-2 rounded-xl font-semibold border border-accent/40 cursor-pointer disabled:opacity-60">
                  {offerForm.id ? "Save Changes & PDF" : "Save Draft & PDF"}
                </button>
                <button
                  type="button"
                  disabled={Boolean(isReleasingOfferId)}
                  onClick={(e) => handleCreateOffer(e, { releaseNow: true })}
                  className="bg-emerald-600 text-white px-4 py-2 rounded-xl font-semibold cursor-pointer hover:brightness-110 disabled:opacity-60"
                >
                  {isReleasingOfferId ? "Releasing & Sending..." : "Release Offer & Send Mail"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ACTIVATE HIRED EMPLOYEE IN POSTGRESQL */}
      {hireTarget && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="glass-card hr-admin-modal border border-line rounded-2xl shadow-2xl w-full max-w-md overflow-hidden font-sans">
            <div className="bg-surface2/80 border-b border-line p-4 flex justify-between items-center">
              <h3 className="font-semibold text-sm text-ink font-display">
                {hireForm.existingEmployeeId ? `Reset & Email Login (${hireForm.existingEmployeeId})` : "Activate Employee & Create Login"}
              </h3>
              <button type="button" onClick={() => { setIsActivating(false); setHireError(""); setHireTarget(null); }} className="text-muted hover:text-ink text-lg font-bold cursor-pointer">×</button>
            </div>
            <form noValidate onSubmit={handleActivateEmployee} className="p-5 space-y-3 text-xs">
              {hireForm.existingEmployeeId && (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-good text-[11px] font-medium">
                  Account already exists ({hireForm.existingEmployeeId}). Submitting will set the password below and email login credentials to {hireForm.workEmail}.
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Employee ID *</label>
                  <input type="text" required disabled={Boolean(hireForm.existingEmployeeId)} value={hireForm.id} onChange={(e) => setHireForm({ ...hireForm, id: e.target.value })} className={`${inputCls} disabled:opacity-70`} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">System Role *</label>
                  <select value={hireForm.role} onChange={(e) => setHireForm({ ...hireForm, role: e.target.value })} className={inputCls}>
                    <option value="EMPLOYEE">Employee</option>
                    <option value="TEAM_LEAD">Team Lead</option>
                    <option value="MANAGER">Manager</option>
                    <option value="HR">HR</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">Full Name *</label>
                <input type="text" required value={hireForm.name} onChange={(e) => setHireForm({ ...hireForm, name: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">Work / Login Email *</label>
                <input type="email" required value={hireForm.workEmail} onChange={(e) => setHireForm({ ...hireForm, workEmail: e.target.value })} className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Department *</label>
                  <input type="text" required value={hireForm.department} onChange={(e) => setHireForm({ ...hireForm, department: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Designation *</label>
                  <input type="text" required value={hireForm.designation} onChange={(e) => setHireForm({ ...hireForm, designation: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Joining Date</label>
                  <input type="date" value={hireForm.joiningDate} onChange={(e) => setHireForm({ ...hireForm, joiningDate: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Initial Password *</label>
                  <input type="text" required value={hireForm.password} onChange={(e) => setHireForm({ ...hireForm, password: e.target.value })} className={inputCls} />
                </div>
              </div>
              {hireError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-bad text-xs font-medium">
                  {hireError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-line">
                <button type="button" onClick={() => { setIsActivating(false); setHireError(""); setHireTarget(null); }} className="bg-surface2 text-ink px-4 py-2 rounded-xl font-semibold border border-line cursor-pointer">Cancel</button>
                <button type="submit" disabled={isActivating} className="bg-emerald-600 text-white px-4 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-60">
                  {isActivating
                    ? (hireForm.existingEmployeeId ? "Sending..." : "Creating...")
                    : (hireForm.existingEmployeeId ? "Update Password & Email Login" : "Create Employee & Account")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CANDIDATE PROFILE & DOCUMENT VIEWER */}
      {candidateDetail && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center p-2 sm:p-4"
          onClick={closeCandidateDetail}
        >
          <div
            className="glass-card hr-admin-modal border border-line rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-hidden flex flex-col font-sans"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-surface2/90 border-b border-line p-4 flex justify-between items-start gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-semibold text-sm text-ink font-display">
                    {candidateDetail.cand.name}
                  </h3>
                  <span className="text-[10.5px] font-mono text-accent font-semibold">
                    {candidateDetail.cand.id}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${stageBadge(candidateDetail.cand.stage)}`}>
                    {candidateDetail.cand.stage}
                  </span>
                </div>
                <p className="text-xs text-muted mt-0.5">
                  Applied for <strong className="text-ink">{candidateDetail.cand.role || "Open Role"}</strong>
                  {candidateDetail.cand.createdAt ? ` · Applied ${String(candidateDetail.cand.createdAt).slice(0, 10)}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={closeCandidateDetail}
                className="text-muted hover:text-ink text-xl font-bold px-2 cursor-pointer"
              >
                ×
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-surface2/50 border border-line space-y-1.5">
                  <div className="text-[10px] uppercase tracking-wider text-muted font-semibold">Email &amp; Acknowledgement</div>
                  <input
                    type="email"
                    value={ackEmailDraft}
                    onChange={(e) => setAckEmailDraft(e.target.value)}
                    placeholder="candidate@example.com"
                    className="w-full px-2 py-1 rounded-lg bg-surface border border-line text-ink font-semibold text-xs"
                  />
                  <button
                    type="button"
                    disabled={isSendingAck}
                    onClick={handleResendAcknowledgement}
                    className="w-full px-2 py-1 rounded-lg bg-accent/15 border border-accent/30 text-accent hover:bg-accent hover:text-on-accent text-[10.5px] font-semibold cursor-pointer disabled:opacity-60 transition"
                  >
                    {isSendingAck ? "Sending Ack Mail..." : "Send / Resend Ack Mail"}
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-surface2/50 border border-line">
                  <div className="text-[10px] uppercase tracking-wider text-muted font-semibold">Phone</div>
                  <div className="font-semibold text-ink mt-0.5">{candidateDetail.cand.phone || "—"}</div>
                  <div className="text-[10px] uppercase tracking-wider text-muted font-semibold mt-2">Experience</div>
                  <div className="font-semibold text-ink mt-0.5">{candidateDetail.cand.experience || "Not specified"}</div>
                </div>
                <div className="p-3 rounded-xl bg-surface2/50 border border-line">
                  <div className="text-[10px] uppercase tracking-wider text-muted font-semibold">Expected CTC</div>
                  <div className="font-semibold text-accent mt-0.5">{candidateDetail.cand.expectedCtc || "Not specified"}</div>
                  <div className="text-[10px] uppercase tracking-wider text-muted font-semibold mt-2">References</div>
                  <div className="font-semibold text-ink mt-0.5 break-words">{candidateDetail.cand.references || "None provided"}</div>
                </div>
                <div className="p-3 rounded-xl bg-surface2/50 border border-line">
                  <div className="text-[10px] uppercase tracking-wider text-muted font-semibold">Pipeline Stage</div>
                  <select
                    value={STAGES.includes(candidateDetail.cand.stage) ? candidateDetail.cand.stage : "Applied"}
                    onChange={async (e) => {
                      const nextStage = e.target.value;
                      await handleStageChange(candidateDetail.cand, nextStage);
                    }}
                    className="mt-1 w-full px-2 py-1 rounded-lg bg-surface border border-line text-ink font-semibold cursor-pointer"
                  >
                    {STAGES.map((s) => (
                      <option key={s} value={s} className="hr-admin-modal text-ink">{s}</option>
                    ))}
                  </select>
                  {!["Hired", "Rejected"].includes(candidateDetail.cand.stage) && (
                    <div className="mt-1.5 flex flex-col gap-1">
                      {["Applied", "Screening", "Shortlisted", "Interview"].includes(candidateDetail.cand.stage) && (
                        <button
                          type="button"
                          onClick={() => openInviteModal(candidateDetail.cand, ["Shortlisted", "Interview"].includes(candidateDetail.cand.stage) ? "INTERVIEW" : "TECHNICAL_ASSESSMENT")}
                          className="w-full px-2 py-1 rounded-lg bg-accent/15 border border-accent/30 text-accent hover:bg-accent hover:text-on-accent text-[10.5px] font-semibold cursor-pointer transition"
                        >
                          Schedule Interview / Test ✉
                        </button>
                      )}
                      {["Shortlisted", "Interview", "Selected"].includes(candidateDetail.cand.stage) && (
                        <button
                          type="button"
                          onClick={() => openFeedbackModal(candidateDetail.cand)}
                          className="w-full px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-warn hover:bg-amber-500 hover:text-white text-[10.5px] font-semibold cursor-pointer transition"
                        >
                          Record Interview Feedback ★
                        </button>
                      )}
                      {["Selected", "Offer"].includes(candidateDetail.cand.stage) && (
                        <button
                          type="button"
                          onClick={() => {
                            const cand = candidateDetail.cand;
                            closeCandidateDetail();
                            openOfferForm(cand);
                          }}
                          className="w-full px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10.5px] font-semibold cursor-pointer hover:brightness-110 transition"
                        >
                          Generate Offer Letter
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleStageChange(candidateDetail.cand, "Rejected")}
                        className="w-full px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-bad hover:bg-rose-600 hover:text-white text-[10.5px] font-semibold cursor-pointer transition"
                      >
                        Reject Candidate &amp; Email
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {candidateDetail.cand.address && (
                <div className="p-3.5 rounded-xl bg-surface2/40 border border-line space-y-1">
                  <div className="text-[11px] font-bold text-ink">Current / Residential Address</div>
                  <p className="text-muted whitespace-pre-wrap leading-relaxed">{candidateDetail.cand.address}</p>
                </div>
              )}

              {candidateDetail.cand.resumeUrl && (
                <div className="p-3 rounded-xl bg-surface2/40 border border-line flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-muted font-semibold">Resume / Portfolio URL:</span>
                  <a
                    href={candidateDetail.cand.resumeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent font-semibold hover:underline break-all"
                  >
                    {candidateDetail.cand.resumeUrl} ↗
                  </a>
                </div>
              )}

              {candidateDetail.cand.coverLetterText && (
                <div className="p-3.5 rounded-xl bg-surface2/40 border border-line space-y-1">
                  <div className="text-[11px] font-bold text-ink">Cover Letter Message</div>
                  <p className="text-muted whitespace-pre-wrap leading-relaxed">{candidateDetail.cand.coverLetterText}</p>
                </div>
              )}

              {candidateDetail.cand.notes && (
                <div className="p-3.5 rounded-xl bg-surface2/40 border border-line space-y-1">
                  <div className="text-[11px] font-bold text-ink">Application Notes &amp; Skills</div>
                  <p className="text-muted whitespace-pre-wrap leading-relaxed">{candidateDetail.cand.notes}</p>
                </div>
              )}

              {Array.isArray(candidateDetail.cand.interviews) && candidateDetail.cand.interviews.length > 0 && (
                <div className="p-3.5 rounded-xl bg-surface2/40 border border-line space-y-2">
                  <div className="text-[11px] font-bold text-ink">Scheduled Interview Rounds &amp; Assessments</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {candidateDetail.cand.interviews.map((rnd) => (
                      <div key={rnd.id || `${rnd.roundName}-${rnd.scheduledDate}`} className="p-2.5 rounded-lg bg-surface border border-line space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-ink">{rnd.roundName}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[9.5px] font-semibold border ${rnd.status === "Completed" ? "bg-emerald-500/15 text-good border-emerald-500/30" : "bg-sky-500/15 text-accent border-sky-500/30"}`}>
                            {rnd.status || "Scheduled"}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted">
                          {rnd.scheduledDate} · {rnd.scheduledTime} · {rnd.mode}
                        </div>
                        {rnd.interviewer && <div className="text-[11px] text-muted">Panel: <strong className="text-ink">{rnd.interviewer}</strong></div>}
                        {rnd.meetingLink && (
                          <a href={rnd.meetingLink} target="_blank" rel="noopener noreferrer" className="text-[11px] text-accent hover:underline block truncate">
                            {rnd.meetingLink} ↗
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {Array.isArray(candidateDetail.cand.feedbacks) && candidateDetail.cand.feedbacks.length > 0 && (
                <div className="p-3.5 rounded-xl bg-surface2/40 border border-line space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-ink">Interviewer Feedback &amp; Evaluation Scores</span>
                    <span className="text-[11px] font-num font-bold text-accent">Overall: {candidateDetail.cand.rating}</span>
                  </div>
                  <div className="space-y-2">
                    {candidateDetail.cand.feedbacks.map((fb) => (
                      <div key={fb.id || `${fb.roundName}-${fb.createdAt}`} className="p-2.5 rounded-lg bg-surface border border-line space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-ink">{fb.roundName}</span>
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-warn border border-amber-500/30">
                              Score: {fb.score}/5
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface2 text-ink border border-line">
                              {fb.recommendation}
                            </span>
                          </div>
                        </div>
                        <div className="text-[11px] text-muted">Interviewer: <strong className="text-ink">{fb.interviewer}</strong></div>
                        {fb.comments && <p className="text-[11px] text-ink whitespace-pre-wrap">{fb.comments}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(candidateDetail.cand.hasResume || candidateDetail.cand.hasCoverLetter) && (
                <div className="border border-line rounded-xl overflow-hidden bg-surface2/30">
                  <div className="p-3 border-b border-line bg-surface2/70 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      {candidateDetail.cand.hasResume && (
                        <button
                          type="button"
                          onClick={() => loadCandidateDocPreview(candidateDetail.cand, "resume")}
                          className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition ${
                            candidateDetail.docKind === "resume"
                              ? "bg-accent text-on-accent"
                              : "bg-surface border border-line text-ink hover:border-accent"
                          }`}
                        >
                          Preview Resume{candidateDetail.cand.resumeFileName ? ` (${candidateDetail.cand.resumeFileName})` : ""}
                        </button>
                      )}
                      {candidateDetail.cand.hasCoverLetter && (
                        <button
                          type="button"
                          onClick={() => loadCandidateDocPreview(candidateDetail.cand, "cover_letter")}
                          className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition ${
                            candidateDetail.docKind === "cover_letter"
                              ? "bg-accent text-on-accent"
                              : "bg-surface border border-line text-ink hover:border-accent"
                          }`}
                        >
                          Preview Cover Letter{candidateDetail.cand.coverLetterFileName ? ` (${candidateDetail.cand.coverLetterFileName})` : ""}
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {candidateDetail.cand.hasResume && (
                        <button
                          type="button"
                          onClick={() => handleDownloadApplicantDoc(candidateDetail.cand, "resume")}
                          className="px-3 py-1.5 rounded-lg bg-surface border border-line text-accent hover:border-accent font-semibold cursor-pointer"
                        >
                          Download Resume ↓
                        </button>
                      )}
                      {candidateDetail.cand.hasCoverLetter && (
                        <button
                          type="button"
                          onClick={() => handleDownloadApplicantDoc(candidateDetail.cand, "cover_letter")}
                          className="px-3 py-1.5 rounded-lg bg-surface border border-line text-ink hover:border-accent font-semibold cursor-pointer"
                        >
                          Download Cover Letter ↓
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="min-h-[340px] flex items-center justify-center bg-white/95">
                    {candidateDetail.previewLoading ? (
                      <span className="text-slate-600 font-semibold">Loading document preview...</span>
                    ) : candidateDetail.previewUrl ? (
                      <iframe
                        title="Candidate document preview"
                        src={candidateDetail.previewUrl}
                        className="w-full h-[420px] border-0 bg-white"
                      />
                    ) : (
                      <span className="text-slate-600 p-6 text-center max-w-md">
                        {candidateDetail.previewError || "Select a document above to preview or download."}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SHORTLIST / INTERVIEW & TECHNICAL ASSESSMENT INVITE */}
      {inviteTarget && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[10000] flex items-center justify-center p-4">
          <div className="glass-card hr-admin-modal border border-line rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-hidden flex flex-col font-sans">
            <div className="bg-surface2/80 border-b border-line p-4 flex justify-between items-center shrink-0">
              <h3 className="font-semibold text-sm text-ink font-display">
                Intimate Interview / Technical Assessment — {inviteTarget.name}
              </h3>
              <button
                type="button"
                disabled={isSendingInvite}
                onClick={() => setInviteTarget(null)}
                className="text-muted hover:text-ink text-lg font-bold cursor-pointer"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleSendInterviewInvite} className="p-5 space-y-3 text-xs overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Intimation Type *</label>
                  <select
                    value={inviteForm.inviteType}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      const isTest = nextType === "TECHNICAL_ASSESSMENT";
                      setInviteForm((prev) => ({
                        ...prev,
                        inviteType: nextType,
                        roundName: isTest
                          ? "Round 1 — Technical Assessment"
                          : nextType === "INTERVIEW_AND_ASSESSMENT"
                          ? "Technical Assessment + Interview"
                          : "Round 1 — Technical Interview",
                        mode: isTest ? "Online Coding / Technical Test" : "Online / Video Call",
                      }));
                    }}
                    className={inputCls}
                  >
                    <option value="TECHNICAL_ASSESSMENT">Technical Assessment / Coding Test</option>
                    <option value="INTERVIEW">Interview Round (Technical / HR)</option>
                    <option value="INTERVIEW_AND_ASSESSMENT">Interview + Technical Assessment</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Candidate Email *</label>
                  <input
                    type="email"
                    required
                    value={inviteForm.email}
                    onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">Round / Assessment Title *</label>
                <input
                  type="text"
                  required
                  list="hr-round-presets"
                  value={inviteForm.roundName}
                  onChange={(e) => setInviteForm({ ...inviteForm, roundName: e.target.value })}
                  placeholder="e.g. Round 1 — Technical Assessment"
                  className={inputCls}
                />
                <datalist id="hr-round-presets">
                  <option value="Round 1 — Technical Assessment" />
                  <option value="Round 1 — Technical Interview" />
                  <option value="Round 2 — System Design & Coding" />
                  <option value="Round 3 — Managerial & HR Round" />
                </datalist>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    min={today}
                    value={inviteForm.scheduledDate}
                    onChange={(e) => setInviteForm({ ...inviteForm, scheduledDate: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Time *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 11:00 AM IST"
                    value={inviteForm.scheduledTime}
                    onChange={(e) => setInviteForm({ ...inviteForm, scheduledTime: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Mode *</label>
                  <select
                    value={inviteForm.mode}
                    onChange={(e) => setInviteForm({ ...inviteForm, mode: e.target.value })}
                    className={inputCls}
                  >
                    <option value="Online Coding / Technical Test">Online Test</option>
                    <option value="Online / Video Call">Online Video Call</option>
                    <option value="In-Person (Office)">In-Person (Office)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Meeting / Assessment Portal URL</label>
                  <input
                    type="url"
                    placeholder="https://meet.google.com/... or test link"
                    value={inviteForm.meetingLink}
                    onChange={(e) => setInviteForm({ ...inviteForm, meetingLink: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Interviewer / Panel</label>
                  <input
                    type="text"
                    placeholder="e.g. Engineering Lead"
                    value={inviteForm.interviewer}
                    onChange={(e) => setInviteForm({ ...inviteForm, interviewer: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
              {inviteForm.mode === "In-Person (Office)" && (
                <div>
                  <label className="block font-semibold text-muted mb-1">Office Venue / Address</label>
                  <input
                    type="text"
                    placeholder="TechnoMold Office, Hyderabad"
                    value={inviteForm.venue}
                    onChange={(e) => setInviteForm({ ...inviteForm, venue: e.target.value })}
                    className={inputCls}
                  />
                </div>
              )}
              <div>
                <label className="block font-semibold text-muted mb-1">Instructions / Topics</label>
                <textarea
                  rows={3}
                  value={inviteForm.instructions}
                  onChange={(e) => setInviteForm({ ...inviteForm, instructions: e.target.value })}
                  placeholder="Duration, syllabus/topics, coding environment or ID proof notes..."
                  className={inputCls}
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-ink cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={inviteForm.moveToInterview}
                  onChange={(e) => setInviteForm({ ...inviteForm, moveToInterview: e.target.checked })}
                  className="accent-teal-600"
                />
                <span>Move candidate stage to <strong>Interview</strong> after sending mail</span>
              </label>
              {inviteError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-bad text-xs font-medium">
                  {inviteError}
                </div>
              )}
              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  disabled={isSendingInvite}
                  onClick={() => setInviteTarget(null)}
                  className="bg-surface2 text-ink px-4 py-2 rounded-xl font-semibold border border-line cursor-pointer disabled:opacity-60"
                >
                  Cancel
                </button>
                {inviteTarget.stage === "Screening" && (
                  <button
                    type="button"
                    disabled={isSendingInvite}
                    onClick={async () => {
                      await handleStageChange(inviteTarget, "Interview");
                      setInviteTarget(null);
                    }}
                    className="bg-surface2 text-muted hover:text-ink px-3 py-2 rounded-xl font-semibold border border-line cursor-pointer disabled:opacity-60"
                  >
                    Move Without Mail
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSendingInvite}
                  className="bg-accent text-on-accent px-4 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-60"
                >
                  {isSendingInvite ? "Sending Mail..." : "Send Interview / Test Mail"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: INTERVIEW FEEDBACK & EVALUATION SCORE */}
      {feedbackTarget && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[10000] flex items-center justify-center p-4">
          <div className="glass-card hr-admin-modal border border-line rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-hidden flex flex-col font-sans">
            <div className="bg-surface2/80 border-b border-line p-4 flex justify-between items-center shrink-0">
              <h3 className="font-semibold text-sm text-ink font-display">
                Interview Feedback &amp; Score — {feedbackTarget.name}
              </h3>
              <button
                type="button"
                disabled={isSubmittingFeedback}
                onClick={() => setFeedbackTarget(null)}
                className="text-muted hover:text-ink text-lg font-bold cursor-pointer"
              >
                ×
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Interview Round *</label>
                  <input
                    type="text"
                    required
                    value={feedbackForm.roundName}
                    onChange={(e) => setFeedbackForm({ ...feedbackForm, roundName: e.target.value })}
                    placeholder="e.g. Technical Round, HR Round, Managerial"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Interviewer Name</label>
                  <input
                    type="text"
                    value={feedbackForm.interviewer}
                    onChange={(e) => setFeedbackForm({ ...feedbackForm, interviewer: e.target.value })}
                    placeholder="Panel member name"
                    className={inputCls}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Evaluation Score (1–5) *</label>
                  <select
                    value={feedbackForm.score}
                    onChange={(e) => setFeedbackForm({ ...feedbackForm, score: Number(e.target.value) })}
                    className={inputCls}
                  >
                    <option value={5}>5 / 5 — Exceptional</option>
                    <option value={4}>4 / 5 — Strong</option>
                    <option value={3}>3 / 5 — Satisfactory</option>
                    <option value={2}>2 / 5 — Below Bar</option>
                    <option value={1}>1 / 5 — Not Suitable</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Recommendation *</label>
                  <select
                    value={feedbackForm.recommendation}
                    onChange={(e) => setFeedbackForm({ ...feedbackForm, recommendation: e.target.value })}
                    className={inputCls}
                  >
                    <option value="Strong Hire">Strong Hire</option>
                    <option value="Hire">Hire</option>
                    <option value="Proceed Next Round">Proceed Next Round</option>
                    <option value="Hold">Hold</option>
                    <option value="Reject">Reject</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">Feedback &amp; Technical Notes</label>
                <textarea
                  rows={4}
                  value={feedbackForm.comments}
                  onChange={(e) => setFeedbackForm({ ...feedbackForm, comments: e.target.value })}
                  placeholder="Summarize technical depth, problem solving, communication, and cultural fit..."
                  className={inputCls}
                />
              </div>
              {feedbackError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-bad text-xs font-medium">
                  {feedbackError}
                </div>
              )}
              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  disabled={isSubmittingFeedback}
                  onClick={() => setFeedbackTarget(null)}
                  className="bg-surface2 text-ink px-3.5 py-2 rounded-xl font-semibold border border-line cursor-pointer disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSubmittingFeedback}
                  onClick={() => handleSubmitFeedback("Rejected")}
                  className="bg-rose-500/15 text-bad border border-rose-500/30 hover:bg-rose-600 hover:text-white px-3.5 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-60 transition"
                >
                  Save &amp; Reject
                </button>
                <button
                  type="button"
                  disabled={isSubmittingFeedback}
                  onClick={() => handleSubmitFeedback("")}
                  className="bg-surface2 text-ink hover:border-accent px-3.5 py-2 rounded-xl font-semibold border border-line cursor-pointer disabled:opacity-60"
                >
                  {isSubmittingFeedback ? "Saving..." : "Save Feedback"}
                </button>
                <button
                  type="button"
                  disabled={isSubmittingFeedback}
                  onClick={() => handleSubmitFeedback("Selected")}
                  className="bg-emerald-600 hover:brightness-110 text-white px-4 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-60"
                >
                  {isSubmittingFeedback ? "Saving..." : "Save & Select Candidate ✓"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: REJECT CANDIDATE & AUTO-EMAIL */}
      {rejectTarget && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[10000] flex items-center justify-center p-4">
          <div className="glass-card hr-admin-modal border border-line rounded-2xl shadow-2xl w-full max-w-md overflow-hidden font-sans">
            <div className="bg-surface2/80 border-b border-line p-4 flex justify-between items-center">
              <h3 className="font-semibold text-sm text-ink font-display">
                Reject Candidate ({rejectTarget.stage})
              </h3>
              <button
                type="button"
                disabled={isRejecting}
                onClick={() => setRejectTarget(null)}
                className="text-muted hover:text-ink text-lg font-bold cursor-pointer"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleConfirmReject} className="p-5 space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-ink leading-relaxed">
                Moving <strong>{rejectTarget.name}</strong> from <strong>{rejectTarget.stage}</strong> to{" "}
                <strong className="text-bad">Rejected</strong> will automatically send a regret email
                (&ldquo;unfortunately you have not been selected&rdquo;) to{" "}
                <strong>{rejectEmailDraft || rejectTarget.email}</strong>.
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">
                  Recipient Email (verify or fix typos before sending) *
                </label>
                <input
                  type="email"
                  required
                  value={rejectEmailDraft}
                  onChange={(e) => setRejectEmailDraft(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block font-semibold text-muted mb-1">
                  Optional HR Feedback / Reason (included in email if filled)
                </label>
                <textarea
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Looking for stronger hands-on FastAPI / PostgreSQL production experience..."
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  disabled={isRejecting}
                  onClick={() => setRejectTarget(null)}
                  className="bg-surface2 text-ink px-4 py-2 rounded-xl font-semibold border border-line cursor-pointer disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRejecting}
                  className="bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-60"
                >
                  {isRejecting ? "Rejecting & Emailing..." : "Reject & Send Mail"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: PDF PREVIEW */}
      {preview && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center p-2 sm:p-4">
          <div className="hr-admin-modal border border-line rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col h-[92vh]">
            <div className="bg-surface2/90 border-b border-line p-4 flex justify-between items-center gap-3">
              <h3 className="font-semibold text-sm text-ink font-display flex items-center gap-2 min-w-0">
                <Icon name="file-text" className="w-4 h-4 text-accent shrink-0" />
                <span className="truncate">{preview.offer.id} — {preview.offer.candidateName} ({preview.offer.position})</span>
              </h3>
              <div className="flex items-center gap-2 shrink-0">
                <a href={preview.url} download={preview.offer.uploadedOfferFileName || offerFileName(preview.offer)} className="bg-accent text-on-accent px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer shadow">Download PDF</a>
                <button type="button" onClick={closePreview} className="text-muted hover:text-ink text-xl font-bold px-2 cursor-pointer">×</button>
              </div>
            </div>
            <iframe title="Offer letter preview" src={preview.url} className="flex-1 w-full bg-white" />
          </div>
        </div>
      )}
    </div>
  );
}

export default Recruitment;