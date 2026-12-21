"""Versioned /api/v1 domain routers combined cleanly by feature."""

from fastapi import APIRouter

from app.routers.v1.admin_ops import router as admin_ops_router
from app.routers.v1.announcements import router as announcements_router
from app.routers.v1.attendance import router as attendance_router
from app.routers.v1.auth import router as auth_router
from app.routers.v1.billing import router as billing_router
from app.routers.v1.departments import router as departments_router
from app.routers.v1.documents_onboarding import router as documents_onboarding_router
from app.routers.v1.employees import router as employees_router
from app.routers.v1.health import router as health_router
from app.routers.v1.holidays import router as holidays_router
from app.routers.v1.it_assets import router as it_assets_router
from app.routers.v1.leaves import router as leaves_router
from app.routers.v1.licensing import router as licensing_router
from app.routers.v1.notifications import router as notifications_router
from app.routers.v1.offer_release import router as offer_release_router
from app.routers.v1.organization import router as organization_router
from app.routers.v1.payroll import router as payroll_router
from app.routers.v1.performance import router as performance_router
from app.routers.v1.platform import router as platform_router
from app.routers.v1.recruitment import router as recruitment_router
from app.routers.v1.settings import router as settings_router
from app.routers.v1.shifts import router as shifts_router
from app.routers.v1.support_audit import router as support_audit_router
from app.routers.v1.sync import router as sync_router
from app.routers.v1.tasks import router as tasks_router
from app.routers.v1.workspace import router as workspace_router

router = APIRouter(prefix="/api/v1")
router.include_router(health_router)
router.include_router(auth_router)
router.include_router(employees_router)
router.include_router(departments_router)
router.include_router(organization_router)
router.include_router(recruitment_router)
router.include_router(offer_release_router)
router.include_router(settings_router)
router.include_router(attendance_router)
router.include_router(shifts_router)
router.include_router(leaves_router)
router.include_router(holidays_router)
router.include_router(tasks_router)
router.include_router(announcements_router)
router.include_router(notifications_router)
router.include_router(support_audit_router)
router.include_router(payroll_router)
router.include_router(performance_router)
router.include_router(documents_onboarding_router)
router.include_router(it_assets_router)
router.include_router(platform_router)
router.include_router(billing_router)
router.include_router(licensing_router)
router.include_router(admin_ops_router)
router.include_router(workspace_router)
router.include_router(sync_router)
