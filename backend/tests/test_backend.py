from __future__ import annotations

import sqlite3
import socket
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
import httpx
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from mira_backend.api import create_app, format_sse
from mira_backend.cli import migrate
from mira_backend.config import Settings, load_settings
from mira_backend.errors import ApiError
from mira_backend.models import Asset, Checkpoint, FileObject, Message, RequestReceipt, Run, ToolCall, TraceEvent, WorkerSlot
from mira_backend.service import Backend
from mira_backend.storage import checked_path, orphan_files, store_png
from mira_backend.worker import InjectedCrash, claim_next, finish_success, run_once, sample_png


def key(value: str) -> dict:
    return {"Idempotency-Key": value}


def create_project(client, name="咖啡项目", token="project-1"):
    response = client.post("/api/v1/projects", json={"name": name}, headers=key(token))
    assert response.status_code == 201, response.text
    return response.json()


def run_body(conversation_id: str, **changes) -> dict:
    body = {
        "conversation_id": conversation_id, "goal": "咖啡海报与文案", "mode": "agent",
        "execution_mode": "auto", "input_refs": [],
        "model_selection": {"controller_id": "demo-controller", "config_version": 1},
        "options": {},
    }
    body.update(changes)
    return body


def create_run(client, project, token="run-1", **changes):
    project_id = project["project"]["id"]
    response = client.post(f"/api/v1/projects/{project_id}/runs", json=run_body(project["conversation"]["id"], **changes), headers=key(token))
    assert response.status_code == 202, response.text
    return response.json()["run"]


def test_migration_repeated_and_backup_keeps_data(env, monkeypatch, tmp_path):
    settings, _backend, client = env
    project = create_project(client)
    backup = tmp_path / "backup.sqlite3"
    with sqlite3.connect(settings.database_path) as source, sqlite3.connect(backup) as target:
        source.backup(target)
    migrate()
    with sqlite3.connect(settings.database_path) as connection:
        assert connection.execute("select version_num from alembic_version").fetchone()[0] == "09d87b551cf6"
        assert connection.execute("select id from projects").fetchone()[0] == project["project"]["id"]
        assert connection.execute("pragma foreign_key_list(runs)").fetchall()
    with sqlite3.connect(backup) as connection:
        assert connection.execute("select id from projects").fetchone()[0] == project["project"]["id"]


def test_mode_isolation_and_real_rejection(env, tmp_path):
    _settings, _backend, client = env
    simulated = create_project(client)
    real_settings = Settings("real", tmp_path)
    assert real_settings.database_path != _settings.database_path
    assert real_settings.file_root != _settings.file_root
    with TestClient(create_app(real_settings)) as real_client:
        assert real_client.get("/api/v1/health").json()["mode"] == "real"
    with pytest.raises(ValueError, match="不能运行 Worker"):
        run_once(Backend(Settings("replay", tmp_path)))
    with TestClient(create_app(Settings("replay", tmp_path))) as replay_client:
        assert replay_client.post("/api/v1/projects", json={"name": "不能写入"}, headers=key("replay-write")).json()["error"]["code"] == "read_only"
    assert simulated["project"]["id"]


def test_empty_configuration_defaults_to_local_real(monkeypatch, tmp_path):
    monkeypatch.delenv("MIRA_MODE", raising=False)
    monkeypatch.setenv("MIRA_DATA_ROOT", str(tmp_path))
    settings = load_settings()
    assert settings.mode == "real" and settings.database_path.parent == tmp_path / "real"
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/v1/health").json()["mode"] == "real"


def test_project_create_idempotency_validation_and_restart(env):
    settings, backend, client = env
    first = create_project(client, "  咖啡项目  ")
    repeated = client.post("/api/v1/projects", json={"name": "咖啡项目"}, headers=key("project-1"))
    assert repeated.status_code == 201 and repeated.json()["replayed"] is True
    assert repeated.json()["project"]["id"] == first["project"]["id"]
    conflict = client.post("/api/v1/projects", json={"name": "另一项目"}, headers=key("project-1"))
    assert conflict.status_code == 409 and conflict.json()["error"]["code"] == "idempotency_conflict"
    assert client.post("/api/v1/projects", json={"name": " "}, headers=key("blank")).status_code == 422
    assert client.post("/api/v1/projects", json={"name": "x" * 41}, headers=key("long")).status_code == 422
    assert client.post("/api/v1/projects", json={"name": "缺键"}).status_code == 400
    listing = client.get("/api/v1/projects").json()
    assert [item["id"] for item in listing["items"]] == [first["project"]["id"]]
    assert client.get("/api/v1/projects?cursor=broken").status_code == 400
    assert client.get("/api/v1/projects?limit=bad").status_code == 400
    create_project(client, "第二项目", "project-2")
    page = client.get("/api/v1/projects?limit=1").json()
    assert len(page["items"]) == 1 and page["next_cursor"]
    assert len(client.get("/api/v1/projects", params={"limit": 1, "cursor": page["next_cursor"]}).json()["items"]) == 1
    with TestClient(create_app(settings)) as reopened:
        snapshot = reopened.get(f"/api/v1/projects/{first['project']['id']}/snapshot")
        assert snapshot.status_code == 200
        assert snapshot.json()["conversation"]["id"] == first["conversation"]["id"]
    with backend.read() as session:
        assert session.scalar(select(func.count(RequestReceipt.scope))) == 2


def test_rename_delete_version_and_access(env):
    settings, _backend, client = env
    project = create_project(client)
    project_id = project["project"]["id"]
    path = f"/api/v1/projects/{project_id}"
    renamed = client.patch(path, json={"name": "新名称", "expected_revision": 1}, headers=key("rename-1"))
    assert renamed.status_code == 200 and renamed.json()["project"]["revision"] == 2
    replayed = client.patch(path, json={"name": "新名称", "expected_revision": 1}, headers=key("rename-1"))
    assert replayed.status_code == 200 and replayed.json()["replayed"] is True
    stale = client.patch(path, json={"name": "过期", "expected_revision": 1}, headers=key("rename-2"))
    assert stale.status_code == 409 and stale.json()["error"]["details"]["current_revision"] == 2
    assert client.request("DELETE", path, json={"expected_revision": 2, "confirm": False}, headers=key("delete-no")).status_code == 422
    assert client.request("DELETE", path, json={"expected_revision": 1, "confirm": True}, headers=key("delete-stale")).status_code == 409
    deleted = client.request("DELETE", path, json={"expected_revision": 2, "confirm": True}, headers=key("delete-yes"))
    assert deleted.status_code == 200 and deleted.json()["cleanup_state"] == "pending"
    assert client.get("/api/v1/projects").json()["items"] == []
    with TestClient(create_app(settings)) as reopened:
        assert reopened.get(path + "/snapshot").status_code == 410
        assert reopened.get(path + "/assets/any").status_code == 410
        assert reopened.get(path + "/events?after=0").status_code == 410


def test_snapshot_event_cursor_and_sse_format(env):
    _settings, backend, client = env
    project = create_project(client)
    project_id = project["project"]["id"]
    cursor = client.get(f"/api/v1/projects/{project_id}/snapshot").json()["event_cursor"]
    client.patch(f"/api/v1/projects/{project_id}", json={"name": "更新", "expected_revision": 1}, headers=key("rename"))
    events = backend.get_events(project_id, cursor)
    assert len(events) == 1 and events[0].seq == cursor + 1 and events[0].event_type == "project.updated"
    wire = format_sse(events[0])
    assert f"id: {project_id}:{cursor + 1}\n" in wire
    assert "event: project.updated\n" in wire
    assert client.get(f"/api/v1/projects/{project_id}/events?after=999").status_code == 400
    assert client.get(f"/api/v1/projects/{project_id}/events", headers={"Last-Event-ID": "other:1"}).status_code == 400


def test_live_sse_replays_event_after_snapshot(env, tmp_path):
    _settings, _backend, client = env
    project = create_project(client)
    project_id = project["project"]["id"]
    cursor = client.get(f"/api/v1/projects/{project_id}/snapshot").json()["event_cursor"]
    client.patch(f"/api/v1/projects/{project_id}", json={"name": "订阅后更新", "expected_revision": 1}, headers=key("sse-rename"))
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    variables = {**__import__("os").environ, "MIRA_MODE": "simulated", "MIRA_DATA_ROOT": str(tmp_path)}
    process = subprocess.Popen([sys.executable, "-m", "uvicorn", "mira_backend.api:app", "--host", "127.0.0.1", "--port", str(port), "--log-level", "error"], cwd=Path(__file__).resolve().parents[1], env=variables, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        url = f"http://127.0.0.1:{port}"
        for _ in range(40):
            try:
                if httpx.get(url + "/api/v1/health", timeout=1).status_code == 200:
                    break
            except httpx.TransportError:
                time.sleep(0.1)
        else:
            pytest.fail("SSE 测试服务未启动")
        with httpx.stream("GET", url + f"/api/v1/projects/{project_id}/events?after={cursor}", timeout=5) as response:
            assert response.status_code == 200
            assert next(response.iter_lines()) == f"id: {project_id}:{cursor + 1}"
    finally:
        process.terminate()
        process.wait(timeout=10)


def test_simulated_run_success_asset_read_and_restart(env):
    settings, backend, client = env
    project = create_project(client)
    project_id = project["project"]["id"]
    run = create_run(client, project)
    duplicate = client.post(f"/api/v1/projects/{project_id}/runs", json=run_body(project["conversation"]["id"]), headers=key("run-1"))
    assert duplicate.status_code == 202 and duplicate.json()["run"]["id"] == run["id"]
    semantic_replay = client.post(f"/api/v1/projects/{project_id}/runs", json=run_body(project["conversation"]["id"], provenance="simulated", options={"outcome": "success"}), headers=key("run-1"))
    assert semantic_replay.status_code == 202 and semantic_replay.json()["run"]["id"] == run["id"]
    assert client.post(f"/api/v1/projects/{project_id}/runs/{run['id']}/actions", json={"action": "pause"}, headers=key("unsupported")).json()["error"]["code"] == "unsupported_action"
    second = client.post(f"/api/v1/projects/{project_id}/runs", json=run_body(project["conversation"]["id"]), headers=key("run-2"))
    assert second.status_code == 409 and second.json()["error"]["code"] == "active_run_exists"
    with backend.read() as session:
        assert session.scalar(select(func.count(Message.id)).where(Message.project_id == project_id)) == 1
        assert session.scalar(select(func.count(TraceEvent.seq)).where(TraceEvent.project_id == project_id, TraceEvent.event_type == "run.created")) == 1
    assert run_once(Backend(settings)) == run["id"]
    with TestClient(create_app(settings)) as reopened:
        snapshot = reopened.get(f"/api/v1/projects/{project_id}/snapshot").json()
        assert snapshot["runs"][0]["state"] == "completed"
        assert snapshot["runs"][0]["completed_count"] == 2
        assert len(snapshot["assets"]) == 2
        image = next(asset for asset in snapshot["assets"] if asset["kind"] == "image")
        assert image["provenance"] == "simulated" and image["availability"] == "ready"
        content = reopened.get(image["content_url"])
        assert content.status_code == 200 and content.content == sample_png(run["goal"])
        assert content.headers["content-type"].startswith("image/png")
        with backend.read() as session:
            call = session.scalar(select(ToolCall).where(ToolCall.run_id == run["id"]))
            assert call.state == "succeeded" and call.result_ref == image["id"]
            assert session.scalar(select(func.count(Checkpoint.id)).where(Checkpoint.run_id == run["id"])) == 2
            assert session.scalar(select(func.count(TraceEvent.seq)).where(TraceEvent.project_id == project_id, TraceEvent.event_type == "asset.created")) == 2
            states = session.scalars(select(TraceEvent).where(TraceEvent.project_id == project_id, TraceEvent.run_id == run["id"], TraceEvent.event_type == "run.state_changed").order_by(TraceEvent.seq)).all()
            assert [event.payload["to"] for event in states] == ["planning", "running", "completed"]
        other = create_project(reopened, "另一个项目", "project-2")
        assert reopened.get(f"/api/v1/projects/{other['project']['id']}/assets/{image['id']}/content").status_code == 404
        assert reopened.get(f"/api/v1/projects/{project_id}/assets/..%2F..%2Fsecret/content").status_code in (400, 404)
        with backend.read() as session:
            file = session.get(FileObject, session.get(Asset, image["id"]).file_id)
            path = settings.file_root / file.storage_key
        path.rename(path.with_suffix(".hidden"))
        missing = reopened.get(f"/api/v1/projects/{project_id}/assets/{image['id']}").json()
        assert missing["availability"] == "unavailable" and missing["content_url"] is None
        unavailable = reopened.get(f"/api/v1/projects/{project_id}/assets/{image['id']}/content")
        assert unavailable.status_code == 409 and unavailable.json()["error"]["code"] == "asset_unavailable"
        current_assets = reopened.get(f"/api/v1/projects/{project_id}/snapshot").json()["assets"]
        assert next(asset for asset in current_assets if asset["id"] == image["id"])["content_url"] is None
        deleted = reopened.request("DELETE", f"/api/v1/projects/{project_id}", json={"expected_revision": 1, "confirm": True}, headers=key("delete-with-asset"))
        assert deleted.status_code == 200
        assert reopened.get(f"/api/v1/projects/{project_id}/assets/{image['id']}/content").status_code == 410
        assert path.with_suffix(".hidden").exists()


def test_file_failures_leave_no_ready_asset(env):
    settings, backend, client = env
    project = create_project(client)
    run = create_run(client, project)
    with pytest.raises(ValueError):
        store_png(settings, b"invalid png")
    with pytest.raises(InjectedCrash):
        run_once(backend, fault_at="before_db_commit")
    with backend.read() as session:
        assert session.scalar(select(func.count(Asset.id))) == 0
        assert session.scalar(select(func.count(TraceEvent.seq)).where(TraceEvent.event_type == "asset.created")) == 0
        keys = set(session.scalars(select(FileObject.storage_key)).all())
    assert len(orphan_files(settings, keys)) == 1
    assert len(orphan_files(settings, keys)) == 1
    with pytest.raises(ValueError):
        checked_path(settings, "../../secret.png")
    assert run_once(backend) is None
    with backend.write() as session:
        session.get(WorkerSlot, 1).lease_until = "2000-01-01T00:00:00+00:00"
    assert run_once(Backend(settings)) is None
    with backend.read() as session:
        assert session.get(Run, run["id"]).state == "needs_attention"
        assert session.scalar(select(func.count(Asset.id))) == 0
    assert backend.get_run(project["project"]["id"], run["id"])["run"]["state"] == "needs_attention"


def test_real_run_rejected_and_provenance_spoof(env, tmp_path, monkeypatch):
    _settings, _backend, client = env
    project = create_project(client)
    path = f"/api/v1/projects/{project['project']['id']}/runs"
    spoof = client.post(path, json=run_body(project["conversation"]["id"], provenance="real"), headers=key("spoof"))
    assert spoof.status_code == 422 and spoof.json()["error"]["code"] == "invalid_provenance"
    monkeypatch.setenv("MIRA_MODE", "real")
    migrate()
    with TestClient(create_app(Settings("real", tmp_path))) as real:
        real_project = create_project(real, token="real-project")
        blocked = real.post(f"/api/v1/projects/{real_project['project']['id']}/runs", json=run_body(real_project["conversation"]["id"]), headers=key("real-run"))
        assert blocked.status_code == 422 and blocked.json()["error"]["code"] == "model_unavailable"
        assert real.get(f"/api/v1/projects/{real_project['project']['id']}/snapshot").json()["runs"] == []


def test_two_workers_compete_and_old_generation_cannot_finish(env):
    settings, backend, client = env
    project = create_project(client)
    run = create_run(client, project)
    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(lambda owner: claim_next(Backend(settings), owner), ["one", "two"]))
    assert sum(item is not None for item in results) == 1
    winner = "one" if results[0] else "two"
    generation = next(item[1] for item in results if item)
    assert backend.get_run(project["project"]["id"], run["id"])["run"]["state"] == "planning"
    with backend.write() as session:
        session.get(WorkerSlot, 1).lease_until = "2000-01-01T00:00:00+00:00"
    assert claim_next(Backend(settings), "replacement") is not None
    with pytest.raises(ApiError, match="领取权已失效"):
        finish_success(backend, run["id"], "missing", winner, generation, ("x", 1, 1, 1))


def test_crash_after_intent_restarts_to_attention(env):
    settings, backend, client = env
    project = create_project(client)
    run = create_run(client, project)
    with pytest.raises(InjectedCrash):
        run_once(backend, owner="crashed", fault_at="after_intent")
    with backend.read() as session:
        assert session.scalar(select(func.count(ToolCall.id)).where(ToolCall.run_id == run["id"])) == 1
        assert session.scalar(select(func.count(Checkpoint.id)).where(Checkpoint.run_id == run["id"])) == 1
    with backend.write() as session:
        session.get(WorkerSlot, 1).lease_until = "2000-01-01T00:00:00+00:00"
    assert run_once(Backend(settings), owner="restarted") is None
    with TestClient(create_app(settings)) as reopened:
        state = reopened.get(f"/api/v1/projects/{project['project']['id']}/runs/{run['id']}").json()["run"]
        assert state["state"] == "needs_attention" and state["attention_reason"] == "outcome_unknown"
        with backend.read() as session:
            assert session.scalar(select(func.count(ToolCall.id)).where(ToolCall.run_id == run["id"])) == 1


def test_worker_process_exits_after_intent_then_restarts(env, tmp_path):
    settings, backend, client = env
    project = create_project(client)
    run = create_run(client, project)
    variables = {**__import__("os").environ, "MIRA_MODE": "simulated", "MIRA_DATA_ROOT": str(tmp_path)}
    command = "from mira_backend.config import load_settings; from mira_backend.service import Backend; from mira_backend.worker import run_once; run_once(Backend(load_settings()), owner='crashed-process', fault_at='after_intent')"
    stopped = subprocess.run([sys.executable, "-c", command], cwd=Path(__file__).resolve().parents[1], env=variables, capture_output=True, text=True, timeout=15)
    assert stopped.returncode != 0 and "InjectedCrash" in stopped.stderr
    with backend.write() as session:
        session.get(WorkerSlot, 1).lease_until = "2000-01-01T00:00:00+00:00"
    restarted = subprocess.run([sys.executable, "-m", "mira_backend.cli", "worker", "--once"], cwd=Path(__file__).resolve().parents[1], env=variables, capture_output=True, text=True, timeout=15)
    assert restarted.returncode == 0, restarted.stderr
    with TestClient(create_app(settings)) as reopened:
        current = reopened.get(f"/api/v1/projects/{project['project']['id']}/runs/{run['id']}").json()["run"]
        assert current["state"] == "needs_attention" and current["attention_reason"] == "outcome_unknown"
    with backend.read() as session:
        assert session.scalar(select(func.count(ToolCall.id)).where(ToolCall.run_id == run["id"])) == 1


def test_deleted_project_blocks_late_worker_result(env):
    settings, backend, client = env
    project = create_project(client)
    run = create_run(client, project)
    with pytest.raises(InjectedCrash):
        run_once(backend, owner="late", fault_at="after_intent")
    deleted = client.request("DELETE", f"/api/v1/projects/{project['project']['id']}", json={"expected_revision": 1, "confirm": True}, headers=key("delete-active"))
    assert deleted.status_code == 200
    with backend.read() as session:
        slot = session.get(WorkerSlot, 1)
        call = session.scalar(select(ToolCall).where(ToolCall.run_id == run["id"]))
        with pytest.raises(ApiError, match="项目或轮次已停止"):
            finish_success(backend, run["id"], call.id, "late", slot.generation, store_png(settings, sample_png(run["goal"])))
    with backend.read() as session:
        assert session.scalar(select(func.count(Asset.id))) == 0


def test_simulated_failure_is_persisted_and_sanitized(env):
    settings, backend, client = env
    project = create_project(client)
    run = create_run(client, project, options={"outcome": "fail"})
    assert run_once(Backend(settings)) == run["id"]
    with TestClient(create_app(settings)) as reopened:
        current = reopened.get(f"/api/v1/projects/{project['project']['id']}/runs/{run['id']}").json()["run"]
        assert current["state"] == "needs_attention" and current["attention_reason"] == "simulated_tool_error"
        assert current["completed_count"] == 0 and current["error_summary"] == "模拟工具执行失败"
    with backend.read() as session:
        call = session.scalar(select(ToolCall).where(ToolCall.run_id == run["id"]))
        assert call.error_code == "simulated_tool_error"
        assert run["goal"] not in call.error_summary
        assert "\\" not in call.error_summary


def test_worker_cli_runs_in_separate_process(env, tmp_path, monkeypatch):
    settings, _backend, client = env
    project = create_project(client)
    run = create_run(client, project)
    env_vars = {**__import__("os").environ, "MIRA_MODE": "simulated", "MIRA_DATA_ROOT": str(tmp_path)}
    completed = subprocess.run([sys.executable, "-m", "mira_backend.cli", "worker", "--once"], cwd=Path(__file__).resolve().parents[1], env=env_vars, capture_output=True, text=True, timeout=15)
    assert completed.returncode == 0, completed.stderr
    with TestClient(create_app(settings)) as reopened:
        snapshot = reopened.get(f"/api/v1/projects/{project['project']['id']}/snapshot").json()
        assert snapshot["runs"][0]["id"] == run["id"] and snapshot["runs"][0]["state"] == "completed"
