"""Unit tests for SMTP email delivery edge cases and Gmail auth handling."""

from __future__ import annotations

import smtplib

from app.core.config import settings
from app.services import email_delivery


def _configure_smtp(
    monkeypatch,
    *,
    host: str = "smtp.gmail.com",
    port: int = 587,
    user: str = "hr@gmail.com",
    password: str = "abcdefghijklmnop",
    use_tls: bool = True,
) -> None:
    monkeypatch.setattr(settings, "smtp_host", host)
    monkeypatch.setattr(settings, "smtp_port", port)
    monkeypatch.setattr(settings, "smtp_user", user)
    monkeypatch.setattr(settings, "smtp_password", password)
    monkeypatch.setattr(settings, "smtp_from", user)
    monkeypatch.setattr(settings, "smtp_use_tls", use_tls)


def test_port_465_uses_smtp_ssl_even_when_use_tls_true(monkeypatch):
    """Port 465 must always connect over SMTP_SSL regardless of SMTP_USE_TLS."""
    _configure_smtp(monkeypatch, port=465, use_tls=True)
    calls: list[tuple[str, int, str]] = []

    class UnexpectedPlainSMTP:
        def __init__(self, *args, **kwargs):
            raise AssertionError("Plain SMTP should not be used for port 465")

    class FakeSMTPSSL:
        def __init__(self, host: str, port: int, timeout: int = 15, context=None):
            calls.append(("ssl_init", port, host))
            self.esmtp_features = {"auth": "LOGIN PLAIN"}
            self.user = None
            self.password = None

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def ehlo(self):
            return (250, b"ok")

        def auth_plain(self):
            return ""

        def auth(self, mechanism: str, authobject, initial_response_ok: bool = True):
            calls.append(("auth", 465, mechanism))
            return (235, b"Accepted")

        def send_message(self, msg):
            calls.append(("send", 465, msg["To"]))

    monkeypatch.setattr(smtplib, "SMTP", UnexpectedPlainSMTP)
    monkeypatch.setattr(smtplib, "SMTP_SSL", FakeSMTPSSL)

    res = email_delivery.send_smtp_email(
        to_email="candidate@example.com",
        subject="Test Subject",
        plain_body="Hello",
        html_body="<p>Hello</p>",
    )

    assert res["emailSent"] is True
    assert res["emailStatus"] == "sent"
    assert ("ssl_init", 465, "smtp.gmail.com") in calls
    assert ("auth", 465, "PLAIN") in calls


def test_port_587_disconnect_falls_back_to_port_465_and_normalizes_gmail_spaces(monkeypatch):
    """If port 587 closes during connect/STARTTLS, retry over 465 SMTP_SSL with normalized Gmail password."""
    _configure_smtp(monkeypatch, port=587, password="abcd efgh ijkl mnop")
    seen: dict[str, object] = {}

    class Failing587SMTP:
        def __init__(self, host: str, port: int, timeout: int = 15):
            raise smtplib.SMTPServerDisconnected("Connection unexpectedly closed")

    class Fallback465SMTPSSL:
        def __init__(self, host: str, port: int, timeout: int = 15, context=None):
            seen["ssl_port"] = port
            self.esmtp_features = {"auth": "PLAIN LOGIN"}
            self.user = None
            self.password = None

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def ehlo(self):
            return (250, b"ok")

        def auth_plain(self):
            return ""

        def auth(self, mechanism: str, authobject, initial_response_ok: bool = True):
            seen["password_used"] = self.password
            seen["mechanism"] = mechanism
            return (235, b"Accepted")

        def send_message(self, msg):
            seen["sent_to"] = msg["To"]

    monkeypatch.setattr(smtplib, "SMTP", Failing587SMTP)
    monkeypatch.setattr(smtplib, "SMTP_SSL", Fallback465SMTPSSL)

    res = email_delivery.send_smtp_email(
        to_email="employee@example.com",
        subject="Welcome",
        plain_body="Hello",
        html_body="<p>Hello</p>",
    )

    assert res["emailSent"] is True
    assert seen == {
        "ssl_port": 465,
        "password_used": "abcdefghijklmnop",
        "mechanism": "PLAIN",
        "sent_to": "employee@example.com",
    }


def test_gmail_535_surfaces_clear_app_password_error(monkeypatch):
    """Single AUTH PLAIN keeps Gmail 535 BadCredentials instead of retrying LOGIN and losing the error."""
    _configure_smtp(monkeypatch, port=587, password="wrong-password-here")
    auth_attempts: list[str] = []

    class RejectingSMTP:
        def __init__(self, host: str, port: int, timeout: int = 15):
            self.esmtp_features = {"auth": "LOGIN PLAIN"}
            self.user = None
            self.password = None

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def ehlo(self):
            return (250, b"ok")

        def starttls(self, context=None):
            return (220, b"Ready")

        def auth_plain(self):
            return ""

        def auth(self, mechanism: str, authobject, initial_response_ok: bool = True):
            auth_attempts.append(mechanism)
            raise smtplib.SMTPAuthenticationError(535, b"5.7.8 Username and Password not accepted")

    monkeypatch.setattr(smtplib, "SMTP", RejectingSMTP)

    res = email_delivery.send_smtp_email(
        to_email="candidate@example.com",
        subject="Offer",
        plain_body="Hi",
        html_body="<p>Hi</p>",
    )

    assert auth_attempts == ["PLAIN"]
    assert res["emailSent"] is False
    assert res["emailStatus"] == "failed"
    assert "535" in res["emailError"]
    assert "App Password" in res["emailError"]
    assert res["mailtoUrl"].startswith("mailto:candidate%40example.com")


def test_placeholder_password_treated_as_not_configured(monkeypatch):
    """Placeholder secrets should return smtp_not_configured without touching SMTP."""
    _configure_smtp(monkeypatch, password="your-16-char-app-password")

    res = email_delivery.send_smtp_email(
        to_email="candidate@example.com",
        subject="Offer",
        plain_body="Hi",
        html_body="<p>Hi</p>",
    )

    assert res["emailSent"] is False
    assert res["emailStatus"] == "smtp_not_configured"


def test_smtp_timeout_uses_bounded_timeout_and_returns_friendly_error(monkeypatch):
    """Timeout on both 587 and 465 uses bounded timeout and returns a clean fallback error."""
    _configure_smtp(monkeypatch, port=587, password="abcd efgh ijkl mnop")
    recorded_timeouts: list[tuple[int, int]] = []

    class HangingSMTP:
        def __init__(self, host: str, port: int, timeout: int = 15, context=None):
            recorded_timeouts.append((port, timeout))
            raise TimeoutError("timed out")

    monkeypatch.setattr(smtplib, "SMTP", HangingSMTP)
    monkeypatch.setattr(smtplib, "SMTP_SSL", HangingSMTP)

    res = email_delivery.send_smtp_email(
        to_email="employee@example.com",
        subject="Login Credentials",
        plain_body="Hello",
        html_body="<p>Hello</p>",
    )

    assert res["emailSent"] is False
    assert res["emailStatus"] == "failed"
    assert "timed out" in res["emailError"].lower()
    assert res["mailtoUrl"].startswith("mailto:employee%40example.com")
    assert [port for port, _ in recorded_timeouts] == [587, 465]
    assert all(timeout == email_delivery._DEFAULT_SMTP_TIMEOUT_SECONDS for _, timeout in recorded_timeouts)
