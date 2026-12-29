from datetime import datetime, timezone
from db import get_db
from db.models import User
from db.models.user_message import UserMessage
from schemas.user import ChangePassword, UserDisplay, UserUpdate
from schemas.user_message import UserMessageItem, UserMessagesResponse
from dotenv import load_dotenv
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from sqlalchemy import desc, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from db.repositories.user import UserRepository
from db.repositories.profile_statistics import ProfileStatisticsRepository
from schemas.statistics import UserProfileStatistics

from .utils import clear_access_cookie, get_current_user, send_verification_email

load_dotenv()
router = APIRouter()


@router.get("/me", response_model=UserDisplay)
async def read_users_me(
    user: User = Depends(get_current_user), session: AsyncSession = Depends(get_db)
):
    return user


@router.get("/me/messages", response_model=UserMessagesResponse)
async def list_my_messages(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
):
    rows = (
        await session.execute(
            select(UserMessage, User.username)
            .outerjoin(User, User.id == UserMessage.sender_user_id)
            .where(UserMessage.recipient_user_id == user.id)
            .order_by(desc(UserMessage.created_at), desc(UserMessage.id))
            .limit(50)
        )
    ).all()
    unread_count = (
        await session.execute(
            select(func.count(UserMessage.id)).where(
                UserMessage.recipient_user_id == user.id,
                UserMessage.read_at.is_(None),
            )
        )
    ).scalar() or 0

    messages = [
        UserMessageItem(
            id=msg.id,
            title=msg.title,
            body=msg.body,
            severity=msg.severity,
            sender_username=sender_username,
            created_at=msg.created_at,
            read_at=msg.read_at,
        )
        for msg, sender_username in rows
    ]
    return UserMessagesResponse(unread_count=int(unread_count), messages=messages)


@router.post("/me/messages/read-all")
async def mark_all_my_messages_read(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
):
    result = await session.execute(
        update(UserMessage)
        .where(
            UserMessage.recipient_user_id == user.id,
            UserMessage.read_at.is_(None),
        )
        .values(read_at=datetime.now(timezone.utc))
    )
    await session.commit()
    return {"marked_read": int(result.rowcount or 0)}


@router.post("/me/messages/{message_id}/read", response_model=UserMessageItem)
async def mark_my_message_read(
    message_id: int,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
):
    row = (
        await session.execute(
            select(UserMessage, User.username)
            .outerjoin(User, User.id == UserMessage.sender_user_id)
            .where(
                UserMessage.id == message_id,
                UserMessage.recipient_user_id == user.id,
            )
        )
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")

    msg, sender_username = row
    if msg.read_at is None:
        msg.read_at = datetime.now(timezone.utc)
        await session.commit()
        await session.refresh(msg)

    return UserMessageItem(
        id=msg.id,
        title=msg.title,
        body=msg.body,
        severity=msg.severity,
        sender_username=sender_username,
        created_at=msg.created_at,
        read_at=msg.read_at,
    )


@router.get("/{username}/stats", response_model=UserProfileStatistics)
async def get_user_stats_by_username(
    username: str,
    session: AsyncSession = Depends(get_db)
):
    user = await UserRepository(session).get_user(username)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    return await ProfileStatisticsRepository(session).get_user_profile_statistics(user)


@router.post("/update")
async def change_username(
    request: Request,
    updated_user: UserUpdate,
    response: Response,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
):
    last_update = await UserRepository(session).get_last_user_update(user.id)

    updated_user.username = updated_user.username.strip()
    updated_user.email = updated_user.email.strip()

    if not updated_user.username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Username cannot be empty!"
        )

    if len(updated_user.username) > 30:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username cannot be longer than 30 characters!",
        )

    if not updated_user.email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Email cannot be empty!"
        )

    if len(updated_user.email) > 100:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email cannot be longer than 100 characters!",
        )


    is_required_email_update = bool(getattr(user, "email_update_required", False))
    username_changed = (user.username or "") != updated_user.username
    if last_update is not None and not (is_required_email_update and not username_changed):
        raise HTTPException(
            status_code=400, detail="Username can only be changed once every 30 days."
        )

    up_user: User = await UserRepository(session).update_user_email_username(
        user.id, updated_user
    )
    if not up_user.verified:
        await send_verification_email(up_user, background_tasks)
        clear_access_cookie(response, request)
        return {
            "email_sent": True,
            "email": up_user.email,
            "message": "Email updated! Check your new inbox to verify your address before logging back in.",
        }


    return {"email_sent": False, "message": "Account updated successfully!"}


@router.post("/change/password")
async def change_username(
    password: ChangePassword,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
):
    password.password = password.password.strip()
    if not password.password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Password cannot be empty!"
        )

    if len(password.password) > 30:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password cannot be longer than 30 characters!",
        )

    updated_user = await UserRepository(session).change_password(
        user.id, password.password
    )
    return {"message": "Password changed successfully"}
