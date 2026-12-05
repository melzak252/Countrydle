import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi_mail import ConnectionConfig, FastMail, MessageSchema

load_dotenv()

logger = logging.getLogger(__name__)


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw.strip())
    except ValueError:
        logger.warning("Invalid integer for %s=%r; falling back to %d", name, raw, default)
        return default


EMAIL_ENABLED = _env_bool("EMAIL_ENABLED", True)
EMAIL_USERNAME = (os.getenv("EMAIL_USERNAME") or "").strip()
EMAIL_PASSWORD = os.getenv("EMAIL_PASSWORD") or ""
NOREPLY_EMAIL = (os.getenv("NOREPLY_EMAIL") or "no-reply@countrydle.online").strip()
MAIL_FROM_NAME = (os.getenv("MAIL_FROM_NAME") or "Countrydle").strip()
MAIL_SERVER = (os.getenv("MAIL_SERVER") or "mail.privateemail.com").strip()
MAIL_PORT = _env_int("MAIL_PORT", 465)
MAIL_STARTTLS = _env_bool("MAIL_STARTTLS", False)
MAIL_SSL_TLS = _env_bool("MAIL_SSL_TLS", True)
MAIL_USE_CREDENTIALS = _env_bool("MAIL_USE_CREDENTIALS", True)
MAIL_VALIDATE_CERTS = _env_bool("MAIL_VALIDATE_CERTS", True)
APP_BASE_URL = (os.getenv("APP_BASE_URL") or "https://countrydle.online").strip().rstrip("/")

_DEFAULT_MAIL_FROM = (
    os.getenv("MAIL_FROM")
    or (EMAIL_USERNAME if "@" in EMAIL_USERNAME else NOREPLY_EMAIL)
).strip()

TEMPLATE_FOLDER = Path(__file__).resolve().parent.parent / "templates"

conf = ConnectionConfig(
    MAIL_USERNAME=EMAIL_USERNAME,
    MAIL_PASSWORD=EMAIL_PASSWORD,
    MAIL_FROM=_DEFAULT_MAIL_FROM,
    MAIL_FROM_NAME=MAIL_FROM_NAME,
    MAIL_PORT=MAIL_PORT,
    MAIL_SERVER=MAIL_SERVER,
    MAIL_STARTTLS=MAIL_STARTTLS,
    MAIL_SSL_TLS=MAIL_SSL_TLS,
    USE_CREDENTIALS=MAIL_USE_CREDENTIALS,
    VALIDATE_CERTS=MAIL_VALIDATE_CERTS,
    TEMPLATE_FOLDER=TEMPLATE_FOLDER,
)

conf_noreply = ConnectionConfig(
    MAIL_USERNAME=EMAIL_USERNAME,
    MAIL_PASSWORD=EMAIL_PASSWORD,
    MAIL_FROM=NOREPLY_EMAIL,
    MAIL_FROM_NAME=MAIL_FROM_NAME,
    MAIL_PORT=MAIL_PORT,
    MAIL_SERVER=MAIL_SERVER,
    MAIL_STARTTLS=MAIL_STARTTLS,
    MAIL_SSL_TLS=MAIL_SSL_TLS,
    USE_CREDENTIALS=MAIL_USE_CREDENTIALS,
    VALIDATE_CERTS=MAIL_VALIDATE_CERTS,
    TEMPLATE_FOLDER=TEMPLATE_FOLDER,
)

fm = FastMail(conf)
fm_noreply = FastMail(conf_noreply)


async def send_email_safe(
    mail_client: FastMail,
    message: MessageSchema,
    *,
    template_name: str | None = None,
) -> bool:
    """Send an email via FastMail without crashing background tasks on SMTP errors."""
    if not EMAIL_ENABLED:
        logger.info(
            "EMAIL_ENABLED is false; skipping email subject=%r template=%r",
            message.subject,
            template_name,
        )
        return False

    try:
        await mail_client.send_message(message, template_name=template_name)
        return True
    except Exception:
        logger.exception(
            "Failed to send email subject=%r template=%r via %s:%s",
            message.subject,
            template_name,
            MAIL_SERVER,
            MAIL_PORT,
        )
        return False
