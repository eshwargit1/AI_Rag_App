"""User registration and credential login services backed by Supabase PostgreSQL."""

from __future__ import annotations

import hmac
import secrets
import time
import uuid

from .security import (
    EMAIL_RE,
    create_token,
    evaluate_password_strength,
    hash_password,
)

try:
    from .. import db
except ImportError:
    import db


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
    pw_hash = hash_password(password, salt)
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

        candidate_hash = hash_password(password, row["salt"])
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

    token = create_token(row["id"], row["email"])
    return {
        "token": token,
        "has_workspace_data": bool(has_data_row and has_data_row["has_data"]),
        "user": {
            "id": row["id"],
            "name": row["name"],
            "email": row["email"],
        },
    }

