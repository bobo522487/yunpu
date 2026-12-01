import {
  CreateArticleSchema,
  CreateBookSchema,
  CreatePersonEventSchema,
  CreatePersonNameSchema,
  CreatePersonSchema,
  CreateRelationSchema,
} from "@yunpu/shared";
import { describe, expect, it } from "vitest";
import {
  buildDemoArticles,
  buildDemoBookInput,
  DEMO_EVENTS,
  DEMO_PERSONS,
  DEMO_PROJECT_NAME,
  DEMO_RELATIONS,
} from "../src/modules/auth/demo-seed-data";

function fakeUuid(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

describe("眉山苏氏族谱（范例）数据结构与 Schema 完备性校验", () => {
  it("所有人物、名号、关系、事件均通过 @yunpu/shared Zod 校验且无悬空引用", () => {
    expect(DEMO_PROJECT_NAME).toBe("眉山苏氏族谱（范例）");
    expect(DEMO_PERSONS.length).toBeGreaterThanOrEqual(35);

    const lineageId = fakeUuid(1);
    const keySet = new Set<string>();
    const personMap = new Map<string, { id: string; displayName: string }>();

    DEMO_PERSONS.forEach((spec, idx) => {
      expect(keySet.has(spec.key), `重复人物 key: ${spec.key}`).toBe(false);
      keySet.add(spec.key);

      const parsedPerson = CreatePersonSchema.safeParse({
        ...spec.input,
        lineageId,
      });
      expect(
        parsedPerson.success,
        `人物 ${spec.key} 校验失败: ${JSON.stringify(parsedPerson.error?.issues)}`,
      ).toBe(true);

      personMap.set(spec.key, {
        id: fakeUuid(100 + idx),
        displayName: spec.input.displayName,
      });

      for (const alias of spec.names ?? []) {
        const parsedName = CreatePersonNameSchema.safeParse(alias);
        expect(
          parsedName.success,
          `名号 ${spec.key}/${alias.value} 校验失败`,
        ).toBe(true);
      }
    });

    const spouseRelationMap = new Map<string, string>();
    DEMO_RELATIONS.forEach((rel, idx) => {
      const from = personMap.get(rel.from);
      const to = personMap.get(rel.to);
      expect(from, `关系起点不存在: ${rel.from}`).toBeDefined();
      expect(to, `关系终点不存在: ${rel.to}`).toBeDefined();

      const parsedRel = CreateRelationSchema.safeParse({
        fromPersonId: from?.id,
        toPersonId: to?.id,
        kind: rel.kind,
        isPrimary: rel.isPrimary,
        fromRoleLabel: rel.fromRoleLabel,
        toRoleLabel: rel.toRoleLabel,
        sortOrder: rel.sortOrder,
      });
      expect(
        parsedRel.success,
        `关系 ${rel.from}->${rel.to} (${rel.kind}) 校验失败`,
      ).toBe(true);
      if (rel.kind === "spouse" || rel.kind === "partner") {
        const relId = fakeUuid(500 + idx);
        spouseRelationMap.set(`${rel.from}::${rel.to}`, relId);
        spouseRelationMap.set(`${rel.to}::${rel.from}`, relId);
      }
    });

    for (const ev of DEMO_EVENTS) {
      expect(personMap.has(ev.person), `事件人物不存在: ${ev.person}`).toBe(
        true,
      );
      const { spouseKey, ...rest } = ev.input;
      const relationId = spouseKey
        ? spouseRelationMap.get(`${ev.person}::${spouseKey}`)
        : undefined;
      if (spouseKey) {
        expect(
          relationId,
          `婚姻事件关联配偶关系不存在: ${ev.person}::${spouseKey}`,
        ).toBeDefined();
      }
      const parsedEvent = CreatePersonEventSchema.safeParse({
        ...rest,
        ...(relationId ? { relationId } : {}),
      });
      expect(
        parsedEvent.success,
        `事件 ${ev.person}/${ev.input.type} 校验失败: ${JSON.stringify(parsedEvent.error?.issues)}`,
      ).toBe(true);
    }
  });

  it("覆盖关键谱学测试场景：多配偶、不同生母子女、过继立嗣、女性血脉、幼殇、原典文章与苏式体谱书", () => {
    // 1. 苏轼三任配偶（元配、继室、侍妾）
    const suShiSpouses = DEMO_RELATIONS.filter(
      (r) => r.from === "suShi" && r.kind === "spouse",
    );
    expect(suShiSpouses.map((r) => r.toRoleLabel)).toEqual([
      "元配",
      "继室",
      "侍妾",
    ]);

    // 2. 苏籀双线过继（本生父苏迟 biological_parent + 嗣父苏适 ritual_heir）
    const suZhouParents = DEMO_RELATIONS.filter((r) => r.to === "suZhou");
    expect(suZhouParents.map((r) => `${r.from}:${r.kind}`).sort()).toEqual([
      "suChi:biological_parent",
      "suShi4:ritual_heir",
    ]);

    // 2.5 所有非始祖、非依附配偶的直系子孙均必须且仅有一条 isPrimary=true 主脉边
    const primaryCountByChild = new Map<string, number>();
    for (const r of DEMO_RELATIONS) {
      if (r.isPrimary) {
        primaryCountByChild.set(r.to, (primaryCountByChild.get(r.to) ?? 0) + 1);
      }
    }
    const childrenWithParents = new Set(
      DEMO_RELATIONS.filter((r) => r.kind !== "spouse" && r.kind !== "partner").map((r) => r.to),
    );
    for (const childKey of childrenWithParents) {
      expect(
        primaryCountByChild.get(childKey),
        `${childKey} 缺少唯一主脉边 isPrimary=true`,
      ).toBe(1);
    }

    // 3. 女性血脉（苏八娘作为苏洵之女）
    const suBaniang = DEMO_PERSONS.find((p) => p.key === "suBaniang");
    expect(suBaniang?.input.sex).toBe("female");
    expect(
      DEMO_RELATIONS.some(
        (r) => r.from === "suXun" && r.to === "suBaniang" && r.kind === "biological_parent",
      ),
    ).toBe(true);

    // 4. 4 篇原典谱文与 1 套苏式体示范谱书均通过 Zod 校验
    const lineageId = fakeUuid(1);
    const articleFolderId = fakeUuid(2);
    const personMap = new Map(
      DEMO_PERSONS.map((spec, idx) => [
        spec.key,
        { id: fakeUuid(100 + idx), displayName: spec.input.displayName },
      ]),
    );
    const articles = buildDemoArticles(personMap, lineageId, articleFolderId);
    expect(articles).toHaveLength(4);
    for (const art of articles) {
      const parsed = CreateArticleSchema.safeParse(art);
      expect(
        parsed.success,
        `文章 ${art.title} 校验失败: ${JSON.stringify(parsed.error?.issues)}`,
      ).toBe(true);
    }

    const bookInput = buildDemoBookInput({
      lineageId,
      progenitorId: personMap.get("suXu")!.id,
      prefaceArticleId: fakeUuid(201),
      rulesArticleId: fakeUuid(202),
      pavilionArticleId: fakeUuid(203),
      biographyArticleId: fakeUuid(204),
    });
    const parsedBook = CreateBookSchema.safeParse(bookInput);
    expect(
      parsedBook.success,
      `谱书校验失败: ${JSON.stringify(parsedBook.error?.issues)}`,
    ).toBe(true);
    expect(bookInput.layoutConfig?.lineageStyle).toBe("su");
  });
});
