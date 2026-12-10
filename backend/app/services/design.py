"""Interior design for a project: per-room colours and floor finishes, plus furniture.

The design is applied in the viewer on top of the generated model (room floors and wall paint are separate
meshes), so changing it never needs a rebuild. Rooms are referenced by an anchor point (x, z) inside the room,
not by index, so a style stays with its room when the plan is corrected and the model regenerated.
"""
from __future__ import annotations

import json
import logging
import re
import uuid
from typing import Literal

from pydantic import BaseModel, Field, field_validator
from shapely.geometry import Polygon
from shapely import affinity

from app.core.config import get_settings
from app.core.errors import AppError

log = logging.getLogger(__name__)

HEX = re.compile(r"^#[0-9a-fA-F]{6}$")

FloorFinish = Literal[
    "oak", "walnut", "light_wood", "tile_white", "tile_grey", "marble", "terrazzo", "concrete", "carpet_beige", "carpet_grey",
]

# id: (label, width, depth, height, rooms it usually goes in). Sizes in metres; must match the viewer's catalog.
FURNITURE: dict[str, tuple[str, float, float, float, str]] = {
    "bed_double": ("Double bed", 1.6, 2.1, 0.55, "bedroom"),
    "bed_single": ("Single bed", 0.95, 2.0, 0.55, "bedroom"),
    "nightstand": ("Nightstand", 0.5, 0.4, 0.55, "bedroom"),
    "wardrobe": ("Wardrobe", 1.2, 0.6, 2.1, "bedroom"),
    "dresser": ("Dresser", 1.0, 0.5, 0.85, "bedroom"),
    "desk": ("Desk", 1.2, 0.6, 0.75, "bedroom, study"),
    "office_chair": ("Desk chair", 0.6, 0.6, 1.0, "bedroom, study"),
    "sofa": ("Sofa", 2.1, 0.9, 0.85, "living room"),
    "armchair": ("Armchair", 0.85, 0.85, 0.85, "living room"),
    "coffee_table": ("Coffee table", 1.1, 0.6, 0.42, "living room"),
    "tv_unit": ("TV unit", 1.6, 0.45, 1.1, "living room"),
    "bookshelf": ("Bookshelf", 0.9, 0.35, 1.9, "living room, study"),
    "dining_table": ("Dining table", 1.6, 0.9, 0.75, "dining room, kitchen"),
    "dining_chair": ("Dining chair", 0.45, 0.5, 0.9, "dining room, kitchen"),
    "kitchen_counter": ("Kitchen counter", 2.4, 0.6, 0.9, "kitchen"),
    "kitchen_island": ("Kitchen island", 1.8, 0.9, 0.9, "kitchen"),
    "fridge": ("Fridge", 0.75, 0.7, 1.85, "kitchen"),
    "stove": ("Stove", 0.6, 0.6, 0.9, "kitchen"),
    "toilet": ("Toilet", 0.4, 0.7, 0.8, "bathroom"),
    "bathtub": ("Bathtub", 1.7, 0.75, 0.55, "bathroom"),
    "shower": ("Shower", 0.9, 0.9, 2.0, "bathroom"),
    "vanity": ("Basin vanity", 0.8, 0.45, 0.85, "bathroom"),
    "rug": ("Rug", 2.0, 1.4, 0.01, "living room, bedroom"),
    "plant": ("Plant", 0.45, 0.45, 1.2, "any"),
    "floor_lamp": ("Floor lamp", 0.4, 0.4, 1.6, "living room, bedroom"),
}


def _hex(v: str | None) -> str | None:
    if v is None or v == "":
        return None
    if not HEX.match(v):
        raise ValueError("Colours must look like #a1b2c3")
    return v.lower()


class RoomStyle(BaseModel):
    x: float = Field(ge=-1000, le=1000)
    z: float = Field(ge=-1000, le=1000)
    name: str | None = Field(default=None, max_length=40)
    wall_color: str | None = None
    floor: FloorFinish | None = None

    @field_validator("wall_color")
    @classmethod
    def _colour(cls, v: str | None) -> str | None:
        return _hex(v)


class FurnitureItem(BaseModel):
    id: str = Field(default_factory=lambda: uuid.uuid4().hex[:10], min_length=1, max_length=40)
    type: str
    x: float = Field(ge=-1000, le=1000)
    z: float = Field(ge=-1000, le=1000)
    rotation: float = Field(default=0, ge=-360, le=360, description="Degrees, clockwise seen from above")
    color: str | None = None

    @field_validator("color")
    @classmethod
    def _colour(cls, v: str | None) -> str | None:
        return _hex(v)

    @field_validator("type")
    @classmethod
    def _known(cls, v: str) -> str:
        if v not in FURNITURE:
            raise ValueError(f"Unknown furniture type '{v}'")
        return v


class Design(BaseModel):
    exterior_color: str | None = None
    default_wall_color: str | None = None
    default_floor: FloorFinish | None = None
    rooms: list[RoomStyle] = Field(default_factory=list, max_length=300)
    furniture: list[FurnitureItem] = Field(default_factory=list, max_length=600)
    style_prompt: str | None = Field(default=None, max_length=600)
    roof_style: Literal["auto", "hip", "gable", "hidden", "flat"] = "auto"  # auto: the type detected from the outline
    roof_color: str | None = None

    @field_validator("exterior_color", "default_wall_color", "roof_color")
    @classmethod
    def _colour(cls, v: str | None) -> str | None:
        return _hex(v)


# --------------------------------------------------------------------------------------------- AI designer

AI_PROMPT = """You are an interior designer furnishing a house for a 3D walkthrough.

Coordinates are in metres, seen from above: x grows to the right, z grows downward on the page.
Rooms (index, area, outline polygon):
{rooms}

Doorways (centre point; keep at least 0.9 m clear in front of each, and don't put furniture across them):
{doors}

Windows (centre point; tall furniture like wardrobes and bookshelves should not stand in front of them):
{windows}

Furniture you can use (type: width x depth x height in metres, usual rooms):
{catalog}

The client's brief: "{brief}"

Do this:
1. Decide what each room is (living room, bedroom, kitchen, bathroom, ...) from its size, shape and position,
   and give it a short name ("Bedroom 1", "Kitchen", ...). Small rooms under about 6 m² near bedrooms are usually
   bathrooms; the room with the front door is usually the living room or hall.
2. Pick a wall colour (hex) and floor finish for each room, plus an exterior wall colour, that fit the brief.
   Keep colours tasteful and coherent across the house.
3. Furnish every room sensibly. Give each item's centre (x, z) and rotation in degrees (0 = the item's back faces
   -z, i.e. toward the top of the plan; 90 = back faces +x; 180 = back faces +z; 270 = back faces -x).
   Put beds, sofas, wardrobes, counters and desks with their back against a wall. Every item must sit fully inside
   its room, must not overlap other items (rugs may go under tables and sofas), and must not block doorways."""


class AIRoom(BaseModel):
    index: int
    name: str
    wall_color: str = Field(description="#rrggbb")
    floor: FloorFinish


class AIItem(BaseModel):
    type: str
    room_index: int
    x: float
    z: float
    rotation: float


class AIDesign(BaseModel):
    exterior_color: str = Field(description="#rrggbb")
    rooms: list[AIRoom]
    furniture: list[AIItem]


def _ask_claude_design(prompt: str) -> AIDesign:
    import anthropic

    s = get_settings()
    try:
        client = anthropic.Anthropic(api_key=s.anthropic_api_key, max_retries=2, timeout=300)
        response = client.beta.messages.parse(
            model=s.anthropic_model,
            max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={"effort": "medium"},
            output_format=AIDesign,
            messages=[{"role": "user", "content": prompt}],
        )
    except anthropic.AuthenticationError as exc:
        raise AppError(502, "ai_error", "AI design isn't set up correctly: the Anthropic API key was rejected.") from exc
    except anthropic.RateLimitError as exc:
        raise AppError(429, "ai_busy", "The AI designer is busy right now. Please try again in a minute.") from exc
    except anthropic.APIConnectionError as exc:
        raise AppError(502, "ai_error", "Couldn't reach the AI service. Check the server's internet connection.") from exc
    except anthropic.APIStatusError as exc:
        log.warning("Claude API error %s: %s", exc.status_code, exc.message)
        raise AppError(502, "ai_error", "The AI service returned an error. Please try again later.") from exc
    if response.stop_reason == "refusal":
        raise AppError(422, "ai_refused", "The AI declined this design brief. Try wording it differently.")
    if response.stop_reason == "max_tokens" or response.parsed_output is None:
        raise AppError(502, "ai_error", "The AI couldn't finish the design. Try again, or a shorter brief.")
    return response.parsed_output


def _footprint(item_type: str, x: float, z: float, rotation: float) -> Polygon:
    _, w, d, _, _ = FURNITURE[item_type]
    box = Polygon([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)])
    return affinity.translate(affinity.rotate(box, rotation, origin=(0, 0)), x, z)


def design_with_ai(stats: dict, plan: dict | None, brief: str) -> Design:
    rooms = stats.get("rooms") or []
    if not rooms or not rooms[0].get("polygon"):
        raise AppError(409, "regenerate_first", "Regenerate this model first so the AI designer can see its rooms.")
    windows = []
    if plan:
        walls = {w["id"]: w for w in plan.get("walls", [])}
        for o in plan.get("openings", []):
            w = walls.get(o["wall_id"])
            if w and o["kind"] == "window":
                windows.append([round(w["x1"] + (w["x2"] - w["x1"]) * o["t"], 2), round(w["y1"] + (w["y2"] - w["y1"]) * o["t"], 2)])
    prompt = AI_PROMPT.format(
        rooms="\n".join(f"- room {r['index']}: {r['area_m2']} m², outline {json.dumps(r['polygon'])}" for r in rooms),
        doors="\n".join(f"- ({d['x']}, {d['z']}){' front door' if d.get('exterior') else ''}" for d in stats.get("doors", [])) or "- none",
        windows="\n".join(f"- ({x}, {z})" for x, z in windows) or "- none",
        catalog="\n".join(f"- {k}: {v[1]} x {v[2]} x {v[3]} ({v[4]})" for k, v in FURNITURE.items()),
        brief=brief.replace('"', "'"),
    )
    ai = _ask_claude_design(prompt)

    polys = {r["index"]: Polygon(r["polygon"]) for r in rooms}
    reps = {r["index"]: (r["x"], r["z"]) for r in rooms}
    styles = []
    for r in ai.rooms:
        if r.index in reps:
            styles.append(RoomStyle(x=reps[r.index][0], z=reps[r.index][1], name=r.name[:40],
                                    wall_color=r.wall_color if HEX.match(r.wall_color) else None, floor=r.floor))
    furniture: list[FurnitureItem] = []
    placed: list[tuple[str, Polygon]] = []
    for it in ai.furniture:
        room = polys.get(it.room_index)
        if it.type not in FURNITURE or room is None:
            continue
        fp = _footprint(it.type, it.x, it.z, it.rotation)
        if not room.buffer(0.05).contains(fp):
            continue  # outside its room or through a wall
        if it.type != "rug" and any(t != "rug" and fp.intersection(q).area > 0.02 for t, q in placed):
            continue
        placed.append((it.type, fp))
        furniture.append(FurnitureItem(type=it.type, x=round(it.x, 3), z=round(it.z, 3), rotation=round(it.rotation % 360, 1)))
    return Design(
        exterior_color=ai.exterior_color if HEX.match(ai.exterior_color) else None,
        rooms=styles,
        furniture=furniture,
        style_prompt=brief,
    )
