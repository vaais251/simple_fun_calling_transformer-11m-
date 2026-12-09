"""Authentication & Authorization module: bcrypt salted password hashing,
PyJWT (HS256) token creation/validation, and FastAPI OAuth2 + RBAC dependencies."""

from datetime import datetime, timedelta, timezone
from typing import Dict

import bcrypt
import jwt
from bson import ObjectId
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer

from config import settings
from db import users_col

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/token")


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password with a random bcrypt salt."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(plain_password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(user_id: str, email: str, role: str) -> str:
    """Create a signed HS256 JWT containing sub, email, role, and exp."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_expire_minutes)
    payload = {
        "sub": user_id,
        "email": email,
        "role": role,
        "exp": expire,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def serialize_user(doc: dict) -> Dict[str, str]:
    """Convert a MongoDB user document into a safe dict without password_hash."""
    return {
        "id": str(doc["_id"]),
        "email": doc["email"],
        "role": doc.get("role", "user"),
        "created_at": doc.get("created_at", ""),
    }


def get_current_user(token: str = Depends(oauth2_scheme)) -> Dict[str, str]:
    """Validate Bearer JWT and return the active user from MongoDB (401 on failure)."""
    auth_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired authentication credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        user_id = payload.get("sub")
        if not user_id or not ObjectId.is_valid(user_id):
            raise auth_exc
    except jwt.PyJWTError:
        raise auth_exc

    user_doc = users_col.find_one({"_id": ObjectId(user_id)})
    if not user_doc:
        raise auth_exc

    return serialize_user(user_doc)


def require_admin(current_user: Dict[str, str] = Depends(get_current_user)) -> Dict[str, str]:
    """Enforce admin RBAC role (403 Forbidden for standard users)."""
    if current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required to access this resource",
        )
    return current_user
