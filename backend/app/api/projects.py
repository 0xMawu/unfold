from __future__ import annotations

import secrets
from pathlib import PurePath

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.schemas import AIDesignIn, ConfigOut, ProjectOut, RegenerateIn, RenameIn, SharedProjectOut
from app.core.config import get_settings
from app.core.db import Project, ProjectStatus, User, get_db
from app.core.errors import AppError
from app.core.security import RateLimiter, get_current_user
from app.services import ai_parser, design as design_svc, jobs
from app.services.design import Design
from app.services.plan_model import PlanDoc
from app.services.storage import get_storage

router = APIRouter(prefix="/api/projects", tags=["projects"])
design_limiter = RateLimiter(10, window_s=600)  # AI design costs money: 10 per user per 10 minutes
config_router = APIRouter(prefix="/api", tags=["meta"])


@config_router.get("/config", response_model=ConfigOut)
def public_config():
    s = get_settings()
    return ConfigOut(ai_available=s.ai_detection != "disabled" and ai_parser.ai_available(), max_upload_mb=s.max_upload_mb,
                     google_client_id=s.google_client_id or None)
share_router = APIRouter(prefix="/api/share", tags=["share"])

ALLOWED = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".pdf": "application/pdf", ".dxf": "application/dxf"}


def _sniff_ok(ext: str, head: bytes) -> bool:
    if ext == ".png":
        return head.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in (".jpg", ".jpeg"):
        return head.startswith(b"\xff\xd8\xff")
    if ext == ".pdf":
        return b"%PDF-" in head[:1024]
    if ext == ".dxf":
        return head.startswith(b"AutoCAD Binary DXF") or b"SECTION" in head[:4096].upper()
    return False


async def _read_upload(file: UploadFile, limit: int) -> bytes:
    chunks, size = [], 0
    while chunk := await file.read(1024 * 1024):
        size += len(chunk)
        if size > limit:
            raise AppError(413, "file_too_large", f"Files must be {limit // (1024 * 1024)} MB or smaller.")
        chunks.append(chunk)
    if size == 0:
        raise AppError(422, "empty_file", "The uploaded file is empty.")
    return b"".join(chunks)


def _owned(db: Session, user: User, project_id: str) -> Project:
    project = db.get(Project, project_id)
    if project is None or project.owner_id != user.id:  # same 404 either way: don't reveal other users' ids
        raise AppError(404, "not_found", "Project not found.")
    return project


@router.get("", response_model=list[ProjectOut])
def list_projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Project).where(Project.owner_id == user.id).order_by(Project.created_at.desc()))
    return [ProjectOut.of(p) for p in rows]


@router.post("", response_model=ProjectOut, status_code=201)
async def create_project(
    file: UploadFile = File(...),
    name: str = Form("", max_length=200),
    wall_height_m: float = Form(None, ge=2.0, le=6.0),
    reference_width_m: float | None = Form(None, gt=1.0, le=500.0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    filename = PurePath(file.filename or "plan").name[:255]
    ext = PurePath(filename).suffix.lower()
    if ext not in ALLOWED:
        raise AppError(415, "unsupported_type", "Upload a PNG, JPG, PDF or DXF floor plan.")
    data = await _read_upload(file, settings.max_upload_bytes)
    if not _sniff_ok(ext, data[:4096]):
        raise AppError(415, "content_mismatch", f"This file's contents don't look like a {ext[1:].upper()} file.")

    project = Project(
        owner_id=user.id,
        name=(name.strip() or PurePath(filename).stem)[:200],
        original_filename=filename,
        plan_key="",
        wall_height_m=wall_height_m or settings.default_wall_height_m,
        reference_width_m=reference_width_m,
    )
    db.add(project)
    db.flush()
    project.plan_key = f"projects/{project.id}/plan{'.jpg' if ext == '.jpeg' else ext}"
    get_storage().put(project.plan_key, data, ALLOWED[ext])
    db.commit()
    jobs.submit(project.id)
    return ProjectOut.of(project)


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ProjectOut.of(_owned(db, user, project_id))


@router.patch("/{project_id}", response_model=ProjectOut)
def rename_project(project_id: str, body: RenameIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = _owned(db, user, project_id)
    project.name = body.name.strip() or project.name
    db.commit()
    return ProjectOut.of(project)


@router.post("/{project_id}/regenerate", response_model=ProjectOut)
def regenerate(project_id: str, body: RegenerateIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = _owned(db, user, project_id)
    if project.status in (ProjectStatus.queued, ProjectStatus.processing):
        raise AppError(409, "busy", "This model is already being generated.")
    if body.wall_height_m is not None:
        project.wall_height_m = body.wall_height_m
    if body.clear_reference_width:
        project.reference_width_m = None
    elif body.reference_width_m is not None:
        project.reference_width_m = body.reference_width_m
    if body.mode == "detect_ai" and (get_settings().ai_detection == "disabled" or not ai_parser.ai_available()):
        raise AppError(400, "ai_unavailable", "AI detection isn't configured on this server.")
    action = "build" if body.mode == "rebuild" and project.plan_data else ("detect_ai" if body.mode == "detect_ai" else "detect")
    project.status, project.progress, project.stage, project.error = ProjectStatus.queued, 0, "Queued", None
    db.commit()
    jobs.submit(project.id, action)
    return ProjectOut.of(project)


@router.get("/{project_id}/plan-data", response_model=PlanDoc)
def get_plan_data(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = _owned(db, user, project_id)
    if project.plan_data is None:
        raise AppError(404, "not_ready", "This project has no editable plan yet. Re-detect it first.")
    return PlanDoc.model_validate(project.plan_data)


@router.put("/{project_id}/plan-data", response_model=ProjectOut)
def save_plan_data(project_id: str, body: PlanDoc, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Save the architect's corrections and rebuild the 3D model from them."""
    project = _owned(db, user, project_id)
    if project.status in (ProjectStatus.queued, ProjectStatus.processing):
        raise AppError(409, "busy", "This model is already being generated.")
    if not body.walls:
        raise AppError(422, "no_walls", "The plan needs at least one wall.")
    current = PlanDoc.model_validate(project.plan_data) if project.plan_data else None
    body.image = current.image if current else None  # the image mapping is server-owned
    body.detection = f"{current.detection}+edited" if current and not current.detection.endswith("+edited") else body.detection
    body.warnings = [w for w in body.warnings if "re-detect" in w.lower() or "scale" in w.lower()]
    project.plan_data = body.model_dump(mode="json")
    project.status, project.progress, project.stage, project.error = ProjectStatus.queued, 0, "Queued", None
    db.commit()
    jobs.submit(project.id, "build")
    return ProjectOut.of(project)


@router.get("/{project_id}/design", response_model=Design)
def get_design(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = _owned(db, user, project_id)
    return Design.model_validate(project.design or {})


@router.put("/{project_id}/design", response_model=Design)
def save_design(project_id: str, body: Design, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Colours, finishes and furniture are applied in the viewer, so saving needs no rebuild."""
    project = _owned(db, user, project_id)
    project.design = body.model_dump(mode="json")
    db.commit()
    return body


@router.post("/{project_id}/design/ai", response_model=Design)
def ai_design(project_id: str, body: AIDesignIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Ask Claude for a full interior design. Returned for review; nothing is saved until the user saves it."""
    project = _owned(db, user, project_id)
    s = get_settings()
    if s.ai_detection == "disabled" or not ai_parser.ai_available():
        raise AppError(400, "ai_unavailable", "AI design isn't configured on this server.")
    if project.status != ProjectStatus.ready or not project.stats:
        raise AppError(409, "not_ready", "Wait for the model to finish generating first.")
    design_limiter.check(f"design:{user.id}")
    return design_svc.design_with_ai(project.stats, project.plan_data, body.brief)


@router.post("/{project_id}/share", response_model=ProjectOut)
def enable_share(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Create (or rotate) the public link. Rotating invalidates the old link."""
    project = _owned(db, user, project_id)
    project.share_token = secrets.token_urlsafe(24)
    db.commit()
    return ProjectOut.of(project)


@router.delete("/{project_id}/share", response_model=ProjectOut)
def disable_share(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = _owned(db, user, project_id)
    project.share_token = None
    db.commit()
    return ProjectOut.of(project)


@router.delete("/{project_id}", status_code=204)
def delete_project(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = _owned(db, user, project_id)
    storage = get_storage()
    for key in (project.plan_key, project.model_key, project.preview_key, project.source_key):
        if key:
            storage.delete(key)
    db.delete(project)
    db.commit()


def _file_response(key: str | None, media_type: str) -> Response:
    if not key:
        raise AppError(404, "not_ready", "The model isn't ready yet.")
    try:
        data = get_storage().get(key)
    except (FileNotFoundError, KeyError):
        raise AppError(404, "not_found", "File not found.")
    return Response(data, media_type=media_type, headers={"Cache-Control": "private, max-age=3600"})


@router.get("/{project_id}/model.glb")
def project_model(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _file_response(_owned(db, user, project_id).model_key, "model/gltf-binary")


@router.get("/{project_id}/preview.png")
def project_preview(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _file_response(_owned(db, user, project_id).preview_key, "image/png")


@router.get("/{project_id}/source.png")
def project_source(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _file_response(_owned(db, user, project_id).source_key, "image/png")


@router.get("/{project_id}/plan")
def project_plan(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = _owned(db, user, project_id)
    ext = PurePath(project.plan_key).suffix.lower()
    return _file_response(project.plan_key, ALLOWED.get(ext, "application/octet-stream"))


# ------------------------------------------------------------------ public share links (no login)


def _shared(db: Session, token: str) -> Project:
    project = db.scalar(select(Project).where(Project.share_token == token)) if len(token) <= 64 else None
    if project is None or project.status != ProjectStatus.ready:
        raise AppError(404, "not_found", "This walkthrough link is invalid or has been turned off.")
    return project


@share_router.get("/{token}", response_model=SharedProjectOut)
def shared_project(token: str, db: Session = Depends(get_db)):
    p = _shared(db, token)
    v = int(p.updated_at.timestamp())
    return SharedProjectOut(name=p.name, stats=p.stats, model_url=f"/api/share/{token}/model.glb?v={v}", design=p.design)


@share_router.get("/{token}/model.glb")
def shared_model(token: str, db: Session = Depends(get_db)):
    return _file_response(_shared(db, token).model_key, "model/gltf-binary")
