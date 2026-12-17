from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from db import get_db
from db.models.user import User
from db.models.user_message import UserMessage
from schemas.user_message import (
    AdminCreateUserMessageRequest,
    AdminUserMessageItem,
    AdminUserMessagesResponse,
)
from users.utils import get_admin_user

router = APIRouter(prefix="/messages", tags=["admin-messages"])


@router.post("", response_model=AdminUserMessageItem, status_code=status.HTTP_201_CREATED)
async def create_admin_user_message(
    payload: AdminCreateUserMessageRequest,
    admin: User = Depends(get_admin_user),
    session: AsyncSession = Depends(get_db),
):
    recipient = await session.get(User, payload.recipient_user_id)
    if recipient is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    message = UserMessage(
        recipient_user_id=payload.recipient_user_id,
        sender_user_id=admin.id,
        title=payload.title,
        body=payload.body,
        severity=payload.severity,
    )
    session.add(message)
    await session.commit()
    await session.refresh(message)

    return AdminUserMessageItem(
        id=message.id,
        recipient_user_id=message.recipient_user_id,
        recipient_username=recipient.username or recipient.email,
        sender_user_id=message.sender_user_id,
        sender_username=admin.username or admin.email,
        title=message.title,
        body=message.body,
        severity=message.severity,
        created_at=message.created_at,
        read_at=message.read_at,
    )


@router.get("", response_model=AdminUserMessagesResponse)
async def list_admin_user_messages(
    user_id: Optional[int] = Query(None, ge=1),
    limit: int = Query(50, ge=1, le=200),
    admin: User = Depends(get_admin_user),
    session: AsyncSession = Depends(get_db),
):
    recipient_user = aliased(User)
    sender_user = aliased(User)

    count_stmt = select(func.count(UserMessage.id))
    stmt = (
        select(
            UserMessage,
            recipient_user.username.label("recipient_username"),
            recipient_user.email.label("recipient_email"),
            sender_user.username.label("sender_username"),
            sender_user.email.label("sender_email"),
        )
        .join(recipient_user, recipient_user.id == UserMessage.recipient_user_id)
        .outerjoin(sender_user, sender_user.id == UserMessage.sender_user_id)
    )

    if user_id is not None:
        count_stmt = count_stmt.where(UserMessage.recipient_user_id == user_id)
        stmt = stmt.where(UserMessage.recipient_user_id == user_id)

    total = (await session.execute(count_stmt)).scalar() or 0
    rows = (
        await session.execute(
            stmt.order_by(desc(UserMessage.created_at), desc(UserMessage.id)).limit(limit)
        )
    ).all()

    messages = [
        AdminUserMessageItem(
            id=msg.id,
            recipient_user_id=msg.recipient_user_id,
            recipient_username=recipient_username or recipient_email,
            sender_user_id=msg.sender_user_id,
            sender_username=sender_username or sender_email,
            title=msg.title,
            body=msg.body,
            severity=msg.severity,
            created_at=msg.created_at,
            read_at=msg.read_at,
        )
        for msg, recipient_username, recipient_email, sender_username, sender_email in rows
    ]
    return AdminUserMessagesResponse(total=int(total), messages=messages)


@router.delete("/{message_id}")
async def delete_admin_user_message(
    message_id: int,
    admin: User = Depends(get_admin_user),
    session: AsyncSession = Depends(get_db),
):
    message = await session.get(UserMessage, message_id)
    if message is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")

    await session.delete(message)
    await session.commit()
    return {"deleted": True, "id": message_id}
