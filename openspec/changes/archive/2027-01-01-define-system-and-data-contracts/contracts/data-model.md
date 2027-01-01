# 数据字典与一致性契约

v0.1 · 2027-01-01 已批准设计基线，定稿验收通过，已归档，供后续实现变更承接。对应 RQ-03-02～04、08、09；验收见 [acceptance.md](../acceptance.md)。

## 1. 统一类型与归属

ID 使用服务端生成的不透明字符串；文中 p1/r1 等是说明用别名。时间用 UTC ISO 8601；排序用序号，不依赖时间相等时的先后。可修改聚合使用正整数 `revision` 做乐观并发控制：请求携带旧版本时拒绝覆盖，返回当前版本。字段标 `?` 可空，其余必填；JSON 字段须有 schema_version 并经过结构校验，不能替代关系约束。

业务记录均可追溯到 project_id；下级同时存 project_id 时使用组合外键或等价事务校验防止串项目。外键删除默认限制，用户删除走标记及核对流程。`created_at` 为所有实体共有字段；可变记录另有 `updated_at`。对外不返回本地路径、凭据或供应商签名地址。

## 2. 核心实体

| 实体 | 最小字段 | 基数、约束与索引 |
|---|---|---|
| Project | id, name, revision, deleted_at? | 名称 1～40 字符；列表索引 deleted_at/updated_at/id；删除标记屏蔽所有子资源 |
| Conversation | id, project_id, revision, summary?, summary_through_message_seq? | project_id 唯一，首版一项目一主对话；摘要只覆盖已记录消息范围 |
| Message | id, conversation_id, seq, run_id?, role, content, asset_refs[] | role=user/assistant/system；(conversation_id,seq) 唯一；引用必须在本项目可用，消息不可原地改写 |
| Run | id, project_id, conversation_id, user_message_id, parent_run_id?, mode, execution_mode, provenance, goal, input_refs[], options_snapshot, controller_snapshot?, tool_config_snapshot, state, execution_phase, dispatch_paused, revision, active_plan_id?, pause_context?, attention_reason?, lease_owner?, lease_until?, lease_generation | mode=agent/image/edit/video；execution_mode=auto/confirm；provenance=real/simulated/replay；execution_phase=planning/awaiting_confirmation/executing；dispatch_paused 持久化人工或离线暂停意图；同一主对话最多一条非终态 Run，含 paused/needs_attention；索引 state/created_at |
| Plan | id, run_id, version, status, goal_constraints, deliverables[], validation_errors[], approved_at?, approved_revision? | (run_id,version) 唯一；status=draft/validated/approved/superseded；Run.active_plan_id 必须属于本轮；无效草案不执行 |
| Step | id, plan_id, ordinal, kind, title, actor_label, reason_summary, tool_id, parameters, expected_outputs[], state, revision | (plan_id,ordinal) 唯一；kind=plan/text/image/edit/video/review/media；actor_label 只是职责显示；成功不由 ordinal 或计时器推导 |
| StepDependency | step_id, depends_on_step_id | 联合唯一；同计划、无自依赖、无环；全部依赖产物有效才可派发 |
| StepInput | step_id, position, role, asset_id?, producer_step_id?, output_slot? | (step_id,position) 唯一；已有素材与前序输出引用二选一，后者需 producer_step_id + output_slot；保持有序，不按画布坐标排序 |
| ToolCall | id, run_id, step_id?, phase, attempt, tool_id, model_snapshot?, request_key, state, external_task_id?, provider_request_id?, result_ref?, request_summary, started_at?, ended_at?, error_code?, error_summary?, lease_generation | phase=planning/executing；规划调用 step_id 可空，以 run_id + 阶段键区分；(run_id,阶段或step_id,attempt) 唯一；result_ref 是受控内部结果定位，用于重取原产物，不暴露临时签名 URL；先持久化意图再外调，实际模型不读当前菜单 |
| ToolCallAsset | call_id, direction, position, asset_id, role | (call_id,direction,position) 唯一；direction=input/output；记录实际输入顺序和实际产物，即使计划后来停止也保留 |
| FileObject | id, storage_key, mime_type, byte_size, width?, height?, duration_ms?, state | storage_key 唯一且在受控根目录；state=ready/missing/quarantined；不可变字节内容；仅图像有宽高、视频有时长；封面通过独立文件引用 |
| Asset | id, project_id, kind, title, origin, provenance, file_id?, text_content?, poster_file_id?, created_by_call_id?, series_id?, sequence_index?, availability | kind=text/image/video；origin=upload/generated/imported；文本必须有内容，媒体必须有 file_id；availability=ready/unavailable；分镜序号与系列一起定位 |
| AssetRelation | id, asset_id, source_asset_id?, relation, position, source_snapshot | relation=derived_from/reference/imported_from；同项目关系保留稳定来源 ID，跨项目复制用脱敏来源快照而非级联依赖；不能成环；(asset_id,relation,position) 唯一 |
| CanvasItem | id, project_id, asset_id?, kind, x, y, z_index, width?, height?, text?, removed_at?, revision | kind=asset/note；asset 型必须有同项目 asset_id，note 型必须有 text；移除软标记，恢复相同 ID；坐标为有限数值 |
| Checkpoint | id, run_id, seq, plan_id?, run_revision, completed_step_ids[], asset_ids[], pending_call_ids[], lease_generation, schema_version | (run_id,seq) 唯一；引用可回查；是执行恢复快照，不覆盖业务记录，也不存模型内部推理 |
| TraceEvent | project_id, seq, event_type, schema_version, run_id?, step_id?, entity_revision?, payload, occurred_at | (project_id,seq) 唯一、事务内按项目递增；只保存允许公开的脱敏事件；事件类型见接口字典 |
| UsageRecord | id, call_id, measurement_key, version, supersedes_id?, metric, quantity?, unit, amount?, currency?, basis, source_ref?, observed_at | (call_id,measurement_key,version) 唯一；basis=provider_reported/estimated/unknown；文本 token、图片张数、视频秒数分开；未知金额为 null，估算须有计价版本；有效修订和聚合见第 7 节 |

运行控制辅助记录：

| 实体 | 字段与不变量 |
|---|---|
| RequestReceipt | scope, idempotency_key, normalized_request, resource_ids, response_status, committed_at；(scope,key) 唯一，与业务写入同事务；只留必要参数，不含凭据；作用域是“操作 + 目标资源”，不是全站共用 |
| WorkerSlot | 固定槽位 id=1, owner, lease_until, generation；条件领取保证单轮调度，过期只能触发核对；接班前未判明的付费调用不能重提 |
| RunControl | id, run_id, action, expected_revision, idempotency_key, result_revision, actor=user/system, reason?；用于控制审计，不保存页面内的未提交编辑 |
| PageLease | project_id, client_id, client_seq, active, expires_at, last_seen_at；(project_id,client_id) 唯一；客户端单调序号拒绝旧心跳/释放覆盖新状态，多标签页分别续期，全部失效才触发步骤边界暂停；具体间隔第 13 项确认 |

SQLAlchemy/Alembic 等仍为建议实现工具；具体 DDL、迁移顺序、CHECK 约束语法和唯一索引在第 05 项验证。不能只依赖前端检查上述不变量。

## 3. 模型和参数快照

模型目录条目：`id, display_name, provider, provider_model_id, config_version, capabilities[], available, unavailable_reason?, provenance, parameter_schema, async_query, provider_idempotency, cancellation`。供应商能力取 unknown/supported/unsupported，未验证不能标 supported；演示列表与真实列表分开。

`controller_snapshot` 保存目录 id、显示名、provider_model_id、config_version 和经校验的参数，不含凭据。Agent 必填，单项模式为空。`tool_config_snapshot` 保存本轮可能使用的工具到具体模型配置的映射，单项模式来自自己的选择，Agent 媒体工具来自服务端当时默认配置。每次调用另存实际模型与参数；配置变更不能改写旧快照。

提交时检查可用性，实际调用前再次检查。已锁模型失效则需要处理，禁止静默换型。继续、同轮安全重试沿用快照；确认重新规划建新轮并采用当前有效选择。旧演示记录缺值保持“未记录”，不转换为真实任务。

`input_refs` 为有序的 `{asset_id, role, position}`。模型提出的未来输出引用在 StepInput 保存 producer_step_id/output_slot，执行前解析成真实 asset_id 后写 ToolCallAsset。明确选择与文本指代冲突时提示澄清，不能自动采用标题最近相同的图。

## 4. 计划和交付

每轮可以有多个草案版本，只有一个 active_plan。模型纠正无效草案最多一次，旧草案及错误保留；批准绑定版本。已展示的有效计划改变交付、参数或费用时走新轮重规划，不覆盖已批准版本。单项模式由程序建立结构化计划，仍保留确认偏好，不借此调用主控模型。

`deliverables` 每项包含 id、kind、count、constraints 和对应的 step_id/output_slot；约束包含要求的比例/尺寸或时长及明确的否定项。程序分别检查结构、依赖、素材可用性及交付清单；风格和主体一致性另记人工/视觉检查来源，不由文件解码成功推断。

## 5. 素材生命周期和跨项目复用

- 编辑 C 得到 F：F 为新 Asset，derived_from 指向 C。视频 E 的输入 B/C/D 记录保持不变，只有新视频调用才引用 F。
- 移出画布：CanvasItem.removed_at 被设置，Asset、来源和旧视频引用不动；撤销恢复布局，不重新生成。便签保存文字，撤销栈仅在浏览器会话。
- 从 P1 加入 P2：校验来源可访问，在同一事务内建立 P2 的新 Asset、来源快照及独立 CanvasItem。可引用同一个不可变 FileObject，不必复制字节，但目标 Asset 与来源项目删除无级联关系。文本复制内容，封面也纳入引用。
- P1 删除与 P2 导入竞争：事务检查 P1 未删除，导入先提交则 P2 引用成立；删除先提交则导入拒绝。清理同时检查所有未删除项目的 Asset/file/poster 引用及在途调用。
- 删除项目：标 deleted_at、增加版本、停止未终结轮次、撤销访问，禁止后续派发。保留内部核对及必要费用记录；晚到结果不能创建可见素材。文件清理由后台另做，不把 HTTP 成功等同于物理文件已擦除。
- 暂存与孤立文件：下载校验失败不创建 ready 素材；文件已移动但数据库未提交则待核对回收；仍被任何有效项目或待核对调用引用的文件不能清理。

## 6. 查询与隔离

项目列表分页；单项目快照包括主对话近期消息、全部轮次摘要、当前计划、素材和画布布局，历史消息/调用详情另分页获取。所有下载、事件、追踪和跨项目导入先校验项目未删除与资源归属。

生产目录只接受 real 任务，测试目录只接受 simulated；replay 通过只读历史视图提供，不派发工具。目录、端口与运行模式由服务端配置决定，不能只靠客户端 `provenance` 字段取得付费权限。外部密钥从后端配置读取，禁止存入快照、消息、TraceEvent 或响应。

## 7. 用量修订和费用聚合

`measurement_key` 在同一调用内稳定标识计量项，如 input_tokens、output_tokens、image_count、video_seconds 或 total_cost:<currency>。对应的未知、估算和实报是同一项的不同修订，不是三笔费用；每条新修订指向被替代记录，事务内更新当前有效版本，保留历史供审计。同一供应商 source_ref 重送不新建修订。

有效值优先级为 provider_reported > estimated > unknown；同级以经核实的最新修订替代旧值，迟到估算不能覆盖实报。只有 metric=total_cost 的当前有效 amount 进入费用合计，token/张数/秒数用于用量展示，不再次把其估算价格累加到 total_cost。不同币种分开统计，不隐式换汇。

实报 0.12 替代估算 0.10 后，该调用合计为 0.12，而不是 0.22；unknown 补全为估算后仍注明估算来源。有未知项时返回“已知小计 + 未定价调用数”，不能称完整实付总额。第 16 项预算实现应使用相同有效计量口径，并另计在途预算预留，不能把未知项视为零或同时计入被替代估算。
