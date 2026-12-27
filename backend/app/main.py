"""FastAPI application entrypoint for HRMS Dashboards & PostgreSQL APIs."""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.database import get_db, init_db
from app.core.live_sync import infer_topics_from_path, live_sync_broker
from app.core.security import AppError
from app.db.seed import seed_database
from app.routers.compat_hrms import router as compat_hrms_router
from app.routers.compat_state import router as compat_state_router
from app.routers.restrictions import router as restrictions_router
from app.routers.v1 import router as v1_router


logger = logging.getLogger(__name__)


def create_app() -> FastAPI:
    @asynccontextmanager
    async def lifespan(application: FastAPI):
        if get_db not in application.dependency_overrides and "PYTEST_CURRENT_TEST" not in os.environ:
            try:
                logger.info("Connecting to database: %s", settings.database_target)
                init_db()
                seed_database()
            except Exception as exc:  # noqa: BLE001
                logger.warning("Startup init_db/seed_database skipped or failed: %s", exc)
        yield

    application = FastAPI(
        title="Technomold HRMS Dashboards API",
        version="1.0.0",
        description="FastAPI + PostgreSQL backend powering all HRMS dashboards.",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.middleware("http")
    async def live_sync_mutation_middleware(request: Request, call_next):
        response = await call_next(request)
        path = request.url.path or ""
        if (
            request.method in {"POST", "PUT", "PATCH", "DELETE"}
            and response.status_code < 400
            and not path.startswith("/api/v1/auth/login")
            and not path.startswith("/api/v1/auth/verify")
            and not path.startswith("/api/v1/sync")
        ):
            live_sync_broker.bump(
                infer_topics_from_path(path),
                path=path,
                method=request.method,
            )
        return response

    @application.exception_handler(AppError)
    async def app_error_handler(_request: Request, exc: AppError):
        payload = {
            "success": False,
            "code": exc.code,
            "message": exc.message,
            "error": exc.message,
            **exc.extra,
        }
        return JSONResponse(status_code=exc.status_code, content=payload)

    @application.exception_handler(HTTPException)
    async def http_error_handler(_request: Request, exc: HTTPException):
        msg = str(exc.detail)
        return JSONResponse(
            status_code=exc.status_code,
            content={"success": False, "code": f"HTTP_{exc.status_code}", "message": msg, "error": msg},
        )

    @application.exception_handler(RequestValidationError)
    async def validation_error_handler(_request: Request, exc: RequestValidationError):
        errors = jsonable_encoder(exc.errors())
        first_msg = errors[0].get("msg", "Invalid request payload.") if errors else "Invalid request payload."
        return JSONResponse(
            status_code=422,
            content={
                "success": False,
                "code": "VALIDATION_ERROR",
                "message": first_msg,
                "error": first_msg,
                "details": errors,
            },
        )

    application.include_router(v1_router)
    application.include_router(restrictions_router)
    application.include_router(compat_hrms_router)
    application.include_router(compat_state_router)

    @application.get("/", tags=["Root"])
    def root():
        return {
            "service": "hrms-fastapi-backend",
            "docs": "/docs",
            "health": "/api/v1/health",
            "database": "postgres" if settings.is_postgres else "sqlite",
        }

    return application


app = create_app()
