from __future__ import annotations

import asyncio
import json
import uuid

from fastapi import FastAPI, Header, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, ConfigDict
from sqlalchemy.exc import SQLAlchemyError

from .config import Settings, load_settings
from .errors import ApiError
from .service import Backend


class ProjectCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str


class ProjectRename(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str
    expected_revision: int


class ProjectDelete(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_revision: int
    confirm: bool


class RunCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    conversation_id: str
    goal: str
    mode: str
    execution_mode: str
    input_refs: list[dict] = []
    model_selection: dict
    options: dict = {}
    provenance: str | None = None


def require_key(value: str | None) -> str:
    if not value or not value.strip() or len(value) > 160:
        raise ApiError(400, "missing_idempotency_key", "写操作须提供 Idempotency-Key")
    return value


def with_request_id(request: Request, payload: dict, status: int = 200) -> JSONResponse:
    return JSONResponse({**payload, "request_id": request.state.request_id}, status_code=status)


def format_sse(event) -> str:
    data = {
        "schema_version": event.schema_version, "project_id": event.project_id, "seq": event.seq,
        "occurred_at": event.occurred_at, "run_id": event.run_id, "step_id": event.step_id,
        "entity_revision": event.entity_revision, "payload": event.payload,
    }
    return f"id: {event.project_id}:{event.seq}\nevent: {event.event_type}\ndata: {json.dumps(data, ensure_ascii=False, separators=(',', ':'))}\n\n"


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    backend = Backend(settings)
    api = FastAPI(title="Mira backend", version="0.1.0")
    api.state.backend = backend
    api.add_middleware(CORSMiddleware, allow_origins=list(settings.allowed_origins), allow_methods=["GET", "POST", "PATCH", "DELETE"], allow_headers=["Idempotency-Key", "Content-Type", "Last-Event-ID"])

    @api.middleware("http")
    async def assign_request_id(request: Request, call_next):
        request.state.request_id = uuid.uuid4().hex
        response = await call_next(request)
        response.headers["X-Request-ID"] = request.state.request_id
        return response

    @api.exception_handler(ApiError)
    async def api_error(request: Request, exc: ApiError):
        return with_request_id(request, {"error": {"code": exc.code, "message": exc.message, "details": exc.details, "retryable": False}}, exc.status)

    @api.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        fields = [".".join(str(part) for part in item["loc"]) for item in exc.errors()]
        return with_request_id(request, {"error": {"code": "invalid_request", "message": "请求字段不合法", "details": {"fields": fields}, "retryable": False}}, 422)

    @api.exception_handler(SQLAlchemyError)
    async def database_error(request: Request, _exc: SQLAlchemyError):
        return with_request_id(request, {"error": {"code": "database_unavailable", "message": "数据库暂不可用", "details": {}, "retryable": True}}, 503)

    @api.get("/api/v1/health")
    def health(request: Request):
        return with_request_id(request, {"status": "ok", "mode": settings.mode})

    @api.post("/api/v1/projects")
    def create_project(body: ProjectCreate, request: Request, idempotency_key: str | None = Header(default=None, alias="Idempotency-Key")):
        result, status = backend.create_project(body.name, require_key(idempotency_key))
        return with_request_id(request, result, status)

    @api.get("/api/v1/projects")
    def list_projects(request: Request, cursor: str | None = None, limit: str = "50"):
        try:
            parsed_limit = int(limit)
        except ValueError as exc:
            raise ApiError(400, "invalid_limit", "limit 须为 1～100") from exc
        return with_request_id(request, backend.list_projects(cursor, parsed_limit))

    @api.get("/api/v1/projects/{project_id}/snapshot")
    def snapshot(project_id: str, request: Request):
        return with_request_id(request, backend.snapshot(project_id))

    @api.patch("/api/v1/projects/{project_id}")
    def rename_project(project_id: str, body: ProjectRename, request: Request, idempotency_key: str | None = Header(default=None, alias="Idempotency-Key")):
        result, status = backend.rename_project(project_id, body.name, body.expected_revision, require_key(idempotency_key))
        return with_request_id(request, result, status)

    @api.delete("/api/v1/projects/{project_id}")
    def delete_project(project_id: str, body: ProjectDelete, request: Request, idempotency_key: str | None = Header(default=None, alias="Idempotency-Key")):
        result, status = backend.delete_project(project_id, body.expected_revision, body.confirm, require_key(idempotency_key))
        return with_request_id(request, result, status)

    @api.get("/api/v1/projects/{project_id}/assets/{asset_id}")
    def get_asset(project_id: str, asset_id: str, request: Request):
        return with_request_id(request, backend.get_asset(project_id, asset_id))

    @api.get("/api/v1/projects/{project_id}/assets/{asset_id}/content")
    def get_asset_content(project_id: str, asset_id: str, request: Request, download: bool = False):
        data, mime = backend.get_asset_content(project_id, asset_id)
        headers = {"X-Request-ID": request.state.request_id, "Content-Disposition": f'attachment; filename="{asset_id}.png"' if download else "inline"}
        return Response(data, media_type=mime, headers=headers)

    @api.post("/api/v1/projects/{project_id}/runs")
    def create_run(project_id: str, body: RunCreate, request: Request, idempotency_key: str | None = Header(default=None, alias="Idempotency-Key")):
        result, status = backend.create_run(project_id, body.model_dump(exclude_none=True), require_key(idempotency_key))
        return with_request_id(request, result, status)

    @api.get("/api/v1/projects/{project_id}/runs/{run_id}")
    def get_run(project_id: str, run_id: str, request: Request):
        return with_request_id(request, backend.get_run(project_id, run_id))

    @api.post("/api/v1/projects/{project_id}/runs/{run_id}/actions")
    def unsupported_action(project_id: str, run_id: str, request: Request, idempotency_key: str | None = Header(default=None, alias="Idempotency-Key")):
        require_key(idempotency_key)
        backend.get_run(project_id, run_id)
        raise ApiError(422, "unsupported_action", "此版本尚未开放轮次控制")

    @api.get("/api/v1/projects/{project_id}/events")
    async def events(project_id: str, request: Request, after: str | None = None, last_event_id: str | None = Header(default=None, alias="Last-Event-ID")):
        if last_event_id:
            prefix, separator, suffix = last_event_id.rpartition(":")
            if not separator or prefix != project_id:
                raise ApiError(400, "invalid_event_cursor", "事件游标项目不匹配")
            cursor_text = suffix
        else:
            cursor_text = after or "0"
        try:
            cursor = int(cursor_text)
        except ValueError as exc:
            raise ApiError(400, "invalid_event_cursor", "事件游标不合法") from exc
        backend.get_events(project_id, cursor)

        async def stream():
            current = cursor
            while not await request.is_disconnected():
                try:
                    pending = backend.get_events(project_id, current)
                except ApiError:
                    return
                if pending:
                    for item in pending:
                        yield format_sse(item)
                        current = item.seq
                else:
                    yield ": heartbeat\n\n"
                    await asyncio.sleep(1)

        return StreamingResponse(stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})

    return api


app = create_app()
