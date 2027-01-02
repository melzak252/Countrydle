from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from db.models.country_fact_change_log import CountryFactChangeLog


class CountryFactChangeLogRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_recent(self, limit: int) -> list[CountryFactChangeLog]:
        result = await self.session.execute(
            select(CountryFactChangeLog)
            .options(selectinload(CountryFactChangeLog.user))
            .order_by(CountryFactChangeLog.created_at.desc(), CountryFactChangeLog.id.desc())
            .limit(limit)
        )
        return list(result.scalars().all())
