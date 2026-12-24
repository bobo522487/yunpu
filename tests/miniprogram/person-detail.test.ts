import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const {
  resolveEventTitle,
  formatDetailDateText,
  formatDetailPlaceText,
  buildPersonTimelineFacts,
  resolveAttributeLabel,
  buildPersonDetailAttributes,
} = require("../../apps/miniprogram/lib/generated/genealogy-core") as {
  resolveEventTitle: (type: string, subType?: string | null) => string;
  formatDetailDateText: (date: Record<string, unknown> | null) => string;
  formatDetailPlaceText: (place: Record<string, unknown> | null) => string;
  buildPersonTimelineFacts: (
    person: Record<string, unknown>,
    context?: Record<string, unknown>,
  ) => Array<{
    id: string;
    eventType?: string;
    yearText: string;
    title?: string;
    subLabel?: string;
    dateText?: string;
    placeText?: string;
    detailText?: string;
    ageLabel?: string;
  }>;
  resolveAttributeLabel: (kind: string, label?: string | null) => string;
  buildPersonDetailAttributes: (person: Record<string, unknown> | null) => {
    rows: Array<{
      id: string;
      kind: string;
      label: string;
      value: string;
    }>;
    totalCount: number;
  };
};

function gregorian(year: number, month?: number, day?: number) {
  return {
    schemaVersion: 1,
    kind: "date",
    calendar: "gregorian",
    precision: day ? "day" : month ? "month" : "year",
    qualifier: "exact",
    parts: { year, month: month ?? null, day: day ?? null },
  };
}

const spousesPerson = {
  id: "p2",
  surname: "王",
  displayName: "王丽",
  sex: "female",
  isLiving: true,
};

const relations = [
  { id: "r1", fromPersonId: "p1", toPersonId: "p2", kind: "spouse" },
];

const person = {
  id: "p1",
  surname: "张",
  displayName: "张三",
  sex: "male",
  birthYear: 1990,
  deathYear: 2020,
  isLiving: false,
  events: [
    {
      id: "e-birth",
      type: "birth",
      structuredDate: gregorian(1990, 3, 5),
      structuredPlace: { kind: "phrase", originalText: "浙江杭州" },
      description: "",
      sortOrder: 0,
    },
    {
      id: "e-edu",
      type: "education",
      structuredDate: gregorian(2000),
      description: "入县学",
      sortOrder: 1,
    },
    {
      id: "e-marriage",
      type: "marriage",
      relationId: "r1",
      structuredDate: gregorian(2005),
      sortOrder: 2,
    },
    {
      id: "e-death",
      type: "death",
      structuredDate: gregorian(2020),
      sortOrder: 3,
    },
    {
      id: "e-burial",
      type: "burial",
      structuredDate: gregorian(2021),
      sortOrder: 4,
    },
  ],
};

describe("miniprogram person detail extras", () => {
  it("resolves event titles with custom sub-type for other", () => {
    expect(resolveEventTitle("marriage")).toBe("结婚");
    expect(resolveEventTitle("other", "寿宴")).toBe("寿宴");
    expect(resolveEventTitle("unknown_type")).toBe("其他");
  });

  it("formats structured dates and places for the timeline", () => {
    expect(formatDetailDateText(gregorian(1990, 3, 5))).toBe("1990年3月5日");
    expect(formatDetailDateText(gregorian(-221))).toBe("公元前221年");
    expect(
      formatDetailDateText({
        schemaVersion: 1,
        kind: "range",
        start: {
          calendar: "gregorian",
          precision: "year",
          parts: { year: 1900 },
        },
        end: {
          calendar: "gregorian",
          precision: "year",
          parts: { year: 1911 },
        },
      }),
    ).toBe("1900年–1911年");
    expect(
      formatDetailDateText({
        schemaVersion: 1,
        kind: "phrase",
        originalText: "约民国初年",
      }),
    ).toBe("约民国初年");
    expect(formatDetailDateText(null)).toBe("");

    expect(
      formatDetailPlaceText({
        kind: "structured",
        country: "中国",
        province: "浙江省",
        city: "杭州市",
        district: "西湖区",
      }),
    ).toBe("中国浙江省杭州市西湖区");
    expect(
      formatDetailPlaceText({ kind: "phrase", originalText: "祖籍山东" }),
    ).toBe("祖籍山东");
  });

  it("builds the lifecycle timeline in Web order with spouse labels and ages", () => {
    const facts = buildPersonTimelineFacts(person, {
      persons: [person, spousesPerson],
      relations,
      clanSurname: "张",
    });

    expect(facts.map((fact) => fact.id)).toEqual([
      "fact-birth",
      "fact-e-edu",
      "fact-e-marriage",
      "fact-death",
      "fact-e-burial",
    ]);

    const birth = facts[0];
    expect(birth.yearText).toBe("1990");
    expect(birth.dateText).toBe("1990年3月5日");
    expect(birth.placeText).toBe("浙江杭州");

    const education = facts[1];
    expect(education.yearText).toBe("2000");
    expect(education.ageLabel).toBe("10岁");
    expect(education.detailText).toBe("入县学");

    const marriage = facts[2];
    expect(marriage.title).toBe("结婚");
    expect(marriage.subLabel).toBe("王丽");
    expect(marriage.ageLabel).toBe("15岁");

    const death = facts[3];
    expect(death.yearText).toBe("2020");
    expect(death.ageLabel).toBe("30岁");

    const burial = facts[4];
    expect(burial.yearText).toBe("2021");
  });

  it("keeps living persons without a death fact and falls back to 未填写", () => {
    const living = {
      id: "p3",
      surname: "张",
      displayName: "张四",
      sex: "male",
      isLiving: true,
      events: [],
    };
    const facts = buildPersonTimelineFacts(living, { persons: [living] });
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({
      id: "fact-birth",
      yearText: "—",
      detailText: "未填写",
    });
  });

  it("lists read-only attributes including plain-text address with Web labels", () => {
    const detail = {
      ...person,
      attributes: [
        {
          id: "a1",
          kind: "phone",
          label: null,
          valuePlain: "138****0000",
        },
        {
          id: "a2",
          kind: "address",
          label: null,
          valuePlain: "福建莆田 某村 1 号",
        },
        {
          id: "a3",
          kind: "custom",
          label: "堂号",
          valuePlain: "百忍堂",
        },
      ],
    };

    expect(resolveAttributeLabel("phone", null)).toBe("手机");
    expect(resolveAttributeLabel("address", null)).toBe("地址");
    expect(resolveAttributeLabel("custom", " 堂号 ")).toBe("堂号");

    const { rows, totalCount } = buildPersonDetailAttributes(detail);
    expect(totalCount).toBe(3);
    expect(rows[0]).toMatchObject({
      id: "a1",
      kind: "phone",
      label: "手机",
      value: "138****0000",
    });
    expect(rows[1]).toMatchObject({
      id: "a2",
      kind: "address",
      label: "地址",
      value: "福建莆田 某村 1 号",
    });
    expect(rows[2]).toMatchObject({
      id: "a3",
      kind: "custom",
      label: "堂号",
      value: "百忍堂",
    });
  });

  it("returns an empty attribute section when nothing is present", () => {
    expect(buildPersonDetailAttributes(null)).toEqual({
      rows: [],
      totalCount: 0,
    });
    expect(buildPersonDetailAttributes({ id: "p4" })).toEqual({
      rows: [],
      totalCount: 0,
    });
  });
});

describe("miniprogram tree.wxml detail section order (ADR-0091 / ADR-0093)", () => {
  it("renders 重要资料 → 基本资料 → 事件 → 家庭成员 → 传记 → 照片 并支持亲属点击跳转与移除五服/全谱开关", () => {
    // 详情六分区已拆入 person-detail-sheet 组件，画布/工具栏仍在 tree 页面
    const pageWxml = readFileSync(
      path.resolve(
        import.meta.dirname,
        "../../apps/miniprogram/pages/lineage/tree.wxml",
      ),
      "utf8",
    );
    const detailWxml = readFileSync(
      path.resolve(
        import.meta.dirname,
        "../../apps/miniprogram/components/person-detail-sheet/index.wxml",
      ),
      "utf8",
    );
    const wxml = `${detailWxml}\n${pageWxml}`;
    const keyInfo = wxml.indexOf(
      '<text class="detail-card-title">重要资料</text>',
    );
    const basicInfo = wxml.indexOf(
      '<text class="detail-card-title">基本资料</text>',
    );
    const events = wxml.indexOf('<text class="detail-card-title">事件</text>');
    const family = wxml.indexOf(
      '<text class="detail-card-title">家庭成员</text>',
    );
    const bio = wxml.indexOf('<text class="detail-card-title">传记</text>');
    const photos = wxml.indexOf('<text class="detail-card-title">照片</text>');

    expect(keyInfo).toBeGreaterThan(-1);
    expect(basicInfo).toBeGreaterThan(keyInfo);
    expect(events).toBeGreaterThan(basicInfo);
    expect(family).toBeGreaterThan(events);
    expect(bio).toBeGreaterThan(family);
    expect(photos).toBeGreaterThan(bio);
    expect(wxml).toContain('bindtap="onTapFamilyMember"');
    expect(wxml).not.toContain('bindtap="onExpandAll"');
    expect(wxml).not.toContain('展开全谱');
    expect(wxml).not.toContain("onToggleViewScope");
    expect(wxml).toContain('<text>竖向</text>');
    expect(wxml).toContain('<text>横向</text>');

    const gParents = wxml.indexOf(
      '<text class="family-group-title">父母</text>',
    );
    const gSiblings = wxml.indexOf(
      '<text class="family-group-title">兄妹</text>',
    );
    const gSpouses = wxml.indexOf(
      '<text class="family-group-title">配偶</text>',
    );
    const gChildren = wxml.indexOf(
      '<text class="family-group-title">儿女</text>',
    );
    expect(gParents).toBeGreaterThan(-1);
    expect(gSiblings).toBeGreaterThan(gParents);
    expect(gSpouses).toBeGreaterThan(gSiblings);
    expect(gChildren).toBeGreaterThan(gSpouses);
    expect(wxml).toContain("detailFamilyCount");
    expect(wxml).not.toContain("family-thead");
    expect(wxml).not.toContain("bio-box");

    // ADR-0093 §6: 世次标尺 1:1 对齐 Web（无散落胶囊、无人数统计）+ 右下侧 4 颗独立竖排按钮
    expect(wxml).toContain("floating-gen-vlabel");
    expect(wxml).toContain("floating-gen-active-bar");
    expect(wxml).not.toContain("floating-gen-pill");
    expect(wxml).not.toContain("h-gen-count");
    expect(wxml).toContain("canvas-fab-stack");
    expect(wxml).toContain("canvas-fab-btn");

    // ADR-0093 §6: ① 重要资料 1:1 Web 5 项（姓名/性别/出生/状态·死亡/埋葬）+ 彻底移除底部按钮栏 + 全分区就地编辑
    expect(wxml).toContain("vitals-grid");
    expect(wxml).toContain('data-mode="name"');
    expect(wxml).toContain('data-mode="gender"');
    expect(wxml).toContain('data-mode="birth"');
    expect(wxml).toContain('data-mode="death"');
    expect(wxml).toContain('data-mode="burial"');
    expect(wxml).toContain('data-mode="basicInfo"');
    expect(wxml).toContain('data-mode="event"');
    expect(wxml).toContain('data-mode="biography"');
    expect(wxml).not.toContain("detail-inline-bind");
    expect(wxml).toContain("detail-invite-btn");
    expect(wxml).not.toContain("detail-actions-wrap");
    expect(wxml).not.toContain("onOpenEditModal");
    expect(wxml).not.toContain("onRecenterOnDetail");
    expect(wxml).not.toContain("生卒纪事");
  });
});
