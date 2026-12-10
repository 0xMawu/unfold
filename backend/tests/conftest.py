import os
import tempfile

_tmp = tempfile.mkdtemp(prefix="arch3d-test-")
os.environ.update(
    APP_ENV="test",
    JWT_SECRET="test-secret-that-is-long-enough-for-hs256-0123456789",
    DATABASE_URL=f"sqlite:///{_tmp}/test.db".replace("\\", "/"),
    STORAGE_DIR=f"{_tmp}/files",
    LOGIN_ATTEMPTS_PER_MINUTE="1000",
    ANTHROPIC_API_KEY="",  # tests must never spend real API credits
    AI_DETECTION="auto",
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.services import jobs  # noqa: E402

ORIGINAL_SUBMIT = jobs.submit


@pytest.fixture(autouse=True)
def sync_jobs(monkeypatch):
    monkeypatch.setattr(jobs, "submit", jobs.run_generation)


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


_n = 0


def make_user(client, name="Ama"):
    global _n
    _n += 1
    r = client.post("/api/auth/register", json={"email": f"user{_n}@example.com", "name": name, "password": "s3cret-pass"})
    assert r.status_code == 201, r.text
    return r.json()["access_token"]
