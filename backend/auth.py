"""Accounts with a password, Google sign-in or both, and revocable sessions."""
import hashlib
import hmac
import logging
import os
import re
import secrets
import threading
import time
import uuid

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

from backend.db import IntegrityError, connect

logger = logging.getLogger(__name__)
GOOGLE_JWKS = jwt.PyJWKClient("https://www.googleapis.com/oauth2/v3/certs", cache_keys=True, timeout=10)

SESSION_SECONDS = 7 * 24 * 60 * 60
MIN_PASSWORD, MAX_PASSWORD = 8, 128
SCRYPT = {"n": 2**14, "r": 8, "p": 5}
EMAIL_PATTERN = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")

# Failed sign-ins inside the window. The per-account total still applies if someone
# hides behind many addresses.
ATTEMPT_WINDOW = 15 * 60
MAX_FAILURES_PER_EMAIL = 5
MAX_FAILURES_PER_ADDRESS = 30
MAX_FAILURES_PER_ACCOUNT = 20
_failures: dict[tuple, list[float]] = {}
_failures_lock = threading.Lock()

router = APIRouter(prefix="/api/auth")
bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, **SCRYPT)
    return f"scrypt${SCRYPT['n']}${SCRYPT['r']}${SCRYPT['p']}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    if not stored:
        return False
    _, n, r, p, salt, digest = stored.split("$")
    actual = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p))
    return hmac.compare_digest(actual, bytes.fromhex(digest))


# Checked when the email is unknown, so both cases take equally long
_DUMMY_HASH = hash_password(secrets.token_hex(16))


def _hash_token(token: str) -> str:
    # Only the hash is stored: a leaked database cannot be used to sign in
    return hashlib.sha256(token.encode()).hexdigest()


def _clean_email(email: str) -> str:
    email = email.strip().lower()
    if not EMAIL_PATTERN.fullmatch(email):
        raise HTTPException(status_code=400, detail="Enter a valid email address.")
    return email


def _check_password_length(password: str):
    if not MIN_PASSWORD <= len(password) <= MAX_PASSWORD:
        raise HTTPException(
            status_code=400,
            detail=f"Use a password between {MIN_PASSWORD} and {MAX_PASSWORD} characters.",
        )


def _attempt_keys(request: Request, email: str):
    address = request.client.host if request.client else "unknown"
    return (
        (("pair", address, email), MAX_FAILURES_PER_EMAIL),
        (("address", address), MAX_FAILURES_PER_ADDRESS),
        (("account", email), MAX_FAILURES_PER_ACCOUNT),
    )


def _check_attempts(keys):
    cutoff = time.time() - ATTEMPT_WINDOW
    with _failures_lock:
        for key in [k for k, times in _failures.items() if times[-1] < cutoff]:
            del _failures[key]
        for key, limit in keys:
            if len([t for t in _failures.get(key, []) if t >= cutoff]) >= limit:
                raise HTTPException(status_code=429, detail="Too many attempts. Try again in 15 minutes.")


def _record_failure(keys):
    with _failures_lock:
        for key, _ in keys:
            _failures[key] = [*_failures.get(key, []), time.time()][-MAX_FAILURES_PER_ADDRESS:]


def _start_session(conn, user) -> dict:
    now = int(time.time())
    token = secrets.token_urlsafe(32)
    conn.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
    conn.execute(
        "INSERT INTO sessions VALUES (?, ?, ?)", (_hash_token(token), user["id"], now + SESSION_SECONDS)
    )
    return {
        "access_token": token,
        "expires_at": now + SESSION_SECONDS,
        "user": {"id": user["id"], "email": user["email"], "name": user["name"],
                 "has_password": bool(user["password_hash"])},
    }


def current_user_id(credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)) -> str:
    if credentials:
        with connect() as conn:
            row = conn.execute(
                "SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?",
                (_hash_token(credentials.credentials), int(time.time())),
            ).fetchone()
        if row:
            return row["user_id"]
    raise HTTPException(status_code=401, detail="Sign in to analyze a topic.")


class SignupRequest(BaseModel):
    name: str = Field(..., max_length=80)
    email: str = Field(..., max_length=254)
    password: str = Field(..., max_length=1024)


class LoginRequest(BaseModel):
    email: str = Field(..., max_length=254)
    password: str = Field(..., max_length=1024)


class GoogleRequest(BaseModel):
    credential: str = Field(..., max_length=8192)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field("", max_length=1024)
    new_password: str = Field(..., max_length=1024)


def _insert_user(conn, user: dict):
    conn.execute(
        "INSERT INTO users (id, email, name, password_hash, created_at, google_sub) VALUES (?, ?, ?, ?, ?, ?)",
        (user["id"], user["email"], user["name"], user["password_hash"], int(time.time()), user.get("google_sub")),
    )


def verify_google_credential(credential: str) -> dict:
    client_id = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    if not client_id:
        raise HTTPException(status_code=503, detail="Google sign-in is not set up on this server.")
    try:
        claims = jwt.decode(
            credential,
            GOOGLE_JWKS.get_signing_key_from_jwt(credential).key,
            algorithms=["RS256"],
            audience=client_id,
            issuer=["accounts.google.com", "https://accounts.google.com"],
            options={"require": ["exp", "iat", "aud", "sub"]},
            leeway=10,
        )
    except jwt.PyJWKClientConnectionError:
        logger.exception("[AUTH] could not fetch Google's signing keys")
        raise HTTPException(status_code=503, detail="Google could not be reached. Try again shortly.") from None
    except jwt.PyJWTError as exc:
        logger.warning("[AUTH] rejected Google credential: %s", exc)
        raise HTTPException(status_code=401, detail="Google sign-in failed. Please try again.") from None
    if claims.get("email_verified") is not True or not claims.get("email"):
        raise HTTPException(status_code=401, detail="Verify your email with Google first, then try again.")
    return claims


@router.post("/google")
def google_sign_in(body: GoogleRequest):
    claims = verify_google_credential(body.credential)
    sub, email = claims["sub"], claims["email"].strip().lower()
    conflict = HTTPException(status_code=409, detail="This email is already linked to another Google account.")
    try:
        with connect() as conn:
            user = conn.execute("SELECT * FROM users WHERE google_sub = ?", (sub,)).fetchone()
            if user:
                return _start_session(conn, user)
            user = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
            if user and user["google_sub"]:
                raise conflict
            if user:
                # We never verified this email at sign-up, so the password may belong to someone
                # who registered another person's address. Google proves who owns it: drop the
                # old password and sessions. The owner can set a new password in Settings.
                set_password(conn, user["id"], "")
                conn.execute("UPDATE users SET google_sub = ? WHERE id = ?", (sub, user["id"]))
                return _start_session(conn, {**dict(user), "password_hash": ""})
            user = {
                "id": str(uuid.uuid4()), "email": email, "password_hash": "", "google_sub": sub,
                "name": str(claims.get("name") or email.split("@")[0])[:80],
            }
            _insert_user(conn, user)
            return _start_session(conn, user)
    except IntegrityError:
        raise conflict from None


@router.post("/signup", status_code=201)
def signup(body: SignupRequest):
    email = _clean_email(body.email)
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Enter your name.")
    _check_password_length(body.password)
    user = {"id": str(uuid.uuid4()), "email": email, "name": name, "password_hash": hash_password(body.password)}
    try:
        with connect() as conn:
            _insert_user(conn, user)
            return _start_session(conn, user)
    except IntegrityError:
        raise HTTPException(
            status_code=409, detail="An account with this email already exists. Sign in instead."
        ) from None


@router.post("/login")
def login(body: LoginRequest, request: Request):
    email = body.email.strip().lower()
    keys = _attempt_keys(request, email)
    _check_attempts(keys)
    with connect() as conn:
        user = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if not verify_password(body.password, (user and user["password_hash"]) or _DUMMY_HASH) or not user:
        _record_failure(keys)
        raise HTTPException(status_code=401, detail="Incorrect email or password.")
    with _failures_lock:
        _failures.pop(keys[0][0], None)
    with connect() as conn:
        return _start_session(conn, user)


@router.post("/logout", status_code=204)
def logout(credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    if credentials:
        with connect() as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash_token(credentials.credentials),))


@router.post("/password")
def change_password(body: ChangePasswordRequest, request: Request, user_id: str = Depends(current_user_id)):
    """Signs out every device, then returns a fresh session for this one."""
    keys = _attempt_keys(request, user_id)
    _check_attempts(keys)
    with connect() as conn:
        user = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    # Google-only accounts have no current password and are adding their first one
    if user["password_hash"] and not verify_password(body.current_password, user["password_hash"]):
        _record_failure(keys)
        # Not 401: the session itself is fine
        raise HTTPException(status_code=400, detail="Your current password is incorrect.")
    _check_password_length(body.new_password)
    password_hash = hash_password(body.new_password)
    with connect() as conn:
        set_password(conn, user_id, password_hash)
        return _start_session(conn, {**dict(user), "password_hash": password_hash})


def set_password(conn, user_id: str, password_hash: str):
    conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (password_hash, user_id))
    conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
