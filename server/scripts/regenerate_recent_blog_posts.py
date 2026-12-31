import argparse
import asyncio
from datetime import date
import logging
import os
import sys
from dotenv import load_dotenv
from sqlalchemy import desc, select

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env"))

# Initialize application module order before importing repositories to avoid circular imports.
import app as _app  # noqa: F401,E402

from db import AsyncSessionLocal  # noqa: E402
from db.models.blog import DailyBlogPost  # noqa: E402
from db.models.country import Country  # noqa: E402
from db.repositories.blog import BlogRepository  # noqa: E402
from schemas.blog import BlogPostUpdate  # noqa: E402
from utils.blog_generator import create_daily_blog_post  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


async def regenerate_recent(
    days_count: int = 14,
    *,
    fallback_only: bool = False,
    since_date: date | None = None,
):
    scope_desc = f"up to {days_count} daily blog posts"
    if fallback_only:
        scope_desc += " (fallback-only)"
    if since_date is not None:
        scope_desc += f" since {since_date.isoformat()}"
    logger.info(f"Starting regeneration of {scope_desc} with Gemini...")
    async with AsyncSessionLocal() as session:
        stmt = (
            select(
                DailyBlogPost.id,
                DailyBlogPost.date,
                DailyBlogPost.country_id,
                DailyBlogPost.updated_at,
                Country.name.label("country_name"),
            )
            .outerjoin(Country, Country.id == DailyBlogPost.country_id)
        )
        if fallback_only:
            stmt = stmt.where(DailyBlogPost.ai_assisted.is_(False))
        if since_date is not None:
            stmt = stmt.where(DailyBlogPost.date >= since_date)
        posts_res = await session.execute(stmt.order_by(desc(DailyBlogPost.date)).limit(days_count))
        posts = list(posts_res.all())
        engine = session.bind
    # Snapshot scalar values and release the read transaction before slow generation.
    logger.info(f"Found {len(posts)} posts to regenerate.")

    updated_count = 0
    fallback_count = 0
    error_count = 0
    for idx, post in enumerate(posts, 1):
        if not post.country_name:
            logger.warning(f"[{idx}/{len(posts)}] Country ID {post.country_id} not found, skipping.")
            continue
        logger.info(f"[{idx}/{len(posts)}] Regenerating post for {post.date} ({post.country_name})...")
        try:
            new_post = await create_daily_blog_post(engine, post.country_id, post.country_name, post.date)
            payload = {field: getattr(new_post, field) for field in BlogPostUpdate.model_fields}
            payload["ai_assisted"] = new_post.ai_assisted
            async with AsyncSessionLocal() as session:
                replaced = await BlogRepository(session).replace_generated(post.id, payload, post.updated_at)
            if not replaced:
                logger.warning(f"  Skipped {post.country_name}: article changed or was deleted during generation.")
                continue
            updated_count += 1
            if not new_post.ai_assisted:
                fallback_count += 1
            fun_facts = new_post.fun_facts or []
            fact_titles = ", ".join(f.get("title", "?") for f in fun_facts if isinstance(f, dict))
            logger.info(f"  ✓ Updated {post.country_name} (ai={new_post.ai_assisted}): '{new_post.title}'")
            logger.info(f"    Fun facts ({len(fun_facts)}): {fact_titles}")
        except Exception as e:
            error_count += 1
            logger.error(f"  ✗ Error regenerating {post.country_name}: {e}")
    logger.info(
        f"Done. updated={updated_count}, ai_fallback={fallback_count}, errors={error_count}"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Regenerate recent daily blog posts using Gemini.")
    parser.add_argument("--days", type=int, default=14, help="Max number of recent posts to regenerate (default: 14)")
    parser.add_argument("--fallback-only", action="store_true", help="Only regenerate posts with ai_assisted=False")
    parser.add_argument("--since", type=date.fromisoformat, default=None, help="Only regenerate posts on/after YYYY-MM-DD")
    args = parser.parse_args()
    asyncio.run(regenerate_recent(args.days, fallback_only=args.fallback_only, since_date=args.since))
