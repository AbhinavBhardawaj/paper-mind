"""Accounts, sessions and daily usage.

Uses PostgreSQL when DATABASE_URL is set, otherwise a local SQLite file.
"""
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

IntegrityError = (sqlite3.IntegrityError, psycopg.IntegrityError)
DEFAULT_PATH = Path(__file__).resolve().parent.parent / "data" / "papermind.db"

# An empty password_hash means the account only signs in with Google
SCHEMA = [
    """CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at BIGINT NOT NULL,
        google_sub TEXT
    )""",
    """CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at BIGINT NOT NULL
    )""",
    "CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)",
    """CREATE TABLE IF NOT EXISTS daily_usage (
        user_id TEXT NOT NULL,
        day TEXT NOT NULL,
        used INTEGER NOT NULL,
        PRIMARY KEY (user_id, day)
    )""",
]


def database_path() -> Path:
    return Path(os.getenv("DATABASE_PATH") or DEFAULT_PATH)


def database_url() -> str:
    return os.getenv("DATABASE_URL", "").strip()


class _PostgresConnection:
    """Accepts the same ? placeholders as SQLite. Do not put a literal ? in SQL."""

    def __init__(self, conn):
        self._conn = conn

    def execute(self, sql, params=()):
        return self._conn.execute(sql.replace("?", "%s"), params)


@contextmanager
def connect():
    """One short-lived connection per operation: commits on success, rolls back on error."""
    if database_url():
        with psycopg.connect(database_url(), row_factory=dict_row, connect_timeout=10) as conn:
            yield _PostgresConnection(conn)
        return
    conn = sqlite3.connect(database_path(), timeout=10)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        with conn:
            yield conn
    finally:
        conn.close()


def init_db():
    if not database_url():
        if os.getenv("K_SERVICE"):  # set by Cloud Run, whose disk is wiped on every restart
            raise RuntimeError("Set DATABASE_URL: accounts cannot be stored on Cloud Run's own disk.")
        path = database_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.touch(mode=0o600, exist_ok=True)
    with connect() as conn:
        for statement in SCHEMA:
            conn.execute(statement)
        if not database_url():
            # SQLite files created before Google sign-in lack this column
            columns = [row["name"] for row in conn.execute("PRAGMA table_info(users)")]
            if "google_sub" not in columns:
                conn.execute("ALTER TABLE users ADD COLUMN google_sub TEXT")
        conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users(google_sub)")


def claim_analysis(user_id: str, day: str, limit: int) -> bool:
    """Count one analysis; False when the user is already at the limit."""
    with connect() as conn:
        cursor = conn.execute(
            "INSERT INTO daily_usage VALUES (?, ?, 1) "
            "ON CONFLICT (user_id, day) DO UPDATE SET used = daily_usage.used + 1 WHERE daily_usage.used < ?",
            (user_id, day, limit),
        )
        return cursor.rowcount == 1


def release_analysis(user_id: str, day: str):
    with connect() as conn:
        conn.execute(
            "UPDATE daily_usage SET used = used - 1 WHERE user_id = ? AND day = ? AND used > 0",
            (user_id, day),
        )


def analyses_used(user_id: str, day: str) -> int:
    with connect() as conn:
        row = conn.execute(
            "SELECT used FROM daily_usage WHERE user_id = ? AND day = ?", (user_id, day)
        ).fetchone()
        return row["used"] if row else 0
