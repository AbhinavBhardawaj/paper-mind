import pytest
from fastapi.testclient import TestClient

from backend import api

BODY = {"query": "x", "topics": [{"topic_id": 0, "velocity": 0.1, "keywords": ["a"]}],
        "papers": [{"topic_id": 0, "title": "T"}]}


@pytest.fixture
def gaps(database, monkeypatch):
    """Client plus the list of calls that would have cost tokens."""
    calls = []
    monkeypatch.setenv("GEMINI_API_KEY", "fake")
    monkeypatch.setattr(api, "generate_research_gaps", lambda *a, **k: calls.append(k) or [{"title": "Idea"}])
    monkeypatch.setattr(api, "DAILY_GAPS_LIMIT", 2)
    api.GAPS_CACHE.clear()
    api.app.dependency_overrides[api.current_user_id] = lambda: "user-1"
    client = TestClient(api.app)
    yield lambda **changes: client.post("/api/research-gaps", json={**BODY, **changes}), calls, monkeypatch
    api.app.dependency_overrides.clear()
    api.GAPS_CACHE.clear()


def test_same_request_spends_tokens_once(gaps):
    ask, calls, _ = gaps
    assert ask().json() == ask().json() == {"research_gaps": [{"title": "Idea"}]}
    assert len(calls) == 1


def test_daily_limit(gaps):
    ask, calls, _ = gaps
    assert [ask(query=q).status_code for q in "abc"] == [200, 200, 429]
    assert ask(query="a").status_code == 200  # already generated
    assert len(calls) == 2


def test_failures_do_not_use_the_limit(gaps):
    ask, _, monkeypatch = gaps

    def fail(*args, **kwargs):
        raise RuntimeError("secret detail")
    working = api.generate_research_gaps
    monkeypatch.setattr(api, "generate_research_gaps", fail)
    for _ in range(3):
        response = ask()
        assert response.status_code == 502
        assert "secret" not in response.text
    monkeypatch.setattr(api, "generate_research_gaps", working)
    assert ask().status_code == 200


def test_rejects_oversized_input_and_missing_key(gaps):
    ask, calls, monkeypatch = gaps
    assert ask(topics=BODY["topics"] * 6).status_code == 422
    assert ask(papers=[{"title": "x" * 501}]).status_code == 422
    monkeypatch.delenv("GEMINI_API_KEY")
    assert ask().status_code == 503
    assert calls == []


def test_requires_sign_in(gaps):
    api.app.dependency_overrides.clear()
    assert gaps[0]().status_code == 401
