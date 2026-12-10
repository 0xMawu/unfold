"""Generation jobs, with progress written to the database.

Actions:
  detect     plan file -> PlanDoc (OpenCV / DXF, AI fallback when that looks weak) -> 3D model
  detect_ai  plan file -> PlanDoc via the AI detector -> 3D model
  build      saved PlanDoc (e.g. after editing) -> 3D model

The job (project id + action) is stored on the project row, so it survives restarts. JOB_RUNNER picks who runs it:
  thread  a small thread pool inside the API process (default; fine for one server)
  worker  separate `python -m app.worker` processes that claim queued jobs from the database
"""
from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor
from pathlib import PurePosixPath
from typing import Literal

from datetime import datetime, timedelta, timezone

from sqlalchemy import update

from app.core.config import get_settings
from app.core.db import Project, ProjectStatus, SessionLocal
from app.services import ai_parser
from app.services.geometry import PlanError, build_geometry, render_preview
from app.services.model_builder import build_scene, export_glb
from app.services.plan_model import PlanDoc
from app.services.plan_parser import parse_plan
from app.services.storage import get_storage

log = logging.getLogger(__name__)
_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="arch3d-job")

Action = Literal["detect", "detect_ai", "build"]


def _set(project_id: str, **values) -> None:
    with SessionLocal() as db:
        db.execute(update(Project).where(Project.id == project_id).values(**values))
        db.commit()


def _detect(project_id: str, data: bytes, ext: str, ref_width: float | None, force_ai: bool) -> tuple[PlanDoc, bytes]:
    s, storage = get_settings(), get_storage()
    if force_ai:
        # Need the source image first (also rasterises PDFs); the CV pass gives it to us cheaply.
        try:
            det = parse_plan(data, ext, reference_width_m=ref_width, wall_thickness_m=s.assumed_wall_thickness_m)
            source = det.source_png
        except PlanError:
            from app.services.plan_parser import _source_png, load_raster

            if ext == ".dxf":
                raise
            source = _source_png(load_raster(data, ext))[0]
        _set(project_id, progress=35, stage="Reading the drawing with AI")
        return ai_parser.parse_with_ai(source, reference_width_m=ref_width, wall_thickness_m=s.assumed_wall_thickness_m), source

    det = parse_plan(data, ext, reference_width_m=ref_width, wall_thickness_m=s.assumed_wall_thickness_m)
    plan = det.plan
    if ext != ".dxf" and s.ai_detection == "auto" and ai_parser.ai_available():
        rooms = len(build_geometry(plan).rooms) if plan.walls else 0
        if det.weak or rooms < 2:
            _set(project_id, progress=35, stage="Detection looked weak, asking AI")
            try:
                plan = ai_parser.parse_with_ai(det.source_png, reference_width_m=ref_width, wall_thickness_m=s.assumed_wall_thickness_m)
            except PlanError as exc:
                log.info("AI fallback failed for %s: %s", project_id, exc)
                plan.warnings.append(f"AI detection was tried but failed: {exc}")
    return plan, det.source_png


def run_generation(project_id: str, action: Action = "detect") -> None:
    storage = get_storage()
    with SessionLocal() as db:
        project = db.get(Project, project_id)
        if project is None:
            return
        plan_key, ext = project.plan_key, PurePosixPath(project.plan_key).suffix.lower()
        wall_height, ref_width, saved = project.wall_height_m, project.reference_width_m, project.plan_data

    try:
        _set(project_id, status=ProjectStatus.processing, progress=10, error=None,
             stage="Reading drawing" if action != "build" else "Applying your edits")
        if action == "build" and saved:
            plan = PlanDoc.model_validate(saved)
        else:
            data = storage.get(plan_key)
            _set(project_id, progress=25, stage="Detecting walls, doors and windows")
            plan, source = _detect(project_id, data, ext, ref_width, force_ai=action == "detect_ai")
            source_key = f"projects/{project_id}/source.png"
            storage.put(source_key, source, "image/png")
            _set(project_id, source_key=source_key, plan_data=plan.model_dump(mode="json"))

        _set(project_id, progress=65, stage="Building 3D model")
        geo = build_geometry(plan)
        scene, stats = build_scene(geo, wall_height)
        glb = export_glb(scene)
        preview = render_preview(geo)

        _set(project_id, progress=90, stage="Saving model")
        model_key, preview_key = f"projects/{project_id}/model.glb", f"projects/{project_id}/preview.png"
        storage.put(model_key, glb, "model/gltf-binary")
        storage.put(preview_key, preview, "image/png")

        stats.update(model_bytes=len(glb), scale_method=plan.scale_method, detection=plan.detection)
        _set(project_id, status=ProjectStatus.ready, progress=100, stage="Ready",
             model_key=model_key, preview_key=preview_key, stats=stats)
        log.info("Project %s built (%s): %s rooms, %s bytes", project_id, action, stats["room_count"], len(glb))
    except PlanError as exc:
        log.info("Project %s could not be processed: %s", project_id, exc)
        _set(project_id, status=ProjectStatus.failed, stage="Failed", error=str(exc))
    except Exception:  # noqa: BLE001 - never leave a job stuck in "processing"
        log.exception("Generation failed for project %s", project_id)
        _set(project_id, status=ProjectStatus.failed, stage="Failed",
             error="Something went wrong while generating the model. Please try again.")


def submit(project_id: str, action: Action = "detect") -> None:
    """Queue a job. The caller has already set the project's status to queued."""
    _set(project_id, job_action=action, job_claimed_at=None)
    if get_settings().job_runner == "thread":
        _executor.submit(_claim_and_run, project_id)


def claim(project_id: str) -> Action | None:
    """Atomically take a queued job, so two workers never run the same one."""
    with SessionLocal() as db:
        res = db.execute(
            update(Project)
            .where(Project.id == project_id, Project.status == ProjectStatus.queued)
            .values(status=ProjectStatus.processing, job_claimed_at=datetime.now(timezone.utc), stage="Starting")
        )
        db.commit()
        if res.rowcount != 1:
            return None
        p = db.get(Project, project_id)
        return (p.job_action or ("build" if p.plan_data else "detect")) if p else None  # type: ignore[return-value]


def _claim_and_run(project_id: str) -> None:
    action = claim(project_id)
    if action:
        run_generation(project_id, action)


def requeue_stale(older_than: timedelta | None = None) -> int:
    """Jobs whose runner died (restart, crash) go back in the queue instead of hanging forever."""
    cutoff = datetime.now(timezone.utc) - (older_than if older_than is not None else timedelta(minutes=get_settings().job_timeout_minutes))
    with SessionLocal() as db:
        stuck = db.query(Project).filter(Project.status == ProjectStatus.processing).all()
        n = 0
        for p in stuck:
            claimed = p.job_claimed_at
            if claimed is not None and claimed.tzinfo is None:
                claimed = claimed.replace(tzinfo=timezone.utc)
            if claimed is None or claimed < cutoff:
                p.status, p.stage, p.job_claimed_at = ProjectStatus.queued, "Queued", None
                n += 1
        db.commit()
    return n


def queued_ids(limit: int = 10) -> list[str]:
    with SessionLocal() as db:
        rows = (db.query(Project.id).filter(Project.status == ProjectStatus.queued)
                .order_by(Project.updated_at).limit(limit).all())
    return [r[0] for r in rows]


def recover_interrupted_jobs() -> None:
    """On API start (thread runner): anything queued or left half-done by the last process is run again."""
    if get_settings().job_runner != "thread":
        return
    requeue_stale(timedelta(0))  # nothing can still be running: this process just started
    for pid in queued_ids(limit=1000):
        _executor.submit(_claim_and_run, pid)


def shutdown() -> None:
    _executor.shutdown(wait=False, cancel_futures=True)
