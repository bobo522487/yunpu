---
status: accepted
---

# ADR-0149: 双历法日期组件重构与 GEDCOM 7.0 原生 DATE + PHRASE 存储

2026-12-21，重构全站日期选择组件、后台 `structured_date` 存储模型与三端展示口径，修订 `ADR-0044` 与 `ADR-0080` 的日期章节：取消 `1949-10-01` 建国前后分界，收口为「公历 / 农历」双历法，存储层对齐 GEDCOM 7.0 原生 `DATE + DATE.PHRASE`，展示层严格随录入历法呈现。

## Context

1. **三段纪年与 1949 分界心智负担重**：旧版 `DatePickerPopover` 将日期强行拆为 `建国后 / 民国 / 清及以前` 三个时代 Tab 并叠加 `公历 / 农历 / 年号` 三种历法模式，且 `ADR-0080` 强制 `1949-10-01` 之后即使录入农历也只显示公历、`1949-10-01` 之前一律拼公历主轴加括号农历，导致用户「录了农历却看不到农历」、跨 1949 年切换交互繁琐。
2. **存储结构冗重且依赖私有 GEDCOM 扩展**：旧版 `GenealogyDateSchema`（v1）同时维护 `gregorian`、`chinese_lunisolar`、`regnal`、`sexagenary` 四种分片与冗重的 `normalized` 嵌套对象，GEDCOM 7.0 导出不得不额外写入专有 `_YUNPU_DATE` 扩展标签才能无损往返，偏离 GEDCOM 7.0 原生的 `DATE`（标准公历坐标）+ `DATE.PHRASE`（原始历法/历史原文）设计。
3. **跨端展示不一致**：小程序未打包完整的 `tyme4ts` 与朝代年号表，旧版 `genealogy-core/personDetailFormat` 只能简化回退展示；若将规范化的原始历法展示串直接持久化在 `phrase` 字段中，Web、小程序与 GEDCOM 导出三端可共享同一真相源。

## Decision

### 1. 日期选择器交互收口为「公历 / 农历」双 Tab（修订 `ADR-0044`）

- **彻底移除时代分界与独立年号 Tab**：删除 `建国后 / 民国 / 清及以前` 三段 Tab 与独立 `年号` 选择 Tab；日期选择弹窗顶部仅保留 **「公历」** 与 **「农历」** 两个历法 Tab。
- **统一公元年网格 + 干支副标**：公历与农历均以公元年份数字选择或输入；农历年份网格在公元年旁副标干支（如 `1943 癸未`）便于对照旧谱。
- **输入框保留朝代/民国年号智能解析**：保留文本框快捷输入对常见朝代与民国年号（如 `清乾隆十年八月十五辰时`、`民国三十二年五月初二子时`）的识别能力，解析后自动换算为对应农历记录（含公历坐标与 `phrase` 原文）。
- **保留实用精度与时间要素**：保留年 / 月 / 日可选精度、模糊修饰词（精确 / 约 / 以前 / 以后）、可选时间（农历配十二时辰、公历配时分 `HH:mm`）以及纯文本短语 `phrase`（如「清末」「不详」）；`range`（日期区间）仅在底层 Schema 与 GEDCOM 导入导出中兼容，不在主弹窗露出。

### 2. 后台 `structured_date` v2 存储模型对齐 GEDCOM 7.0 `DATE + PHRASE`

将 `GenealogyDateSchema` 升级至 `schemaVersion: 2`，历法枚举收口为 `"gregorian" | "lunar"`，移除 `regnal`、`sexagenary` 历法变体及 `normalized` 嵌套块：

```json
{
  "schemaVersion": 2,
  "kind": "date",
  "calendar": "lunar",
  "qualifier": "exact",
  "precision": "day",
  "date": "1943-06-04",
  "phrase": "民国三十二年（1943）癸未五月初二子时",
  "lunar": { "year": 1943, "month": 5, "day": 2, "isLeapMonth": false },
  "time": { "type": "traditional_hour", "branch": "zi" }
}
```

- **公历坐标轨 `date`**（对应 GEDCOM `2 DATE`）：存储换算后的标准公历坐标（支持 `YYYY`、`YYYY-MM`、`YYYY-MM-DD` 及公元前负年份 `-YYYY`），供 `sort_date` 排序、享年与事件年龄计算、GEDCOM 标准 `DATE` 零损直出。
- **原文轨 `phrase`**（对应 GEDCOM `3 PHRASE`）：农历录入保存时自动生成并持久化标准中文农历原文（或保留用户手输历史年号原文），供 Web、小程序与 GEDCOM `DATE.PHRASE` 直接复用；公历录入通常省略 `phrase`（仅当保留特殊原文时填写）。
- **农历编辑分片 `lunar`**：仅在 `calendar: "lunar"` 时存在，保留 `{ year, month?, day?, isLeapMonth? }`，避免「仅精确到农历年或月」时由公历坐标反推出现跨公历年边界误差。
- **纯文本短语与区间**：无法解析的历史表述存为 `{ schemaVersion: 2, kind: "phrase", phrase: "清末" }`；日期区间 `kind: "range"` 保留 `{ schemaVersion: 2, kind: "range", start, end, phrase? }` 仅作底层与 GEDCOM `BET ... AND ...` 兼容。
- **废除 GEDCOM 私有 `_YUNPU_DATE` 扩展标签**：GEDCOM 7.0 导出仅输出标准 `2 DATE` + `3 PHRASE`（并从 `HEAD.SCHMA` 移除 `_YUNPU_DATE`）；导入器同时兼容读取标准 `DATE + PHRASE` 与历史旧文件里的 `_YUNPU_DATE` 并规范化为 v2。

### 3. 全站展示随录入历法（废除 `ADR-0080` 的 1949-10-01 分界）

移除 `packages/genealogy-core/src/date.ts` 与 Web `date-format.ts` 中的 `1949-10-01` 分界逻辑（`MODERN_DATE_CUTOFF` / `isOnOrAfterModernCutoff`），全站日常展示（人物详情、事件时间轴、表单输入框、小程序）遵循「**公历显公历、农历显农历**」：

- **公历录入（不限年代）**：阿拉伯数字标准公历格式，绝不附带括号农历——例如 `1985年6月18日`、`1985年6月18日 14:30`、`1985年6月`、`1985年`、`1943年6月4日`。
- **农历录入**：
  - **有朝代/民国年号的历史年份（1911 及以前朝代、1912–1948 民国）**：`[朝代/民国年号]（公元年）[干支][农历月日][时辰]`，例如 `清乾隆十年（1745）乙丑八月十五辰时`、`民国三十二年（1943）癸未五月初二子时`；仅精确到年/月时省略低层级（如 `清乾隆十年（1745）乙丑`、`民国三十二年（1943）癸未五月`），闰月带「闰」字。
  - **当代无年号年份（1949 年及以后）**：`[汉字公元年]年[干支][农历月日][时辰]`，例如 `一九八五年乙丑四月三十辰时`、`一九八五年乙丑闰四月初五`、`一九八五年乙丑`（不加「农历」二字前缀，靠汉字年份 + 干支 + 传统中文月日与阿拉伯数字公历自然区分；`1949` 年统一归当代格式 `一九四九年己丑...`，不再按 10 月 1 日切割民国三十八年）。
  - **自定义 `phrase` 优先**：若记录包含自定义/导入的历史 `phrase` 原文，展示层优先直接呈现 `phrase`；`qualifier`（约 / 以前 / 以后）照常前置或后置修饰。
- **节点卡片与谱书行传**：
  - 谱系节点卡片生卒年（如 `1917 - 1997 | 81`）继续取公历年份与虚岁/周岁，保持全谱树视觉对齐。
  - 谱书行传（`biographyTemplate`）默认随录入历法展示，但保留模板级 `dateStyle` 覆写开关，允许编委按整部谱书的古典/现代体例统一格式化。

### 4. 存量数据无损迁移与兼容策略

- **一次性幂等 SQL 迁移**：扫描 `person_event.structured_date`、`person_attribute.valid_period` 与 `media_asset.taken_at` 中的 v1 JSONB 记录并幂等升级为 v2：
  - `gregorian`：提取 `parts` 生成 `date` 字符串，去除 `normalized`；
  - `chinese_lunisolar`：迁移为 `calendar: "lunar"`，保留 `lunar` 分片，由 `normalized.start` 填充 `date`，保留或回填规范农历 `phrase`；
  - `regnal`：迁移为 `calendar: "lunar"`，原年号文案完整保留至 `phrase`，由 `normalized.start` 填充 `date` 与 `lunar` 年月日；
  - `sexagenary`：无法唯一定年的纯干支转为 `kind: "phrase"` 保留原文。
- **读取端双版本兜底**：`packages/genealogy-core` 与 API 读路径在过渡期兼容读取未迁移的 v1 结构，写入端统一产出 v2。

## Consequences

- `GLOSSARY.md` 中「标准纪年（Standardized Date Display）」词条更新为「公历 / 农历双历法 + 展示随录入历法 + GEDCOM 7.0 `DATE + PHRASE`」口径。
- 彻底清理 `1949-10-01` 硬编码分界、三段时代 Tab、`regnal`/`sexagenary` 历法分支与 `_YUNPU_DATE` 私有标签，降低日期模块与 GEDCOM 编解码维护复杂度。
- 小程序端通过直接消费 `structured_date.phrase`（农历）与 `structured_date.date`（公历），在不增加包体积的前提下与 Web 端达到 100% 展示一致。
