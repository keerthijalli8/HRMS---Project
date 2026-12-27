"""Recruitment job postings, applicants, and offboarding workflow endpoints."""

from __future__ import annotations

import base64
import binascii
import json
import os
import re
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, require_hr, require_verified_tenant_context, resolve_employee_tenant_context
from app.models.core import Employee, JobApplicant, JobPosting, OffboardingRecord, utc_now_str
from app.services.email_delivery import (
    send_application_acknowledgement_email,
    send_application_rejection_email,
    send_interview_invitation_email,
    validate_recipient_email,
)

router = APIRouter(tags=["Recruitment & Offboarding"])


class JobPostingCreate(BaseModel):
    title: str = Field(..., min_length=1)
    department: str = Field(..., min_length=1)
    location: str = "Hyderabad"
    employmentType: str = "Full-Time"
    openings: int = Field(default=1, ge=1)
    experience: str | None = None
    workMode: str | None = None
    salaryRange: str | None = None
    description: str | None = None
    eligibilityCriteria: str | None = None
    requirements: str | None = None
    applicationDeadline: str | None = None


class JobPostingUpdate(BaseModel):
    title: str | None = None
    department: str | None = None
    location: str | None = None
    employmentType: str | None = None
    openings: int | None = Field(default=None, ge=1)
    experience: str | None = None
    workMode: str | None = None
    salaryRange: str | None = None
    description: str | None = None
    eligibilityCriteria: str | None = None
    requirements: str | None = None
    applicationDeadline: str | None = None
    status: str | None = None


def _serialize_job(j: JobPosting, *, include_creator: bool = True) -> dict[str, Any]:
    data: dict[str, Any] = {
        "id": j.id,
        "title": j.title,
        "dept": j.department,
        "department": j.department,
        "location": j.location,
        "type": j.employment_type,
        "employmentType": j.employment_type,
        "openings": j.openings,
        "experience": j.experience or "",
        "workMode": j.work_mode or "On-site",
        "salaryRange": j.salary_range or "",
        "description": j.description or "",
        "eligibilityCriteria": getattr(j, "eligibility_criteria", None) or "",
        "requirements": j.requirements or "",
        "applicationDeadline": j.application_deadline or "",
        "status": "Active" if j.status == "OPEN" else j.status,
        "createdAt": j.created_at,
    }
    if not include_creator:
        data.pop("dept", None)
        data.pop("type", None)
        data.pop("status", None)
    return data


class ApplicantCreate(BaseModel):
    jobId: str = Field(..., min_length=1)
    fullName: str = Field(..., min_length=1)
    email: str = Field(..., min_length=3)
    phone: str | None = None
    roleTitle: str | None = None
    rating: str | None = None
    expectedCtc: str | None = None
    experience: str | None = None
    address: str | None = None
    references: str | None = None
    stage: str = "Applied"
    notes: str | None = None


class ApplicantUpdate(BaseModel):
    stage: str | None = None
    rating: str | None = None
    notes: str | None = None
    email: str | None = None
    rejectionReason: str | None = None
    sendEmail: bool = True


class ResendAcknowledgementRequest(BaseModel):
    email: str | None = None


class InterviewInviteRequest(BaseModel):
    email: str | None = None
    inviteType: str = "INTERVIEW"
    roundName: str = Field(..., min_length=2)
    scheduledDate: str = Field(..., min_length=4)
    scheduledTime: str = Field(..., min_length=2)
    mode: str = "Online / Video Call"
    meetingLink: str | None = None
    venue: str | None = None
    interviewer: str | None = None
    instructions: str | None = None
    moveToInterview: bool = True


class InterviewFeedbackRequest(BaseModel):
    roundName: str = Field(..., min_length=2)
    interviewer: str | None = None
    score: int = Field(..., ge=1, le=5)
    recommendation: str = "Proceed"
    comments: str | None = None
    nextStage: str | None = None
    sendRejectionEmail: bool = True


class PublicApplicationCreate(BaseModel):
    jobId: str = Field(..., min_length=1)
    fullName: str = Field(..., min_length=2)
    email: str = Field(..., min_length=3)
    phone: str | None = None
    expectedCtc: str | None = None
    experience: str | None = None
    address: str | None = None
    references: str | None = None
    resumeUrl: str | None = None
    resumeFileName: str | None = None
    resumeMimeType: str | None = None
    resumeBase64: str | None = None
    coverLetterText: str | None = None
    coverLetterFileName: str | None = None
    coverLetterMimeType: str | None = None
    coverLetterBase64: str | None = None
    notes: str | None = None


_MAX_UPLOAD_BYTES = 5 * 1024 * 1024
_ALLOWED_DOC_EXTENSIONS = {".pdf", ".doc", ".docx", ".txt", ".rtf", ".odt"}


def _validate_applicant_email(email: str) -> str:
    clean, error_msg = validate_recipient_email(email)
    if error_msg:
        raise AppError(status.HTTP_400_BAD_REQUEST, error_msg)
    return clean


def _sanitize_doc_filename(filename: str | None, fallback: str) -> str:
    base = os.path.basename((filename or "").strip())
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    return cleaned or fallback


def _validate_uploaded_doc(
    *,
    label: str,
    file_name: str | None,
    mime_type: str | None,
    raw_base64: str | None,
    fallback_name: str,
) -> tuple[str | None, str | None, str | None]:
    if not raw_base64 or not raw_base64.strip():
        return None, None, None

    cleaned_b64 = raw_base64.strip()
    detected_mime = (mime_type or "").strip() or "application/octet-stream"
    if cleaned_b64.startswith("data:") and "," in cleaned_b64:
        header, cleaned_b64 = cleaned_b64.split(",", 1)
        if not mime_type and ";" in header:
            detected_mime = header[5:].split(";", 1)[0].strip() or detected_mime

    safe_name = _sanitize_doc_filename(file_name, fallback_name)
    _, ext = os.path.splitext(safe_name.lower())
    if ext and ext not in _ALLOWED_DOC_EXTENSIONS:
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            f"{label} must be a PDF, DOC, DOCX, TXT, RTF, or ODT file.",
        )

    try:
        raw_bytes = base64.b64decode(cleaned_b64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise AppError(status.HTTP_400_BAD_REQUEST, f"Invalid {label} file encoding.") from exc

    if not raw_bytes:
        raise AppError(status.HTTP_400_BAD_REQUEST, f"{label} file cannot be empty.")
    if len(raw_bytes) > _MAX_UPLOAD_BYTES:
        raise AppError(status.HTTP_400_BAD_REQUEST, f"{label} exceeds the 5 MB upload limit.")

    canonical_b64 = base64.b64encode(raw_bytes).decode("ascii")
    return safe_name, detected_mime, canonical_b64


def _dispatch_applicant_acknowledgement(
    applicant: JobApplicant,
    job: JobPosting | None,
) -> dict[str, Any]:
    resume_label = applicant.resume_file_name or applicant.resume_url or "Provided"
    if applicant.cover_letter_file_name and applicant.cover_letter_text:
        cover_label = f"{applicant.cover_letter_file_name} + cover letter message"
    elif applicant.cover_letter_file_name:
        cover_label = applicant.cover_letter_file_name
    elif applicant.cover_letter_text:
        cover_label = "Cover letter message included"
    else:
        cover_label = "Not attached"

    return send_application_acknowledgement_email(
        to_email=applicant.email,
        applicant_name=applicant.full_name,
        application_id=applicant.id,
        job_title=(job.title if job else applicant.role_title) or "Open Position",
        department=(job.department if job else "General"),
        location=(job.location if job else "Hyderabad"),
        work_mode=(job.work_mode if job else None),
        resume_label=resume_label,
        cover_letter_label=cover_label,
    )


def _parse_json_list(raw: str | None) -> list[dict[str, Any]]:
    if not raw or not str(raw).strip():
        return []
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, list) else []
    except (TypeError, ValueError):
        return []


def _send_rejection_email_for_applicant(
    db: Session,
    applicant: JobApplicant,
    prev_stage: str,
    rejection_reason: str | None,
) -> dict[str, Any]:
    job = db.get(JobPosting, applicant.job_id)
    email_result = send_application_rejection_email(
        to_email=applicant.email,
        applicant_name=applicant.full_name,
        application_id=applicant.id,
        job_title=(job.title if job else applicant.role_title) or "Open Position",
        department=(job.department if job else "General"),
        stage_name=prev_stage or "Screening",
        rejection_reason=rejection_reason,
    )
    return {
        "emailSent": bool(email_result.get("emailSent")),
        "emailStatus": email_result.get("emailStatus", "failed"),
        "emailMessage": email_result.get("message", ""),
        "emailError": email_result.get("emailError", ""),
    }


def _serialize_applicant(a: JobApplicant) -> dict[str, Any]:
    return {
        "id": a.id,
        "jobId": a.job_id,
        "name": a.full_name,
        "fullName": a.full_name,
        "role": a.role_title or "",
        "email": a.email,
        "phone": a.phone,
        "rating": a.rating or "4.5/5",
        "expectedCtc": a.expected_ctc or "",
        "experience": getattr(a, "experience", None) or "",
        "address": getattr(a, "address", None) or "",
        "references": getattr(a, "references_info", None) or "",
        "resumeUrl": a.resume_url or "",
        "resumeFileName": a.resume_file_name or "",
        "hasResume": bool(a.resume_data_base64),
        "coverLetterText": a.cover_letter_text or "",
        "coverLetterFileName": a.cover_letter_file_name or "",
        "hasCoverLetter": bool(a.cover_letter_data_base64 or a.cover_letter_text),
        "interviews": _parse_json_list(getattr(a, "interviews_json", None)),
        "feedbacks": _parse_json_list(getattr(a, "feedback_json", None)),
        "stage": a.stage,
        "notes": a.notes,
        "createdAt": a.created_at,
    }


class OffboardingCreate(BaseModel):
    employeeId: str = Field(..., min_length=1)
    employeeName: str | None = None
    roleTitle: str | None = None
    department: str | None = None
    exitType: str = "RESIGNATION"
    resignationDate: str | None = None
    lastWorkingDay: str = Field(..., min_length=8)
    reason: str | None = None
    checklist: dict[str, bool] | None = None


class OffboardingUpdate(BaseModel):
    clearanceStatus: str | None = None
    checklist: dict[str, bool] | None = None


@router.get("/recruitment/jobs")
def list_jobs(user: CurrentUser = Depends(require_hr), db: Session = Depends(get_db)):
    tenant_id = require_verified_tenant_context(db, user)
    jobs = db.scalars(
        select(JobPosting)
        .where(JobPosting.tenant_id == tenant_id)
        .order_by(JobPosting.created_at.desc())
    ).all()
    return {
        "count": len(jobs),
        "data": [_serialize_job(j) for j in jobs],
    }


@router.post("/recruitment/jobs", status_code=status.HTTP_201_CREATED)
def create_job(
    payload: JobPostingCreate,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    job = JobPosting(
        id=f"JOB_{secrets.token_hex(4)}",
        tenant_id=tenant_id,
        title=payload.title.strip(),
        department=payload.department.strip(),
        location=payload.location.strip(),
        employment_type=payload.employmentType.strip(),
        openings=payload.openings,
        experience=payload.experience.strip() if payload.experience else None,
        work_mode=payload.workMode.strip() if payload.workMode else "On-site",
        salary_range=payload.salaryRange.strip() if payload.salaryRange else None,
        description=payload.description.strip() if payload.description else None,
        eligibility_criteria=payload.eligibilityCriteria.strip() if payload.eligibilityCriteria else None,
        requirements=payload.requirements.strip() if payload.requirements else None,
        application_deadline=payload.applicationDeadline.strip() if payload.applicationDeadline else None,
        created_by=user.employee_id,
    )
    db.add(job)
    db.commit()
    return {
        "success": True,
        "id": job.id,
        "data": _serialize_job(job),
    }


@router.patch("/recruitment/jobs/{job_id}")
def update_job(
    job_id: str,
    payload: JobPostingUpdate,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    job = db.get(JobPosting, job_id)
    if not job or job.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Job posting not found.")

    if payload.title is not None and payload.title.strip():
        job.title = payload.title.strip()
    if payload.department is not None and payload.department.strip():
        job.department = payload.department.strip()
    if payload.location is not None and payload.location.strip():
        job.location = payload.location.strip()
    if payload.employmentType is not None and payload.employmentType.strip():
        job.employment_type = payload.employmentType.strip()
    if payload.openings is not None:
        job.openings = payload.openings
    if payload.experience is not None:
        job.experience = payload.experience.strip() or None
    if payload.workMode is not None:
        job.work_mode = payload.workMode.strip() or "On-site"
    if payload.salaryRange is not None:
        job.salary_range = payload.salaryRange.strip() or None
    if payload.description is not None:
        job.description = payload.description.strip() or None
    if payload.eligibilityCriteria is not None:
        job.eligibility_criteria = payload.eligibilityCriteria.strip() or None
    if payload.requirements is not None:
        job.requirements = payload.requirements.strip() or None
    if payload.applicationDeadline is not None:
        job.application_deadline = payload.applicationDeadline.strip() or None
    if payload.status is not None and payload.status.strip():
        normalized = payload.status.strip().upper()
        job.status = "OPEN" if normalized in {"OPEN", "ACTIVE"} else normalized

    db.commit()
    return {
        "success": True,
        "id": job.id,
        "data": _serialize_job(job),
    }


@router.delete("/recruitment/jobs/{job_id}")
def close_job(
    job_id: str,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    job = db.get(JobPosting, job_id)
    if not job or job.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Job posting not found.")
    linked_applicants = db.scalars(
        select(JobApplicant).where(JobApplicant.job_id == job_id)
    ).all()
    for applicant in linked_applicants:
        db.delete(applicant)
    db.delete(job)
    db.commit()
    return {"success": True, "id": job_id}


@router.get("/recruitment/applicants")
def list_applicants(user: CurrentUser = Depends(require_hr), db: Session = Depends(get_db)):
    tenant_id = require_verified_tenant_context(db, user)
    rows = db.scalars(
        select(JobApplicant)
        .where(JobApplicant.tenant_id == tenant_id)
        .order_by(JobApplicant.created_at.desc())
    ).all()
    return {
        "count": len(rows),
        "data": [_serialize_applicant(a) for a in rows],
    }


@router.post("/recruitment/applicants", status_code=status.HTTP_201_CREATED)
def create_applicant(
    payload: ApplicantCreate,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    job = db.get(JobPosting, payload.jobId)
    if not job or job.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Job posting not found.")
    clean_email = _validate_applicant_email(payload.email)
    applicant = JobApplicant(
        id=f"APP_{secrets.token_hex(4)}",
        job_id=payload.jobId,
        tenant_id=tenant_id,
        full_name=payload.fullName.strip(),
        email=clean_email,
        phone=payload.phone,
        role_title=payload.roleTitle or job.title,
        rating=payload.rating or "4.5/5",
        expected_ctc=payload.expectedCtc or "",
        experience=payload.experience.strip() if payload.experience else None,
        address=payload.address.strip() if payload.address else None,
        references_info=payload.references.strip() if payload.references else None,
        stage=payload.stage.strip() or "Applied",
        notes=payload.notes,
    )
    db.add(applicant)
    db.commit()
    email_result = _dispatch_applicant_acknowledgement(applicant, job)
    return {
        "success": True,
        "id": applicant.id,
        "emailSent": bool(email_result.get("emailSent")),
        "emailStatus": email_result.get("emailStatus", "failed"),
        "emailMessage": email_result.get("message", ""),
        "data": _serialize_applicant(applicant),
    }


@router.post("/recruitment/applicants/{applicant_id}/resend-acknowledgement")
def resend_applicant_acknowledgement(
    applicant_id: str,
    payload: ResendAcknowledgementRequest | None = None,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    applicant = db.get(JobApplicant, applicant_id)
    if not applicant or applicant.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Applicant not found.")

    if payload and payload.email is not None and payload.email.strip():
        applicant.email = _validate_applicant_email(payload.email)
        db.commit()

    job = db.get(JobPosting, applicant.job_id)
    email_result = _dispatch_applicant_acknowledgement(applicant, job)
    return {
        "success": True,
        "id": applicant.id,
        "email": applicant.email,
        "emailSent": bool(email_result.get("emailSent")),
        "emailStatus": email_result.get("emailStatus", "failed"),
        "emailMessage": email_result.get("message", ""),
        "emailError": email_result.get("emailError", ""),
        "data": _serialize_applicant(applicant),
    }


@router.post("/recruitment/applicants/{applicant_id}/send-interview-invite")
def send_applicant_interview_invite(
    applicant_id: str,
    payload: InterviewInviteRequest,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    applicant = db.get(JobApplicant, applicant_id)
    if not applicant or applicant.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Applicant not found.")

    if payload.email is not None and payload.email.strip():
        applicant.email = _validate_applicant_email(payload.email)
    else:
        applicant.email = _validate_applicant_email(applicant.email)

    if payload.moveToInterview:
        applicant.stage = "Interview"

    round_name = payload.roundName.strip()
    sched_date = payload.scheduledDate.strip()
    sched_time = payload.scheduledTime.strip()
    mode = payload.mode.strip() or "Online / Video Call"

    summary_parts = [f"[{sched_date} {sched_time}] {round_name} ({mode})"]
    if payload.meetingLink and payload.meetingLink.strip():
        summary_parts.append(f"Link: {payload.meetingLink.strip()}")
    if payload.venue and payload.venue.strip():
        summary_parts.append(f"Venue: {payload.venue.strip()}")
    if payload.interviewer and payload.interviewer.strip():
        summary_parts.append(f"Panel: {payload.interviewer.strip()}")
    if payload.instructions and payload.instructions.strip():
        summary_parts.append(f"Notes: {payload.instructions.strip()}")
    invite_note = " · ".join(summary_parts)
    applicant.notes = f"{applicant.notes}\n{invite_note}".strip() if applicant.notes else invite_note

    interviews = _parse_json_list(getattr(applicant, "interviews_json", None))
    interviews.append(
        {
            "id": f"INT_{secrets.token_hex(4)}",
            "inviteType": payload.inviteType,
            "roundName": round_name,
            "scheduledDate": sched_date,
            "scheduledTime": sched_time,
            "mode": mode,
            "meetingLink": payload.meetingLink.strip() if payload.meetingLink else "",
            "venue": payload.venue.strip() if payload.venue else "",
            "interviewer": payload.interviewer.strip() if payload.interviewer else "",
            "instructions": payload.instructions.strip() if payload.instructions else "",
            "status": "Scheduled",
            "createdAt": utc_now_str(),
        }
    )
    applicant.interviews_json = json.dumps(interviews)

    db.commit()

    job = db.get(JobPosting, applicant.job_id)
    email_result = send_interview_invitation_email(
        to_email=applicant.email,
        applicant_name=applicant.full_name,
        application_id=applicant.id,
        job_title=(job.title if job else applicant.role_title) or "Open Position",
        department=(job.department if job else "General"),
        invite_type=payload.inviteType,
        round_name=round_name,
        scheduled_date=sched_date,
        scheduled_time=sched_time,
        mode=mode,
        meeting_link=payload.meetingLink,
        venue=payload.venue,
        interviewer=payload.interviewer,
        instructions=payload.instructions,
    )
    return {
        "success": True,
        "id": applicant.id,
        "stage": applicant.stage,
        "email": applicant.email,
        "emailSent": bool(email_result.get("emailSent")),
        "emailStatus": email_result.get("emailStatus", "failed"),
        "emailMessage": email_result.get("message", ""),
        "emailError": email_result.get("emailError", ""),
        "data": _serialize_applicant(applicant),
    }


@router.get("/recruitment/applicants/{applicant_id}/document/{doc_kind}")
def download_applicant_document(
    applicant_id: str,
    doc_kind: str,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    applicant = db.get(JobApplicant, applicant_id)
    if not applicant or applicant.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Applicant not found.")

    kind = doc_kind.strip().lower()
    if kind == "resume":
        if not applicant.resume_data_base64:
            raise AppError(status.HTTP_404_NOT_FOUND, "No uploaded resume file for this applicant.")
        try:
            raw_bytes = base64.b64decode(applicant.resume_data_base64, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise AppError(status.HTTP_400_BAD_REQUEST, "Stored resume file content is corrupted.") from exc
        file_name = _sanitize_doc_filename(applicant.resume_file_name, f"{applicant.id}_resume.pdf")
        media_type = applicant.resume_mime_type or "application/pdf"
    elif kind in {"cover_letter", "cover-letter"}:
        if applicant.cover_letter_data_base64:
            try:
                raw_bytes = base64.b64decode(applicant.cover_letter_data_base64, validate=True)
            except (binascii.Error, ValueError) as exc:
                raise AppError(status.HTTP_400_BAD_REQUEST, "Stored cover letter content is corrupted.") from exc
            file_name = _sanitize_doc_filename(
                applicant.cover_letter_file_name, f"{applicant.id}_cover_letter.pdf"
            )
            media_type = applicant.cover_letter_mime_type or "application/pdf"
        elif applicant.cover_letter_text:
            raw_bytes = applicant.cover_letter_text.encode("utf-8")
            file_name = _sanitize_doc_filename(
                f"{applicant.full_name}_cover_letter.txt", f"{applicant.id}_cover_letter.txt"
            )
            media_type = "text/plain; charset=utf-8"
        else:
            raise AppError(status.HTTP_404_NOT_FOUND, "No cover letter provided for this applicant.")
    else:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Document type must be 'resume' or 'cover_letter'.")

    return Response(
        content=raw_bytes,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{file_name}"'},
    )


@router.patch("/recruitment/applicants/{applicant_id}")
def update_applicant(
    applicant_id: str,
    payload: ApplicantUpdate,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    applicant = db.get(JobApplicant, applicant_id)
    if not applicant or applicant.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Applicant not found.")

    prev_stage = (applicant.stage or "").strip()
    next_stage = payload.stage.strip() if payload.stage is not None else prev_stage

    if payload.stage is not None:
        applicant.stage = "Rejected" if next_stage.lower() == "rejected" else next_stage
    if payload.rating is not None:
        applicant.rating = payload.rating.strip()
    if payload.notes is not None:
        applicant.notes = payload.notes
    if payload.email is not None and payload.email.strip():
        applicant.email = _validate_applicant_email(payload.email)
    if payload.rejectionReason and payload.rejectionReason.strip():
        reason_line = f"Rejection Reason ({prev_stage or 'Review'}): {payload.rejectionReason.strip()}"
        applicant.notes = f"{applicant.notes}\n{reason_line}".strip() if applicant.notes else reason_line

    db.commit()

    response_payload: dict[str, Any] = {
        "success": True,
        "id": applicant.id,
        "stage": applicant.stage,
    }
    if applicant.stage == "Rejected" and prev_stage.lower() != "rejected" and payload.sendEmail:
        response_payload.update(
            _send_rejection_email_for_applicant(db, applicant, prev_stage, payload.rejectionReason)
        )
    return response_payload


@router.post("/recruitment/applicants/{applicant_id}/feedback")
def submit_applicant_feedback(
    applicant_id: str,
    payload: InterviewFeedbackRequest,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    applicant = db.get(JobApplicant, applicant_id)
    if not applicant or applicant.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Applicant not found.")

    prev_stage = (applicant.stage or "").strip()
    round_name = payload.roundName.strip()
    interviewer_name = (
        payload.interviewer
        or getattr(user, "full_name", None)
        or getattr(user, "name", None)
        or user.email
        or "HR Panel"
    ).strip()
    recommendation = payload.recommendation.strip() or "Proceed"
    comments = (payload.comments or "").strip()

    feedbacks = _parse_json_list(getattr(applicant, "feedback_json", None))
    entry = {
        "id": f"FB_{secrets.token_hex(4)}",
        "roundName": round_name,
        "interviewer": interviewer_name,
        "score": int(payload.score),
        "recommendation": recommendation,
        "comments": comments,
        "createdAt": utc_now_str(),
    }
    feedbacks.append(entry)
    applicant.feedback_json = json.dumps(feedbacks)

    avg_score = sum(float(item.get("score") or 0) for item in feedbacks) / len(feedbacks)
    applicant.rating = f"{avg_score:.1f}/5"

    interviews = _parse_json_list(getattr(applicant, "interviews_json", None))
    for item in reversed(interviews):
        if (item.get("roundName") or "").strip().lower() == round_name.lower():
            item["status"] = "Completed"
            break
    applicant.interviews_json = json.dumps(interviews)

    feedback_note = f"[Feedback · {round_name}] {payload.score}/5 ({recommendation}) by {interviewer_name}"
    if comments:
        feedback_note = f"{feedback_note}: {comments}"
    applicant.notes = f"{applicant.notes}\n{feedback_note}".strip() if applicant.notes else feedback_note

    if payload.nextStage and payload.nextStage.strip():
        cleaned_stage = payload.nextStage.strip()
        applicant.stage = "Rejected" if cleaned_stage.lower() == "rejected" else cleaned_stage

    db.commit()

    response_payload: dict[str, Any] = {
        "success": True,
        "id": applicant.id,
        "stage": applicant.stage,
        "rating": applicant.rating,
        "feedback": entry,
        "data": _serialize_applicant(applicant),
    }
    if (
        applicant.stage == "Rejected"
        and prev_stage.lower() != "rejected"
        and payload.sendRejectionEmail
    ):
        response_payload.update(
            _send_rejection_email_for_applicant(db, applicant, prev_stage, comments or recommendation)
        )
    return response_payload


@router.get("/offboarding")
def list_offboarding(user: CurrentUser = Depends(require_hr), db: Session = Depends(get_db)):
    tenant_id = require_verified_tenant_context(db, user)
    rows = db.scalars(
        select(OffboardingRecord)
        .where(OffboardingRecord.tenant_id == tenant_id)
        .order_by(OffboardingRecord.created_at.desc())
    ).all()
    default_checklist = {
        "itAssets": False,
        "financeSettlement": False,
        "managerHandover": False,
        "exitInterview": False,
    }
    return {
        "count": len(rows),
        "data": [
            {
                "id": r.id,
                "empId": r.employee_id,
                "employeeId": r.employee_id,
                "name": r.employee_name or r.employee_id,
                "role": r.role_title or "Employee",
                "department": r.department or "Engineering",
                "exitType": r.exit_type,
                "resignationDate": r.resignation_date or r.created_at[:10],
                "lastWorkingDay": r.last_working_day,
                "reason": r.reason,
                "status": r.clearance_status,
                "clearanceStatus": r.clearance_status,
                "checklist": {**default_checklist, **json.loads(r.checklist_json or "{}")},
                "createdAt": r.created_at,
            }
            for r in rows
        ],
    }


@router.post("/offboarding", status_code=status.HTTP_201_CREATED)
def create_offboarding(
    payload: OffboardingCreate,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    from app.models.core import Employee
    tenant_id = require_verified_tenant_context(db, user)
    target_emp = db.get(Employee, payload.employeeId.strip().upper())
    if target_emp:
        _, target_tenant = resolve_employee_tenant_context(db, target_emp)
        if not target_tenant or target_tenant.id != tenant_id:
            raise AppError(status.HTTP_403_FORBIDDEN, "Employee does not belong to your organization.")
    checklist = payload.checklist or {
        "itAssets": False,
        "financeSettlement": False,
        "managerHandover": False,
        "exitInterview": False,
    }
    record = OffboardingRecord(
        id=f"EXIT_{secrets.token_hex(4)}",
        employee_id=payload.employeeId.strip().upper(),
        tenant_id=tenant_id,
        employee_name=payload.employeeName,
        role_title=payload.roleTitle,
        department=payload.department,
        exit_type=payload.exitType.strip(),
        resignation_date=payload.resignationDate,
        last_working_day=payload.lastWorkingDay.strip(),
        reason=payload.reason,
        clearance_status="Pending Approval",
        checklist_json=json.dumps(checklist),
        initiated_by=user.employee_id,
    )
    db.add(record)
    db.commit()
    return {"success": True, "id": record.id}


@router.patch("/offboarding/{record_id}")
def update_offboarding(
    record_id: str,
    payload: OffboardingUpdate,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    record = db.get(OffboardingRecord, record_id)
    if not record or record.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Offboarding record not found.")
    if payload.clearanceStatus is not None:
        record.clearance_status = payload.clearanceStatus.strip()
    if payload.checklist is not None:
        current = json.loads(record.checklist_json or "{}")
        current.update(payload.checklist)
        record.checklist_json = json.dumps(current)
    db.commit()
    return {"success": True, "id": record.id, "status": record.clearance_status}


@router.get("/public/careers/jobs")
def list_public_careers_jobs(db: Session = Depends(get_db)):
    jobs = db.scalars(
        select(JobPosting)
        .where(JobPosting.status == "OPEN")
        .order_by(JobPosting.created_at.desc())
    ).all()
    return {
        "count": len(jobs),
        "data": [_serialize_job(j, include_creator=False) for j in jobs],
    }


@router.post("/public/careers/apply", status_code=status.HTTP_201_CREATED)
def submit_public_career_application(
    payload: PublicApplicationCreate,
    db: Session = Depends(get_db),
):
    job = db.get(JobPosting, payload.jobId.strip())
    if not job or (job.status or "").upper() != "OPEN":
        raise AppError(status.HTTP_404_NOT_FOUND, "This job opening is closed or unavailable.")

    clean_email = _validate_applicant_email(payload.email)
    existing = db.scalars(
        select(JobApplicant).where(
            JobApplicant.job_id == job.id,
            func.lower(JobApplicant.email) == clean_email,
        )
    ).first()
    if existing:
        raise AppError(
            status.HTTP_409_CONFLICT,
            "You have already applied for this position with this email address.",
        )

    resume_file_name, resume_mime_type, resume_b64 = _validate_uploaded_doc(
        label="Resume",
        file_name=payload.resumeFileName,
        mime_type=payload.resumeMimeType,
        raw_base64=payload.resumeBase64,
        fallback_name="resume.pdf",
    )
    cover_file_name, cover_mime_type, cover_b64 = _validate_uploaded_doc(
        label="Cover letter",
        file_name=payload.coverLetterFileName,
        mime_type=payload.coverLetterMimeType,
        raw_base64=payload.coverLetterBase64,
        fallback_name="cover_letter.pdf",
    )

    resume_url = payload.resumeUrl.strip() if payload.resumeUrl and payload.resumeUrl.strip() else None
    cover_text = payload.coverLetterText.strip() if payload.coverLetterText and payload.coverLetterText.strip() else None
    exp_text = payload.experience.strip() if payload.experience and payload.experience.strip() else None
    addr_text = payload.address.strip() if payload.address and payload.address.strip() else None
    ref_text = payload.references.strip() if payload.references and payload.references.strip() else None
    extra_notes = payload.notes.strip() if payload.notes and payload.notes.strip() else None

    combined_notes = "\n".join(
        part
        for part in [
            f"Experience: {exp_text}" if exp_text else "",
            f"Address: {addr_text}" if addr_text else "",
            f"References: {ref_text}" if ref_text else "",
            f"Resume File: {resume_file_name}" if resume_file_name else "",
            f"Resume/Portfolio: {resume_url}" if resume_url else "",
            f"Cover Letter File: {cover_file_name}" if cover_file_name else "",
            f"Cover Letter: {cover_text}" if cover_text else "",
            extra_notes or "",
        ]
        if part
    ) or None

    effective_tenant_id = job.tenant_id
    if not effective_tenant_id and job.created_by:
        creator = db.get(Employee, job.created_by)
        if creator:
            org, tenant = resolve_employee_tenant_context(db, creator)
            effective_tenant_id = tenant.id if tenant else (org.tenant_id if org else None)

    applicant = JobApplicant(
        id=f"APP_{secrets.token_hex(4)}",
        job_id=job.id,
        tenant_id=effective_tenant_id,
        full_name=payload.fullName.strip(),
        email=clean_email,
        phone=payload.phone.strip() if payload.phone else None,
        role_title=job.title,
        rating="New",
        expected_ctc=payload.expectedCtc.strip() if payload.expectedCtc else "",
        experience=exp_text,
        address=addr_text,
        references_info=ref_text,
        resume_url=resume_url,
        resume_file_name=resume_file_name,
        resume_mime_type=resume_mime_type,
        resume_data_base64=resume_b64,
        cover_letter_text=cover_text,
        cover_letter_file_name=cover_file_name,
        cover_letter_mime_type=cover_mime_type,
        cover_letter_data_base64=cover_b64,
        stage="Applied",
        notes=combined_notes,
    )
    db.add(applicant)
    db.commit()

    email_result = _dispatch_applicant_acknowledgement(applicant, job)

    return {
        "success": True,
        "id": applicant.id,
        "jobTitle": job.title,
        "hasResume": bool(resume_b64),
        "resumeFileName": resume_file_name or "",
        "hasCoverLetter": bool(cover_b64 or cover_text),
        "coverLetterFileName": cover_file_name or "",
        "emailSent": bool(email_result.get("emailSent")),
        "emailStatus": email_result.get("emailStatus", "failed"),
        "emailMessage": email_result.get("message", ""),
        "emailError": email_result.get("emailError", ""),
        "message": f"Application submitted for {job.title}.",
    }
