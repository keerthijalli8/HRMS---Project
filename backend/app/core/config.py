"""Configuration loaded from backend/.env with PostgreSQL and JWT settings."""

from __future__ import annotations

import logging
import os
import re
from pathlib import Path

from dotenv import dotenv_values, load_dotenv

BACKEND_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_ROOT / ".env", override=False)
load_dotenv(BACKEND_ROOT.parent / ".env", override=False)

# If backend/.env had an empty DATABASE_URL= placeholder, allow root .env to supply it.
if not os.getenv("DATABASE_URL", "").strip() and (BACKEND_ROOT.parent / ".env").exists():
    _root_db_url = (dotenv_values(BACKEND_ROOT.parent / ".env").get("DATABASE_URL") or "").strip()
    if _root_db_url:
        os.environ["DATABASE_URL"] = _root_db_url

logger = logging.getLogger(__name__)


def normalize_database_url(raw_url: str, sqlite_fallback_path: Path) -> tuple[str, bool]:
    """Return a SQLAlchemy-compatible URL and whether it targets PostgreSQL."""
    url = (raw_url or "").strip()
    if not url:
        sqlite_fallback_path.parent.mkdir(parents=True, exist_ok=True)
        return f"sqlite:///{sqlite_fallback_path.as_posix()}", False

    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]
    elif url.startswith("postgresql+psycopg2://"):
        url = "postgresql+psycopg://" + url[len("postgresql+psycopg2://") :]

    return url, url.startswith("postgresql")


class Settings:
    """Runtime settings for the FastAPI backend."""

    def __init__(self) -> None:
        self.root_dir: Path = BACKEND_ROOT
        self.port: int = int(os.getenv("PORT", "5006"))
        self.env: str = os.getenv("NODE_ENV", os.getenv("APP_ENV", "development"))
        self.frontend_url: str = os.getenv("FRONTEND_URL", "http://localhost:5174").strip() or "http://localhost:5174"
        self.backend_url: str = os.getenv("BACKEND_URL", f"http://127.0.0.1:{self.port}").strip() or f"http://127.0.0.1:{self.port}"
        self.cors_origin_raw: str = (os.getenv("CORS_ORIGINS") or os.getenv("CORS_ORIGIN") or "*").strip()
        self.jwt_algorithm: str = os.getenv("JWT_ALGORITHM", "HS256").strip() or "HS256"
        self.jwt_secret: str = os.getenv("JWT_SECRET", "").strip()
        self.tenant_context_secret: str = os.getenv("TENANT_CONTEXT_SECRET", "").strip()
        if not self.jwt_secret:
            if self.env.lower() == "production":
                raise RuntimeError("JWT_SECRET must be set in the environment.")
            server_env = BACKEND_ROOT.parent / "server" / ".env"
            server_secret = (
                (dotenv_values(server_env).get("JWT_SECRET") or "").strip()
                if server_env.exists()
                else ""
            )
            self.jwt_secret = server_secret or "hrms_dev_jwt_secret_change_in_production"
            logger.warning(
                "JWT_SECRET not set in backend/.env; using development fallback secret."
            )
        raw_db_url = os.getenv("DATABASE_URL", "").strip()
        sqlite_rel = os.getenv("SQLITE_FALLBACK_PATH", "./data/hrms_dashboards.sqlite")
        self.sqlite_fallback_path: Path = (BACKEND_ROOT / sqlite_rel).resolve()
        self.sqlalchemy_database_url, self.is_postgres = normalize_database_url(
            raw_db_url, self.sqlite_fallback_path
        )
        self.db_ssl: bool = os.getenv("DB_SSL", "false").lower() == "true" or bool(
            re.search(r"sslmode=(require|verify-full|verify-ca)", raw_db_url, re.IGNORECASE)
        )
        self.company_timezone: str = os.getenv("COMPANY_TIMEZONE", "Asia/Kolkata").strip() or "Asia/Kolkata"
        self.access_token_minutes: int = int(
            os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES") or os.getenv("ACCESS_TOKEN_MINUTES") or "720"
        )
        self.refresh_token_days: int = int(os.getenv("REFRESH_TOKEN_DAYS", "7"))
        self.smtp_host: str = os.getenv("SMTP_HOST", "").strip()
        self.smtp_port: int = int(os.getenv("SMTP_PORT", "587") or "587")
        self.smtp_user: str = os.getenv("SMTP_USER", "").strip()
        self.smtp_password: str = os.getenv("SMTP_PASSWORD", "").strip()
        self.smtp_from: str = os.getenv("SMTP_FROM", "").strip() or self.smtp_user or "hr@technomold-careers.com"
        self.smtp_use_tls: bool = os.getenv("SMTP_USE_TLS", "true").lower() != "false"
        self.razorpay_key_id: str = os.getenv("RAZORPAY_KEY_ID", "").strip()
        self.razorpay_key_secret: str = os.getenv("RAZORPAY_KEY_SECRET", "").strip()
        self.razorpay_webhook_secret: str = os.getenv("RAZORPAY_WEBHOOK_SECRET", "").strip()
        self.tenant_context_hmac_secret: str = os.getenv("TENANT_CONTEXT_HMAC_SECRET", "").strip()

    @property
    def tenant_context_hmac_key(self) -> bytes | None:
        raw = self.tenant_context_hmac_secret
        if not raw:
            return None
        if len(raw) >= 64 and len(raw) % 2 == 0 and re.fullmatch(r"[0-9a-fA-F]+", raw):
            return bytes.fromhex(raw)
        return raw.encode("utf-8")

    @property
    def cors_origins(self) -> list[str]:
        if not self.cors_origin_raw or self.cors_origin_raw == "*":
            return ["*"]
        origins = [item.strip() for item in self.cors_origin_raw.split(",") if item.strip()]
        if self.frontend_url and self.frontend_url not in origins:
            origins.append(self.frontend_url)
        return origins

    @property
    def database_target(self) -> str:
        """Return a sanitized database target string (never exposing credentials)."""
        if not self.is_postgres:
            return f"sqlite:///{self.sqlite_fallback_path.name}"
        from urllib.parse import urlparse

        parsed = urlparse(self.sqlalchemy_database_url)
        host = parsed.hostname or "localhost"
        port = f":{parsed.port}" if parsed.port else ""
        db_name = (parsed.path or "").lstrip("/") or "postgres"
        return f"postgresql://{host}{port}/{db_name}"


settings = Settings()
