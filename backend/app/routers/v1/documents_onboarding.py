"""Employee documents vault and HR pre-joining onboarding workflow endpoints."""

from __future__ import annotations

import base64
import binascii
from datetime import datetime, timezone
import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Header, Query, Response, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func, inspect, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    AppError,
    CurrentUser,
    HR_ROLES,
    authenticate,
    get_leave_accessible_employee_ids,
    require_hr,
    require_verified_tenant_context,
    verify_onboarding_token,
)
from app.models.core import (
    DashboardState,
    Employee,
    EmployeeDocument,
    JobApplicant,
    NotificationItem,
    OnboardingCandidate,
)

router = APIRouter(tags=["Documents & Onboarding"])


def _document_scope(db: Session, user: CurrentUser) -> set[str]:
    """Return employee ids visible to this user after tenant verification."""
    return set(get_leave_accessible_employee_ids(db, user) or [])


def _require_document_employee(db: Session, user: CurrentUser, employee_id: str) -> Employee:
    employee = db.get(Employee, employee_id)
    if not employee or employee.id not in _document_scope(db, user):
        raise AppError(status.HTTP_404_NOT_FOUND, "Employee or document target not found.")
    return employee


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


class CandidateDocReuploadPayload(BaseModel):
    fileName: str = Field(..., min_length=1)
    mimeType: str | None = None
    fileDataBase64: str | None = None


class OnboardingCandidateUpdate(BaseModel):
    status: str | None = None
    round1Status: str | None = None
    round2Status: str | None = None
    documents: dict[str, Any] | None = None
    offer: dict[str, Any] | None = None


class PublicOnboardingDocItem(BaseModel):
    key: str = Field(..., min_length=1)
    label: str | None = None
    fileName: str = Field(..., min_length=1)
    mimeType: str | None = None
    fileSize: str | None = None
    fileDataBase64: str = Field(..., min_length=1)


class PublicOnboardingUploadPayload(BaseModel):
    name: str | None = None
    email: str = Field(..., min_length=3)
    phone: str | None = None
    address: str | None = None
    acceptOffer: bool = True
    documents: list[PublicOnboardingDocItem] = Field(..., min_length=1)


_MAX_ONBOARDING_DOC_BYTES = 5 * 1024 * 1024
_ALLOWED_ONBOARDING_EXTS = (".pdf", ".png", ".jpg", ".jpeg", ".webp", ".doc", ".docx")
_DEFAULT_DOC_LABELS = {
    "govt_id": "Aadhaar / Government ID",
    "pan_card": "PAN Card",
    "education": "Educational Certificates",
    "bank_proof": "Bank Account & Cancelled Cheque",
}


def _decode_doc_base64(raw_b64: str, file_name: str) -> bytes:
    cleaned = (raw_b64 or "").strip()
    if "," in cleaned and cleaned.lower().startswith("data:"):
        cleaned = cleaned.split(",", 1)[1].strip()
    if not cleaned:
        raise AppError(status.HTTP_400_BAD_REQUEST, f"File '{file_name}' is empty.")
    try:
        raw = base64.b64decode(cleaned, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise AppError(status.HTTP_400_BAD_REQUEST, f"Invalid file encoding for '{file_name}'.") from exc
    if len(raw) == 0:
        raise AppError(status.HTTP_400_BAD_REQUEST, f"File '{file_name}' is empty.")
    if len(raw) > _MAX_ONBOARDING_DOC_BYTES:
        raise AppError(status.HTTP_400_BAD_REQUEST, f"File '{file_name}' exceeds the 5 MB size limit.")
    return raw


def _parse_json_obj(raw: str | None, default: Any) -> Any:
    if not raw:
        return default
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, type(default)) else default
    except (TypeError, json.JSONDecodeError):
        return default


def _normalize_doc_list(raw_docs: Any) -> list[dict[str, Any]]:
    if isinstance(raw_docs, list):
        return [d for d in raw_docs if isinstance(d, dict) and d.get("key")]
    if isinstance(raw_docs, dict):
        items: list[dict[str, Any]] = []
        for k, v in raw_docs.items():
            if isinstance(v, dict):
                items.append({"key": k, **v})
        return items
    return []


def _is_real_uploaded_doc(doc: dict[str, Any]) -> bool:
    return bool(
        doc.get("isRealUpload")
        or doc.get("fileDataBase64")
        or doc.get("fileDataUrl")
        or doc.get("pdfDataUrl")
    )


def _find_public_onboarding_context(
    db: Session,
    lookup_id: str,
    email_hint: str | None = None,
) -> tuple[OnboardingCandidate | None, JobApplicant | None, dict[str, Any] | None]:
    clean_id = (lookup_id or "").strip()
    clean_email = (email_hint or "").strip().lower()

    onb = db.get(OnboardingCandidate, clean_id) if clean_id else None
    if onb is None:
        all_onb = db.scalars(select(OnboardingCandidate).order_by(OnboardingCandidate.created_at.desc())).all()
        for row in all_onb:
            offer_obj = _parse_json_obj(row.offer_json, {})
            row_email = str(row.email or "").strip().lower()
            if clean_id and (
                str(offer_obj.get("candidateId") or "").strip().lower() == clean_id.lower()
                or str(offer_obj.get("id") or "").strip().lower() == clean_id.lower()
                or row_email == clean_id.lower()
            ):
                onb = row
                break
            if clean_email and row_email == clean_email:
                onb = row
                break

    applicant = db.get(JobApplicant, clean_id) if clean_id else None
    if applicant is None and (onb is not None or clean_email):
        target_email = (onb.email if onb else clean_email).strip().lower()
        if target_email:
            applicant = db.scalars(
                select(JobApplicant)
                .where(func.lower(JobApplicant.email) == target_email)
                .order_by(JobApplicant.created_at.desc())
            ).first()

    state_entry: dict[str, Any] | None = None
    reg_row = db.get(DashboardState, "hrms_registered_users")
    reg_list = _parse_json_obj(reg_row.value_text if reg_row else None, [])
    target_email = (
        (onb.email if onb else None)
        or (applicant.email if applicant else None)
        or clean_email
    )
    target_email = str(target_email or "").strip().lower()
    for item in reg_list:
        if not isinstance(item, dict):
            continue
        item_id = str(item.get("id") or "").strip().lower()
        item_email = str(item.get("email") or "").strip().lower()
        if (clean_id and item_id == clean_id.lower()) or (target_email and item_email == target_email):
            state_entry = item
            break

    return onb, applicant, state_entry


def _infer_doc_file_info(name: str, meta: dict[str, Any]) -> tuple[str, str]:
    orig_name = str(meta.get("originalFileName") or name or "document").strip()
    ext = orig_name.rsplit(".", 1)[-1].upper() if "." in orig_name else "PDF"
    mime = str(meta.get("mimeType") or "").strip().lower()
    if not mime:
        if ext in {"JPG", "JPEG"}:
            mime = "image/jpeg"
        elif ext == "PNG":
            mime = "image/png"
        elif ext == "WEBP":
            mime = "image/webp"
        elif ext == "DOCX":
            mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        elif ext == "DOC":
            mime = "application/msword"
        else:
            mime = "application/pdf"
    return ext, mime


def _serialize_doc(d: EmployeeDocument) -> dict[str, Any]:
    meta = _parse_json_obj(d.meta_json, {})
    file_name = str(meta.get("originalFileName") or d.name or "document")
    file_type, mime_type = _infer_doc_file_info(file_name, meta)
    has_binary = bool(meta.get("pdfDataUrl") or meta.get("fileDataUrl") or meta.get("fileDataBase64"))
    return {
        "id": d.id,
        "employeeId": d.employee_id,
        "employeeName": d.employee_name or d.employee_id,
        "uploaderId": d.employee_id,
        "uploaderName": d.employee_name or d.employee_id,
        "name": d.name,
        "fileName": file_name,
        "fileType": file_type,
        "mimeType": mime_type,
        "category": d.category,
        "uploadedBy": d.uploaded_by or "Me",
        "uploadDate": (d.created_at or "")[:10],
        "formattedDate": (d.created_at or "")[:10] or "Recent",
        "size": d.file_size,
        "formattedSize": d.file_size,
        "status": d.status,
        "expiryDate": d.expiry_date,
        "meta": meta,
        "hasFileContent": has_binary,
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
    accessible_ids = _document_scope(db, user)
    stmt = select(EmployeeDocument).where(EmployeeDocument.employee_id.in_(accessible_ids))
    if employeeId:
        target_id = employeeId.strip()
        if target_id not in accessible_ids:
            raise AppError(status.HTTP_404_NOT_FOUND, "Employee or document target not found.")
        stmt = stmt.where(EmployeeDocument.employee_id == target_id)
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
    emp = _require_document_employee(db, user, target_emp)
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


@router.get("/documents/{doc_id}/file")
def get_document_file(
    doc_id: str,
    download: bool = Query(default=False),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    """Serve stored document binary bytes with authorization checks."""
    doc = db.get(EmployeeDocument, doc_id)
    if not doc:
        raise AppError(status.HTTP_404_NOT_FOUND, "Document not found.")
    if doc.employee_id not in _document_scope(db, user):
        raise AppError(status.HTTP_404_NOT_FOUND, "Document not found.")

    meta = _parse_json_obj(doc.meta_json, {})
    raw_data = meta.get("pdfDataUrl") or meta.get("fileDataUrl") or meta.get("fileDataBase64")
    if not raw_data or not isinstance(raw_data, str):
        raise AppError(
            status.HTTP_404_NOT_FOUND,
            "No file binary attached to this document record. Re-upload the file to preview it.",
        )

    mime_from_header = None
    b64_part = raw_data.strip()
    if b64_part.lower().startswith("data:") and "," in b64_part:
        header, b64_part = b64_part.split(",", 1)
        mime_from_header = header[5:].split(";", 1)[0].strip() or None

    try:
        raw_bytes = base64.b64decode(b64_part.strip(), validate=True)
    except (binascii.Error, ValueError) as exc:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Stored document encoding is invalid.") from exc

    file_name = str(meta.get("originalFileName") or doc.name or f"{doc.id}.pdf").replace('"', "")
    _, inferred_mime = _infer_doc_file_info(file_name, meta)
    media_type = mime_from_header or inferred_mime
    disposition = "attachment" if download else "inline"
    return Response(
        content=raw_bytes,
        media_type=media_type,
        headers={"Content-Disposition": f'{disposition}; filename="{file_name}"'},
    )


@router.patch("/documents/{doc_id}")
def verify_document(
    doc_id: str,
    payload: DocumentVerify,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    doc = db.get(EmployeeDocument, doc_id)
    if not doc:
        raise AppError(status.HTTP_404_NOT_FOUND, "Document not found.")
    if doc.employee_id not in _document_scope(db, user):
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
    if doc.employee_id not in _document_scope(db, user):
        raise AppError(status.HTTP_404_NOT_FOUND, "Document not found.")
    if doc.status == "Verified" and user.role.upper() not in HR_ROLES:
        raise AppError(status.HTTP_400_BAD_REQUEST, "Verified documents cannot be deleted.")
    db.delete(doc)
    db.commit()
    return {"success": True, "id": doc_id}


@router.get("/onboarding/candidates")
def list_onboarding_candidates(user: CurrentUser = Depends(require_hr), db: Session = Depends(get_db)):
    tenant_id = require_verified_tenant_context(db, user)
    rows = db.scalars(
        select(OnboardingCandidate)
        .where(OnboardingCandidate.tenant_id == tenant_id)
        .order_by(OnboardingCandidate.created_at.desc())
    ).all()
    items = [_serialize_candidate(c) for c in rows]
    return {"count": len(items), "data": items}


@router.post("/onboarding/candidates", status_code=status.HTTP_201_CREATED)
def create_onboarding_candidate(
    payload: OnboardingCandidateCreate,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    cand = OnboardingCandidate(
        id=f"ONB_{secrets.token_hex(4)}",
        tenant_id=tenant_id,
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
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    tenant_id = require_verified_tenant_context(db, user)
    cand = db.get(OnboardingCandidate, cand_id)
    if not cand or cand.tenant_id != tenant_id:
        raise AppError(status.HTTP_404_NOT_FOUND, "Onboarding candidate not found.")
    if payload.status is not None:
        cand.status = payload.status.strip()
    if payload.round1Status is not None:
        cand.round1_status = payload.round1Status.strip()
    if payload.round2Status is not None:
        cand.round2_status = payload.round2Status.strip()
    if payload.documents is not None:
        curr_docs = _parse_json_obj(cand.documents_json, {})
        if isinstance(curr_docs, list):
            for entry in curr_docs:
                if isinstance(entry, dict) and entry.get("key") in payload.documents:
                    patch_val = payload.documents[entry["key"]]
                    if isinstance(patch_val, dict):
                        entry.update(patch_val)
        elif isinstance(curr_docs, dict):
            for k, v in payload.documents.items():
                if isinstance(curr_docs.get(k), dict) and isinstance(v, dict):
                    curr_docs[k].update(v)
                else:
                    curr_docs[k] = v
        cand.documents_json = json.dumps(curr_docs)
    if payload.offer is not None:
        curr_offer = json.loads(cand.offer_json or "{}")
        curr_offer.update(payload.offer)
        cand.offer_json = json.dumps(curr_offer)
    db.commit()
    serialized = _serialize_candidate(cand)
    return {"success": True, "data": serialized, "candidate": serialized}


def _find_candidate_doc_binary(
    db: Session, cand_id: str, doc_key: str
) -> tuple[bytes, str, str]:
    cand = db.get(OnboardingCandidate, cand_id)
    if not cand:
        all_cands = db.scalars(select(OnboardingCandidate)).all()
        for row in all_cands:
            offer_obj = _parse_json_obj(row.offer_json, {})
            if str(offer_obj.get("candidateId") or "").strip().lower() == cand_id.strip().lower():
                cand = row
                break
    doc_entry: dict[str, Any] | None = None
    if cand:
        parsed_docs = _parse_json_obj(cand.documents_json, {})
        if isinstance(parsed_docs, dict) and isinstance(parsed_docs.get(doc_key), dict):
            doc_entry = parsed_docs[doc_key]
        elif isinstance(parsed_docs, list):
            doc_entry = next((d for d in parsed_docs if isinstance(d, dict) and d.get("key") == doc_key), None)
    if not doc_entry or not doc_entry.get("fileDataBase64"):
        reg_row = db.get(DashboardState, "hrms_registered_users")
        reg_list = _parse_json_obj(reg_row.value_text if reg_row else None, [])
        for entry in reg_list:
            if not isinstance(entry, dict):
                continue
            eid = str(entry.get("id") or "").strip().lower()
            onb_id = str(entry.get("onboardingId") or "").strip().lower()
            if cand_id.strip().lower() in {eid, onb_id}:
                docs_val = entry.get("documents")
                if isinstance(docs_val, list):
                    doc_entry = next((d for d in docs_val if isinstance(d, dict) and d.get("key") == doc_key), None)
                elif isinstance(docs_val, dict) and isinstance(docs_val.get(doc_key), dict):
                    doc_entry = docs_val[doc_key]
                if doc_entry:
                    break
    if not doc_entry or not doc_entry.get("fileDataBase64"):
        raise AppError(status.HTTP_404_NOT_FOUND, "Candidate document file not found.")
    file_name = str(doc_entry.get("fileName") or f"{doc_key}.pdf").replace('"', "")
    raw_bytes = _decode_doc_base64(str(doc_entry.get("fileDataBase64") or ""), file_name)
    mime = str(doc_entry.get("mimeType") or "application/pdf")
    return raw_bytes, file_name, mime


@router.get("/onboarding/candidates/{cand_id}/documents/{doc_key}/view")
def view_candidate_document(
    cand_id: str,
    doc_key: str,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    raw_bytes, file_name, mime = _find_candidate_doc_binary(db, cand_id, doc_key)
    return Response(
        content=raw_bytes,
        media_type=mime,
        headers={"Content-Disposition": f'inline; filename="{file_name}"', "Cache-Control": "no-store"},
    )


@router.get("/onboarding/candidates/{cand_id}/documents/{doc_key}/download")
def download_candidate_document(
    cand_id: str,
    doc_key: str,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    raw_bytes, file_name, mime = _find_candidate_doc_binary(db, cand_id, doc_key)
    return Response(
        content=raw_bytes,
        media_type=mime,
        headers={"Content-Disposition": f'attachment; filename="{file_name}"', "Cache-Control": "no-store"},
    )


@router.post("/onboarding/candidates/{cand_id}/documents/{doc_key}/reupload")
def reupload_candidate_document(
    cand_id: str,
    doc_key: str,
    payload: CandidateDocReuploadPayload,
    _user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    cand = db.get(OnboardingCandidate, cand_id)
    if not cand:
        raise AppError(status.HTTP_404_NOT_FOUND, "Onboarding candidate not found.")
    curr_docs = _parse_json_obj(cand.documents_json, {})
    clean_name = payload.fileName.strip()
    next_patch: dict[str, Any] = {
        "key": doc_key,
        "status": "Pending",
        "fileName": clean_name,
        "rejectReason": "",
        "uploadedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }
    if payload.mimeType:
        next_patch["mimeType"] = payload.mimeType.strip()
    if payload.fileDataBase64:
        _decode_doc_base64(payload.fileDataBase64, clean_name)
        b64_clean = payload.fileDataBase64.strip()
        if "," in b64_clean and b64_clean.lower().startswith("data:"):
            b64_clean = b64_clean.split(",", 1)[1].strip()
        next_patch["fileDataBase64"] = b64_clean
        next_patch["isRealUpload"] = True
    if isinstance(curr_docs, list):
        matched = False
        for entry in curr_docs:
            if isinstance(entry, dict) and entry.get("key") == doc_key:
                entry["version"] = int(entry.get("version") or 1) + 1
                entry.update(next_patch)
                matched = True
                break
        if not matched:
            curr_docs.append({**next_patch, "label": _DEFAULT_DOC_LABELS.get(doc_key, doc_key), "version": 1})
    elif isinstance(curr_docs, dict):
        prev = curr_docs.get(doc_key) if isinstance(curr_docs.get(doc_key), dict) else {}
        curr_docs[doc_key] = {**prev, **next_patch, "version": int(prev.get("version") or 1) + 1}
    cand.documents_json = json.dumps(curr_docs)
    db.commit()
    serialized = _serialize_candidate(cand)
    return {"success": True, "message": "Document re-uploaded.", "data": serialized, "candidate": serialized}


@router.get("/onboarding/public/{lookup_id}")
def get_public_onboarding_profile(
    lookup_id: str,
    email: str | None = Query(default=None),
    token: str | None = Query(default=None),
    x_onboarding_token: str | None = Header(default=None, alias="X-Onboarding-Token"),
    db: Session = Depends(get_db),
):
    """Public candidate portal lookup so invited candidates can see pre-filled info & upload KYC docs."""
    claims = verify_onboarding_token(token or x_onboarding_token, lookup_id)
    token_email = str(claims.get("email") or "").strip().lower()
    if email and token_email and email.strip().lower() != token_email:
        raise AppError(status.HTTP_403_FORBIDDEN, "Email does not match onboarding invitation.")
    onb, applicant, state_entry = _find_public_onboarding_context(db, lookup_id, email or token_email or None)
    if onb is None and applicant is None and state_entry is None:
        raise AppError(
            status.HTTP_404_NOT_FOUND,
            "Onboarding invitation not found. Please check your upload link or enter your offer email below.",
        )

    offer_obj = _parse_json_obj(onb.offer_json if onb else None, {})
    docs = [
        d
        for d in _normalize_doc_list(
            _parse_json_obj(onb.documents_json if onb else None, {})
            or (state_entry.get("documents") if state_entry else [])
        )
        if _is_real_uploaded_doc(d)
    ]
    sanitized_docs = [
        {
            "key": d.get("key"),
            "label": d.get("label") or _DEFAULT_DOC_LABELS.get(str(d.get("key")), str(d.get("key"))),
            "fileName": d.get("fileName") or "",
            "mimeType": d.get("mimeType") or "",
            "fileSize": d.get("fileSize") or "",
            "status": d.get("status") or "Pending",
            "isRealUpload": bool(d.get("isRealUpload") or d.get("fileDataBase64")),
            "uploadedAt": d.get("uploadedAt"),
        }
        for d in docs
    ]

    return {
        "success": True,
        "data": {
            "lookupId": lookup_id,
            "onboardingId": onb.id if onb else (state_entry.get("id") if state_entry else lookup_id),
            "candidateId": offer_obj.get("candidateId") or (applicant.id if applicant else (state_entry.get("id") if state_entry else lookup_id)),
            "name": (onb.name if onb else None) or (state_entry.get("name") if state_entry else None) or (applicant.full_name if applicant else ""),
            "email": (onb.email if onb else None) or (state_entry.get("email") if state_entry else None) or (applicant.email if applicant else ""),
            "phone": (applicant.phone if applicant else None) or (state_entry.get("phone") if state_entry else ""),
            "address": (applicant.address if applicant else None) or (state_entry.get("address") if state_entry else ""),
            "role": (onb.role_title if onb else None) or (state_entry.get("role") if state_entry else None) or (applicant.role_title if applicant else "Employee"),
            "department": (onb.department if onb else None) or (state_entry.get("dept") if state_entry else None) or "Engineering",
            "joiningDate": (onb.joining_date if onb else None) or (state_entry.get("joiningDate") if state_entry else None),
            "annualCTC": offer_obj.get("salary") or (state_entry.get("annualCTC") if state_entry else ""),
            "isOfferAccepted": bool((onb and onb.status.lower() in {"offer_accepted", "offer accepted"}) or (state_entry and state_entry.get("isOfferAccepted"))),
            "documents": sanitized_docs,
        },
    }


@router.post("/onboarding/public/{lookup_id}/documents", status_code=status.HTTP_200_OK)
def submit_public_onboarding_documents(
    lookup_id: str,
    payload: PublicOnboardingUploadPayload,
    token: str | None = Query(default=None),
    x_onboarding_token: str | None = Header(default=None, alias="X-Onboarding-Token"),
    db: Session = Depends(get_db),
):
    """Public candidate upload endpoint persisting KYC documents to DB and HR Onboarding state."""
    claims = verify_onboarding_token(token or x_onboarding_token, lookup_id)
    clean_email = payload.email.strip().lower()
    token_email = str(claims.get("email") or "").strip().lower()
    if token_email and clean_email != token_email:
        raise AppError(status.HTTP_403_FORBIDDEN, "Email does not match onboarding invitation.")
    onb, applicant, state_entry = _find_public_onboarding_context(db, lookup_id, clean_email)

    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    merged_docs_map: dict[str, dict[str, Any]] = {}
    existing_docs = _normalize_doc_list(
        _parse_json_obj(onb.documents_json if onb else None, {})
        or (state_entry.get("documents") if state_entry else [])
    )
    for item in existing_docs:
        if not _is_real_uploaded_doc(item):
            continue
        key = str(item.get("key") or "").strip()
        if key:
            merged_docs_map[key] = item

    for doc in payload.documents:
        clean_name = doc.fileName.strip()
        if not clean_name.lower().endswith(_ALLOWED_ONBOARDING_EXTS):
            raise AppError(
                status.HTTP_400_BAD_REQUEST,
                f"Unsupported file format for '{clean_name}'. Please upload PDF, PNG, JPG, or DOC/DOCX.",
            )
        raw_bytes = _decode_doc_base64(doc.fileDataBase64, clean_name)
        b64_clean = doc.fileDataBase64.strip()
        if "," in b64_clean and b64_clean.lower().startswith("data:"):
            b64_clean = b64_clean.split(",", 1)[1].strip()
        size_kb = max(1, round(len(raw_bytes) / 1024))
        size_str = f"{size_kb / 1024:.1f} MB" if size_kb >= 1024 else f"{size_kb} KB"
        mime = (doc.mimeType or "").strip() or (
            "application/pdf" if clean_name.lower().endswith(".pdf") else "application/octet-stream"
        )
        merged_docs_map[doc.key.strip()] = {
            "key": doc.key.strip(),
            "label": (doc.label or _DEFAULT_DOC_LABELS.get(doc.key.strip()) or doc.key.strip()),
            "status": "Pending",
            "fileName": clean_name,
            "mimeType": mime,
            "fileSize": doc.fileSize or size_str,
            "fileDataBase64": b64_clean,
            "isRealUpload": True,
            "uploadedAt": now_iso,
            "holderName": (payload.name or (onb.name if onb else "") or "Candidate").strip(),
            "summary": f"Uploaded by candidate via Onboarding Portal ({clean_name}, {doc.fileSize or size_str}).",
        }

    ordered_keys = ["govt_id", "pan_card", "education", "bank_proof"]
    final_docs_list: list[dict[str, Any]] = []
    for k in ordered_keys:
        if k in merged_docs_map:
            final_docs_list.append(merged_docs_map[k])
    for k, val in merged_docs_map.items():
        if k not in ordered_keys:
            final_docs_list.append(val)

    resolved_name = (
        (payload.name or "").strip()
        or (onb.name if onb else "")
        or (state_entry.get("name") if state_entry else "")
        or (applicant.full_name if applicant else "")
        or clean_email
    )
    resolved_role = (
        (onb.role_title if onb else "")
        or (state_entry.get("role") if state_entry else "")
        or (applicant.role_title if applicant else "")
        or "Employee"
    )
    resolved_dept = (
        (onb.department if onb else "")
        or (state_entry.get("dept") if state_entry else "")
        or "Engineering"
    )
    resolved_joining = (
        (onb.joining_date if onb else None)
        or (state_entry.get("joiningDate") if state_entry else None)
    )

    docs_dict = {d["key"]: d for d in final_docs_list}
    next_status = "offer_accepted" if payload.acceptOffer else "Documents Submitted"
    if onb is not None:
        onb.name = resolved_name
        onb.email = clean_email
        onb.status = next_status
        onb.documents_json = json.dumps(docs_dict)
        if payload.acceptOffer:
            offer_obj = _parse_json_obj(onb.offer_json, {})
            offer_obj["status"] = "Accepted"
            offer_obj["acceptedAt"] = now_iso
            onb.offer_json = json.dumps(offer_obj)
    else:
        onb = OnboardingCandidate(
            id=f"ONB_{secrets.token_hex(4)}",
            name=resolved_name,
            email=clean_email,
            role_title=resolved_role,
            department=resolved_dept,
            status=next_status,
            joining_date=resolved_joining,
            documents_json=json.dumps(docs_dict),
            offer_json=json.dumps(
                {
                    "candidateId": applicant.id if applicant else lookup_id,
                    "status": "Accepted" if payload.acceptOffer else "Sent",
                    "acceptedAt": now_iso if payload.acceptOffer else None,
                }
            ),
        )
        db.add(onb)

    if applicant is not None and payload.acceptOffer and applicant.stage in {"Offer", "Offer Generated", "Offer Sent"}:
        applicant.stage = "Offer Accepted"

    # Sync hrms_registered_users DashboardState for HR -> OnboardingView
    reg_row = db.get(DashboardState, "hrms_registered_users")
    reg_list = _parse_json_obj(reg_row.value_text if reg_row else None, [])
    base_entry = dict(state_entry or {})
    bind = db.get_bind() if hasattr(db, "get_bind") else None
    emp_ids_db: set[str] = set()
    if bind is not None:
        insp = inspect(bind)
        if insp.has_table("employees", schema="core") or insp.has_table("employees"):
            emp_ids_db = {str(e).upper() for e in db.scalars(select(Employee.id)).all()}
    existing_emp_ids = emp_ids_db | {
        str(item.get("employeeId") or "").upper()
        for item in reg_list
        if isinstance(item, dict)
    }
    emp_placeholder_id = base_entry.get("employeeId")
    if not emp_placeholder_id:
        for _ in range(25):
            cand_emp_id = f"EMP-{secrets.randbelow(9000) + 1000}"
            if cand_emp_id.upper() not in existing_emp_ids:
                emp_placeholder_id = cand_emp_id
                break
        else:
            emp_placeholder_id = f"EMP-{secrets.token_hex(3).upper()}"
    updated_entry = {
        **base_entry,
        "id": base_entry.get("id") or (applicant.id if applicant else onb.id),
        "onboardingId": onb.id,
        "employeeId": emp_placeholder_id,
        "name": resolved_name,
        "email": clean_email,
        "phone": (payload.phone or "").strip() or base_entry.get("phone") or (applicant.phone if applicant else ""),
        "address": (payload.address or "").strip() or base_entry.get("address") or (applicant.address if applicant else ""),
        "role": resolved_role,
        "dept": resolved_dept,
        "joiningDate": resolved_joining or base_entry.get("joiningDate") or "",
        "isOfferAccepted": bool(payload.acceptOffer or base_entry.get("isOfferAccepted")),
        "documents": final_docs_list,
        "isAllApproved": False,
        "isAppointmentReleased": bool(base_entry.get("isAppointmentReleased")),
    }
    filtered_reg = [
        item for item in reg_list
        if not (
            isinstance(item, dict)
            and (
                str(item.get("email") or "").strip().lower() == clean_email
                or str(item.get("id") or "").strip().lower() == str(updated_entry["id"]).lower()
            )
        )
    ]
    new_reg_list = [updated_entry, *filtered_reg]
    if reg_row:
        reg_row.value_text = json.dumps(new_reg_list)
        reg_row.updated_by = clean_email
        reg_row.updated_at = now_iso
    else:
        db.add(
            DashboardState(
                store_key="hrms_registered_users",
                value_text=json.dumps(new_reg_list),
                dashboard="hr",
                updated_by=clean_email,
                updated_at=now_iso,
            )
        )

    # Also update nexora_offer_letters status to Accepted when acceptOffer=True
    if payload.acceptOffer:
        offers_row = db.get(DashboardState, "nexora_offer_letters")
        offers_list = _parse_json_obj(offers_row.value_text if offers_row else None, [])
        if offers_row and offers_list:
            changed = False
            for off in offers_list:
                if isinstance(off, dict) and (
                    str(off.get("email") or "").strip().lower() == clean_email
                    or str(off.get("candidateId") or "").strip().lower() == lookup_id.lower()
                ):
                    off["status"] = "Accepted"
                    off["acceptedOn"] = now_iso[:10]
                    changed = True
            if changed:
                offers_row.value_text = json.dumps(offers_list)
                offers_row.updated_by = clean_email
                offers_row.updated_at = now_iso

    db.commit()

    return {
        "success": True,
        "onboardingId": onb.id,
        "isOfferAccepted": bool(payload.acceptOffer),
        "uploadedCount": len(payload.documents),
        "message": "Documents uploaded successfully! HR will verify them shortly.",
    }
