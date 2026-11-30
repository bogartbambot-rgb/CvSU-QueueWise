"""Deterministic Philippine business clock for tests, never production.

Authentication expiry uses its original UTC clock. Tests that need a boundary
can override app.now explicitly with monkeypatch, as the cutoff tests do.
"""
from datetime import datetime
from importlib import import_module

import pytest
from app import storage
from tests import _office_dates


@pytest.fixture(autouse=True)
def registrar_test_clock(monkeypatch, request):
    api = import_module('app')
    original_now = storage.now
    fixed = datetime(2026, 11, 23, 15, 0, tzinfo=storage.MANILA)

    def now():
        return fixed

    monkeypatch.setattr(storage, 'now', now)
    monkeypatch.setattr(api, 'now', now)
    monkeypatch.setattr(_office_dates, 'now', now)
    # Test modules may have imported the callable directly before this fixture.
    if getattr(request.module, 'now', None) is original_now:
        monkeypatch.setattr(request.module, 'now', now)
