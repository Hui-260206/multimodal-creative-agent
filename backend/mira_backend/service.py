from __future__ import annotations

import base64
import binascii
import hashlib
import json
import uuid
from contextlib import contextmanager

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from .config import Settings
from .db import make_engine, make_sessions
from .errors import ApiError
from .models import Asset, Conversation, FileObject, Message, Project, RequestReceipt, Run, ToolCall, TraceEvent, utcnow
from .storage import read_png


def new_id() -> str:
    return str(uuid.uuid4())


def payload_hash(payload: dict) -> str:
    encoded = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


class Backend:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.engine = make_engine(settings)
        self.sessions = make_sessions(self.engine)

    @contextmanager
    def write(self):
        if self.settings.mode == "replay":
            raise ApiError(422, "read_only", "历史回放环境只允许读取")
        with self.sessions() as session:
            session.connection().exec_driver_sql("BEGIN IMMEDIATE")
            try:
                yield session
                session.commit()
            except BaseException:
                session.rollback()
                raise

    @contextmanager
    def read(self):
        with self.sessions() as session:
            session.connection().exec_driver_sql("BEGIN")
            yield session

    @staticmethod
    def project(session: Session, project_id: str) -> Project:
        project = session.get(Project, project_id)
        if project is None:
            raise ApiError(404, "project_not_found", "项目不存在")
        if project.deleted_at is not None:
            raise ApiError(410, "project_deleted", "项目已删除")
        return project

    @staticmethod
    def project_view(project: Project) -> dict:
        return {"id": project.id, "name": project.name, "revision": project.revision, "created_at": project.created_at, "updated_at": project.updated_at}

    @staticmethod
    def conversation_view(conversation: Conversation) -> dict:
        return {"id": conversation.id, "project_id": conversation.project_id, "revision": conversation.revision}

    @staticmethod
    def cursor(session: Session, project_id: str) -> int:
        return session.scalar(select(func.max(TraceEvent.seq)).where(TraceEvent.project_id == project_id)) or 0

    @staticmethod
    def append_event(session: Session, project_id: str, event_type: str, payload: dict, run_id: str | None = None, step_id: str | None = None, revision: int | None = None) -> int:
        seq = Backend.cursor(session, project_id) + 1
        session.add(TraceEvent(project_id=project_id, seq=seq, event_type=event_type, schema_version=1, run_id=run_id, step_id=step_id, entity_revision=revision, payload=payload, occurred_at=utcnow()))
        session.flush()
        return seq

    @staticmethod
    def receipt(session: Session, scope: str, key: str, payload: dict) -> RequestReceipt | None:
        existing = session.get(RequestReceipt, {"scope": scope, "idempotency_key": key})
        if existing and existing.request_hash != payload_hash(payload):
            raise ApiError(409, "idempotency_conflict", "同一请求键对应不同内容")
        return existing

    @staticmethod
    def save_receipt(session: Session, scope: str, key: str, payload: dict, status: int, ids: dict) -> None:
        session.add(RequestReceipt(scope=scope, idempotency_key=key, request_hash=payload_hash(payload), resource_ids=ids, response_status=status, committed_at=utcnow()))

    @staticmethod
    def valid_name(name: str) -> str:
        value = name.strip()
        if not 1 <= len(value) <= 40:
            raise ApiError(422, "invalid_name", "项目名须为 1～40 字符")
        return value

    def create_project(self, name: str, key: str) -> tuple[dict, int]:
        normalized = self.valid_name(name)
        payload = {"name": normalized}
        with self.write() as session:
            receipt = self.receipt(session, "workspace:create-project", key, payload)
            if receipt:
                project = session.get(Project, receipt.resource_ids["project_id"])
                conversation = session.get(Conversation, receipt.resource_ids["conversation_id"])
                return {"project": self.project_view(project), "conversation": self.conversation_view(conversation), "event_cursor": self.cursor(session, project.id), "replayed": True}, receipt.response_status
            project = Project(id=new_id(), name=normalized, revision=1, created_at=utcnow(), updated_at=utcnow())
            conversation = Conversation(id=new_id(), project_id=project.id, revision=1, created_at=utcnow())
            session.add(project)
            session.flush()
            session.add(conversation)
            session.flush()
            cursor = self.append_event(session, project.id, "project.updated", {"id": project.id, "revision": 1, "name": normalized}, revision=1)
            self.save_receipt(session, "workspace:create-project", key, payload, 201, {"project_id": project.id, "conversation_id": conversation.id})
            return {"project": self.project_view(project), "conversation": self.conversation_view(conversation), "event_cursor": cursor, "replayed": False}, 201

    def list_projects(self, cursor: str | None, limit: int) -> dict:
        if not 1 <= limit <= 100:
            raise ApiError(400, "invalid_limit", "limit 须为 1～100")
        with self.read() as session:
            query = select(Project).where(Project.deleted_at.is_(None))
            if cursor:
                try:
                    decoded = json.loads(base64.urlsafe_b64decode(cursor.encode("ascii") + b"=="))
                    if not isinstance(decoded, list) or len(decoded) != 2 or not all(isinstance(item, str) for item in decoded):
                        raise ValueError("游标结构错误")
                    created_at, item_id = decoded
                except (ValueError, TypeError, UnicodeError, binascii.Error) as exc:
                    raise ApiError(400, "invalid_cursor", "项目游标不合法") from exc
                query = query.where(or_(Project.created_at < created_at, and_(Project.created_at == created_at, Project.id < item_id)))
            projects = session.scalars(query.order_by(Project.created_at.desc(), Project.id.desc()).limit(limit + 1)).all()
            items = [self.project_view(item) for item in projects[:limit]]
            next_cursor = None
            if len(projects) > limit:
                last = projects[limit - 1]
                next_cursor = base64.urlsafe_b64encode(json.dumps([last.created_at, last.id]).encode()).decode().rstrip("=")
            return {"items": items, "next_cursor": next_cursor}

    def rename_project(self, project_id: str, name: str, revision: int, key: str) -> tuple[dict, int]:
        normalized = self.valid_name(name)
        payload = {"name": normalized, "expected_revision": revision}
        with self.write() as session:
            receipt = self.receipt(session, f"project:rename:{project_id}", key, payload)
            if receipt:
                project = self.project(session, project_id)
                return {"project": self.project_view(project), "replayed": True}, receipt.response_status
            project = self.project(session, project_id)
            if project.revision != revision:
                raise ApiError(409, "version_conflict", "项目版本已更新", {"current_revision": project.revision})
            project.name = normalized
            project.revision += 1
            project.updated_at = utcnow()
            self.append_event(session, project.id, "project.updated", {"id": project.id, "revision": project.revision, "name": project.name}, revision=project.revision)
            self.save_receipt(session, f"project:rename:{project_id}", key, payload, 200, {"project_id": project.id})
            return {"project": self.project_view(project), "replayed": False}, 200

    def delete_project(self, project_id: str, revision: int, confirm: bool, key: str) -> tuple[dict, int]:
        payload = {"expected_revision": revision, "confirm": confirm}
        with self.write() as session:
            receipt = self.receipt(session, f"project:delete:{project_id}", key, payload)
            if receipt:
                project = session.get(Project, project_id)
                return {"id": project.id, "deleted_at": project.deleted_at, "revision": project.revision, "cleanup_state": "pending", "replayed": True}, receipt.response_status
            if not confirm:
                raise ApiError(422, "delete_not_confirmed", "删除须明确确认")
            project = self.project(session, project_id)
            if project.revision != revision:
                raise ApiError(409, "version_conflict", "项目版本已更新", {"current_revision": project.revision})
            project.deleted_at = utcnow()
            project.updated_at = project.deleted_at
            project.revision += 1
            for run in session.scalars(select(Run).where(Run.project_id == project_id, Run.state.notin_(["completed", "stopped"]))):
                run.state = "stopped"
                run.revision += 1
                run.updated_at = utcnow()
            self.save_receipt(session, f"project:delete:{project_id}", key, payload, 200, {"project_id": project.id})
            return {"id": project.id, "deleted_at": project.deleted_at, "revision": project.revision, "cleanup_state": "pending", "replayed": False}, 200

    def asset_view(self, session: Session, asset: Asset) -> dict:
        file = session.get(FileObject, asset.file_id) if asset.file_id else None
        data = read_png(self.settings, file.storage_key, file.byte_size) if file and file.state == "ready" else None
        available = asset.availability == "ready" and (asset.kind == "text" or data is not None)
        return {
            "id": asset.id, "project_id": asset.project_id, "kind": asset.kind, "title": asset.title,
            "origin": asset.origin, "provenance": asset.provenance, "availability": "ready" if available else "unavailable",
            "mime_type": file.mime_type if file else None, "byte_size": file.byte_size if file else None,
            "width": file.width if file else None, "height": file.height if file else None,
            "text_content": asset.text_content if asset.kind == "text" else None,
            "content_url": f"/api/v1/projects/{asset.project_id}/assets/{asset.id}/content" if available and file else None,
        }

    def get_asset(self, project_id: str, asset_id: str) -> dict:
        with self.read() as session:
            self.project(session, project_id)
            asset = session.get(Asset, asset_id)
            if asset is None or asset.project_id != project_id:
                raise ApiError(404, "asset_not_found", "素材不存在")
            return self.asset_view(session, asset)

    def get_asset_content(self, project_id: str, asset_id: str) -> tuple[bytes, str]:
        with self.read() as session:
            self.project(session, project_id)
            asset = session.get(Asset, asset_id)
            if asset is None or asset.project_id != project_id:
                raise ApiError(404, "asset_not_found", "素材不存在")
            file = session.get(FileObject, asset.file_id) if asset.file_id else None
            data = read_png(self.settings, file.storage_key, file.byte_size) if file and file.state == "ready" else None
            if asset.availability != "ready" or data is None:
                raise ApiError(409, "asset_unavailable", "素材文件不可用")
            return data, file.mime_type

    def run_view(self, session: Session, run: Run) -> dict:
        result_assets = session.scalars(select(Asset).join(ToolCall, Asset.created_by_call_id == ToolCall.id).where(ToolCall.run_id == run.id, Asset.availability == "ready")).all()
        completed_count = sum(self.asset_view(session, asset)["availability"] == "ready" for asset in result_assets)
        return {
            "id": run.id, "project_id": run.project_id, "conversation_id": run.conversation_id,
            "mode": run.mode, "execution_mode": run.execution_mode, "provenance": run.provenance,
            "state": run.state, "revision": run.revision, "goal": run.goal,
            "controller_snapshot": run.controller_snapshot, "active_plan_id": run.active_plan_id,
            "completed_count": completed_count, "attention_reason": run.attention_reason,
            "error_summary": run.error_summary, "allowed_actions": [],
        }

    def snapshot(self, project_id: str) -> dict:
        with self.read() as session:
            project = self.project(session, project_id)
            conversation = session.scalar(select(Conversation).where(Conversation.project_id == project_id))
            messages = session.scalars(select(Message).where(Message.project_id == project_id).order_by(Message.seq.desc()).limit(50)).all()
            runs = session.scalars(select(Run).where(Run.project_id == project_id).order_by(Run.created_at, Run.id)).all()
            assets = session.scalars(select(Asset).where(Asset.project_id == project_id).order_by(Asset.created_at, Asset.id)).all()
            active = next((run for run in runs if run.state not in ("completed", "stopped")), None)
            return {
                "project": self.project_view(project), "conversation": self.conversation_view(conversation),
                "recent_messages": [{"id": item.id, "seq": item.seq, "role": item.role, "content": item.content, "run_id": item.run_id} for item in reversed(messages)],
                "runs": [self.run_view(session, run) for run in runs], "active_run": self.run_view(session, active) if active else None,
                "assets": [self.asset_view(session, asset) for asset in assets], "canvas_items": [],
                "event_cursor": self.cursor(session, project_id), "message_cursor": max((item.seq for item in messages), default=0),
            }

    def create_run(self, project_id: str, payload: dict, key: str) -> tuple[dict, int]:
        payload = {**payload, "goal": (payload.get("goal") or "").strip()}
        payload["provenance"] = payload.get("provenance") or self.settings.mode
        payload["options"] = {**(payload.get("options") or {})}
        if payload["options"].get("outcome", "success") == "success":
            payload["options"].pop("outcome", None)
        with self.write() as session:
            receipt = self.receipt(session, f"run:create:{project_id}", key, payload)
            if receipt:
                self.project(session, project_id)
                run = session.get(Run, receipt.resource_ids["run_id"])
                return {"run": self.run_view(session, run), "event_cursor": self.cursor(session, project_id), "snapshot_url": f"/api/v1/projects/{project_id}/snapshot", "replayed": True}, receipt.response_status
            self.project(session, project_id)
            if self.settings.mode != "simulated":
                raise ApiError(422, "model_unavailable", "当前环境未开放轮次提交")
            if payload.get("provenance", "simulated") != "simulated":
                raise ApiError(422, "invalid_provenance", "不能更改环境来源")
            if payload.get("mode") != "agent" or payload.get("execution_mode") != "auto" or payload.get("input_refs"):
                raise ApiError(422, "unsupported_mode", "本项模拟工具只支持无引用的 Agent 自动模式")
            model = payload.get("model_selection") or {}
            if model != {"controller_id": "demo-controller", "config_version": 1}:
                raise ApiError(422, "model_unavailable", "模拟控制器配置不匹配")
            goal = payload["goal"]
            if not 1 <= len(goal) <= 1600:
                raise ApiError(422, "invalid_goal", "需求须为 1～1600 字符")
            options = payload.get("options") or {}
            if options.get("outcome", "success") not in ("success", "fail") or set(options) - {"outcome"}:
                raise ApiError(422, "invalid_options", "模拟任务参数不合法")
            conversation = session.get(Conversation, payload.get("conversation_id"))
            if conversation is None or conversation.project_id != project_id:
                raise ApiError(404, "conversation_not_found", "对话不存在")
            active = session.scalar(select(Run.id).where(Run.conversation_id == conversation.id, Run.state.notin_(["completed", "stopped"])).limit(1))
            if active:
                raise ApiError(409, "active_run_exists", "当前对话已有活动轮次", {"run_id": active})
            seq = (session.scalar(select(func.max(Message.seq)).where(Message.conversation_id == conversation.id)) or 0) + 1
            run_id = new_id()
            message = Message(id=new_id(), project_id=project_id, conversation_id=conversation.id, run_id=run_id, seq=seq, role="user", content=goal, asset_refs=[], created_at=utcnow())
            session.add(message)
            session.flush()
            run = Run(id=run_id, project_id=project_id, conversation_id=conversation.id, user_message_id=message.id, mode="agent", execution_mode="auto", provenance="simulated", goal=goal, input_refs=[], options_snapshot={"schema_version": 1, **options}, controller_snapshot={"schema_version": 1, "id": "demo-controller", "display_name": "模拟控制器", "config_version": 1}, tool_config_snapshot={"schema_version": 1, "image": "sample-image-v1"}, state="queued", execution_phase="planning", dispatch_paused=False, revision=1, lease_generation=0, created_at=utcnow(), updated_at=utcnow())
            session.add(run)
            session.flush()
            self.append_event(session, project_id, "message.created", {"message_id": message.id, "conversation_id": conversation.id, "message_seq": seq, "role": "user", "run_id": run.id}, run_id=run.id)
            cursor = self.append_event(session, project_id, "run.created", {"run_id": run.id, "state": "queued", "revision": 1, "mode": "agent", "provenance": "simulated"}, run_id=run.id, revision=1)
            self.save_receipt(session, f"run:create:{project_id}", key, payload, 202, {"run_id": run.id})
            return {"run": self.run_view(session, run), "event_cursor": cursor, "snapshot_url": f"/api/v1/projects/{project_id}/snapshot", "replayed": False}, 202

    def get_run(self, project_id: str, run_id: str) -> dict:
        with self.read() as session:
            self.project(session, project_id)
            run = session.get(Run, run_id)
            if run is None or run.project_id != project_id:
                raise ApiError(404, "run_not_found", "轮次不存在")
            return {"run": self.run_view(session, run), "event_cursor": self.cursor(session, project_id)}

    def get_events(self, project_id: str, after: int) -> list[TraceEvent]:
        with self.read() as session:
            self.project(session, project_id)
            maximum = self.cursor(session, project_id)
            if after < 0 or after > maximum:
                raise ApiError(400, "invalid_event_cursor", "事件游标不合法")
            return session.scalars(select(TraceEvent).where(TraceEvent.project_id == project_id, TraceEvent.seq > after).order_by(TraceEvent.seq)).all()
