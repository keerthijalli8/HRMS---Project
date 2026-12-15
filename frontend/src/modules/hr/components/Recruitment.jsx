import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiClient, hasBackendSession } from '../../../api/index.js';
import { Icon } from './Icon.jsx';
import { logEvent } from '../services/auditService.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import { syncEmployeesFromApi, generateNextEmployeeId } from '../services/employeeStore.js';
import {
  calculateSalaryBreakup,
  buildOfferPDF,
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

const STAGES = ["Applied", "Screening", "Interview", "Offer", "Offer Generated", "Offer Sent", "Offer Accepted", "Offer Declined", "Offer Expired", "Hired"];
const ADD_STAGES = ["Applied", "Screening", "Interview", "Offer", "Hired"];
const OFFER_STATUSES = ["Generated", "Sent", "Accepted", "Declined", "Expired"];
const DEPARTMENTS = ["Engineering", "Product & Design", "HR & Operations", "Sales & Marketing"];

const STAGE_NEXT_STEP = {
  Applied: "Screening",
  Screening: "Interview",
  Interview: "Offer",
  "Offer Accepted": "Hired",
};

const PIPELINE_COLUMNS = [
  { key: "Applied", label: "Applied", stages: ["Applied"] },
  { key: "Screening", label: "Screening", stages: ["Screening"] },
  { key: "Interview", label: "Interview", stages: ["Interview"] },
  { key: "Offer", label: "Offer Stage", stages: ["Offer", "Offer Generated", "Offer Sent", "Offer Accepted", "Offer Declined", "Offer Expired"] },
  { key: "Hired", label: "Hired", stages: ["Hired"] },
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
  reportingManager: "", acceptBy: "", signatoryName: "", signatoryTitle: "", candidateId: "",
  generatedOn: todayISO(), sentOn: "",
  ...o,
  status: o.status === "Draft" ? "Generated" : o.status
});

const stageBadge = (stage) => {
  if (stage === "Hired" || stage === "Offer Accepted") return "bg-emerald-500/15 text-good border-emerald-500/30";
  if (stage === "Offer Declined" || stage === "Offer Expired") return "bg-rose-500/15 text-bad border-rose-500/30";
  if (stage.startsWith("Offer")) return "bg-amber-500/15 text-warn border-amber-500/30";
  return "bg-sky-500/15 text-accent border-sky-500/30";
};

const offerBadge = (status) => {
  if (status === "Accepted") return "bg-emerald-500/15 text-good border-emerald-500/30";
  if (status === "Declined" || status === "Expired") return "bg-rose-500/15 text-bad border-rose-500/30";
  if (status === "Generated") return "bg-amber-500/15 text-warn border-amber-500/30";
  return "bg-sky-500/15 text-accent border-sky-500/30";
};

const blankOfferForm = () => {
  let sig = { name: "R . Vinay", title: "HR Manager" };
  try {
    const saved = JSON.parse(localStorage.getItem('nexora_offer_signatory') || 'null');
    if (saved) sig = saved;
  } catch {}
  return {
    candidateId: "", candidateName: "", email: "", address: "",
    position: "", department: "Engineering", band: "Band 5", level: "Level 5",
    salary: "", joiningDate: "", acceptBy: "", reportingManager: "",
    workLocation: "Hyderabad", reportingTime: "12:00 pm",
    signatoryName: sig.name, signatoryTitle: sig.title
  };
};

export function Recruitment({ currentUser, onTriggerToast }) {
  const backend = hasBackendSession();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState("candidates");
  const [pipelineView, setPipelineView] = useState("board"); // "board" | "table"
  const [stageFilter, setStageFilter] = useState("All");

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
  const [activatedCredentials, setActivatedCredentials] = useState(null);

  const [jobForm, setJobForm] = useState({ title: "", dept: "Engineering", type: "Full-Time", location: "Hyderabad", openings: 1 });
  const [candidateForm, setCandidateForm] = useState({ jobId: "", name: "", role: "", email: "", phone: "", stage: "Applied", rating: "4.5/5", expectedCtc: "" });
  const [offerForm, setOfferForm] = useState(blankOfferForm);

  const persistRemoteState = (key, value) => {
    if (!hasBackendSession()) return;
    apiClient.put(`/state/${encodeURIComponent(key)}`, { value }).catch(() => {});
  };

  useEffect(() => {
    if (!hasBackendSession()) return;
    let active = true;
    const syncRecruitment = () =>
      Promise.all([
        apiClient.get('/v1/recruitment/jobs'),
        apiClient.get('/v1/recruitment/applicants'),
        apiClient.get('/state/').catch(() => ({ data: {} })),
      ])
        .then(([jobsRes, appsRes, stateRes]) => {
          if (!active) return;
          if (Array.isArray(jobsRes?.data)) setJobs(jobsRes.data);
          if (Array.isArray(appsRes?.data)) setCandidates(appsRes.data);
          const rawOffers = stateRes?.data?.nexora_offer_letters;
          if (rawOffers) {
            try {
              const parsed = typeof rawOffers === 'string' ? JSON.parse(rawOffers) : rawOffers;
              if (Array.isArray(parsed)) setOffers(parsed.map(normalizeOffer));
            } catch {}
          }
        })
        .catch(() => {});

    syncRecruitment();
    const unsub = subscribeLiveSync(['recruitment', 'state'], syncRecruitment);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (searchParams.get('action') === 'new-job') {
      setActiveTab('jobs');
      setIsJobModalOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => { localStorage.setItem('nexora_jobs', JSON.stringify(jobs)); }, [jobs]);
  useEffect(() => { localStorage.setItem('nexora_candidates', JSON.stringify(candidates)); }, [candidates]);
  useEffect(() => { localStorage.setItem('nexora_offer_letters', JSON.stringify(offers)); }, [offers]);

  // Sync offer & candidate to Onboarding Dashboard with Document Upload Portal Link & Placeholder Docs
  const syncToOnboarding = (offer) => {
    try {
      const annual = calculateSalaryBreakup(offer.salary).annual || offer.salary;
      const portalLink = `https://technomold.in/onboarding/upload?id=${offer.candidateId || offer.id}`;

      const onboardingRecord = {
        id: offer.candidateId || `EMP-${Date.now().toString().slice(-4)}`,
        employeeId: `EMP-${Date.now().toString().slice(-4)}`,
        name: offer.candidateName,
        email: offer.email,
        role: offer.position,
        dept: offer.department,
        annualCTC: String(annual),
        joiningDate: offer.joiningDate,
        isOfferAccepted: offer.status === "Accepted",
        uploadPortalLink: portalLink,
        // Candidate uploaded documents will populate here
        documents: [
          { key: 'govt_id', label: 'Aadhaar / Government ID', status: 'Pending', fileName: 'aadhaar_proof.pdf' },
          { key: 'pan_card', label: 'PAN Card', status: 'Pending', fileName: 'pan_card.pdf' },
          { key: 'education', label: 'Educational Certificates', status: 'Pending', fileName: 'degree_certificate.pdf' },
          { key: 'bank_proof', label: 'Bank Account & Cancelled Cheque', status: 'Pending', fileName: 'bank_details.pdf' }
        ],
        isAllApproved: false,
        isAppointmentReleased: false
      };

      const existingOnboarding = JSON.parse(localStorage.getItem("hrms_registered_users") || "[]");
      const filtered = existingOnboarding.filter(e => e.email !== offer.email);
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

  const handleCreateJob = async (e) => {
    e.preventDefault();
    if (hasBackendSession()) {
      try {
        const res = await apiClient.post('/v1/recruitment/jobs', {
          title: jobForm.title.trim(),
          department: jobForm.dept,
          location: jobForm.location,
          employmentType: jobForm.type,
          openings: Number(jobForm.openings) || 1,
        });
        const createdJob = res?.data || { id: res?.id || nextId("JOB", jobs), ...jobForm, status: "Active" };
        setJobs(prev => [createdJob, ...prev]);
        audit({ action: "post_job", description: `Posted job ${createdJob.title} (${createdJob.id})` });
        setIsJobModalOpen(false);
        setJobForm({ title: "", dept: "Engineering", type: "Full-Time", location: "Hyderabad", openings: 1 });
        onTriggerToast?.("New job opening saved to database.");
      } catch (err) {
        onTriggerToast?.(err?.data?.message || err?.message || "Failed to post job opening.");
      }
      return;
    }
    const tempId = nextId("JOB", jobs);
    const newJob = { id: tempId, ...jobForm, status: "Active" };
    setJobs(prev => [newJob, ...prev]);
    setIsJobModalOpen(false);
    setJobForm({ title: "", dept: "Engineering", type: "Full-Time", location: "Hyderabad", openings: 1 });
    onTriggerToast?.("New job opening posted successfully.");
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
        setIsJobModalOpen(true);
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
          stage: candidateForm.stage,
        });
        const newCand = res?.data || { id: res?.id || nextId("CAND", candidates), ...candidateForm, jobId: targetJobId };
        setCandidates(prev => [newCand, ...prev]);
        audit({ action: "add_candidate", description: `Added candidate ${newCand.name} (${newCand.id})` });
        setIsCandidateModalOpen(false);
        setCandidateForm({ jobId: "", name: "", role: "", email: "", phone: "", stage: "Applied", rating: "4.5/5", expectedCtc: "" });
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
    setCandidateForm({ jobId: "", name: "", role: "", email: "", phone: "", stage: "Applied", rating: "4.5/5", expectedCtc: "" });
    onTriggerToast?.("Candidate added successfully.");
  };

  const handleStageChange = async (cand, stage) => {
    if (hasBackendSession() && String(cand.id).startsWith('APP_')) {
      try {
        await apiClient.patch(`/v1/recruitment/applicants/${encodeURIComponent(cand.id)}`, { stage });
      } catch (err) {
        onTriggerToast?.(err?.data?.message || err?.message || "Failed to update candidate stage.");
        return;
      }
    }
    setCandidates(prev => prev.map(c => c.id === cand.id ? { ...c, stage } : c));
    onTriggerToast?.(`${cand.name} moved to "${stage}".`);
  };

  const latestOfferFor = (candId, email = "") =>
    offers.find(o => (candId && o.candidateId === candId) || (email && o.email?.toLowerCase() === email.toLowerCase()));

  const openHireModal = (cand) => {
    const matchedOffer = latestOfferFor(cand.id, cand.email);
    const matchedJob = jobs.find(j => j.id === cand.jobId || j.title === cand.role);
    setHireTarget(cand);
    setHireForm({
      id: generateNextEmployeeId(),
      name: cand.name || "",
      workEmail: (cand.email || "").toLowerCase(),
      department: matchedOffer?.department || matchedJob?.dept || matchedJob?.department || "Engineering",
      designation: matchedOffer?.position || cand.role || "Software Engineer",
      phone: cand.phone || "",
      joiningDate: matchedOffer?.joiningDate || todayISO(),
      password: "Employee@123",
      role: "EMPLOYEE",
    });
  };

  const handleActivateEmployee = async (e) => {
    e.preventDefault();
    if (!hireTarget || isActivating) return;
    setIsActivating(true);
    try {
      if (hasBackendSession()) {
        await apiClient.post('/v1/employees', {
          id: hireForm.id.trim().toUpperCase(),
          name: hireForm.name.trim(),
          workEmail: hireForm.workEmail.trim().toLowerCase(),
          department: hireForm.department,
          designation: hireForm.designation.trim(),
          role: hireForm.role,
          phone: hireForm.phone.trim() || undefined,
          joiningDate: hireForm.joiningDate || undefined,
          password: hireForm.password.trim() || "Employee@123",
          profile: { type: "Full-Time", status: "Active" },
        });
        await handleStageChange(hireTarget, "Hired");
        syncEmployeesFromApi().catch(() => {});
      } else {
        setCandidates(prev => prev.map(c => c.id === hireTarget.id ? { ...c, stage: "Hired" } : c));
      }
      setActivatedCredentials({
        id: hireForm.id.trim().toUpperCase(),
        name: hireForm.name.trim(),
        email: hireForm.workEmail.trim().toLowerCase(),
        password: hireForm.password.trim() || "Employee@123",
      });
      setHireTarget(null);
      onTriggerToast?.(`${hireForm.name} activated as ${hireForm.id.trim().toUpperCase()}!`);
    } catch (err) {
      onTriggerToast?.(err?.data?.message || err?.message || "Failed to create employee record.");
    } finally {
      setIsActivating(false);
    }
  };

  const openOfferForm = (cand = null) => {
    const base = blankOfferForm();
    if (cand) {
      const job = jobs.find(j => j.title === cand.role);
      setOfferForm({
        ...base,
        candidateId: cand.id,
        candidateName: cand.name,
        email: cand.email || "",
        position: cand.role || "",
        department: job?.dept || base.department,
        workLocation: (job?.location || "Hyderabad").split("/")[0].trim(),
        salary: cand.expectedCtc || ""
      });
    } else {
      setOfferForm(base);
    }
    setIsOfferModalOpen(true);
  };

  const handleCreateOffer = (e) => {
    e.preventDefault();
    const b = calculateSalaryBreakup(offerForm.salary);
    if (!b.annual) { onTriggerToast?.("Enter a valid CTC, e.g. 6.5 LPA or 6,50,000."); return; }
    if (b.warning) { onTriggerToast?.(b.warning); return; }
    if (offerForm.acceptBy > offerForm.joiningDate) { onTriggerToast?.("Accept-by date must be on or before the joining date."); return; }

    const newOffer = {
      ...offerForm,
      id: nextId("OFF-2026", offers),
      status: "Generated",
      generatedOn: todayISO(),
      sentOn: ""
    };

    const nextOffers = [newOffer, ...offers];
    setOffers(nextOffers);
    persistRemoteState("nexora_offer_letters", nextOffers);
    if (newOffer.candidateId) {
      const targetCand = candidates.find(c => c.id === newOffer.candidateId);
      if (targetCand) handleStageChange(targetCand, STAGE_FOR_OFFER.Generated);
    }

    // Push to Onboarding along with Document Upload Link
    syncToOnboarding(newOffer);

    try {
      localStorage.setItem('nexora_offer_signatory', JSON.stringify({ name: newOffer.signatoryName, title: newOffer.signatoryTitle }));
    } catch {}
    setIsOfferModalOpen(false);
    setOfferForm(blankOfferForm());
    setActiveTab("offers");

    try {
      downloadOfferLetter(newOffer);
      onTriggerToast?.(`Offer ${newOffer.id} generated with Document Upload Link & pushed to Onboarding!`);
    } catch (err) {
      console.error(err);
      onTriggerToast?.("Offer saved and pushed to Onboarding, but PDF download failed.");
    }
  };

  const handleUpdateOfferStatus = (offer, newStatus) => {
    const nextOffers = offers.map(o => o.id === offer.id
      ? { ...o, status: newStatus, sentOn: newStatus === "Sent" ? todayISO() : o.sentOn }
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
    try { downloadOfferLetter(offer); }
    catch (err) { console.error(err); onTriggerToast?.("Could not generate the PDF."); }
  };

  const openPreview = (offer) => {
    try {
      const url = URL.createObjectURL(buildOfferPDF(offer).output('blob'));
      setPreview({ offer, url });
    } catch (err) {
      console.error(err);
      onTriggerToast?.("Could not generate the preview.");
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
    screening: candidates.filter(c => ["Applied", "Screening"].includes(c.stage)).length,
    interview: candidates.filter(c => c.stage === "Interview").length,
    offers: candidates.filter(c => String(c.stage || "").startsWith("Offer")).length,
    hired: candidates.filter(c => c.stage === "Hired" || c.stage === "Offer Accepted").length,
  }), [jobs, candidates]);

  const filteredCandidates = useMemo(() => {
    if (stageFilter === "All") return candidates;
    return candidates.filter(c => c.stage === stageFilter);
  }, [candidates, stageFilter]);

  return (
    <div className="hr-admin-page flex flex-col gap-3 w-full min-w-0">
      {/* HIRING PIPELINE OVERVIEW BAR */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {[
          { step: "1. Requisitions", label: "Job Openings", count: pipelineCounts.openings, onClick: () => setActiveTab("jobs"), active: activeTab === "jobs" },
          { step: "2. Screening", label: "Applied & Screen", count: pipelineCounts.screening, onClick: () => { setActiveTab("candidates"); setStageFilter("All"); }, active: activeTab === "candidates" && stageFilter === "All" },
          { step: "3. Interview", label: "In Interview", count: pipelineCounts.interview, onClick: () => { setActiveTab("candidates"); setStageFilter("Interview"); }, active: activeTab === "candidates" && stageFilter === "Interview" },
          { step: "4. Offer", label: "Offer Pipeline", count: pipelineCounts.offers, onClick: () => setActiveTab("offers"), active: activeTab === "offers" },
          { step: "5. Onboarding", label: "KYC & Activation", count: pipelineCounts.hired, onClick: () => navigate("/hr/onboarding"), active: false },
        ].map((item) => (
          <button
            key={item.step}
            type="button"
            onClick={item.onClick}
            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
              item.active
                ? "border-accent bg-accent/10"
                : "border-line bg-surface/70 hover:border-accent/50"
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-accent">{item.step}</div>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-xs font-semibold text-ink">{item.label}</span>
              <span className="text-base font-num font-bold text-ink">{item.count}</span>
            </div>
          </button>
        ))}
      </div>

      {activatedCredentials && (
        <div className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <strong className="text-good block">Employee Account Activated — Ready to Login</strong>
            <span className="text-ink">
              {activatedCredentials.name} · ID: <strong>{activatedCredentials.id}</strong> · Email: <strong>{activatedCredentials.email}</strong> · Password: <strong>{activatedCredentials.password}</strong>
            </span>
          </div>
          <button type="button" onClick={() => setActivatedCredentials(null)} className="px-2.5 py-1 rounded-lg bg-surface2 border border-line text-muted hover:text-ink cursor-pointer">Dismiss</button>
        </div>
      )}

      <div className="hr-admin-toolbar">
        {activeTab === "jobs" && (
          <button type="button" onClick={() => setIsJobModalOpen(true)} className="bg-accent text-on-accent px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg cursor-pointer flex items-center gap-1.5 hover:brightness-105 transition">
            <Icon name="briefcase" className="w-4 h-4" /><span>+ Post Job Opening</span>
          </button>
        )}
        {activeTab === "candidates" && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-surface2/70 p-0.5 rounded-xl border border-line text-xs">
              <button type="button" onClick={() => setPipelineView("board")} className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${pipelineView === "board" ? "bg-accent text-on-accent" : "text-muted hover:text-ink"}`}>Board</button>
              <button type="button" onClick={() => setPipelineView("table")} className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${pipelineView === "table" ? "bg-accent text-on-accent" : "text-muted hover:text-ink"}`}>Table</button>
            </div>
            <button type="button" onClick={handleOpenCandidateModal} className="bg-accent text-on-accent px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg cursor-pointer flex items-center gap-1.5 hover:brightness-105 transition">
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
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold border bg-emerald-500/15 text-good border-emerald-500/30">Active</span>
                      <button type="button" onClick={() => handleCloseJob(job)} title="Close & Remove Job Opening" className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold border bg-rose-500/15 text-bad border-rose-500/30 hover:bg-rose-500 hover:text-white transition cursor-pointer">Close</button>
                    </div>
                  </div>
                  <h3 className="text-base font-bold text-ink mt-2">{job.title}</h3>
                  <p className="text-xs text-muted mt-0.5">{job.dept} • {job.type}</p>
                </div>
                <div className="flex justify-between items-center pt-3 border-t border-line/50 text-xs text-muted">
                  <span>📍 {job.location}</span>
                  <span className="font-semibold text-ink">{job.openings} Openings</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: CANDIDATES */}
      {activeTab === "candidates" && pipelineView === "board" && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3 items-start">
          {PIPELINE_COLUMNS.map(col => {
            const colCandidates = candidates.filter(c => col.stages.includes(c.stage));
            return (
              <div key={col.key} className="glass-card !p-3 border border-line/80 rounded-2xl flex flex-col gap-2.5 min-h-[260px]">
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
                            <div className="text-[11px] text-muted truncate">{c.role || "Applicant"}</div>
                            <div className="text-[10.5px] text-muted truncate">{c.email}</div>
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${stageBadge(c.stage)}`}>{c.stage}</span>
                            <span className="text-[10.5px] font-num font-semibold text-accent">{c.rating}</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5 pt-1 border-t border-line/40">
                            {nextStage && (
                              <button
                                type="button"
                                onClick={() => handleStageChange(c, nextStage)}
                                className="flex-1 px-2 py-1 rounded-lg bg-accent/15 text-accent border border-accent/30 hover:bg-accent hover:text-on-accent text-[10.5px] font-semibold transition cursor-pointer"
                              >
                                Move → {nextStage}
                              </button>
                            )}
                            {c.stage === "Offer" && !offer && (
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
                            {["Offer Accepted", "Hired"].includes(c.stage) && (
                              <button
                                type="button"
                                onClick={() => openHireModal(c)}
                                className="w-full px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10.5px] font-semibold hover:brightness-110 cursor-pointer"
                              >
                                {c.stage === "Hired" ? "Create Login Account" : "Hire & Activate Employee"}
                              </button>
                            )}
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
                    <td className="p-4"><span className="font-semibold text-ink block">{c.name}</span><span className="text-[11px] text-muted">{c.id} • {c.email}</span></td>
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
                    <td className="p-4 text-right space-x-2">
                      {offer && (
                        <button type="button" onClick={() => openPreview(offer)} className="px-3 py-1 rounded-lg bg-surface2 border border-line text-accent hover:border-accent font-semibold cursor-pointer">View Offer</button>
                      )}
                      {c.stage === "Offer" && (
                        <button type="button" onClick={() => openOfferForm(c)} className="px-3 py-1 rounded-lg bg-accent text-on-accent font-semibold cursor-pointer hover:brightness-105">Generate Offer Letter</button>
                      )}
                      {["Offer Accepted", "Hired"].includes(c.stage) && (
                        <button type="button" onClick={() => openHireModal(c)} className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer hover:brightness-110">Activate Employee</button>
                      )}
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
                    <td className="p-4"><span className="font-semibold text-ink block">{offer.candidateName}</span><span className="text-[11px] text-muted">{offer.id} • {offer.email}</span></td>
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
      )}

      {/* MODAL: POST JOB */}
      {isJobModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="glass-card hr-admin-modal border border-line rounded-2xl shadow-2xl w-full max-w-md overflow-hidden font-sans">
            <div className="bg-surface2/80 border-b border-line p-4 flex justify-between items-center">
              <h3 className="font-semibold text-sm text-ink font-display">Post New Job Opening</h3>
              <button type="button" onClick={() => setIsJobModalOpen(false)} className="text-muted hover:text-ink text-lg font-bold cursor-pointer">×</button>
            </div>
            <form onSubmit={handleCreateJob} className="p-5 space-y-3.5 text-xs">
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
                    <option value="Remote">Remote</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Location *</label>
                  <input type="text" required placeholder="e.g. Hyderabad / Remote" value={jobForm.location} onChange={(e) => setJobForm({ ...jobForm, location: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Openings *</label>
                  <input type="number" min="1" required value={jobForm.openings} onChange={(e) => setJobForm({ ...jobForm, openings: parseInt(e.target.value) || 1 })} className={inputCls} />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-line">
                <button type="button" onClick={() => setIsJobModalOpen(false)} className="bg-surface2 text-ink px-4 py-2 rounded-xl font-semibold border border-line cursor-pointer">Cancel</button>
                <button type="submit" className="bg-accent text-on-accent px-4 py-2 rounded-xl font-semibold cursor-pointer">Post Job</button>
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
              <div>
                <label className="block font-semibold text-muted mb-1">Expected CTC (optional)</label>
                <input type="text" placeholder="e.g. 8 LPA" value={candidateForm.expectedCtc} onChange={(e) => setCandidateForm({ ...candidateForm, expectedCtc: e.target.value })} className={inputCls} />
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
              <h3 className="font-semibold text-sm text-ink font-display">Generate Offer Letter{offerForm.candidateId ? ` — ${offerForm.candidateId}` : ""}</h3>
              <button type="button" onClick={() => setIsOfferModalOpen(false)} className="text-muted hover:text-ink text-lg font-bold cursor-pointer">×</button>
            </div>
            <form onSubmit={handleCreateOffer} className="p-5 space-y-3.5 text-xs overflow-y-auto">
              <p className="text-[11px] text-muted">Confirm CTC, designation and joining date with the hiring manager and HR before generating. CTC is hard to change after the offer goes out.</p>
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
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Signatory Name *</label>
                  <input type="text" required value={offerForm.signatoryName} onChange={setOF("signatoryName")} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-muted mb-1">Signatory Title</label>
                  <input type="text" value={offerForm.signatoryTitle} onChange={setOF("signatoryTitle")} className={inputCls} />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-line">
                <button type="button" onClick={() => setIsOfferModalOpen(false)} className="bg-surface2 text-ink px-4 py-2 rounded-xl font-semibold border border-line cursor-pointer">Cancel</button>
                <button type="submit" className="bg-accent text-on-accent px-4 py-2 rounded-xl font-semibold cursor-pointer">Generate Offer & Push to Onboarding</button>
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
              <h3 className="font-semibold text-sm text-ink font-display">Activate Employee & Create Login</h3>
              <button type="button" onClick={() => setHireTarget(null)} className="text-muted hover:text-ink text-lg font-bold cursor-pointer">×</button>
            </div>
            <form onSubmit={handleActivateEmployee} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted mb-1">Employee ID *</label>
                  <input type="text" required value={hireForm.id} onChange={(e) => setHireForm({ ...hireForm, id: e.target.value })} className={inputCls} />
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
              <div className="flex justify-end gap-2 pt-3 border-t border-line">
                <button type="button" onClick={() => setHireTarget(null)} className="bg-surface2 text-ink px-4 py-2 rounded-xl font-semibold border border-line cursor-pointer">Cancel</button>
                <button type="submit" disabled={isActivating} className="bg-emerald-600 text-white px-4 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-60">
                  {isActivating ? "Creating..." : "Create Employee & Account"}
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
                <a href={preview.url} download={offerFileName(preview.offer)} className="bg-accent text-on-accent px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer shadow">Download PDF</a>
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