import os

import pytest

from backend import auth, db

# Point TEST_DATABASE_URL at a throwaway PostgreSQL database to run these tests on it too.
# Its tables are dropped every time.
TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")


@pytest.fixture(params=["sqlite", "postgres"] if TEST_DATABASE_URL else ["sqlite"])
def database(request, monkeypatch, tmp_path):
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("DATABASE_URL", TEST_DATABASE_URL if request.param == "postgres" else "")
    if request.param == "postgres":
        with db.connect() as conn:
            conn.execute("DROP TABLE IF EXISTS sessions, users, daily_usage")
    db.init_db()
    auth._failures.clear()
    yield request.param
    auth._failures.clear()
