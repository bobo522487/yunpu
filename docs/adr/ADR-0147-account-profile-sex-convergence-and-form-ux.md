---
status: accepted
---

# ADR-0147: 账号资料性别枚举收敛与三端个人资料表单规范

- **日期**: 2026-12-21
- **关联**: ADR-0140、ADR-0105、ADR-0085、`GLOSSARY.md`
- **2026-12-22 修订（ADR-0153）**: 三端表单性别标签由「男性 / 女性 / 未知」改为「男 / 女」且仅展示两项；枚举仍保留 `male/female/unknown`，历史 `unknown` 在表单视作未选择、保存时须重选。

## Context

1. **性别枚举双轨漂移**：账号个人资料 / 加入申请资料的 `sex` 契约为四值（`male | female | other | unknown`），而共享核心族人编辑器只有「男 / 女 / 未知」三值；小程序个人资料页、邀请页、Web 个人资料页均为四胶囊「男 / 女 / 其他 / 未知」，审批页还专门为 `other` 渲染「其他」。同一人物的性别口径在两个域中不一致。
2. **表单交互不一致**：出生日期、学历为点击弹出原生选择器，性别却是四个胶囊一次点选；邀请页 `createEmptyProfile` 更默认 `sex: "male"`，静默预选男性并绕过了必填校验。
3. **移动端表单体验问题**：个人资料页与邀请页有多处双列 `form-row-2`（出生日期+出生地点、别名+学历、职业+手机），窄屏输入区被压缩；校验只在提交时统一执行且错误仅在表单底部显示一条；输入框 / 选择器触控高度 80rpx、胶囊约 56rpx，低于移动端 44pt（88rpx）建议值。

## Decision

1. **性别枚举收敛为三值**：新增 `ACCOUNT_PROFILE_SEXES = ["male", "female", "unknown"]`（`packages/shared/src/enums.ts`），`AccountProfileSchema`、`AccountProfileUpdateSchema`、`SubmitInviteProfileSchema`、`JoinRequestApplicantProfileSchema` 四处统一引用；标签统一为「男性 / 女性 / 未知」。族人域 `PERSON_SEXES`（含 `other`）与 GEDCOM 解析保持不动。
2. **历史数据迁移**：新增 `0083_account_profile_sex_convergence.sql`，将 `auth."user".profile->>'sex' = 'other'` 与 `project_join_request.applicant_profile->>'sex' = 'other'` 归并为 `unknown`。
3. **交互统一**：小程序性别改为原生 `picker`（与出生日期 / 学历一致），Web 改为原生 `select`；未选择时显示「未选择」占位，提交时校验必填；邀请页不再默认预选男性。
4. **三端单列布局**：小程序 `pages/me/profile`、`pages/invite/accept` 与 Web `AccountProfilePage` 的表单字段全部单列堆叠。
5. **字段级校验**：姓名、性别、出生日期三项必填；错误内联显示在对应字段下方，提交时自动滚动 / 聚焦到首个无效字段；输入框与选择器触控高度统一为 88rpx（Web 沿用 shadcn 控件）。

## Considered Options

- **保留四值、仅统一标签**：改动最小，但账号资料与族人编辑器的性别口径继续漂移，审批页仍会展示「其他」。已放弃。
- **保留胶囊单选**：3 个选项一次可见、少一次点击，移动端效率更高；但为与出生日期 / 学历及 Web `select` 保持三端交互一致，最终选择 picker。
- **仅前端隐藏「其他」**：不改契约可避免迁移，但会出现「界面选不到、数据里存在」的不可表示状态。已放弃。

## Consequences

- `contracts/openapi.json`、`apps/web/src/lib/openapi.generated.ts` 需重新生成；小程序白名单产物不受影响。
- 新增数据库迁移 0083，部署时随迁移链执行。
- 审批页性别展示标签同步改为「男性 / 女性 / 未知」；`pages/me/profile` 与 `pages/invite/accept` 移除胶囊样式与双列布局。
- 校验仍仅覆盖必填三项，邮箱 / 手机格式沿用服务端宽松校验，避免客户端阻断历史数据。
