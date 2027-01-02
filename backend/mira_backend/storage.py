from __future__ import annotations

import hashlib
import io
import os
import re
import uuid
from pathlib import Path

from PIL import Image, UnidentifiedImageError

from .config import Settings


KEY_PATTERN = re.compile(r"^[0-9a-f]{64}\.png$")


def checked_path(settings: Settings, storage_key: str) -> Path:
    if not KEY_PATTERN.fullmatch(storage_key):
        raise ValueError("非法文件键")
    root = settings.file_root.resolve()
    path = (root / storage_key).resolve()
    if path.parent != root:
        raise ValueError("文件键越界")
    return path


def image_info(data: bytes) -> tuple[int, int]:
    if not data or len(data) > 15 * 1024 * 1024:
        raise ValueError("图片大小不合法")
    try:
        with Image.open(io.BytesIO(data)) as image:
            if image.format != "PNG":
                raise ValueError("只接受 PNG 模拟产物")
            image.verify()
        with Image.open(io.BytesIO(data)) as image:
            return image.size
    except (UnidentifiedImageError, OSError) as exc:
        raise ValueError("图片无法解码") from exc


def store_png(settings: Settings, data: bytes) -> tuple[str, int, int, int]:
    width, height = image_info(data)
    root = settings.file_root
    root.mkdir(parents=True, exist_ok=True)
    key = f"{hashlib.sha256(data).hexdigest()}.png"
    target = checked_path(settings, key)
    if not target.exists() or read_png(settings, key, len(data)) != data:
        temporary = root / f".tmp-{uuid.uuid4().hex}"
        try:
            with temporary.open("xb") as handle:
                handle.write(data)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, target)
        finally:
            temporary.unlink(missing_ok=True)
    return key, len(data), width, height


def read_png(settings: Settings, storage_key: str, expected_size: int) -> bytes | None:
    try:
        data = checked_path(settings, storage_key).read_bytes()
        if len(data) != expected_size or hashlib.sha256(data).hexdigest() + ".png" != storage_key:
            return None
        image_info(data)
        return data
    except (OSError, ValueError):
        return None


def orphan_files(settings: Settings, known_keys: set[str]) -> list[str]:
    if not settings.file_root.exists():
        return []
    return sorted(path.name for path in settings.file_root.iterdir() if path.is_file() and (path.name.startswith(".tmp-") or (KEY_PATTERN.fullmatch(path.name) and path.name not in known_keys)))
