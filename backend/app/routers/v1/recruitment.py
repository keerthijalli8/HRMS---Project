"""Recruitment job postings, applicants, and offboarding workflow endpoints."""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, require_hr
from app.models.core import JobApplicant, JobPosting, OffboardingRecord

router = APIRouter(tags=["Recruitment & Offboarding"])


class JobPostingCreate(BaseModel):
    title: str = Field(..., min_length=1)
    department: str = Field(..., min_length=1)
    location: str = "Hyderabad"
    employmentType: str = "Full-Time"
    openings: int = Field(default=1, ge=1)


class ApplicantCreate(BaseModel):
    jobId: str = Field(..., min_length=1)
    fullName: str = Field(..., min_length=1)
    email: str = Field(..., min_length=3)
    phone: str | None = None
    roleTitle: str | None = None
    rating: str | None = None
    expectedCtc: str | None = None
    stage: str = "Applied"
    notes: str | None = None


class ApplicantUpdate(BaseModel):
    stage: str | None = None
    rating: str | None = None
    notes: str | None = None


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
def list_jobs(_user: CurrentUser = Depends(require_hr), db: Session = Depends(get_db)):
    jobs = db.scalars(select(JobPosting).order_by(JobPosting.created_at.desc())).all()
    return {
        "count": len(jobs),
        "data": [
            {
                "id": j.id,
                "title": j.title,
                "dept": j.department,
                "department": j.department,
                "location": j.location,
                "type": j.employment_type,
                "employmentType": j.employment_type,
                "openings": j.openings,
                "status": "Active" if j.status == "OPEN" else j.status,
                "createdAt": j.created_at,
            }
            for j in jobs
        ],
    }


@router.post("/recruitment/jobs", status_code=status.HTTP_201_CREATED)
def create_job(
    payload: JobPostingCreate,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    job = JobPosting(
        id=f"JOB_{secrets.token_hex(4)}",
        title=payload.title.strip(),
        department=payload.department.strip(),
        location=payload.location.strip(),
        employment_type=payload.employmentType.strip(),
        openings=payload.openings,
        created_by=user.employee_id,
    )
    db.add(job)
    db.commit()
    return {
        "success": True,
        "id": job.id,
        "data": {
            "id": job.id,
            "title": job.title,
            "dept": job.department,
            "department": job.department,
            "location": job.location,
            "type": job.employment_type,
            "employmentType": job.employment_type,
            "openings": job.openings,
            "status": "Active" if job.status == "OPEN" else job.status,
            "createdAt": job.created_at,
        },
    }


@router.delete("/recruitment/jobs/{job_id}")
def close_job(
    job_id: str,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    job = db.get(JobPosting, job_id)
    if not job:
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
def list_applicants(_user: CurrentUser = Depends(require_hr), db: Session = Depends(get_db)):
    rows = db.scalars(select(JobApplicant).order_by(JobApplicant.created_at.desc())).all()
    return {
        "count": len(rows),
        "data": [
            {
                "id": a.id,
                "jobId": a.job_id,
                "name": a.full_name,
                "fullName": a.full_name,
                "role": a.role_title or "",
                "email": a.email,
                "phone": a.phone,
                "rating": a.rating or "4.5/5",
                "expectedCtc": a.expected_ctc or "",
                "stage": a.stage,
                "notes": a.notes,
                "createdAt": a.created_at,
            }
            for a in rows
        ],
    }


@router.post("/recruitment/applicants", status_code=status.HTTP_201_CREATED)
def create_applicant(
    payload: ApplicantCreate,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    job = db.get(JobPosting, payload.jobId)
    if not job:
        raise AppError(status.HTTP_404_NOT_FOUND, "Job posting not found.")
    applicant = JobApplicant(
        id=f"APP_{secrets.token_hex(4)}",
        job_id=payload.jobId,
        full_name=payload.fullName.strip(),
        email=payload.email.strip().lower(),
        phone=payload.phone,
        role_title=payload.roleTitle or job.title,
        rating=payload.rating or "4.5/5",
        expected_ctc=payload.expectedCtc or "",
        stage=payload.stage.strip() or "Applied",
        notes=payload.notes,
    )
    db.add(applicant)
    db.commit()
    return {
        "success": True,
        "id": applicant.id,
        "data": {
            "id": applicant.id,
            "jobId": applicant.job_id,
            "name": applicant.full_name,
            "fullName": applicant.full_name,
            "role": applicant.role_title or "",
            "email": applicant.email,
            "phone": applicant.phone,
            "rating": applicant.rating or "4.5/5",
            "expectedCtc": applicant.expected_ctc or "",
            "stage": applicant.stage,
            "notes": applicant.notes,
            "createdAt": applicant.created_at,
        },
    }


@router.patch("/recruitment/applicants/{applicant_id}")
def update_applicant(
    applicant_id: str,
    payload: ApplicantUpdate,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    applicant = db.get(JobApplicant, applicant_id)
    if not applicant:
        raise AppError(status.HTTP_404_NOT_FOUND, "Applicant not found.")
    if payload.stage is not None:
        applicant.stage = payload.stage.strip()
    if payload.rating is not None:
        applicant.rating = payload.rating.strip()
    if payload.notes is not None:
        applicant.notes = payload.notes
    db.commit()
    return {"success": True, "id": applicant.id, "stage": applicant.stage}


@router.get("/offboarding")
def list_offboarding(_user: CurrentUser = Depends(require_hr), db: Session = Depends(get_db)):
    rows = db.scalars(select(OffboardingRecord).order_by(OffboardingRecord.created_at.desc())).all()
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
    checklist = payload.checklist or {
        "itAssets": False,
        "financeSettlement": False,
        "managerHandover": False,
        "exitInterview": False,
    }
    record = OffboardingRecord(
        id=f"EXIT_{secrets.token_hex(4)}",
        employee_id=payload.employeeId.strip().upper(),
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
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    record = db.get(OffboardingRecord, record_id)
    if not record:
        raise AppError(status.HTTP_404_NOT_FOUND, "Offboarding record not found.")
    if payload.clearanceStatus is not None:
        record.clearance_status = payload.clearanceStatus.strip()
    if payload.checklist is not None:
        current = json.loads(record.checklist_json or "{}")
        current.update(payload.checklist)
        record.checklist_json = json.dumps(current)
    db.commit()
    return {"success": True, "id": record.id, "status": record.clearance_status}
