"""Stage 4 of the pipeline: extrude the plan geometry into a 3D scene and export binary glTF (GLB).

Output is Y-up, metres, floor at y=0, which is what Three.js expects. Mesh names matter to the viewer:
walls / sills / glass block walking; lintels sit above head height; floor is walkable.
floor_<i> and paint_<i> are room i's floor and the thin paint layer on its walls, so the viewer can
restyle each room (colours, floor finish) without rebuilding the model.
"""
from __future__ import annotations

import numpy as np
import trimesh
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

from app.services.geometry import Geometry, polygons

DOOR_HEAD_M = 2.3
WINDOW_HEAD_M = 2.1
SILL_M = 0.9
FLOOR_THICKNESS_M = 0.05
GLASS_THICKNESS_M = 0.02
PAINT_M = 0.006  # room paint layer, sits just inside the room on its walls

# Plan coords are (x, y-down-the-page, up). Three.js wants (x, up, z-toward-viewer) -> swap y and z.
_TO_Y_UP = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], dtype=float)


def _material(name: str, rgba: tuple[int, int, int, int], roughness: float = 0.9, metallic: float = 0.0):
    return trimesh.visual.material.PBRMaterial(
        name=name, baseColorFactor=list(rgba), metallicFactor=metallic, roughnessFactor=roughness,
        alphaMode="BLEND" if rgba[3] < 255 else "OPAQUE", doubleSided=rgba[3] < 255,
    )


PLASTER = _material("plaster", (236, 232, 224, 255))
OAK = _material("oak", (176, 134, 94, 255), 0.7)
GLASS = _material("glass", (170, 210, 235, 90), 0.05, 0.1)
FRAME = _material("frame", (120, 96, 72, 255), 0.6)


def _extrude(polys: list[Polygon], z0: float, z1: float) -> trimesh.Trimesh | None:
    parts = [trimesh.creation.extrude_polygon(p, height=z1 - z0) for p in polys if p.area > 1e-4]
    if not parts:
        return None
    mesh = trimesh.util.concatenate(parts)
    mesh.apply_translation([0, 0, z0])
    mesh.apply_transform(_TO_Y_UP)
    if mesh.volume < 0:  # keep outward-facing normals after the axis swap
        mesh.invert()
    return mesh


def _glass_pane(cut: Polygon, wall_line: LineString) -> Polygon:
    """A thin pane centred in the wall, spanning the opening."""
    mid = cut.intersection(wall_line)
    return mid.buffer(GLASS_THICKNESS_M / 2, cap_style=2) if not mid.is_empty else Polygon()


def build_scene(geo: Geometry, wall_height_m: float) -> tuple[trimesh.Scene, dict]:
    scene = trimesh.Scene()

    def add(name: str, mesh: trimesh.Trimesh | None, material) -> None:
        if mesh is not None:
            mesh.visual = trimesh.visual.TextureVisuals(material=material)
            scene.add_geometry(mesh, node_name=name, geom_name=name)

    walls = _extrude(polygons(geo.walls), 0.0, wall_height_m)
    if walls is None:
        raise ValueError("No wall geometry to extrude")
    add("walls", walls, PLASTER)
    rooms_union = unary_union(geo.rooms) if geo.rooms else Polygon()
    add("floor", _extrude(polygons(geo.footprint.difference(rooms_union)), -FLOOR_THICKNESS_M, 0.0), OAK)

    head = min(WINDOW_HEAD_M, wall_height_m - 0.1)  # top of windows
    door_head = max(head, min(DOOR_HEAD_M, wall_height_m - 0.15))
    door_cuts = unary_union([og.footprint.buffer(0.03) for og in geo.openings if og.kind == "door"])
    win_cuts_all = unary_union([og.footprint.buffer(0.03) for og in geo.openings if og.kind == "window"])
    for i, room in enumerate(geo.rooms):
        add(f"floor_{i}", _extrude([room], -FLOOR_THICKNESS_M, 0.0), OAK)
        ring = room.difference(room.buffer(-PAINT_M, join_style=2))
        add(f"paint_{i}", _concat([
            _extrude(polygons(ring.difference(door_cuts)), 0.0, min(SILL_M, head)),
            _extrude(polygons(ring.difference(unary_union([door_cuts, win_cuts_all]))), SILL_M, head),
            _extrude(polygons(ring.difference(door_cuts)), head, door_head) if door_head > head + 0.01 else None,
            _extrude(polygons(ring), door_head, wall_height_m) if wall_height_m > door_head + 0.01 else None,
        ]), PLASTER)

    doors = [og.footprint.intersection(geo.walls_full) for og in geo.openings if og.kind == "door"]
    windows = [og for og in geo.openings if og.kind == "window"]
    win_cuts = [og.footprint.intersection(geo.walls_full) for og in windows]
    add("lintels", _concat([
        _extrude([p for g in doors for p in polygons(g)], door_head, wall_height_m) if wall_height_m > door_head + 0.05 else None,
        _extrude([p for g in win_cuts for p in polygons(g)], head, wall_height_m) if wall_height_m > head + 0.05 else None,
    ]), PLASTER)
    if win_cuts:
        add("sills", _extrude([p for g in win_cuts for p in polygons(g)], 0.0, SILL_M), PLASTER)
        panes = []
        for og, cut in zip(windows, win_cuts):
            line = LineString([(og.wall.x1, og.wall.y1), (og.wall.x2, og.wall.y2)])
            panes += polygons(_glass_pane(cut, line))
        add("glass", _extrude(panes, SILL_M, head), GLASS)

    minx, miny, maxx, maxy = geo.footprint.union(geo.walls_full).bounds
    rooms = []
    for i, p in enumerate(geo.rooms):
        c = p.representative_point()
        outline = p.simplify(0.02).exterior.coords
        rooms.append({
            "index": i, "x": round(c.x, 3), "z": round(c.y, 3), "area_m2": round(p.area, 2),
            "polygon": [[round(x, 3), round(y, 3)] for x, y in outline],
        })
    door_list = _doors(geo)
    spawn = _spawn(geo, door_list, rooms)
    stats = {
        "width_m": round(maxx - minx, 2),
        "depth_m": round(maxy - miny, 2),
        "wall_height_m": wall_height_m,
        "floor_area_m2": round(geo.footprint.area, 1),
        "room_count": len(rooms),
        "opening_count": len(geo.openings),
        "door_count": len(doors),
        "window_count": len(windows),
        "rooms": rooms,
        "doors": door_list,
        "spawn": spawn,
        "bounds": {"min_x": round(minx, 3), "max_x": round(maxx, 3), "min_z": round(miny, 3), "max_z": round(maxy, 3)},
        "roof": roof_plan(geo.footprint),
        "warnings": geo.warnings,
        "triangles": int(sum(len(g.faces) for g in scene.geometry.values())),
    }
    return scene, stats


def _ring(poly: Polygon) -> list[list[float]]:
    return [[round(x, 3), round(y, 3)] for x, y in poly.exterior.coords[:-1]]


ROOF_OVERHANG_M = 0.3  # eaves stick out this far past an outside wall, never past open ground


def _largest(geom) -> Polygon | None:
    polys = [p for p in polygons(geom) if not p.is_empty]
    return max(polys, key=lambda p: p.area) if polys else None


def _roof_outline(footprint) -> Polygon | None:
    """The building's outline as the roof should follow it: the outer face of the walls, with
    drawing noise (wall-end stubs, slivers and notches under ~0.3 m) smoothed away."""
    main = _largest(footprint)
    if main is None:
        return None
    smooth = _largest(main.buffer(0.15, join_style=2).buffer(-0.3, join_style=2).buffer(0.15, join_style=2))
    out = smooth if smooth is not None and smooth.area > 0.9 * main.area else main
    return Polygon(out.exterior).simplify(0.03)


def _cover_rectangles(poly: Polygon, max_parts: int = 8, min_area: float = 1.5) -> list[tuple[float, float, float, float]]:
    """A few large axis-aligned rectangles, each lying wholly inside the outline, that together cover it
    (they may overlap). A pitched roof on each one, drawn together, makes the usual cross-gable /
    cross-hip roof, and nothing reaches out over ground that has no building under it."""
    xs = sorted({round(x, 3) for x, _ in poly.exterior.coords})
    zs = sorted({round(z, 3) for _, z in poly.exterior.coords})
    if len(xs) > 40 or len(zs) > 40:
        return []
    nx, nz = len(xs) - 1, len(zs) - 1
    grown = poly.buffer(0.01)
    inside = [[grown.contains(box(xs[i], zs[j], xs[i + 1], zs[j + 1])) for j in range(nz)] for i in range(nx)]
    area = [[(xs[i + 1] - xs[i]) * (zs[j + 1] - zs[j]) for j in range(nz)] for i in range(nx)]
    covered = [[False] * nz for _ in range(nx)]
    total = sum(area[i][j] for i in range(nx) for j in range(nz) if inside[i][j])
    parts = []
    while len(parts) < max_parts:
        best, best_gain = None, 0.0
        for i0 in range(nx):
            for j0 in range(nz):
                if not inside[i0][j0]:
                    continue
                jmax = nz
                for i1 in range(i0, nx):
                    if not inside[i1][j0]:
                        break
                    j1 = j0
                    while j1 + 1 < jmax and inside[i1][j1 + 1]:
                        j1 += 1
                    jmax = j1 + 1
                    for je in range(j0, jmax):
                        gain = sum(area[i][j] for i in range(i0, i1 + 1) for j in range(j0, je + 1) if not covered[i][j])
                        if gain > best_gain:
                            best_gain, best = gain, (i0, j0, i1, je)
        if best is None or best_gain < max(0.004 * total, 0.25):
            break
        i0, j0, i1, j1 = best
        rect = (xs[i0], zs[j0], xs[i1 + 1], zs[j1 + 1])
        if (rect[2] - rect[0]) * (rect[3] - rect[1]) < min_area:
            break
        for i in range(i0, i1 + 1):
            for j in range(j0, j1 + 1):
                covered[i][j] = True
        parts.append(rect)
    return parts


def _overhangs(rect: tuple[float, float, float, float], outline: Polygon) -> list[float]:
    """Eaves only on the sides of a rectangle that run along an outside wall: [min x, min z, max x, max z]."""
    x0, z0, x1, z1 = rect
    edge = outline.exterior.buffer(0.06)
    sides = [LineString([(x0, z0), (x0, z1)]), LineString([(x0, z0), (x1, z0)]),
             LineString([(x1, z0), (x1, z1)]), LineString([(x0, z1), (x1, z1)])]
    return [ROOF_OVERHANG_M if s.intersection(edge).length >= 0.95 * s.length else 0.0 for s in sides]


def roof_plan(footprint) -> dict | None:
    """What roof suits the building, and the shapes to build it from (the viewer draws the roof).

    hip     simple rectangles, and L / T / U shapes as a cross-hip over overlapping rectangles
    gable   long, narrow rectangles
    hidden  many-winged outlines: a low roof tucked behind a parapet wall
    flat    outlines with angled walls, which rectangles can't follow
    """
    outline = _roof_outline(footprint)
    if outline is None:
        return None
    parts = _cover_rectangles(outline)
    covered = unary_union([box(*p) for p in parts]) if parts else Polygon()
    share = covered.intersection(outline).area / max(outline.area, 1e-6)
    fill = [p for p in polygons(outline.difference(covered.buffer(0.005, join_style=2))) if p.area > 0.02] if parts else []
    x0, z0, x1, z1 = outline.bounds
    long_side, short_side = max(x1 - x0, z1 - z0), max(min(x1 - x0, z1 - z0), 1e-6)
    if not parts or share < 0.9:
        kind = "flat"
    elif len(parts) >= 4:
        kind = "hidden"
    elif len(parts) == 1:
        kind = "gable" if long_side / short_side >= 1.8 else "hip"
    else:
        kind = "hip"
    inner = _largest(outline.buffer(-0.2, join_style=2))
    return {
        "recommended": kind,
        # [min x, min z, max x, max z, then the eave overhang on each of those four sides]
        "parts": [[round(v, 3) for v in p] + _overhangs(p, outline) for p in parts],
        "fill": [_ring(p) for p in fill],
        "outline": _ring(outline),
        "inner": _ring(inner) if inner is not None else None,
    }


def _concat(meshes: list[trimesh.Trimesh | None]) -> trimesh.Trimesh | None:
    parts = [m for m in meshes if m is not None]
    return trimesh.util.concatenate(parts) if parts else None


def _doors(geo: Geometry) -> list[dict]:
    """Door centres with the direction across the wall, and whether they lead outside."""
    out = []
    for og in geo.openings:
        if og.kind != "door":
            continue
        c = og.footprint.centroid
        w = og.wall
        L = w.length or 1.0
        nx, ny = -(w.y2 - w.y1) / L, (w.x2 - w.x1) / L
        reach = w.thickness / 2 + 0.6
        a, b = Point(c.x + nx * reach, c.y + ny * reach), Point(c.x - nx * reach, c.y - ny * reach)
        a_in, b_in = geo.footprint.contains(a), geo.footprint.contains(b)
        if not a_in and b_in:  # make the normal point into the building
            nx, ny = -nx, -ny
        out.append({"x": round(c.x, 3), "z": round(c.y, 3), "nx": round(nx, 3), "nz": round(ny, 3),
                    "exterior": a_in != b_in})
    return out


def _spawn(geo: Geometry, doors: list[dict], rooms: list[dict]) -> dict:
    """Stand just inside the front door, looking into the house; otherwise in the biggest room."""
    front = [d for d in doors if d["exterior"]]
    if front:
        # the front door is usually the exterior door nearest the bottom of the drawing
        d = max(front, key=lambda d: d["z"])
        x, z = d["x"] + d["nx"] * 0.9, d["z"] + d["nz"] * 0.9
        return {"x": round(x, 3), "z": round(z, 3), "look_x": round(x + d["nx"], 3), "look_z": round(z + d["nz"], 3)}
    if rooms:
        return {"x": rooms[0]["x"], "z": rooms[0]["z"], "look_x": rooms[0]["x"], "look_z": rooms[0]["z"] - 1}
    return {"x": 0.0, "z": 0.0, "look_x": 0.0, "look_z": -1.0}


def export_glb(scene: trimesh.Scene) -> bytes:
    return scene.export(file_type="glb")
