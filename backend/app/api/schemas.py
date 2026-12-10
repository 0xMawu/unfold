from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.db import Project, ProjectStatus


class RegisterIn(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Name is required")
        return v

    @field_validator("password")
    @classmethod
    def _strength(cls, v: str) -> str:
        if v.isalpha() or v.isdigit():
            raise ValueError("Use at least 8 characters with a mix of letters and numbers or symbols")
        return v


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    email: str
    name: str


class AuthOut(BaseModel):
    user: UserOut
    access_token: str
    token_type: str = "bearer"


class RegenerateIn(BaseModel):
    wall_height_m: float | None = Field(default=None, ge=2.0, le=6.0)
    reference_width_m: float | None = Field(default=None, gt=1.0, le=500.0)
    clear_reference_width: bool = False
    # rebuild: keep the current (possibly edited) plan, only change height.
    # detect: read the drawing again (discards edits). detect_ai: read it again with the AI detector.
    mode: Literal["rebuild", "detect", "detect_ai"] = "detect"


class RenameIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)


class ProjectOut(BaseModel):
    id: str
    name: str
    original_filename: str
    status: ProjectStatus
    progress: int
    stage: str
    error: str | None
    wall_height_m: float
    reference_width_m: float | None
    stats: dict | None
    model_url: str | None
    preview_url: str | None
    share_token: str | None
    source_url: str | None
    has_plan: bool
    created_at: datetime
    updated_at: datetime

    @classmethod
    def of(cls, p: Project) -> "ProjectOut":
        v = int(p.updated_at.timestamp()) if p.updated_at else 0
        ready = p.status == ProjectStatus.ready
        return cls(
            id=p.id, name=p.name, original_filename=p.original_filename, status=p.status,
            progress=p.progress, stage=p.stage, error=p.error, wall_height_m=p.wall_height_m,
            reference_width_m=p.reference_width_m, stats=p.stats,
            model_url=f"/api/projects/{p.id}/model.glb?v={v}" if ready and p.model_key else None,
            preview_url=f"/api/projects/{p.id}/preview.png?v={v}" if ready and p.preview_key else None,
            share_token=p.share_token, created_at=p.created_at, updated_at=p.updated_at,
            source_url=f"/api/projects/{p.id}/source.png?v={v}" if p.source_key else None,
            has_plan=p.plan_data is not None,
        )


class SharedProjectOut(BaseModel):
    name: str
    stats: dict | None
    model_url: str
    design: dict | None = None


class AIDesignIn(BaseModel):
    brief: str = Field(min_length=3, max_length=600)


class GoogleLoginIn(BaseModel):
    credential: str = Field(min_length=20, max_length=4096, description="The ID token from Google Identity Services")


class ConfigOut(BaseModel):
    ai_available: bool
    max_upload_mb: int
    google_client_id: str | None
