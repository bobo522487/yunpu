# ADR-0227: 谱系个人详情「基本资料」精简与「生平事件」统一生卒葬单例模型

- 状态：已采纳
- 日期：2026-12-30
- 相关：ADR-0086、ADR-0148、ADR-0198、迁移 `0084` / `0100`

## 背景

在 NocoDB 风格扁平人物属性检查器（ADR-0198）下，个人详情面板存在三处交互与语义摩擦：

1. **基本资料冗余与字段割裂**：「姓氏」「名字」「字辈」三行输入框常驻占用空间；「字辈」在个人详情面板使用频率低；性别分段控件保留「未知」，与日常录入习惯不符。
2. **生卒葬与事件区割裂且口径不一**：「出生 / 死亡 / 安葬」挂在「基本资料」下，而迁移 `0084` 放开了 `burial` 多条约束后，新增事件选择器仍允许添加 `burial`，第 2 条起还会漏入「事件」区。
3. **事件编辑态噪音过大**：编辑已有个人事件时仍完整展开「生命周期 / 个人经历」所有类型按钮，占用面板高度并容易误触切换类型。

## 决策

1. **「基本资料」精简（Q1）**
   - 默认仅展示合并的 **`姓名`**（对齐 `composeDisplayName` / `resolvePersonDisplayName`）；点击 **`姓名`** 后原地展开 **`姓氏`**、**`名字`** 两个输入框，焦点在两框间切换时不收起不提交，焦点离开双框或按 `Enter` 时保存并收起，按 `Escape` 回滚。保存时不传递 `generationWord`，避免清空存量数据。
   - 在个人详情（`PersonVitalsSection`）隐藏 **`字辈`** 字段；数据库列 `person.generation_word`、后端 schema、搜索提示、书稿组件、小程序与 GEDCOM 均保持兼容。
   - 性别分段控件仅保留 **`男` / `女`**，移除 **`未知`**。后端 `ck_person_sex` 与 GEDCOM `U`（`unknown`）/ `X`（`other`）保持兼容；存量 `unknown` / `other` 人物在 UI 中呈未选中态，不强行改写数据库。

2. **生卒葬迁入「生平事件」并实施单例与在世规则（Q2）**
   - 从「基本资料」移除出生 / 死亡 / 安葬入口，统一置顶于 **`生平事件`** 区。
   - 未录入时槽位留空可点击添加；**在世（`isLiving === true`）人物仅展示并允许添加 `出生`，隐藏并禁止在新增事件中选择 `逝世` 与 `安葬`**；非在世（已故）人物可展示/添加 `出生`、`逝世`、`安葬`。
   - `birth`、`death`、`burial` 三类严格保证每人最多一条：
     - 前端 `buildCoreEventTypeGroups` / `buildEventTypeGroups` 在 `create` 态按 `isLiving` 与 `existingSingletonTypes` 自动过滤；
     - `buildEventSaveMutation` 对 `burial` 与 `birth` / `death` 同样做查重更新保护；
     - `buildPersonDetailSections` 将所有 `burial` 从下方非生卒列表中过滤，避免重复显示；
     - 后端 API service 层（`createPersonEventMutation`、`updatePersonEventMutation`）补充 `burial` 单条校验并返回冲突错误，避免破坏存量数据及 `reburial`（迁葬）独立多条模型；数据库唯一索引 `uq_person_event_singleton_vital` 暂不强行扩列至 `burial`。
   - `reburial`（迁葬）继续作为独立可重复事件类型保留。

3. **分区改名「生平事件」与编辑态隐藏类型选择（Q3）**
   - 将个人详情分区标题「事件」改名为 **`生平事件`**，空态改为「暂无生平事件」，逝世子视图标题统一为「逝世信息」。
   - 在 `PersonEventSubView` 编辑已有事件（`mode === 'edit'`）时隐藏其他事件类别选择区（`event-group-tiles`），仅顶部保留只读当前事件类型展示，将空间让给日期、地点、说明与出处考证字段；新建态（`mode === 'create'`）继续展示类别选择，并应用上述 Q2 过滤规则。

## 影响与兼容性

- **零破坏性 DB 变更**：不删除 `generation_word`，不修改 `ck_person_sex`，不新增阻塞存量数据的 `burial` DB 唯一索引。
- **GEDCOM / 小程序兼容**：`buildCoreEventTypeGroups` 新增参数均为可选，默认保持小程序端既有行为；GEDCOM 仍完整兼容 `SEX` 的 `M/F/X/U` 与 `generation_word`。
