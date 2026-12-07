import os
import re
from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BACKEND_DIR.parent
BACKEND_ENV_FILE = BACKEND_DIR / ".env"
ROOT_ENV_FILE = ROOT_DIR / ".env"
ACTIVE_ENV_FILE = BACKEND_ENV_FILE if BACKEND_ENV_FILE.exists() else (ROOT_ENV_FILE if ROOT_ENV_FILE.exists() else None)


def normalize_postgres_url(raw_url: str) -> str:
    """Normalize Neon/PostgreSQL URIs to SQLAlchemy + psycopg v3 with SSL."""
    url = raw_url.strip()
    if not url:
        return ""
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]

    # Ensure SSL is required for Neon Cloud PostgreSQL endpoints
    if "neon.tech" in url and "sslmode=" not in url:
        separator = "&" if "?" in url else "?"
        url = f"{url}{separator}sslmode=require"
    return url


def sanitize_db_error(message: str) -> str:
    """Strip any embedded credentials or connection URIs from exception text."""
    return re.sub(r"postgres(?:ql)?(?:\+\w+)?://[^\s'\"]+", "postgresql://***:***@***", message)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ACTIVE_ENV_FILE) if ACTIVE_ENV_FILE else None,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Skill Evidence Verification System"
    DATABASE_URL: str = Field(default="")
    JWT_SECRET: str = Field(default="")
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 1440
    GITHUB_TOKEN: str = ""
    ADMIN_BOOTSTRAP_PASSCODE: str = ""
    RECRUITER_ACCESS_PASSCODE: str = ""
    APP_URL: str = ""
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
    NEON_PROJECT_NAME: str = "skill-evidence-verification-agent"
    NEON_REGION: str = "aws-ap-southeast-1"

    @property
    def sqlalchemy_database_url(self) -> str:
        if not self.DATABASE_URL:
            return ""
        return normalize_postgres_url(self.DATABASE_URL)

    @property
    def cors_origin_list(self) -> List[str]:
        origins = [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]
        app_url = self.APP_URL.strip().rstrip("/")
        if app_url and app_url not in origins:
            origins.append(app_url)
        return origins

    @property
    def effective_jwt_secret(self) -> str:
        if self.JWT_SECRET and len(self.JWT_SECRET) >= 16:
            return self.JWT_SECRET
        return os.environ.setdefault("EPHEMERAL_DEV_JWT_SECRET", os.urandom(32).hex())


@lru_cache
def get_settings() -> Settings:
    return Settings()
