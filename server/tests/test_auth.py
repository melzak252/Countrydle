import pytest
from httpx import AsyncClient
import uuid

from datetime import UTC, datetime, timedelta
from http.cookies import SimpleCookie
from httpx import ASGITransport
from types import SimpleNamespace
from unittest.mock import AsyncMock
from jose import jwt
from app import app
from users import utils as auth_utils


@pytest.fixture
async def session_client(monkeypatch):
    monkeypatch.setattr(auth_utils, "ACCESS_TOKEN_EXPIRE_MINUTES", 60)
    monkeypatch.setattr(auth_utils, "REMEMBER_ME_EXPIRE_DAYS", 90)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://test") as client:
        yield client


@pytest.fixture
def auth_clock(monkeypatch):
    current = [datetime.now(UTC).replace(microsecond=0)]

    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls.fromtimestamp(current[0].timestamp(), tz)

    monkeypatch.setattr(auth_utils, "datetime", Clock)
    monkeypatch.setattr(jwt, "datetime", Clock)
    return current


@pytest.mark.anyio
@pytest.mark.parametrize("method", ["password", "google"])
@pytest.mark.parametrize("remember_me", [None, False, True])
async def test_login_session_lifetime_matches_explicit_choice(
    session_client, monkeypatch, auth_clock, method, remember_me,
):
    choice = {} if remember_me is None else {"remember_me": remember_me}
    if method == "password":
        response = await session_client.post(
            "/login", data={"username": "remember_user", "password": "Password123!", **choice},
        )
    else:
        monkeypatch.setattr("app.verify_google_token", lambda _: {"email": "remember_user@example.com"})
        response = await session_client.post(
            "/google-signin", json={"credential": "provider-token", **choice},
        )
    assert response.status_code == 200
    token = response.cookies["access_token"]
    claims = jwt.decode(token, auth_utils.SECRET_KEY, algorithms=[auth_utils.ALGORITHM])
    lifetime = 90 * 86400 if remember_me else auth_utils.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    assert claims["exp"] == int(auth_clock[0].timestamp()) + lifetime
    assert claims.get("remember_me", False) is bool(remember_me)
    cookie = SimpleCookie(response.headers["set-cookie"])["access_token"]
    assert int(cookie["max-age"]) == lifetime
    assert cookie["httponly"] and cookie["secure"]
    assert cookie["samesite"] == "lax"
    assert cookie["path"] == "/"


@pytest.mark.anyio
async def test_remembered_session_survives_normal_expiry_and_renews_its_idle_window(session_client, auth_clock):
    login = await session_client.post("/login", data={
        "username": "remember_user", "password": "Password123!", "remember_me": "true",
    })
    assert login.status_code == 200
    auth_clock[0] += timedelta(minutes=auth_utils.ACCESS_TOKEN_EXPIRE_MINUTES + 1)
    response = await session_client.get("/users/me")
    assert response.status_code == 200
    claims = jwt.decode(response.cookies["access_token"], auth_utils.SECRET_KEY, algorithms=[auth_utils.ALGORITHM])
    assert claims["remember_me"] is True
    assert claims["exp"] == int((auth_clock[0] + timedelta(days=90)).timestamp())

    auth_clock[0] += timedelta(days=90, minutes=-1)
    assert (await session_client.get("/users/me")).status_code == 200
    auth_clock[0] += timedelta(days=90, seconds=1)
    assert (await session_client.get("/users/me")).status_code == 401


@pytest.mark.anyio
async def test_ordinary_session_still_expires_without_activity(session_client, auth_clock):
    login = await session_client.post("/login", data={"username": "normal_user", "password": "Password123!"})
    assert login.status_code == 200
    auth_clock[0] += timedelta(minutes=auth_utils.ACCESS_TOKEN_EXPIRE_MINUTES, seconds=1)
    assert (await session_client.get("/users/me")).status_code == 401


@pytest.mark.anyio
async def test_logout_removes_remembered_cookie_and_protected_access(session_client):
    login = await session_client.post("/login", data={
        "username": "remember_user", "password": "Password123!", "remember_me": "true",
    })
    assert login.status_code == 200
    response = await session_client.post("/logout")
    assert response.status_code == 200
    assert SimpleCookie(response.headers["set-cookie"])["access_token"]["max-age"] == "0"
    assert "access_token" not in session_client.cookies
    assert (await session_client.get("/users/me")).status_code == 401


@pytest.mark.anyio
async def test_login_without_remember_replaces_previous_long_session(session_client, auth_clock):
    remembered = await session_client.post("/login", data={
        "username": "remember_user", "password": "Password123!", "remember_me": "true",
    })
    assert remembered.status_code == 200
    ordinary = await session_client.post("/login", data={"username": "remember_user", "password": "Password123!"})
    assert ordinary.status_code == 200
    response = await session_client.get("/users/me")
    claims = jwt.decode(response.cookies["access_token"], auth_utils.SECRET_KEY, algorithms=[auth_utils.ALGORITHM])
    assert claims.get("remember_me", False) is False
    assert claims["exp"] == int(auth_clock[0].timestamp()) + auth_utils.ACCESS_TOKEN_EXPIRE_MINUTES * 60


@pytest.mark.anyio
async def test_remembered_lifetime_uses_server_configuration(session_client, auth_clock, monkeypatch):
    monkeypatch.setattr(auth_utils, "REMEMBER_ME_EXPIRE_DAYS", 14)
    response = await session_client.post("/login", data={
        "username": "remember_user", "password": "Password123!", "remember_me": "true",
    })
    assert response.status_code == 200
    claims = jwt.decode(response.cookies["access_token"], auth_utils.SECRET_KEY, algorithms=[auth_utils.ALGORITHM])
    assert claims["exp"] == int((auth_clock[0] + timedelta(days=14)).timestamp())
    assert SimpleCookie(response.headers["set-cookie"])["access_token"]["max-age"] == str(14 * 86400)


@pytest.mark.anyio
async def test_profile_update_preserves_remembered_session(session_client, auth_clock, monkeypatch):
    login = await session_client.post("/login", data={
        "username": "remember_user", "password": "Password123!", "remember_me": "true",
    })
    assert login.status_code == 200
    monkeypatch.setattr(auth_utils.UserRepository, "get_last_user_update", AsyncMock(return_value=None))
    monkeypatch.setattr(
        auth_utils.UserRepository, "update_user_email_username",
        AsyncMock(return_value=SimpleNamespace(verified=True)),
    )
    response = await session_client.post("/users/update", json={
        "username": "new_name", "email": "remember_user@example.com",
    })
    assert response.status_code == 200
    claims = jwt.decode(response.cookies["access_token"], auth_utils.SECRET_KEY, algorithms=[auth_utils.ALGORITHM])
    assert claims["remember_me"] is True
    auth_clock[0] += timedelta(hours=2)
    assert (await session_client.get("/users/me")).status_code == 200


@pytest.mark.anyio
async def test_existing_token_without_remember_claim_renews_as_short_session(session_client, auth_clock):
    token = jwt.encode(
        {"sub": "existing@example.com", "exp": int((auth_clock[0] + timedelta(minutes=30)).timestamp())},
        auth_utils.SECRET_KEY, algorithm=auth_utils.ALGORITHM,
    )
    response = await session_client.get("/users/me", headers={"Cookie": f"access_token={token}"})
    assert response.status_code == 200
    claims = jwt.decode(response.cookies["access_token"], auth_utils.SECRET_KEY, algorithms=[auth_utils.ALGORITHM])
    assert claims["remember_me"] is False
    assert claims["exp"] == int(auth_clock[0].timestamp()) + auth_utils.ACCESS_TOKEN_EXPIRE_MINUTES * 60


@pytest.mark.anyio
async def test_invalid_signature_cannot_enable_remembered_session(session_client, auth_clock):
    token = jwt.encode(
        {"sub": "existing@example.com", "remember_me": True,
         "exp": int((auth_clock[0] + timedelta(days=90)).timestamp())},
        "wrong-signing-key", algorithm=auth_utils.ALGORITHM,
    )
    response = await session_client.get("/users/me", headers={"Cookie": f"access_token={token}"})
    assert response.status_code == 401
    assert "access_token" not in response.cookies


@pytest.mark.anyio
async def test_register_user(async_client):
    random_suffix = str(uuid.uuid4())[:8]
    user_data = {
        "username": f"test_auth_{random_suffix}",
        "email": f"test_auth_{random_suffix}@example.com",
        "password": "Password123!"
    }
    response = await async_client.post("/register", json=user_data)
    assert response.status_code == 200
    assert response.json()["ok"] is True

@pytest.mark.anyio
async def test_login_user(async_client):
    # Ensure user exists (if running independently)
    user_data = {
        "username": "test_login_user",
        "email": "test_login@example.com",
        "password": "Password123!"
    }
    await async_client.post("/register", json=user_data)

    login_data = {
        "username": "test_login_user",
        "password": "Password123!"
    }
    response = await async_client.post("/login", data=login_data)
    assert response.status_code == 200
    assert "access_token" in response.cookies
    data = response.json()
    assert data["username"] == "test_login_user"

@pytest.mark.anyio
async def test_get_me_protected(auth_client):
    response = await auth_client.get("/users/me")
    assert response.status_code == 200
    data = response.json()
    assert data["username"] == "pytest_user"


@pytest.mark.anyio
async def test_register_sends_verification_email_and_creates_unverified_user(async_client, monkeypatch):
    captured_register = {}
    sent_emails = []

    async def fake_register_user(self, user, *, verified: bool = False):
        captured_register["verified"] = verified
        return SimpleNamespace(
            id=42,
            username=user.username,
            email=user.email,
            hashed_password="hash",
            is_admin=False,
            verified=verified,
        )

    async def fake_send_email(mail_client, message, *, template_name=None):
        sent_emails.append((message, template_name))
        return True

    monkeypatch.setattr("db.repositories.user.UserRepository.register_user", fake_register_user)
    monkeypatch.setattr("users.utils.send_email_safe", fake_send_email)

    response = await async_client.post(
        "/register",
        json={"username": "new_explorer", "email": "explorer@example.online", "password": "Password123!"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["ok"] is True
    assert body["requires_verification"] is True
    assert captured_register["verified"] is False
    assert len(sent_emails) == 1
    message, template_name = sent_emails[0]
    assert template_name == "verification_email.html"
    assert message.subject == "Verify your Countrydle email"
    assert "/api/verify-email?token=" in message.template_body["verification_url"]


@pytest.mark.anyio
async def test_login_blocks_unverified_password_user_and_google_only_password_attempt(async_client, monkeypatch):
    async def get_unverified(self, username):
        return SimpleNamespace(
            id=2,
            username=username,
            email=f"{username}@example.com",
            hashed_password="hash",
            is_admin=False,
            verified=False,
        )

    monkeypatch.setattr("db.repositories.user.UserRepository.get_user", get_unverified)
    resp = await async_client.post("/login", data={"username": "unverified_user", "password": "Password123!"})
    assert resp.status_code == 403
    assert "not verified" in resp.json()["detail"].lower()

    async def get_google_only(self, username):
        return SimpleNamespace(
            id=3,
            username=username,
            email=f"{username}@example.com",
            hashed_password=None,
            is_admin=False,
            verified=True,
        )

    monkeypatch.setattr("db.repositories.user.UserRepository.get_user", get_google_only)
    resp_google = await async_client.post("/login", data={"username": "google_user", "password": "Password123!"})
    assert resp_google.status_code == 400


@pytest.mark.anyio
async def test_google_signin_new_user_is_auto_verified_and_receives_welcome_email(session_client, monkeypatch):
    sent_emails = []

    async def fake_get_by_email(self, email):
        return None

    async def fake_register_by_google(self, token_info):
        return SimpleNamespace(
            id=99,
            username=None,
            email=token_info["email"],
            hashed_password=None,
            is_admin=False,
            verified=True,
        )

    async def fake_send_email(mail_client, message, *, template_name=None):
        sent_emails.append((message, template_name))
        return True

    monkeypatch.setattr(
        "app.verify_google_token",
        lambda _: {"email": "newgoogle@example.com", "given_name": "Alex"},
    )
    monkeypatch.setattr("db.repositories.user.UserRepository.get_by_email", fake_get_by_email)
    monkeypatch.setattr("db.repositories.user.UserRepository.register_by_google", fake_register_by_google)
    monkeypatch.setattr("users.utils.send_email_safe", fake_send_email)

    response = await session_client.post("/google-signin", json={"credential": "google-token"})
    assert response.status_code == 200
    assert "access_token" in response.cookies
    assert len(sent_emails) == 1
    message, template_name = sent_emails[0]
    assert template_name == "google_login_alert.html"
    assert message.subject == "Welcome to Countrydle!"
    assert message.template_body["username"] == "Alex"


@pytest.mark.anyio
async def test_google_signin_existing_user_does_not_resend_welcome_email(session_client, monkeypatch):
    sent_emails = []

    async def fake_send_email(mail_client, message, *, template_name=None):
        sent_emails.append((message, template_name))
        return True

    monkeypatch.setattr("app.verify_google_token", lambda _: {"email": "existing@example.com"})
    monkeypatch.setattr("users.utils.send_email_safe", fake_send_email)

    response = await session_client.post("/google-signin", json={"credential": "google-token"})
    assert response.status_code == 200
    assert sent_emails == []


@pytest.mark.anyio
async def test_verify_email_endpoint_and_resend_verification(async_client, monkeypatch):
    sent_emails = []
    verified_emails = []

    async def fake_verify_user_email(self, email):
        verified_emails.append(email)
        return SimpleNamespace(username="new_explorer", email=email, verified=True)

    async def fake_send_email(mail_client, message, *, template_name=None):
        sent_emails.append((message, template_name))
        return True

    async def fake_get_by_identifier(self, identifier):
        if identifier == "pending@example.com":
            return SimpleNamespace(
                id=10,
                username="pending_user",
                email="pending@example.com",
                hashed_password="hash",
                verified=False,
            )
        if identifier == "google@example.com":
            return SimpleNamespace(
                id=11,
                username=None,
                email="google@example.com",
                hashed_password=None,
                verified=True,
            )
        return None

    monkeypatch.setattr("db.repositories.user.UserRepository.verify_user_email", fake_verify_user_email)
    monkeypatch.setattr("db.repositories.user.UserRepository.get_by_username_or_email", fake_get_by_identifier)
    monkeypatch.setattr("users.utils.send_email_safe", fake_send_email)

    token = auth_utils.create_verification_token("pending@example.com")
    ok_resp = await async_client.get(f"/verify-email?token={token}")
    assert ok_resp.status_code == 200
    assert "Email Verification Successful" in ok_resp.text
    assert verified_emails == ["pending@example.com"]

    bad_resp = await async_client.get("/verify-email?token=not-a-real-token")
    assert bad_resp.status_code == 400

    # Resend for unverified password user -> sends email
    r1 = await async_client.post("/resend-verification", json={"identifier": "pending@example.com"})
    assert r1.status_code == 200
    assert len(sent_emails) == 1

    # Resend for Google/verified user or unknown user -> returns 200 without sending
    r2 = await async_client.post("/resend-verification", json={"identifier": "google@example.com"})
    r3 = await async_client.post("/resend-verification", json={"identifier": "nobody@example.com"})
    assert r2.status_code == 200
    assert r3.status_code == 200
    assert len(sent_emails) == 1


