# ADR-0072: 人物事实时间线身后事件排序、新增人物画布聚焦与详情关系同姓去姓氏

- **状态**: 已采纳
- **日期**: 2026-12-04
- **关联**: ADR-0043, ADR-0071

## 背景

1. **事实时间线中「埋葬」排在「去世」之前**：`PersonFactsSection` 此前将 `fact-death` 硬编码置底（`return 1`），导致同样属于个人事件的 `埋葬（burial）`、`火葬（cremation）` 即使日期更晚，也始终被排在 `去世` 之前；同时同年事件仅按年份排序，无法区分同年不同月日。
2. **添加人物后画布跳回始祖**：`GenealogyCanvas` 监听 `persons.length` 变化并触发 `resetViewportToFirstAncestor(350)`，导致每次新增人物后视口都被拉回始祖，且在右侧详情抽屉未打开时新增人物甚至未被画布高亮聚焦。
3. **人物详情「关系」与谱系图卡片姓名规则不一致**：`personFamilyModel.ts` 仍自行拼接全名，与 ADR-0071 在谱系图卡片上推行的「宗族同姓去姓氏、异姓与配偶保姓氏」不统一。

## 决策

1. **四段生命周期 + 精确 `YYYYMMDD` 事实时间线排序（`sortUnifiedFacts`）**
   - 将事实时间线划分为 4 个确定性生命周期阶段：
     - 阶段 0：`出生`（始终置顶）
     - 阶段 1：生前个人与家庭事实（按有日期 `YYYYMMDD` 升序 → 无日期 → `PERSONAL_TYPE_RANK` → `sortOrder`）
     - 阶段 2：`去世`
     - 阶段 3：身后事实（`埋葬` / `火葬`，按有日期 `YYYYMMDD` 升序 → 无日期 → `burial < cremation`）
   - 无论 `去世` 或 `埋葬`/`火葬` 是否填写日期或落在同年不同月日，均保证 `去世` 在前、`埋葬`/`火葬` 按实际先后排在其后。
2. **新增人物后画布平滑居中聚焦并保持详情抽屉开关状态**
   - `GenealogyCanvas` 仅在首次加载当前谱系图或切换横/竖向视图时执行 `resetViewportToFirstAncestor`，不再因 `persons.length` 变化重置视口；
   - 新增 `focusRequest`（`{ personId, nonce }`）与 `focusPersonInViewport`，每次添加完人物后保留当前缩放比例，平滑平移将新人物卡片居中到画布可视区中央，并在画布上设为高亮选中态；
   - 保持详情抽屉原有开关状态：若添加前抽屉已打开则自动切换展示该新人物；若添加前抽屉处于关闭状态则仅画布高亮聚焦，不强行弹出抽屉遮挡建树视野。
3. **人物详情「关系」复用 `resolvePersonCardName`**
   - `personFamilyModel.ts` 改为调用 `resolvePersonCardName(p, isSpouseNode, clanSurname)`（并保留可选 `nameSuffix`），实现与谱系图卡片 100% 一致的同姓去姓、异姓保姓、配偶保姓；
   - 人物详情顶部主标题与自动生成的「传记」正文保持完整「姓+名」。

## 后果

- **正面**：时间线符合真实生卒葬先后顺序；连续建树时视野始终稳定跟随新人物；画布卡片与详情关系名称完全一致。
- **权衡**：抽屉关闭时在画布上高亮新人物通过独立的 `canvasHighlightPersonId` 状态承载，一旦用户主动点击任意节点或切换谱系即自动交还给常规选中态。
