# Yunpu Glossary

Yunpu 是一个谱牒协作产品：用户登录后成为某个组织中的成员，并在该组织内管理谱系项目与人物世系。本文固定项目中的核心领域术语，避免界面、接口、测试与文档各自造词。

---

## 一、身份、权限与协作（Tenant & Auth）

### User
一个登录 Yunpu 的人；`User` 专指持有登录账号、能发起会话的身份，可以同时属于多个 `Organization`。谱系中的人物不因此成为 `User`。
- _Avoid_: Account（指人时）, Person（仅指「已登录账号」时避免；谱系里已故或没有账号的人物叫 `Person`）

### Session
一次登录产生的、可被持续验证的登录状态；它决定当前请求以哪个 `User` 身份执行。
- _Avoid_: Login state, Auth state

### Member
在某个 `Organization` 中拥有 `Membership` 的 `User`。
- _Avoid_: Team member, Account

### Membership
一个 `User` 与一个 `Organization` 之间的关系，带有 `admin`、`editor` 或 `viewer` 角色，并记录该 `User` 最近一次使用这个 `Organization` 的时间（`lastUsedAt`）。
- _Avoid_: Role assignment, Team membership

### Owner
持有一个 `Organization` 所有权的 `User`；所有权不是 `Membership` 角色，且只能转交给该组织的 `Member`。
- _Avoid_: Admin, Root user

### Organization
`User` 协作和拥有 `Project` 的租户边界，具有 `active` 或 `archived` 状态，并且恰好有一个 `Owner`。归档（`archived`）后禁止业务写入与切换进入。
- _Avoid_: Workspace（指租户边界时）, Tenant, Team

### Current Organization
用户当前正在其中工作的 `Organization`；切换后立即改变，`archived` 的 `Organization` 不能成为 `Current Organization`。代码标识符统一用 `activeOrganizationId` / `useCurrentOrganizationId()`；存量 `activeWorkspaceId` 别名本期不改名，但新代码不得再引入。
- _Avoid_: Active organization（避免与状态 `active` 混淆）, `activeWorkspaceId`（新代码）

### Default Organization
用户最近一次使用的 `active` `Organization`；用户重新登录时回到这里。
- _Avoid_: Home organization, Fixed organization

### Invite
针对特定邮箱、以指定 `Membership` 角色加入某个 `Organization` 的邀请；状态为 `pending`、`accepted` 或 `revoked`，仅在 `pending` 且未过期时可兑换，且永不授予所有权。
- _Avoid_: Invitation, Join link

---

## 二、项目与谱系核心（Project & Genealogy）

### Project
归属于一个 `Organization` 且创建后不可更换归属的谱系工作项，状态为 `planning`、`in_progress` 或 `completed`，可附姓氏、始迁祖（`ancestor`）、堂号、源流、说明、**家族图标**（自定义图像 `iconKey`）与分级（`projectLevel`）。
- _Avoid_: Workspace, Genealogy record, App

### Folder
归属于特定 `Project` 的平铺一级内容分组（带 `kind`：`lineage`、`article` 或 `book`，同项目同 `kind` 唯一 `name` 与排序号 `seq >= 0`，无嵌套子文件夹），用于收纳同一项目内的多张 `Lineage`、`Article` 与 `Book`；删除 `Folder` 仅解除其下内容根的 `folderId` 关联，不删除内容本身。
- _Avoid_: Category, Tree node（与嵌套树节点混淆时）, Subfolder

### Lineage
归属于特定 `Project`（可选挂载至同项目某个 `Folder`）的独立世系谱表，包含名称、主姓氏、堂号、始祖名称（`progenitor`）、所在地区、排序序号 `seq >= 0` 与乐观锁版本号 `version`。删除 `Lineage` 将物理清理其下所有 `Person`、`PersonName`、`PersonRelation`、`PersonEvent` 与世系投影。
- _Avoid_: Chart, Canvas（在后端领域模型中统一称 `Lineage`）

### Person
谱系人物；谱系图中的一个人物节点，归属于特定 `Project` 与特定 `Lineage`，核心可写标量仅包括性别 `sex`、在世状态 `isLiving`、字辈 `generationWord`、谱系尊称 `relationTitle`、传记 `biography`、备注 `notes` 与乐观锁版本号 `version`，同时持有由数据库触发器/事务或 `MediaLink` 同步维护的只读派生索引列（`surname`、`displayName`、`birthYear`、`deathYear`、`avatarKey`、`avatarAssetId`）。名号真源在 `PersonName`，生卒葬与生平真源在 `PersonEvent`，兄弟排行与配偶顺序真源在 `PersonRelation.sortOrder`，肖像真源在 `MediaLink(role = 'avatar')`；核心标量与名号/事件/关系的唯一聚合写入接缝为 `PUT /projects/:projectId/persons/:personId/aggregate`（`avatarKey` 不通过 `PUT /aggregate` 写入）。`Person` 可以是已故者，也可以没有 Yunpu 登录账号，只描述谱系事实。
- _Avoid_: User, Account, Member, Profile（这些指账号或组织身份，不是谱系人物）
- _Example_: 谱中一位已故祖父从未注册过 Yunpu，他在谱系里是一个 `Person` 而非 `User`；已登录的 `User` 只有被录入某条谱系时才对应其中的 `Person`。

### PersonName
隶属于某位 `Person` 的名称记录，支持多种名号类型（`formal` 本名、`courtesy` 字、`art` 号、`milk` 乳名、`genealogy` 谱名、`posthumous` 谥号、`former` 曾用名、`other` 其他）与顺序号（`sortOrder >= 0`），每位 `Person` 在同一 `Project` 内至多有一条主名（`isPrimary`）。
- _Avoid_: Alias（泛指所有名称时；仅在 UI 展示别名列表时可作补充说明）

### PersonRelation
同一 `Project` 与同一 `Lineage` 内两位 `Person` 之间的人物关系边（`fromPersonId` → `toPersonId`），支持血缘/拟制亲子与配偶关系（`biological_parent`、`adoptive_parent`、`ritual_heir`、`step_parent`、`foster_parent`、`spouse`、`partner`）及双向角色标签、排序（`sortOrder`，承载子女排行与多配偶顺序）、**主脉边**标记（`isPrimary`，每人至多一条亲子边为主脉边，用于确定 `LineageProjection` 归属）与备注，禁止自环与跨 `Lineage` 连边；对称关系（`spouse`、`partner`）在存储上强制规范序（`fromPersonId < toPersonId`），配偶存续/离异状态由关联 `PersonEvent` 派生而不另设冗余状态列。
- _Avoid_: Edge, Link（在领域语义中应明确为关系类型或 `PersonRelation`）

### PersonEvent
统一承载对齐 GEDCOM 7.0 的个人生平事件（绑定 `personId`，15 类：生命核心 `birth`/`death`/`burial`/`cremation` 每人至多各 1 条，以及可重复的 `adoption`/`education`/`graduation`/`career`/`retirement`/`residence`/`emigration`/`immigration`/`census`/`will`/`other`）与夫妻事件（绑定 `relationId`，4 类：`engagement`/`marriage`/`divorce`/`annulment`），包含子类型（`subType`，对应 `2 TYPE`）、结构化历法日期、排序日期（`sortDate`，对应 `2 SDATE`）、结构化地点、描述文本、扩展详情（`metadata`：`age`/`cause`/`agency`）、可见性（`visibility`，对应 `2 RESN`）、来源标识（`origin`）与顺序号（`sortOrder >= 0`），随所属 `Person` 或 `PersonRelation` 物理删除一并清理。
- _Avoid_: Timeline log, History item（代码与契约统一使用 `PersonEvent`）

### PersonAttribute
隶属于某位 `Person` 的结构化属性与证件记录（对齐 GEDCOM 7.0 `IDNO`/`OCCU`/`EDUC`/`RELI`/`FACT`），包含类型（`id_card`、`passport`、`phone`、`wechat`、`email`、`ethnicity`、`religion`、`occupation`、`education_level`、`clan_code`、`custom`）、可见性（`visibility`：`public`/`clan`/`editors_only`）与来源标识（`origin`）；高敏证件（`id_card`/`passport`）强制加密存储、脱敏展示并以项目级盲索引去重，GEDCOM 导出与谱书排版默认剥离 `editors_only` 属性。
- _Avoid_: PrivateInfo, CustomField

### PersonAddress
隶属于某位 `Person` 的地址状态与联系住址记录（对应 GEDCOM 7.0 `ADDR`，与 `PersonEvent(residence)` 迁居事件分工），包含地址类别（`current`、`hukou`、`ancestral`、`mailing`、`work`、`other`）、复用 `GenealogyPlace` 的省市区结构、详细门牌（`streetLine`）、邮编（`postalCode`）、同类型主地址标记（`isPrimary`）与可见性（`visibility`）。
- _Avoid_: Place（指历史地理实体时）

### MediaAsset
归属于特定 `Project` 的共享图片资产（对齐 GEDCOM 7.0 `OBJE`，当前仅支持 `image/png`、`image/jpeg`、`image/webp`、`image/gif`），遵循 `projects` / `article-assets` 存储前缀隔离，记录对象键、尺寸、SHA-256 去重校验、标题说明、拍摄时空与可见性。
- _Avoid_: Attachment, AvatarFile

### MediaLink
将项目级 `MediaAsset` 多对多挂载至 `Person`、`PersonEvent` 或 `PersonRelation` 的关联记录，携带角色（`avatar`、`gallery`、`document`、`tombstone`）、归一化裁剪/人脸标定框（`cropRect`）与排序号；`Person` 仅允许至多一条 `role = 'avatar'` 链接。`POST /media-links` 与 `DELETE /media-links/:linkId` 是人物肖像的**唯一**写入接缝（`ADR-0041 §4`），同步更新 `person.avatar_asset_id`/`person.avatar_key` 并返回可选派生 `avatar` 字段，且完全独立于 `person.version`（不校验也不递增版本号）。
- _Avoid_: PhotoRef

### LineageProjection
针对 `Project` 内人物的派生世系投影视图，记录基于 PostgreSQL `ltree` 的主脉路径（`primaryPath`）与世代号（`generation`），随人物及亲子关系变更在同一事务内维护，用于受控子图与世系树快速查询。
- _Avoid_: Tree cache, Primary node

### Article
归属于特定 `Project`（可选挂载至同项目 `kind = 'article'` 的某个 `Folder`）的谱文正文实体，记录标题（`title`）、副标题（`subtitle`）、作者（`author`）、文体分类（`docType`）、审校状态（`status`：`draft` / `review` / `approved`）、可见范围（`privacy`：`public` / `clan` / `editors`）、富文本 JSON/HTML 正文（`contentJson` / `contentHtml`）、关联人物/世系引用（`linkedPersonIds` / `linkedChartIds`）、资料出处（`citations`）、字数统计（`wordCount`）、排序序号 `seq >= 0` 与乐观锁版本号 `version`（`version > 0`）。富文本内嵌图注资产经鉴权端点持久化于对象存储。
- _Avoid_: Document, Post, Note

### ArticleRevision
隶属于某篇 `Article` 的只读历史正文快照（含当时的版本号 `version`、标题、审校状态、`contentJson`、`contentHtml`、字数、修订说明 `summary` 与记录人 `authorName`），用于版本对比与按当前 `Article` 版本号 CAS 恢复；随所属 `Article` 物理删除一并清理。
- _Avoid_: Version history item, Draft snapshot

### Book
归属于特定 `Project`（可选挂载至同项目 `kind = 'book'` 的某个 `Folder`）的谱书编排实体，包含书名（`bookName`）、谱眉名（`headerName`）、堂号（`hallName`）、卷次（`volumeNo`）、编者（`editor`）、编修日期（`compilationDate`）、四部目录结构（`sections`：`preface` / `body` / `lineage` / `appendix`，可引用同项目 `Article` 与 `Lineage`）、排版样式配置（`layoutConfig`）、排序序号 `seq >= 0` 与乐观锁版本号 `version`。
- _Avoid_: Publication, Volume file

### BookEdition
隶属于某部 `Book` 的已编译成书快照（每部 `Book` 最多保留最新 9 份），固化生成时的装帧/世系体例/纸张参数、`layoutSnapshot`、逐页排版载荷 `pages`、页数/人数/字数统计与印刷状态（`printStatus`：`none` / `finalized`）；随所属 `Book` 物理删除一并清理。
- _Avoid_: PDF export, Print draft

---

## 三、前端界面与工作台术语（UI 展示规范）

代码标识符、API 载荷、数据库字段与规格文档统一遵守前两节的领域术语（如 `Organization`、`Project`、`Person`、`LineageProjection`）；**界面中文展示文案**统一采用下列规范，避免把内部英文名词直接暴露给修谱用户：

### 组织空间（UI 对应 `Organization`）
在账号下管理成员、家族项目与设置的顶层协作边界的中文界面称呼。
- _Avoid (UI)_: 工作区、workspace

### 组织设置（UI 对应组织空间级 `/settings`）
组织空间层面的设置入口，**组织侧栏**与用户下拉菜单统一使用此称呼；与账号本人的**个人设置**、家族项目的**家族设置**同属设置体系但层级不同。
- _Avoid (UI)_: 工作区设置、设置（与家族项目内设置同屏时混淆）

### 个人设置（UI 对应账号级 `/account/*`）
账号本人的设置入口（个人资料、登录安全、外观与布局偏好），只依赖当前登录账号，不依赖**当前组织**，因此在无组织时仍可使用；页内导航与面包屑统一使用此称呼。
- _Avoid (UI)_: 个人账号设置、账号设置、工作区设置

### 家族项目（UI 对应 `Project`）
组织空间中的一个家族谱牒项目，拥有独立的谱系、谱文与谱书；历史 URL 与 store 字段保留 `project` / `lineage` 以维持路由与本地兼容。界面文案、通知与成功提示中一律称「家族项目」，不简称「家族」。
- _Avoid (UI)_: 仅在明确指家族谱牒上下文时避免笼统称「项目」或英文 `project`；避免简称「家族」（如「已删除家族」应写作「已删除家族项目」）

### 配色预设（UI 对应平台级主题预设 `Default` / `Solar Dusk`）
平台统一的全局配色与外观体系（冷色 `Default` 与暖色 `Solar Dusk`，各含浅色与深色模式），驱动全站语义色、导航高亮、默认**家族图标**以及**谱系**主画布、人物卡片与关联谱系界面的视觉呈现；不设家族项目级或画布级独立主题色。`Solar Dusk` 在界面上以中文显示名「暖阳暮色」呈现（代码标识仍为 `solar-dusk`）。
- _Avoid (UI)_: 项目主题色、家族配色、画布主题

### 家族图标（UI 对应家族专属徽标）
标识某个家族项目的徽标，支持上传自定义图像或按姓氏自动生成默认姓氏方印（自动适配当前**配色预设**），并在图标导航条顶部、家族卡片、面包屑与概览页中保持一致呈现。
- _Avoid (UI)_: 项目 Logo、头像（人物肖像才称头像）

### 家族设置（UI 对应家族项目级 `/projects/:projectId/settings`）
家族项目内的设置入口，页面标题、面包屑与页内入口统一使用此称呼，与组织空间的**组织设置**、账号本人的**个人设置**同属设置体系但层级不同；图标导航条内为保持两汉字齐整可简标为「设置」（无障碍名称仍为「家族设置」）。
- _Avoid (UI)_: 在页面标题或面包屑中仅称「设置」（与其它设置层级混淆时）

### 谱系（UI 对应 `LineageProjection` / `PersonRelation`）
家族项目中人物之间的关系与血缘结构。
- _Avoid (UI)_: 世系、`lineage`

### 谱系画布工具栏（UI 对应主画布左下角浮动控件组）
悬浮于谱系主画布左下角的单一横向控件组，依次提供缩放（放大/缩小）、重置视图、打印与谱系视图切换（**竖向谱系图** / **横向谱系图**）。
- _Avoid (UI)_: 世系表工具栏、缩放条、始祖世系图（统一称「竖向谱系图」或「横向谱系图」）

### 世代标尺（UI 对应横向谱系图顶部世代列标）
固定于**横向谱系图**顶部的世代刻度栏（`1世`、`2世`、`3世`……），随画布横向平移与缩放与下方各代卡片列对齐，并在选中人物时高亮其所在世代。
- _Avoid (UI)_: 主世系栏、代际表头

### 谱文（UI 对应前端 Article 模块）
一个家族项目中的一篇正文，带有自己的版本号。
- _Avoid (UI)_: 文章、文档、`article`

### 版本与修订（UI 文案区分）
- **版本**：一篇谱文被写下或保存时的递增序号（对应并发控制版本号）；_Avoid (UI)_: 修订、`revision`
- **修订**：一篇谱文在某个时刻留下的正文快照，供回看或恢复；_Avoid (UI)_: 版本、`version`
- **谱文冲突**：同一篇谱文的本地正文与服务器正文版本不一致（HTTP `409`）；_Avoid (UI)_: 保存失败、CAS 失败

### 谱书（UI 对应前端 Book 模块）
按卷册编排的家族谱牒成书。
- _Avoid (UI)_: 书籍、`book`

### 工作台导航区域
- **组织侧栏**：进入**组织空间**后常驻于最左侧的一级导航区域（承载家族、成员、组织设置与当前账号入口）；_Avoid (UI)_: 左侧边栏、全局侧栏、单主侧栏、侧边栏
- **组织侧栏分隔线**：当**组织侧栏**与**内容区**直接相接时，两者之间那条唯一的 1px 竖线，同时是调整**组织侧栏**宽度的拖拽手柄（可聚焦，用左右方向键、Home、End 调整）；它由手柄独占绘制，这条线出现时组织侧栏自身不得再画同一条边；_Avoid (UI)_: 分割线、侧边栏、边框、拖拽条
- **图标导航条**：进入家族项目后常驻的最左侧导航区域（宽 75px），顶部呈示当前家族图标（悬停可返回组织空间），主体以 25px 图标和 12px/600 字重的两字标签（入口盒高 56px）呈现概览、谱系、谱文、谱书与设置入口，最下方承载与组织侧栏一致的当前账号入口；_Avoid (UI)_: 项目图标条、MiniRail、迷你侧栏、compact 侧栏
- **业务侧栏**：在谱系、谱文或谱书页面中提供该部分目录与操作的常驻导航区域；_Avoid (UI)_: 二级侧栏、子侧栏
- **业务侧栏分隔线**：业务侧栏与**内容区**之间那条唯一的 1px 竖线，同时是调整业务侧栏宽度的拖拽手柄（可聚焦，用左右方向键、Home、End 调整）；它由手柄独占绘制，业务侧栏自身不得再画右边框；_Avoid (UI)_: 分割线、侧边栏、边框、拖拽条
- **滑动书签指示器**：**图标导航条**中随当前入口移动的视觉标记，以 2.5px 竖线与胶囊底色共同指出当前所在分区；它只表达状态，不承载点击；_Avoid (UI)_: 左侧竖线、激活边框、选中条

### 内容区
**组织侧栏**或**业务侧栏**右侧承载当前页面主体内容的区域，顶部为全局页头，下方为可滚动的正文；_Avoid (UI)_: 主区域、右栏、内容面板

### 人物详情抽屉（UI 对应人物详情面板）
围绕单个焦点人物的单页详档面板（传记 → 关系 → 事实 → 属性 → 照片）：按焦点人物单次水合完整档案与照片图集，两类数据分层展示错误并支持独立重试（完整档案加载失败时保留画布摘要不清空）；非拓扑编辑走**人物聚合写入**接缝后仅局部刷新本地快照与画布节点（含共享夫妻事件），肖像变更直接通过 `MediaLink(role = 'avatar')` 接缝局部同步 `avatarKey`/`avatarAssetId`，均不触发 `/graph` 全量重载（仅关系拓扑变更触发全量重载）；敏感属性支持按需 30 秒明文揭示，切人、修改、删除或关闭抽屉时立即清空。
- **状态（存/殁）**：头部与新建亲属/事实弹窗中标识人物在世（`living`，界面称「存」）或已故（`deceased`，界面称「殁」）的状态项；生卒记录并入「事实」时间线，新增或删除去世事实时同步切换在世状态，前端不展示安葬字段；_Avoid (UI)_: 去世（作为状态标题时）、在世/已故（在状态单选项中统一用「存/殁」）
- **个人事件**：人物详情抽屉中的可重复个人生平事件列表，包含生卒外的人生/教育/职业/户籍/其他等 GEDCOM 7.0 事件类型，不含夫妻事件；_Avoid (UI)_: 时间线、求学/任职（界面统一用分组事件名）
- **家庭单元**：在人物详情抽屉中，把一对夫妻（或单方父母与其子女）及所属子女、结婚/离婚事件收拢在一起的分组；亲属关系拓扑与家庭卡片保持纯只读，同一人物在多配偶场景下可归属多个家庭单元；_Avoid (UI)_: 家庭卡片、夫妻卡片（仅指其中一块时）
- **焦点人物**：人物详情抽屉当前正在查看的人物；在家庭成员区以高亮区分，查看其他成员即切换焦点；_Avoid (UI)_: 当前人物、选中人物
- **夫妻事件**：归属于一对配偶关系（`PersonRelation`）的夫妻事件（`engagement`/`marriage`/`divorce`/`annulment`），在夫妻双方的家庭单元与事实时间线中共用同一份权威记录；_Avoid (UI)_: 个人婚姻事件

### 谱系图摘要
`GET /projects/:projectId/lineages/:lineageId/graph`、`GET /projects/:projectId/persons/subgraph` 与 `GET /projects/:projectId/persons` 返回的轻量 `PersonDto` 投影，仅含核心字段与只读派生摘要列（`displayName`、`birthYear`、`deathYear`、`avatarKey`、`avatarAssetId` 等），其中 `/graph` 与 `/subgraph` 默认省略 `events`、`attributes`、`addresses` 等重子集以控制传输体积。

### 人物完整档案
`GET /projects/:projectId/persons/:personId` 返回的单人完整 `PersonDto` 档案，完整水合 `names`、`events`、`attributes` 与 `addresses`，按焦点人物单次加载并支持失败保留摘要与显式重试，供人物详情抽屉、名号/事件编辑与详情状态消费。

### 人物聚合写入
`PUT /projects/:projectId/persons/:personId/aggregate` 提供的唯一规范人物写入接缝：在同一数据库事务与 `person.version` 乐观锁校验下，按显式意图提交 `person` 核心标量及 `names` / `events` / `relations` 的增改删操作，不写旧标量兼容列也不负责人物肖像 `avatarKey`。

### 谱文功能坞（UI 对应编辑器右侧三标签功能条与抽屉）
位于谱文编辑器最右侧的可折叠工具区，仅包含**页面**（自动分页微缩页卡与插入分页符）、**模板**（一键套用传统谱文范文）与**素材**（上传并一键插入图片资源）三个入口，取代原大纲与审校面板。
- _Avoid (UI)_: 检查器、属性面板、审校侧栏、大纲栏

### 语义分页符（UI 对应 `pageBreak` 节点）
在流式谱文中由用户显式插入的换页标记，用于把后续正文推入下一页并在右侧**页面**列表中形成清晰页界，同时保持正文流式排版与打印/Word 导出一致；不同于固定画布模式下的空白画板页。
- _Avoid (UI)_: 新建空白页、画布分页

### 版心（UI 对应古籍书口竖排栏，如「张氏族谱卷一〇〇一百忍堂」）
传统谱书页面中缝或侧栏的竖排标识条，由书名、卷次、三位汉字页码（`〇〇一`、`〇〇二`……）、鱼尾（黑鱼尾/白鱼尾）与堂号自动拼接生成，随谱书编译页码实时更新，编辑态与印刷 PDF 同源呈现。
- _Avoid (UI)_: 页眉条、侧边水印

### 谱书工作台（UI 对应三栏一体化成书界面）
采用「左侧可折叠卷目目录 + 中央实时书页画布（编辑/印刷同源预览）+ 右侧双标签（页面/模板）」的一体化出版工作台，取代原三步向导，改目录或切模板即时可见成书效果。
- _Avoid (UI)_: 三步成书向导、排版画布
