# Mira Agent 文档导航

**本科毕业设计《面向多模态内容生成的创作Agent设计与实现》**

> 总体方向已确认（2026-12-30） · 目标版本 V1.0 · 单人开发 5 周 · 预计 135 小时
>
> **2027-01-01 · 第 03 项已验收并归档**　[范围与 D1～D4](../openspec/changes/archive/2027-01-01-define-system-and-data-contracts/proposal.md) · [需求](../openspec/changes/archive/2027-01-01-define-system-and-data-contracts/requirements.md) · [系统与数据设计](../openspec/changes/archive/2027-01-01-define-system-and-data-contracts/design.md) · [任务](../openspec/changes/archive/2027-01-01-define-system-and-data-contracts/tasks.md) · [18 项文档验收场景](../openspec/changes/archive/2027-01-01-define-system-and-data-contracts/acceptance.md)。D1～D4 已批准；设计文档18/18通过，负责人已验收并同意归档。
>
> **2027-01-01 · 第 04 项提案待评审**　[模型能力验证提案](../openspec/changes/validate-model-capabilities/proposal.md) · [测试与预算设计](../openspec/changes/validate-model-capabilities/design.md) · [验收场景](../openspec/changes/validate-model-capabilities/acceptance.md)。真实小样未开始，30 元仅为预算草案。
>
> **2027-01-02 · 第 05 项已验收归档**　[后端基础与持久化归档](../openspec/changes/archive/2027-01-02-establish-backend-persistence/proposal.md) · [设计](../openspec/changes/archive/2027-01-02-establish-backend-persistence/design.md) · [13 项任务](../openspec/changes/archive/2027-01-02-establish-backend-persistence/tasks.md) · [19 项场景结果](../openspec/changes/archive/2027-01-02-establish-backend-persistence/evidence/acceptance-results.md)。三份主规格已同步；隔离模拟与本机基础测试通过，真实模型仍未接入。
>
> **2027-01-01 · 第 02 项已验收并归档**　[验收路径与结果](../openspec/changes/archive/2027-01-01-consolidate-studio-and-add-controller-picker/evidence/results.md) · [截图对照](../openspec/changes/archive/2027-01-01-consolidate-studio-and-add-controller-picker/evidence/comparison.md) · [已批准提案](../openspec/changes/archive/2027-01-01-consolidate-studio-and-add-controller-picker/proposal.md)
>
> **第 01 项已通过并归档**　[评审记录](../openspec/changes/archive/2027-01-01-establish-project-governance/proposal.md) · [需求覆盖核查表](../openspec/changes/archive/2027-01-01-establish-project-governance/tasks.md) · [核查方法与取舍](../openspec/changes/archive/2027-01-01-establish-project-governance/design.md)
>
> 当前版前端原型已移除旧入口并接入两项演示主控选择。第 02 项前端演示与第 05 项后端基础的本机模拟范围已验收；真实模型与总体产品验收仍待开展。成功率、工时和性能指标均为目标或估算。

## 从哪里开始

项目采用 **OpenSpec** 管理规格驱动开发（SDD），先写清可验证的行为，再按获批的变更实施。先读 [OpenSpec 开发规范](00-project/02-SDD开发规范.md)，再查[当前进度与下一步](00-project/03-项目记忆管理规范.md)。

查五周排期和产品目标看 `docs/`。OpenSpec 已在仓库根目录启用。生效的主规格包括[创作台](../openspec/specs/studio-workspace/spec.md)、[主控模型选择](../openspec/specs/controller-selection/spec.md)、[项目持久化](../openspec/specs/project-persistence/spec.md)、[素材存储](../openspec/specs/asset-storage/spec.md)与[轮次持久化](../openspec/specs/run-persistence/spec.md)。查在审或实施中的变更看 `openspec/changes/`，追溯已归档的设计和验收记录看 `openspec/changes/archive/`。

| 想了解的问题 | 对应文档 | 本次阅读重点 |
|---|---|---|
| 五周能交付什么？ | [01 项目总体执行计划](00-project/01-项目总体执行计划.md) | 21 项排期、MVP、每周验收、延期处理 |
| 什么情况下可以开始开发？ | [02 OpenSpec 开发规范](00-project/02-SDD开发规范.md) | 提案、评审、实施、验收、同步与归档 |
| 如何让下一次开发接上这一次？ | [03 项目记忆管理规范](00-project/03-项目记忆管理规范.md) | 当前状态、决策目录、会话交接 |
| 前端的 100% 一致如何验收？ | [04 产品需求规格说明书](01-product/01-产品需求规格说明书.md) | 当前版交互、允许的变化、验收案例 |
| 一条创作请求经过哪些模块？ | [05 系统总体架构设计](02-architecture/01-系统总体架构设计.md) | 架构图、数据关系、接口与演进 |
| Agent 如何决定下一步，失败后怎么办？ | [06 Agent 与 Harness 总体设计](03-agent/01-Agent与Harness总体设计.md) | 执行循环、工具、记忆、暂停恢复、评测 |
| 每周要学到什么程度？ | [07 Agent 学习路线](06-learning/01-Agent学习路线.md) | 18 个专题、动手练习、自测与论文准备 |
| 开发助手应该遵守哪些规则？ | [08 仓库协作约定](../AGENTS.md) | 开工前检查、开发边界、收尾交接 |

## 用一条创作需求串起整套设计

> 为 Morning 香水设计一套清新自然的广告，包含一张产品海报、三张分镜图和一段 5 秒宣传视频。

| 你在页面上看到的动作 | 系统需要解决的问题 | [计划序号](00-project/01-项目总体执行计划.md) |
|---|---|---|
| 选择主控模型，提交需求 | 记录本轮模型，理解交付数量与约束 | 06、07 |
| 确认计划，查看进度 | 在确认前阻止生成，实时同步步骤 | 07、08 |
| 查看海报、分镜和短片 | 让视频使用正确顺序的分镜 | 09、10 |
| 选择第二张分镜，发送“改成黑白” | 找到正确原图，新旧版本同时保留 | 11、12 |
| 暂停、恢复并打开执行记录 | 避免重复生成，解释耗时、输入与费用 | 13～16 |
| 在答辩中证明系统有效 | 保存真实样本、失败案例和可复现的评测报告 | 17～21 |

## 评审时先区分三类内容

| 类型 | 当前结论 |
|---|---|
| 已确认方向 | 五周本机版，保留四模式，清理旧入口，增加主控模型选择。单个主控 Agent 调用专业工具，先手写核心再对照框架。真实图文和视频优先选用字节系模型。 |
| 待决定 | 各 OpenSpec 变更的实施范围、具体模型和试验预算。总体设计的确认不授权实施或付费。 |
| 待验证 | 参考图编辑、多分镜输入、5 秒与 10 秒成片效果、任务查询和实际费用。 |

当前版见[原型启动说明](../prototype/README.md)。修改前的默认版基线为提交 `8d4757b`。离线 HTML 保留原快照，当前功能请在开发服务或构建预览中验收。
