# ADR-0235: 称谓「常用名」改名「又名」、全类型单字段化与详情抽屉顶栏精简

- **状态**: 已采纳
- **日期**: 2027-01-01

## 背景

在世系个人详情面板与人物称谓（`PersonName`）维护中，长期存在三处体验与模型摩擦：

1. **术语不统一**：人物称谓 `common` 的标准标签为「常用名」，但传记模板默认前缀已是「又名」（ADR-0191），且 `personNameTaxonomy.ts` 将「又名」挂在 `aka（别名）` 的历史别名中，导致用户在界面上看到「常用名」与「别名」并存、却与谱书行传中的「又名」脱节。
2. **称谓表单双框割裂**：`PersonAttributeSubView` 按 `SURNAME_ELIGIBLE_ALIAS_TYPES`（常用名 / 别名 / 曾用名 / 谱名）对部分称谓拆分为「名称 + 姓氏」双框，而字、号、头衔、谥号、其他为单框；实际录谱时称谓本身多以完整称呼录入，双框反而造成字段跳变与心智负担。
3. **详情抽屉顶栏按钮冗余**：`PersonDetailPanel` 右上角同时放置「画布定位」「更多（⋮）」「关闭（×）」三个图标按钮，视觉噪点高；其中画布空白点击（`onPaneClick`）已承担关闭面板职责，独立定位按钮使用频次低。

## 决策

1. **「常用名」更名为「又名」并重绑 `common` / `aka` 分类表**：
   - 在 `packages/genealogy-core/src/personNameTaxonomy.ts` 中，将 `kind: "common"` 的标准标签改为「又名」，原「常用名」迁入 `common.aliases` 以自动归一存量记录；同时从 `kind: "aka"` 的 `aliases` 中移除「又名」，确保 `resolvePersonNameKind("又名") === "common"` 且存量 `kind: "common", label: "常用名"` 统一展示为「又名」。
   - 全端同步：更新 `packages/genealogy-core/src/personEditor.ts`、小程序生成产物（`gen-genealogy-core-cjs.mjs`）、Web 称谓选项与 `PersonAliasType`、传记模板配置项标签（`biographyTemplate.ts`）及 `GLOSSARY.md`。
2. **称谓全类型统一为单字段「名称」**：
   - 移除 `SURNAME_ELIGIBLE_ALIAS_TYPES` 及 `PersonAttributeSubView` 中的「姓氏」独立输入框；包括又名、别名及存量曾用名/谱名在内的所有称谓类型，一律仅展示单一「名称」输入框。
   - **存量兼容**：编辑已含 `surname` 的历史称谓记录时，自动将 `surname + name` 拼接回显至「名称」输入框；保存时整体写入 `value` 并清空 `surname: null`，不丢失存量姓氏。
3. **个人详情抽屉顶栏精简为仅保留「更多」图标**：
   - 从 `PersonDetailPanel` 右上角彻底移除「画布定位」按钮与 `onFocusPerson` 入口，同时移除 `×` 关闭按钮，右上角仅保留「更多（⋮）」图标按钮（只读且无可用操作时沿用既有规则隐藏）。
   - 关闭抽屉继续依赖点击世系画布空白处（`onPaneClick`），并补齐抽屉级 `Escape` 快捷关闭（不抢占子输入框、弹窗或下拉菜单的 `Escape`；若正处于下钻子视图则先返回主面板）。

## 备选方案

- **仅改 Web 个人详情展示文案，保留 `genealogy-core` 为「常用名」**：会导致 Web 详情、谱书传记配置与小程序三端术语分裂，且「又名」继续被误解析为 `aka` 而非 `common`，否决。
- **将「画布定位」收进「更多」菜单第一项**：会增加菜单冗余项并迫使只读态也保留「更多」按钮，与顶栏极简化目标相悖，否决。

## 后果

- 称谓领域词表收口为「又名 / 别名 / 字 / 号 / 头衔 / 谥号 / 其他」，与谱书行传「又名」前缀完全对齐。
- 存量 `kind: "common", label: "常用名"` 与带 `surname` 的称谓记录无需数据库迁移即可无损兼容展示与渐进归一。
- 详情抽屉顶栏更加克制，桌面端支持画布点击与 `Escape` 双路径关闭。
