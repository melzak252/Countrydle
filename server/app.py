from dotenv import load_dotenv

load_dotenv()

import asyncio
import logging
import time
import traceback

from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi_mail import MessageSchema
from utils.google import verify_google_token

import datetime
from datetime import datetime as _publisher_datetime, timezone
from utils.app import lifespan
from countrydle import router as countrydle_router
from powiatdle import router as powiatdle_router
from powiatdle.heraldry import regional_router as regional_symbols_router
from us_statedle import router as us_statedle_router
from wojewodztwodle import router as wojewodztwodle_router
from countydle import router as countydle_router
from continental import router as continental_router
from blog import router as blog_router
from flagdle import router as flagdle_router
from admin import router as admin_router
from answer_reports import router as answer_reports_router, admin_router as admin_answer_reports_router
from suggestions import router as suggestions_router, admin_router as admin_suggestions_router
from friend_matches import router as friend_matches_router
from patch_notes import router as patch_notes_router
from admin.template_divergences import router as template_divergences_router
from explore import router as explore_router
from stats import router as stats_router
from map_quiz import router as map_quiz_router
from world_challenge.routes import router as world_challenge_router
from atlas_link.routes import router as atlas_link_router
from db import get_db

from db.repositories.user import UserRepository
from schemas.user import GoogleSignIn, ResendVerificationRequest, UserCreate, UserDisplay
from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    Form,
    HTTPException,
    Request,
    Response,
    status,
)
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession
from users import router as users_router
from users.utils import (
    clear_access_cookie,
    set_access_cookie,
    send_verification_email,
    verify_email_token,
)

from utils.email import fm_noreply
from utils.email_validation import is_blocked_email_domain
from version import SERVER_VERSION
from utils.guest_session import get_guest_identity

_RESEND_COOLDOWN_SECONDS = 60.0
_resend_cooldowns: dict[str, float] = {}

app = FastAPI(lifespan=lifespan)

logger = logging.getLogger("countrydle")
logging.basicConfig(level=logging.INFO)


SOLO_STATE_PATHS = frozenset({
    "/countrydle/state",
    "/us_statedle/state",
    "/powiatdle/state",
    "/wojewodztwodle/state",
    "/countydle/state",
    "/flagdle/state",
    "/continental/europe/state",
    "/continental/asia/state",
    "/continental/africa/state",
    "/continental/americas/state",
    "/map-quiz/london_boroughs/daily",
    "/map-quiz/england_counties/daily",
    "/world-challenge/session",
    "/atlas-link/session",
})


@app.middleware("http")
async def initialize_guest_identity(request: Request, call_next):
    response = await call_next(request)
    if (
        request.method == "GET"
        and request.url.path in SOLO_STATE_PATHS
        and response.status_code == 200
    ):
        # Establish browser identity before parallel actions, not participation.
        get_guest_identity(request, response)
    return response


@app.middleware("http")
async def log_question_requests_and_errors(request: Request, call_next):
    """Log enough detail to debug local /question failures in Docker logs."""
    started_at = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception as exc:
        elapsed_ms = (time.perf_counter() - started_at) * 1000
        logger.error(
            "Unhandled error on %s %s after %.1fms: %s",
            request.method,
            request.url.path,
            elapsed_ms,
            repr(exc),
        )
        logger.error("%s", traceback.format_exc())

        # For question-asking endpoints, NEVER crash the game with a 500!
        if request.url.path.endswith("/question"):
            return JSONResponse(
                status_code=200,
                content={
                    "id": 0,
                    "original_question": "",
                    "question": "Question could not be verified.",
                    "valid": False,
                    "answer": None,
                    "explanation": "Unable to verify this question right now. Your turn was not deducted.",
                    "context": "error:handled",
                    "user": None,
                },
            )

        return JSONResponse(
            status_code=500,
            content={"detail": "An unexpected error occurred. Please try again."},
        )

    if request.url.path.endswith("/question") or response.status_code >= 500:
        elapsed_ms = (time.perf_counter() - started_at) * 1000
        logger.info(
            "Request: %s %s -> %s in %.1fms",
            request.method,
            request.url.path,
            response.status_code,
            elapsed_ms,
        )
    return response

# Register CORS last so it wraps HTTP middleware and decorates its error responses.

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:80",
        "http://localhost",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:80",
        "http://127.0.0.1",
    ],
    allow_origin_regex="https?://.*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error("Global exception caught on %s %s: %s", request.method, request.url.path, repr(exc))
    logger.error("%s", traceback.format_exc())
    if request.url.path.endswith("/question"):
        return JSONResponse(
            status_code=200,
            content={
                "id": 0,
                "original_question": "",
                "question": "Question could not be verified.",
                "valid": False,
                "answer": None,
                "explanation": "Unable to verify this question right now. Your turn was not deducted.",
                "context": "error:handled",
                "user": None,
            },
        )
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected error occurred. Please try again."},
    )

templates = Jinja2Templates(directory="templates")

app.mount("/static", StaticFiles(directory="templates"), name="static")

app.include_router(users_router, prefix="/users", tags=["users"])
app.include_router(countrydle_router, tags=["countrydle"])
app.include_router(powiatdle_router, tags=["powiatdle"])
app.include_router(regional_symbols_router)
app.include_router(us_statedle_router, tags=["us_statedle"])
app.include_router(wojewodztwodle_router, tags=["wojewodztwodle"])
app.include_router(countydle_router, tags=["countydle"])
app.include_router(continental_router, tags=["continental"])
app.include_router(flagdle_router, tags=["flagdle"])
app.include_router(blog_router)
app.include_router(admin_router)
app.include_router(answer_reports_router)
app.include_router(admin_answer_reports_router)
app.include_router(suggestions_router)
app.include_router(admin_suggestions_router)
app.include_router(friend_matches_router)
app.include_router(patch_notes_router)
app.include_router(template_divergences_router)
app.include_router(explore_router)
app.include_router(stats_router)
app.include_router(map_quiz_router)
app.include_router(world_challenge_router)
app.include_router(atlas_link_router)



@app.get("/")
async def root():
    return {"message": "Welcome to the Game API!"}


@app.get("/version")
async def get_version():
    return {"version": SERVER_VERSION}


@app.get("/sitemap.xml", response_class=Response)
async def dynamic_sitemap(session: AsyncSession = Depends(get_db)):
    """Generate the public sitemap from public routes and published blog records."""
    from xml.sax.saxutils import escape

    from db.models.blog import DailyBlogPost
    from db.repositories.blog import indexable_post_conditions
    from sqlalchemy import desc, select

    posts = []
    try:
        res = await session.execute(
            select(DailyBlogPost.slug, DailyBlogPost.updated_at, DailyBlogPost.created_at)
            .where(*indexable_post_conditions(_publisher_datetime.now(timezone.utc).date()))
            .order_by(desc(DailyBlogPost.date))
        )
        posts = res.all()
    except Exception as exc:
        logger.warning("Could not fetch blog posts for sitemap: %s", exc)

    urls_xml = [
        "<url><loc>https://countrydle.online/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>",
        "<url><loc>https://countrydle.online/explore</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>",
        "<url><loc>https://countrydle.online/explore/modes/countrydle</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>",
        "<url><loc>https://countrydle.online/explore/modes/flagdle</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>",
        "<url><loc>https://countrydle.online/explore/modes/europe</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>",
        "<url><loc>https://countrydle.online/explore/modes/asia</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>",
        "<url><loc>https://countrydle.online/explore/modes/africa</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>",
        "<url><loc>https://countrydle.online/explore/modes/americas</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>",
        "<url><loc>https://countrydle.online/explore/modes/us-states</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>",
        "<url><loc>https://countrydle.online/explore/modes/wojewodztwa</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>",
        "<url><loc>https://countrydle.online/explore/modes/powiaty</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>",
        "<url><loc>https://countrydle.online/guides</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>",
        "<url><loc>https://countrydle.online/guides/optimal-binary-split-world-geography</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>",
        "<url><loc>https://countrydle.online/guides/tricky-geography-edge-cases</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>",
        "<url><loc>https://countrydle.online/guides/polish-powiat-heraldry-guide</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>",
        "<url><loc>https://countrydle.online/guides/us-state-deduction-hydrology-and-borders</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>",
        "<url><loc>https://countrydle.online/guides/vexillology-proportions-and-color-families</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>",
        "<url><loc>https://countrydle.online/guides/deterministic-geography-verification</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>",
        "<url><loc>https://countrydle.online/blog</loc><changefreq>daily</changefreq><priority>0.9</priority></url>",
        "<url><loc>https://countrydle.online/how-it-works</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>",
        "<url><loc>https://countrydle.online/about</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>",
        "<url><loc>https://countrydle.online/faq</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>",
        "<url><loc>https://countrydle.online/contact</loc><changefreq>monthly</changefreq><priority>0.7</priority></url>",
        "<url><loc>https://countrydle.online/privacy-policy</loc><changefreq>monthly</changefreq><priority>0.5</priority></url>",
        "<url><loc>https://countrydle.online/terms</loc><changefreq>monthly</changefreq><priority>0.5</priority></url>",
        "<url><loc>https://countrydle.online/cookie-policy</loc><changefreq>monthly</changefreq><priority>0.5</priority></url>",
    ]
    for post in posts:
        last_modified = post.updated_at or post.created_at
        if last_modified is not None:
            if last_modified.tzinfo is None:
                last_modified = last_modified.replace(tzinfo=timezone.utc)
            last_modified = last_modified.astimezone(timezone.utc)
        lastmod_xml = (
            f"<lastmod>{escape(last_modified.isoformat())}</lastmod>"
            if last_modified is not None else ""
        )
        urls_xml.append(
            f"<url><loc>https://countrydle.online/blog/{escape(post.slug)}</loc>"
            f"{lastmod_xml}"
            "<changefreq>monthly</changefreq><priority>0.8</priority></url>"
        )

    xml_content = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  ' + "\n  ".join(urls_xml) + "\n</urlset>"
    return Response(content=xml_content, media_type="application/xml")

@app.get("/cache-stats")
async def get_cache_stats() -> dict[str, int | float | str]:
    """Return process-local lookup counters and the persistent SQLite plan count."""
    from utils.plan_cache import plan_cache
    return await asyncio.to_thread(plan_cache.stats)



@app.get("/time")
async def get_server_time():
    """Returns the current server time and the time until the next midnight (UTC)"""
    now = datetime.datetime.now(datetime.timezone.utc)
    tomorrow = now + datetime.timedelta(days=1)
    next_midnight = datetime.datetime(
        year=tomorrow.year,
        month=tomorrow.month,
        day=tomorrow.day,
        hour=0,
        minute=0,
        second=0,
        microsecond=0,
        tzinfo=datetime.timezone.utc
    )
    
    # If the server uses local time for date.today(), we should probably use local time here too.
    # However, standard practice is usually UTC. 
    # Let's check if date.today() is timezone aware. It usually returns local date.
    # If the server is running in UTC (which it likely is in Docker), then UTC is correct.
    
    return {
        "server_time": now.isoformat(),
        "next_game_at": next_midnight.isoformat()
    }


@app.post("/login", response_model=UserDisplay)
async def login(
    request: Request,
    response: Response,
    form_data: OAuth2PasswordRequestForm = Depends(),
    session: AsyncSession = Depends(get_db),
    remember_me: bool = Form(False),
):
    user = await UserRepository(session).get_user(form_data.username)

    if not user or not UserRepository.verify_password(
        form_data.password, user.hashed_password
    ):
        raise HTTPException(status_code=400, detail="Incorrect username or password")

    if not user.verified:
        raise HTTPException(
            status_code=400,
            detail="Your email is not verified yet. Please check your inbox and verify your email before logging in.",
        )

    set_access_cookie(response, request, user.email, remember_me=remember_me)

    return user



@app.post("/google-signin", response_model=UserDisplay)
async def google_signin(
    request: Request,
    credential: GoogleSignIn,
    response: Response,
    background_tasks: BackgroundTasks,
    session: AsyncSession = Depends(get_db),
):
    token_info = verify_google_token(credential.credential)
    user = await UserRepository(session).get_by_email(token_info["email"])

    if not user:
        user = await UserRepository(session).register_by_google(token_info)
        message = MessageSchema(
            subject="New Google sign-in to your Countrydle account",
            recipients=[user.email],  # List of recipients
            # fastapi-mail attaches message.subtype first and alternative second; RFC 2046 displays the last part.
            subtype="plain",
            template_body={"username": user.username or "there"},
        )
        background_tasks.add_task(
            fm_noreply.send_message,
            message,
            html_template="google_login_alert.html",
            plain_template="google_login_alert.txt",
        )
    elif not user.verified and not getattr(user, "email_update_required", False):
        # Google has already verified ownership of this email address.
        user.verified = True
        await session.commit()

    set_access_cookie(response, request, user.email, remember_me=credential.remember_me)
    return user



@app.post("/logout", status_code=status.HTTP_200_OK)
async def logout(request: Request, response: Response):
    clear_access_cookie(response, request)
    return {"success": True}


@app.post("/register")
async def register(
    user: UserCreate,
    background_tasks: BackgroundTasks,
    session: AsyncSession = Depends(get_db),
):
    new_user = await UserRepository(session).register_user(user=user)
    await send_verification_email(new_user, background_tasks)
    return {
        "message": "Account created! Please check your email to verify your address before logging in.",
        "ok": True,
        "verification_required": True,
    }


@app.post("/resend-verification")
async def resend_verification(
    payload: ResendVerificationRequest,
    background_tasks: BackgroundTasks,
    session: AsyncSession = Depends(get_db),
):
    generic_response = {
        "ok": True,
        "message": "If an unverified account matches that username or email, a verification link has been sent.",
    }
    identifier = (payload.identifier or "").strip()
    if not identifier:
        return generic_response
    user = await UserRepository(session).get_by_username_or_email(identifier)
    if (
        user is None
        or user.verified
        or getattr(user, "email_update_required", False)
        or is_blocked_email_domain(user.email)
    ):
        return generic_response
    key = user.email.strip().lower()
    now = time.monotonic()
    last_sent = _resend_cooldowns.get(key)
    if last_sent is not None and (now - last_sent) < _RESEND_COOLDOWN_SECONDS:
        return generic_response
    _resend_cooldowns[key] = now
    await send_verification_email(user, background_tasks)
    return generic_response


@app.get("/verify-email")
async def verify_email(
    request: Request, token: str, session: AsyncSession = Depends(get_db)
):
    email = verify_email_token(token)
    user = await UserRepository(session).verify_user_email(email)
    return templates.TemplateResponse(
        request,
        "verified_email.html",
        {"username": user.username or "Player"},
    )
