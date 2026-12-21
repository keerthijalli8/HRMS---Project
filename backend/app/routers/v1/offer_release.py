"""Offer letter release endpoint with employee info sync, DB delivery, and email."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, require_hr
from app.services.offer_delivery import release_offer_to_employee_and_mail

router = APIRouter(tags=["Recruitment & Offboarding"])


class OfferReleasePayload(BaseModel):
    id: str | None = None
    employeeId: str | None = None
    candidateId: str | None = None
    candidateName: str = Field(..., min_length=1)
    email: str = Field(..., min_length=3)
    address: str | None = None
    position: str = Field(..., min_length=1)
    department: str = Field(..., min_length=1)
    band: str = "Band 5"
    level: str = "Level 5"
    salary: str | None = None
    joiningDate: str | None = None
    acceptBy: str | None = None
    reportingManager: str | None = None
    workLocation: str | None = "Hyderabad"
    reportingTime: str | None = "12:00 pm"
    signatoryName: str | None = None
    signatoryTitle: str | None = None
    generatedOn: str | None = None
    portalBaseUrl: str | None = None
    syncEmployeeInfo: bool = True
    sendEmail: bool = True
    pdfBase64: str | None = None
    pdfFileName: str | None = None
    pdfMimeType: str | None = None


@router.post("/recruitment/offers/release", status_code=status.HTTP_200_OK)
def release_offer_letter(
    payload: OfferReleasePayload,
    user: CurrentUser = Depends(require_hr),
    db: Session = Depends(get_db),
):
    offer_data: dict[str, Any] = payload.model_dump(
        exclude={"syncEmployeeInfo", "sendEmail", "pdfBase64", "pdfFileName", "pdfMimeType"}
    )
    try:
        return release_offer_to_employee_and_mail(
            db,
            offer=offer_data,
            actor_id=user.employee_id,
            sync_employee_info=payload.syncEmployeeInfo,
            send_email=payload.sendEmail,
            pdf_base64=payload.pdfBase64,
            pdf_filename=payload.pdfFileName,
            pdf_mime_type=payload.pdfMimeType,
        )
    except ValueError as exc:
        raise AppError(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
