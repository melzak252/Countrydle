from datetime import datetime, timedelta
import re
from fastapi import HTTPException
from sqlalchemy import and_, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from db.models import Permission, User, AccountUpdate
from schemas.user import UserCreate, UserUpdate
from db.models.countrydle import CountrydleState
from db.models.user import UserPoints
from utils.email_validation import validate_deliverable_email


EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")


class UserRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    @staticmethod
    def verify_password(password, db_password):
        return User.verify_password(password, db_password)

    async def get(self, uid) -> User | None:
        result = await self.session.execute(select(User).where(User.id == uid))

        return result.scalars().first()

    async def get_by_email(self, email: str) -> User | None:
        normalized = (email or "").strip().lower()
        result = await self.session.execute(
            select(User).where(func.lower(User.email) == normalized)
        )

        return result.scalars().first()

    async def get_by_username_or_email(self, identifier: str) -> User | None:
        cleaned = (identifier or "").strip()
        if not cleaned:
            return None
        result = await self.session.execute(
            select(User).where(
                or_(
                    User.username == cleaned,
                    func.lower(User.email) == cleaned.lower(),
                )
            )
        )
        return result.scalars().first()

    async def get_veified_user(self, uid) -> User | None:
        result = await self.session.execute(
            select(User).where(and_(User.id == uid, User.verified == True))
        )

        return result.scalars().first()

    async def get_all_verified_users(self):
        result = await self.session.execute(select(User).where(User.verified == True))

        return result.scalars().all()

    async def get_veified_user_by_username(self, username: str) -> User | None:
        result = await self.session.execute(
            select(User).where(and_(User.username == username, User.verified == True))
        )

        return result.scalars().first()

    async def get_user(self, username: str) -> User | None:
        result = await self.session.execute(
            select(User).where(User.username == username)
        )
        return result.scalars().first()

    async def get_user_points(self, uid) -> UserPoints | None:
        result = await self.session.execute(
            select(UserPoints).where(UserPoints.user_id == uid)
        )

        return result.scalars().first()

    async def register_user(self, user: UserCreate) -> User:
        username = user.username.strip()
        email = str(user.email).strip()

        if EMAIL_PATTERN.fullmatch(username):
            raise HTTPException(
                status_code=400, detail="Username cannot be an email address!"
            )

        if not EMAIL_PATTERN.fullmatch(email):
            raise HTTPException(
                status_code=400, detail="Email is not valid email address!"
            )

        validate_deliverable_email(email)

        result = await self.session.execute(
            select(User).where(User.username == username)
        )
        user_in_db = result.scalars().first()

        if user_in_db:
            raise HTTPException(status_code=400, detail="Username already taken!")

        result = await self.session.execute(
            select(User).where(func.lower(User.email) == email.lower())
        )
        user_in_db = result.scalars().first()

        if user_in_db:
            raise HTTPException(status_code=400, detail="Email already taken!")

        hashed_password = User.hash_password(user.password)
        new_user = User(
            username=username,
            email=email,
            hashed_password=hashed_password,
            verified=False,
            email_update_required=False,
        )
        self.session.add(new_user)
        await self.session.commit()
        await self.session.refresh(new_user)

        return new_user

    async def register_by_google(self, token_info: dict) -> User:
        user = await self.get_by_email(token_info["email"])
        if user:
            raise HTTPException(status_code=400, detail="Email already taken!")

        new_user = User(
            username=None,
            email=token_info["email"],
            verified=True,
            email_update_required=False,
        )
        self.session.add(new_user)
        await self.session.commit()
        await self.session.refresh(new_user)

        return new_user


    async def verify_user_email(self, email: str):
        result = await self.session.execute(
            select(User).where(func.lower(User.email) == (email or "").strip().lower())
        )

        user = result.scalars().first()
        if user is None:
            raise HTTPException(status_code=404, detail="User not found")
        user.verified = True
        if hasattr(user, "email_update_required"):
            user.email_update_required = False
        await self.session.commit()

        return user

    async def add_user_points(self, user_id: int) -> UserPoints:
        user_points = await self.get_user_points(user_id)
        if not user_points:
            new_points = UserPoints(user_id=user_id)
            self.session.add(new_points)
            await self.session.commit()
            await self.session.refresh(new_points)
            return new_points

        await self.session.commit()
        await self.session.refresh(user_points)

        return user_points

    async def update_points(self, user_id: int, state: CountrydleState):
        # Different puzzles can finish concurrently; their daily locks do not
        # serialize writes to this shared account total.
        statement = insert(UserPoints).values(
            user_id=user_id, points=state.points, streak=int(state.won),
        )
        await self.session.execute(statement.on_conflict_do_update(
            index_elements=[UserPoints.user_id],
            set_={
                "points": UserPoints.points + statement.excluded.points,
                "streak": UserPoints.streak + 1 if state.won else 0,
            },
        ))
        await self.session.commit()

    async def get_last_user_update(self, user_id: int) -> AccountUpdate | None:
        since = datetime.now() - timedelta(days=30)
        result = await self.session.execute(
            select(AccountUpdate)
            .filter(
                and_(AccountUpdate.added_date > since, AccountUpdate.user_id == user_id)
            )
            .order_by(AccountUpdate.added_date.desc())
        )
        return result.scalars().first()

    async def update_user_email_username(
        self, user_id: int, user_update: UserUpdate
    ) -> User:
        user = await self.get(user_id)
        new_email = str(user_update.email).strip()
        needs_email_update = bool(getattr(user, "email_update_required", False))
        same_email = user.email.strip().lower() == new_email.lower()

        if not EMAIL_PATTERN.fullmatch(new_email):
            raise HTTPException(
                status_code=400, detail="Email is not valid email address!"
            )

        if needs_email_update and same_email:
            raise HTTPException(
                status_code=400,
                detail="Please enter a new, permanent email address to replace your current one.",
            )

        if not same_email or needs_email_update:
            validate_deliverable_email(new_email)

        if not same_email and await self.get_by_email(new_email):
            raise HTTPException(status_code=400, detail="Email already taken!")

        # Check if username is already taken by another user
        if user_update.username:
            result = await self.session.execute(
                select(User).where(
                    and_(
                        User.username == user_update.username,
                        User.id != user_id
                    )
                )
            )
            if result.scalars().first():
                raise HTTPException(status_code=400, detail="Username already taken!")

        new_update = AccountUpdate(
            user_id=user_id, username=user.username or "New User", email=user.email
        )

        user.verified = same_email and not needs_email_update
        if hasattr(user, "email_update_required"):
            user.email_update_required = False
        user.username = user_update.username
        user.email = new_email

        self.session.add(user)
        self.session.add(new_update)

        await self.session.commit()
        await self.session.refresh(user)
        await self.session.refresh(new_update)

        return user


    async def change_password(self, user_id: int, password: str) -> User:
        user = await self.get(user_id)
        new_hashed_password = User.hash_password(password)
        user.hashed_password = new_hashed_password

        await self.session.commit()
        await self.session.refresh(user)

        return user


class PermissionRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get(self, pid: int) -> Permission | None:
        res = await self.session.execute(select(Permission).where(Permission.id == pid))

        return res.scalars().all()

    async def get_by_name(self, name: str) -> Permission | None:
        res = await self.session.execute(
            select(Permission).where(Permission.name.ilike(name))
        )

        return res.scalars().all()

    async def create_permission(self, name: str) -> Permission:
        perm = await self.get_by_name(name)
        if perm:
            raise HTTPException(
                status_code=400, detail=f"There is already permission with name {name}"
            )

        new_user = Permission(name=name)
        self.session.add(new_user)
        await self.session.commit()
        await self.session.refresh(new_user)

        return new_user
