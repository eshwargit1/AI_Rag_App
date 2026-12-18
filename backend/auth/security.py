"""Password strength verification, PBKDF2 hashing, and HMAC session tokens."""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import time

try:
    from .. import db
except ImportError:
    import db

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
TOKEN_TTL_SECONDS = 7 * 24 * 3600


def _get_token_secret() -> bytes:
    configured = (
        os.getenv("AUTH_SECRET")
        or os.getenv("GOOGLE_API_KEY")
        or "pagewise-supabase-secret"
    )
    return configured.encode("utf-8")


def evaluate_password_strength(password: str) -> dict[str, object]:
    """Evaluate password strength criteria and return level + check details."""
    checks = {
        "length": len(password) >= 8,
        "uppercase": any(ch.isupper() for ch in password),
        "lowercase": any(ch.islower() for ch in password),
        "number": any(ch.isdigit() for ch in password),
        "special": any(not ch.isalnum() for ch in password),
    }
    score = sum(
        [
            checks["length"],
            checks["uppercase"] and checks["lowercase"],
            checks["number"],
            checks["special"],
        ]
    )
    if score <= 2 or not checks["length"]:
        level = "weak"
    elif score == 3:
        level = "medium"
    else:
        level = "strong"
    return {"level": level, "score": score, "checks": checks}


def hash_password(password: str, salt: str) -> str:
    """Compute PBKDF2-HMAC-SHA256 password digest."""
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        120_000,
    )
    return digest.hex()


def create_token(user_id: str, email: str) -> str:
    """Create a signed HMAC session token with an expiration timestamp."""
    exp = int(time.time()) + TOKEN_TTL_SECONDS
    payload = f"{user_id}|{email}|{exp}"
    sig = hmac.new(
        _get_token_secret(),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{payload}|{sig}"


def verify_token(token: str) -> dict[str, str]:
    """Verify HMAC token and strictly confirm the user exists in Supabase."""
    parts = token.strip().split("|")
    if len(parts) != 4:
        raise PermissionError("Invalid session token.")

    user_id, email, exp_raw, sig = parts
    try:
        exp = int(exp_raw)
    except ValueError as err:
        raise PermissionError("Invalid session token.") from err

    if exp < int(time.time()):
        raise PermissionError("Session expired. Please sign in again.")

    payload = f"{user_id}|{email}|{exp_raw}"
    expected_sig = hmac.new(
        _get_token_secret(),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        raise PermissionError("Invalid session signature.")

    with db.get_connection() as conn:
        row = conn.execute(
            """
            SELECT id, name, email
            FROM users
            WHERE id = %s AND LOWER(email) = %s
            """,
            (user_id, email.strip().lower()),
        ).fetchone()

    if row is None:
        raise PermissionError("User no longer exists in database.")

    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
    }

