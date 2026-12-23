"""Offer letter release service: employee info sync, DB delivery, and SMTP email."""

from __future__ import annotations

import base64
import binascii
import json
import secrets
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import issue_onboarding_token
from app.models.core import (
    Employee,
    EmployeeDocument,
    NotificationItem, 
    OnboardingCandidate,
)
from app.services.email_delivery import send_smtp_email

MAX_PDF_BYTES = 8 * 1024 * 1024


def decode_offer_pdf_base64(raw_b64: str | None) -> bytes | None:
    """Validate and decode an optional base64 PDF payload."""
    if not raw_b64:
        return None
    cleaned = raw_b64.strip()
    if "," in cleaned and cleaned.lower().startswith("data:"):
        cleaned = cleaned.split(",", 1)[1].strip()
    if not cleaned:
        return None
    try:
        pdf_bytes = base64.b64decode(cleaned, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Invalid base64 PDF payload.") from exc
    if len(pdf_bytes) > MAX_PDF_BYTES:
        raise ValueError("Offer letter PDF exceeds 8 MB limit.")
    return pdf_bytes


def build_offer_email_content(offer: dict[str, Any]) -> tuple[str, str, str]:
    """Return (subject, plain_body, html_body) for an offer release email."""
    candidate_name = str(offer.get("candidateName") or "Candidate").strip()
    position = str(offer.get("position") or "Full Stack Software Engineer").strip()
    department = str(offer.get("department") or "Engineering").strip()
    band = str(offer.get("band") or "Band 5").strip()
    level = str(offer.get("level") or "Level 5").strip()
    salary = str(offer.get("salary") or "").strip()
    joining_date = str(offer.get("joiningDate") or "").strip()
    accept_by = str(offer.get("acceptBy") or "").strip()
    work_location = str(offer.get("workLocation") or "Hyderabad").strip()
    reporting_time = str(offer.get("reportingTime") or "12:00 pm").strip()
    offer_id = str(offer.get("id") or "OFF-2026-001").strip()
    candidate_id = str(offer.get("candidateId") or offer.get("onboardingId") or offer_id).strip()
    signatory_name = str(offer.get("signatoryName") or "HR Manager").strip()
    signatory_title = str(offer.get("signatoryTitle") or "TechnoMold IT Solutions PVT LTD").strip()

    raw_base = str(offer.get("portalBaseUrl") or "").strip().rstrip("/")
    portal_base = raw_base if raw_base.startswith(("http://", "https://")) else "http://localhost:5174"
    candidate_email = str(offer.get("candidateEmail") or offer.get("email") or "").strip() or None
    onboarding_token = issue_onboarding_token(candidate_id, candidate_email)
    onboarding_url = f"{portal_base}/onboarding/upload?id={quote(candidate_id)}&token={quote(onboarding_token)}"
    subject = f"Offer of Employment - {position} ({offer_id}) | TechnoMold IT Solutions PVT LTD"

    plain_lines = [
        f"Dear {candidate_name},",
        "",
        "Congratulations! We are pleased to release your Offer Letter from TechnoMold IT Solutions PVT LTD.",
        "",
        f"Offer Reference: {offer_id}",
        f"Position: {position} ({department})",
        f"Band / Level: {band}, {level}",
        f"Annual CTC: {salary}" if salary else "",
        f"Joining Date: {joining_date} ({reporting_time})" if joining_date else "",
        f"Work Location: {work_location}",
        f"Accept Offer By: {accept_by}" if accept_by else "",
        "",
        "Please find the complete Offer Letter & Annexure-1 salary breakup attached as a PDF.",
        f"Submit your onboarding documents here: {onboarding_url}",
        "",
        "Regards,",
        signatory_name,
        signatory_title,
        "TechnoMold IT Solutions PVT LTD",
    ]
    plain_body = "\n".join(line for line in plain_lines if line is not None and not (line == "" and False))

    html_body = f"""
    <div style="font-family:Segoe UI,Arial,sans-serif;color:#111827;line-height:1.6;max-width:640px;">
      <h2 style="color:#0f766e;margin-bottom:6px;">TechnoMold IT Solutions PVT LTD</h2>
      <p>Dear <strong>{candidate_name}</strong>,</p>
      <p>We are delighted to release your Offer Letter for the position of <strong>{position}</strong> ({department}).</p>
      <table style="border-collapse:collapse;width:100%;margin:12px 0;font-size:13px;">
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Offer Reference</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{offer_id}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Band &amp; Level</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{band}, {level}</td></tr>
        {"<tr><td style='padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;'>Annual CTC</td><td style='padding:6px 10px;border:1px solid #e5e7eb;'>" + salary + "</td></tr>" if salary else ""}
        {"<tr><td style='padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;'>Joining Date</td><td style='padding:6px 10px;border:1px solid #e5e7eb;'>" + joining_date + f" at {reporting_time}" + "</td></tr>" if joining_date else ""}
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Work Location</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{work_location}</td></tr>
        {"<tr><td style='padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;'>Accept By</td><td style='padding:6px 10px;border:1px solid #e5e7eb;'>" + accept_by + "</td></tr>" if accept_by else ""}
      </table>
      <p>Your complete Offer Letter PDF (including Annexure-1) is attached. You can upload your onboarding documents at:<br/>
      <a href="{onboarding_url}">{onboarding_url}</a></p>
      <p>Sincerely,<br/><strong>{signatory_name}</strong><br/>{signatory_title}</p>
    </div>
    """.strip()
    return subject, plain_body, html_body


def _resolve_offer_attachment_type(filename: str, explicit_mime: str | None = None) -> tuple[str, str, str]:
    """Return (mime_type, maintype, subtype) for a PDF or Word offer attachment."""
    lower = filename.lower()
    if explicit_mime and "/" in explicit_mime and not explicit_mime.lower().startswith("application/octet-stream"):
        mime = explicit_mime.strip()
        main, sub = mime.split("/", 1)
        return mime, main, sub
    if lower.endswith(".docx"):
        mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        return mime, "application", "vnd.openxmlformats-officedocument.wordprocessingml.document"
    if lower.endswith(".doc"):
        mime = "application/msword"
        return mime, "application", "msword"
    return "application/pdf", "application", "pdf"


def send_offer_email(
    *,
    to_email: str,
    offer: dict[str, Any],
    pdf_bytes: bytes | None,
    pdf_filename: str,
    pdf_mime_type: str | None = None,
) -> dict[str, Any]:
    """Send offer letter PDF/document via SMTP if configured; otherwise return fallback metadata."""
    subject, plain_body, html_body = build_offer_email_content(offer)
    _, maintype, subtype = _resolve_offer_attachment_type(pdf_filename, pdf_mime_type)
    attachments = [(pdf_bytes, maintype, subtype, pdf_filename)] if pdf_bytes else None
    result = send_smtp_email(
        to_email=to_email,
        subject=subject,
        plain_body=plain_body,
        html_body=html_body,
        attachments=attachments,
        not_configured_message=(
            "SMTP credentials are not configured in backend/.env; offer saved to HRMS and ready to send via email client."
        ),
    )
    if result.get("emailSent"):
        result["message"] = f"Offer letter emailed to {to_email}."
    return result


def find_target_employee(
    db: Session,
    *,
    employee_id: str | None,
    email: str,
) -> Employee | None:
    """Locate a matching employee by explicit ID or work email."""
    clean_id = (employee_id or "").strip()
    if clean_id:
        by_id = db.scalars(
            select(Employee).where(func.lower(Employee.id) == clean_id.lower())
        ).first()
        if by_id:
            return by_id
    clean_email = email.strip().lower()
    if clean_email:
        return db.scalars(
            select(Employee).where(func.lower(Employee.work_email) == clean_email)
        ).first()
    return None


def release_offer_to_employee_and_mail(
    db: Session,
    *,
    offer: dict[str, Any],
    actor_id: str,
    sync_employee_info: bool = True,
    send_email: bool = True,
    pdf_base64: str | None = None,
    pdf_filename: str | None = None,
    pdf_mime_type: str | None = None,
) -> dict[str, Any]:
    """Persist offer release, sync changed employee info, store document/notification, and email PDF."""
    clean_email = str(offer.get("email") or "").strip().lower()
    offer_id = str(offer.get("id") or f"OFF-{secrets.token_hex(3).upper()}").strip()
    candidate_name = str(offer.get("candidateName") or "Candidate").strip()
    position = str(offer.get("position") or "Full Stack Software Engineer").strip()
    department = str(offer.get("department") or "Engineering").strip()
    joining_date = str(offer.get("joiningDate") or "").strip() or None
    band = str(offer.get("band") or "Band 5").strip()
    level = str(offer.get("level") or "Level 5").strip()
    salary = str(offer.get("salary") or "").strip()
    work_location = str(offer.get("workLocation") or "Hyderabad").strip()
    reporting_manager = str(offer.get("reportingManager") or "").strip()

    pdf_bytes = decode_offer_pdf_base64(pdf_base64)
    safe_filename = (
        (pdf_filename or "").strip()
        or f"Offer_Letter_{candidate_name.replace(' ', '_')}_{offer_id}.pdf"
    )
    if not safe_filename.lower().endswith((".pdf", ".doc", ".docx")):
        safe_filename += ".pdf"
    resolved_mime, _, _ = _resolve_offer_attachment_type(safe_filename, pdf_mime_type)

    emp = find_target_employee(
        db,
        employee_id=offer.get("employeeId"),
        email=clean_email,
    )

    employee_updated = False
    document_id = None
    notification_id = None
    released_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    if emp is not None:
        if sync_employee_info:
            if candidate_name:
                emp.name = candidate_name
            if department:
                emp.department = department
            if position:
                emp.designation = position
            if joining_date:
                emp.joining_date = joining_date
            try:
                profile = json.loads(emp.profile_json or "{}")
                if not isinstance(profile, dict):
                    profile = {}
            except (TypeError, json.JSONDecodeError):
                profile = {}
            profile.update(
                {
                    "band": band,
                    "level": level,
                    "ctc": salary or profile.get("ctc", ""),
                    "workLocation": work_location,
                    "reportingManager": reporting_manager or profile.get("reportingManager", ""),
                    "lastOfferId": offer_id,
                    "offerStatus": "Sent",
                    "offerReleasedAt": released_iso,
                }
            )
            emp.profile_json = json.dumps(profile)
            employee_updated = True

        pdf_data_url = (
            f"data:{resolved_mime};base64,{base64.b64encode(pdf_bytes).decode('ascii')}"
            if pdf_bytes
            else None
        )
        size_kb = max(1, round(len(pdf_bytes) / 1024)) if pdf_bytes else 48
        doc_meta = {
            "offerId": offer_id,
            "band": band,
            "level": level,
            "salary": salary,
            "department": department,
            "designation": position,
            "joiningDate": joining_date,
            "workLocation": work_location,
            "releasedBy": actor_id,
            "releasedAt": released_iso,
        }
        if pdf_data_url:
            doc_meta["pdfDataUrl"] = pdf_data_url

        document_id = f"DOC_{secrets.token_hex(4)}"
        db.add(
            EmployeeDocument(
                id=document_id,
                employee_id=emp.id,
                employee_name=emp.name,
                name=safe_filename,
                category="Employment",
                file_size=f"{size_kb} KB",
                status="Verified",
                uploaded_by="HR",
                meta_json=json.dumps(doc_meta),
            )
        )

        notification_id = f"notif_{secrets.token_hex(5)}"
        notif_meta = {
            "offerId": offer_id,
            "documentId": document_id,
            "email": clean_email,
            "tenantId": emp.organization_id,
        }
        db.add(
            NotificationItem(
                id=notification_id,
                employee_id=emp.id,
                category="recruitment",
                icon="file-text",
                title=f"Offer Letter Released ({offer_id})",
                message=(
                    f"HR released your updated offer letter for {position} ({department})"
                    + (f" · CTC: {salary}" if salary else "")
                    + ". View it under My Documents."
                ),
                is_read=0,
                meta_json=json.dumps(notif_meta),
            )
        )

    onboarding_row = db.scalars(
        select(OnboardingCandidate).where(
            func.lower(OnboardingCandidate.email) == clean_email
        )
    ).first()
    offer_snapshot = {
        **offer,
        "id": offer_id,
        "status": "Sent",
        "sentOn": released_iso[:10],
        "employeeId": emp.id if emp else offer.get("employeeId"),
    }
    if onboarding_row:
        onboarding_row.name = candidate_name
        onboarding_row.role_title = position
        onboarding_row.department = department
        if joining_date:
            onboarding_row.joining_date = joining_date
        onboarding_row.offer_json = json.dumps(offer_snapshot)
    else:
        onboarding_row = OnboardingCandidate(
            id=f"ONB_{secrets.token_hex(4)}",
            name=candidate_name,
            email=clean_email,
            role_title=position,
            department=department,
            status="Offer Released",
            joining_date=joining_date,
            documents_json=json.dumps({}),
            offer_json=json.dumps(offer_snapshot),
        )
        db.add(onboarding_row)

    db.commit()

    offer_snapshot_for_mail = {
        **offer_snapshot,
        "onboardingId": onboarding_row.id,
    }
    _, _, _ = None, None, None
    lookup_key = str(offer.get("candidateId") or onboarding_row.id or offer_id).strip()
    raw_base = str(offer.get("portalBaseUrl") or "").strip().rstrip("/")
    portal_base = raw_base if raw_base.startswith(("http://", "https://")) else "http://localhost:5174"
    onboarding_url = f"{portal_base}/onboarding/upload?id={quote(lookup_key)}"

    if send_email:
        email_result = send_offer_email(
            to_email=clean_email,
            offer=offer_snapshot_for_mail,
            pdf_bytes=pdf_bytes,
            pdf_filename=safe_filename,
            pdf_mime_type=resolved_mime,
        )
    else:
        subject, plain_body, _ = build_offer_email_content(offer_snapshot_for_mail)
        email_result = {
            "emailStatus": "skipped",
            "emailSent": False,
            "mailtoUrl": f"mailto:{quote(clean_email)}?subject={quote(subject)}&body={quote(plain_body)}",
            "subject": subject,
            "message": "Offer letter saved without sending email.",
        }

    return {
        "success": True,
        "offerId": offer_id,
        "employeeId": emp.id if emp else None,
        "employeeUpdated": employee_updated,
        "documentId": document_id,
        "notificationId": notification_id,
        "onboardingId": onboarding_row.id,
        "onboardingUrl": onboarding_url,
        **email_result,
    }
