"""Employee documents vault and HR pre-joining onboarding workflow endpoints."""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, HR_ROLES, authenticate, require_hr
from app.models.core import Employee, EmployeeDocument, OnboardingCandidate

router = APIRouter(tags=["Documents & Onboarding"])


class DocumentCreate(BaseModel):
    employeeId: str | None = None
    name: str = Field(..., min_length=1)
    category: str = "Personal"
    fileSize: str = "1.0 MB"
    expiryDate: str | None = None
    meta: dict[str, Any] | None = None


class DocumentVerify(BaseModel):
    status: str = Field(..., min_length=3)
    reason: str | None = None


class OnboardingCandidateCreate(BaseModel):
    name: str = Field(..., min_length=1)
    email: str = Field(..., min_length=3)
    roleTitle: str = "Employee"
    department: str = "Engineering"
    joiningDate: str | None = None
    documents: dict[str, Any] | None = None
    offer: dict[str, Any] | None = None


class OnboardingCandidateUpdate(BaseModel):
    status: str | None = None
    round1Status: str | None = None
    round2Status: str | None = None
    documents: dict[str, Any] | None = None
    offer: dict[str, Any] | None = None


def _serialize_doc(d: EmployeeDocument) -> dict[str, Any]:
    return {
        "id": d.id,
        "employeeId": d.employee_id,
        "employeeName": d.employee_name or d.employee_id,
        "name": d.name,
        "category": d.category,
        "uploadedBy": d.uploaded_by or "Me",
        "uploadDate": (d.created_at or "")[:10],
        "size": d.file_size,
        "status": d.status,
        "expiryDate": d.expiry_date,
        "meta": json.loads(d.meta_json or "{}"),
        "readOnly": d.status == "Verified",
        "createdAt": d.created_at,
    }


def _serialize_candidate(c: OnboardingCandidate) -> dict[str, Any]:
    return {
        "id": c.id,
        "name": c.name,
        "email": c.email,
        "role": c.role_title,
        "roleTitle": c.role_title,
        "department": c.department,
        "status": c.status,
        "round1Status": c.round1_status,
        "round2Status": c.round2_status,
        "joiningDate": c.joining_date,
        "documents": json.loads(c.documents_json or "{}"),
        "offer": json.loads(c.offer_json or "{}"),
        "createdAt": c.created_at,
    }


@router.get("/documents")
def list_documents(
    employeeId: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    stmt = select(EmployeeDocument)
    if user.role.upper() in HR_ROLES:
        if employeeId:
            stmt = stmt.where(EmployeeDocument.employee_id == employeeId.strip())
    else:
        stmt = stmt.where(EmployeeDocument.employee_id == user.employee_id)
    rows = db.scalars(stmt.order_by(EmployeeDocument.created_at.desc())).all()
    items = [_serialize_doc(d) for d in rows]
    return {"count": len(items), "data": items}


@router.post("/documents", status_code=status.HTTP_201_CREATED)
def upload_document(
    payload: DocumentCreate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    target_emp = (payload.employeeId or user.employee_id).strip()
    if target_emp != user.employee_id and user.role.upper() not in HR_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to upload document for another employee.")
    emp = db.get(Employee, target_emp)
    doc = EmployeeDocument(
        id=f"DOC_{secrets.token_hex(4)}",
        employee_id=target_emp,
        employee_name=emp.name if emp else target_emp,
        name=payload.name.strip(),
        category=payload.category.strip(),
        file_size=payload.fileSize.strip(),
        status="Pending verification",
        expiry_date=payload.expiryDate,
        uploaded_by="Me" if target_emp == user.employee_id else user.employee_id,
        meta_json=json.dumps(payload.meta or {}),
    )
    db.add(doc)
    db.commit()
    return {"success": True, "id": doc.id, "data": _serialize_doc(doc)}


@router.patch("/documents/{doc_id}")
def verify_document(
    doc_id: str,
    payload: DocumentVerify,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    doc = db.get(EmployeeDocument, doc_id)
    if not doc:
        raise AppError(status.HTTP_404_NOT_FOUND, "Document not found.")
    doc.status = payload.status.strip()
    if payload.reason:
        meta = json.loads(doc.meta_json or "{}")
        meta["reviewReason"] = payload.reason
        doc.meta_json = json.dumps(meta)
    db.commit()
    return {"success": True, "data": _serialize_doc(doc)}


@router.delete("/documents/{doc_id}")
def delete_document(
    doc_id: str,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    doc = db.get(EmployeeDocument, doc_id)
    if not doc:
        raise AppError(status.HTTP_404_NOT_FOUND, "Document not found.")
    if doc.employee_id != user.employee_id and user.role.upper() not in HR_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to delete this document.")
    if doc.status == "Verified" and user.role.upper() not in HR_ROLES:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Verified documents cannot be deleted.")
    db.delete(doc)
    db.commit()
    return {"success": True, "id": doc_id}


@router.get("/onboarding/candidates")
def list_onboarding_candidates(_user: CurrentUser = Depends(require_hr), db: Session = Depends(get_db)):
    rows = db.scalars(select(OnboardingCandidate).order_by(OnboardingCandidate.created_at.desc())).all()
    items = [_serialize_candidate(c) for c in rows]
    return {"count": len(items), "data": items}


@router.post("/onboarding/candidates", status_code=status.HTTP_201_CREATED)
def create_onboarding_candidate(
    payload: OnboardingCandidateCreate,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    cand = OnboardingCandidate(
        id=f"ONB_{secrets.token_hex(4)}",
        name=payload.name.strip(),
        email=payload.email.strip().lower(),
        role_title=payload.roleTitle.strip(),
        department=payload.department.strip(),
        joining_date=payload.joiningDate,
        documents_json=json.dumps(payload.documents or {}),
        offer_json=json.dumps(payload.offer or {}),
    )
    db.add(cand)
    db.commit()
    return {"success": True, "id": cand.id, "data": _serialize_candidate(cand)}


@router.patch("/onboarding/candidates/{cand_id}")
def update_onboarding_candidate(
    cand_id: str,
    payload: OnboardingCandidateUpdate,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    cand = db.get(OnboardingCandidate, cand_id)
    if not cand:
        raise AppError(status.HTTP_404_NOT_FOUND, "Onboarding candidate not found.")
    if payload.status is not None:
        cand.status = payload.status.strip()
    if payload.round1Status is not None:
        cand.round1_status = payload.round1Status.strip()
    if payload.round2Status is not None:
        cand.round2_status = payload.round2Status.strip()
    if payload.documents is not None:
        curr_docs = json.loads(cand.documents_json or "{}")
        curr_docs.update(payload.documents)
        cand.documents_json = json.dumps(curr_docs)
    if payload.offer is not None:
        curr_offer = json.loads(cand.offer_json or "{}")
        curr_offer.update(payload.offer)
        cand.offer_json = json.dumps(curr_offer)
    db.commit()
    return {"success": True, "data": _serialize_candidate(cand)}
