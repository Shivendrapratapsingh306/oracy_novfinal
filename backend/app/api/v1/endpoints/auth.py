import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field, field_validator
from pymongo.errors import DuplicateKeyError

from app.core.config import settings
from app.core.database import get_db
from app.services.activity import log_event
from app.core.security import (
    MAX_PASSWORD_BYTES,
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)

router = APIRouter()


class SignUpRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8)

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Name is required.")
        return value.strip()

    @field_validator("password")
    @classmethod
    def password_fits_bcrypt(cls, value: str) -> str:
        if len(value.encode("utf-8")) > MAX_PASSWORD_BYTES:
            raise ValueError(f"Password must be at most {MAX_PASSWORD_BYTES} bytes.")
        return value


class SignInRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class UserResponse(BaseModel):
    id: str
    name: str
    email: str
    is_admin: bool = False


class AuthResponse(UserResponse):
    """The user fields stay at the top level so older frontend code keeps working."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


def _users():
    db = get_db()
    if db is None:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database not connected.")
    return db["users"]


def _user_response(user: dict) -> UserResponse:
    return UserResponse(id=str(user["_id"]), name=user.get("name", "User"), email=user["email"],
                        is_admin=settings.is_admin_email(user.get("email")))


def _auth_response(user: dict) -> AuthResponse:
    public = _user_response(user)
    token, expires_in = create_access_token(public.id)
    return AuthResponse(**public.model_dump(), access_token=token, expires_in=expires_in, user=public)


@router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def signup(payload: SignUpRequest):
    users = _users()
    email = payload.email.lower().strip()
    if await users.find_one({"email": email}):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    user_doc = {
        "_id": str(uuid.uuid4()),
        "name": payload.name,
        "email": email,
        "password_hash": hash_password(payload.password),
        "created_at": datetime.now(timezone.utc),
    }
    try:
        await users.insert_one(user_doc)
    except DuplicateKeyError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT,
                            detail="An account with this email already exists.") from exc
    await log_event("signup", user_doc["_id"], email)
    return _auth_response(user_doc)


@router.post("/login", response_model=AuthResponse)
async def login(payload: SignInRequest):
    user = await _users().find_one({"email": payload.email.lower().strip()})
    # One message for both cases so the API does not reveal which emails are registered.
    if not user or not verify_password(payload.password, user.get("password_hash", "")):
        await log_event("login_failed", user["_id"] if user else None, payload.email.lower().strip())
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect email or password.")
    await _users().update_one({"_id": user["_id"]}, {"$set": {"last_login_at": datetime.now(timezone.utc)}})
    await log_event("login", user["_id"], user["email"])
    return _auth_response(user)


@router.get("/me", response_model=UserResponse)
async def me(user: dict = Depends(get_current_user)):
    return _user_response(user)
