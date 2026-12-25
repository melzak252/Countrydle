import asyncio
import logging
from contextlib import asynccontextmanager

import users.crud as ucrud
from db import AsyncSessionLocal, get_engine

from db.models import *  # noqa: F403
from db.base import Base
from fastapi import FastAPI
from qdrant import close_qdrant_client, init_qdrant
from sqlalchemy.ext.asyncio import AsyncEngine
import utils
from friend_matches import start_workers, stop_workers
from countrydle.local_answering import DEFAULT_DB_PATH
from scripts.build_english_county_facts_sqlite import build as build_english_county_facts
from scripts.country_additions import provision_country_additions
from scripts.powiat_repairs import repair_powiat_historical_facts
from utils.ai_clients import close_ai_clients


async def init_models(engine: AsyncEngine):
    import os
    from alembic.config import Config
    from alembic import command

    alembic_cfg = Config("alembic.ini")
    db_url = os.getenv("DATABASE_URL")
    if db_url:
        db_url = db_url.replace("+asyncpg", "")
        alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    
    try:
        print("Starting database migrations...", flush=True)
        # Run in a thread to avoid blocking the event loop
        await asyncio.to_thread(command.upgrade, alembic_cfg, "head")
        print("Database migrations applied successfully.", flush=True)
    except Exception as e:
        print(f"Error applying migrations: {e}", flush=True)
        raise e


@asynccontextmanager
async def lifespan(app: FastAPI):
    engine = get_engine()
    try:
        await init_models(engine)
        await asyncio.to_thread(provision_country_additions, DEFAULT_DB_PATH.parent)
        await asyncio.to_thread(repair_powiat_historical_facts, DEFAULT_DB_PATH.parent)
        if not (DEFAULT_DB_PATH.parent / "english_county_facts.sqlite").is_file():
            await asyncio.to_thread(build_english_county_facts)

        async with AsyncSessionLocal() as session:
            await ucrud.add_base_permissions(session)
            await init_qdrant(session)
        await utils.purge_old_fallback_answers()

        utils.scheduler.start()
        asyncio.create_task(utils.generate_yesterday_blog_post())
        asyncio.create_task(utils.run_generate_continental_days())
        asyncio.create_task(utils.prewarm_daily_heraldry())
        asyncio.create_task(asyncio.to_thread(__import__, "slot_template_engine"))
        await start_workers()

        yield
    except ConnectionRefusedError:
        logging.error("Exiting application due to database connection failure.")
        await asyncio.sleep(10)
        raise
    except Exception as e:
        logging.error(f"Exiting application due to error: {e}", exc_info=True)
        raise e
    finally:
        try:
            logging.info("Shutting down application...")
            await stop_workers()
            utils.scheduler.shutdown(wait=True)
            close_qdrant_client()
            await asyncio.to_thread(close_ai_clients)
            await engine.dispose()
            logging.info("Application shutdown complete.")
        except Exception as e:
            logging.error(f"Error during shutdown: {e}")
