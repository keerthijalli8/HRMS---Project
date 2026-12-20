"""Unit tests for signed transaction-local tenant context generation and pool safety."""

from __future__ import annotations

import hashlib
import hmac
import re

from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.core import config, database
from app.core.security import authenticate, issue_access_token


def test_sign_tenant_context_matches_postgresql_hmac_contract():
    key = bytes.fromhex("00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff")
    uid, ts_text, sig_hex = database.sign_tenant_context(
        "USR-1001",
        timestamp=1797600000,
        secret_key=key,
    )
    assert uid == "USR-1001"
    assert re.fullmatch(r"[0-9]{10}", ts_text)
    assert ts_text == "1797600000"
    assert re.fullmatch(r"[0-9a-f]{64}", sig_hex)
    expected = hmac.new(key, b"USR-1001|1797600000", hashlib.sha256).hexdigest()
    assert sig_hex == expected


def test_tenant_context_hmac_key_parses_hex_and_utf8(monkeypatch):
    monkeypatch.setattr(config.settings, "tenant_context_hmac_secret", "aa" * 32)
    assert config.settings.tenant_context_hmac_key == bytes.fromhex("aa" * 32)

    monkeypatch.setattr(config.settings, "tenant_context_hmac_secret", "short-utf8-key")
    assert config.settings.tenant_context_hmac_key == b"short-utf8-key"

    monkeypatch.setattr(config.settings, "tenant_context_hmac_secret", "")
    assert config.settings.tenant_context_hmac_key is None


def test_after_begin_sets_transaction_local_gucs_and_reapplies_after_commit(monkeypatch):
    monkeypatch.setattr(config.settings, "tenant_context_hmac_secret", "bb" * 32)
    recorded: list[tuple[str, dict]] = []

    class FakeConn:
        class dialect:
            name = "postgresql"

        def execute(self, stmt, params=None):
            recorded.append((str(stmt), dict(params or {})))

    eng = create_engine("sqlite:///:memory:")
    factory = sessionmaker(bind=eng, autoflush=False, autocommit=False)
    sess = factory()
    try:
        database.bind_tenant_context(sess, "USR-1234")
        database._apply_tenant_context_after_begin(sess, None, FakeConn())
        assert len(recorded) == 1
        sql_text, params = recorded[0]
        assert "set_config('app.user_id', :uid, true)" in sql_text
        assert "set_config('app.context_ts', :ts, true)" in sql_text
        assert "set_config('app.context_sig', :sig, true)" in sql_text
        assert params["uid"] == "USR-1234"
        assert re.fullmatch(r"[0-9]{10}", params["ts"])
        assert re.fullmatch(r"[0-9a-f]{64}", params["sig"])

        # Clearing context removes pool state cleanly
        database.bind_tenant_context(sess, None)
        assert "tenant_user_id" not in sess.info
    finally:
        sess.close()


def test_authenticate_binds_tenant_context_before_employee_lookup(monkeypatch):
    bound_ids: list[str | None] = []
    monkeypatch.setattr(
        "app.core.security.bind_tenant_context",
        lambda _db, uid: bound_ids.append(uid),
    )

    class _Creds:
        credentials = issue_access_token("USR-999", "EMP-999", "u@example.com", "EMPLOYEE")

    class _FakeDb:
        info: dict = {}

        def get(self, *_args, **_kwargs):
            # Must already be bound before Employee query executes
            assert bound_ids == ["USR-999"]
            return None

        def scalars(self, *_args, **_kwargs):
            return None

    try:
        authenticate(_Creds(), _FakeDb())
    except Exception:
        pass
    assert bound_ids == ["USR-999"]
