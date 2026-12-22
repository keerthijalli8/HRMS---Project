"""Shared pytest configuration for the backend test suite."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path


def pytest_configure(config):
    """Keep pytest's isolated tmp_path tree under the OS writable temp root.

    The managed Windows runner can mount its default pytest basetemp read-only.
    pytest still creates per-test directories below this process-specific base,
    preserving tmp_path isolation without changing upload code or permissions.
    """
    if not getattr(config.option, "basetemp", None):
        config.option.basetemp = str(
            Path(tempfile.gettempdir()) / f"hrms-pytest-{os.getpid()}"
        )
