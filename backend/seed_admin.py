"""Idempotent seed script creating default admin and demo user accounts in MongoDB."""

from datetime import datetime, timezone

from auth import hash_password
from db import init_db_indexes, users_col

SEED_ACCOUNTS = [
    ("admin@finagent.local", "Admin@12345", "admin"),
    ("demo@finagent.local", "Demo@12345", "user"),
]


def seed_users() -> None:
    init_db_indexes()
    now = datetime.now(timezone.utc).isoformat()
    for email, password, role in SEED_ACCOUNTS:
        existing = users_col.find_one({"email": email})
        if existing:
            print(f"[seed] Account already exists: {email} (role={existing.get('role')})")
            continue
        users_col.insert_one(
            {
                "email": email,
                "password_hash": hash_password(password),
                "role": role,
                "created_at": now,
            }
        )
        print(f"[seed] Created account: {email} (role={role})")


if __name__ == "__main__":
    seed_users()
