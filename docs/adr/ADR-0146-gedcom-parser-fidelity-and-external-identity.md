---
status: accepted
---

# ADR-0146: GEDCOM 解析保真度重构、单一事实源收敛与外部溯源标识

2026-12-21，基于真实外部谱系文件（Gramps 3.3.0 导出的 GEDCOM 5.5 样例）与云谱现有谱系数据结构及解析器的系统对比，确立 GEDCOM 解析保真度修复、人生经历单一事实源边界、外部溯源标识持久化及非静默跳过诊断规范，为跨软件无损往返与二次增量合并提供稳定底座。

## Context

1. **考据来源静默丢失**：当前数据库未建立来源（`SOUR`）、仓储（`REPO`）与引文表，但解析器将 `SOUR`/`REPO`/`OBJE` 列在已知忽略集合中直接丢弃，且不输出任何诊断信息，导致用户误以为导入完全无损。
2. **收养关系语义错位**：GEDCOM 5.5 常见以 `1 ADOP Y` → `2 FAMC @Fx@` → `3 ADOP BOTH|HUSB|WIFE` 表达收养关系，而 `1 FAMC @Fx@` 下未填写 `2 PEDI adopted`。当前解析器仅读取 `FAMC.PEDI`，且无日期/地点的 `1 ADOP Y` 因空内容判定被直接过滤，导致收养事件丢失且养父母被误判为生父母（`biological_parent`）。
3. **属性与事件二元割裂及标签映射缺陷**：
   - 数据库 `person_event.type` 已支持 `degree`，但未映射常见扩展标签 `INDI._DEG`，导致学位记录被归入未知标签丢弃；
   - `OCCU`/`EDUC`/`RESI` 在数据库中同时存在 `person_attribute` 与 `person_event` 两套模型，GEDCOM 编解码需要明确单一事实源以避免双向同步歧义；
   - 西文姓名后缀 `NSFX`（如 `Sr.`）与前缀 `NPFX` 在 `parseGedcomName` 中因优先使用 `GIVN`/`SURN` 而静默截断；
   - Gramps 等软件为每条生命事件自动生成模板化 `2 TYPE Birth of <姓名>` / `Death of <姓名>`，原样写入 `subType` 造成前端时间轴副标题冗余；`EVEN` 下的常见英文类型（如 `Immi`、`Military`）也未归一化为标准事件类型。
4. **缺少外部标识溯源**：人物导入后 `UID`/`EXID`/`@Ixx@` 即刻丢弃，`ADR-0145` 的「追加合并（Merge Plan）」在面对同一外部软件的二次导出同步时，只能回退到「谱名 + 生卒年 + 亲属锚点」模糊匹配，无法实现确定性精确复用与往返标识保留。

## Decision

1. **考据来源与不支持记录实行「非静默跳过」（不新增 DB 表）**：
   - 本阶段暂不引入 `source` / `repository` / `citation` 表，保持核心谱系表结构精简。
   - 预检与解析新增 `info` 级结构化诊断码 `UNSUPPORTED_RECORD_SKIPPED`：对文件中出现但当前版本暂不入库的标准 GEDCOM 顶级/引用记录（`SOUR`、`REPO`、`OBJE`、`SUBM` 等），按类型汇总条数并向用户显式说明已跳过原因；不计入错误/警告红黄标，也不与非标准自定义扩展标签（`unknownTagSummary`，专指 `_TAG`）混放。
2. **人生经历单一事实源收敛为 `person_event`**：
   - GEDCOM 导入/导出中的职业（`OCCU`）、求学/学历（`EDUC`）、学位（`_DEG`）、居住（`RESI`）等人生经历全部统一落 `person_event`，不再双写 `person_attribute`。
   - `person_attribute` 保持现有数据库 Check 约束向后兼容（不执行破坏性删改），但定位明确收敛为现代联系方式与当前档案标签（手机、微信、邮箱、自定义标签等）。
3. **复用 `person.extras.gedcom` 持久化外部溯源标识（零 DB 迁移）**：
   - 复用 `person` 表既有 `extras` JSONB 列，定义标准命名空间 `extras.gedcom`：
     ```ts
     {
       uid?: string;                           // GEDCOM 7.0 UID / 5.5 _UID
       exids?: Array<{ value: string; type?: string }>; // GEDCOM 7.0 EXID
       sourceSystem?: string;                  // HEAD.SOUR（如 "Gramps" / "Yunpu"）
       lastXref?: string;                      // 最近一次导入/导出的 @Ixx@
       lastChan?: string;                      // 最近一次 CHAN.DATE/TIME 原文
       namePrefix?: string;                    // NPFX 原始值（导出无损还原）
       nameSuffix?: string;                    // NSFX 原始值（导出无损还原）
     }
     ```
   - **合并方案（`mergePlanner`）匹配优先级升级**：在既有「谱名 + 性别 + 生卒年/父母锚点」匹配之前，按内存哈希表执行 O(1) 精确匹配：
     1. `uid` 精确命中（跨系统全局唯一，高置信度自动复用）；
     2. `sourceSystem`（非空且一致）+ `lastXref` 精确命中（同源软件二次同步，高置信度自动复用；跨不同导出工具时不信任纯 `@Ixx@` 编号重用，自动降级走既有锚点匹配）。
   - **往返导出保真**：导出 GEDCOM 7.0 时，若 `extras.gedcom` 存在 `uid`/`exids`/`namePrefix`/`nameSuffix`，优先原样回写 `1 UID`、`1 EXID`、`2 NPFX`、`2 NSFX`。
4. **解析器精确度五项修复**：
   - **细粒度收养回填（`ADOP.FAMC.ADOP`）**：解析 `1 ADOP` 下的 `2 FAMC @Fx@` 与 `3 ADOP HUSB|WIFE|BOTH`（缺省按 `BOTH`）。当对应 `1 FAMC @Fx@` 未显式声明 `2 PEDI` 时，按父/母维度精确将养父、养母或双亲的关系类型从 `biological_parent` 修正为 `adoptive_parent`（若 `FAMC.PEDI` 已显式声明，则以 `FAMC.PEDI` 为准）；同时保留含 `FAMC` 指针但无日期/地点的 `1 ADOP Y` 事件，不再判空丢弃。
   - **扩展与通用事件归一化**：
     - `INDI._DEG` 映射为 `person_event.type = 'degree'`（保留 `TYPE`/`DATE`/`PLAC`/`NOTE`）；
     - `EVEN` 下的常见中英文 `TYPE` 归一化（如 `Immi`/`Immigration` → `immigration`、`Emig`/`Emigration` → `emigration`、`Military`/`Military Service` → `military_service`、`Degree` → `degree`）；
     - `BAPM`（洗礼）、`CHR`（命名礼/受洗）、`CENS`（人口普查）、`WILL`（遗嘱）在无自定义 `TYPE` 或清洗冗余 `TYPE` 后赋予清晰可读的 `subType`。
   - **姓名前后缀保真**：`parseGedcomName` 读取 `NPFX` 与 `NSFX`（并兼容 `NAME` 行斜杠后的后缀段），规范拼入 `displayName`（如 `Gustaf Smith, Sr.`、`Dr. Edwin Smith`），同时将原始 `namePrefix`/`nameSuffix` 写入 `extras.gedcom`。
   - **模板化冗余 `TYPE` 清洗**：识别并剥离 Gramps 等外部软件在标准生命事件（`BIRT`/`DEAT`/`BURI`/`CREM`/`MARR`/`ENGA`/`DIV`/`BAPM`/`CHR`/`CENS`）下自动生成的 `<EventVerb> of <PersonName>` 模板化 `TYPE`（如 `Birth of Anna Hansdotter`），避免污染前端事件副标题。

## Considered Options

- **立即新建 `source` / `repository` / `citation` 三张考据表**：暂缓。考据模型涉及中式谱书卷次、碑文与前端全链路编辑 UI，本轮聚焦解析保真与增量合并稳定性，先通过 `UNSUPPORTED_RECORD_SKIPPED` 消除静默丢弃，待考据专题时统一建模。
- **在 `person` 表新增独立 `gedcom_uid` 列并建唯一索引**：否决。云谱导入与合并均以单谱系为边界且在内存中装载全量快照，复用既有 `person.extras` JSONB 零 DDL 迁移成本，且能一并承载 `exids`/`sourceSystem`/`lastChan`/`namePrefix`/`nameSuffix`。
- **按有无日期将 `OCCU`/`EDUC` 分流到 `person_attribute` 与 `person_event`**：否决。会造成同一人物职业/学历分散在两张表、导出与合并去重规则复杂化；统一以 `person_event` 为单一事实源更简洁可靠。
- **`ADOP.FAMC` 按家庭一刀切为双方收养**：否决。无法准确表达再婚家庭中继父（`HUSB`）或继母（`WIFE`）单方收养的真实关系。

## Consequences

- `sample.ged`（及同类 Gramps / Ancestry / FamilySearch 导出的 GEDCOM 5.5/7.0 文件）导入后不再出现养父母误判、学位丢弃、姓名后缀截断与时间轴副标题冗余。
- 同源 GEDCOM 二次追加合并可凭 `UID` 或 `sourceSystem + lastXref` 实现确定性 O(1) 精确复用，大幅降低「疑似重名」人工核对负担。
- 不支持入库的标准记录（`SOUR`/`REPO`/`OBJE`）在预检日志中清晰可见，彻底消除静默数据丢失。
- 全程零数据库 DDL 迁移，对既有谱系数据、API 调用方与前端展示完全向后兼容。
