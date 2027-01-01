# 提案准备与评审证据

2027-01-01 · v0.1 · 设计文档核查，不是负责人批准或产品验收。

## 核查环境与事实

- 工作区：`D:\Desktop\grad\multimodal-creative-agent`，基准提交 `a30a604`；开工 `git status --short` 无输出。
- 开工 `openspec list --json` 无活动变更；主规格为 controller-selection（3 要求）与 studio-workspace（5 要求）。第 01、02 项已归档。
- 读取文档导航、记忆、SDD 规范、计划、产品/系统/Agent 设计、学习路线、两份主规格和第 02 项评审记录。
- 源码核对 `demo.ts` 的类型、关键词规划和 `mira-prototype` 浏览器数据库；`Studio.tsx` 的 start、修改及重开；`controller.ts` 的演示偏好。未发现后端工程；归档里的 Python 文件是前端验收辅助脚本，不是后端。
- 材料：proposal、requirements、design、三份 contracts、tasks、acceptance；规格阶段由 OpenSpec 报告 skipped。所有实施任务暂未勾选。

## 校验记录

| 检查 | 结果 | 边界 |
|---|---|---|
| `openspec status --change define-system-and-data-contracts --json` | 提案、设计、任务 done；规格 skipped；isPlanningComplete=true | 仅表示材料存在，不表示实施完成 |
| `openspec validate define-system-and-data-contracts --strict` | 通过；zero deltas accepted | 只校验文档变更结构，不验证接口能运行 |
| 文档相对链接、JSON 示例、编号追溯 | 核查范围含 12 份 Markdown；本轮提案内 5 个 JSON 示例可解析；10 个 RQ、18 个 AC、7 项未勾选任务均存在，引用编号无悬空 | 用临时 Python 检查，相对链接逐一确认存在；不等于运行测试 |
| `git diff --check` 与变更范围 | 通过；仅 3 份进度文档及本变更目录变化 | 未改源码、依赖、主规格；Git 的 LF/CRLF 提示不属于内容错误 |
| 独立设计评审 | 首轮发现 3 项；修正后只读复核全部关闭，无剩余设计评审阻塞 | 不代表负责人批准或接口实测 |

## 独立评审与修正

| 编号 | 问题 | 修正与反例场景 | 复核 |
|---|---|---|---|
| REV-03-01 | 规划调用失败后核对成功，可能直接进入 running 绕过确认；“所有外调都检查批准”又会阻断规划 | Run 持久化 execution_phase/dispatch_paused，ToolCall 标记阶段；恢复按阶段决定目标；规划授权与作品计划资格分开。AC-03-08、10、14 | 已关闭 |
| REV-03-02 | estimated 和 provider_reported 可能作为两笔费用相加 | 稳定 measurement_key、version 和替代关系；实报覆盖对应估算，旧记录保留但不累计；unknown 单列未定价数。AC-03-15 | 已关闭 |
| REV-03-03 | 在线租约续期与同键重送冲突；旧释放可能覆盖新活跃消息 | 每次心跳新幂等键，同键不延长期限；client_seq 拒绝旧消息覆盖新状态。AC-03-10 | 已关闭 |

独立评审按 `brainstorming` 技能的 Builder Check 执行，只读检查了提案、需求、设计、契约、任务和验收矩阵。复核还检查了 result_ref 原结果定位字段与关系图的可空基数，未发现新的实质冲突。

编写者结论：v0.1 可提交负责人评审。OpenSpec 的 isComplete=true 仅表示所需规划材料齐备；本项实施进度仍为 0/7，18 个场景的正式文档验收尚未开展。实施门槛见 proposal.md，不能把本页结论当作批准。

## 未测与阻塞

后端、数据库、文件一致性、真实模型、SSE 断线补读、状态转换、并发、恢复、预算、媒体和视觉回归均未运行。未安装依赖或发起模型调用。负责人尚未确认 D1～D4，全部实施任务未开始；供应商能力与预算留第 04 项。独立评审不能代替负责人批准。
