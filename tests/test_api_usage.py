import pytest
from fastapi.testclient import TestClient

from backend import api
from backend.data_fetch import ArxivUnavailableError


@pytest.fixture
def client(database):
    api.CACHE.clear()
    api.app.dependency_overrides[api.current_user_id] = lambda: "user-1"
    # No context manager: skips the model warmup in the lifespan hook.
    yield TestClient(api.app)
    api.app.dependency_overrides.clear()
    api.CACHE.clear()


def _pipeline(outcome):
    def run(query):
        if isinstance(outcome, Exception):
            raise outcome
        return outcome
    return run


@pytest.mark.parametrize("outcome, status, used", [
    ({"papers": [], "topic_map": {}, "warnings": []}, 200, 1),
    (ArxivUnavailableError("down"), 503, 0),
    (RuntimeError("bug"), 500, 0),
    (ValueError("Only 2 papers found"), 422, 1),
])
def test_usage_counts_only_analyses_we_completed(client, monkeypatch, outcome, status, used):
    monkeypatch.setattr(api, "run_pipeline", _pipeline(outcome))
    assert client.post("/api/pipeline", json={"query": "x"}).status_code == status
    body = client.get("/api/usage").json()
    assert body["used"] == used
    assert body["remaining"] == body["limit"] - used


def test_usage_requires_sign_in(client):
    api.app.dependency_overrides.clear()
    assert client.get("/api/usage").status_code == 401


def test_daily_limit_blocks_further_analyses(client, monkeypatch):
    monkeypatch.setattr(api, "run_pipeline", _pipeline({"papers": [], "topic_map": {}, "warnings": []}))
    monkeypatch.setattr(api, "DAILY_NEW_ANALYSIS_LIMIT", 2)
    codes = [client.post("/api/pipeline", json={"query": f"q{i}"}).status_code for i in range(3)]
    assert codes == [200, 200, 429]
    assert client.post("/api/pipeline", json={"query": "q0"}).status_code == 200  # cached is free
