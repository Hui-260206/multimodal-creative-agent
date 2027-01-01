# API 与事件契约

v0.1 · 2027-01-01 已批准设计基线，定稿验收通过，已归档，非已运行接口。对应 RQ-03-06、07、09。前缀统一 `/api/v1`，JSON 使用 snake_case；表内路径省略前缀。

## 1. 公共规则和结构

- 所有写操作携带 `Idempotency-Key`。同一“操作 + 目标资源”作用域内，同键同语义请求返回已有资源和最新状态，不追加消息、素材或调用；同键不同内容返回 409 `idempotency_conflict`。重新规划采用旧 run_id 作为作用域，资源创建使用本机工作区或目标项目为作用域。回执至少保留到所属项目删除后的核对结束，未核对外部请求不得清理。
- 修改已有聚合携带 `expected_revision`；画布按 CanvasItem 版本，项目改名/删除按 Project，任务控制按 Run。先查幂等回执，再校验版本。同键重送成功响应保留最初的 HTTP 成功类别，并标 `replayed:true`，实体状态返回最新值。
- 所有响应关联 `request_id`；错误统一为 `{error:{code,message,details,retryable},request_id}`。details 只能包含字段错误、资源 ID、当前版本/状态或快照地址，不含私有请求原文和密钥。
- 400：请求协议或必要头缺失；404：资源不存在/不属于目标项目；409：版本、状态、活动轮或幂等冲突；410：项目已删/游标过期；413：上传过大；415：文件类型不支持；422：输入、模型能力、引用或计划不合法；503：数据库/服务暂不可用。未知外部结果通过 Run.needs_attention 表达，不能把 `retryable:true` 理解为可重新生成。
- 资源模型使用[数据字典](data-model.md)字段的公开子集。`RunView` 包含 id、project_id、conversation_id、mode、execution_mode、provenance、state、revision、goal、模型显示快照、active_plan、当前步骤、完成成果数、attention_reason、allowed_actions；`allowed_actions` 由服务端根据状态和核对结果产生。
- `ProjectSnapshot` 包含 project、conversation、recent_messages、runs（全部摘要）、active_run（完整 RunView 或 null）、assets、canvas_items、event_cursor、message_cursor。消息/调用超过一页时明确 next_cursor；本机 V1 不对素材列表静默截断。快照与 event_cursor 属于同一数据库读视图。
- `PlanView` 包含 id、version、status、goal_constraints、deliverables、steps（含有序输入、依赖和状态）；`AssetView` 包含 id、project_id、kind、title、origin、provenance、availability、尺寸/时长、文本或受控 content_url、poster_url、来源关系；没有可读文件时不返回伪成功链接。
- 集合查询采用不透明 cursor + limit，默认 50、上限 100，按稳定的序号或 updated_at/id 排序，响应 `{items,next_cursor}`。日期仅展示，不能充当事件去重键。

## 2. 资源接口

所有接口都检查项目未删除和资源归属。下表列业务特有错误；公共错误同样适用。标“后续”表示承接计划项，不表示本项实现。

| 方法与路径 | 输入 | 成功响应 | 主要错误 / 后续 |
|---|---|---|---|
| POST /projects | name（1～40） | 201：project、conversation（默认主对话）、event_cursor | 422；05 |
| GET /projects | cursor?, limit? | 200：项目摘要列表 | 400；05 |
| GET /projects/{p}/snapshot | 无 | 200：ProjectSnapshot | 404/410；05、08 |
| PATCH /projects/{p} | name, expected_revision | 200：新 Project | 409/422；05 |
| DELETE /projects/{p} | expected_revision, confirm=true | 200：id、deleted_at、revision、cleanup_state=pending | 409；05、12；成功代表访问已撤销，非物理清理完成 |
| GET /projects/{p}/messages | cursor?, limit? | 200：消息列表 | 404/410；11 |
| GET /models | capability=controller/text/image/edit/video | 200：items、catalog_revision、default_id?；仅当前环境可用条目 | 无可用模型返回空列表；06 |
| POST /projects/{p}/assets | multipart:file、title? | 201：AssetView | 413/415/422；09；真实解码校验后才可引用 |
| GET /projects/{p}/assets/{a} | 无 | 200：AssetView，含来源/衍生版本 | 404/410；05、09 |
| GET /projects/{p}/assets/{a}/content | download=false/true | 200：原字节与正确 MIME，下载有文件名；视频支持 Range→206 | 409 asset_unavailable、416 非法范围；05、10 |
| POST /projects/{p}/asset-imports | source_project_id, source_asset_id | 201：新 AssetView 与 CanvasItem | 404/410/422；12；复制可访问内容，不自动继承来源项目会话 |
| POST /projects/{p}/canvas-items | kind、asset_id 或 text、x/y/z_index | 201：CanvasItem | 404/422；12 |
| PATCH /projects/{p}/canvas-items/{i} | expected_revision，位置/尺寸/text 中待改字段 | 200：更新对象 | 409/422；12；asset_id 不可改 |
| DELETE /projects/{p}/canvas-items/{i} | expected_revision | 200：带 removed_at 的对象 | 409；12；不是删除 Asset |
| POST /projects/{p}/canvas-items/{i}/restore | expected_revision | 200：removed_at=null 的对象 | 409；12；撤销移除，不恢复已删项目 |
| POST /projects/{p}/runs | conversation_id, goal, mode, execution_mode, input_refs[], model_selection, options | 202：RunView + event_cursor + snapshot_url | 409 active_run_exists；422；05～08 |
| GET /projects/{p}/runs/{r} | 无 | 200：RunView + event_cursor | 404/410；08 |
| POST /projects/{p}/runs/{r}/actions | action, expected_revision；confirm 另带 plan_id/plan_version；replan 另带新 goal/model_selection/options/input_refs | 200：当前 RunView；replan 为 202：old_run/new_run；均带 event_cursor | 409 state_conflict/version_conflict、422 model_unavailable 等；07、13、14 |
| GET /projects/{p}/events | after 或 Last-Event-ID | 200：SSE；补读并持续订阅 | 400/410；08、16 |
| GET /projects/{p}/runs/{r}/trace | cursor?, limit?, step_id? | 200：脱敏调用、模型、输入输出 ID、耗时与用量分页 | 404/410；16 |
| PUT /projects/{p}/presence/{client_id} | active=true/false, client_seq | 200：client_seq、expires_at、server_time；false 表示主动释放本页租约 | 409 stale_presence、410；13；同键重送不延长租约 |

首次首页提交先创建项目，拿到默认 conversation_id 后创建轮次；网络失败重用原键，不能多建项目。新项目创建后轮次输入失败，可留下空项目由用户删除；不能创建半条 Run。画布续写显式用当前项目。首页无引用的下一次独立需求新建项目，有引用的项目归属在前端桥接时显式携带，不以模型推断项目。

输入边界：goal.trim 非空，接口最多 1600 字符，首页控件仍限制 1200；image/edit 数量为 1/2/4，video 时长为 5/10 秒；比例和风格按产品清单及模型能力交集校验；不支持的参数返回 422，不能静默丢弃。上传 JPG/PNG/WebP，15 MB 限额在第 09 项与原型的字节定义对齐；客户端长边处理不能代替服务端解码。实际可接受的图片张数等以第 04 项能力证据决定。

`model_selection`：Agent 为 `{controller_id,config_version}`；单项为 `{media_model_id,config_version}`，不能互相代填。主控模型缺失、不匹配目录版本或已不可用均 422，不自动替换默认。后端在 Run 中冻结实际映射。客户端不能提交密钥、provider URL 或设置真实执行权限。

动作 action 取 confirm/pause/resume/stop/retry/reconcile/replan。`reconcile` 只查询原请求。retry 由服务端判定为查询/下载恢复或安全的新尝试；unknown 未解决则 409 `outcome_unknown`。未实现动作返回 422 `unsupported_action` 且 allowed_actions 不展示，不能默认为 resume。

每标签页使用独立 client_id，单次会话内 client_seq 严格递增；每次心跳/释放采用新幂等键。服务端先查回执，同键重送返回原 expires_at，不重新续期；新键携带不大于已接受 client_seq 的值返回 409 stale_presence，不更改租约。新标签页会话生成新 client_id，旧会话到期。故序号 9 的 active=true 已接受后，迟到序号 8 的 active=false 不会导致暂停；不能依赖网络到达顺序判断用户是否离开。

## 3. 关键示例（均为构造数据，非调用记录）

### 提交确认模式咖啡图文

`POST /api/v1/projects/p1/runs`，`Idempotency-Key: request-coffee-1`

```json
{
  "conversation_id": "c1",
  "goal": "为咖啡品牌设计一张复古海报，并配一句宣传文案",
  "mode": "agent",
  "execution_mode": "confirm",
  "input_refs": [],
  "model_selection": {"controller_id": "controller-placeholder", "config_version": 1},
  "options": {}
}
```

假定模型目录存在该占位条目且部署已获相关运行授权，202 响应的关键字段如下；真实部署不会默认存在此模型。

```json
{
  "run": {"id":"r1","project_id":"p1","conversation_id":"c1","state":"queued","revision":1,"active_plan":null},
  "event_cursor": 1,
  "snapshot_url": "/api/v1/projects/p1/snapshot",
  "request_id": "http1",
  "replayed": false
}
```

### 确认和版本冲突

假设快照显示 r1 revision=3，plan pl1 version=1，state=awaiting_confirmation：

```json
{"action":"confirm","expected_revision":3,"plan_id":"pl1","plan_version":1}
```

第一次确认返回 200、running、revision=4。以同一幂等键及原请求重送，返回已有状态和 `replayed:true`，不再批准或调用。另一个新键带旧 revision=3 时返回：

```json
{"error":{"code":"version_conflict","message":"任务已更新，请刷新状态","details":{"current_revision":4,"state":"running","snapshot_url":"/api/v1/projects/p1/snapshot"},"retryable":false},"request_id":"http2"}
```

### 模型失效及结果未知

replan 新模型无效返回 422 `model_unavailable`，旧轮保持 paused，新轮数量为零。对 unknown 调用发 retry 返回 409：

```json
{"error":{"code":"outcome_unknown","message":"原请求结果尚未确定，请先核对","details":{"run_id":"r1","allowed_actions":["reconcile","stop"]},"retryable":false},"request_id":"http3"}
```

## 4. 事件字典

统一 SSE：`id: <project_id>:<seq>`、`event: <event_type>`、`data: <JSON>`。data 包含 `schema_version=1, project_id, seq, occurred_at, run_id?, step_id?, entity_revision?, payload`。seq 是同项目严格递增提交序号，任何类型占一个序号；不按轮过滤流，避免把过滤误判成缺口。

| event_type | payload 最小字段 | 处理 |
|---|---|---|
| project.updated | id, revision, name | 更新项目摘要 |
| message.created | message_id, conversation_id, message_seq, role, run_id? | 获取/合并消息，以 ID 去重 |
| run.created | run_id, state, revision, mode, provenance | 创建任务卡 |
| run.state_changed | run_id, from, to, revision, reason_code?, allowed_actions | 状态更新，包括 paused/needs_attention/stopped/completed |
| plan.ready | run_id, plan_id, plan_version, run_revision, requires_confirmation | 获取当前计划；确认使用新版本 |
| step.state_changed | run_id, step_id, state, revision, completed_count | 更新步骤，计数来自后端 |
| tool_call.updated | run_id, call_id, step_id?, state, attempt | 更新脱敏调用进展，不推送原供应商响应 |
| asset.created | asset_id, run_id?, call_id?, provenance, late_result | 按 ID 读取并合并素材；晚到结果不自动放入新轮 |
| canvas_item.updated | item_id, revision, removed_at? | 合并布局/移除标记，不删除素材 |
| usage.updated | run_id, call_id, usage_id, measurement_key, version, basis | 重新查询有效用量；实报替代估算，历史修订不重复累计 |

删除项目返回删除结果后关闭连接；后续连接和查询均 410。为了不向已撤销项目发布数据，不发送含晚到素材的公开事件；内部核对记录仍可保留。

### 快照、补读与失效

1. 打开项目获取快照及游标 k；请求 `/events?after=k`。事件是在快照后提交的才应用，快照与订阅间发生的事件通过日志补齐。
2. 重连采用 Last-Event-ID 的序号，初连使用 after；两者同时出现时 Last-Event-ID 优先。事件 ID 项目不符或游标大于当前最大值返回 400。服务器心跳为 SSE 注释，不占 seq。
3. 客户端以 project_id/seq 去重，连续应用；未知 schema_version、未知会影响状态的类型或缺口使页面重新获取快照，不能猜测更新。
4. 日志暂定保留整个活动项目生命周期。若后续压缩，已过期游标返回 410 `event_cursor_expired` 及 snapshot_url；客户端重新获取快照后订阅。不得静默从当前开始造成缺数据。
5. SSE 只是提示，媒体通过 ID 接口读取。若响应发送失败，持久化事件仍存在；若事务未提交，不得先发送“完成”。

构造例：快照游标 12 后收到 13、重复 13、14，应只应用两次变化；从 12 直接收到 15 则补读或重载快照，素材和费用不重复累加。此处尚未运行断线测试。
