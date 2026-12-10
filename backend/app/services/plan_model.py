"""The editable plan: straight walls (centre line + thickness) and openings placed on walls.

Every detector (OpenCV, DXF, AI) produces a PlanDoc; the 2D editor edits it; the 3D model is built from it.
Units are metres. x runs right, y runs down the page, origin at the centre of the drawing.
"""
from __future__ import annotations

import math
import uuid
from typing import Literal

from pydantic import BaseModel, Field, model_validator

MAX_COORD = 1000.0


def new_id() -> str:
    return uuid.uuid4().hex[:10]


class Wall(BaseModel):
    id: str = Field(default_factory=new_id, min_length=1, max_length=40)
    x1: float = Field(ge=-MAX_COORD, le=MAX_COORD)
    y1: float = Field(ge=-MAX_COORD, le=MAX_COORD)
    x2: float = Field(ge=-MAX_COORD, le=MAX_COORD)
    y2: float = Field(ge=-MAX_COORD, le=MAX_COORD)
    thickness: float = Field(ge=0.05, le=1.0)

    @property
    def length(self) -> float:
        return math.hypot(self.x2 - self.x1, self.y2 - self.y1)

    def point_at(self, t: float) -> tuple[float, float]:
        return self.x1 + (self.x2 - self.x1) * t, self.y1 + (self.y2 - self.y1) * t


class Opening(BaseModel):
    id: str = Field(default_factory=new_id, min_length=1, max_length=40)
    wall_id: str = Field(min_length=1, max_length=40)
    t: float = Field(ge=0.0, le=1.0, description="Centre of the opening along the wall, 0 = start, 1 = end")
    width: float = Field(ge=0.3, le=5.0)
    kind: Literal["door", "window"] = "door"


class SourceImage(BaseModel):
    """How the stored source.png maps onto plan metres: x_m = (px - cx) * mpp."""

    width_px: int
    height_px: int
    mpp: float
    cx: float
    cy: float


class PlanDoc(BaseModel):
    walls: list[Wall] = Field(default_factory=list, max_length=3000)
    openings: list[Opening] = Field(default_factory=list, max_length=1500)
    image: SourceImage | None = None
    scale_method: str = "manual"
    detection: str = "manual"
    warnings: list[str] = Field(default_factory=list, max_length=20)

    @model_validator(mode="after")
    def _consistent(self) -> "PlanDoc":
        ids = [w.id for w in self.walls]
        if len(set(ids)) != len(ids):
            raise ValueError("Wall ids must be unique")
        known = set(ids)
        self.walls = [w for w in self.walls if w.length >= 0.05]
        known = {w.id for w in self.walls}
        # Openings on deleted walls are dropped rather than rejected, so the editor can delete walls freely.
        self.openings = [o for o in self.openings if o.wall_id in known]
        return self


# ---------------------------------------------------------------------------------- segment merging

Segment = tuple[float, float, float, float, float]  # x1, y1, x2, y2, thickness
Gap = tuple[float, float, float, float]  # x, y (centre), width, ink ratio placeholder


def merge_collinear(
    segments: list[Segment],
    *,
    max_opening: float = 2.2,
    min_opening: float = 0.5,
    angle_tol_deg: float = 3.0,
) -> tuple[list[Wall], list[tuple[Wall, float, float]]]:
    """Join collinear pieces into walls. Gaps between min_opening and max_opening become openings.

    Returns (walls, gaps) where each gap is (wall, t_centre, width).
    """
    items = []
    for x1, y1, x2, y2, th in segments:
        dx, dy = x2 - x1, y2 - y1
        length = math.hypot(dx, dy)
        if length < 0.05:
            continue
        ang = math.atan2(dy, dx) % math.pi
        if ang > math.pi - math.radians(angle_tol_deg):
            ang -= math.pi
        items.append((ang, x1, y1, x2, y2, th))
    items.sort(key=lambda it: it[0])

    # 1. bucket by angle
    groups: list[list[tuple]] = []
    for it in items:
        if groups and abs(it[0] - groups[-1][0][0]) <= math.radians(angle_tol_deg):
            groups[-1].append(it)
        else:
            groups.append([it])

    walls: list[Wall] = []
    gaps: list[tuple[Wall, float, float]] = []
    for group in groups:
        ang = sum(it[0] for it in group) / len(group)
        ux, uy = math.cos(ang), math.sin(ang)
        nx, ny = -uy, ux
        # 2. bucket by offset along the normal
        proj = []
        for _, x1, y1, x2, y2, th in group:
            c = ((x1 + x2) / 2) * nx + ((y1 + y2) / 2) * ny
            a, b = sorted((x1 * ux + y1 * uy, x2 * ux + y2 * uy))
            proj.append((c, a, b, th))
        proj.sort(key=lambda p: p[0])
        lines: list[list[tuple]] = []
        for p in proj:
            if lines and abs(p[0] - lines[-1][-1][0]) <= max(p[3], lines[-1][-1][3]) * 0.6:
                lines[-1].append(p)
            else:
                lines.append([p])
        # 3. sweep along the direction
        for line in lines:
            line.sort(key=lambda p: p[1])
            run = [line[0]]
            run_gaps: list[tuple[float, float]] = []

            def flush():
                c = sum(p[0] * (p[2] - p[1]) for p in run) / max(1e-9, sum(p[2] - p[1] for p in run))
                a, b = run[0][1], max(p[2] for p in run)
                th = max(p[3] for p in run)
                w = Wall(x1=a * ux + c * nx, y1=a * uy + c * ny, x2=b * ux + c * nx, y2=b * uy + c * ny, thickness=round(th, 3))
                walls.append(w)
                for g0, g1, clear in run_gaps:
                    gaps.append((w, ((g0 + g1) / 2 - a) / (b - a), clear))

            end = line[0][2]
            for p in line[1:]:
                # centre-line ends stop half a thickness short of the ink, and walls get square caps,
                # so the clear opening is the centre-line gap minus one wall thickness
                gap = p[1] - end - p[3]
                if gap <= min_opening:
                    run.append(p)
                elif gap <= max_opening:
                    run_gaps.append((end, p[1], gap))
                    run.append(p)
                else:
                    flush()
                    run, run_gaps = [p], []
                end = max(end, p[2])
            flush()
    return walls, gaps


def attach_opening(walls: list[Wall], x: float, y: float, width: float, kind: str, max_dist: float = 0.6) -> Opening | None:
    """Place an opening on the nearest wall to (x, y)."""
    best: tuple[float, Wall, float] | None = None
    for w in walls:
        L2 = (w.x2 - w.x1) ** 2 + (w.y2 - w.y1) ** 2
        if L2 == 0:
            continue
        t = max(0.0, min(1.0, ((x - w.x1) * (w.x2 - w.x1) + (y - w.y1) * (w.y2 - w.y1)) / L2))
        px, py = w.point_at(t)
        d = math.hypot(px - x, py - y)
        if d <= max(max_dist, w.thickness) and (best is None or d < best[0]):
            best = (d, w, t)
    if best is None:
        return None
    _, w, t = best
    width = max(0.3, min(width, w.length * 0.95, 5.0))
    return Opening(wall_id=w.id, t=t, width=width, kind="window" if kind == "window" else "door")
