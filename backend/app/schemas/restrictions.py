"""Pydantic v2 schemas for Employee Suspension & Termination workflows."""

from __future__ import annotations

from datetime import date, datetime
from enum import Enum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.security import company_today


class RestrictionTypeEnum(str, Enum):
    SUSPENSION = "SUSPENSION"
    TERMINATION = "TERMINATION"


class RestrictionStatusEnum(str, Enum):
    ACTIVE = "ACTIVE"
    REVOKED = "REVOKED"
    COMPLETED = "COMPLETED"


class TerminationTypeEnum(str, Enum):
    RESIGNATION = "RESIGNATION"
    MISCONDUCT = "MISCONDUCT"
    REDUNDANCY = "REDUNDANCY"
    CONTRACT_END = "CONTRACT_END"
    RETIREMENT = "RETIREMENT"


class SuspendCreateRequest(BaseModel):
    start_date: date
    end_date: date
    reason: str = Field(..., min_length=10, max_length=2000)
    is_paid: bool = False
    backdate: bool = False

    @model_validator(mode="after")
    def validate_dates_and_reason(self) -> "SuspendCreateRequest":
        cleaned_reason = self.reason.strip()
        if len(cleaned_reason) < 10:
            raise ValueError("Reason must be at least 10 characters.")
        self.reason = cleaned_reason

        if self.end_date < self.start_date:
            raise ValueError("end_date must be on or after start_date.")

        today = company_today()
        if self.start_date < today:
            if not self.backdate:
                raise ValueError("start_date cannot be in the past unless backdate=true is explicitly set.")
            if len(cleaned_reason) < 15:
                raise ValueError(
                    "Backdated suspension requires a detailed reason (at least 15 characters) explaining why it is retroactive."
                )
        return self


class RestrictionUpdateRequest(BaseModel):
    start_date: date | None = None
    end_date: date | None = None
    is_paid: bool | None = None
    reason: str | None = Field(default=None, min_length=10, max_length=2000)
    backdate: bool = False

    @model_validator(mode="after")
    def validate_payload(self) -> "RestrictionUpdateRequest":
        if (
            self.start_date is None
            and self.end_date is None
            and self.is_paid is None
            and self.reason is None
        ):
            raise ValueError("Provide at least one field to update.")
        if self.reason is not None:
            cleaned = self.reason.strip()
            if len(cleaned) < 10:
                raise ValueError("Reason must be at least 10 characters.")
            self.reason = cleaned
        if self.start_date is not None and self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("end_date must be on or after start_date.")
        return self


class RevokeRestrictionRequest(BaseModel):
    reason: str = Field(default="Suspension ended early by administrator.", min_length=10, max_length=1000)

    @model_validator(mode="after")
    def clean_reason(self) -> "RevokeRestrictionRequest":
        self.reason = self.reason.strip()
        if len(self.reason) < 10:
            raise ValueError("Revoke reason must be at least 10 characters.")
        return self


class TerminateEmployeeRequest(BaseModel):
    last_working_date: date
    termination_type: TerminationTypeEnum
    reason: str = Field(..., min_length=10, max_length=2000)
    backdate: bool = False

    @model_validator(mode="after")
    def validate_termination(self) -> "TerminateEmployeeRequest":
        cleaned = self.reason.strip()
        if len(cleaned) < 10:
            raise ValueError("Reason must be at least 10 characters.")
        self.reason = cleaned
        today = company_today()
        if self.last_working_date < today and not self.backdate:
            raise ValueError(
                "last_working_date cannot be in the past unless backdate=true is explicitly provided."
            )
        return self


class CheckInRequest(BaseModel):
    workMode: str = "office"
    location: dict[str, Any] | None = None
    notes: str | None = None


class RestrictionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_id: str
    employee_name: str | None = None
    type: str
    start_date: date
    end_date: date | None
    is_paid: bool
    reason: str
    status: str
    computed_status: str
    termination_type: str | None = None
    created_by: str
    created_by_name: str | None = None
    revoked_by: str | None = None
    revoked_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class PaginatedRestrictionsResponse(BaseModel):
    success: bool = True
    employee_id: str
    employment_status: str
    last_working_date: date | None = None
    termination_type: str | None = None
    page: int
    page_size: int
    total: int
    data: list[RestrictionOut]


class AttendanceEligibilityOut(BaseModel):
    allowed: bool
    code: str
    message: str
    until: date | None = None
    type: str | None = None
    reason: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    last_working_date: date | None = None
    termination_type: str | None = None
    is_paid: bool | None = None
