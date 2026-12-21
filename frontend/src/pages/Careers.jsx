import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  GraduationCap,
  Mail,
  MapPin,
  RefreshCw,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Upload,
  Users,
  X,
} from "lucide-react";
import { apiClient } from "../api/index.js";
import {
  buildCareersPortalUrl,
  openLinkedInJobShare,
  shareCareerLink,
} from "../utils/careersShare.js";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_UPLOAD_EXT_RE = /\.(pdf|doc|docx|txt|rtf|odt)$/i;
const DOMAIN_TYPO_SUGGESTIONS = {
  "gmaill.com": "gmail.com",
  "gmial.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.om": "gmail.com",
  "yaho.com": "yahoo.com",
  "yhoo.com": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "hotmal.com": "hotmail.com",
  "hotmial.com": "hotmail.com",
  "outlok.com": "outlook.com",
  "outlook.con": "outlook.com",
};

function readDocumentAsBase64(file, label) {
  return new Promise((resolve, reject) => {
    if (!file) {
      resolve(null);
      return;
    }
    if (!ALLOWED_UPLOAD_EXT_RE.test(file.name || "")) {
      reject(new Error(`${label} must be a PDF, DOC, DOCX, TXT, RTF, or ODT file.`));
      return;
    }
    if (file.size <= 0) {
      reject(new Error(`${label} file appears to be empty.`));
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(new Error(`${label} exceeds the 5 MB limit.`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIdx = result.indexOf(",");
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        base64,
      });
    };
    reader.onerror = () => reject(new Error(`Unable to read ${label.toLowerCase()} file.`));
    reader.readAsDataURL(file);
  });
}

function LinkedInIcon({ size = 14, className = "" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77Z" />
    </svg>
  );
}

function splitLines(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean);
}

function extractSkillTags(requirementsText) {
  const raw = String(requirementsText || "").trim();
  if (!raw) return [];
  if (raw.includes(",") || raw.includes("\n") || raw.includes("•")) {
    return raw
      .split(/[,|\n•]+/)
      .map((s) => s.replace(/^[-*]\s*/, "").trim())
      .filter((s) => s.length > 0 && s.length <= 48);
  }
  return [];
}

function normalizeJobItem(j) {
  return {
    id: j.id,
    title: j.title,
    department: j.department || j.dept || "Engineering",
    location: j.location || "Hyderabad",
    employmentType: j.employmentType || j.type || "Full-Time",
    openings: Number(j.openings) || 1,
    experience: j.experience || "",
    workMode: j.workMode || "On-site",
    salaryRange: j.salaryRange || "",
    description: j.description || "",
    eligibilityCriteria: j.eligibilityCriteria || "",
    requirements: j.requirements || "",
    applicationDeadline: j.applicationDeadline || "",
    createdAt: j.createdAt || "",
  };
}

export function Careers() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedJobId = searchParams.get("jobId") || "";
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("All");
  const [workModeFilter, setWorkModeFilter] = useState("All");
  const [viewedJobId, setViewedJobId] = useState(requestedJobId);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(Boolean(requestedJobId));
  const [applyJob, setApplyJob] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [applyError, setApplyError] = useState("");
  const [submittedRef, setSubmittedRef] = useState(null);
  const [shareToast, setShareToast] = useState("");
  const [copiedTarget, setCopiedTarget] = useState("");
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    experience: "",
    expectedCtc: "",
    address: "",
    references: "",
    resumeUrl: "",
    resumeFile: null,
    coverLetterFile: null,
    coverLetterText: "",
    notes: "",
  });

  const notifyShare = (targetKey, message) => {
    setCopiedTarget(targetKey);
    setShareToast(message);
    window.clearTimeout(notifyShare._timer);
    notifyShare._timer = window.setTimeout(() => {
      setCopiedTarget("");
      setShareToast("");
    }, 3500);
  };

  const fetchPublicJobs = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await apiClient.get("/v1/public/careers/jobs", { includeAuth: false });
      const rows = Array.isArray(res?.data) ? res.data.map(normalizeJobItem) : [];
      setJobs(rows);
      setError("");
    } catch (err) {
      const status = err?.status;
      const isBackendOffline = !status || status === 502 || status === 503 || status === 504;
      if (!isBackendOffline) {
        setJobs([]);
        setError(
          status === 404
            ? "Careers API endpoint (/api/v1/public/careers/jobs) returned 404. Restart the backend server so the public careers routes are active, then refresh."
            : err?.data?.message || err?.data?.detail || err?.message || "Unable to load open positions right now."
        );
        return;
      }
      try {
        const localJobs = JSON.parse(localStorage.getItem("nexora_jobs") || "[]");
        if (Array.isArray(localJobs) && localJobs.length > 0) {
          setJobs(localJobs.map(normalizeJobItem));
          setError("");
        } else {
          setJobs([]);
        }
      } catch {
        setError("Unable to load open positions right now.");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchPublicJobs({ silent: false });
    const onFocus = () => fetchPublicJobs({ silent: true });
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchPublicJobs]);

  const departments = useMemo(
    () => ["All", ...new Set(jobs.map((j) => j.department).filter(Boolean))],
    [jobs]
  );

  const workModes = useMemo(
    () => ["All", ...new Set(jobs.map((j) => j.workMode).filter(Boolean))],
    [jobs]
  );

  const totalOpenings = useMemo(
    () => jobs.reduce((sum, j) => sum + (Number(j.openings) || 1), 0),
    [jobs]
  );

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((job) => {
      if (deptFilter !== "All" && job.department !== deptFilter) return false;
      if (workModeFilter !== "All" && (job.workMode || "On-site") !== workModeFilter) return false;
      if (!q) return true;
      return `${job.title} ${job.department} ${job.location} ${job.employmentType} ${job.workMode || ""} ${job.experience || ""} ${job.description || ""} ${job.eligibilityCriteria || ""} ${job.requirements || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [jobs, search, deptFilter, workModeFilter]);

  useEffect(() => {
    if (requestedJobId && jobs.some((j) => String(j.id) === String(requestedJobId))) {
      setViewedJobId(requestedJobId);
      setMobileDetailOpen(true);
    }
  }, [requestedJobId, jobs]);

  const activeJob = useMemo(() => {
    if (!filteredJobs.length) return null;
    return (
      filteredJobs.find((j) => String(j.id) === String(viewedJobId)) ||
      filteredJobs[0]
    );
  }, [filteredJobs, viewedJobId]);

  const handleSelectJob = (job) => {
    setViewedJobId(job.id);
    setMobileDetailOpen(true);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("jobId", job.id);
      return next;
    }, { replace: true });
  };

  const handleShare = async (job = null) => {
    const targetKey = job ? `share:${job.id}` : "share:portal";
    try {
      const result = await shareCareerLink({ job });
      if (result.mode === "cancelled") return;
      if (result.mode === "native") {
        notifyShare(targetKey, job ? `Shared "${job.title}" opening.` : "Shared Technomold Careers page.");
      } else {
        notifyShare(
          targetKey,
          job ? `Direct link copied for "${job.title}".` : `Careers link copied: ${buildCareersPortalUrl()}`
        );
      }
    } catch {
      notifyShare(targetKey, `Copy this link: ${buildCareersPortalUrl(job?.id || "")}`);
    }
  };

  const handlePostToLinkedIn = async (job = null) => {
    const targetKey = job ? `li:${job.id}` : "li:portal";
    await openLinkedInJobShare(job);
    notifyShare(
      targetKey,
      job
        ? `Opened LinkedIn post composer & copied "${job.title}" hiring draft to clipboard.`
        : "Opened LinkedIn post composer & copied Technomold Careers post to clipboard."
    );
  };

  const openApplyModal = (job) => {
    setApplyJob(job);
    setApplyError("");
    setSubmittedRef(null);
    setForm({
      fullName: "",
      email: "",
      phone: "",
      experience: "",
      expectedCtc: "",
      address: "",
      references: "",
      resumeUrl: "",
      resumeFile: null,
      coverLetterFile: null,
      coverLetterText: "",
      notes: "",
    });
  };

  const handleFilePicked = async (fieldKey, label, file) => {
    setApplyError("");
    if (!file) {
      setForm((prev) => ({ ...prev, [fieldKey]: null }));
      return;
    }
    try {
      const parsed = await readDocumentAsBase64(file, label);
      setForm((prev) => ({ ...prev, [fieldKey]: parsed }));
    } catch (err) {
      setApplyError(err?.message || `Invalid ${label.toLowerCase()} file.`);
      setForm((prev) => ({ ...prev, [fieldKey]: null }));
    }
  };

  const handleApplySubmit = async (e) => {
    e.preventDefault();
    if (!applyJob || submitting) return;
    setApplyError("");

    const cleanEmail = form.email.trim().toLowerCase();
    const emailParts = cleanEmail.split("@");
    if (emailParts.length !== 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setApplyError("Please enter a valid email address so we can send your confirmation.");
      return;
    }
    const domainSuggestion = DOMAIN_TYPO_SUGGESTIONS[emailParts[1]];
    if (domainSuggestion) {
      setApplyError(`Email domain "${emailParts[1]}" looks like a typo. Did you mean "@${domainSuggestion}"?`);
      return;
    }

    if (!form.experience.trim()) {
      setApplyError("Please enter your total experience (e.g. Fresher or 2.5 Years).");
      return;
    }

    if (!form.address.trim()) {
      setApplyError("Please enter your current residential address.");
      return;
    }

    if (!form.resumeFile && !form.resumeUrl.trim()) {
      setApplyError("Please upload your resume file (PDF / DOC / DOCX) or provide a Resume / LinkedIn URL.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post(
        "/v1/public/careers/apply",
        {
          jobId: applyJob.id,
          fullName: form.fullName.trim(),
          email: cleanEmail,
          phone: form.phone.trim() || undefined,
          experience: form.experience.trim(),
          expectedCtc: form.expectedCtc.trim() || undefined,
          address: form.address.trim(),
          references: form.references.trim() || undefined,
          resumeUrl: form.resumeUrl.trim() || undefined,
          resumeFileName: form.resumeFile?.name || undefined,
          resumeMimeType: form.resumeFile?.mimeType || undefined,
          resumeBase64: form.resumeFile?.base64 || undefined,
          coverLetterText: form.coverLetterText.trim() || undefined,
          coverLetterFileName: form.coverLetterFile?.name || undefined,
          coverLetterMimeType: form.coverLetterFile?.mimeType || undefined,
          coverLetterBase64: form.coverLetterFile?.base64 || undefined,
          notes: form.notes.trim() || undefined,
        },
        { includeAuth: false }
      );
      setSubmittedRef({
        id: res?.id || "SUBMITTED",
        jobTitle: applyJob.title,
        email: form.email.trim().toLowerCase(),
        emailSent: Boolean(res?.emailSent),
        emailStatus: res?.emailStatus || "",
        emailMessage: res?.emailMessage || "",
        resumeFileName: res?.resumeFileName || form.resumeFile?.name || "",
        coverLetterFileName: res?.coverLetterFileName || form.coverLetterFile?.name || "",
      });
      setApplyJob(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      if (err?.status && err.status < 500) {
        const apiMessage = err?.data?.message || err?.data?.detail || err?.message || "";
        if (err.status === 404 && !err?.data?.message) {
          setApplyError(
            "Careers submission endpoint (/api/v1/public/careers/apply) returned 404. Please restart the backend server to load the latest Careers API routes and try again."
          );
        } else {
          setApplyError(apiMessage || "Could not submit application.");
        }
      } else {
        try {
          const saved = JSON.parse(localStorage.getItem("nexora_candidates") || "[]");
          const fallbackId = `CAND-${Date.now().toString().slice(-4)}`;
          const entry = {
            id: fallbackId,
            jobId: applyJob.id,
            name: form.fullName.trim(),
            role: applyJob.title,
            email: form.email.trim().toLowerCase(),
            phone: form.phone.trim(),
            experience: form.experience.trim(),
            address: form.address.trim(),
            references: form.references.trim(),
            stage: "Applied",
            rating: "New",
            expectedCtc: form.expectedCtc.trim(),
          };
          localStorage.setItem("nexora_candidates", JSON.stringify([entry, ...(Array.isArray(saved) ? saved : [])]));
          setSubmittedRef({
            id: fallbackId,
            jobTitle: applyJob.title,
            email: form.email.trim().toLowerCase(),
            emailSent: false,
            emailMessage: "Saved locally in browser because backend server was unreachable; acknowledgement email could not be sent.",
          });
          setApplyJob(null);
        } catch {
          setApplyError(err?.data?.message || err?.message || "Could not submit application.");
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const renderJobDetailPanel = (job, { isMobileView = false } = {}) => {
    if (!job) return null;
    const descriptionLines = splitLines(job.description);
    const eligibilityLines = splitLines(job.eligibilityCriteria);
    const skillTags = extractSkillTags(job.requirements);
    const requirementLines = splitLines(job.requirements);

    const fallbackEligibility = [
      job.experience ? `Experience Required: ${job.experience}` : "Freshers and experienced candidates matching required skills may apply",
      `Employment Type: ${job.employmentType} (${job.workMode || "On-site"} in ${job.location})`,
      job.applicationDeadline ? `Application Window: Submit application before ${job.applicationDeadline}` : "Currently accepting applications until position is filled",
    ];

    return (
      <div className="bg-white rounded-2xl border-2 border-slate-200 shadow-sm overflow-hidden">
        {isMobileView && (
          <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMobileDetailOpen(false)}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-teal-800 hover:text-teal-950 cursor-pointer"
            >
              <ArrowLeft size={16} />
              <span>Back to All Open Positions</span>
            </button>
            <span className="text-xs font-mono font-semibold text-slate-600">{job.id}</span>
          </div>
        )}

        {/* JOB HEADER BANNER */}
        <div className="p-5 sm:p-6 border-b border-slate-200 bg-gradient-to-br from-white via-teal-50/40 to-slate-50">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-700 text-white text-xs font-bold shadow-xs">
                <Building2 size={13} />
                {job.department}
              </span>
              <span className="px-3 py-1 rounded-full bg-slate-900 text-white text-xs font-semibold">
                {job.workMode || "On-site"}
              </span>
              <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold">
                {job.employmentType}
              </span>
            </div>
            <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
              {job.id}
            </span>
          </div>

          <h2 className="text-2xl sm:text-[26px] font-extrabold text-slate-950 tracking-tight leading-snug">
            {job.title}
          </h2>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium text-slate-700 mt-2.5">
            <span className="inline-flex items-center gap-1.5">
              <MapPin size={15} className="text-teal-700 shrink-0" />
              {job.location}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users size={15} className="text-teal-700 shrink-0" />
              {job.openings} Open Position{job.openings === 1 ? "" : "s"}
            </span>
            {job.createdAt && (
              <span className="inline-flex items-center gap-1.5 text-slate-600 text-xs sm:text-sm">
                <Clock size={14} className="text-slate-500 shrink-0" />
                Posted {String(job.createdAt).slice(0, 10)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 mt-5">
            <button
              type="button"
              onClick={() => openApplyModal(job)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold cursor-pointer transition shadow-sm"
            >
              <Send size={15} />
              <span>Apply for This Role</span>
              <ArrowRight size={15} />
            </button>
            <button
              type="button"
              onClick={() => handleShare(job)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer transition"
            >
              {copiedTarget === `share:${job.id}` ? (
                <Check size={14} className="text-emerald-600" />
              ) : (
                <Share2 size={14} className="text-teal-700" />
              )}
              <span>{copiedTarget === `share:${job.id}` ? "Link Copied" : "Share Job"}</span>
            </button>
            <button
              type="button"
              onClick={() => handlePostToLinkedIn(job)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#0A66C2]/40 bg-[#0A66C2]/10 hover:bg-[#0A66C2] text-[#0A66C2] hover:text-white text-xs font-bold cursor-pointer transition"
            >
              <LinkedInIcon size={14} />
              <span>Share on LinkedIn</span>
            </button>
          </div>
        </div>

        {/* KEY ROLE SNAPSHOT CARDS */}
        <div className="p-5 sm:p-6 space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Experience</div>
              <div className="text-sm font-bold text-slate-950 mt-1">
                {job.experience || "As per skills"}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Salary / CTC</div>
              <div className="text-sm font-bold text-emerald-950 mt-1">
                {job.salaryRange || "Competitive"}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Work Mode</div>
              <div className="text-sm font-bold text-slate-950 mt-1">
                {job.workMode || "On-site"}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-900">Apply Before</div>
              <div className="text-sm font-bold text-amber-950 mt-1">
                {job.applicationDeadline || "Open till filled"}
              </div>
            </div>
          </div>

          {/* SECTION 1: JOB DESCRIPTION */}
          <section className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
                <BriefcaseBusiness size={16} />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-950">Job Description &amp; Responsibilities</h3>
                <p className="text-xs text-slate-600">What you will build, own, and deliver in this role</p>
              </div>
            </div>
            {descriptionLines.length > 1 ? (
              <ul className="space-y-2 text-[14px] text-slate-800 leading-relaxed">
                {descriptionLines.map((line, idx) => (
                  <li key={`${job.id}-desc-${idx}`} className="flex items-start gap-2.5">
                    <CheckCircle2 size={16} className="text-teal-700 shrink-0 mt-1" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-slate-800 leading-relaxed whitespace-pre-wrap">
                {job.description ||
                  "Join our team at Technomold IT Solutions to design, build, and scale modern enterprise products in a collaborative engineering environment."}
              </p>
            )}
          </section>

          {/* SECTION 2: ELIGIBILITY CRITERIA */}
          <section className="p-4 sm:p-5 rounded-2xl bg-teal-50/70 border-2 border-teal-200 space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-teal-800 text-white flex items-center justify-center shrink-0">
                <GraduationCap size={17} />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-950">Eligibility Criteria</h3>
                <p className="text-xs text-teal-900 font-medium">Minimum qualifications and candidate requirements</p>
              </div>
            </div>
            <ul className="space-y-2 text-[14px] text-slate-900 leading-relaxed">
              {(eligibilityLines.length > 0 ? eligibilityLines : fallbackEligibility).map((item, idx) => (
                <li key={`${job.id}-elig-${idx}`} className="flex items-start gap-2.5">
                  <ShieldCheck size={16} className="text-teal-700 shrink-0 mt-1" />
                  <span className="font-medium">{item}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* SECTION 3: REQUIRED SKILLS & QUALIFICATIONS */}
          <section className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-slate-800 text-white flex items-center justify-center shrink-0">
                <FileText size={16} />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-950">Required Skills &amp; Competencies</h3>
                <p className="text-xs text-slate-600">Core technologies, tools, and strengths evaluated in interviews</p>
              </div>
            </div>
            {skillTags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {skillTags.map((skill, idx) => (
                  <span
                    key={`${job.id}-skill-${idx}`}
                    className="px-3 py-1 rounded-lg bg-white border border-slate-300 text-slate-900 text-xs font-bold shadow-2xs"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            )}
            {requirementLines.length > 0 && skillTags.length === 0 && (
              <ul className="space-y-2 text-[14px] text-slate-800 leading-relaxed">
                {requirementLines.map((item, idx) => (
                  <li key={`${job.id}-req-${idx}`} className="flex items-start gap-2.5">
                    <Check size={16} className="text-teal-700 shrink-0 mt-1" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
            {!job.requirements && (
              <p className="text-[14px] text-slate-700">
                Strong fundamentals relevant to {job.department} and eagerness to collaborate in cross-functional teams.
              </p>
            )}
          </section>

          {/* HIRING JOURNEY & APPLY CTA */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-wider text-teal-300">
                Ready to Apply?
              </div>
              <div className="text-sm sm:text-base font-bold">
                Selection Process: Application → Screening → Technical / HR Interview → Offer
              </div>
            </div>
            <button
              type="button"
              onClick={() => openApplyModal(job)}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-sm font-extrabold cursor-pointer transition shrink-0"
            >
              <Send size={15} />
              <span>Apply Now</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#EEF2F7] text-slate-900 flex flex-col font-sans">
      {/* TOP NAVIGATION HEADER WITH TECHNOMOLD LOGO */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/careers" className="flex items-center gap-3 min-w-0">
            <img
              src="/technomold-logo-light.png"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = "/technomold-emblem.png";
              }}
              alt="Technomold IT Solutions Pvt Ltd"
              className="h-9 sm:h-10 w-auto object-contain shrink-0"
            />
            <span className="hidden sm:inline-flex items-center px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider bg-teal-700 text-white">
              Careers Portal
            </span>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fetchPublicJobs({ silent: true })}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer transition disabled:opacity-60"
              title="Refresh open positions"
            >
              <RefreshCw size={13} className={refreshing ? "animate-spin text-teal-700" : "text-teal-700"} />
              <span className="hidden sm:inline">{refreshing ? "Syncing..." : "Refresh"}</span>
            </button>

            <button
              type="button"
              onClick={() => handleShare(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer transition"
              title="Share Technomold Careers page"
            >
              {copiedTarget === "share:portal" ? (
                <Check size={14} className="text-emerald-600" />
              ) : (
                <Share2 size={14} className="text-teal-700" />
              )}
              <span className="hidden sm:inline">
                {copiedTarget === "share:portal" ? "Link Copied" : "Share Careers"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handlePostToLinkedIn(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A66C2] hover:bg-[#004182] text-white text-xs font-bold cursor-pointer transition shadow-xs"
              title="Post Technomold Careers on LinkedIn"
            >
              <LinkedInIcon size={14} />
              <span className="hidden sm:inline">Post on LinkedIn</span>
            </button>

            <Link
              to="/login"
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-slate-900 text-white hover:bg-slate-800 text-xs font-bold transition"
            >
              Employee Sign In
            </Link>
          </div>
        </div>
      </header>

      {/* HERO BANNER */}
      <section className="bg-gradient-to-br from-slate-950 via-teal-950 to-slate-900 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-teal-200 text-xs font-bold">
              <img
                src="/technomold-emblem.png"
                alt="Technomold Emblem"
                className="w-4 h-4 object-contain"
              />
              <span>Technomold IT Solutions Pvt Ltd · Hiring Now</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
              Explore Open Roles &amp; Eligibility Criteria
            </h1>
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
              Click any opening below to review complete job responsibilities, eligibility criteria, required skills, and compensation before submitting your application directly to HR.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => handleShare(null)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold text-white cursor-pointer transition"
              >
                <Share2 size={14} />
                <span>Share Careers Link</span>
              </button>
              <button
                type="button"
                onClick={() => handlePostToLinkedIn(null)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0A66C2] hover:bg-[#004182] text-xs font-bold text-white cursor-pointer transition shadow"
              >
                <LinkedInIcon size={14} />
                <span>Share Portal on LinkedIn</span>
                <ExternalLink size={12} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 shrink-0">
            <div className="px-4 py-3.5 rounded-2xl bg-white/12 border border-white/20 text-center">
              <div className="text-2xl sm:text-3xl font-extrabold text-teal-300">{jobs.length}</div>
              <div className="text-xs font-semibold text-slate-200 mt-0.5">Open Roles</div>
            </div>
            <div className="px-4 py-3.5 rounded-2xl bg-white/12 border border-white/20 text-center">
              <div className="text-2xl sm:text-3xl font-extrabold text-emerald-300">{totalOpenings}</div>
              <div className="text-xs font-semibold text-slate-200 mt-0.5">Vacancies</div>
            </div>
            <div className="px-4 py-3.5 rounded-2xl bg-white/12 border border-white/20 text-center">
              <div className="text-2xl sm:text-3xl font-extrabold text-sky-300">
                {Math.max(0, departments.length - 1)}
              </div>
              <div className="text-xs font-semibold text-slate-200 mt-0.5">Departments</div>
            </div>
          </div>
        </div>
      </section>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 space-y-5">
        {shareToast && (
          <div className="px-4 py-3 rounded-xl bg-teal-50 border-2 border-teal-300 text-teal-950 text-xs font-bold flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <CheckCircle2 size={16} className="text-teal-700 shrink-0" />
              {shareToast}
            </span>
            <button
              type="button"
              onClick={() => setShareToast("")}
              className="text-teal-800 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {submittedRef && (
          <div className="p-4 rounded-xl border-2 border-emerald-400 bg-emerald-50 flex items-start justify-between gap-3 text-sm shadow-xs">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="text-emerald-700 shrink-0 mt-0.5" size={20} />
              <div>
                <p className="font-extrabold text-emerald-950">
                  Application received for {submittedRef.jobTitle}
                </p>
                <p className="text-xs sm:text-sm text-emerald-900 mt-0.5">
                  Reference ID: <strong>{submittedRef.id}</strong> ·{" "}
                  {submittedRef.emailSent ? (
                    <span className="inline-flex items-center gap-1">
                      <Mail size={13} className="inline shrink-0" />
                      Acknowledgement email sent to <strong>{submittedRef.email}</strong>.
                    </span>
                  ) : (
                    <span>
                      Linked to <strong>{submittedRef.email}</strong>.{" "}
                      {submittedRef.emailMessage || "Our HR team will review your profile in the Recruitment Pipeline."}
                    </span>
                  )}
                </p>
                {(submittedRef.resumeFileName || submittedRef.coverLetterFileName) && (
                  <p className="text-xs text-emerald-800 font-medium mt-1">
                    Attached:{" "}
                    {[
                      submittedRef.resumeFileName ? `Resume (${submittedRef.resumeFileName})` : "",
                      submittedRef.coverLetterFileName ? `Cover Letter (${submittedRef.coverLetterFileName})` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubmittedRef(null)}
              className="text-xs font-bold text-emerald-900 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* HIGH-VISIBILITY SEARCH & FILTERS */}
        <div className="bg-white p-4 rounded-2xl border border-slate-300/80 shadow-xs space-y-3">
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search job title, skills, eligibility, location..."
                className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:border-teal-700 cursor-pointer"
              >
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d === "All" ? "All Departments" : d}
                  </option>
                ))}
              </select>
              <select
                value={workModeFilter}
                onChange={(e) => setWorkModeFilter(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:border-teal-700 cursor-pointer"
              >
                {workModes.map((m) => (
                  <option key={m} value={m}>
                    {m === "All" ? "All Work Modes" : m}
                  </option>
                ))}
              </select>
              <span className="px-3.5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold whitespace-nowrap">
                {filteredJobs.length} Open Role{filteredJobs.length === 1 ? "" : "s"}
              </span>
            </div>
          </div>
        </div>

        {/* MASTER-DETAIL OPENINGS EXPLORER */}
        {loading ? (
          <div className="p-12 text-center text-sm font-semibold text-slate-700 bg-white rounded-2xl border border-slate-200">
            Loading open positions...
          </div>
        ) : error ? (
          <div className="p-8 text-center text-sm font-semibold text-rose-700 bg-white rounded-2xl border border-rose-300">
            {error}
          </div>
        ) : filteredJobs.length === 0 ? (
          <div className="p-12 text-center text-sm font-semibold text-slate-700 bg-white rounded-2xl border border-slate-200">
            No open positions match your search right now. Try clearing filters or check back soon!
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT: CLICKABLE JOB LIST */}
            <div className={`lg:col-span-5 space-y-3 ${mobileDetailOpen ? "hidden lg:block" : "block"}`}>
              {filteredJobs.map((job) => {
                const isSelected = activeJob && String(activeJob.id) === String(job.id);
                return (
                  <article
                    key={job.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectJob(job)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectJob(job);
                      }
                    }}
                    className={`rounded-2xl p-4 sm:p-5 flex flex-col gap-3 cursor-pointer transition text-left ${
                      isSelected
                        ? "bg-white border-2 border-teal-700 ring-4 ring-teal-500/15 shadow-md"
                        : "bg-white border border-slate-300/90 hover:border-teal-600 shadow-xs hover:shadow-md"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-teal-700 text-white text-xs font-bold">
                          <Building2 size={11} />
                          {job.department}
                        </span>
                        {job.workMode && (
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-xs font-semibold">
                            {job.workMode}
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                        {job.employmentType}
                      </span>
                    </div>

                    <div>
                      <h2 className="text-lg font-extrabold text-slate-950 leading-snug">
                        {job.title}
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold text-slate-700 mt-1.5">
                        <span className="inline-flex items-center gap-1">
                          <MapPin size={13} className="text-teal-700" />
                          {job.location}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users size={13} className="text-teal-700" />
                          {job.openings} Opening{job.openings === 1 ? "" : "s"}
                        </span>
                        {job.experience && (
                          <span className="inline-flex items-center gap-1 text-slate-900">
                            <BriefcaseBusiness size={12} className="text-teal-700" />
                            Exp: {job.experience}
                          </span>
                        )}
                        {job.salaryRange && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold">
                            CTC: {job.salaryRange}
                          </span>
                        )}
                      </div>
                    </div>

                    {(job.description || job.eligibilityCriteria) && (
                      <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed line-clamp-2">
                        {job.description || job.eligibilityCriteria}
                      </p>
                    )}

                    <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 text-xs font-extrabold text-teal-800">
                        <span>{isSelected ? "Viewing Full Details" : "Click to View Description & Eligibility"}</span>
                        <ArrowRight size={13} />
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openApplyModal(job);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold cursor-pointer transition"
                      >
                        <Send size={12} />
                        <span>Apply Now</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* RIGHT: FULL JOB DESCRIPTION & ELIGIBILITY PANEL (DESKTOP STICKY + MOBILE VIEW) */}
            <div className={`lg:col-span-7 lg:sticky lg:top-20 ${mobileDetailOpen ? "block" : "hidden lg:block"}`}>
              {renderJobDetailPanel(activeJob, { isMobileView: mobileDetailOpen })}
            </div>
          </div>
        )}
      </main>

      {/* APPLICATION MODAL */}
      {applyJob && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !submitting && setApplyJob(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50 sticky top-0 z-10">
              <div className="flex items-start gap-2.5 min-w-0">
                <img
                  src="/technomold-emblem.png"
                  alt="Technomold"
                  className="w-7 h-7 object-contain shrink-0 mt-0.5"
                />
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-slate-950">Apply for {applyJob.title}</h3>
                  <p className="text-xs font-semibold text-slate-600">
                    {applyJob.department} · {applyJob.location}
                    {applyJob.workMode ? ` (${applyJob.workMode})` : ""}
                    {applyJob.experience ? ` · Exp: ${applyJob.experience}` : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setApplyJob(null)}
                className="text-slate-600 hover:text-slate-950 font-bold text-xl px-1 cursor-pointer"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleApplySubmit} className="p-5 space-y-3.5 text-xs sm:text-sm">
              <div>
                <label className="block font-bold text-slate-800 mb-1 text-xs">Full Name *</label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="Enter your full name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-950 font-medium focus:outline-none focus:border-teal-700"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1 text-xs">Email *</label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-950 font-medium focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1 text-xs">Phone *</label>
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-950 font-medium focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1 text-xs">Total Experience *</label>
                  <input
                    type="text"
                    required
                    list="careers-exp-presets"
                    value={form.experience}
                    onChange={(e) => setForm({ ...form, experience: e.target.value })}
                    placeholder="e.g. Fresher or 2.5 Years"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-950 font-medium focus:outline-none focus:border-teal-700"
                  />
                  <datalist id="careers-exp-presets">
                    <option value="Fresher (0 Years)" />
                    <option value="0–1 Years" />
                    <option value="1–3 Years" />
                    <option value="3–5 Years" />
                    <option value="5–8 Years" />
                    <option value="8+ Years" />
                  </datalist>
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1 text-xs">Expected CTC</label>
                  <input
                    type="text"
                    value={form.expectedCtc}
                    onChange={(e) => setForm({ ...form, expectedCtc: e.target.value })}
                    placeholder="e.g. 8 LPA"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-950 font-medium focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1 text-xs">Current / Residential Address *</label>
                <textarea
                  rows={2}
                  required
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="House/Flat No., Street, Area, City, State & PIN Code"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-slate-950 font-medium focus:outline-none focus:border-teal-700"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1 text-xs">References / Referral (if any)</label>
                  <input
                    type="text"
                    value={form.references}
                    onChange={(e) => setForm({ ...form, references: e.target.value })}
                    placeholder="Name, Relationship / Employee ID, Phone or Email"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-950 font-medium focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1 text-xs">Resume / LinkedIn URL</label>
                  <input
                    type="url"
                    value={form.resumeUrl}
                    onChange={(e) => setForm({ ...form, resumeUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-950 font-medium focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1 text-xs">
                    Upload Resume (PDF / DOC / DOCX) *
                  </label>
                  <label className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border-2 border-dashed border-teal-600/60 bg-teal-50/50 hover:bg-teal-50 text-slate-800 cursor-pointer transition text-xs">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Upload size={14} className="text-teal-700 shrink-0" />
                      <span className="truncate font-semibold">
                        {form.resumeFile ? form.resumeFile.name : "Choose resume file (max 5 MB)"}
                      </span>
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.txt,.rtf,.odt"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        handleFilePicked("resumeFile", "Resume", file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {form.resumeFile && (
                    <div className="mt-1 flex items-center justify-between text-xs text-teal-900 font-medium">
                      <span className="inline-flex items-center gap-1 truncate">
                        <FileText size={12} className="shrink-0" />
                        {Math.max(1, Math.round(form.resumeFile.size / 1024))} KB ready
                      </span>
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, resumeFile: null }))}
                        className="inline-flex items-center gap-0.5 text-rose-700 hover:underline cursor-pointer"
                      >
                        <X size={12} /> Remove
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1 text-xs">
                    Upload Cover Letter (PDF / DOC / DOCX)
                  </label>
                  <label className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 cursor-pointer transition text-xs">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Upload size={14} className="text-slate-600 shrink-0" />
                      <span className="truncate font-semibold">
                        {form.coverLetterFile ? form.coverLetterFile.name : "Attach cover letter (optional)"}
                      </span>
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.txt,.rtf,.odt"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        handleFilePicked("coverLetterFile", "Cover letter", file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {form.coverLetterFile && (
                    <div className="mt-1 flex items-center justify-between text-xs text-slate-800 font-medium">
                      <span className="inline-flex items-center gap-1 truncate">
                        <FileText size={12} className="shrink-0" />
                        {Math.max(1, Math.round(form.coverLetterFile.size / 1024))} KB ready
                      </span>
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, coverLetterFile: null }))}
                        className="inline-flex items-center gap-0.5 text-rose-700 hover:underline cursor-pointer"
                      >
                        <X size={12} /> Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1 text-xs">Cover Letter Message (optional)</label>
                <textarea
                  rows={3}
                  value={form.coverLetterText}
                  onChange={(e) => setForm({ ...form, coverLetterText: e.target.value })}
                  placeholder="Write a brief cover letter highlighting why you are a strong fit..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-slate-950 font-medium focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1 text-xs">Key Skills / Additional Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Briefly describe your relevant skills, notice period, or projects..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-slate-950 font-medium focus:outline-none focus:border-teal-700"
                />
              </div>

              {applyError && (
                <p className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-bold">
                  {applyError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setApplyJob(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-800 text-xs font-bold cursor-pointer hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {submitting ? "Submitting..." : "Submit Application"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default Careers;
