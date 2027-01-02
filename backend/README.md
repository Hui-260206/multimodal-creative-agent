# Mira 后端基础（第 05 项）

本目录提供本机单用户的 FastAPI（Python 接口服务）、SQLite（本地数据库）与独立 Worker（后台执行进程）。当前可运行的是项目持久化和**隔离的模拟任务**；真实模型目录与生成工具将在第 06～08 项接入。浏览器原型仍用自己的本地数据，本服务不会读取、上传或清除它。

## 安装与启动

以下命令在 `backend/` 执行，示例为 Windows PowerShell。Python 3.11 是本次验证环境。`requirements.txt` 列直接依赖，`requirements.lock` 固定本次验证使用的全部依赖版本。

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.lock
$env:MIRA_MODE = "simulated"
.venv/Scripts/python.exe -m mira_backend.cli migrate
.venv/Scripts/python.exe -m mira_backend.cli api
```

另开终端，使用相同的 `MIRA_MODE` 和 `MIRA_DATA_ROOT`，启动后台进程：

```powershell
$env:MIRA_MODE = "simulated"
.venv/Scripts/python.exe -m mira_backend.cli worker
```

API 只绑定 `127.0.0.1:8000`。未设置 `MIRA_MODE` 时默认为 `real`，真实环境在无模型目录时会拒绝轮次提交。`simulated`、`real` 和 `replay` 的数据库与文件分别放在 `MIRA_DATA_ROOT/<模式>/`；未设置根目录时位于 `backend/data/`。`replay` 只允许读取，不能启动 Worker。配置 `MIRA_ALLOWED_ORIGINS` 可指定逗号分隔的浏览器来源；默认只允许本机开发地址。启动 API 前先运行迁移，服务不会用空库替代未迁移的库。

## 已开放接口

所有路径以 `/api/v1` 开头。写操作须传 `Idempotency-Key`（幂等键：重复请求用同一键获得同一业务结果）。成功 JSON 带 `request_id`；错误使用 `{error:{code,message,details,retryable},request_id}`。

例如，请求头 `Idempotency-Key: project-example-1` 配合 `POST /api/v1/projects`，正文为 `{"name":"咖啡项目"}`；响应中的 `project.id` 和 `conversation.id` 可用于后续快照及轮次请求。改名正文为 `{"name":"新名称","expected_revision":1}`。确认删除正文为 `{"expected_revision":2,"confirm":true}`。同一操作重送时复用原键。

| 接口 | 当前用途 |
|---|---|
| `POST /projects`、`GET /projects` | 创建与分页列出项目；创建时同步建立主对话 |
| `PATCH /projects/{p}`、`DELETE /projects/{p}` | 以 `expected_revision` 检查改名与确认删除；删除响应表示访问已撤销，物理清理仍待处理 |
| `GET /projects/{p}/snapshot` | 同一读视图中的项目、消息、轮次、素材和事件游标 |
| `GET /projects/{p}/events` | SSE（服务器发送事件）补读与持续推送；`after` 或 `Last-Event-ID` 指定游标 |
| `GET /projects/{p}/assets/{a}`、`/content` | 按项目和素材 ID 读取元数据及已就绪文件 |
| `POST /projects/{p}/runs`、`GET /projects/{p}/runs/{r}` | 仅模拟环境可提交 `demo-controller` 的 Agent 自动轮次；真实环境拒绝提交 |

本项发送的事件类型为 `project.updated`、`message.created`、`run.created`、`run.state_changed`、`plan.ready`、`tool_call.updated`、`step.state_changed` 和 `asset.created`。事件只在对应数据库事务提交后可补读，ID 为 `<project_id>:<seq>`。客户端事件消费与界面联调留给第 08 项。

模拟轮次请求示例：

```json
{
  "conversation_id": "<创建项目响应中的 conversation.id>",
  "goal": "咖啡海报与文案",
  "mode": "agent",
  "execution_mode": "auto",
  "input_refs": [],
  "model_selection": {"controller_id": "demo-controller", "config_version": 1},
  "options": {}
}
```

项目名须为 1～40 字符。写操作缺键返回 400，无效输入返回 422；过期版本、重复活动轮或同键异义返回 409；已删除项目的读取返回 410。素材 ID 不属于指定项目时返回 404，文件不可用时内容接口返回 409 `asset_unavailable`，项目已删时返回 410。轮次控制、上传、模型目录、视频 Range、真实追踪与前端接入尚未开放；轮次控制请求返回 `unsupported_action`，不会伪装成成功。模拟工具生成一张 4×4 PNG 与一份固定文案，所有产物标记 `simulated`，没有供应商调用。真实费用在本项没有计量值，后续用量与费用字段必须保留“未知”语义，不能填作零。`needs_attention` 表示需要核对，不能据此直接重试生成。

## 迁移、备份与验证

迁移使用 Alembic 的版本表；重复执行 `migrate` 不应重建表。备份前先停止 API 和 Worker，再将该模式的数据库与 `files/` 一起备份。恢复也应在两个进程停止时进行，数据库和文件目录必须来自同一份快照；不要仅恢复数据库后继续派发任务。迁移失败时保留原目录和错误信息，修复后运行前向迁移。

```powershell
.venv/Scripts/python.exe -m pytest -q
```

测试在独立临时目录建库，覆盖重复请求、版本冲突、SSE 游标、素材权限、双 Worker 竞争、故障注入和独立进程重启。运行结果及每个 AC-05 场景的证据记录在 OpenSpec 变更的 `evidence/acceptance-results.md`。测试用模拟产物不能当作真实图文案例。
