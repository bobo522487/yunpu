# ADR-0243: 零依赖 Excel（.xlsx / .csv）世系批量导入与 GEDCOM 写入接缝复用

- **日期**: 2027-01-02
- **状态**: Accepted
- **关联 ADR**: ADR-0040（GEDCOM 7.0 导入导出与合并规划）、ADR-0145（合并/覆盖物理隔离）、ADR-0239（零依赖流式 ZIP）、ADR-0242（统一采丁双轨体系）

## 背景与问题

在统一采丁双轨体系（ADR-0242）中，**线下汇总轨**需要支持分房管理员先将标准表格发给不擅长手机操作的长辈填写，再在 PC 端一键批量导入世系。
引入第三方 Excel 库（如 `xlsx` / `exceljs`）存在以下问题：
1. 生产环境为 2C1G 容器，重型电子表格库会显著增加镜像体积与内存峰值；
2. SheetJS 社区版已停止 npm 安全维护且存在许可与 CVE 隐患；
3. 世系导入只需读写单 Sheet 扁平人物表，不需要公式求值或复杂透视表。

同时，后端已具备经过充分验证的 GEDCOM 7.0 图写入与去重合并引擎（`previewLineageGedcom`、`importLineageGedcom`、`mergeLineageGedcom`、`planLineageGedcomMerge`），若另起一套图落库逻辑将造成双写分叉与人物绑定不变量维护风险。

## 架构决策

### 1. 零依赖 OOXML `.xlsx` + RFC-4180 `.csv` 深模块（`apps/api/src/modules/tabular-import/`）

- **`ooxml-xlsx.ts`**：基于 Node 原生 `node:zlib`（`inflateRawSync`）与内建 CRC32/ZIP 封装实现零依赖 `.xlsx` 读取（支持 `STORE`/`DEFLATE`、`sharedStrings.xml`、`inlineStr`、任意列标）与标准中文模板生成（单 Sheet `人物表`，12 列中文表头 + 3 行示例数据）。
- **`csv-parser.ts`**：RFC-4180 合规 `.csv` 解析器，自动剥离 UTF-8 BOM 并兼容引号转义与 CRLF/LF。
- **`tabular-compiler.ts`**：将二维表格编译为标准 GEDCOM 7.0 文本，同时输出精确到「行号 + 列名」的 `TabularImportDiagnostic[]`：
  - 支持 12 列中文/英文别名表头：`编号`、`姓名(必填)`、`性别`、`世代`、`字辈`、`字/号`、`出生日期`、`卒年/在世`、`父亲(编号或姓名)`、`母亲(编号或姓名)`、`配偶(编号或姓名)`、`生平/备注`；
  - 亲属引用采用**双键解析**：优先按 `编号` 精确匹配，其次按表内唯一 `姓名` 匹配；遇表内重名未填编号、自引用或亲子环路时输出阻塞性 `error`，预览阶段拦截落库。

### 2. 复用现有 GEDCOM 写入 **Seam**（High Leverage）

- 校验通过的表格经 `serializeGedcomV7` 转为规范 GEDCOM 7.0 文本后，直接接入 `previewLineageGedcom`、`importLineageGedcom`（新建世系）与 `mergeLineageGedcom`（追加合并到现有世系）。
- 完整继承既有去重合并、家族动态审计与 `project_person_binding` 保护不变量，零重复图写入代码。

### 3. API 与前端两步导入流

- 后端在 `lineageRouter` 挂载 3 个接口（统一受 `write` 权限与 5MB 文件上限保护）：
  - `GET /api/v1/projects/:projectId/lineages/import-excel/template`：下载标准 `.xlsx` 模板；
  - `POST /api/v1/projects/:projectId/lineages/import-excel/preview`：上传预览并返回行级诊断与人数/关系统计；
  - `POST /api/v1/projects/:projectId/lineages/import-excel/commit`：确认新建世系或追加合并到当前世系。
- Web 端在世系侧栏新增「Excel / CSV 批量导入」弹窗，提供「下载模板 → 上传预览与错误定位 → 确认导入」闭环。

## 权衡与后果

- **优点**：零新增第三方依赖；纯函数解析与编译模块可 100% 单元测试；复用 GEDCOM 合并引擎消除了图落库分叉。
- **边界**：仅读取工作簿第一个 Sheet 的扁平值，不执行 Excel 动态公式（带公式的单元格需使用缓存值或导出为 CSV）。

## 修订（模板极简重构）

基于真实分房采丁场景反馈，对标准 `.xlsx` 模板做了以下减法与实用增强：
- **移除高心智负担与冗余列**：删除 `世代`（由父子连线自动推算）、`字辈`（由家族字辈表自动推导）、`字/号`（面向存世族人无意义且字与号不宜混列）、`编号`（移出默认表头，仅发生重名歧义时在报错中提示按需加列）。
- **默认在世与单向配偶**：将 `卒年/在世` 改为 `逝世年份(在世留空)`，留空即默认在世；`父亲`/`母亲`/`配偶` 直接示范填中文姓名，夫妻单向填一次自动双向关联。
- **补齐实用地理与学业/履历选填列**：新增 `生地`（`BIRT.PLAC`）、`现居地`（`RESI.PLAC`）、`葬地`（`BURI.PLAC`，填葬地自动隐含已故）、`学历`/`学校`/`专业`（`EDUC`）、`单位`/`职务`（`OCCU`）、`头衔`（`TITL`），并新增第二张工作表「填写说明」与三色分区表头。
- **向后兼容**：解析器继续静默兼容旧表头（`编号`、`世代`、`字辈`、`卒年/在世` 等），历史表格可无缝导入。

## 2027-01-02 增补：手机列与自动审批绑定闭环

- 模板由 17 列扩展为 18 列，在「配偶」后新增选填列 `手机`（别名兼容 `手机号/手机号码/联系电话/电话/联系方式/phone/mobile/tel`）。
- 编译阶段复用 `normalizePhoneForMatch` 归一化中国大陆 `+86/0086/空格/连字符` 手机号，通过 GEDCOM 7.0 标准 `1 PHON` 标签往返解析为 `personAttribute(kind="phone", visibility="editors_only")`；公开 GEDCOM 导出（`includePrivate=false`）默认裁剪 `PHON` 以保护在世族人隐私。
- 导入后立即可被既有预留手机号自助绑定/自动审批逻辑（ADR-0077）命中，打通「线下表格批量采丁 → 族人扫码注册按手机号自动绑定」闭环。
