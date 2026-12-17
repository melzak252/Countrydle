"""Automated tests for admin-to-user direct messaging APIs."""
from types import SimpleNamespace

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app import app
from db import get_db
from db.models import User, UserMessage
from users.utils import get_admin_user, get_current_user

pytestmark = pytest.mark.anyio


class AsyncSQLiteSession:
    def __init__(self, session: Session):
        self._session = session

    async def execute(self, statement):
        return self._session.execute(statement)

    async def get(self, model, key):
        return self._session.get(model, key)

    def add(self, instance):
        self._session.add(instance)

    async def delete(self, instance):
        self._session.delete(instance)

    async def commit(self):
        self._session.commit()

    async def refresh(self, instance):
        self._session.refresh(instance)


@pytest.fixture
def message_db():
    engine = create_engine("sqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def _fk_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    User.__table__.create(engine)
    UserMessage.__table__.create(engine)
    sync_session = Session(engine)
    sync_session.add_all(
        [
            User(id=1, username="admin_user", email="admin@example.com", verified=True, is_admin=True),
            User(id=2, username="player_one", email="one@example.com", verified=True, is_admin=False),
            User(id=3, username="player_two", email="two@example.com", verified=True, is_admin=False),
        ]
    )
    sync_session.commit()
    async_session = AsyncSQLiteSession(sync_session)

    async def override_get_db():
        yield async_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield sync_session
    finally:
        app.dependency_overrides.clear()
        sync_session.close()
        engine.dispose()


async def test_admin_send_list_filter_delete_and_validation(message_db):
    admin = SimpleNamespace(id=1, username="admin_user", email="admin@example.com", is_admin=True)
    app.dependency_overrides[get_admin_user] = lambda: admin

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # Unknown recipient returns 404
        missing_user = await client.post(
            "/admin/messages",
            json={"recipient_user_id": 999, "title": "Hello", "body": "Body", "severity": "info"},
        )
        assert missing_user.status_code == 404

        # Blank title/body or bad severity rejected with 422
        bad_title = await client.post(
            "/admin/messages",
            json={"recipient_user_id": 2, "title": "   ", "body": "Body", "severity": "info"},
        )
        assert bad_title.status_code == 422

        bad_body = await client.post(
            "/admin/messages",
            json={"recipient_user_id": 2, "title": "Notice", "body": "   ", "severity": "info"},
        )
        assert bad_body.status_code == 422

        bad_severity = await client.post(
            "/admin/messages",
            json={"recipient_user_id": 2, "title": "Notice", "body": "Body", "severity": "critical"},
        )
        assert bad_severity.status_code == 422

        # Send info message to player_one and warning to player_two
        first = await client.post(
            "/admin/messages",
            json={
                "recipient_user_id": 2,
                "title": "Session merged",
                "body": "We connected your guest session.",
                "severity": "info",
            },
        )
        assert first.status_code == 201
        first_data = first.json()
        assert first_data["recipient_username"] == "player_one"
        assert first_data["sender_username"] == "admin_user"
        assert first_data["severity"] == "info"
        assert first_data["read_at"] is None

        second = await client.post(
            "/admin/messages",
            json={
                "recipient_user_id": 3,
                "title": "Fair play reminder",
                "body": "Please avoid replaying guest answers.",
                "severity": "warning",
            },
        )
        assert second.status_code == 201
        second_data = second.json()
        assert second_data["severity"] == "warning"

        # List all messages (newest first)
        all_resp = await client.get("/admin/messages")
        assert all_resp.status_code == 200
        assert all_resp.json()["total"] == 2
        assert [m["id"] for m in all_resp.json()["messages"]] == [second_data["id"], first_data["id"]]

        # Filter by user_id
        filtered = await client.get("/admin/messages", params={"user_id": 2})
        assert filtered.status_code == 200
        assert filtered.json()["total"] == 1
        assert filtered.json()["messages"][0]["id"] == first_data["id"]

        # Delete unknown -> 404, existing -> 200
        assert (await client.delete("/admin/messages/9999")).status_code == 404
        deleted = await client.delete(f"/admin/messages/{first_data['id']}")
        assert deleted.status_code == 200
        assert deleted.json() == {"deleted": True, "id": first_data["id"]}

        remaining = await client.get("/admin/messages")
        assert remaining.json()["total"] == 1


async def test_non_admin_forbidden_on_admin_messages(message_db):
    regular = message_db.get(User, 2)
    app.dependency_overrides[get_current_user] = lambda: regular

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res_get = await client.get("/admin/messages")
        res_post = await client.post(
            "/admin/messages",
            json={"recipient_user_id": 2, "title": "Hi", "body": "Test", "severity": "info"},
        )
        assert res_get.status_code == 403
        assert res_post.status_code == 403


async def test_recipient_inbox_unread_read_and_isolation(message_db):
    admin = SimpleNamespace(id=1, username="admin_user", email="admin@example.com", is_admin=True)
    player_one = SimpleNamespace(id=2, username="player_one", email="one@example.com", is_admin=False)
    player_two = SimpleNamespace(id=3, username="player_two", email="two@example.com", is_admin=False)

    app.dependency_overrides[get_admin_user] = lambda: admin
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        m1 = (
            await client.post(
                "/admin/messages",
                json={"recipient_user_id": 2, "title": "First", "body": "One", "severity": "info"},
            )
        ).json()
        m2 = (
            await client.post(
                "/admin/messages",
                json={"recipient_user_id": 2, "title": "Second", "body": "Two", "severity": "warning"},
            )
        ).json()
        m_other = (
            await client.post(
                "/admin/messages",
                json={"recipient_user_id": 3, "title": "Other", "body": "Secret", "severity": "info"},
            )
        ).json()

    app.dependency_overrides[get_current_user] = lambda: player_one
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        inbox = await client.get("/users/me/messages")
        assert inbox.status_code == 200
        data = inbox.json()
        assert data["unread_count"] == 2
        assert [m["id"] for m in data["messages"]] == [m2["id"], m1["id"]]
        assert data["messages"][0]["sender_username"] == "admin_user"

        # Single mark-read updates read_at and decrements unread_count, idempotent on repeat
        mark_one = await client.post(f"/users/me/messages/{m2['id']}/read")
        assert mark_one.status_code == 200
        first_read_at = mark_one.json()["read_at"]
        assert first_read_at is not None

        repeat_mark = await client.post(f"/users/me/messages/{m2['id']}/read")
        assert repeat_mark.status_code == 200
        assert repeat_mark.json()["read_at"] == first_read_at

        inbox_after_one = (await client.get("/users/me/messages")).json()
        assert inbox_after_one["unread_count"] == 1

        # Cross-user isolation: player_one cannot mark player_two's message read
        cross_read = await client.post(f"/users/me/messages/{m_other['id']}/read")
        assert cross_read.status_code == 404

        # Mark remaining unread messages read
        read_all = await client.post("/users/me/messages/read-all")
        assert read_all.status_code == 200
        assert read_all.json() == {"marked_read": 1}

        final_inbox = (await client.get("/users/me/messages")).json()
        assert final_inbox["unread_count"] == 0
        assert all(m["read_at"] is not None for m in final_inbox["messages"])

    app.dependency_overrides[get_current_user] = lambda: player_two
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        two_inbox = (await client.get("/users/me/messages")).json()
        assert two_inbox["unread_count"] == 1
        assert [m["id"] for m in two_inbox["messages"]] == [m_other["id"]]
