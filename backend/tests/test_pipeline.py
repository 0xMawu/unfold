import io

import cv2
import numpy as np
import pytest
import trimesh

from app.services import ai_parser
from app.services.geometry import PlanError, build_geometry
from app.services.model_builder import build_scene, export_glb
from app.services.plan_model import PlanDoc, Wall, merge_collinear
from app.services.plan_parser import parse_plan
from tests.fixtures import synthetic_plan_dxf, synthetic_plan_png


def build(plan, h=2.8):
    return build_scene(build_geometry(plan), h)


def test_raster_plan_detects_walls_rooms_doors_and_windows():
    det = parse_plan(synthetic_plan_png(), ".png", reference_width_m=10.0, wall_thickness_m=0.2)
    kinds = sorted(o.kind for o in det.plan.openings)
    assert kinds == ["door", "door", "door", "window"]
    scene, stats = build(det.plan)
    assert stats["room_count"] == 3
    assert abs(stats["width_m"] - 10.0) < 0.05
    mesh = trimesh.load(io.BytesIO(export_glb(scene)), file_type="glb")
    lo, hi = mesh.bounds
    assert abs(lo[1] + 0.05) < 1e-3 and abs(hi[1] - 2.8) < 1e-3  # Y-up, floor at 0
    assert {"walls", "floor", "lintels", "sills", "glass"} <= set(scene.geometry)
    assert det.source_png[:4] == b"\x89PNG" and det.plan.image is not None


def test_scale_is_estimated_from_wall_thickness():
    det = parse_plan(synthetic_plan_png(), ".png", reference_width_m=None, wall_thickness_m=0.2)
    _, stats = build(det.plan)
    assert 8.5 < stats["width_m"] < 11.5
    assert det.plan.warnings


def test_dxf_plan():
    det = parse_plan(synthetic_plan_dxf(), ".dxf", reference_width_m=None, wall_thickness_m=0.2)
    _, stats = build(det.plan, 3.0)
    assert stats["room_count"] == 2
    assert 7.9 < stats["width_m"] < 8.3


def test_blank_image_is_rejected_with_friendly_error():
    ok, buf = cv2.imencode(".png", np.full((500, 500), 255, np.uint8))
    with pytest.raises(PlanError):
        parse_plan(buf.tobytes(), ".png", reference_width_m=None, wall_thickness_m=0.2)


def test_merge_collinear_turns_gaps_into_openings():
    walls, gaps = merge_collinear([(0, 0, 2, 0, 0.2), (3.1, 0, 5, 0, 0.2), (8, 0, 9, 0, 0.2)])
    assert len(walls) == 2  # the 3 m gap is too wide for a door
    assert len(gaps) == 1 and abs(gaps[0][2] - 0.9) < 1e-6


def test_edited_plan_builds():
    plan = PlanDoc(walls=[
        Wall(x1=0, y1=0, x2=4, y2=0, thickness=0.2), Wall(x1=4, y1=0, x2=4, y2=3, thickness=0.2),
        Wall(x1=4, y1=3, x2=0, y2=3, thickness=0.2), Wall(x1=0, y1=3, x2=0, y2=0, thickness=0.2),
    ])
    _, stats = build(plan)
    assert stats["room_count"] == 1 and 10 < stats["floor_area_m2"] < 14


def test_ai_parser_maps_claude_output_onto_plan(monkeypatch):
    monkeypatch.setattr(ai_parser, "ai_available", lambda: True)
    W = ai_parser.AIWall
    fake = ai_parser.AIPlan(
        walls=[W(x1=100, y1=100, x2=900, y2=100, thickness=20), W(x1=900, y1=100, x2=900, y2=700, thickness=20),
               W(x1=900, y1=700, x2=100, y2=700, thickness=20), W(x1=100, y1=700, x2=100, y2=100, thickness=20),
               W(x1=500, y1=100, x2=500, y2=700, thickness=20)],
        openings=[ai_parser.AIOpening(x=500, y=400, width=90, kind="door"),
                  ai_parser.AIOpening(x=300, y=100, width=120, kind="window")],
        overall_width_m=10.0,
    )
    monkeypatch.setattr(ai_parser, "_ask_claude", lambda png, w, h: fake)
    png = cv2.imencode(".png", np.full((800, 1000), 255, np.uint8))[1].tobytes()
    plan = ai_parser.parse_with_ai(png, reference_width_m=None, wall_thickness_m=0.2)
    assert plan.detection == "ai" and plan.scale_method == "ai_dimensions"
    assert sorted(o.kind for o in plan.openings) == ["door", "window"]
    _, stats = build(plan)
    assert stats["room_count"] == 2 and abs(stats["width_m"] - 10.0) < 0.1
