# ADR-0169: 拆分「家族信息」与「家族设置」入口及版权页小程序码图片上传

- **状态**：已采纳
- **日期**：2026-12-23
- **修订**：ADR-0168

## 背景

1. 在 ADR-0168 将基本信息、协作成员与封面扉页/体例设置收口到单一「家族设置」入口后，实际使用中「家族档案与协作成员（低频管理）」与「谱书封面扉页与体例排版（高频可视化编排）」仍属于两类不同心智任务，需要在一级侧边栏清晰分开。
2. 版权页「小程序码」此前仅提供开关并固定展示内置默认太阳码，无法满足各家族上传自有小程序码或公众号二维码图片的实际印制需求。

## 决策

1. **侧边栏与路由拆分**：
   - `FamilyManagementSection` 新增 `'settings'`，侧边栏「基础与成员」并列展示 **家族信息 (`info`)**、**家族设置 (`settings`)** 与 **家族成员 (`members`)**。
   - **家族信息**采用单栏布局，承载基本信息、管理员、参与者与待处理邀请；**家族设置**采用 50/50 实时双页预览工作台，顶层收口为 **封面扉页** / **体例设置** 两个 Tab。
   - 历史深链保持兼容：`collaborators` → `info`，`front_matter` / `layout` → `settings` 并保留 `focus`。
2. **版权页小程序码改为图片上传**：
   - 在 `BookPublishingMetaSchema` 与 `FamilyFrontMatterDefaultsSchema` 中新增可选字段 `copyrightQrImageUrl`（上限 1000 字符），同步更新 `contracts/openapi.json` 及 `packages/shared/src/bookDefaults.ts`。
   - 版权页表单复用 `AssetImageUploadRow` 提供上传/更换/移除交互；上传时写入 `copyrightQrImageUrl` 并置 `showCopyrightQr: true`，移除时清空并置 `showCopyrightQr: false`。
   - `sanitizeQrImageDataUrl` 统一在 `bookFrontMatter.ts`、`frontMatterScene.ts` 与 `BookMetaModal.tsx` 生效，允许 `data:image/*`、同源相对路径 `/` 及 `https?://` 安全图片地址，继续拒绝 `javascript:` 等非安全协议。
