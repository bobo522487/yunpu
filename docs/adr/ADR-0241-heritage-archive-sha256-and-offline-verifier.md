# ADR-0241: 传世归档包 SHA-256 完整性签名与浏览器端离线核验器

- 状态：Accepted
- 日期：2027-01-02
- 关联：[ADR-0239](ADR-0239-family-heritage-archive-zip.md)

## 背景

ADR-0239 提供了零依赖流式「家族传世归档包（ZIP）」导出。但在实际长期冷存储场景中（移动硬盘、NAS、网盘多副本保存），用户缺乏一种**无需把几百 MB 家族照片重新上传服务器**即可确认压缩包是否完整、未发生位翻转（bit-rot）或被篡改的核验手段。

## 决策

1. **后端归档 `manifest.json` 增加文件级 SHA-256 清单**：
   - 在 `apps/api/src/modules/project/archive.ts` 逐条流式输出 `README.txt`、`lineage/*.ged`（含单支系根 `lineage.ged`）、`articles/*.md` 与 `media/*` 时，同步使用 Node 原生 `node:crypto` 计算每份文件的 `bytes` 与 `sha256`（十六进制小写），写入最后产出的 `manifest.json`（字段 `checksumAlgorithm: "sha256"` 与 `files: [{ path, bytes, sha256 }]`），保持 `schemaVersion: 1` 向后兼容且不增加任何第三方依赖。
2. **前端浏览器端零依赖、零上传离线核验器（`heritageArchiveVerifier.ts`）**：
   - 基于标准 PKWARE ZIP Central Directory 解析、IEEE CRC32 校验、Web 原生 `DecompressionStream('deflate-raw')` 与 `crypto.subtle.digest('SHA-256')`，完全在用户本地浏览器内存中核验 `.zip` 归档包，不产生任何网络上传。
   - 核验维度：ZIP 结构与 CRC32 完整性、`manifest.json` 合法性、逐文件存在性与 SHA-256 / 字节数一致性、以及导出时标记为 `missing` 的媒体提醒。
3. **入口集成**：
   - 在「家族管理 → 数据统计」的「家族传世归档包（ZIP）」卡片内，与「导出传世归档包」并排提供「核验归档包」按钮，核验完成后在卡片内直接展示可读的核验摘要与异常明细。

## 后果

- 形成「一键导出 → 本地核验 → 多副本冷存」的完整传世归档闭环，零第三方依赖，零服务端上传带宽与内存开销。
