---
status: accepted
---

# ADR-0040: 家族项目采用标准 GEDCOM 7.0 导出与事务化导入

2026-12-01，为替换 `/projects` 页面原有的前端私有 JSON 备份（`yunpu-family-backup/v1`）并打通与主流家谱软件的数据互通，作出以下架构与映射决策。

## Context

1. 原有导出逻辑位于前端 `DashboardPage.tsx`，通过多次串行拉取每张谱系图并在浏览器拼装私有 JSON 下载，既无法与标准家谱工具（FamilySearch、Gramps、Ancestry 等）交换数据，也没有对应的导入能力。
2. Yunpu 单个家族项目（`Project`）可包含多张谱系（`Lineage`），且人物模型具备中式谱牒特征（多类型名号、农历/历史年号结构化日期、结构化地点、过继/承嗣等拟制亲子关系、`isPrimary` 主脉边与 PostgreSQL `ltree` 派生的 `LineageProjection`）。
3. 若由前端解析 `.ged` 并逐条调用 CRUD 接口写入，容易在中途失败时留下半成品脏数据，且无法保证 `LineageProjection` 的原子一致性。

## Decision

1. **后端事务化 API + 纯函数编解码模块**：
   - 将 GEDCOM 7.0 编解码抽离为无数据库/环境依赖的纯函数模块 `apps/api/src/modules/gedcom/codec.ts`（`serializeGedcomV7` / `parseGedcomV7`），由 `apps/api/test/gedcom-codec.test.ts` 独立单测覆盖。
   - 新增两个受租户与角色权限保护的后端端点（注册于 `projectRouter` 与 `contracts/openapi.json`）：
     - `GET /api/v1/projects/:projectId/gedcom`（任意组织成员可读）：只读事务读取项目全量真源，返回 UTF-8 / LF、`text/vnd.familysearch.gedcom; charset=utf-8` 的标准 GEDCOM 7.0 `.ged` 文件。
     - `POST /api/v1/organizations/:organizationId/projects/import-gedcom`（要求 `editor` 或 `admin`）：在单个数据库事务内原子创建新 `Project`、全部 `Lineage`、`Person`、`PersonName`、`PersonRelation`、`PersonEvent`，自动维护 `LineageProjection`，失败整体回滚。
2. **标准 GEDCOM 7.0 + `HEAD.SCHMA` 扩展标签无损往返**：
   - 导出严格遵循 GEDCOM 7.0（`HEAD` + `GEDC.VERS 7.0`、仅用 `CONT` 不用 `CONC`、行首 `@` 转义为 `@@`、无事件已故人物输出 `1 DEAT Y`）。
   - 在 `HEAD.SCHMA` 中声明 `_YUNPU_*` 扩展 URI（`_YUNPU_PROJECT`、`_YUNPU_LINEAGE`、`_YUNPU_NAME_KIND`、`_YUNPU_REL_KIND`、`_YUNPU_PRIMARY`、`_YUNPU_DATE`、`_YUNPU_PLACE`、`_YUNPU_DEATH_AGE`、`_YUNPU_BIO` 等）。外部软件按 GEDCOM 7.0 规范忽略未识别扩展标签，回导 Yunpu 时则可无损还原多张谱系、中式历法、名号分类、拟制亲子细类与主脉标记。
   - 导出范围聚焦家族元信息与谱系核心数据，不包含富文本谱文（`Article`）、谱书（`Book`）与二进制媒体文件（不打包 `.gdz`）。
3. **导入作用域与容错**：
   - `/projects` 页面顶部提供「导入 GEDCOM」入口，每次导入一律创建为**新的家族项目**，暂不提供合并写入已有家族项目（规避人物去重与关系冲突复杂度）。
   - 解析器同时兼容常见 GEDCOM 5.5.1 文件（BOM、CRLF、`CONC`、共享 `NOTE`/`SNOTE`），内置亲子边防环校验，对非法环路、重复单体事件或无法识别行跳过并汇总至 `warnings` 返回前端展示。

## Considered Options

- **纯前端解析并循环调用 CRUD 接口**：否决。无事务原子性，失败会留下残缺人物或断链，且无法直接访问服务端真源与完整事件集。
- **保留旧版 JSON 备份并新增 GEDCOM 导出**：否决。双格式导出增加界面噪音与维护成本，GEDCOM 7.0 + `SCHMA` 扩展已满足谱系往返与外部互通需求。
- **打包 `.gdz`（ZIP + 媒体 + 谱文）**：否决。超出本次 `.ged` 纯文本标准需求范围，增加媒体对象存储导出/重传复杂度。

## Consequences

- `FamilyCard` 原「导出备份家族」按钮替换为「导出 GEDCOM」，直接触发后端 `.ged` 下载，移除前端 JSON 备份拼装代码。
- `/projects` 页面顶部在 `admin` / `editor` 视角下新增「导入 GEDCOM」按钮与弹窗，导入后即时刷新家族项目列表并展示导入统计与告警条数。
- 未来若需支持 `.gdz` 媒体打包或合并导入已有家族项目，可在当前 `gedcom/codec.ts` 与 `gedcom/service.ts` 边界上增量演进，无需改动已有 `.ged` 往返协议。
