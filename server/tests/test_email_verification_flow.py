"""Tests for mandatory email verification, disposable-domain blocking, and flagged accounts."""
from __future__ import annotations

from datetime import datetime
from unittest.mock import AsyncMock

import pytest
import pytest_asyncio
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

import app as app_module
from app import app
from db import get_db
from db.base import Base
from db.models.user import AccountUpdate, User
from db.repositories.user import UserRepository
from users import utils as auth_utils
from utils.email_validation import is_blocked_email_domain, validate_deliverable_email


@pytest.mark.parametrize(
    "email,blocked",
    [
        ("fake@gowno.com", True),
        ("temp@advarm.com", True),
        ("sub@sub.mailinator.com", True),
        ("abc@yopmail.com", True),
        ("bad@test.invalid", True),
        ("real@gmail.com", False),
        ("jan@onet.pl", False),
        ("kasia@adres.pl", False),
        ("s27664@pjwstk.edu.pl", False),
        ("ci@example.com", False),
    ],
)
def test_email_domain_blocking(email, blocked):
    assert is_blocked_email_domain(email) is blocked
    if blocked:
        with pytest.raises(HTTPException) as exc:
            validate_deliverable_email(email)
        assert exc.value.status_code == 400
    else:
        validate_deliverable_email(email)


@pytest_asyncio.fixture
async def verification_client(monkeypatch):
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async def override_get_db():
        async with session_factory() as session:
            yield session

    previous = app.dependency_overrides.copy()
    app.dependency_overrides[get_db] = override_get_db
    app_module._resend_cooldowns.clear()
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="https://test") as client:
            yield client, session_factory
    finally:
        app.dependency_overrides = previous
        app_module._resend_cooldowns.clear()
        await engine.dispose()


@pytest.mark.real_database
@pytest.mark.asyncio
async def test_register_verify_login_and_resend_flow(verification_client, monkeypatch):
    client, session_factory = verification_client
    sent_to: list[str] = []

    async def fake_send(user, background_tasks):
        sent_to.append(user.email)

    monkeypatch.setattr("app.send_verification_email", fake_send)

    # Blocked disposable domain is rejected without creating a user or sending email.
    bad = await client.post(
        "/register",
        json={"username": "tempuser", "email": "abc@mailinator.com", "password": "Password123!"},
    )
    assert bad.status_code == 400
    assert sent_to == []

    # Real signup starts unverified and sends verification email.
    reg = await client.post(
        "/register",
        json={"username": "alice", "email": "alice@gmail.com", "password": "Password123!"},
    )
    assert reg.status_code == 200
    assert reg.json()["verification_required"] is True
    assert sent_to == ["alice@gmail.com"]

    # Login is blocked until verified.
    blocked_login = await client.post(
        "/login",
        data={"username": "alice", "password": "Password123!"},
    )
    assert blocked_login.status_code == 400
    assert "not verified" in blocked_login.json()["detail"].lower()

    # Resend works once, then respects cooldown; unknown users return identical generic response.
    r1 = await client.post("/resend-verification", json={"identifier": "alice"})
    r2 = await client.post("/resend-verification", json={"identifier": "alice"})
    r_unknown = await client.post("/resend-verification", json={"identifier": "nobody"})
    assert r1.status_code == r2.status_code == r_unknown.status_code == 200
    assert r1.json() == r_unknown.json()
    assert sent_to == ["alice@gmail.com", "alice@gmail.com"]

    # Clicking verify link activates account and lets user sign in.
    token = auth_utils.create_verification_token("alice@gmail.com")
    verify_res = await client.get(f"/verify-email?token={token}")
    assert verify_res.status_code == 200

    ok_login = await client.post(
        "/login",
        data={"username": "alice", "password": "Password123!"},
    )
    assert ok_login.status_code == 200
    assert ok_login.json()["verified"] is True
    assert ok_login.json()["email_update_required"] is False

    async with session_factory() as session:
        user = (await session.scalars(select(User).where(User.username == "alice"))).one()
        assert user.verified is True
        assert user.email_update_required is False


@pytest.mark.real_database
@pytest.mark.asyncio
async def test_flagged_temp_email_account_update_and_verify_flow(verification_client, monkeypatch):
    client, session_factory = verification_client
    sent_to: list[str] = []

    async def fake_send(user, background_tasks):
        sent_to.append(user.email)

    monkeypatch.setattr("users.send_verification_email", fake_send)
    monkeypatch.setattr("app.send_verification_email", fake_send)

    async with session_factory() as session:
        flagged = User(
            username="oldplayer",
            email="old@gowno.com",
            hashed_password=User.hash_password("Password123!"),
            verified=True,
            email_update_required=True,
        )
        session.add(flagged)
        await session.flush()
        # Recent AccountUpdate within 30 days must NOT block required email replacement.
        session.add(
            AccountUpdate(
                user_id=flagged.id,
                username="oldplayer",
                email="previous@gowno.com",
                added_date=datetime.now(),
            )
        )
        await session.commit()

    # Never send resend-verification to flagged temp addresses.
    await client.post("/resend-verification", json={"identifier": "oldplayer"})
    assert sent_to == []

    # Existing flagged user can log in and receives email_update_required=True.
    login_res = await client.post(
        "/login",
        data={"username": "oldplayer", "password": "Password123!"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["email_update_required"] is True

    # Keeping the same flagged email is rejected.
    same_res = await client.post(
        "/users/update",
        json={"username": "oldplayer", "email": "old@gowno.com"},
    )
    assert same_res.status_code == 400

    # Replacing with another temp email is rejected.
    temp_res = await client.post(
        "/users/update",
        json={"username": "oldplayer", "email": "new@advarm.com"},
    )
    assert temp_res.status_code == 400
    assert sent_to == []

    # Replacing with a real email bypasses cooldown, sends email to the NEW address, and clears cookie.
    ok_res = await client.post(
        "/users/update",
        json={"username": "oldplayer", "email": "real.player@gmail.com"},
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["email_sent"] is True
    assert ok_res.json()["email"] == "real.player@gmail.com"
    assert sent_to == ["real.player@gmail.com"]

    # Must verify the NEW email before logging in again.
    blocked = await client.post(
        "/login",
        data={"username": "oldplayer", "password": "Password123!"},
    )
    assert blocked.status_code == 400

    token = auth_utils.create_verification_token("real.player@gmail.com")
    assert (await client.get(f"/verify-email?token={token}")).status_code == 200

    after_verify = await client.post(
        "/login",
        data={"username": "oldplayer", "password": "Password123!"},
    )
    assert after_verify.status_code == 200
    assert after_verify.json()["verified"] is True
    assert after_verify.json()["email_update_required"] is False
    assert after_verify.json()["email"] == "real.player@gmail.com"


@pytest.mark.real_database
@pytest.mark.asyncio
async def test_google_signin_passes_non_null_username_and_stays_verified(verification_client, monkeypatch):
    client, _ = verification_client
    captured_tasks = []

    def capture_add_task(self, func, message, **kwargs):
        captured_tasks.append((message, kwargs))

    monkeypatch.setattr("app.verify_google_token", lambda _: {"email": "googleuser@gmail.com"})
    monkeypatch.setattr("fastapi.BackgroundTasks.add_task", capture_add_task)

    res = await client.post("/google-signin", json={"credential": "tok"})
    assert res.status_code == 200
    assert res.json()["verified"] is True
    assert res.json()["email_update_required"] is False
    assert len(captured_tasks) == 1
    msg, kwargs = captured_tasks[0]
    assert msg.template_body["username"] == "there"
    assert kwargs["html_template"] == "google_login_alert.html"
    assert kwargs["plain_template"] == "google_login_alert.txt"
