"""Shared SMTP email delivery and employee login credentials email builder."""

from __future__ import annotations

import html
import logging
import os
import re
import smtplib
import ssl
from email.message import EmailMessage
from typing import Any
from urllib.parse import quote

from app.core.config import settings

logger = logging.getLogger(__name__)

_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
_DOMAIN_TYPO_SUGGESTIONS = {
    "gmaill.com": "gmail.com",
    "gmial.com": "gmail.com",
    "gmal.com": "gmail.com",
    "gamil.com": "gmail.com",
    "gnail.com": "gmail.com",
    "gmail.co": "gmail.com",
    "gmail.con": "gmail.com",
    "gmail.om": "gmail.com",
    "yaho.com": "yahoo.com",
    "yhoo.com": "yahoo.com",
    "yahoo.con": "yahoo.com",
    "hotmal.com": "hotmail.com",
    "hotmial.com": "hotmail.com",
    "outlok.com": "outlook.com",
    "outlook.con": "outlook.com",
}


def validate_recipient_email(email: str) -> tuple[str, str | None]:
    """Normalize an email address and return (cleaned, optional_error_message)."""
    clean = (email or "").strip().lower()
    if not _EMAIL_RE.match(clean):
        return clean, "Please enter a valid email address."
    domain = clean.rsplit("@", 1)[-1]
    suggestion = _DOMAIN_TYPO_SUGGESTIONS.get(domain)
    if suggestion:
        return clean, f"Email domain '{domain}' looks like a typo. Did you mean '@{suggestion}'?"
    return clean, None

_PLACEHOLDER_PASSWORDS = {
    "your-app-password",
    "your-16-char-app-password",
    "your_app_password",
    "your_gmail_app_password",
    "changeme",
    "app-password",
    "smtp-password",
}


def _is_placeholder_secret(value: str) -> bool:
    cleaned = value.strip()
    if not cleaned:
        return True
    if cleaned.startswith("<") and cleaned.endswith(">"):
        return True
    return cleaned.lower() in _PLACEHOLDER_PASSWORDS


def _normalize_smtp_password(host: str, password: str) -> str:
    # Google displays 16-letter App Passwords with spaces every 4 chars; strip those spaces safely.
    if "gmail" in host.lower():
        compact = password.replace(" ", "")
        if len(compact) == 16 and compact.isalpha():
            return compact
    return password


def _authenticate_and_send(
    server: smtplib.SMTP,
    user: str,
    password: str,
    msg: EmailMessage,
) -> None:
    server.ehlo()
    esmtp_features = getattr(server, "esmtp_features", None) or {}
    auth_advertised = str(esmtp_features.get("auth", "")).split()
    if "PLAIN" in auth_advertised and hasattr(server, "auth") and hasattr(server, "auth_plain"):
        # Use single AUTH PLAIN attempt so Gmail 535 errors surface clearly instead of a second AUTH closing the socket.
        server.user = user
        server.password = password
        code, resp = server.auth("PLAIN", server.auth_plain, initial_response_ok=True)
        if code not in (235, 503):
            raise smtplib.SMTPAuthenticationError(code, resp)
    else:
        server.login(user, password)
    server.send_message(msg)


_DEFAULT_SMTP_TIMEOUT_SECONDS = max(
    3,
    min(15, int(os.getenv("SMTP_TIMEOUT_SECONDS", "6") or "6")),
)


def _send_via_port(
    *,
    host: str,
    port: int,
    use_tls: bool,
    user: str,
    password: str,
    msg: EmailMessage,
    ssl_context: ssl.SSLContext,
    timeout: int = _DEFAULT_SMTP_TIMEOUT_SECONDS,
) -> None:
    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=timeout, context=ssl_context) as server:
            _authenticate_and_send(server, user, password, msg)
        return

    with smtplib.SMTP(host, port, timeout=timeout) as server:
        server.ehlo()
        if use_tls:
            try:
                server.starttls(context=ssl_context)
            except TypeError:
                server.starttls()
            server.ehlo()
        _authenticate_and_send(server, user, password, msg)


def _format_smtp_error(exc: Exception, host: str) -> str:
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        if "gmail" in host.lower():
            return (
                "Gmail rejected SMTP login (535 Username/Password not accepted). "
                "Update SMTP_PASSWORD in backend/.env with a valid 16-character Google App Password "
                "(requires 2-Step Verification enabled on the Gmail account)."
            )
        return f"SMTP authentication failed: {exc}"
    if isinstance(exc, smtplib.SMTPServerDisconnected):
        return (
            f"SMTP connection closed ({exc}). Verify SMTP_HOST/SMTP_PORT/SMTP_PASSWORD in backend/.env "
            "(for Gmail, use a 16-character App Password)."
        )
    if isinstance(exc, TimeoutError):
        return (
            f"SMTP connection to {host or 'mail server'} timed out. "
            "Check network/firewall access to SMTP ports 587/465 or use 'Send via Mail App'."
        )
    return str(exc)


def send_smtp_email(
    *,
    to_email: str,
    subject: str,
    plain_body: str,
    html_body: str,
    attachments: list[tuple[bytes, str, str, str]] | None = None,
    not_configured_message: str | None = None,
) -> dict[str, Any]:
    """Send an email via configured SMTP settings or return mailto fallback metadata."""
    clean_recipient, recipient_error = validate_recipient_email(to_email)
    mailto_url = f"mailto:{quote(clean_recipient or to_email)}?subject={quote(subject)}&body={quote(plain_body)}"

    if recipient_error:
        logger.warning("Blocked SMTP send to invalid/typo address %s: %s", to_email, recipient_error)
        return {
            "emailStatus": "failed",
            "emailSent": False,
            "mailtoUrl": mailto_url,
            "subject": subject,
            "emailError": recipient_error,
            "message": f"Email not sent: {recipient_error}",
        }

    if (
        not settings.smtp_host
        or not settings.smtp_user
        or not settings.smtp_password
        or _is_placeholder_secret(settings.smtp_password)
    ):
        return {
            "emailStatus": "smtp_not_configured",
            "emailSent": False,
            "mailtoUrl": mailto_url,
            "subject": subject,
            "message": not_configured_message
            or "SMTP credentials are not configured in backend/.env (set a valid SMTP_USER and App Password); ready to send via email client.",
        }

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.smtp_from
    msg["To"] = to_email
    msg.set_content(plain_body)
    msg.add_alternative(html_body, subtype="html")
    for raw_bytes, maintype, subtype, filename in attachments or []:
        msg.add_attachment(
            raw_bytes,
            maintype=maintype,
            subtype=subtype,
            filename=filename,
        )

    smtp_password = _normalize_smtp_password(settings.smtp_host, settings.smtp_password)
    ssl_context = ssl.create_default_context()

    try:
        try:
            _send_via_port(
                host=settings.smtp_host,
                port=settings.smtp_port,
                use_tls=settings.smtp_use_tls,
                user=settings.smtp_user,
                password=smtp_password,
                msg=msg,
                ssl_context=ssl_context,
            )
        except smtplib.SMTPAuthenticationError:
            raise
        except (smtplib.SMTPServerDisconnected, OSError, TimeoutError) as first_exc:
            if settings.smtp_port == 587:
                logger.warning(
                    "SMTP STARTTLS on %s:587 failed (%s); retrying with SMTP_SSL on port 465",
                    settings.smtp_host,
                    first_exc,
                )
                _send_via_port(
                    host=settings.smtp_host,
                    port=465,
                    use_tls=True,
                    user=settings.smtp_user,
                    password=smtp_password,
                    msg=msg,
                    ssl_context=ssl_context,
                )
            else:
                raise
        return {
            "emailStatus": "sent",
            "emailSent": True,
            "mailtoUrl": mailto_url,
            "subject": subject,
            "message": f"Email sent successfully to {to_email}.",
        }
    except Exception as exc:  # noqa: BLE001
        friendly_error = _format_smtp_error(exc, settings.smtp_host)
        logger.warning("Failed to send email to %s: %s", to_email, friendly_error)
        return {
            "emailStatus": "failed",
            "emailSent": False,
            "mailtoUrl": mailto_url,
            "subject": subject,
            "emailError": friendly_error,
            "message": f"Email not sent: {friendly_error}",
        }


def send_employee_credentials_email(
    *,
    to_email: str,
    employee_id: str,
    employee_name: str,
    department: str,
    designation: str,
    role: str,
    initial_password: str,
    joining_date: str | None = None,
    login_url: str | None = None,
) -> dict[str, Any]:
    """Email HRMS portal login credentials to a newly created employee account."""
    portal_login_url = (login_url or "").strip() or "https://www.technomold-careers.net/login"
    subject = f"Welcome to TechnoMold IT Solutions — Your HRMS Login Credentials ({employee_id})"

    plain_lines = [
        f"Dear {employee_name},",
        "",
        "Welcome to TechnoMold IT Solutions PVT LTD! Your HRMS employee account has been activated.",
        "",
        f"Employee ID: {employee_id}",
        f"Department: {department}",
        f"Designation: {designation}",
        f"System Role: {role}",
        f"Joining Date: {joining_date}" if joining_date else "",
        "",
        "Login Credentials:",
        f"Portal URL: {portal_login_url}",
        f"Login Email: {to_email}",
        f"Temporary Password: {initial_password}",
        "",
        "For security, please sign in and update your password after your first login.",
        "",
        "Regards,",
        "HR Team",
        "TechnoMold IT Solutions PVT LTD",
    ]
    plain_body = "\n".join(line for line in plain_lines if line is not None)

    safe_name = html.escape(employee_name)
    safe_id = html.escape(employee_id)
    safe_dept = html.escape(department)
    safe_desig = html.escape(designation)
    safe_role = html.escape(role)
    safe_email = html.escape(to_email)
    safe_pwd = html.escape(initial_password)
    safe_url = html.escape(portal_login_url)
    safe_join = html.escape(joining_date or "")

    html_body = f"""
    <div style="font-family:Segoe UI,Arial,sans-serif;color:#111827;line-height:1.6;max-width:620px;">
      <h2 style="color:#0f766e;margin-bottom:6px;">TechnoMold IT Solutions PVT LTD</h2>
      <p>Dear <strong>{safe_name}</strong>,</p>
      <p>Welcome to TechnoMold! Your HRMS employee account is now active.</p>
      <table style="border-collapse:collapse;width:100%;margin:12px 0;font-size:13px;">
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Employee ID</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{safe_id}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Department &amp; Role</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{safe_dept} · {safe_desig} ({safe_role})</td></tr>
        {f"<tr><td style='padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;'>Joining Date</td><td style='padding:6px 10px;border:1px solid #e5e7eb;'>{safe_join}</td></tr>" if safe_join else ""}
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Portal Login URL</td><td style="padding:6px 10px;border:1px solid #e5e7eb;"><a href="{safe_url}">{safe_url}</a></td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Login Email</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{safe_email}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Initial Password</td><td style="padding:6px 10px;border:1px solid #e5e7eb;font-family:monospace;">{safe_pwd}</td></tr>
      </table>
      <p style="font-size:12px;color:#4b5563;">Please change your password after signing in for the first time.</p>
      <p>Regards,<br/><strong>HR Team</strong><br/>TechnoMold IT Solutions PVT LTD</p>
    </div>
    """.strip()

    return send_smtp_email(
        to_email=to_email,
        subject=subject,
        plain_body=plain_body,
        html_body=html_body,
        not_configured_message=(
            f"Employee {employee_id} created. SMTP credentials are not configured in backend/.env; use 'Send via Mail App' to email login credentials to {to_email}."
        ),
    )


def send_application_acknowledgement_email(
    *,
    to_email: str,
    applicant_name: str,
    application_id: str,
    job_title: str,
    department: str,
    location: str,
    work_mode: str | None = None,
    resume_label: str | None = None,
    cover_letter_label: str | None = None,
) -> dict[str, Any]:
    """Email an application acknowledgement to a candidate who applied via the Careers page."""
    subject = f"Application Received: {job_title} — TechnoMold IT Solutions ({application_id})"
    location_line = f"{location} ({work_mode})" if work_mode else location

    plain_lines = [
        f"Dear {applicant_name},",
        "",
        f"Thank you for applying for the {job_title} position at TechnoMold IT Solutions PVT LTD.",
        "We have received your application and added your profile to our HR recruitment pipeline.",
        "",
        "Application Summary:",
        f"Reference ID: {application_id}",
        f"Position: {job_title}",
        f"Department: {department}",
        f"Location: {location_line}",
        f"Resume: {resume_label or 'Provided'}",
        f"Cover Letter: {cover_letter_label or 'Not attached'}",
        "",
        "Our Talent Acquisition team will carefully review your application and contact you if your profile is shortlisted for the next round.",
        "",
        "Regards,",
        "Talent Acquisition & HR Team",
        "TechnoMold IT Solutions PVT LTD",
    ]
    plain_body = "\n".join(plain_lines)

    safe_name = html.escape(applicant_name)
    safe_id = html.escape(application_id)
    safe_title = html.escape(job_title)
    safe_dept = html.escape(department)
    safe_loc = html.escape(location_line)
    safe_resume = html.escape(resume_label or "Provided")
    safe_cover = html.escape(cover_letter_label or "Not attached")

    html_body = f"""
    <div style="font-family:Segoe UI,Arial,sans-serif;color:#111827;line-height:1.6;max-width:620px;">
      <h2 style="color:#0f766e;margin-bottom:6px;">TechnoMold IT Solutions PVT LTD</h2>
      <p>Dear <strong>{safe_name}</strong>,</p>
      <p>Thank you for applying for the <strong>{safe_title}</strong> position with us. We have received your application and forwarded it to our HR Recruitment team.</p>
      <table style="border-collapse:collapse;width:100%;margin:12px 0;font-size:13px;">
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Reference ID</td><td style="padding:6px 10px;border:1px solid #e5e7eb;font-family:monospace;">{safe_id}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Position</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{safe_title}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Department</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{safe_dept}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Location</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{safe_loc}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Resume</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{safe_resume}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Cover Letter</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{safe_cover}</td></tr>
      </table>
      <p style="font-size:12px;color:#4b5563;">Our HR team will review your qualifications and reach out to you regarding the next steps in the interview process. Please keep your Reference ID for future correspondence.</p>
      <p>Best regards,<br/><strong>Talent Acquisition &amp; HR Team</strong><br/>TechnoMold IT Solutions PVT LTD</p>
    </div>
    """.strip()

    return send_smtp_email(
        to_email=to_email,
        subject=subject,
        plain_body=plain_body,
        html_body=html_body,
        not_configured_message=(
            f"Application {application_id} recorded, but SMTP credentials are not configured in backend/.env for automatic acknowledgement emails."
        ),
    )


def send_application_rejection_email(
    *,
    to_email: str,
    applicant_name: str,
    application_id: str,
    job_title: str,
    department: str,
    stage_name: str | None = None,
    rejection_reason: str | None = None,
) -> dict[str, Any]:
    """Email a respectful rejection update when HR rejects a candidate during screening or interview."""
    stage_label = (stage_name or "review").strip()
    reason_clean = (rejection_reason or "").strip()
    subject = f"Update on Your Application for {job_title} — TechnoMold IT Solutions ({application_id})"

    plain_lines = [
        f"Dear {applicant_name},",
        "",
        f"Thank you for taking the time to apply for the {job_title} position ({department}) at TechnoMold IT Solutions PVT LTD.",
        "",
        f"After careful evaluation during our {stage_label} process, unfortunately we regret to inform you that you have not been selected to move forward for this role at this time.",
    ]
    if reason_clean:
        plain_lines.extend(["", f"Feedback / Note: {reason_clean}"])
    plain_lines.extend(
        [
            "",
            "We truly appreciate your interest in TechnoMold IT Solutions PVT LTD and encourage you to apply for future openings that match your skills and experience.",
            "",
            "Wishing you every success in your job search.",
            "",
            "Regards,",
            "Talent Acquisition & HR Team",
            "TechnoMold IT Solutions PVT LTD",
        ]
    )
    plain_body = "\n".join(plain_lines)

    safe_name = html.escape(applicant_name)
    safe_id = html.escape(application_id)
    safe_title = html.escape(job_title)
    safe_dept = html.escape(department)
    safe_stage = html.escape(stage_label)
    safe_reason = html.escape(reason_clean)

    reason_html = (
        f'<div style="margin:12px 0;padding:10px 12px;border-left:3px solid #cbd5e1;background:#f8fafc;font-size:12.5px;color:#334155;">'
        f"<strong>HR Note:</strong> {safe_reason}</div>"
        if reason_clean
        else ""
    )

    html_body = f"""
    <div style="font-family:Segoe UI,Arial,sans-serif;color:#111827;line-height:1.6;max-width:620px;">
      <h2 style="color:#0f766e;margin-bottom:6px;">TechnoMold IT Solutions PVT LTD</h2>
      <p>Dear <strong>{safe_name}</strong>,</p>
      <p>Thank you for your interest in the <strong>{safe_title}</strong> ({safe_dept}) position and for participating in our <strong>{safe_stage}</strong> process.</p>
      <p>After careful consideration of all applications and assessments, <strong>unfortunately, you have not been selected</strong> to move forward for this role at this time.</p>
      {reason_html}
      <p style="font-size:12.5px;color:#4b5563;">We appreciate the time and effort you invested in your application (Reference ID: <span style="font-family:monospace;">{safe_id}</span>) and encourage you to apply again for future openings suited to your profile.</p>
      <p>Wishing you the very best ahead.</p>
      <p>Best regards,<br/><strong>Talent Acquisition &amp; HR Team</strong><br/>TechnoMold IT Solutions PVT LTD</p>
    </div>
    """.strip()

    return send_smtp_email(
        to_email=to_email,
        subject=subject,
        plain_body=plain_body,
        html_body=html_body,
        not_configured_message=(
            f"Candidate {applicant_name} marked Rejected, but SMTP credentials are not configured in backend/.env."
        ),
    )


def send_interview_invitation_email(
    *,
    to_email: str,
    applicant_name: str,
    application_id: str,
    job_title: str,
    department: str,
    invite_type: str,
    round_name: str,
    scheduled_date: str,
    scheduled_time: str,
    mode: str,
    meeting_link: str | None = None,
    venue: str | None = None,
    interviewer: str | None = None,
    instructions: str | None = None,
) -> dict[str, Any]:
    """Email interview round or technical assessment invitation details to a shortlisted candidate."""
    kind_upper = (invite_type or "INTERVIEW").strip().upper()
    if kind_upper == "TECHNICAL_ASSESSMENT":
        kind_label = "Technical Assessment"
    elif kind_upper == "INTERVIEW_AND_ASSESSMENT":
        kind_label = "Interview & Technical Assessment"
    else:
        kind_label = "Interview Round"

    subject = (
        f"Shortlisted for {kind_label}: {round_name} — {job_title} "
        f"| TechnoMold IT Solutions ({application_id})"
    )

    clean_link = (meeting_link or "").strip()
    clean_venue = (venue or "").strip()
    clean_interviewer = (interviewer or "").strip()
    clean_notes = (instructions or "").strip()

    plain_lines = [
        f"Dear {applicant_name},",
        "",
        f"Congratulations! You have been shortlisted from the screening stage for the {job_title} ({department}) position at TechnoMold IT Solutions PVT LTD.",
        "",
        f"We are pleased to invite you to the next stage ({kind_label}):",
        f"Round / Assessment: {round_name}",
        f"Date: {scheduled_date}",
        f"Time: {scheduled_time}",
        f"Mode: {mode}",
    ]
    if clean_link:
        plain_lines.append(f"Meeting / Assessment Link: {clean_link}")
    if clean_venue:
        plain_lines.append(f"Venue / Location: {clean_venue}")
    if clean_interviewer:
        plain_lines.append(f"Panel / Coordinator: {clean_interviewer}")
    if clean_notes:
        plain_lines.extend(["", f"Instructions & Topics:\n{clean_notes}"])
    plain_lines.extend(
        [
            "",
            f"Reference ID: {application_id}",
            "Please reply to this email if you need to reschedule or face any technical issues.",
            "",
            "Best regards,",
            "Talent Acquisition & HR Team",
            "TechnoMold IT Solutions PVT LTD",
        ]
    )
    plain_body = "\n".join(plain_lines)

    safe_name = html.escape(applicant_name)
    safe_id = html.escape(application_id)
    safe_title = html.escape(job_title)
    safe_dept = html.escape(department)
    safe_kind = html.escape(kind_label)
    safe_round = html.escape(round_name)
    safe_date = html.escape(scheduled_date)
    safe_time = html.escape(scheduled_time)
    safe_mode = html.escape(mode)
    safe_link = html.escape(clean_link)
    safe_venue = html.escape(clean_venue)
    safe_interviewer = html.escape(clean_interviewer)
    safe_notes = html.escape(clean_notes).replace("\n", "<br/>")

    extra_rows = []
    if clean_link:
        extra_rows.append(
            f'<tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Meeting / Test Link</td>'
            f'<td style="padding:6px 10px;border:1px solid #e5e7eb;"><a href="{safe_link}">{safe_link}</a></td></tr>'
        )
    if clean_venue:
        extra_rows.append(
            f'<tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Venue</td>'
            f'<td style="padding:6px 10px;border:1px solid #e5e7eb;">{safe_venue}</td></tr>'
        )
    if clean_interviewer:
        extra_rows.append(
            f'<tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Interviewer / Panel</td>'
            f'<td style="padding:6px 10px;border:1px solid #e5e7eb;">{safe_interviewer}</td></tr>'
        )

    notes_block = (
        f'<div style="margin:12px 0;padding:10px 12px;border-left:3px solid #0f766e;background:#f0fdfa;font-size:12.5px;color:#134e4a;">'
        f"<strong>Instructions &amp; Preparation:</strong><br/>{safe_notes}</div>"
        if clean_notes
        else ""
    )

    cta_block = (
        f'<p style="margin:14px 0;"><a href="{safe_link}" style="display:inline-block;padding:9px 16px;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:13px;">Open Interview / Assessment Link</a></p>'
        if clean_link.startswith(("http://", "https://"))
        else ""
    )

    html_body = f"""
    <div style="font-family:Segoe UI,Arial,sans-serif;color:#111827;line-height:1.6;max-width:620px;">
      <h2 style="color:#0f766e;margin-bottom:6px;">TechnoMold IT Solutions PVT LTD</h2>
      <p>Dear <strong>{safe_name}</strong>,</p>
      <p>Congratulations! You have been <strong>shortlisted</strong> for the <strong>{safe_title}</strong> ({safe_dept}) role and invited to the next stage (<strong>{safe_kind}</strong>).</p>
      <table style="border-collapse:collapse;width:100%;margin:12px 0;font-size:13px;">
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Reference ID</td><td style="padding:6px 10px;border:1px solid #e5e7eb;font-family:monospace;">{safe_id}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Round / Assessment</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{safe_round}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Date &amp; Time</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{safe_date} at {safe_time}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e5e7eb;font-weight:600;">Mode</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">{safe_mode}</td></tr>
        {''.join(extra_rows)}
      </table>
      {cta_block}
      {notes_block}
      <p style="font-size:12px;color:#4b5563;">Please join 10 minutes before the scheduled start time or reply to this email if you need any assistance.</p>
      <p>Best regards,<br/><strong>Talent Acquisition &amp; HR Team</strong><br/>TechnoMold IT Solutions PVT LTD</p>
    </div>
    """.strip()

    return send_smtp_email(
        to_email=to_email,
        subject=subject,
        plain_body=plain_body,
        html_body=html_body,
        not_configured_message=(
            f"Candidate {applicant_name} shortlisted, but SMTP credentials are not configured in backend/.env."
        ),
    )
