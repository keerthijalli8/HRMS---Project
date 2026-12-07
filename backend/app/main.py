"""FastAPI application entrypoint for HRMS Dashboards & PostgreSQL APIs."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.database import init_db
from app.core.live_sync import infer_topics_from_path, live_sync_broker
from app.core.security import AppError
from app.db.seed import seed_database
from app.routers.compat_hrms import router as compat_hrms_router
from app.routers.compat_state import router as compat_state_router
from app.routers.v1 import router as v1_router


def create_app() -> FastAPI:
    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        try:
            init_db()
            seed_database()
        except Exception as exc:
            print(f"HRMS FastAPI DB initialization error: {exc}")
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
        payload = {"success": False, "error": exc.message, **exc.extra}
        return JSONResponse(status_code=exc.status_code, content=payload)

    @application.exception_handler(HTTPException)
    async def http_error_handler(_request: Request, exc: HTTPException):
        return JSONResponse(
            status_code=exc.status_code,
            content={"success": False, "error": str(exc.detail)},
        )

    @application.exception_handler(RequestValidationError)
    async def validation_error_handler(_request: Request, exc: RequestValidationError):
        return JSONResponse(
            status_code=422,
            content={"success": False, "error": "Invalid request payload.", "details": exc.errors()},
        )

    application.include_router(v1_router)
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
