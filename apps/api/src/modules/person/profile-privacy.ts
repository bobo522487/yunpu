import { authUser, projectPersonBinding } from "@yunpu/db";
import {
  type AccountPrivacyLevel,
  type MemberRole,
  normalizeAccountPrivacy,
} from "@yunpu/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { PersonView, ProjectTx } from "./person-views";

export interface BoundAccountPrivacyEntry {
  userId: string;
  profilePrivacy: AccountPrivacyLevel;
}

export interface PersonPrivacyPolicyContext {
  profilePrivacy: AccountPrivacyLevel;
  isSelf: boolean;
  role?: MemberRole;
}

export function isPrivacyExemptRole(role?: MemberRole): boolean {
  return role === "owner" || role === "admin" || role === "editor";
}

/**
 * 判断对当前查看者是否应隐藏该已绑定族人的生日提醒（ADR-0142 §4）：
 * 当账号设置为 `partial` 或 `private` 时，对其本人与管理员以外的 `viewer` 隐藏生日，
 * 避免通过「我的日历 / 最新动态」反推出生日期。
 */
export function shouldHidePersonBirthdayForViewer(
  ctx: PersonPrivacyPolicyContext,
): boolean {
  if (ctx.isSelf || isPrivacyExemptRole(ctx.role)) return false;
  return ctx.profilePrivacy === "partial" || ctx.profilePrivacy === "private";
}

export function shouldHidePersonMediaForViewer(
  ctx: PersonPrivacyPolicyContext,
): boolean {
  if (ctx.isSelf || isPrivacyExemptRole(ctx.role)) return false;
  return ctx.profilePrivacy === "private";
}

/**
 * 防止普通族员通过搜索关键词反推 `private` 用户的隐藏字段（字辈、排行、别名等）。
 */
export function matchesVisiblePersonKeyword(
  person: Pick<PersonView, "displayName" | "surname" | "privacyRestricted">,
  keyword: string,
): boolean {
  if (person.privacyRestricted !== "private") return true;
  const q = keyword.trim().toLowerCase();
  if (!q) return true;
  const displayName = (person.displayName ?? "").toLowerCase();
  const surname = (person.surname ?? "").toLowerCase();
  return displayName.includes(q) || surname.includes(q);
}

/**
 * 过滤涉及 `partial` / `private` 受限人物的配偶/伴侣事件，防止经由 `coupleEvents` 泄露婚姻日期或地点。
 */
export function filterCoupleEventsByRestrictedPersons<
  T extends { relationId?: string | null },
>(
  events: T[],
  relations: ReadonlyArray<{
    id: string;
    fromPersonId: string;
    toPersonId: string;
  }>,
  restrictedPersonIds: ReadonlySet<string>,
): T[] {
  if (events.length === 0 || restrictedPersonIds.size === 0) return events;
  const relationById = new Map(relations.map((r) => [r.id, r]));
  return events.filter((event) => {
    if (!event.relationId) return true;
    const rel = relationById.get(event.relationId);
    if (!rel) return true;
    return (
      !restrictedPersonIds.has(rel.fromPersonId) &&
      !restrictedPersonIds.has(rel.toPersonId)
    );
  });
}

/**
 * 账号级个人隐私脱敏纯函数（ADR-0142 §2-§3）：
 * - `owner` / `editor` / 本人 / `public`：原样返回，不影响后台编修与谱书整理；
 * - `partial`（部分可见）：保留姓名、性别、代数、字辈、字/号/功名/别名（`names`）、排行、头像与亲属关系；
 *   隐藏出生日期等生命事件、地址/职业/学历/联系方式等扩展属性、生平传记与备注；
 * - `private`（仅本人和管理员可见）：仅保留谱系树骨架（姓名、性别、代数与连线），
 *   清空别名、头像、生命事件、扩展属性、传记与备注，并标记 `privacyRestricted: "private"`。
 */
export function redactPersonForAccountPrivacy(
  person: PersonView,
  ctx: PersonPrivacyPolicyContext,
): PersonView {
  if (
    ctx.isSelf ||
    isPrivacyExemptRole(ctx.role) ||
    ctx.profilePrivacy === "public"
  ) {
    return person;
  }

  const partialRedacted: PersonView = {
    ...person,
    birthYear: null,
    deathYear: null,
    biography: null,
    notes: null,
    extras: null,
    ...(person.events !== undefined ? { events: [] } : {}),
    ...(person.attributes !== undefined ? { attributes: [] } : {}),
    privacyRestricted: "partial",
  };

  if (ctx.profilePrivacy === "partial") {
    return partialRedacted;
  }

  return {
    ...partialRedacted,
    generationWord: null,
    relationTitle: null,
    avatarKey: null,
    avatarAssetId: null,
    ...(person.names !== undefined ? { names: [] } : {}),
    privacyRestricted: "private",
  };
}

/**
 * 批量读取家族中指定族人节点对应的已绑定账号隐私配置。
 * `owner` / `editor` 直接短路零查询；仅在普通族员读路径查询 `project_person_binding` + `auth.user.profile_privacy`。
 */
export async function fetchBoundAccountPrivacyMap(
  tx: Pick<ProjectTx, "db" | "projectId" | "role" | "userId">,
  personIds: readonly string[],
): Promise<Map<string, BoundAccountPrivacyEntry>> {
  const result = new Map<string, BoundAccountPrivacyEntry>();
  if (isPrivacyExemptRole(tx.role) || personIds.length === 0) {
    return result;
  }

  const uniqueIds = Array.from(new Set(personIds));
  const rows = await tx.db
    .select({
      personId: projectPersonBinding.personId,
      userId: projectPersonBinding.userId,
      profilePrivacy: authUser.profilePrivacy,
    })
    .from(projectPersonBinding)
    .innerJoin(authUser, eq(authUser.id, projectPersonBinding.userId))
    .where(
      and(
        eq(projectPersonBinding.projectId, tx.projectId),
        inArray(projectPersonBinding.personId, uniqueIds),
      ),
    );

  for (const row of rows) {
    const level = normalizeAccountPrivacy(row.profilePrivacy);
    if (level !== "public") {
      result.set(row.personId, {
        userId: row.userId,
        profilePrivacy: level,
      });
    }
  }
  return result;
}

/**
 * 对一组人物视图批量应用账号级个人隐私脱敏（ADR-0142）。
 */
export async function applyAccountPrivacyToPersons(
  tx: Pick<ProjectTx, "db" | "projectId" | "role" | "userId">,
  persons: PersonView[],
): Promise<PersonView[]> {
  if (persons.length === 0 || isPrivacyExemptRole(tx.role)) {
    return persons;
  }
  const privacyMap = await fetchBoundAccountPrivacyMap(
    tx,
    persons.map((p) => p.id),
  );
  if (privacyMap.size === 0) {
    return persons;
  }
  return persons.map((person) => {
    const entry = privacyMap.get(person.id);
    if (!entry) return person;
    return redactPersonForAccountPrivacy(person, {
      profilePrivacy: entry.profilePrivacy,
      isSelf: Boolean(tx.userId && entry.userId === tx.userId),
      role: tx.role,
    });
  });
}

/**
 * 判断人物关联照片/媒体列表是否应对当前查看者隐藏（`private` 对非本人 `viewer` 返回空）。
 */
export async function isPersonMediaHiddenByAccountPrivacy(
  tx: Pick<ProjectTx, "db" | "projectId" | "role" | "userId">,
  personId: string,
): Promise<boolean> {
  if (isPrivacyExemptRole(tx.role)) return false;
  const privacyMap = await fetchBoundAccountPrivacyMap(tx, [personId]);
  const entry = privacyMap.get(personId);
  if (!entry) return false;
  return shouldHidePersonMediaForViewer({
    profilePrivacy: entry.profilePrivacy,
    isSelf: Boolean(tx.userId && entry.userId === tx.userId),
    role: tx.role,
  });
}
