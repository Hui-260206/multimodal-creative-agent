from __future__ import annotations

import hashlib
import io
import time
from datetime import datetime, timedelta, timezone

from PIL import Image
from sqlalchemy import select

from .config import Settings
from .errors import ApiError
from .models import Asset, Checkpoint, FileObject, Plan, Project, Run, Step, ToolCall, WorkerSlot, utcnow
from .service import Backend, new_id
from .storage import store_png


class InjectedCrash(RuntimeError):
    pass


def _lease_time() -> str:
    return (datetime.now(timezone.utc) + timedelta(seconds=30)).isoformat()


def _fenced(session, run_id: str, owner: str, generation: int) -> tuple[Run, WorkerSlot]:
    slot = session.get(WorkerSlot, 1)
    run = session.get(Run, run_id)
    if not slot or not run or slot.owner != owner or slot.generation != generation or run.lease_generation != generation or (slot.lease_until or "") <= utcnow():
        raise ApiError(409, "lease_expired", "Worker 领取权已失效")
    project = session.get(Project, run.project_id)
    if project is None or project.deleted_at or run.state not in ("planning", "running"):
        raise ApiError(409, "state_conflict", "项目或轮次已停止")
    return run, slot


def claim_next(backend: Backend, owner: str) -> tuple[str, int] | None:
    if backend.settings.mode == "replay":
        raise ValueError("历史回放环境不能运行 Worker")
    with backend.write() as session:
        slot = session.get(WorkerSlot, 1)
        if slot is None:
            slot = WorkerSlot(id=1, generation=0)
            session.add(slot)
            session.flush()
        now = utcnow()
        if slot.owner and slot.lease_until and slot.lease_until > now:
            return None
        if slot.owner:
            previous = session.scalar(select(Run).where(Run.lease_owner == slot.owner, Run.lease_generation == slot.generation, Run.state.in_(["planning", "running"])))
            if previous:
                unresolved = session.scalar(select(ToolCall.id).where(ToolCall.run_id == previous.id, ToolCall.state.in_(["prepared", "submitted", "pending", "unknown"])).limit(1))
                old = previous.state
                previous.state = "needs_attention" if unresolved else "queued"
                previous.attention_reason = "outcome_unknown" if unresolved else None
                previous.error_summary = "原调用结果待核对" if unresolved else None
                previous.revision += 1
                previous.updated_at = now
                backend.append_event(session, previous.project_id, "run.state_changed", {"run_id": previous.id, "from": old, "to": previous.state, "revision": previous.revision, "reason_code": previous.attention_reason, "allowed_actions": []}, run_id=previous.id, revision=previous.revision)
        slot.owner = None
        slot.lease_until = None
        run = session.scalar(select(Run).where(Run.state == "queued").order_by(Run.created_at, Run.id).limit(1))
        if run is None:
            return None
        project = backend.project(session, run.project_id)
        if project.deleted_at:
            return None
        slot.generation += 1
        slot.owner = owner
        slot.lease_until = _lease_time()
        run.lease_owner = owner
        run.lease_until = slot.lease_until
        run.lease_generation = slot.generation
        run.state = "planning"
        run.revision += 1
        run.updated_at = now
        backend.append_event(session, run.project_id, "run.state_changed", {"run_id": run.id, "from": "queued", "to": "planning", "revision": run.revision, "allowed_actions": []}, run_id=run.id, revision=run.revision)
        return run.id, slot.generation


def prepare_call(backend: Backend, run_id: str, owner: str, generation: int) -> str:
    with backend.write() as session:
        run, _slot = _fenced(session, run_id, owner, generation)
        if run.state != "planning":
            raise ApiError(409, "state_conflict", "轮次不在可执行阶段")
        plan = Plan(id=new_id(), run_id=run.id, version=1, status="approved", deliverables=[{"kind": "image", "count": 1}, {"kind": "text", "count": 1}], created_at=utcnow())
        session.add(plan)
        session.flush()
        step = Step(id=new_id(), plan_id=plan.id, ordinal=1, kind="image", title="模拟图文任务", state="running", revision=1, created_at=utcnow())
        session.add(step)
        session.flush()
        call = ToolCall(id=new_id(), run_id=run.id, step_id=step.id, phase="executing", attempt=1, tool_id="sample-image-v1", request_key=f"simulated:{run.id}:1", state="prepared", request_summary="确定性模拟图文任务", lease_generation=generation, created_at=utcnow(), updated_at=utcnow())
        session.add(call)
        run.active_plan_id = plan.id
        run.execution_phase = "executing"
        run.state = "running"
        run.revision += 1
        run.updated_at = utcnow()
        session.flush()
        session.add(Checkpoint(id=new_id(), run_id=run.id, seq=1, run_revision=run.revision, completed_step_ids=[], asset_ids=[], pending_call_ids=[call.id], lease_generation=generation, schema_version=1, created_at=utcnow()))
        backend.append_event(session, run.project_id, "plan.ready", {"run_id": run.id, "plan_id": plan.id, "plan_version": 1, "run_revision": run.revision, "requires_confirmation": False}, run_id=run.id, revision=run.revision)
        backend.append_event(session, run.project_id, "run.state_changed", {"run_id": run.id, "from": "planning", "to": "running", "revision": run.revision, "allowed_actions": []}, run_id=run.id, revision=run.revision)
        backend.append_event(session, run.project_id, "step.state_changed", {"run_id": run.id, "step_id": step.id, "state": "running", "revision": step.revision, "completed_count": 0}, run_id=run.id, step_id=step.id, revision=step.revision)
        backend.append_event(session, run.project_id, "tool_call.updated", {"run_id": run.id, "call_id": call.id, "step_id": step.id, "state": "prepared", "attempt": 1}, run_id=run.id, step_id=step.id)
        return call.id


def sample_png(goal: str) -> bytes:
    digest = hashlib.sha256(goal.encode("utf-8")).digest()
    image = Image.new("RGB", (4, 4), (digest[0], digest[1], digest[2]))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def _release(slot: WorkerSlot, run: Run) -> None:
    slot.owner = None
    slot.lease_until = None
    run.lease_owner = None
    run.lease_until = None


def finish_success(backend: Backend, run_id: str, call_id: str, owner: str, generation: int, stored: tuple[str, int, int, int], fault_at: str | None = None) -> list[str]:
    key, size, width, height = stored
    with backend.write() as session:
        run, slot = _fenced(session, run_id, owner, generation)
        call = session.get(ToolCall, call_id)
        step = session.get(Step, call.step_id)
        existing_file = session.scalar(select(FileObject).where(FileObject.storage_key == key))
        file = existing_file or FileObject(id=new_id(), storage_key=key, mime_type="image/png", byte_size=size, width=width, height=height, state="ready", created_at=utcnow())
        if existing_file is None:
            session.add(file)
            session.flush()
        image = Asset(id=new_id(), project_id=run.project_id, kind="image", title="模拟样本图", origin="generated", provenance="simulated", file_id=file.id, created_by_call_id=call.id, availability="ready", created_at=utcnow())
        caption = Asset(id=new_id(), project_id=run.project_id, kind="text", title="模拟文案", origin="generated", provenance="simulated", text_content="模拟文案，仅用于持久化验证", created_by_call_id=call.id, availability="ready", created_at=utcnow())
        session.add_all([image, caption])
        call.state = "succeeded"
        call.result_ref = image.id
        call.updated_at = utcnow()
        step.state = "succeeded"
        step.revision += 1
        run.state = "completed"
        run.revision += 1
        run.updated_at = utcnow()
        session.flush()
        session.add(Checkpoint(id=new_id(), run_id=run.id, seq=2, run_revision=run.revision, completed_step_ids=[step.id], asset_ids=[image.id, caption.id], pending_call_ids=[], lease_generation=generation, schema_version=1, created_at=utcnow()))
        backend.append_event(session, run.project_id, "tool_call.updated", {"run_id": run.id, "call_id": call.id, "step_id": step.id, "state": "succeeded", "attempt": 1}, run_id=run.id, step_id=step.id)
        for asset in (image, caption):
            backend.append_event(session, run.project_id, "asset.created", {"asset_id": asset.id, "run_id": run.id, "call_id": call.id, "provenance": "simulated", "late_result": False}, run_id=run.id)
        backend.append_event(session, run.project_id, "step.state_changed", {"run_id": run.id, "step_id": step.id, "state": "succeeded", "revision": step.revision, "completed_count": 2}, run_id=run.id, step_id=step.id, revision=step.revision)
        backend.append_event(session, run.project_id, "run.state_changed", {"run_id": run.id, "from": "running", "to": "completed", "revision": run.revision, "allowed_actions": []}, run_id=run.id, revision=run.revision)
        _release(slot, run)
        if fault_at == "before_db_commit":
            raise InjectedCrash("数据库提交前模拟失败")
        return [image.id, caption.id]


def finish_failure(backend: Backend, run_id: str, call_id: str, owner: str, generation: int) -> None:
    with backend.write() as session:
        run, slot = _fenced(session, run_id, owner, generation)
        call = session.get(ToolCall, call_id)
        step = session.get(Step, call.step_id)
        call.state = "failed"
        call.error_code = "simulated_tool_error"
        call.error_summary = "模拟工具执行失败"
        call.updated_at = utcnow()
        step.state = "failed"
        step.revision += 1
        run.state = "needs_attention"
        run.attention_reason = "simulated_tool_error"
        run.error_summary = "模拟工具执行失败"
        run.revision += 1
        run.updated_at = utcnow()
        session.add(Checkpoint(id=new_id(), run_id=run.id, seq=2, run_revision=run.revision, completed_step_ids=[], asset_ids=[], pending_call_ids=[], lease_generation=generation, schema_version=1, created_at=utcnow()))
        backend.append_event(session, run.project_id, "tool_call.updated", {"run_id": run.id, "call_id": call.id, "step_id": step.id, "state": "failed", "attempt": 1}, run_id=run.id, step_id=step.id)
        backend.append_event(session, run.project_id, "run.state_changed", {"run_id": run.id, "from": "running", "to": "needs_attention", "revision": run.revision, "reason_code": "simulated_tool_error", "allowed_actions": []}, run_id=run.id, revision=run.revision)
        _release(slot, run)


def run_once(backend: Backend, owner: str | None = None, fault_at: str | None = None) -> str | None:
    owner = owner or new_id()
    claimed = claim_next(backend, owner)
    if claimed is None:
        return None
    run_id, generation = claimed
    call_id = prepare_call(backend, run_id, owner, generation)
    if fault_at == "after_intent":
        raise InjectedCrash("调用意图已保存，模拟进程崩溃")
    with backend.read() as session:
        run = session.get(Run, run_id)
        fail = run.options_snapshot.get("outcome") == "fail"
        goal = run.goal
    if fail:
        finish_failure(backend, run_id, call_id, owner, generation)
        return run_id
    stored = store_png(backend.settings, sample_png(goal))
    if fault_at == "after_file":
        raise InjectedCrash("文件已落盘，模拟数据库提交前崩溃")
    finish_success(backend, run_id, call_id, owner, generation, stored, fault_at=fault_at)
    return run_id


def run_loop(settings: Settings, once: bool = False) -> None:
    if settings.mode == "replay":
        raise ValueError("历史回放环境不能运行 Worker")
    backend = Backend(settings)
    if once:
        run_once(backend)
        return
    while True:
        if run_once(backend) is None:
            time.sleep(0.5)
