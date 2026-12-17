"""Supabase PostgreSQL user authentication and strict database verification."""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import time
import uuid

try:
    from backend import db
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


def _hash_password(password: str, salt: str) -> str:
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        120_000,
    )
    return digest.hex()


def _create_token(user_id: str, email: str) -> str:
    exp = int(time.time()) + TOKEN_TTL_SECONDS
    payload = f"{user_id}|{email}|{exp}"
    sig = hmac.new(
        _get_token_secret(),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{payload}|{sig}"


def register_user(name: str, email: str, password: str) -> dict[str, object]:
    """Validate inputs, enforce non-weak password, and persist user to Supabase."""
    clean_name = " ".join(name.strip().split())
    clean_email = email.strip().lower()

    if len(clean_name) < 2:
        raise ValueError("Enter your full name (at least 2 characters).")
    if not EMAIL_RE.match(clean_email):
        raise ValueError("Enter a valid email address.")

    strength = evaluate_password_strength(password)
    if strength["level"] == "weak":
        raise ValueError(
            "Password is too weak. Use 8+ characters with uppercase, lowercase, a number, and a symbol."
        )

    salt = secrets.token_hex(16)
    pw_hash = _hash_password(password, salt)
    user_id = str(uuid.uuid4())
    created_at = time.time() * 1000.0

    with db.get_connection() as conn:
        existing = conn.execute(
            "SELECT id FROM users WHERE LOWER(email) = %s",
            (clean_email,),
        ).fetchone()
        if existing is not None:
            raise FileExistsError("An account with this email already exists.")

        conn.execute(
            """
            INSERT INTO users (id, name, email, password_hash, salt, created_at)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (user_id, clean_name, clean_email, pw_hash, salt, created_at),
        )
        conn.commit()

    return {
        "user": {
            "id": user_id,
            "name": clean_name,
            "email": clean_email,
        },
        "password_strength": strength["level"],
    }


def login_user(email: str, password: str) -> dict[str, object]:
    """Strictly validate credentials against the Supabase users table."""
    clean_email = email.strip().lower()
    if not EMAIL_RE.match(clean_email) or not password:
        raise ValueError("Enter a valid email address and password.")

    with db.get_connection() as conn:
        row = conn.execute(
            """
            SELECT id, name, email, password_hash, salt
            FROM users
            WHERE LOWER(email) = %s
            """,
            (clean_email,),
        ).fetchone()

        if row is None:
            raise PermissionError("Account not found. Please register first.")

        if not row["password_hash"] or not row["salt"]:
            raise PermissionError("Invalid account credentials.")

        candidate_hash = _hash_password(password, row["salt"])
        if not hmac.compare_digest(candidate_hash, row["password_hash"]):
            raise PermissionError("Invalid email or password.")

        has_data_row = conn.execute(
            """
            SELECT (
                EXISTS(SELECT 1 FROM pdf_documents WHERE user_id = %s)
                OR EXISTS(SELECT 1 FROM conversations WHERE user_id = %s)
            ) AS has_data
            """,
            (row["id"], row["id"]),
        ).fetchone()

    token = _create_token(row["id"], row["email"])
    return {
        "token": token,
        "has_workspace_data": bool(has_data_row and has_data_row["has_data"]),
        "user": {
            "id": row["id"],
            "name": row["name"],
            "email": row["email"],
        },
    }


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
