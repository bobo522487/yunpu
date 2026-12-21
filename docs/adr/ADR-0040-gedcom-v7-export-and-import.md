---
status: accepted
---

# ADR-0040: GEDCOM 7.0 导出与导入归属谱系（Lineage）层级并实行 1:1 映射

2026-12-01，确立 GEDCOM 7.0（`.ged`）数据互通的领域归属、后端事务架构与标准优先映射策略。

> **演进注记（2026-12-21）**：两段式预检与实时结构化诊断日志见 `ADR-0144`；统一单一导入入口及新增「追加合并到已有谱系（`merge`）」模式见 `ADR-0145`（本 ADR 早期关于「节点菜单覆盖入口」与「不支持合并追加」的约束已由 `ADR-0145` 演进替代）。

## Context

1. Yunpu 的**家族项目（`Project`）**涵盖多张谱系（`Lineage`）、富文本谱文（`Article`）、谱书（`Book`）与家族图标，而 **GEDCOM 7.0（`.ged`）** 标准仅承载人物、家系与生平事件，与单张**谱系（`Lineage`）**天然呈 1:1 同构关系。
2. 早期曾将 GEDCOM 导出/导入挂在 `/projects` 家族项目层级，需要引入 `_YUNPU_PROJECT`、`_YUNPU_LINEAGE` 等私有标签强行封装多张谱系，既偏离家族项目的领域边界，也在导入第三方家谱软件时产生额外日志噪音。
3. 谱系写入涉及 `Person`、`PersonName`、`PersonRelation`、`PersonEvent` 及基于 PostgreSQL `ltree` 派生的 `LineageProjection`，必须在后端单事务内原子完成。

## Decision

1. **谱系（`Lineage`）级 1:1 领域归属与后端事务 API**：
   - 将 GEDCOM 7.0 导出与导入完全归属到谱系层级，移除 `/projects` 页面与项目级 GEDCOM 端点，在 `lineageRouter` 与 `contracts/openapi.json` 提供三个谱系级端点：
     - `GET /api/v1/projects/:projectId/lineages/:lineageId/gedcom`（任意组织成员可读）：只读事务导出指定单张谱系为标准 GEDCOM 7.0 `.ged` 文件（UTF-8 带 BOM、LF、`text/vnd.familysearch.gedcom; charset=utf-8`）。
     - `POST /api/v1/projects/:projectId/lineages/import-gedcom`（要求 `editor` 或 `admin`）：单事务在当前家族项目下新建一张谱系并写入全部人物、名号、关系、事件与 `LineageProjection`。
     - `POST /api/v1/projects/:projectId/lineages/:lineageId/import-gedcom`（要求 `editor` 或 `admin`）：单事务清空并替换指定谱系的全部人物、名号、关系、事件与 `LineageProjection`，失败整体回滚。
2. **标准 GEDCOM 7.0 优先、按需输出极简扩展**：
   - 纯函数编解码引擎位于 `apps/api/src/modules/gedcom/codec.ts`（`serializeGedcomV7` / `parseGedcomV7`），由 `apps/api/test/gedcom-codec.test.ts` 独立单测覆盖。
   - 彻底移除 `_YUNPU_PROJECT`、`_YUNPU_LINEAGE`、`_YUNPU_REL_TITLE` 等冗余扩展：谱系尊称改用标准 `1 TITL`，名号别名通过 `2 TYPE` + `3 PHRASE` 往返，常规亲缘由 `2 PEDI` 往返，公历日期直接由 `DATE` + `PHRASE` 往返；仅在非公历/日期范围、含行政区划编码地点、过继/继亲细类、字辈、主脉标记与传记区分等标准无法表达的场景下按需输出 `_YUNPU_*` 并在 `HEAD.SCHMA` 中声明。
   - 解析器兼容 GEDCOM 7.0 与常见 5.5.1（BOM、CRLF、`CONC`、共享 `NOTE`/`SNOTE`），内置亲子边防环校验与告警汇总。
3. **前端交互落点**：
   - 左侧「谱系目录」（`LineageTreePanel`）顶部工具栏提供「导入 GEDCOM」（新建谱系）；
   - 每张谱系节点的「更多操作（`…`）」菜单提供「导出 GEDCOM」与「导入 GEDCOM」（覆盖替换本谱系，弹窗附不可撤销警示与确认按钮）。

## Considered Options

- **继续挂在 `/projects` 家族项目层级**：否决。与 `Project` 含谱文/谱书的领域定位不符，多谱系强行塞入单 `.ged` 必须依赖私有标签且易误导用户以为导出的是全项目备份。
- **支持导入合并追加到已有谱系**：否决。人物重名去重与关系冲突策略复杂，采用「导入为新谱系」或「单事务覆盖替换指定谱系」语义更清晰且零脏数据风险。

## Consequences

- 一张谱系对应一份纯净的标准 GEDCOM 7.0 `.ged` 文件，导入第三方家谱软件时几乎零扩展噪音，同时支持在 Yunpu 内部无损往返。
- `/projects` 页面与 `FamilyCard` 恢复职责纯粹，仅管理家族项目元数据与导航入口。
