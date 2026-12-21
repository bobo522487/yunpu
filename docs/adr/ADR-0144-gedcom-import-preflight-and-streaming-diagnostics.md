---
status: accepted
---

# ADR-0144: GEDCOM 两段式预检、多编码探测与实时结构化导入诊断日志

2026-12-21，在 `ADR-0040` 确立的谱系级 GEDCOM 7.0 1:1 映射基础上，重构 Web 与 API 的 GEDCOM 导入流水线，消除黑盒提交、乱码静默损坏与告警不可见问题。

## Context

1. 当前导入流程为「选择文件 → 一次性提交写库」黑盒模型：前端 `file.text()` 强制按 UTF-8 解码，Windows 与国内旧版家谱软件导出的 `GB18030 / GBK / UTF-16` 文件会静默产生乱码；提交后仅显示笼统加载态，失败只展示一行错误文案，成功则立即关闭弹窗，将后端 `warnings: string[]` 压缩为 toast 中的告警数量，用户无从定位具体出错的行号、人物与标签。
2. 现有 `gedcomParser.ts` 仅有 5 处 `warnings.push`，悬空 xref 指针、重复 `INDI`/`FAM` 标识、非法日期降级、未知 `SEX` 值、缺少 `HEAD`/`TRLR` 与未映射私有标签等现实脏数据均被静默吞掉。
3. 在「覆盖导入现有谱系」场景下，单次提交直接清空目标谱系存在较高的误选文件或编码乱码风险，缺乏写前预览核验与一键备份护栏。

## Decision

1. **两段式导入流水线（Preflight → Commit & Report）**：
   - 保留 `ADR-0040` 的谱系级双入口（「谱系目录」顶栏新建谱系 + 单张谱系 `…` 菜单覆盖导入），将窄弹窗升级为 `max-w-4xl` 宽屏三步导入工作台弹窗（`1. 选择与解码 → 2. 预检与日志审阅 → 3. 写入与结果报告`）。
   - 导入完成后弹窗**不自动关闭**，停留在结果报告页展示最终落库统计、完整阶段日志与「查看谱系 / 导出日志」操作。
2. **多编码自动探测与手动切换**：
   - 前端读取原始字节（`ArrayBuffer`），按 `BOM → HEAD.CHAR 声明 → 启发式校验` 依次自动识别 `UTF-8`、`UTF-16LE`、`UTF-16BE`、`GB18030 (GBK)`，在诊断日志首条记录所用编码。
   - 预检页提供编码下拉选择器与前 8–10 位代表人物的抽样预览表（姓名、性别、生卒年）；若用户肉眼发现乱码，可一键切换编码立即重跑预检。
3. **三级结构化诊断引擎（12 类规则 + 500 条展示上限）**：
   - 将解析器输出从 `warnings: string[]` 升级为结构化 `GedcomDiagnostic[]`（`severity: 'error' | 'warning' | 'info'`、`code`、`lineNumber?`、`rawLine?`、`xref?`、`personName?`、`message`、`suggestion?`），同时保留 `warnings: string[]` 字段以保持向后兼容：
     - **Error（阻断写入）**：文件为空/无法解码、0 位有效 `INDI`、超出大小/规模限制、数据库事务/约束失败；
     - **Warning（高亮提示、允许继续）**：语法无法识别、层级断裂、缺少 `HEAD`/`TRLR`、重复 `INDI`/`FAM` xref、悬空指针（`HUSB`/`WIFE`/`CHIL`/`SNOTE`）、自环与亲子成环自动断边、重复关系去重、非法日期降级原文、未知 `SEX` 值、人物无姓名回退；
     - **Info（默认折叠、按标签聚合）**：版本与字符集信息、未映射扩展/私有标签按标签名聚合统计（`unknownTagSummary`），避免数千条重复信息刷屏。
   - 界面与接口单次展示明细软上限为 500 条（同类超出时折叠提示），导出 `.txt` / `.json` 报告时提供完整记录。
4. **覆盖导入防误操作与轻量化可逆性**：
   - 覆盖模式下，预检页对比展示「当前谱系现有人物数 → 导入后人物数」，提供一键「先备份当前谱系 `.ged`」快捷下载按钮（直接复用现有导出端点），并要求勾选不可逆确认框后才解锁写入按钮。
   - 不新增数据库导入任务表；屏幕日志支持按级别筛选、关键词搜索、一键复制与下载 `.txt` / `.json` 诊断报告，家族动态继续写入 `gedcom_imported` 汇总事件。
5. **向后兼容的 API 契约与写入期 SSE 实时阶段流**：
   - 新增 `POST /api/v1/projects/:projectId/lineages/preview-gedcom`（Dry-Run 预检，纯内存解析不写库），返回 `meta`、`stats`、`samplePersons`、`diagnostics`、`unknownTagSummary`、`canImport`。
   - 复用现有 `POST /api/v1/projects/:projectId/lineages/import-gedcom` 与 `POST /api/v1/projects/:projectId/lineages/:lineageId/import-gedcom`：当请求头包含 `Accept: text/event-stream` 时返回 SSE 实时事件流（`stage`、`complete`、`error`，完整结构化诊断随 `complete` 返回），实时推送「权限校验 → 解析校验 → 写入人物 → 写入关系 → 写入事件 → 重建世系投影 → 提交完成」各阶段进度与耗时；非流式调用方照常返回兼容 JSON（含 `warnings` 与新增 `diagnostics`）。

## Considered Options

- **继续使用单次提交 JSON + Toast 提示**：否决。无法在覆盖前发现编码乱码或脏数据，且用户无法定位具体出错行号与人物。
- **新增 `gedcom_import_job` 表持久化导入历史**：否决。增加表结构、大文本清理与额外管理页复杂度；覆盖前一键导出 `.ged` 备份 + 屏幕日志导出 `.txt`/`.json` 已以最低成本满足可逆性与排障留痕。
- **仅在前端做纯静态预检，不提供写入期 SSE 流**：否决。大型谱系（数千人以上）写入人物、关系与重建 `ltree` 世系投影耗时较长，若无阶段进度流，用户仍面临盲等与写库失败难定位问题。

## Consequences

- 用户在写入前即可看到准确的编码识别、人物抽样与逐行诊断建议，覆盖导入具备「备份 + 对比 + 勾选确认」三重安全护栏。
- 写入过程全程可视、可追踪，任何语法、数据或事务异常均可精确回溯到源文件行号或具体写库阶段。
- OpenAPI 契约与现有非流式 JSON 客户端保持完全向后兼容。
