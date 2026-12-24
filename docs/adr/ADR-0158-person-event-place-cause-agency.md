# ADR-0158: 人物事件模型升级为一等字段 `place` / `cause` / `agency` 与 13 类表单矩阵

- **Status**: Accepted
- **Date**: 2026-12-22
- **Amends**: ADR-0147, ADR-0148

## Context

此前事件模型（ADR-0147 / ADR-0148）在 `person_event` 表中仅持久化 `structured_place`（JSONB 行政区划选择器，前端展示为「区域」）与 `description`（纯文本「说明」），并将 GEDCOM 7.0 的 `CAUS`（原因）与 `AGNC`（机构）折入 `description` 文本（`原因：...` / `机构：...`）。在实际修谱录入中暴露三类问题：

1. **「区域」控件过重**：谱系人物的出生地、葬所、求学地往往是自然村、山名或学校名称，强制弹省/市/县级联选择器反而打断录入流，且与家族设置中的「祖籍地区」语义混同。
2. **语义混装**：死因、离婚原因、毕业院校、任职单位全部堆入 `description`，导致前端展示、传记抽取和 GEDCOM 7.0 `CAUS`/`AGNC` 往返都只能做脆弱的文本拼接与解析。
3. **表单提示冗余**：事件弹窗中不同类型带有冗长的示例与括号提示（如 `（可选）`、`如：毛台青山祖茔`），增加了界面噪音。

## Decision

### 1. 数据库与契约（零停机演进）

- 新增迁移 `packages/db/migrations/0092_person_event_place_cause_agency.sql`，为 `public.person_event` 增加三列可空纯文本一等字段：
  - `place TEXT NULL`：地点（映射 GEDCOM 7.0 `PLAC`）
  - `cause TEXT NULL`：原因（映射 GEDCOM 7.0 `CAUS`，如死因、离婚原因）
  - `agency TEXT NULL`：机构（映射 GEDCOM 7.0 `AGNC`，如第一中学、贵州移动公司）
- 迁移脚本将存量非空的 `structured_place` 自动回填至 `place`；**保留 `structured_place` 可空列**，确保 `0084` 中的 PL/pgSQL 入谱审批函数与存量小程序客户端零停机兼容。
- 读侧统一按 `place?.trim() || formatGenealogyPlace(structuredPlace)` 优先级取值；Web 写侧统一写入 `place` 并置 `structuredPlace: null`。

### 2. 13 类事件前端字段矩阵

| 事件类型 | 展示字段 |
|---|---|
| `birth`（出生） | 日期 + 地点（`place`） |
| `death`（去世） | 日期 + 地点（`place`）+ 原因（`cause`） |
| `burial`（安葬）/ `cremation`（火葬） | 日期 + 地点（`place`）+ 说明（`description`） |
| `adoption`（收养）/ `education`（教育）/ `career`（职业）/ `retirement`（退休）/ `other`（其他） | 日期 + 地点（`place`）+ 机构（`agency`）+ 说明（`description`） |
| `residence`（居住）/ `engagement`（订婚）/ `marriage`（结婚） | 日期 + 地点（`place`）+ 说明（`description`） |
| `divorce`（离婚） | 日期 + 地点（`place`）+ 原因（`cause`）+ 说明（`description`） |

### 3. GEDCOM 7.0 往返保真（修订 ADR-0147）

- `place ↔ PLAC`、`cause ↔ CAUS`、`agency ↔ AGNC`、`description ↔ NOTE` 一一直接映射，不再把 `CAUS`/`AGNC` 折入 `description`。
- 导出时优先输出 `ev.place`，仅当 `ev.place` 为空且存在 `ev.structuredPlace` 时回退格式化 `structuredPlace`。

### 4. 移除个人详情与加人表单中的「区域」控件及冗余提示

- `PersonEventModal` 与 `AddRelativeModal` 全面移除 `PlaceInput`（「区域」），统一改为单行纯文本「地点」输入框；家族设置中的「祖籍地区」保留 `PlaceInput`。
- 移除事件表单中所有带示例和括号的占位提示文字，仅保留简洁标签。

## Consequences

- **正向**：事件数据与 GEDCOM 7.0 `PLAC`/`CAUS`/`AGNC`/`NOTE` 四元结构对齐；个人详情事件表单更贴合修谱心智；传记生成器与基本资料单行摘要可直接消费 `place`/`cause`/`agency`。
- **兼容与后续**：`structured_place` 列在全部小程序与入谱审批函数切换至 `place` 之前保持可空兼容，后续可在大版本清理阶段统一退役。

## Amendment (2026-12-23): 新增「迁葬」（`reburial`）、「居住」更名为「迁居」与 `EVENT.DATE.TIME`

1. **新增生命周期事件 `reburial`（迁葬）**：
   - 迁移 `packages/db/migrations/0100_person_event_reburial.sql` 扩展 `ck_person_event_type` 纳入 `'reburial'`（不纳入单次唯一索引，允许同一人物记录多次迁葬）。
   - 前端表单字段矩阵与 `burial` / `cremation` 一致：`日期 + 地点（place）+ 说明（description）`，位于「生命周期」分组安葬之后（时间线 `band = 3`、`rank = 92`）。
   - GEDCOM 7.0 往返映射为标准 `1 BURI` + `2 TYPE 迁葬`（导入时识别 `BURI` + `TYPE 迁葬/改葬/reburial` 以及 `EVEN` + `TYPE 迁葬` 归一为 `reburial`；导出时固定输出 `1 BURI` + `2 TYPE 迁葬`）。
2. **「居住」展示更名为「迁居」**：
   - 数据库枚举 `residence` 与 GEDCOM 7.0 标签 `RESI` 保持不变，前端/小程序选择器、事件时间线与行传模板统一展示为「迁居」，覆盖老谱常见的移居、迁居、移迁与定居事件。
3. **支持 GEDCOM 7.0 `EVENT.DATE.TIME` 往返**：
   - `gedcomParser` 解析 `2 DATE` 下的 `3 TIME HH:MM[:SS]` 写入 `structuredDate.time = { type: "clock", hour, minute }`；`gedcomSerializer` 在存在时钟时间时自动输出 `3 TIME HH:MM`，保证 1949-10-01 之后公历精确到时分的日期无损往返。
