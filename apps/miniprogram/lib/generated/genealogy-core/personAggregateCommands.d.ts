import type { BiographySaveCommandOptions, BuildCreateProgenitorCommandInput, BuildCreateRelativeCommandInput, CoreCreatePersonPayload, CoreCreateRelativePayload, CorePersonAggregatePatch, CorePersonCommandTarget, CoreUpdatePersonAggregatePayload, EditPersonAggregateForm, EditPersonAggregateOptions, InlinePersonEditForm, InlinePersonEditMode, InlinePersonEditOptions, PersonCommandResult, VitalNameCommandInput, VitalNameCommandOptions } from "./personCommandTypes";
import type { CoreSex } from "./types";
/** 构造姓名（及可选字辈/排行/性别/在世）聚合更新载荷，统一主名创建与 surname 同步。 */
export declare function buildVitalNameCommand(person: Pick<CorePersonCommandTarget, "names" | "displayName" | "surname"> | null | undefined, input: VitalNameCommandInput, opts?: VitalNameCommandOptions): PersonCommandResult<CorePersonAggregatePatch>;
/** 构造性别聚合更新载荷。 */
export declare function buildVitalGenderCommand(sex: CoreSex | string): PersonCommandResult<CorePersonAggregatePatch>;
/** 构造传记保存聚合更新载荷，显式写入 biographyManual；无变更返回 `{ ok: true, payload: null }`。 */
export declare function buildBiographySaveCommand(person: Pick<CorePersonCommandTarget, "biography" | "biographyManual" | "extras"> | null | undefined, draft: string | null | undefined, opts?: BiographySaveCommandOptions): PersonCommandResult<CorePersonAggregatePatch | null>;
/**
 * 构造就地编辑 PUT /persons/:id/aggregate 请求体（ADR-0093 §6 / ADR-0097 §1）。
 * 无变更（如未修改传记）返回 `{ ok: true, payload: null }`；校验失败或违反 viewerSelf 白名单返回 `{ ok: false, code, message }`。
 */
export declare function buildInlinePersonAggregateCommand(fullPerson: CorePersonCommandTarget | null | undefined, mode: InlinePersonEditMode, form: InlinePersonEditForm | null | undefined, opts?: InlinePersonEditOptions): PersonCommandResult<CoreUpdatePersonAggregatePayload | null>;
/**
 * 构造全量编辑 PUT /persons/:id/aggregate 请求体。
 * 同步写入 surname、主名自动补建（非 viewerSelf）及显式 biographyManual。
 */
export declare function buildEditPersonAggregateCommand(personDetail: CorePersonCommandTarget | null | undefined, form: EditPersonAggregateForm | null | undefined, opts?: EditPersonAggregateOptions): PersonCommandResult<CoreUpdatePersonAggregatePayload>;
/**
 * 构造新增亲属 POST /relatives 请求体。
 * 默认支持 5 基础角色映射，并支持可选 `kind` / `toRoleLabel` 兼容 Web 13 亲属称谓。
 */
export declare function buildCreateRelativeCommand(input: BuildCreateRelativeCommandInput): PersonCommandResult<CoreCreateRelativePayload>;
/** 构造空谱系创建始祖 POST /persons 请求体。 */
export declare function buildCreateProgenitorCommand(input: BuildCreateProgenitorCommandInput): PersonCommandResult<CoreCreatePersonPayload>;
