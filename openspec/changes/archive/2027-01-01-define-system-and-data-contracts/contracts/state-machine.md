# 任务状态与恢复契约

v0.1 · 2027-01-01 已批准设计基线，定稿验收通过，已归档。对应 RQ-03-03、05、08。这里规定未来行为和非法路径，未执行任何状态或故障测试。

## 1. 轮次状态

| 状态 | 页面映射建议 | 含义 |
|---|---|---|
| queued | 执行中：等待调度 | 已持久化，尚未领取 |
| planning | 执行中：规划 | 允许规划调用；confirm 模式不允许作品生成 |
| awaiting_confirmation | 等待确认 | 已校验的计划尚未批准 |
| running | 执行中 | 计划具备执行资格，逐步调度 |
| paused | 已暂停 | 不启动新生成，可查询或保存已在途结果 |
| needs_attention | 需要处理（沿用错误提示区域） | 模型失效、参数/预算问题、工具失败或结果未知，提供具体可用操作 |
| stopped | 已停止 | 终态；允许核对在途结果，不再派发 |
| completed | 已完成 | 终态；交付核验全部通过 |

`revision` 每次控制或业务状态变化递增；`execution_phase` 持久保存 planning/awaiting_confirmation/executing，`dispatch_paused` 保存暂停意图，不随错误核对而丢失；`pause_context` 保存来源状态，`attention_reason` 保存原因分类。页面文案和视觉差异在后续联调变更评审。不得把 needs_attention 一律显示为“点击即可重试”。

## 2. 合法转换及副作用

| 当前状态 | 触发与前置条件 | 下一状态 | 持久化结果 |
|---|---|---|---|
| 无 | 提交合法，项目可用，模型与引用有效，无同对话活动轮 | queued | 消息、模型/工具快照、轮次和创建事件 |
| queued | Worker 取得唯一有效领取权 | planning | 领取代数、状态事件；不直接调用作品工具 |
| planning | 计划校验通过，confirm | awaiting_confirmation | 有效计划版本和 plan.ready 事件 |
| planning | 计划校验通过，auto | running | 生效计划；自动模式授权来源和状态事件 |
| planning | 一次纠正后仍无效，或模型/预算不可用 | needs_attention | 校验错误和原调用记录 |
| awaiting_confirmation | confirm，plan_id/version 与当前匹配，配置/预算仍可用 | running | 批准版本、控制回执、事件；重复确认不再调度 |
| queued/planning/running/awaiting_confirmation | pause，revision 匹配 | paused | pause_context；立即阻止下一次派发，在途查询可继续 |
| paused | resume，仍需确认 | awaiting_confirmation | 恢复确认页，不启动作品工具 |
| paused | resume，无未解决错误/未知调用，当前执行阶段与计划资格有效 | 按下文统一恢复规则 | 清除 dispatch_paused，有在途/已完成结果先核对；不能重跑成功步骤 |
| running | 所有交付检查通过，无待判定调用 | completed | 交付摘要、检查点、完成事件 |
| planning/running/paused | 工具失败或外部结果未知 | needs_attention | 错误分类和已知任务 ID；保留成果及 dispatch_paused |
| needs_attention | retry，原请求已证实未执行或可安全重试，版本与预算允许 | 按下文统一恢复规则 | 新尝试必须具备对应阶段权限；若仅下载/查询失败，复用原调用，不生成新作品；人工暂停仍阻止新派发 |
| needs_attention | reconcile，查得原任务仍执行/已成功 | 按下文统一恢复规则 | 沿原任务等待/保存，按规划/作品阶段决定目标，不默认进入 running |
| 任意非终态 | stop，revision 匹配 | stopped | 停调度，保留原成果；供应商取消仅尽力而为，不能保证退款 |
| paused/awaiting_confirmation/needs_attention | replan，原轮版本和新输入、模型、引用均有效 | 旧轮 stopped；新轮 queued | 同事务创建 parent_run_id 指向旧轮的新轮和消息；采用当前选择 |
| 任意未删除项目内轮次 | 项目确认删除 | 非终态转 stopped，原终态不变 | 项目墓碑、版本、内部核对；所有访问撤销 |

自动模式仍受用户明确禁止项、工具和预算约束。对已批准计划增加交付或费用必须开启重规划流程，重新按执行偏好确认，不能借“自动纠正”绕过确认。

**统一恢复规则**：先处理原调用结果并更新 execution_phase。规划尚未完成保持 planning；有效计划在 confirm 模式下置 awaiting_confirmation；auto 模式有效计划或已经批准的 confirm 计划置 executing。若仍有错误/未知则保持 needs_attention；否则 dispatch_paused=true 时仍为 paused；未暂停时依次映射 planning、awaiting_confirmation、running。只有交付核验全部通过才 completed。排队且尚未领取时可保持 queued。

因此，确认模式规划响应丢失后，核对得到有效计划应回到 awaiting_confirmation；规划中用户暂停、结果随后到达时，保存计划并保持 paused，resume 才返回 awaiting_confirmation。暂停阶段出现新错误时保留暂停意图，reconcile 不替用户继续。resume 不能清除未解决的 unknown，返回 409 并要求先核对。

规划调用不要求已有批准计划，但必须满足请求的规划授权、当前状态、工具权限和预算；作品调用才要求当前有效计划具备执行资格（auto 已校验，confirm 已批准）。两类调用都记录实际费用，确认前允许规划不代表规划免费。

## 3. 修改、关闭页面和并发

执行中发送新要求时先发 pause，获得最新版本后打开修改窗口；关闭窗口不发 resume。确认修改才发 replan。对运行中的轮次直接 replan 返回 409，提示先暂停；选择的新模型失效返回 422，旧轮保持暂停，不停旧建新。

同一对话只保留一个非终态轮次；其他项目可排队，但单 Worker 同时只运行一轮。原型一页只显示当前项目不能替代服务端约束。两个控制操作基于相同 revision 时，第一个提交成功，第二个 409 并返回当前快照；同一个幂等键重送则先查回执，不因版本已增加而误报冲突。

暂停与外部提交并发，以数据库中调用意图的提交顺序为边界：暂停先提交则禁止创建意图；意图先提交则该调用按在途处理，暂停不保证外部零费用。停止、项目删除和领取权失效均需在派发前再次检查；无法消除的发送窗口保留核对记录。

页面断线不立即等于离开。第 13 项使用每标签页在线租约：有任一活跃标签页则不自动暂停，全部租约过期后在步骤边界暂停；重开加载快照，查询在途，再由用户继续。SSE 断开本身不发 stop、不重提请求；心跳和宽限值待断线测试确认，未实现前不得宣称具备该行为。

## 4. 步骤与调用尝试

步骤状态：`pending → ready → running → waiting_external → succeeded`；同步工具可由 running 直接 succeeded。参数/返回失败进入 failed；发送结果未知进入 unknown。后续步骤只有依赖成功且产物有效才 ready。停止后未派发步骤为 skipped；已在途步骤允许继续保存原结果，但不改变轮次终态。

调用状态：`prepared → submitted → pending → succeeded/failed`；提交响应丢失为 unknown。prepared 表示调用意图已保存，进程崩溃后不能仅凭 prepared 假设未发出。查询可更新同一次 ToolCall；只有证实原尝试不会产生结果且重试合法时，才新建 attempt。规划调用也记录用量，step_id 可空。

不允许的操作：awaiting_confirmation 上 resume/直接执行；stopped/completed 上 resume/retry；unknown 未核对时 retry；旧版本 confirm/replan；引用缺失仍派发视频；已删除项目接收新任务。分别返回 409（状态/版本冲突）、422（输入/引用不合格）或 410（删除），不得静默成功。

## 5. 恢复判断顺序

1. 项目已删除或轮次停止：只核对在途与费用，禁止新派发。
2. 已有有效检查点和可读素材：复用成功步骤；文件缺失时记录不可用，先尝试恢复原结果。
3. 有外部任务 ID：查询同一任务，查询超时只重试查询。
4. 无外部任务 ID 但可能已提交：按供应商已验证的请求查询/幂等能力核对；无能力或仍未知则 needs_attention，禁止盲目重提。
5. 供应商明确未执行且允许重试：沿原模型配置新建尝试，检查次数和预算。建议安全工具最多自动重试 2 次、单轮最多 20 步、模型纠正无效计划最多 1 次，实际启用在相关实施变更确认。
6. Worker 租约过期：新 Worker 获取更高代数后先核对所有 pending/unknown/prepared 调用。旧代数不得提交步骤完成；可能的外部结果由新领取者核对。

后端只能保证本地控制和成功结果不重复提交；不能在供应商能力未知时承诺外部绝不重复收费。发现无法判定的请求时保持阻塞，是正确结果而非恢复成功。
