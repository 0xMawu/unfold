"""Application settings, loaded from environment variables (and an optional .env file).

Never hard-code secrets here: copy `.env.example` to `.env` and fill in values.
"""
from __future__ import annotations

import logging
import secrets
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]

log = logging.getLogger(__name__)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    app_env: Literal["development", "test", "production"] = "development"

    # Security
    jwt_secret: str = Field(default="", description="HMAC secret for session tokens. Required in production.")
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 60 * 24
    cookie_name: str = "arch3d_session"
    cookie_secure: bool = False  # set true behind HTTPS
    cors_origins: list[str] = ["http://localhost:3000"]

    # Persistence
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'data' / 'arch3d.db').as_posix()}"
    storage_backend: Literal["local", "s3"] = "local"
    storage_dir: Path = BACKEND_DIR / "data" / "files"
    s3_bucket: str = ""
    s3_region: str = ""
    s3_endpoint_url: str = ""  # set for Cloudflare R2 / MinIO

    # Uploads & generation
    max_upload_mb: int = 50
    default_wall_height_m: float = 2.8
    assumed_wall_thickness_m: float = 0.2

    # AI fallback detector (Claude vision). Leave the key empty to turn the feature off.
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-opus-5-5"
    ai_detection: Literal["auto", "off", "disabled"] = "auto"
    # auto: AI also runs by itself when computer vision looks weak · off: AI only when the user clicks
    # "Re-detect with AI" · disabled: never

    # Background jobs. thread: run inside the API process (simple, one server).
    # worker: the API only queues jobs in the database; run `python -m app.worker` (one or more) to process them.
    job_runner: Literal["thread", "worker"] = "thread"
    job_timeout_minutes: int = 20  # a job claimed longer ago than this is assumed lost and re-queued

    # Google sign-in (optional). Create an OAuth client ID of type "Web application" in Google Cloud.
    google_client_id: str = ""

    # Abuse protection
    login_attempts_per_minute: int = 10

    @field_validator("database_url", mode="before")
    @classmethod
    def _default_db(cls, v: object) -> object:
        return v or f"sqlite:///{(BACKEND_DIR / 'data' / 'arch3d.db').as_posix()}"

    @model_validator(mode="after")
    def _check_secrets(self) -> "Settings":
        if not self.jwt_secret:
            if self.app_env == "production":
                raise ValueError("JWT_SECRET must be set in production")
            # Ephemeral dev secret: sessions reset whenever the server restarts.
            self.jwt_secret = secrets.token_urlsafe(48)
            log.warning("JWT_SECRET not set; using a random development secret (sessions won't survive restarts).")
        elif self.app_env == "production" and len(self.jwt_secret) < 32:
            raise ValueError("JWT_SECRET must be at least 32 characters in production")
        if self.storage_backend == "s3" and not self.s3_bucket:
            raise ValueError("S3_BUCKET is required when STORAGE_BACKEND=s3")
        return self

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
