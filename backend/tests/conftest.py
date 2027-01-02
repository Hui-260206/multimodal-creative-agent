from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from mira_backend.api import create_app
from mira_backend.cli import migrate
from mira_backend.config import Settings


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setenv("MIRA_DATA_ROOT", str(tmp_path))
    monkeypatch.setenv("MIRA_MODE", "simulated")
    migrate()
    settings = Settings("simulated", tmp_path)
    app = create_app(settings)
    with TestClient(app) as client:
        yield settings, app.state.backend, client
