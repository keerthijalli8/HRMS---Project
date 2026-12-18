"""Health check endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db, ping_db
from app.core.security import AppError
from app.models.core import Department, Employee

router = APIRouter(tags=["Health"])


@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    try:
        ping_db(db)
        emp_count = db.scalar(select(func.count()).select_from(Employee)) or 0
        dept_count = db.scalar(select(func.count()).select_from(Department)) or 0
        return {
            "status": "UP",
            "service": "hrms-fastapi-backend",
            "database": {
                "engine": "postgres" if settings.is_postgres else "sqlite",
                "target": settings.database_target,
                "connected": True,
                "employees": emp_count,
                "departments": dept_count,
            },
        }
    except Exception as exc:
        raise AppError(status.HTTP_500_INTERNAL_SERVER_ERROR, f"Database unavailable: {exc}")
