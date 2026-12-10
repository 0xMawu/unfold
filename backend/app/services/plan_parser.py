"""Stages 1-3 of the pipeline: turn an uploaded drawing into an editable PlanDoc (walls + openings, metres).

Raster inputs (PNG, JPG, PDF) go through OpenCV:
    binarise -> estimate wall stroke thickness -> morphological opening (keeps thick walls, drops text,
    dimensions, door swings) -> long horizontal / vertical runs (plus leftover diagonal blobs) become wall
    segments -> collinear pieces are joined, and the gaps between them become doors or windows.
Vector inputs (DXF) skip computer vision: lines are read directly (double-line walls are paired up).
"""
from __future__ import annotations

import logging
import math
import os
import tempfile
from dataclasses import dataclass

import cv2
import numpy as np

from app.services.geometry import PlanError
from app.services.plan_model import Opening, PlanDoc, SourceImage, merge_collinear

log = logging.getLogger(__name__)

MAX_RASTER_DIM = 3000
SOURCE_MAX_DIM = 2000


@dataclass
class Detection:
    plan: PlanDoc
    source_png: bytes
    weak: bool  # result looks poor; worth trying the AI detector


# --------------------------------------------------------------------------------------------- raster


def load_raster(data: bytes, ext: str) -> np.ndarray:
    """Return a grayscale uint8 image of the plan."""
    if ext == ".pdf":
        import pymupdf

        try:
            doc = pymupdf.open(stream=data, filetype="pdf")
        except Exception as exc:  # noqa: BLE001 - PyMuPDF raises several types
            raise PlanError("This PDF could not be opened. Is it password-protected or damaged?") from exc
        if doc.page_count == 0:
            raise PlanError("This PDF has no pages.")
        page = doc[0]
        zoom = min(300 / 72, MAX_RASTER_DIM / max(page.rect.width, page.rect.height))
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), colorspace=pymupdf.csGRAY, alpha=False)
        img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.stride)[:, : pix.width].copy()
        if doc.page_count > 1:
            log.info("PDF has %d pages; using the first", doc.page_count)
    else:
        img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_GRAYSCALE)
        if img is None:
            raise PlanError("This image could not be read. Please upload a PNG or JPG.")
    h, w = img.shape[:2]
    if min(h, w) < 200:
        raise PlanError("The drawing is too small (under 200 px). Please upload a higher-resolution plan.")
    scale = MAX_RASTER_DIM / max(h, w)
    if scale < 1:
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    return img


def _binarise(gray: np.ndarray) -> np.ndarray:
    """Dark ink -> 255, paper -> 0."""
    blur = cv2.GaussianBlur(gray, (3, 3), 0)
    _, bw = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    if bw.mean() / 255 > 0.45:  # uneven lighting (photos) -> local thresholding works better
        bw = cv2.adaptiveThreshold(blur, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 51, 15)
    return bw


def _stroke_half_widths(bw: np.ndarray) -> np.ndarray:
    dist = cv2.distanceTransform(bw, cv2.DIST_L2, 5)
    ridge = (dist >= cv2.dilate(dist, np.ones((3, 3), np.uint8)) - 1e-6) & (dist >= 1)
    return dist[ridge]


def _drop_small_components(mask: np.ndarray, min_area: float) -> np.ndarray:
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    keep = np.zeros(n, dtype=bool)
    keep[1:] = stats[1:, cv2.CC_STAT_AREA] >= min_area
    return np.where(keep[labels], 255, 0).astype(np.uint8)


def detect_wall_mask(gray: np.ndarray) -> tuple[np.ndarray, np.ndarray, float, bool]:
    """Return (wall mask, all ink, wall half-thickness in px, used_fallback)."""
    bw = _binarise(gray)
    if bw.sum() == 0:
        raise PlanError("The drawing looks blank: no lines were found.")
    halves = _stroke_half_widths(bw)
    if halves.size == 0:
        raise PlanError("No lines were found in the drawing.")
    # Distance-transform ridges overshoot the true half-width by ~0.5 px.
    half = max(1.0, float(np.percentile(halves, 95)) - 0.5)

    r = max(1, int(round(half * 0.6)))
    # Rectangular kernel keeps wall ends square, so door gaps close cleanly later.
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (2 * r + 1, 2 * r + 1))
    walls = cv2.morphologyEx(bw, cv2.MORPH_OPEN, kernel)
    walls = _drop_small_components(walls, min_area=(2 * half) ** 2 * 6)

    image_area = gray.shape[0] * gray.shape[1]
    if half >= 2.5 and walls.sum() / 255 > image_area * 0.002:
        return walls, bw, half, False

    # Fallback for drawings whose walls are thin outlines: keep long line work, drop specks/text.
    lines = _drop_small_components(bw, min_area=max(200.0, image_area * 0.0005))
    lines = cv2.dilate(lines, np.ones((3, 3), np.uint8))
    if lines.sum() == 0:
        raise PlanError("No walls could be detected. Try a cleaner scan with darker walls.")
    return lines, bw, max(half, 2.0), True



def mask_to_segments(mask: np.ndarray, half: float) -> list[tuple[float, float, float, float, float]]:
    """Wall mask -> (x1, y1, x2, y2, thickness) segments in pixels."""
    run = max(int(half * 5), 12)
    horiz = cv2.morphologyEx(mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (run, 1)))
    vert = cv2.morphologyEx(mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, run)))
    segs: list[tuple[float, float, float, float, float]] = []
    for m, horizontal in ((horiz, True), (vert, False)):
        n, _, stats, _ = cv2.connectedComponentsWithStats(m, connectivity=4)
        for x, y, w, h, area in stats[1:]:
            if horizontal and w > h:
                th = area / w  # runs span the outer edges; square wall caps add th/2 back at each end
                segs.append((x + th / 2, y + h / 2, x + w - th / 2, y + h / 2, th))
            elif not horizontal and h > w:
                th = area / h
                segs.append((x + w / 2, y + th / 2, x + w / 2, y + h - th / 2, th))
    # Whatever is left (diagonal or curved walls): fit a rotated rectangle to each blob.
    covered = cv2.dilate(cv2.bitwise_or(horiz, vert), np.ones((3, 3), np.uint8))
    rest = cv2.bitwise_and(mask, cv2.bitwise_not(covered))
    n, labels, stats, _ = cv2.connectedComponentsWithStats(rest, connectivity=8)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] < (2 * half) ** 2 * 4:
            continue
        pts = np.column_stack(np.nonzero(labels == i)[::-1]).astype(np.float32)
        (cx, cy), (rw, rh), ang = cv2.minAreaRect(pts)
        length, th = max(rw, rh), min(rw, rh)
        if length < run or th > half * 4:
            continue
        a = math.radians(ang if rw >= rh else ang + 90)
        dx, dy = math.cos(a) * length / 2, math.sin(a) * length / 2
        segs.append((cx - dx, cy - dy, cx + dx, cy + dy, max(th, 1.0)))
    return segs


def _source_png(gray: np.ndarray) -> tuple[bytes, float]:
    h, w = gray.shape[:2]
    k = min(1.0, SOURCE_MAX_DIM / max(h, w))
    small = cv2.resize(gray, (int(w * k), int(h * k)), interpolation=cv2.INTER_AREA) if k < 1 else gray
    ok, buf = cv2.imencode(".png", small)
    return buf.tobytes(), k


def parse_raster(data: bytes, ext: str, *, reference_width_m: float | None, wall_thickness_m: float) -> Detection:
    gray = load_raster(data, ext)
    mask, ink, half, fallback = detect_wall_mask(gray)
    segs_px = mask_to_segments(mask, half)
    if not segs_px:
        raise PlanError("No walls could be detected in the drawing.")

    xs = [v for s in segs_px for v in (s[0], s[2])]
    ys = [v for s in segs_px for v in (s[1], s[3])]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    width_px = max(maxx - minx + float(np.median([s[4] for s in segs_px])), 1.0)  # outside width
    warnings: list[str] = []
    if reference_width_m:
        mpp, method = reference_width_m / width_px, "reference_width"
    elif not fallback:
        mpp, method = wall_thickness_m / (2 * half), "wall_thickness"
    else:
        mpp, method = 12.0 / width_px, "default_width"
    if not reference_width_m and not (3.0 <= width_px * mpp <= 200.0):
        mpp, method = 15.0 / width_px, "default_width"
    if method != "reference_width":
        warnings.append("Scale was estimated. Enter the real building width and re-detect for accurate dimensions.")
    if fallback:
        warnings.append("Walls looked like thin outlines, so wall thickness is approximate.")

    cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
    to_m = lambda x, y: ((x - cx) * mpp, (y - cy) * mpp)  # noqa: E731
    segs_m = []
    for x1, y1, x2, y2, th in segs_px:
        a, b = to_m(x1, y1), to_m(x2, y2)
        thickness = wall_thickness_m * 0.75 if fallback else min(max(th * mpp, 0.08), 0.6)
        segs_m.append((*a, *b, thickness))
    walls, gaps = merge_collinear(segs_m)

    openings = []
    for wall, t, width in gaps:
        # Windows are usually drawn as thin lines across the gap; doors leave it empty.
        gx, gy = wall.point_at(t)
        px, py = gx / mpp + cx, gy / mpp + cy
        r = max(2, int(min(width / mpp, wall.thickness / mpp) / 2))
        patch = ink[max(0, int(py) - r): int(py) + r + 1, max(0, int(px) - r): int(px) + r + 1]
        ink_ratio = float(patch.mean() / 255) if patch.size else 0.0
        kind = "window" if ink_ratio > 0.12 else "door"
        openings.append(Opening(wall_id=wall.id, t=min(max(t, 0.0), 1.0), width=min(max(width, 0.3), 5.0), kind=kind))

    png, k = _source_png(gray)
    image = SourceImage(width_px=int(gray.shape[1] * k), height_px=int(gray.shape[0] * k), mpp=mpp / k, cx=cx * k, cy=cy * k)
    plan = PlanDoc(walls=walls, openings=openings, image=image, scale_method=method, detection="cv", warnings=warnings)
    weak = fallback or len(walls) < 4
    return Detection(plan, png, weak)


# ------------------------------------------------------------------------------------------------ dxf

_DXF_UNITS = {1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1.0}
_SKIP_LAYERS = ("DIM", "TEXT", "ANNO", "HATCH", "FURN", "GRID", "TITLE", "BORDER", "DEFPOINTS")


def _trim_ends(seg: tuple[float, float, float, float, float]) -> tuple[float, float, float, float, float]:
    """Pull a centre line in by half a thickness at each end; the square wall caps add it back.

    This keeps drawn gaps (door openings) at their true clear width."""
    x1, y1, x2, y2, th = seg
    L = math.hypot(x2 - x1, y2 - y1)
    if L <= th * 1.5:
        return seg
    k = th / 2 / L
    dx, dy = (x2 - x1) * k, (y2 - y1) * k
    return (x1 + dx, y1 + dy, x2 - dx, y2 - dy, th)


def _pair_double_lines(segs, max_gap: float = 0.45):
    """CAD walls are often two parallel lines. Pair them into one centre line with real thickness."""
    used, out = set(), []
    for i, (ax1, ay1, ax2, ay2) in enumerate(segs):
        if i in used:
            continue
        la = math.hypot(ax2 - ax1, ay2 - ay1)
        ux, uy = (ax2 - ax1) / la, (ay2 - ay1) / la
        best = None
        for j in range(i + 1, len(segs)):
            if j in used:
                continue
            bx1, by1, bx2, by2 = segs[j]
            lb = math.hypot(bx2 - bx1, by2 - by1)
            if abs((bx2 - bx1) / lb * uy - (by2 - by1) / lb * ux) > 0.03:
                continue  # not parallel
            d = abs((bx1 - ax1) * -uy + (by1 - ay1) * ux)
            if not 0.04 <= d <= max_gap:
                continue
            p = sorted(((bx1 - ax1) * ux + (by1 - ay1) * uy, (bx2 - ax1) * ux + (by2 - ay1) * uy))
            overlap = min(la, p[1]) - max(0.0, p[0])
            if overlap > 0.6 * min(la, lb) and (best is None or d < best[1]):
                best = (j, d, p)
        if best is None:
            out.append((ax1, ay1, ax2, ay2, None))
            continue
        j, d, p = best
        used.add(j)
        bx1, by1 = segs[j][0], segs[j][1]
        side = 1 if (bx1 - ax1) * -uy + (by1 - ay1) * ux > 0 else -1
        ox, oy = -uy * side * d / 2, ux * side * d / 2
        a0, a1 = max(0.0, p[0]), min(la, p[1])
        out.append((ax1 + ux * a0 + ox, ay1 + uy * a0 + oy, ax1 + ux * a1 + ox, ay1 + uy * a1 + oy, d))
    return out


def parse_dxf(data: bytes, *, reference_width_m: float | None, wall_thickness_m: float) -> Detection:
    import ezdxf
    from ezdxf import recover

    fd, path = tempfile.mkstemp(suffix=".dxf")
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
        try:
            doc, _auditor = recover.readfile(path)
        except (OSError, ezdxf.DXFStructureError) as exc:
            raise PlanError("This DXF file could not be read. Please export it again as ASCII DXF.") from exc
    finally:
        os.unlink(path)

    entities = list(doc.modelspace().query("LINE LWPOLYLINE POLYLINE"))
    wall_layers = [e for e in entities if "WALL" in e.dxf.layer.upper()]
    entities = wall_layers or [e for e in entities if not any(s in e.dxf.layer.upper() for s in _SKIP_LAYERS)]

    raw: list[tuple[float, float, float, float]] = []
    for e in entities:
        if e.dxftype() == "LINE":
            raw.append((e.dxf.start.x, e.dxf.start.y, e.dxf.end.x, e.dxf.end.y))
            continue
        if e.dxftype() == "LWPOLYLINE":
            pts, closed = [(p[0], p[1]) for p in e.get_points("xy")], e.closed
        else:
            pts, closed = [(v.dxf.location.x, v.dxf.location.y) for v in e.vertices], e.is_closed
        if closed and len(pts) > 2:
            pts.append(pts[0])
        raw += [(a[0], a[1], b[0], b[1]) for a, b in zip(pts, pts[1:])]
    raw = [s for s in raw if (s[0], s[1]) != (s[2], s[3])]
    if not raw:
        raise PlanError("No line work was found in the DXF model space.")

    xs = [v for s in raw for v in (s[0], s[2])]
    ys = [v for s in raw for v in (s[1], s[3])]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    span = max(maxx - minx, maxy - miny)
    unit = _DXF_UNITS.get(int(doc.header.get("$INSUNITS", 0)))
    if unit is None:
        unit = 0.001 if span > 2000 else 0.01 if span > 200 else 1.0
    method = "dxf_units"
    if reference_width_m:
        unit, method = reference_width_m / (maxx - minx), "reference_width"
    cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
    # DXF y points up; flip to the page convention used everywhere else.
    segs = [((x1 - cx) * unit, -(y1 - cy) * unit, (x2 - cx) * unit, -(y2 - cy) * unit) for x1, y1, x2, y2 in raw]
    paired = _pair_double_lines(segs)
    segs_m = [(x1, y1, x2, y2, min(max(d or wall_thickness_m * 0.6, 0.08), 0.6)) for x1, y1, x2, y2, d in paired]
    walls, gaps = merge_collinear([_trim_ends(sg) for sg in segs_m])
    openings = [Opening(wall_id=w.id, t=min(max(t, 0.0), 1.0), width=min(max(g, 0.3), 5.0)) for w, t, g in gaps]

    # A line drawing of the DXF, so the editor has something to trace over.
    w_m, h_m = (maxx - minx) * unit, (maxy - miny) * unit
    mpp = max(w_m, h_m) / (SOURCE_MAX_DIM - 100)
    W, H = int(w_m / mpp) + 100, int(h_m / mpp) + 100
    img = np.full((H, W), 255, np.uint8)
    for x1, y1, x2, y2 in segs:
        cv2.line(img, (int(x1 / mpp + W / 2), int(y1 / mpp + H / 2)), (int(x2 / mpp + W / 2), int(y2 / mpp + H / 2)), 0, 2, cv2.LINE_AA)
    png = cv2.imencode(".png", img)[1].tobytes()
    image = SourceImage(width_px=W, height_px=H, mpp=mpp, cx=W / 2, cy=H / 2)
    plan = PlanDoc(walls=walls, openings=openings, image=image, scale_method=method, detection="dxf")
    return Detection(plan, png, weak=len(walls) < 3)


def parse_plan(data: bytes, ext: str, *, reference_width_m: float | None, wall_thickness_m: float) -> Detection:
    if ext == ".dxf":
        return parse_dxf(data, reference_width_m=reference_width_m, wall_thickness_m=wall_thickness_m)
    return parse_raster(data, ext, reference_width_m=reference_width_m, wall_thickness_m=wall_thickness_m)


__all__ = ["Detection", "PlanError", "load_raster", "parse_plan"]
