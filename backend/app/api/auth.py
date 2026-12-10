from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.schemas import AuthOut, GoogleLoginIn, LoginIn, RegisterIn, UserOut
from app.core.config import get_settings
from app.core.db import User, get_db
from app.core.errors import AppError
from app.core.security import check_login, create_access_token, get_current_user, hash_password, login_limiter

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _start_session(response: Response, user: User) -> AuthOut:
    s = get_settings()
    token = create_access_token(user.id)
    response.set_cookie(
        s.cookie_name, token, max_age=s.access_token_minutes * 60, httponly=True,
        secure=s.cookie_secure, samesite="lax", path="/",
    )
    return AuthOut(user=UserOut.model_validate(user), access_token=token)


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


@router.post("/register", response_model=AuthOut, status_code=201)
def register(body: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    login_limiter.check(f"register:{_client_ip(request)}")
    email = body.email.lower()
    if db.scalar(select(User).where(func.lower(User.email) == email)):
        raise AppError(409, "email_taken", "An account with this email already exists. Try logging in.")
    user = User(email=email, name=body.name, password_hash=hash_password(body.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "email_taken", "An account with this email already exists. Try logging in.")
    return _start_session(response, user)


@router.post("/login", response_model=AuthOut)
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    email = body.email.lower()
    login_limiter.check(f"login:{_client_ip(request)}:{email}")
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if not check_login(user, body.password):
        raise AppError(401, "invalid_credentials", "Email or password is incorrect.")
    return _start_session(response, user)


@router.post("/google", response_model=AuthOut)
def google_login(body: GoogleLoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    """Sign in (or sign up) with a Google ID token from Google Identity Services.

    The token's signature, audience (our client id), issuer and expiry are all verified against Google's keys.
    An existing email/password account with the same verified email is linked to the Google account."""
    s = get_settings()
    if not s.google_client_id:
        raise AppError(400, "google_disabled", "Google sign-in isn't configured on this server.")
    login_limiter.check(f"google:{_client_ip(request)}")
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    try:
        info = id_token.verify_oauth2_token(body.credential, google_requests.Request(), s.google_client_id)
    except ValueError as exc:
        raise AppError(401, "invalid_google_token", "Google sign-in failed. Please try again.") from exc
    if not info.get("email") or not info.get("email_verified"):
        raise AppError(401, "unverified_email", "Your Google account's email address isn't verified.")
    sub, email = str(info["sub"]), str(info["email"]).lower()
    user = db.scalar(select(User).where(User.google_sub == sub)) or db.scalar(select(User).where(func.lower(User.email) == email))
    if user is None:
        name = (info.get("name") or email.split("@")[0])[:120]
        user = User(email=email, name=name, password_hash="", google_sub=sub)
        db.add(user)
    elif user.google_sub is None:
        user.google_sub = sub
    elif user.google_sub != sub:
        raise AppError(409, "account_conflict", "This email is linked to a different Google account.")
    db.commit()
    return _start_session(response, user)


@router.post("/logout", status_code=204)
def logout(response: Response):
    s = get_settings()
    response.delete_cookie(s.cookie_name, path="/", httponly=True, secure=s.cookie_secure, samesite="lax")


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user
