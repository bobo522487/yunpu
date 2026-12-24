# ADR-0156: 家族卡片浮动设置按钮与封面微缩图替代家族图标

- **状态**: 已采纳
- **日期**: 2026-12-22
- **关联**: ADR-0143, ADR-0154, ADR-0155

## 背景

1. **家族卡片操作冗余与遮挡封面**：`FamilyCard` 原在封面底部悬浮「谱系 / 谱文 / 谱书」3 个按钮，但点击封面本身即可进入谱系、进入后左侧迷你导航栏已有完整一级入口；底部 3 按钮不仅遮挡古籍封面下半部（堂号、年代、纹饰），而且卡片本身缺少直达「家族设置」的快捷入口。
2. **手工上传家族图标冗余且辨识度低**：原家族设置页提供手工上传「家族图标（`iconKey`）」功能，用户新建家族时往往不会额外准备正方形图标，导致左侧导航栏顶部全部退化为单字印章，在多家族场景下难以与家族列表中的古籍封面视觉对应。

## 决策

1. **家族卡片仅保留右上角单枚「设置」浮动图标按钮（`FamilyCard.tsx`）**：
   - 移除底部「谱系 / 谱文 / 谱书」3 个按钮，保持古籍封面 100% 完整纯粹；
   - 在卡片右上角新增 `32×32px` 圆形浅色毛玻璃齿轮图标按钮，点击直接进入 `/projects/$projectId/settings`；
   - 按 `resolveProjectCapabilities(project.myRole).canAccessSettings` 控制显隐（`viewer` 角色自动隐藏）；
   - 桌面端（`@media(hover:hover)`）采用 hover / focus-within 渐显，触屏设备保持常驻轻透明可见，避免 hover-only 交互盲区。
2. **取消前端上传家族图标功能，自动以家族封面微缩图替代（`FamilyIcon.tsx`、`familyCoverPreview.ts`、`ProjectSettingsPage.tsx`）**：
   - 移除家族设置页中的「家族图标 / 上传 / 更换 / 恢复默认」区块与上传处理逻辑；后端 `iconKey` 列与 API 字段保持向后兼容，不做破坏性删列；
   - `buildFamilyCoverPreview` 补充继承 `project.defaultLayoutConfig`（优先级：`latestBookCover` > `defaultLayoutConfig` > `DEFAULT_BOOK_LAYOUT`），使新建家族或修改封面设置后卡片与图标实时联动；
   - `FamilyIcon` 在存在家族时自动按 `518:728` 竖版比例渲染同源古籍封面微缩图（`data-icon-kind="cover"`），无家族时自动回退为默认朱砂印章图标（`data-icon-kind="seal"`，「谱」字印章）。

## 后果

- **正面**：家族卡片视觉更纯粹高级且一步直达家族设置；左侧导航栏与弹窗顶部的家族图标天然与家族卡片封面同源，多家族切换一目了然，同时省去用户额外制作和上传图标的负担。
- **权衡**：后端暂保留历史 `iconKey` 字段以维持 API 与历史数据向后兼容，前端不再读写展示。

## 后续修订
- **2026-12-24**：`FamilyIcon` 改为统一复用封面同源朱文方印（`VermilionSeal` + `buildSealText`）：有堂号（优先取家族 `hallName`，其次 `latestBookCover.hallName`）显示堂号四字印章（如「聚兴堂印」），无堂号或无家族统一回退封面默认四字印章「宗谱珍藏」。
