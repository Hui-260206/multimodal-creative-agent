from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


MODES = {"real", "simulated", "replay"}


@dataclass(frozen=True)
class Settings:
    mode: str
    data_root: Path
    allowed_origins: tuple[str, ...] = ("http://127.0.0.1:5173", "http://localhost:5173")

    def __post_init__(self) -> None:
        if self.mode not in MODES:
            raise ValueError("MIRA_MODE 必须是 real、simulated 或 replay")

    @property
    def mode_root(self) -> Path:
        return self.data_root.resolve() / self.mode

    @property
    def database_path(self) -> Path:
        return self.mode_root / "mira.sqlite3"

    @property
    def file_root(self) -> Path:
        return self.mode_root / "files"

    @property
    def database_url(self) -> str:
        return f"sqlite:///{self.database_path.as_posix()}"


def load_settings() -> Settings:
    base = Path(__file__).resolve().parents[1]
    root = Path(os.environ.get("MIRA_DATA_ROOT", str(base / "data")))
    origins = tuple(filter(None, os.environ.get("MIRA_ALLOWED_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173").split(",")))
    return Settings(os.environ.get("MIRA_MODE", "real"), root, origins)
