# ADR-0162：版式预设与封面颜色解耦、暗纹及封底双字段控制

- **状态**：已采纳（2026-12-23）
- **关联**：ADR-0100、ADR-0102、ADR-0154、ADR-0155、ADR-0161

## 背景
「家族管理 - 封面扉页」中原有「封面模板」把装帧结构（传统线装 vs 现代素雅）与颜色混在一起，缺少暗纹、郡望显隐开关与封底堂号印章控制；同时封底保管语单字段默认值与传统线装留白策略存在冲突。

## 决策
1. **版式预设与封面颜色解耦**：
   - 封面不再拥有独立「模板」，统一由 `layoutConfig.lineageStyle`（版式预设）决定装帧结构：`euler`（欧式）与 `su`（苏式）渲染传统四眼线装 + 右开 + 竖排题签，`modern`（现代）渲染现代精装 + 左开 + 无装订线/无题签。
   - 保留既有 4 个配色键并改为 2 字名称，UI 标签由「封面模板」改为「颜色」：
     - `indigo_gold` → 藏青
     - `cinnabar_gold` → 绛红
     - `ochre_ivory` → 宣黄
     - `pine_gold` → 墨绿
   - 底层继续复用 `pageTemplates.cover` 存储颜色键，零破坏兼容历史 `book_edition` 快照。
2. **暗纹与颜色正交**：
   - 新增 `coverPattern?: "none" | "pattern_1" | "pattern_2"`（默认 `"none"`），对应「无 / 暗纹一 / 暗纹二」。
   - 使用内置轻量化矢量/Canvas 无缝平铺底纹，对称作用于封面与封底（DOM 预览 + Canvas PDF 导出同源）。
3. **封底双字段保管语**：
   - 使用开关 `showBackCoverCustodyNote?: boolean` 与文本 `summary?: string` 两个字段。
   - 切换版式预设至 `modern` 时自动打开开关，默认文案「内部资料·妥善珍藏」（可修改）。
   - 切换版式预设至 `euler` / `su` 时自动关闭开关并隐藏输入框；用户若在传统版式下手动打开开关，仍显示输入框并允许输出。
4. **封底堂号印章**：
   - 新增 `showBackCoverSeal?: boolean`（默认 `false`，保持传统线装封底克制留白）。
   - 开启后仅在存在非空堂号时复用 `buildSealText(hallName)` 渲染「XX堂印」；无堂号时封底不渲染印章（不兜底为「宗谱珍藏」）。
5. **封面郡望开关与三层继承**：
   - 新增 `showCoverJunwang?: boolean`（默认 `true`），沿用 `FamilyFrontMatterDefaults` / `FamilyLayoutConfig` → `book.layoutConfig.publishingMeta` → `book_edition.layoutSnapshot` 三层继承。

## 后果
- 零数据库表变更，完全兼容历史已发布快照。
- 版式与配色正交，4 色 × 3 暗纹 × 3 版式可自由组合，且传统线装封底留白与现代保管语不再冲突。
