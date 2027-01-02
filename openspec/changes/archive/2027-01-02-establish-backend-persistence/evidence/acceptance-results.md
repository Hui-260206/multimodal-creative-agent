# 第 05 项运行验收记录

2027-01-02 · `establish-backend-persistence` v0.1 · 实施者自测完成；负责人随后要求归档，验收范围见[提案最终记录](../proposal.md)。需求见三份[增量规格](../specs/project-persistence/spec.md)，任务见 [tasks.md](../tasks.md)。本记录的“通过”只指隔离模拟与本机接口场景，不代表真实模型能力通过。

## 环境与命令

- Windows、Python 3.11.5；独立 `backend/.venv`。FastAPI 0.115.12、SQLAlchemy 2.0.40、Alembic 1.15.2、Pillow 11.1.0，完整锁定版本见 [requirements.lock](../../../../../backend/requirements.lock)。
- `MIRA_MODE=simulated`，测试使用 pytest 独立临时目录；真实模式另用独立数据库检查提交阻断。没有供应商密钥或网络模型调用。
- 在 `backend/` 执行 `.venv/Scripts/python.exe -m pytest -q`：**16 passed，1 warning**。警告来自 Starlette TestClient 对 AnyIO 旧别名的使用，不影响本次断言结果。
- 在已迁移库执行 `.venv/Scripts/alembic.exe -c alembic.ini check`：`No new upgrade operations detected.`；`compileall -q mira_backend migrations` 通过。空库迁移及同库再次迁移均成功。
- 初次开发验证中发现迁移连接先执行 PRAGMA 会令版本号写入未提交，导致第二次迁移重复建表。已改为连接建立时设置 PRAGMA；在新库连续迁移两次验证版本号 `09d87b551cf6`。受影响的无数据临时库已检查并重建，未改动用户数据。

## 场景结果

测试实现见 [test_backend.py](../../../../../backend/tests/test_backend.py)。所有证据均来自实际执行的本机 API、数据库检查、独立 Worker 进程或故障注入。

| 场景 | 结果 | 实际核查与证据 |
|---|---|---|
| AC-05-01 | 通过 | 新建项目后重开 API，项目与主对话 ID 保持；空库、重复迁移与备份库中的项目 ID 一致。`test_project_create_idempotency_validation_and_restart`、`test_migration_repeated_and_backup_keeps_data` |
| AC-05-02 | 通过 | 同键重送仍为 201 且 `replayed:true`，项目数不增加；同键异义为 409 `idempotency_conflict`。`test_project_create_idempotency_validation_and_restart` |
| AC-05-03 | 通过 | 第一请求改名至 revision 2，另一请求带 revision 1 返回 409 和当前版本，名称未覆盖。`test_rename_delete_version_and_access` |
| AC-05-04 | 通过 | 空白名、41 字符名返回 422；合法请求缺幂等键返回 400。`test_project_create_idempotency_validation_and_restart` |
| AC-05-05 | 通过 | 快照游标 k 后改名，实际 HTTP SSE 从 k 收到 `id: <project>:k+1` 的 `project.updated`；错误项目游标与未来游标返回 400。`test_snapshot_event_cursor_and_sse_format`、`test_live_sse_replays_event_after_snapshot` |
| AC-05-06 | 通过 | 确认删除响应 `cleanup_state=pending`；重开后列表无项目，快照、素材、事件返回 410。`test_rename_delete_version_and_access` |
| AC-05-07 | 通过 | `confirm=false` 返回 422，旧版本删除返回 409，项目仍可读取。`test_rename_delete_version_and_access` |
| AC-05-08 | 通过 | 独立 Worker 完成后重开 API，模拟图片与文案 ID 保持；PNG 原字节、MIME、尺寸、来源均正确。`test_simulated_run_success_asset_read_and_restart`、`test_worker_cli_runs_in_separate_process` |
| AC-05-09 | 通过 | 将图片文件移离受控键后，素材元数据变 `unavailable`，快照不再给内容 URL，内容接口返回 409 `asset_unavailable`。`test_simulated_run_success_asset_read_and_restart` |
| AC-05-10 | 通过 | 另一项目的素材 ID 返回 404；越界文件键被拒绝，API 路径片段不能取出文件。`test_simulated_run_success_asset_read_and_restart`、`test_file_failures_leave_no_ready_asset` |
| AC-05-11 | 通过 | 项目删除后即使原文件还留在磁盘，内容接口返回 410。`test_simulated_run_success_asset_read_and_restart` |
| AC-05-12 | 通过 | 非法 PNG 在保存前被拒绝；文件落盘后注入数据库提交前失败，ready 素材与 `asset.created` 均为 0，孤立文件为 1；重复调度未新增素材，租约过期后进入待核对。`test_file_failures_leave_no_ready_asset` |
| AC-05-13 | 通过 | 测试环境创建一条 queued 模拟轮次；同键同语义重送只留一条用户消息和 `run.created`，已有活动轮用新键返回 409。`test_simulated_run_success_asset_read_and_restart` |
| AC-05-14 | 通过 | 真实环境在无模型目录时提交返回 422 `model_unavailable`，模拟环境伪造 `real` 返回 422 `invalid_provenance`；环境数据库与文件目录分开，回放拒绝写入和 Worker。`test_real_run_rejected_and_provenance_spoof`、`test_mode_isolation_and_real_rejection` |
| AC-05-15 | 通过 | 同一主对话已有 queued 轮次时，新键提交返回 409 `active_run_exists`，消息仍只有一条。`test_simulated_run_success_asset_read_and_restart` |
| AC-05-16 | 通过 | 两个 Worker 并发领取仅一方成功；强制租约过期后，旧代数回写返回 `lease_expired`。`test_two_workers_compete_and_old_generation_cannot_finish` |
| AC-05-17 | 通过 | 独立 Worker 进程保存 ToolCall 意图后异常退出；租约过期再启动另一进程。原 ToolCall 和 Checkpoint 各 1 条，轮次进入 `needs_attention/outcome_unknown`，没有再次派发。`test_crash_after_intent_restarts_to_attention`、`test_worker_process_exits_after_intent_then_restarts` |
| AC-05-18 | 通过 | Worker 独立进程完成后重启 API，轮次为 completed，素材 2 份，ToolCall 结果指向图片 ID，Checkpoint 2 条，`asset.created` 2 条；均标 `simulated`。`test_simulated_run_success_asset_read_and_restart`、`test_worker_cli_runs_in_separate_process` |
| AC-05-19 | 通过 | 控制失败后重启，轮次为 `needs_attention`、完成数 0，ToolCall 错误码为 `simulated_tool_error`；公开摘要只有固定短句，不含需求原文和本地路径。`test_simulated_failure_is_persisted_and_sanitized` |

**汇总：19/19 项模拟与本机基础场景通过；0 项失败，0 项本项场景未测。** 测试断言与任务完成状态分别核对。

## 尚未验证与风险

- 真实模型目录、供应商调用、实际费用、任务查询/取消/去重能力仍未验证，等待第 04、06 项；本项没有 UsageRecord 或费用总额，不能把未知费用写成 0。
- 前端数据源切换、浏览器旧项目迁移、画布、上传、视频 Range 和完整恢复由后续变更承担；本项没有修改 `prototype/`。
- 本项故障注入验证本地阻断重复提交；30 秒租约值只用于首版模拟 Worker，真实长任务的心跳和超时需在第 13～14 项实测确认。单 Worker 与 SQLite 的多人并发性能未测。
- 文件与数据库不能原子提交；已验证孤立文件可识别，自动清理尚未实现。删除项目撤销公开访问，物理文件清理仍待后续核对流程。
