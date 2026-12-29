import os
from pathlib import Path
from dotenv import load_dotenv
from fastapi_mail import ConnectionConfig, FastMail

load_dotenv()


def _parse_bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def build_mail_configs() -> tuple[ConnectionConfig, ConnectionConfig]:
    """Build primary and no-reply mail configs from environment variables."""
    noreply_email = (os.getenv("NOREPLY_EMAIL") or "").strip()
    email_username = (os.getenv("EMAIL_USERNAME") or noreply_email).strip()
    noreply_email = noreply_email or email_username
    email_password = os.getenv("EMAIL_PASSWORD") or ""
    default_server = (
        "mail.tafeen.me"
        if noreply_email.lower().endswith(("@countrydle.online", "@tafeen.me"))
        else "mail.privateemail.com"
    )
    email_server = (os.getenv("EMAIL_SERVER") or default_server).strip()
    email_port = int(os.getenv("EMAIL_PORT") or "465")
    email_from_name = (os.getenv("EMAIL_FROM_NAME") or "Countrydle").strip()
    email_ssl_tls = _parse_bool_env("EMAIL_SSL_TLS", email_port == 465)
    email_starttls = _parse_bool_env("EMAIL_STARTTLS", email_port != 465)
    template_dir = Path(__file__).resolve().parents[1] / "templates"

    common = {
        "MAIL_USERNAME": email_username,
        "MAIL_PASSWORD": email_password,
        "MAIL_PORT": email_port,
        "MAIL_SERVER": email_server,
        "MAIL_STARTTLS": email_starttls,
        "MAIL_SSL_TLS": email_ssl_tls,
        "MAIL_FROM_NAME": email_from_name,
        "USE_CREDENTIALS": True,
        "VALIDATE_CERTS": True,
        "TEMPLATE_FOLDER": template_dir,
    }
    return (
        ConnectionConfig(MAIL_FROM=email_username, **common),
        ConnectionConfig(MAIL_FROM=noreply_email, **common),
    )


conf, conf_noreply = build_mail_configs()
fm = FastMail(conf)
fm_noreply = FastMail(conf_noreply)
