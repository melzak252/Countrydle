"""Validation helpers to block fake, invalid, and disposable email domains."""
from __future__ import annotations

from fastapi import HTTPException

# Existing production accounts flagged for in-app email replacement & verification.
FLAGGED_EXISTING_DOMAINS = frozenset({
    "gowno.com",
    "advarm.com",
})

# Keep example.com unblocked so automated tests using @example.com continue working.
BLOCKED_EMAIL_DOMAINS = FLAGGED_EXISTING_DOMAINS | frozenset({
    "mailinator.com",
    "guerrillamail.com",
    "guerrillamail.org",
    "guerrillamail.net",
    "sharklasers.com",
    "grr.la",
    "10minutemail.com",
    "10minutemail.net",
    "tempmail.com",
    "temp-mail.org",
    "temp-mail.io",
    "yopmail.com",
    "yopmail.fr",
    "yopmail.net",
    "throwawaymail.com",
    "trashmail.com",
    "trashmail.me",
    "getnada.com",
    "dispostable.com",
    "maildrop.cc",
    "mohmal.com",
    "emailondeck.com",
    "fakeinbox.com",
    "mintemail.com",
    "mytemp.email",
    "tempail.com",
    "mailnesia.com",
    "tempinbox.com",
    "discard.email",
    "burnermail.io",
    "tempmailo.com",
    "moakt.com",
    "mailcatch.com",
    "spamgourmet.com",
    "byom.de",
    "inboxbear.com",
    "wabblywabble.com",
    "wallywatts.com",
})

_BLOCKED_SUFFIXES = (".invalid", ".local", ".localhost")


def extract_email_domain(email: str) -> str:
    """Return the normalized lowercase domain part of an email address."""
    raw = (email or "").strip().lower()
    if "@" not in raw:
        return ""
    return raw.rsplit("@", 1)[1].strip(".")


def is_blocked_email_domain(email: str) -> bool:
    """Return True if the email uses an invalid, local, or known temp/fake domain."""
    domain = extract_email_domain(email)
    if not domain or "." not in domain:
        return True
    if any(domain.endswith(suffix) for suffix in _BLOCKED_SUFFIXES):
        return True
    parts = domain.split(".")
    for idx in range(len(parts) - 1):
        candidate = ".".join(parts[idx:])
        if candidate in BLOCKED_EMAIL_DOMAINS:
            return True
    return False


def validate_deliverable_email(email: str) -> None:
    """Raise HTTP 400 if the email domain is temporary, fake, or invalid."""
    if is_blocked_email_domain(email):
        raise HTTPException(
            status_code=400,
            detail="Please use a real, permanent email address. Temporary or invalid email domains are not allowed.",
        )
