import sqlite3
import time
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

from backend import api, auth, db

ACCOUNT = {"name": "Asha", "email": "Asha@Example.com", "password": "correct horse"}


@pytest.fixture
def client(database):
    return TestClient(api.app)


def _login(client, password=ACCOUNT["password"], email="asha@example.com"):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def _status(client, session):
    headers = {"Authorization": f"Bearer {session['access_token']}"}
    return client.get("/api/usage", headers=headers).status_code


def test_signup_login_logout(client):
    first = client.post("/api/auth/signup", json=ACCOUNT)
    assert first.status_code == 201
    assert first.json()["user"]["email"] == "asha@example.com"
    assert _status(client, first.json()) == 200

    second = _login(client).json()
    client.post("/api/auth/logout", headers={"Authorization": f"Bearer {second['access_token']}"})
    assert _status(client, second) == 401
    assert _status(client, first.json()) == 200


def test_secrets_are_not_stored_in_plain_text(client):
    token = client.post("/api/auth/signup", json=ACCOUNT).json()["access_token"]
    with db.connect() as conn:
        rows = [*conn.execute("SELECT * FROM users"), *conn.execute("SELECT * FROM sessions")]
    stored = str([list(dict(row).values()) for row in rows])
    assert "asha@example.com" in stored
    assert ACCOUNT["password"] not in stored
    assert token not in stored


@pytest.mark.parametrize("change, status", [
    ({"email": "nope"}, 400), ({"password": "short"}, 400), ({"name": "  "}, 400), ({"password": "x" * 129}, 400),
])
def test_signup_rejects_bad_input(client, change, status):
    assert client.post("/api/auth/signup", json={**ACCOUNT, **change}).status_code == status


def test_duplicate_email_ignores_case(client):
    client.post("/api/auth/signup", json=ACCOUNT)
    assert client.post("/api/auth/signup", json={**ACCOUNT, "email": "ASHA@example.com"}).status_code == 409


def test_wrong_password_and_unknown_email_look_the_same(client):
    client.post("/api/auth/signup", json=ACCOUNT)
    wrong, unknown = _login(client, "wrong password"), _login(client, email="who@example.com")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_repeated_failures_are_blocked(client):
    client.post("/api/auth/signup", json=ACCOUNT)
    assert [_login(client, "wrong password").status_code for _ in range(5)] == [401] * 5
    assert _login(client).status_code == 429


def test_expired_session_is_rejected(client):
    session = client.post("/api/auth/signup", json=ACCOUNT).json()
    with db.connect() as conn:
        conn.execute("UPDATE sessions SET expires_at = 1")
    assert _status(client, session) == 401


def test_change_password_signs_out_other_devices(client):
    old = client.post("/api/auth/signup", json=ACCOUNT).json()
    headers = {"Authorization": f"Bearer {old['access_token']}"}
    body = {"current_password": "wrong password", "new_password": "a new password"}
    assert client.post("/api/auth/password", json=body, headers=headers).status_code == 400
    body["current_password"] = ACCOUNT["password"]
    new = client.post("/api/auth/password", json=body, headers=headers).json()
    assert _status(client, old) == 401
    assert _status(client, new) == 200
    assert _login(client).status_code == 401
    assert _login(client, "a new password").status_code == 200


@pytest.fixture
def google(client, monkeypatch):
    """Signs in with a credential signed by a stand-in for Google's key."""
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "our-app")
    monkeypatch.setattr(auth, "GOOGLE_JWKS", SimpleNamespace(
        get_signing_key_from_jwt=lambda token: SimpleNamespace(key=key.public_key())))

    def sign_in(signing_key=key, **changes):
        now = int(time.time())
        claims = {"iss": "https://accounts.google.com", "aud": "our-app", "sub": "g-1", "iat": now, "exp": now + 60,
                  "email": "Asha@example.com", "email_verified": True, "name": "Asha", **changes}
        return client.post("/api/auth/google", json={"credential": jwt.encode(claims, signing_key, "RS256")})
    return sign_in


def test_google_creates_one_account_and_reuses_it(client, google):
    first, again = google(), google(email="renamed@example.com")
    assert first.status_code == again.status_code == 200
    assert first.json()["user"]["id"] == again.json()["user"]["id"]
    assert first.json()["user"]["has_password"] is False
    assert _status(client, first.json()) == 200


@pytest.mark.parametrize("changes", [
    {"aud": "another-app"}, {"iss": "https://evil.example"}, {"exp": 1}, {"email_verified": False},
])
def test_google_rejects_bad_credentials(google, changes):
    assert google(**changes).status_code == 401


def test_google_rejects_a_forged_signature(google):
    assert google(signing_key=rsa.generate_private_key(public_exponent=65537, key_size=2048)).status_code == 401


def test_google_takes_over_an_unverified_password_account(client, google):
    squatter = client.post("/api/auth/signup", json=ACCOUNT).json()
    owner = google().json()
    assert owner["user"]["id"] == squatter["user"]["id"]
    assert _status(client, squatter) == 401
    assert _login(client).status_code == 401
    headers = {"Authorization": f"Bearer {owner['access_token']}"}
    changed = client.post("/api/auth/password", json={"new_password": "owner password"}, headers=headers).json()
    assert changed["user"]["has_password"] is True
    assert _login(client, "owner password").status_code == 200
    assert google().status_code == 200


def test_google_refuses_a_second_google_account_for_one_email(google):
    google()
    assert google(sub="g-2").status_code == 409


def test_google_not_configured(client, monkeypatch):
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    assert client.post("/api/auth/google", json={"credential": "x"}).status_code == 503


def test_older_sqlite_file_is_upgraded(monkeypatch, tmp_path):
    path = tmp_path / "old.db"
    with sqlite3.connect(path) as old:
        old.execute("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, "
                    "password_hash TEXT NOT NULL, created_at INTEGER NOT NULL)")
        old.execute("INSERT INTO users VALUES ('1', 'a@example.com', 'A', ?, 1)", (auth.hash_password("old password"),))
    monkeypatch.setenv("DATABASE_PATH", str(path))
    monkeypatch.setenv("DATABASE_URL", "")
    db.init_db()
    db.init_db()
    assert _login(TestClient(api.app), "old password", "a@example.com").status_code == 200


def test_cloud_run_refuses_to_store_accounts_on_its_own_disk(monkeypatch, tmp_path):
    monkeypatch.setenv("K_SERVICE", "papermind-api")
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "x.db"))
    with pytest.raises(RuntimeError, match="DATABASE_URL"):
        db.init_db()
