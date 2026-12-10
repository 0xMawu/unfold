"""AI fallback detector: send the drawing to Claude (vision) and get walls, doors and windows back as JSON.

Used when the OpenCV pass looks weak (few walls, thin outlines), or when the architect asks for it.
Needs ANTHROPIC_API_KEY; without it the feature reports itself unavailable.
"""
from __future__ import annotations

import base64
import logging
import statistics
from typing import Literal

import cv2
import numpy as np
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.services.geometry import PlanError
from app.services.plan_model import PlanDoc, SourceImage, attach_opening, merge_collinear

log = logging.getLogger(__name__)

SEND_MAX_DIM = 1568  # larger images are downscaled by the API anyway

PROMPT = """You are reading an architectural floor plan image that is {w} px wide and {h} px tall.
Pixel coordinates: x from 0 (left) to {w} (right), y from 0 (top) to {h} (bottom).

Extract the building's walls and openings for a 3D model:
- walls: every wall as a straight centre-line segment (x1, y1, x2, y2) with its drawn thickness in px.
  Split curved walls into short straight pieces. Run walls straight through door and window openings
  (an opening sits on a wall, it does not split it). Ignore furniture, fixtures, text, dimension lines,
  hatching, grid lines, door swing arcs, stairs and the drawing border.
- openings: each door and window as its centre point (x, y) in px, its width in px along the wall, and kind.
  A door usually has a swing arc or an empty gap; a window is usually drawn as thin parallel lines within the wall.
- overall_width_m: if dimension text lets you read the building's overall outside width in metres, give it;
  otherwise null. Do not guess.

Be precise: walls that meet at a corner should share an end point."""


class AIWall(BaseModel):
    x1: float
    y1: float
    x2: float
    y2: float
    thickness: float = Field(description="Drawn wall thickness in pixels")


class AIOpening(BaseModel):
    x: float
    y: float
    width: float = Field(description="Opening width in pixels, along the wall")
    kind: Literal["door", "window"]


class AIPlan(BaseModel):
    walls: list[AIWall]
    openings: list[AIOpening]
    overall_width_m: float | None = Field(description="Overall outside width read from dimensions, or null")


def ai_available() -> bool:
    return bool(get_settings().anthropic_api_key)


def _client():
    import anthropic

    return anthropic.Anthropic(api_key=get_settings().anthropic_api_key, max_retries=2, timeout=300)


def _ask_claude(png: bytes, w: int, h: int) -> AIPlan:
    import anthropic

    s = get_settings()
    try:
        response = _client().beta.messages.parse(
            model=s.anthropic_model,
            max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={"effort": "high"},
            output_format=AIPlan,
            messages=[{
                "role": "user",
                "content": [
                    {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": base64.standard_b64encode(png).decode()}},
                    {"type": "text", "text": PROMPT.format(w=w, h=h)},
                ],
            }],
        )
    except anthropic.AuthenticationError as exc:
        raise PlanError("AI detection isn't set up correctly: the Anthropic API key was rejected.") from exc
    except anthropic.RateLimitError as exc:
        raise PlanError("AI detection is busy right now. Please try again in a minute.") from exc
    except anthropic.APIConnectionError as exc:
        raise PlanError("Couldn't reach the AI service. Check the server's internet connection.") from exc
    except anthropic.APIStatusError as exc:
        log.warning("Claude API error %s: %s", exc.status_code, exc.message)
        raise PlanError("The AI service returned an error. Please try again later.") from exc

    if response.stop_reason == "refusal":
        raise PlanError("The AI declined to read this drawing.")
    if response.stop_reason == "max_tokens" or response.parsed_output is None:
        raise PlanError("The AI couldn't produce a complete plan for this drawing.")
    return response.parsed_output


def parse_with_ai(source_png: bytes, *, reference_width_m: float | None, wall_thickness_m: float) -> PlanDoc:
    """source_png is the same image the editor shows, so the result lines up with it."""
    if not ai_available():
        raise PlanError("AI detection isn't configured on this server (ANTHROPIC_API_KEY is not set).")
    gray = cv2.imdecode(np.frombuffer(source_png, np.uint8), cv2.IMREAD_GRAYSCALE)
    H, W = gray.shape[:2]
    k = min(1.0, SEND_MAX_DIM / max(H, W))
    send = cv2.resize(gray, (int(W * k), int(H * k)), interpolation=cv2.INTER_AREA) if k < 1 else gray
    sh, sw = send.shape[:2]
    ai = _ask_claude(cv2.imencode(".png", send)[1].tobytes(), sw, sh)

    walls_px = [w for w in ai.walls if (w.x1, w.y1) != (w.x2, w.y2)]
    if len(walls_px) < 3:
        raise PlanError("The AI couldn't find enough walls in this drawing.")
    xs = [v for w in walls_px for v in (w.x1, w.x2)]
    ys = [v for w in walls_px for v in (w.y1, w.y2)]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    width_px = max(maxx - minx, 1.0)
    thick_px = statistics.median(max(w.thickness, 1.0) for w in walls_px)
    width_px += thick_px  # centre lines -> outside width

    warnings: list[str] = []
    if reference_width_m:
        mpp, method = reference_width_m / width_px, "reference_width"
    elif ai.overall_width_m and 3 <= ai.overall_width_m <= 200:
        mpp, method = ai.overall_width_m / width_px, "ai_dimensions"
        warnings.append(f"Scale was read from the drawing's dimensions ({ai.overall_width_m:g} m wide). Check it.")
    else:
        mpp, method = wall_thickness_m / thick_px, "wall_thickness"
        if not 3 <= width_px * mpp <= 200:
            mpp = 15.0 / width_px
        warnings.append("Scale was estimated. Enter the real building width and re-detect for accurate dimensions.")

    cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
    segs = [
        ((w.x1 - cx) * mpp, (w.y1 - cy) * mpp, (w.x2 - cx) * mpp, (w.y2 - cy) * mpp, min(max(w.thickness * mpp, 0.08), 0.6))
        for w in walls_px
    ]
    walls, gaps = merge_collinear(segs)
    openings = []
    for o in ai.openings:
        op = attach_opening(walls, (o.x - cx) * mpp, (o.y - cy) * mpp, o.width * mpp, o.kind)
        if op:
            openings.append(op)
    # Gaps the AI left between wall pieces become doors, unless an AI opening already covers them.
    from app.services.plan_model import Opening

    for w, t, g in gaps:
        if not any(op.wall_id == w.id and abs(op.t - t) * w.length < g for op in openings):
            openings.append(Opening(wall_id=w.id, t=min(max(t, 0.0), 1.0), width=min(max(g, 0.3), 5.0)))

    # Map back onto the full-size source image the editor displays.
    image = SourceImage(width_px=W, height_px=H, mpp=mpp * k, cx=cx / k, cy=cy / k)
    return PlanDoc(walls=walls, openings=openings, image=image, scale_method=method, detection="ai", warnings=warnings)
