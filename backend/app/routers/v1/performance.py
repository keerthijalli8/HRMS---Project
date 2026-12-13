"""Performance reviews, OKR goals, peer feedback, and appraisals endpoints."""

from __future__ import annotations

import json
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AppError, CurrentUser, LEADERSHIP_ROLES, authenticate
from app.deps import assert_permission
from app.models.core import Employee, PerformanceReview

router = APIRouter(prefix="/performance", tags=["Performance & OKRs"])


class PerformanceCreate(BaseModel):
    employeeId: str | None = None
    employeeName: str | None = None
    department: str | None = None
    cycle: str = "Q3 FY27"
    overallScore: float = 0.0
    rating: str = "Meets Expectations"
    goals: list[dict[str, Any]] | None = None
    feedback: list[dict[str, Any]] | None = None
    selfReview: dict[str, Any] | None = None
    status: str = "Active"


class PerformanceUpdate(BaseModel):
    overallScore: float | None = None
    rating: str | None = None
    goals: list[dict[str, Any]] | None = None
    feedback: list[dict[str, Any]] | None = None
    selfReview: dict[str, Any] | None = None
    status: str | None = None


def _serialize_perf(r: PerformanceReview) -> dict[str, Any]:
    return {
        "id": r.id,
        "employeeId": r.employee_id,
        "employeeName": r.employee_name or r.employee_id,
        "department": r.department or "Engineering",
        "cycle": r.cycle,
        "overallScore": r.overall_score,
        "rating": r.rating,
        "goals": json.loads(r.goals_json or "[]"),
        "feedback": json.loads(r.feedback_json or "[]"),
        "selfReview": json.loads(r.self_review_json or "{}"),
        "status": r.status,
        "reviewedBy": r.reviewed_by,
        "createdAt": r.created_at,
    }


@router.get("")
def list_performance_reviews(
    employeeId: str | None = Query(default=None),
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    assert_permission(db, user, "Performance", "View Performance", allow_suspended_read=True)
    stmt = select(PerformanceReview)
    if user.role.upper() in LEADERSHIP_ROLES:
        if employeeId:
            stmt = stmt.where(PerformanceReview.employee_id == employeeId.strip())
    else:
        stmt = stmt.where(PerformanceReview.employee_id == user.employee_id)
    rows = db.scalars(stmt.order_by(PerformanceReview.created_at.desc())).all()
    items = [_serialize_perf(r) for r in rows]
    return {"count": len(items), "data": items}


@router.post("", status_code=status.HTTP_201_CREATED)
def upsert_performance_review(
    payload: PerformanceCreate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    target_emp = (payload.employeeId or user.employee_id).strip()
    if target_emp != user.employee_id:
        assert_permission(db, user, "Performance", "Create Review")
    else:
        assert_permission(db, user, "Performance", "View Performance")

    emp = db.get(Employee, target_emp)
    review = db.scalars(
        select(PerformanceReview).where(
            PerformanceReview.employee_id == target_emp,
            PerformanceReview.cycle == payload.cycle.strip(),
        )
    ).first()

    if review:
        if payload.overallScore:
            review.overall_score = payload.overallScore
        if payload.rating:
            review.rating = payload.rating.strip()
        if payload.goals is not None:
            review.goals_json = json.dumps(payload.goals)
        if payload.feedback is not None:
            review.feedback_json = json.dumps(payload.feedback)
        if payload.selfReview is not None:
            review.self_review_json = json.dumps(payload.selfReview)
        if payload.status:
            review.status = payload.status.strip()
    else:
        review = PerformanceReview(
            id=f"PERF_{secrets.token_hex(4)}",
            employee_id=target_emp,
            employee_name=payload.employeeName or (emp.name if emp else target_emp),
            department=payload.department or (emp.department if emp else "Engineering"),
            cycle=payload.cycle.strip(),
            overall_score=payload.overallScore,
            rating=payload.rating.strip(),
            goals_json=json.dumps(payload.goals or []),
            feedback_json=json.dumps(payload.feedback or []),
            self_review_json=json.dumps(payload.selfReview or {}),
            status=payload.status.strip(),
            reviewed_by=user.employee_id if user.role.upper() in LEADERSHIP_ROLES else None,
        )
        db.add(review)
    db.commit()
    return {"success": True, "id": review.id, "data": _serialize_perf(review)}


@router.patch("/{review_id}")
def update_performance_review(
    review_id: str,
    payload: PerformanceUpdate,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    review = db.get(PerformanceReview, review_id)
    if not review:
        raise AppError(status.HTTP_404_NOT_FOUND, "Performance review not found.")
    if review.employee_id != user.employee_id:
        assert_permission(db, user, "Performance", "Edit Review")
    else:
        assert_permission(db, user, "Performance", "View Performance")

    if payload.overallScore is not None:
        review.overall_score = payload.overallScore
    if payload.rating is not None:
        review.rating = payload.rating.strip()
    if payload.goals is not None:
        review.goals_json = json.dumps(payload.goals)
    if payload.feedback is not None:
        review.feedback_json = json.dumps(payload.feedback)
    if payload.selfReview is not None:
        review.self_review_json = json.dumps(payload.selfReview)
    if payload.status is not None:
        review.status = payload.status.strip()
    db.commit()
    return {"success": True, "data": _serialize_perf(review)}


@router.delete("/{review_id}")
def delete_performance_review(
    review_id: str,
    user: CurrentUser = Depends(authenticate),
    db: Session = Depends(get_db),
):
    review = db.get(PerformanceReview, review_id)
    if not review:
        raise AppError(status.HTTP_404_NOT_FOUND, "Performance review not found.")
    if review.employee_id != user.employee_id and user.role.upper() not in LEADERSHIP_ROLES:
        raise AppError(status.HTTP_403_FORBIDDEN, "Not allowed to delete this review.")
    db.delete(review)
    db.commit()
    return {"success": True, "id": review_id}
