"""Configuration loaded from backend/.env with PostgreSQL and JWT settings."""

from __future__ import annotations

import os
import re
from pathlib import Path

from dotenv import load_dotenv

BACKEND_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_ROOT / ".env")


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
        self.cors_origin_raw: str = os.getenv("CORS_ORIGIN", "*").strip()
        self.jwt_secret: str = os.getenv("JWT_SECRET", "").strip()
        if not self.jwt_secret:
            raise RuntimeError("JWT_SECRET must be set in the environment.")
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
        self.access_token_minutes: int = int(os.getenv("ACCESS_TOKEN_MINUTES", "720"))
        self.refresh_token_days: int = int(os.getenv("REFRESH_TOKEN_DAYS", "7"))
        self.smtp_host: str = os.getenv("SMTP_HOST", "").strip()
        self.smtp_port: int = int(os.getenv("SMTP_PORT", "587") or "587")
        self.smtp_user: str = os.getenv("SMTP_USER", "").strip()
        self.smtp_password: str = os.getenv("SMTP_PASSWORD", "").strip()
        self.smtp_from: str = os.getenv("SMTP_FROM", "").strip() or self.smtp_user or "hr@technomold-careers.com"
        self.smtp_use_tls: bool = os.getenv("SMTP_USE_TLS", "true").lower() != "false"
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
        return [item.strip() for item in self.cors_origin_raw.split(",") if item.strip()]


settings = Settings()
