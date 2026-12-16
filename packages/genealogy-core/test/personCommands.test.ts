import { describe, expect, it } from "vitest";
import {
  buildBiographySaveCommand,
  buildCreateProgenitorCommand,
  buildCreateRelativeCommand,
  buildEditPersonAggregateCommand,
  buildInlinePersonAggregateCommand,
  buildStructuredDateFromText,
  buildStructuredPlaceFromText,
  buildVitalGenderCommand,
  buildVitalNameCommand,
  extractYearFromDateText,
  parseOptionalYear,
} from "../src/personCommands";

describe("personCommands: normalization helpers", () => {
  it("parses optional years within [-5000, 9999] and rejects invalid inputs", () => {
    expect(parseOptionalYear("1920")).toBe(1920);
    expect(parseOptionalYear(" -5000 ")).toBe(-5000);
    expect(parseOptionalYear(9999)).toBe(9999);
    expect(parseOptionalYear("")).toBeNull();
    expect(parseOptionalYear("   ")).toBeNull();
    expect(parseOptionalYear(null)).toBeNull();
    expect(parseOptionalYear(undefined)).toBeNull();
    expect(parseOptionalYear("1920.5")).toBeNull();
    expect(parseOptionalYear("-5001")).toBeNull();
    expect(parseOptionalYear("10000")).toBeNull();
    expect(parseOptionalYear("清光绪")).toBeNull();
  });

  it("normalizes exact ISO-like dates and falls back to phrase for historical text", () => {
    expect(buildStructuredDateFromText("")).toBeNull();
    expect(buildStructuredDateFromText("   ")).toBeNull();
    expect(buildStructuredDateFromText("1988-05-12")).toEqual({
      schemaVersion: 1,
      kind: "date",
      qualifier: "exact",
      calendar: "gregorian",
      precision: "day",
      parts: { year: 1988, month: 5, day: 12 },
      originalText: "1988-05-12",
    });
    expect(buildStructuredDateFromText("1952/3")).toEqual({
      schemaVersion: 1,
      kind: "date",
      qualifier: "exact",
      calendar: "gregorian",
      precision: "month",
      parts: { year: 1952, month: 3 },
      originalText: "1952/3",
    });
    expect(buildStructuredDateFromText("1952")).toEqual({
      schemaVersion: 1,
      kind: "date",
      qualifier: "exact",
      calendar: "gregorian",
      precision: "year",
      parts: { year: 1952 },
      originalText: "1952",
    });
    expect(buildStructuredDateFromText("清光绪年间")).toEqual({
      schemaVersion: 1,
      kind: "phrase",
      originalText: "清光绪年间",
    });
  });

  it("extracts leading year from date text and builds structured place phrase", () => {
    expect(extractYearFromDateText("1988-05-12")).toBe(1988);
    expect(extractYearFromDateText("1920年三月")).toBe(1920);
    expect(extractYearFromDateText("清光绪年间")).toBeNull();
    expect(extractYearFromDateText("")).toBeNull();

    expect(buildStructuredPlaceFromText("  贵州桐梓  ")).toEqual({
      schemaVersion: 1,
      kind: "phrase",
      originalText: "贵州桐梓",
    });
    expect(buildStructuredPlaceFromText("   ")).toBeNull();
  });
});

describe("personCommands: vital name, gender, and biography commands", () => {
  it("validates empty name, creates primary formal name when absent, and writes surname on update", () => {
    const empty = buildVitalNameCommand({ names: [] }, { surname: " ", name: "" });
    expect(empty).toEqual({
      ok: false,
      code: "missing_display_name",
      message: "请填写姓氏或名字",
    });

    const created = buildVitalNameCommand(
      { names: [] },
      { surname: "苏", name: "轼", sex: "male" },
    );
    expect(created).toEqual({
      ok: true,
      payload: {
        person: { surname: "苏", sex: "male" },
        names: {
          create: [
            {
              kind: "formal",
              value: "苏轼",
              surname: "苏",
              isPrimary: true,
            },
          ],
        },
      },
    });

    const updated = buildVitalNameCommand(
      { names: [{ id: "pn-1", isPrimary: true, value: "苏轼" }] },
      { surname: "苏", name: "子瞻" },
    );
    expect(updated).toEqual({
      ok: true,
      payload: {
        person: { surname: "苏" },
        names: {
          update: [{ id: "pn-1", value: "苏子瞻", surname: "苏" }],
        },
      },
    });

    // isViewerSelf whitelist: never emits names.create when primary name is missing
    const viewerSelfMissing = buildVitalNameCommand(
      { names: [] },
      { surname: "苏", name: "轼" },
      { isViewerSelf: true },
    );
    expect(viewerSelfMissing).toEqual({
      ok: true,
      payload: {
        person: { surname: "苏" },
      },
    });
  });

  it("builds normalized gender command", () => {
    expect(buildVitalGenderCommand("female")).toEqual({
      ok: true,
      payload: { person: { sex: "female" } },
    });
    expect(buildVitalGenderCommand("invalid" as never)).toEqual({
      ok: true,
      payload: { person: { sex: "unknown" } },
    });
  });

  it("handles biography manual flag, auto-biography comparison, and no-op detection", () => {
    const autoText = "生于清嘉庆年间，配林氏。";

    // Unchanged -> no-op null payload
    expect(
      buildBiographySaveCommand(
        { biography: autoText, biographyManual: false },
        `  ${autoText}  `,
        { autoBiography: autoText },
      ),
    ).toEqual({ ok: true, payload: null });

    // Manual edit -> biographyManual: true
    expect(
      buildBiographySaveCommand(
        { biography: autoText, biographyManual: false },
        "耕读传家，享年八十。",
        { autoBiography: autoText },
      ),
    ).toEqual({
      ok: true,
      payload: {
        person: {
          biography: "耕读传家，享年八十。",
          biographyManual: true,
        },
      },
    });

    // Clear biography without autoBiography -> biography: null, biographyManual: false
    expect(
      buildBiographySaveCommand(
        { biography: "旧传记", biographyManual: true },
        "   ",
      ),
    ).toEqual({
      ok: true,
      payload: {
        person: {
          biography: null,
          biographyManual: false,
        },
      },
    });
  });
});


describe("personCommands: buildInlinePersonAggregateCommand", () => {
  const N1 = "11111111-1111-4111-8111-111111111111";
  const EV_B = "22222222-2222-4222-8222-222222222222";
  const EV_D = "33333333-3333-4333-8333-333333333333";
  const EV_BUR = "44444444-4444-4444-8444-444444444444";
  const ATTR_1 = "55555555-5555-4555-8555-555555555555";

  const deceased = {
    id: "p1",
    version: 3,
    displayName: "陈守仁",
    surname: "陈",
    sex: "male" as const,
    biography: "旧传记",
    biographyManual: true,
    names: [{ id: N1, kind: "formal", value: "陈守仁", isPrimary: true }],
    events: [
      { id: EV_B, type: "birth" },
      { id: EV_D, type: "death" },
      { id: EV_BUR, type: "burial" },
    ],
  };

  it("aligns name mode: writes surname on update, creates primary formal name when absent, and enforces viewerSelf whitelist", () => {
    const updated = buildInlinePersonAggregateCommand(deceased, "name", {
      displayName: "陈守义",
      surname: "陈",
      generationWord: "守",
      relationTitle: "长子",
    });
    expect(updated).toEqual({
      ok: true,
      payload: {
        version: 3,
        person: { surname: "陈", generationWord: "守", relationTitle: "长子" },
        names: { update: [{ id: N1, value: "陈守义", surname: "陈" }] },
      },
    });

    const missingPrimary = buildInlinePersonAggregateCommand(
      { id: "p2", version: 2, displayName: "无名", names: [] },
      "name",
      { displayName: "陈新民", surname: "陈" },
    );
    expect(missingPrimary).toEqual({
      ok: true,
      payload: {
        version: 2,
        person: { surname: "陈", generationWord: null, relationTitle: null },
        names: {
          create: [
            { kind: "formal", value: "陈新民", surname: "陈", isPrimary: true },
          ],
        },
      },
    });

    const viewerSelfMissing = buildInlinePersonAggregateCommand(
      { id: "p2", version: 2, displayName: "无名", names: [] },
      "name",
      { displayName: "陈新民", surname: "陈" },
      { isViewerSelf: true },
    );
    expect(viewerSelfMissing).toEqual({
      ok: true,
      payload: {
        version: 2,
        person: { surname: "陈", generationWord: null, relationTitle: null },
      },
    });

    const emptyName = buildInlinePersonAggregateCommand(deceased, "name", {
      displayName: "   ",
    });
    expect(emptyName).toEqual({
      ok: false,
      code: "missing_display_name",
      message: "请输入姓名",
    });
  });

  it("aligns biography mode with explicit biographyManual and no-op null payload", () => {
    const unchanged = buildInlinePersonAggregateCommand(
      deceased,
      "biography",
      { biography: " 旧传记 " },
    );
    expect(unchanged).toEqual({ ok: true, payload: null });

    const edited = buildInlinePersonAggregateCommand(deceased, "biography", {
      biography: "耕读传家",
    });
    expect(edited).toEqual({
      ok: true,
      payload: {
        version: 3,
        person: { biography: "耕读传家", biographyManual: true },
      },
    });

    const cleared = buildInlinePersonAggregateCommand(deceased, "biography", {
      biography: "",
    });
    expect(cleared).toEqual({
      ok: true,
      payload: {
        version: 3,
        person: { biography: null, biographyManual: false },
      },
    });
  });

  it("handles birth, death, burial, basicInfo, event, and unsupported mode without throwing", () => {
    expect(
      buildInlinePersonAggregateCommand(
        deceased,
        "birth",
        { dateText: "1988-05-12", placeText: "贵阳" },
        { isViewerSelf: true },
      ),
    ).toEqual({
      ok: true,
      payload: { version: 3, person: { birthYear: 1988 } },
    });

    expect(
      buildInlinePersonAggregateCommand(deceased, "death", { isLiving: true }),
    ).toEqual({
      ok: true,
      payload: {
        version: 3,
        person: { isLiving: true, deathYear: null },
        events: { deleteIds: [EV_D, EV_BUR] },
      },
    });

    expect(
      buildInlinePersonAggregateCommand(deceased, "burial", {
        dateText: "",
        placeText: "",
        descText: "",
      }),
    ).toEqual({
      ok: false,
      code: "missing_event_content",
      message: "请填写埋葬时间、地点或说明",
    });

    expect(
      buildInlinePersonAggregateCommand(
        deceased,
        "basicInfo",
        { group: "attribute", rawId: ATTR_1 },
        { isDelete: true },
      ),
    ).toEqual({
      ok: true,
      payload: { version: 3, attributes: { deleteIds: [ATTR_1] } },
    });

    expect(
      buildInlinePersonAggregateCommand(deceased, "basicInfo", {
        group: "attribute",
        code: "custom",
        value: "进士",
        customLabel: "",
      }),
    ).toEqual({
      ok: false,
      code: "missing_custom_label",
      message: "请填写自定义资料名称",
    });

    expect(
      buildInlinePersonAggregateCommand(deceased, "event", {
        eventType: "career",
        dateText: "",
        placeText: "",
        descText: "",
      }),
    ).toEqual({
      ok: false,
      code: "missing_event_content",
      message: "请至少填写时间、地点或事件描述之一",
    });

    expect(
      buildInlinePersonAggregateCommand(deceased, "unknown_mode" as never, {}),
    ).toEqual({
      ok: false,
      code: "unsupported_edit_mode",
      message: "不支持的编辑模式",
    });
  });
});


describe("personCommands: edit aggregate, createRelative, and createProgenitor", () => {
  it("builds full edit person aggregate command with surname, primary name creation, and biographyManual", () => {
    const updated = buildEditPersonAggregateCommand(
      {
        id: "p3",
        version: 4,
        displayName: "张翠山",
        sex: "male",
        names: [{ id: "n1", isPrimary: true, value: "张翠山" }],
      },
      {
        displayName: "张五侠",
        surname: "张",
        sex: "male",
        isLiving: false,
        birthYear: "1396",
        deathYear: "1430",
        generationWord: "翠",
        relationTitle: "五弟子",
        biography: "武当七侠之一。",
      },
    );
    expect(updated).toEqual({
      ok: true,
      payload: {
        version: 4,
        person: {
          sex: "male",
          surname: "张",
          birthYear: 1396,
          deathYear: 1430,
          isLiving: false,
          generationWord: "翠",
          relationTitle: "五弟子",
          biography: "武当七侠之一。",
          biographyManual: true,
        },
        names: { update: [{ id: "n1", value: "张五侠", surname: "张" }] },
      },
    });

    // Missing primary name auto-creates formal primary name unless viewerSelf
    const createdPrimary = buildEditPersonAggregateCommand(
      { id: "p4", version: 1, displayName: "无名", names: [] },
      { displayName: "李四", surname: "李", isLiving: true, biography: "" },
    );
    expect(createdPrimary).toEqual({
      ok: true,
      payload: {
        version: 1,
        person: {
          sex: "unknown",
          surname: "李",
          birthYear: null,
          deathYear: null,
          isLiving: true,
          generationWord: null,
          relationTitle: null,
          biography: null,
          biographyManual: false,
        },
        names: {
          create: [
            { kind: "formal", value: "李四", surname: "李", isPrimary: true },
          ],
        },
      },
    });

    const viewerSelfMissing = buildEditPersonAggregateCommand(
      { id: "p4", version: 1, displayName: "无名", names: [] },
      { displayName: "李四", surname: "李", isLiving: true },
      { isViewerSelf: true },
    );
    expect(viewerSelfMissing.ok).toBe(true);
    if (viewerSelfMissing.ok) {
      expect(viewerSelfMissing.payload.names).toBeUndefined();
    }

    expect(
      buildEditPersonAggregateCommand({ id: "p4", version: 1 }, { displayName: " " }),
    ).toEqual({
      ok: false,
      code: "missing_display_name",
      message: "请输入姓名",
    });
  });

  it("builds createRelative command for 5 basic roles and 13-term optional kind/toRoleLabel without throwing", () => {
    const father = buildCreateRelativeCommand({
      anchorPersonId: "p3",
      role: "father",
      form: { displayName: "张三丰", surname: "张", birthYear: "1373" },
      lineageId: "lin_1",
    });
    expect(father).toEqual({
      ok: true,
      payload: {
        anchorPersonId: "p3",
        person: {
          lineageId: "lin_1",
          displayName: "张三丰",
          sex: "male",
          isLiving: true,
          surname: "张",
          birthYear: 1373,
        },
        relations: [{ direction: "new_to_other", kind: "biological_parent" }],
      },
    });

    // 13-term compatibility: custom kind + toRoleLabel (e.g. 过继 / 养子)
    const ritualHeir = buildCreateRelativeCommand({
      anchorPersonId: "p3",
      role: "son",
      kind: "ritual_heir",
      toRoleLabel: "嗣子",
      form: { displayName: "张继宗", surname: "张" },
    });
    expect(ritualHeir).toEqual({
      ok: true,
      payload: {
        anchorPersonId: "p3",
        person: {
          displayName: "张继宗",
          sex: "male",
          isLiving: true,
          surname: "张",
        },
        relations: [
          {
            direction: "other_to_new",
            kind: "ritual_heir",
            toRoleLabel: "嗣子",
          },
        ],
      },
    });

    expect(
      buildCreateRelativeCommand({
        anchorPersonId: "",
        role: "son",
        form: { displayName: "张无忌" },
      }),
    ).toEqual({
      ok: false,
      code: "missing_anchor_person_id",
      message: "缺少关联人物",
    });

    expect(
      buildCreateRelativeCommand({
        anchorPersonId: "p3",
        role: "cousin" as never,
        form: { displayName: "张无忌" },
      }),
    ).toEqual({
      ok: false,
      code: "unsupported_relation_role",
      message: "不支持的亲属关系：cousin",
    });
  });

  it("builds createProgenitor command with year range validation and non-throwing errors", () => {
    const ok = buildCreateProgenitorCommand({
      lineageId: "lin-1",
      form: {
        displayName: "张始祖",
        isLiving: false,
        birthYear: "1300",
        deathYear: "1380",
        relationTitle: "始祖",
      },
    });
    expect(ok).toEqual({
      ok: true,
      payload: {
        lineageId: "lin-1",
        displayName: "张始祖",
        sex: "male",
        isLiving: false,
        birthYear: 1300,
        deathYear: 1380,
        relationTitle: "始祖",
      },
    });

    expect(
      buildCreateProgenitorCommand({ lineageId: "lin-1", form: { displayName: "" } }),
    ).toEqual({
      ok: false,
      code: "missing_display_name",
      message: "请输入姓名",
    });
  });
});

describe("personCommands: review-hardened edge cases", () => {
  it("unifies [-5000, 9999] year bounds across extractYearFromDateText and buildStructuredDateFromText", () => {
    expect(extractYearFromDateText("-4500-01-01")).toBe(-4500);
    expect(extractYearFromDateText("3000")).toBe(3000);
    expect(extractYearFromDateText("-5001")).toBeNull();
    expect(buildStructuredDateFromText("-4500-01-01")).toEqual({
      schemaVersion: 1,
      kind: "date",
      qualifier: "exact",
      calendar: "gregorian",
      precision: "day",
      parts: { year: -4500, month: 1, day: 1 },
      originalText: "-4500-01-01",
    });
    expect(buildStructuredDateFromText("-5001")).toEqual({
      schemaVersion: 1,
      kind: "phrase",
      originalText: "-5001",
    });
  });

  it("enforces isViewerSelf whitelist across death, burial, basicInfo, and event modes", () => {
    const person = {
      id: "p1",
      version: 2,
      displayName: "陈守仁",
      events: [{ id: "ev-d", type: "death" }],
    };

    // death with isViewerSelf -> scalar only, no events mutation
    expect(
      buildInlinePersonAggregateCommand(
        person,
        "death",
        { isLiving: false, dateText: "2020-01-01", placeText: "贵阳" },
        { isViewerSelf: true },
      ),
    ).toEqual({
      ok: true,
      payload: { version: 2, person: { isLiving: false, deathYear: 2020 } },
    });

    for (const mode of ["burial", "basicInfo", "event"] as const) {
      expect(
        buildInlinePersonAggregateCommand(
          person,
          mode,
          { placeText: "毛台山", value: "测试", descText: "测试" },
          { isViewerSelf: true },
        ),
      ).toEqual({
        ok: false,
        code: "viewer_self_restricted",
        message: "仅支持编辑本人基础资料",
      });
    }
  });
});
