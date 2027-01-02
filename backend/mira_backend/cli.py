from __future__ import annotations

import argparse
from pathlib import Path

from alembic import command
from alembic.config import Config

from .config import load_settings


def migrate() -> None:
    settings = load_settings()
    settings.mode_root.mkdir(parents=True, exist_ok=True)
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.set_main_option("sqlalchemy.url", settings.database_url.replace("%", "%%"))
    command.upgrade(config, "head")


def main() -> None:
    parser = argparse.ArgumentParser(description="Mira 本机后端")
    parser.add_argument("command", choices=["migrate", "api", "worker"])
    parser.add_argument("--once", action="store_true", help="Worker 只处理一次后退出")
    args = parser.parse_args()
    if args.command == "migrate":
        migrate()
    elif args.command == "api":
        import uvicorn

        uvicorn.run("mira_backend.api:app", host="127.0.0.1", port=8000)
    else:
        from .worker import run_loop

        run_loop(load_settings(), once=args.once)


if __name__ == "__main__":
    main()
