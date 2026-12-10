from tests.conftest import ORIGINAL_SUBMIT, make_user
from tests.fixtures import synthetic_plan_png


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def upload(client, token, data=None, filename="plan.png", **form):
    return client.post(
        "/api/projects", headers=auth(token),
        files={"file": (filename, data if data is not None else synthetic_plan_png(), "image/png")},
        data={"name": "House", **form},
    )


def test_register_login_me_and_errors(client):
    r = client.post("/api/auth/register", json={"email": "Kofi@Example.com", "name": "Kofi", "password": "abc12345!"})
    assert r.status_code == 201 and r.cookies.get("arch3d_session")
    assert client.post("/api/auth/register", json={"email": "kofi@example.com", "name": "K", "password": "abc12345!"}).status_code == 409
    bad = client.post("/api/auth/login", json={"email": "kofi@example.com", "password": "wrong"})
    assert bad.status_code == 401 and bad.json()["error"]["code"] == "invalid_credentials"
    ok = client.post("/api/auth/login", json={"email": "KOFI@example.com", "password": "abc12345!"})
    assert ok.status_code == 200
    assert client.get("/api/auth/me").json()["email"] == "kofi@example.com"  # via cookie
    weak = client.post("/api/auth/register", json={"email": "x@example.com", "name": "X", "password": "password"})
    assert weak.status_code == 422 and weak.json()["error"]["code"] == "validation_error"


def test_requires_auth(client):
    client.cookies.clear()
    r = client.get("/api/projects")
    assert r.status_code == 401 and r.json()["error"]["code"] == "unauthenticated"
    assert client.get("/api/projects", headers=auth("garbage")).status_code == 401


def test_upload_generate_share_flow(client):
    client.cookies.clear()
    token = make_user(client)
    r = upload(client, token, reference_width_m="10")
    assert r.status_code == 201, r.text
    pid = r.json()["id"]

    p = client.get(f"/api/projects/{pid}", headers=auth(token)).json()
    assert p["status"] == "ready", p
    assert p["stats"]["room_count"] == 3
    glb = client.get(p["model_url"], headers=auth(token))
    assert glb.status_code == 200 and glb.content[:4] == b"glTF"
    assert client.get(p["preview_url"], headers=auth(token)).content[:4] == b"\x89PNG"

    # share link works without login, and stops working once disabled
    share = client.post(f"/api/projects/{pid}/share", headers=auth(token)).json()["share_token"]
    client.cookies.clear()
    pub = client.get(f"/api/share/{share}")
    assert pub.status_code == 200 and client.get(pub.json()["model_url"]).content[:4] == b"glTF"
    client.delete(f"/api/projects/{pid}/share", headers=auth(token))
    assert client.get(f"/api/share/{share}").status_code == 404

    # regenerate with new parameters
    r = client.post(f"/api/projects/{pid}/regenerate", headers=auth(token), json={"wall_height_m": 3.2})
    assert r.status_code == 200
    assert client.get(f"/api/projects/{pid}", headers=auth(token)).json()["stats"]["wall_height_m"] == 3.2

    assert client.delete(f"/api/projects/{pid}", headers=auth(token)).status_code == 204
    assert client.get(f"/api/projects/{pid}", headers=auth(token)).status_code == 404


def test_users_cannot_see_each_others_projects(client):
    client.cookies.clear()
    a, b = make_user(client, "A"), make_user(client, "B")
    client.cookies.clear()
    pid = upload(client, a).json()["id"]
    assert client.get(f"/api/projects/{pid}", headers=auth(b)).status_code == 404
    assert client.get(f"/api/projects/{pid}/model.glb", headers=auth(b)).status_code == 404
    assert client.delete(f"/api/projects/{pid}", headers=auth(b)).status_code == 404
    assert all(p["id"] != pid for p in client.get("/api/projects", headers=auth(b)).json())


def test_upload_validation(client):
    client.cookies.clear()
    token = make_user(client)
    assert upload(client, token, filename="evil.exe").json()["error"]["code"] == "unsupported_type"
    assert upload(client, token, data=b"not really a png at all").json()["error"]["code"] == "content_mismatch"
    assert upload(client, token, data=b"").json()["error"]["code"] == "empty_file"
    assert upload(client, token, wall_height_m="50").status_code == 422


def test_unreadable_plan_marks_project_failed(client):
    import cv2
    import numpy as np

    client.cookies.clear()
    token = make_user(client)
    ok, buf = cv2.imencode(".png", np.full((400, 400), 255, np.uint8))
    p = upload(client, token, data=buf.tobytes()).json()
    p = client.get(f"/api/projects/{p['id']}", headers=auth(token)).json()
    assert p["status"] == "failed" and p["error"]


def test_plan_editing_flow(client):
    client.cookies.clear()
    token = make_user(client)
    pid = upload(client, token, reference_width_m="10").json()["id"]
    p = client.get(f"/api/projects/{pid}", headers=auth(token)).json()
    assert p["has_plan"] and p["source_url"]
    assert client.get(p["source_url"], headers=auth(token)).content[1:4] == b"PNG"

    plan = client.get(f"/api/projects/{pid}/plan-data", headers=auth(token)).json()
    assert len(plan["walls"]) >= 5
    # delete every opening and one interior wall, then rebuild
    interior = min(plan["walls"], key=lambda w: abs(w["x1"]) + abs(w["x2"]))
    plan["walls"] = [w for w in plan["walls"] if w["id"] != interior["id"]]
    plan["openings"] = []
    r = client.put(f"/api/projects/{pid}/plan-data", headers=auth(token), json=plan)
    assert r.status_code == 200, r.text
    p = client.get(f"/api/projects/{pid}", headers=auth(token)).json()
    assert p["status"] == "ready" and p["stats"]["opening_count"] == 0
    assert p["stats"]["detection"].endswith("+edited")

    # rebuild keeps edits; validation rejects nonsense
    client.post(f"/api/projects/{pid}/regenerate", headers=auth(token), json={"mode": "rebuild", "wall_height_m": 3})
    assert client.get(f"/api/projects/{pid}", headers=auth(token)).json()["stats"]["opening_count"] == 0
    bad = dict(plan, walls=[dict(plan["walls"][0], thickness=5)])
    assert client.put(f"/api/projects/{pid}/plan-data", headers=auth(token), json=bad).status_code == 422
    assert client.put(f"/api/projects/{pid}/plan-data", headers=auth(token), json={"walls": []}).status_code == 422

    # AI is off without a key
    assert client.get("/api/config").json()["ai_available"] is False
    r = client.post(f"/api/projects/{pid}/regenerate", headers=auth(token), json={"mode": "detect_ai"})
    assert r.status_code == 400 and r.json()["error"]["code"] == "ai_unavailable"

    other = make_user(client, "Other")
    assert client.get(f"/api/projects/{pid}/plan-data", headers=auth(other)).status_code == 404
    assert client.put(f"/api/projects/{pid}/plan-data", headers=auth(other), json=plan).status_code == 404


def test_design_save_and_share(client):
    client.cookies.clear()
    token = make_user(client)
    pid = upload(client, token, reference_width_m="10").json()["id"]
    p = client.get(f"/api/projects/{pid}", headers=auth(token)).json()
    room = p["stats"]["rooms"][0]
    assert room["polygon"] and p["stats"]["doors"] and "look_x" in p["stats"]["spawn"]
    assert client.get(f"/api/projects/{pid}/design", headers=auth(token)).json()["furniture"] == []

    design = {
        "exterior_color": "#AABBCC",
        "rooms": [{"x": room["x"], "z": room["z"], "name": "Living", "wall_color": "#f0e0d0", "floor": "marble"}],
        "furniture": [{"type": "sofa", "x": room["x"], "z": room["z"], "rotation": 90}],
    }
    r = client.put(f"/api/projects/{pid}/design", headers=auth(token), json=design)
    assert r.status_code == 200, r.text
    assert r.json()["exterior_color"] == "#aabbcc" and r.json()["furniture"][0]["id"]
    for bad in ({"rooms": [], "furniture": [{"type": "spaceship", "x": 0, "z": 0}]},
                {"rooms": [], "furniture": [], "exterior_color": "red"},
                {"rooms": [{"x": 0, "z": 0, "floor": "lava"}], "furniture": []}):
        assert client.put(f"/api/projects/{pid}/design", headers=auth(token), json=bad).status_code == 422

    share = client.post(f"/api/projects/{pid}/share", headers=auth(token)).json()["share_token"]
    client.cookies.clear()
    assert client.get(f"/api/share/{share}").json()["design"]["rooms"][0]["name"] == "Living"
    other = make_user(client, "Other")
    assert client.put(f"/api/projects/{pid}/design", headers=auth(other), json=design).status_code == 404
    assert client.post(f"/api/projects/{pid}/design/ai", headers=auth(other), json={"brief": "cosy"}).status_code == 404


def test_ai_design_is_validated(client, monkeypatch):
    from app.core.config import get_settings
    from app.services import ai_parser, design

    client.cookies.clear()
    token = make_user(client)
    pid = upload(client, token, reference_width_m="10").json()["id"]
    stats = client.get(f"/api/projects/{pid}", headers=auth(token)).json()["stats"]
    assert client.post(f"/api/projects/{pid}/design/ai", headers=auth(token), json={"brief": "cosy"}).status_code == 400

    monkeypatch.setattr(ai_parser, "ai_available", lambda: True)
    monkeypatch.setattr(get_settings(), "ai_detection", "off")
    r0 = stats["rooms"][0]
    seen = {}

    def fake(prompt):
        seen["prompt"] = prompt
        return design.AIDesign(
            exterior_color="#ffffff",
            rooms=[design.AIRoom(index=r0["index"], name="Living room", wall_color="#e8d9c4", floor="oak"),
                   design.AIRoom(index=99, name="Ghost", wall_color="#000000", floor="oak")],
            furniture=[
                design.AIItem(type="armchair", room_index=r0["index"], x=r0["x"], z=r0["z"], rotation=0),
                design.AIItem(type="armchair", room_index=r0["index"], x=r0["x"] + 0.1, z=r0["z"], rotation=0),  # overlaps
                design.AIItem(type="sofa", room_index=r0["index"], x=500, z=500, rotation=0),  # outside the room
                design.AIItem(type="jacuzzi", room_index=r0["index"], x=r0["x"], z=r0["z"], rotation=0),  # unknown
            ],
        )

    monkeypatch.setattr(design, "_ask_claude_design", fake)
    r = client.post(f"/api/projects/{pid}/design/ai", headers=auth(token), json={"brief": "warm Scandinavian"})
    assert r.status_code == 200, r.text
    d = r.json()
    assert [x["type"] for x in d["furniture"]] == ["armchair"]
    assert [x["name"] for x in d["rooms"]] == ["Living room"]
    assert "warm Scandinavian" in seen["prompt"] and "front door" in seen["prompt"]


def test_worker_queue_claims_once_and_requeues_stale(client, monkeypatch):
    from datetime import timedelta

    from app.core.config import get_settings
    from app.services import jobs

    client.cookies.clear()
    token = make_user(client)
    pid = upload(client, token, reference_width_m="10").json()["id"]
    monkeypatch.setattr(get_settings(), "job_runner", "worker")
    ran = []
    monkeypatch.setattr(jobs, "run_generation", lambda pid, action: ran.append(action))
    monkeypatch.setattr(jobs, "submit", ORIGINAL_SUBMIT)
    r = client.post(f"/api/projects/{pid}/regenerate", headers=auth(token), json={"mode": "rebuild"})
    assert r.json()["status"] == "queued" and not ran  # the API only queued it
    assert pid in jobs.queued_ids()
    assert jobs.claim(pid) == "build" and jobs.claim(pid) is None  # a second worker can't take it
    assert jobs.requeue_stale(timedelta(minutes=5)) == 0
    assert jobs.requeue_stale(timedelta(0)) == 1 and pid in jobs.queued_ids()


def test_google_sign_in(client, monkeypatch):
    from google.oauth2 import id_token

    from app.core.config import get_settings

    client.cookies.clear()
    body = {"credential": "x" * 40}
    assert client.post("/api/auth/google", json=body).status_code == 400  # not configured
    monkeypatch.setattr(get_settings(), "google_client_id", "client-123.apps.googleusercontent.com")
    assert client.get("/api/config").json()["google_client_id"].startswith("client-123")

    def verify(token, request, audience):
        assert audience == "client-123.apps.googleusercontent.com"
        if token != body["credential"]:
            raise ValueError("bad token")
        return {"sub": "g-1", "email": "Kofi@Example.com", "email_verified": True, "name": "Kofi"}

    monkeypatch.setattr(id_token, "verify_oauth2_token", verify)
    r = client.post("/api/auth/google", json=body)
    assert r.status_code == 200 and r.json()["user"]["email"] == "kofi@example.com"
    assert client.get("/api/auth/me").json()["name"] == "Kofi"
    assert client.post("/api/auth/google", json={"credential": "y" * 40}).status_code == 401
    # a Google-only account has no password to log in with
    assert client.post("/api/auth/login", json={"email": "kofi@example.com", "password": "anything-at-all"}).status_code == 401
