"""Tests for configurable SMTP settings, multipart email templates, and BIMI logo."""
from __future__ import annotations

from pathlib import Path
import xml.etree.ElementTree as ET

import pytest
from fastapi_mail import FastMail, MessageSchema

from utils.email import build_mail_configs


def test_email_username_falls_back_to_noreply(monkeypatch):
    monkeypatch.setenv("EMAIL_USERNAME", "")
    monkeypatch.setenv("NOREPLY_EMAIL", "no-reply@countrydle.online")
    monkeypatch.setenv("EMAIL_PASSWORD", "dummy-password")
    monkeypatch.delenv("EMAIL_SERVER", raising=False)
    monkeypatch.delenv("EMAIL_PORT", raising=False)
    monkeypatch.delenv("EMAIL_FROM_NAME", raising=False)
    monkeypatch.delenv("EMAIL_SSL_TLS", raising=False)
    monkeypatch.delenv("EMAIL_STARTTLS", raising=False)

    conf, conf_noreply = build_mail_configs()
    assert conf.MAIL_USERNAME == "no-reply@countrydle.online"
    assert conf.MAIL_FROM == "no-reply@countrydle.online"
    assert conf_noreply.MAIL_USERNAME == "no-reply@countrydle.online"
    assert conf_noreply.MAIL_FROM == "no-reply@countrydle.online"
    assert conf_noreply.MAIL_SERVER == "mail.tafeen.me"
    assert conf_noreply.MAIL_PORT == 465
    assert conf_noreply.MAIL_FROM_NAME == "Countrydle"
    assert conf_noreply.MAIL_SSL_TLS is True
    assert conf_noreply.MAIL_STARTTLS is False
    assert conf_noreply.VALIDATE_CERTS is True


def test_email_overrides(monkeypatch):
    monkeypatch.setenv("EMAIL_USERNAME", "smtp-user@countrydle.online")
    monkeypatch.setenv("NOREPLY_EMAIL", "no-reply@countrydle.online")
    monkeypatch.setenv("EMAIL_PASSWORD", "dummy-password")
    monkeypatch.setenv("EMAIL_SERVER", "smtp.example.com")
    monkeypatch.setenv("EMAIL_PORT", "587")
    monkeypatch.setenv("EMAIL_FROM_NAME", "Countrydle Team")
    monkeypatch.delenv("EMAIL_SSL_TLS", raising=False)
    monkeypatch.delenv("EMAIL_STARTTLS", raising=False)

    conf, conf_noreply = build_mail_configs()
    assert conf.MAIL_FROM == "smtp-user@countrydle.online"
    assert conf_noreply.MAIL_FROM == "no-reply@countrydle.online"
    assert conf_noreply.MAIL_SERVER == "smtp.example.com"
    assert conf_noreply.MAIL_PORT == 587
    assert conf_noreply.MAIL_FROM_NAME == "Countrydle Team"
    assert conf_noreply.MAIL_SSL_TLS is False
    assert conf_noreply.MAIL_STARTTLS is True


def test_email_server_defaults_by_domain(monkeypatch):
    monkeypatch.setenv("EMAIL_USERNAME", "")
    monkeypatch.setenv("EMAIL_PASSWORD", "dummy-password")
    monkeypatch.delenv("EMAIL_SERVER", raising=False)
    monkeypatch.delenv("EMAIL_PORT", raising=False)
    monkeypatch.delenv("EMAIL_SSL_TLS", raising=False)
    monkeypatch.delenv("EMAIL_STARTTLS", raising=False)

    monkeypatch.setenv("NOREPLY_EMAIL", "no-reply@countrydle.online")
    _, conf_countrydle = build_mail_configs()
    assert conf_countrydle.MAIL_SERVER == "mail.tafeen.me"

    monkeypatch.setenv("NOREPLY_EMAIL", "noreply@jmelzacki.com")
    _, conf_other = build_mail_configs()
    assert conf_other.MAIL_SERVER == "mail.privateemail.com"


@pytest.mark.asyncio
async def test_multipart_templates_render_cleanly(monkeypatch):
    monkeypatch.setenv("EMAIL_USERNAME", "")
    monkeypatch.setenv("NOREPLY_EMAIL", "no-reply@countrydle.online")
    monkeypatch.setenv("EMAIL_PASSWORD", "dummy-password")

    _, conf_noreply = build_mail_configs()
    conf_noreply.SUPPRESS_SEND = 1
    fm = FastMail(conf_noreply)

    templates_dir = Path(__file__).resolve().parents[1] / "templates"
    verify_html = (templates_dir / "verification_email.html").read_text(encoding="utf-8")
    verify_txt = (templates_dir / "verification_email.txt").read_text(encoding="utf-8")
    alert_html = (templates_dir / "google_login_alert.html").read_text(encoding="utf-8")
    alert_txt = (templates_dir / "google_login_alert.txt").read_text(encoding="utf-8")

    assert "@gmail.com" not in alert_html.lower()
    assert "@gmail.com" not in alert_txt.lower()
    assert "verification_url" in verify_html and "verification_url" in verify_txt

    verify_msg = MessageSchema(
        subject="Verify your Countrydle email address",
        recipients=["player@example.com"],
        subtype="plain",
        template_body={
            "username": "Alice",
            "verification_url": "https://countrydle.online/api/verify-email?token=abc",
        },
    )
    prepared_verify = await fm._FastMail__prepare_messages_for_sending(
        [verify_msg],
        None,
        "verification_email.html",
        "verification_email.txt",
    )
    alt_verify = next(
        part for part in prepared_verify[0].walk() if part.get_content_type() == "multipart/alternative"
    )
    assert [p.get_content_type() for p in alt_verify.get_payload()] == ["text/plain", "text/html"]

    alert_msg = MessageSchema(
        subject="New Google sign-in to your Countrydle account",
        recipients=["player@example.com"],
        subtype="plain",
        template_body={"username": "Alice"},
    )
    prepared_alert = await fm._FastMail__prepare_messages_for_sending(
        [alert_msg],
        None,
        "google_login_alert.html",
        "google_login_alert.txt",
    )
    alt_alert = next(
        part for part in prepared_alert[0].walk() if part.get_content_type() == "multipart/alternative"
    )
    assert [p.get_content_type() for p in alt_alert.get_payload()] == ["text/plain", "text/html"]

    # Ensure both senders keep subtype="plain" so HTML is the last (rendered) alternative.
    server_dir = Path(__file__).resolve().parents[1]
    assert 'subtype="plain"' in (server_dir / "users" / "utils.py").read_text(encoding="utf-8")
    assert 'subtype="plain"' in (server_dir / "app.py").read_text(encoding="utf-8")


def test_bimi_logo_is_valid_svg_tiny_ps():
    repo_root = Path(__file__).resolve().parents[2]
    bimi_path = repo_root / "client" / "public" / "bimi-logo.svg"
    if not bimi_path.exists():
        pytest.skip("client/public/bimi-logo.svg not mounted inside backend container")
    root = ET.parse(bimi_path).getroot()
    assert root.attrib.get("version") == "1.2"
    assert root.attrib.get("baseProfile") == "tiny-ps"
    local_tags = [elem.tag.split("}", 1)[-1] for elem in root.iter()]
    assert "title" in local_tags
    for forbidden in ("style", "clipPath", "defs", "script", "image"):
        assert forbidden not in local_tags
