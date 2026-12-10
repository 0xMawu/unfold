"""PlanDoc -> 2D geometry (walls with openings cut, floor outline, rooms) and the top-down preview image."""
from __future__ import annotations

import math
from dataclasses import dataclass

import cv2
import numpy as np
from shapely.geometry import LineString, MultiPolygon, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union
from shapely.validation import make_valid

from app.services.plan_model import Opening, PlanDoc, Wall

MITRE = 2
SQUARE = 3


class PlanError(Exception):
    """A problem with the drawing or plan itself; the message is shown to the user."""


def polygons(geom: BaseGeometry | None) -> list[Polygon]:
    if geom is None or geom.is_empty:
        return []
    if isinstance(geom, Polygon):
        return [geom]
    if isinstance(geom, MultiPolygon):
        return list(geom.geoms)
    if hasattr(geom, "geoms"):
        return [p for g in geom.geoms for p in polygons(g)]
    return []


def clean(geom: BaseGeometry) -> BaseGeometry:
    geom = make_valid(geom) if not geom.is_valid else geom
    return unary_union(polygons(geom))


@dataclass
class OpeningGeom:
    kind: str
    footprint: Polygon  # the cut through the wall, in plan
    wall: Wall


@dataclass
class Geometry:
    walls: BaseGeometry  # with openings cut out
    walls_full: BaseGeometry  # openings filled (for rooms / outline)
    footprint: BaseGeometry
    rooms: list[Polygon]
    openings: list[OpeningGeom]
    warnings: list[str]


def wall_polygon(w: Wall) -> Polygon:
    return LineString([(w.x1, w.y1), (w.x2, w.y2)]).buffer(w.thickness / 2, cap_style=SQUARE, join_style=MITRE)


DOOR_MIN_WIDTH_M = 0.9  # a comfortable doorway; drawings often show the leaf, not the full frame
DOOR_WIDEN = 1.15


def opening_polygon(w: Wall, o: Opening) -> Polygon:
    L = w.length
    ux, uy = (w.x2 - w.x1) / L, (w.y2 - w.y1) / L
    if o.kind == "door":
        # Doors are opened up a little so they read at a natural size in 3D, while staying inside
        # their wall (clear of the walls that meet its ends).
        margin = min(w.thickness, L / 4)
        width = min(max(o.width * DOOR_WIDEN, DOOR_MIN_WIDTH_M, o.width), max(L - 2 * margin, o.width))
        half = min(width, L) / 2
        d = min(max(o.t * L, margin + half), L - margin - half) if L - 2 * margin >= 2 * half else o.t * L
        cx, cy = w.x1 + ux * d, w.y1 + uy * d
    else:
        cx, cy = w.point_at(o.t)
        half = min(o.width, L) / 2
    a = (cx - ux * half, cy - uy * half)
    b = (cx + ux * half, cy + uy * half)
    return LineString([a, b]).buffer(w.thickness / 2 + 0.02, cap_style=2)  # flat ends


def build_geometry(plan: PlanDoc) -> Geometry:
    if not plan.walls:
        raise PlanError("The plan has no walls. Add some walls in the editor, or upload a clearer drawing.")
    warnings = list(plan.warnings)
    walls_full = clean(unary_union([wall_polygon(w) for w in plan.walls]))
    by_id = {w.id: w for w in plan.walls}
    openings = [OpeningGeom(o.kind, opening_polygon(by_id[o.wall_id], o), by_id[o.wall_id]) for o in plan.openings]
    walls = clean(walls_full.difference(unary_union([og.footprint for og in openings]))) if openings else walls_full
    openings = [og for og in openings if not og.footprint.intersection(walls_full).is_empty]

    # Building outline: close remaining small gaps, fill the inside.
    closed = walls_full.buffer(0.7, join_style=MITRE).buffer(-0.7, join_style=MITRE)
    footprint = clean(unary_union([Polygon(p.exterior) for p in polygons(closed)]))
    footprint = unary_union([p for p in polygons(footprint) if p.area > 2.0])
    if footprint.is_empty:
        footprint = walls_full.convex_hull
        warnings.append("The building outline isn't closed, so the floor follows the outer edge of the walls.")

    # Rooms: free space inside the outline. Doors are filled in walls_full, so rooms split at doorways.
    interior = footprint.difference(walls_full.buffer(0.01, join_style=MITRE))
    rooms = sorted((p for p in polygons(interior) if p.area >= 1.0), key=lambda p: p.area, reverse=True)
    if not rooms:
        warnings.append("No enclosed rooms were found; the walkthrough starts at the centre of the plan.")
    return Geometry(walls, walls_full, footprint, rooms, openings, warnings)


def render_preview(geo: Geometry, width_px: int = 1200) -> bytes:
    """A top-down PNG of the plan, so the architect can sanity-check what was detected."""
    minx, miny, maxx, maxy = geo.footprint.union(geo.walls_full).bounds
    pad = 0.5
    s = width_px / max(maxx - minx + 2 * pad, 1e-6)
    h = max(int((maxy - miny + 2 * pad) * s), 50)
    img = np.full((h, width_px, 3), 250, np.uint8)

    def pts(coords):
        return np.array([[(x - minx + pad) * s, (y - miny + pad) * s] for x, y in coords], np.int32)

    def fill(geom, color):
        for p in polygons(geom):
            cv2.fillPoly(img, [pts(p.exterior.coords)], color)
            for hole in p.interiors:
                cv2.fillPoly(img, [pts(hole.coords)], (250, 250, 250))

    fill(geo.footprint, (238, 232, 226))
    palette = [(248, 234, 214), (227, 245, 213), (207, 243, 252), (216, 219, 250), (239, 218, 232)]  # BGR
    for i, room in enumerate(geo.rooms):
        fill(room, palette[i % len(palette)])
    fill(geo.walls, (60, 60, 60))
    for og in geo.openings:
        fill(og.footprint.intersection(geo.walls_full), (60, 140, 255) if og.kind == "door" else (235, 170, 60))
    for room in geo.rooms:
        c = room.representative_point()
        x, y = int((c.x - minx + pad) * s), int((c.y - miny + pad) * s)
        cv2.putText(img, f"{room.area:.1f} m2", (x - 30, y), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (40, 40, 40), 1, cv2.LINE_AA)
    ok, buf = cv2.imencode(".png", img)
    if not ok:
        raise RuntimeError("Could not encode preview")
    return buf.tobytes()


def wall_angle(w: Wall) -> float:
    return math.atan2(w.y2 - w.y1, w.x2 - w.x1)
