import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const MINI_ROOT = resolve(import.meta.dirname, "../../apps/miniprogram");
const SESSION_PATH = resolve(MINI_ROOT, "lib/session.js");

type PageInstance = {
  data: Record<string, unknown>;
  setData: (patch: Record<string, unknown>) => void;
  [key: string]: unknown;
};

function loadDefinition(
  kind: "Page" | "Component",
  relativePath: string,
): Record<string, unknown> {
  const globalRef = globalThis as Record<string, unknown>;
  const previous = globalRef[kind];
  let captured: Record<string, unknown> | null = null;
  globalRef[kind] = (definition: Record<string, unknown>) => {
    captured = definition;
  };
  try {
    const absolute = resolve(MINI_ROOT, relativePath);
    delete require.cache[require.resolve(absolute)];
    require(absolute);
  } finally {
    if (previous === undefined) {
      delete globalRef[kind];
    } else {
      globalRef[kind] = previous;
    }
  }
  if (!captured) {
    throw new Error(`${kind} did not register: ${relativePath}`);
  }
  return captured;
}

function createPageInstance(
  definition: Record<string, unknown>,
  dataPatch: Record<string, unknown> = {},
): PageInstance {
  const instance: PageInstance = {
    data: {
      ...(JSON.parse(JSON.stringify(definition.data)) as Record<
        string,
        unknown
      >),
      ...dataPatch,
    },
    setData(patch: Record<string, unknown>) {
      for (const [key, value] of Object.entries(patch)) {
        if (!key.includes(".")) {
          this.data[key] = value;
          continue;
        }
        const parts = key.split(".");
        let target = this.data;
        for (let i = 0; i < parts.length - 1; i += 1) {
          const part = parts[i];
          const next = target[part];
          if (next === undefined || next === null) {
            target[part] = {};
          }
          target = target[part] as Record<string, unknown>;
        }
        target[parts[parts.length - 1]] = value;
      }
    },
  };
  for (const [key, value] of Object.entries(definition)) {
    if (typeof value === "function") {
      instance[key] = (value as (...args: unknown[]) => unknown).bind(
        instance,
      ) as unknown;
    }
  }
  return instance;
}

function createComponentInstance(
  definition: Record<string, unknown>,
  props: Record<string, unknown>,
): PageInstance & { triggerEvent: ReturnType<typeof vi.fn> } {
  const properties = (definition.properties || {}) as Record<
    string,
    { value?: unknown }
  >;
  const propDefaults: Record<string, unknown> = {};
  for (const [key, meta] of Object.entries(properties)) {
    propDefaults[key] = meta && "value" in meta ? meta.value : undefined;
  }
  const instance = {
    data: {
      ...(JSON.parse(JSON.stringify(definition.data)) as Record<
        string,
        unknown
      >),
      ...propDefaults,
      ...props,
    },
    setData(patch: Record<string, unknown>) {
      Object.assign(this.data, patch);
    },
    triggerEvent: vi.fn(),
  } as PageInstance & { triggerEvent: ReturnType<typeof vi.fn> };
  const methods = (definition.methods || {}) as Record<
    string,
    (...args: unknown[]) => unknown
  >;
  for (const [key, fn] of Object.entries(methods)) {
    instance[key] = fn.bind(instance) as unknown;
  }
  return instance;
}

const accountProfile = require(
  resolve(MINI_ROOT, "lib/account-profile.js"),
) as {
  ACCOUNT_PROFILE_SEX_OPTIONS: Array<{ key: string; label: string }>;
  ACCOUNT_PRIVACY_OPTIONS: Array<{ value: string; label: string }>;
  normalizeProfileSex: (sex: unknown) => string;
  normalizePrivacyLevel: (level: unknown) => string;
  validateAccountProfile: (profile: Record<string, unknown>) => {
    name: string;
    sex: string;
    birthDate: string;
  };
  buildAccountProfilePayload: (profile: Record<string, unknown>) => {
    name: string;
    profile: Record<string, unknown>;
  };
};

const dateGrid = require(resolve(MINI_ROOT, "lib/date-grid.js")) as {
  daysInMonth: (year: number, month: number) => number;
  parseIsoDate: (
    value: string,
  ) => { year: number; month: number; day: number } | null;
  formatIsoDate: (year: number, month: number, day: number) => string;
  clampParts: (
    year: number,
    month: number,
    day: number,
  ) => { year: number; month: number; day: number };
  buildYearGrid: (params: {
    minYear: number;
    maxYear: number;
    selectedYear: number;
  }) => Array<{ value: number; label: string; selected: boolean }>;
  buildMonthGrid: (
    selectedMonth: number,
  ) => Array<{ value: number; label: string; selected: boolean }>;
  buildDayGrid: (
    year: number,
    month: number,
    selectedDay: number,
  ) => Array<{ value: number; label: string; selected: boolean }>;
};

const sessionModule = require(SESSION_PATH) as Record<string, unknown>;
const sessionOriginals: Record<string, unknown> = {
  authedGet: sessionModule.authedGet,
  authedMutate: sessionModule.authedMutate,
  clearGetCache: sessionModule.clearGetCache,
  getStoredSession: sessionModule.getStoredSession,
  saveSession: sessionModule.saveSession,
};

afterEach(() => {
  Object.assign(sessionModule, sessionOriginals);
  delete (globalThis as Record<string, unknown>).wx;
});

function setupProfilePage(
  options: {
    authedGet?: ReturnType<typeof vi.fn>;
    authedMutate?: ReturnType<typeof vi.fn>;
    wxExtra?: Record<string, unknown>;
  } = {},
): {
  page: PageInstance;
  wx: Record<string, ReturnType<typeof vi.fn>>;
} {
  const wx: Record<string, ReturnType<typeof vi.fn>> = {
    showToast: vi.fn(),
    pageScrollTo: vi.fn(),
    openPrivacyContract: vi.fn(),
    ...(options.wxExtra as Record<string, ReturnType<typeof vi.fn>>),
  };
  (globalThis as Record<string, unknown>).wx = wx;
  Object.assign(sessionModule, {
    authedGet: options.authedGet || vi.fn(),
    authedMutate: options.authedMutate || vi.fn(),
    clearGetCache: vi.fn(),
    getStoredSession: vi.fn(() => null),
    saveSession: vi.fn(),
  });
  const definition = loadDefinition("Page", "pages/me/profile.js");
  return { page: createPageInstance(definition), wx };
}

describe("账号个人资料表单规则（ADR-0153）", () => {
  it("性别界面仅暴露 男/女 两项，枚举键仍为 male/female", () => {
    expect(accountProfile.ACCOUNT_PROFILE_SEX_OPTIONS).toEqual([
      { key: "male", label: "男" },
      { key: "female", label: "女" },
    ]);
  });

  it("隐私可见范围三档为 公开/部分/本人", () => {
    expect(accountProfile.ACCOUNT_PRIVACY_OPTIONS).toEqual([
      { value: "public", label: "公开" },
      { value: "partial", label: "部分" },
      { value: "private", label: "本人" },
    ]);
  });

  it("历史 unknown 与空值均归一为未选择，保存校验要求重选 男/女", () => {
    expect(accountProfile.normalizeProfileSex("unknown")).toBe("");
    expect(accountProfile.normalizeProfileSex("")).toBe("");
    expect(accountProfile.normalizeProfileSex("male")).toBe("male");
    expect(accountProfile.normalizeProfileSex("female")).toBe("female");

    const errors = accountProfile.validateAccountProfile({
      name: "陈大明",
      sex: "unknown",
      birthDate: "1990-05-12",
    });
    expect(errors).toEqual({ name: "", sex: "请选择性别", birthDate: "" });

    expect(
      accountProfile.validateAccountProfile({
        name: "陈大明",
        sex: "male",
        birthDate: "1990-05-12",
      }),
    ).toEqual({ name: "", sex: "", birthDate: "" });
  });

  it("构建提交载荷时裁剪空白并保留可选字段空值为 null", () => {
    const payload = accountProfile.buildAccountProfilePayload({
      name: "  陈大明 ",
      sex: "female",
      birthDate: "1990-05-12",
      birthPlace: "  贵州桐梓 ",
      alias: "   ",
      education: "本科",
      occupation: "工程师",
      phone: "",
      email: "chen@example.com",
      currentResidence: "贵阳",
      biography: "",
    });
    expect(payload).toEqual({
      name: "陈大明",
      profile: {
        sex: "female",
        birthDate: "1990-05-12",
        birthPlace: "贵州桐梓",
        alias: null,
        education: "本科",
        occupation: "工程师",
        phone: null,
        email: "chen@example.com",
        currentResidence: "贵阳",
        biography: null,
      },
    });
  });

  it("隐私等级非法值回落 public", () => {
    expect(accountProfile.normalizePrivacyLevel("private")).toBe("private");
    expect(accountProfile.normalizePrivacyLevel("partial")).toBe("partial");
    expect(accountProfile.normalizePrivacyLevel("weird")).toBe("public");
    expect(accountProfile.normalizePrivacyLevel(undefined)).toBe("public");
  });
});

describe("纯公历网格日期工具（ADR-0153）", () => {
  it("解析与格式化 YYYY-MM-DD，拒绝非法日期", () => {
    expect(dateGrid.parseIsoDate("1990-05-12")).toEqual({
      year: 1990,
      month: 5,
      day: 12,
    });
    expect(dateGrid.parseIsoDate("2023-02-29")).toBeNull();
    expect(dateGrid.parseIsoDate("")).toBeNull();
    expect(dateGrid.formatIsoDate(2000, 2, 5)).toBe("2000-02-05");
  });

  it("闰年与月份天数计算正确", () => {
    expect(dateGrid.daysInMonth(2024, 2)).toBe(29);
    expect(dateGrid.daysInMonth(2023, 2)).toBe(28);
    expect(dateGrid.daysInMonth(2023, 4)).toBe(30);
    expect(dateGrid.daysInMonth(2023, 12)).toBe(31);
    expect(dateGrid.clampParts(2023, 2, 31)).toEqual({
      year: 2023,
      month: 2,
      day: 28,
    });
  });

  it("生成年/月/日网格并标记当前选中项", () => {
    const years = dateGrid.buildYearGrid({
      minYear: 1900,
      maxYear: 2026,
      selectedYear: 2000,
    });
    expect(years[0]).toEqual({ value: 2026, label: "2026", selected: false });
    expect(years[years.length - 1]?.value).toBe(1900);
    expect(years.some((item) => item.value === 2000 && item.selected)).toBe(
      true,
    );

    const months = dateGrid.buildMonthGrid(5);
    expect(months).toHaveLength(12);
    expect(months[4]).toEqual({ value: 5, label: "5月", selected: true });

    const days = dateGrid.buildDayGrid(2024, 2, 10);
    expect(days).toHaveLength(29);
    expect(days[9]).toEqual({ value: 10, label: "10日", selected: true });
  });
});

describe("date-grid-picker 组件（纯公历 年→月→日 网格）", () => {
  it("按 value 回填并逐级选择，选完日抛出 confirm 的 YYYY-MM-DD", () => {
    const definition = loadDefinition(
      "Component",
      "components/date-grid-picker/index.js",
    );
    const props = definition.properties as Record<
      string,
      { observer?: (this: unknown, value: boolean) => void }
    >;
    const comp = createComponentInstance(definition, {
      visible: true,
      value: "1990-05-12",
      title: "出生日期",
      minYear: 1900,
      maxYear: 0,
    });
    props.visible.observer?.call(comp, true);

    expect(comp.data.step).toBe("year");
    expect(comp.data.year).toBe(1990);
    expect(comp.data.month).toBe(5);
    expect(comp.data.day).toBe(12);
    const years = comp.data.yearGrid as Array<{ value: number }>;
    expect(years[0]?.value).toBe(new Date().getFullYear());

    (
      comp.onSelectYear as (e: {
        currentTarget: { dataset: { value: string } };
      }) => void
    )({ currentTarget: { dataset: { value: "2000" } } });
    expect(comp.data.step).toBe("month");
    expect(comp.data.year).toBe(2000);

    (
      comp.onSelectMonth as (e: {
        currentTarget: { dataset: { value: string } };
      }) => void
    )({ currentTarget: { dataset: { value: "2" } } });
    expect(comp.data.step).toBe("day");
    expect((comp.data.dayGrid as unknown[]).length).toBe(29);

    (
      comp.onSelectDay as (e: {
        currentTarget: { dataset: { value: string } };
      }) => void
    )({ currentTarget: { dataset: { value: "15" } } });
    expect(comp.triggerEvent).toHaveBeenCalledWith("confirm", {
      value: "2000-02-15",
    });
  });

  it("切换年份时把 2 月 29 日钳制到 28 日，遮罩/取消抛 cancel", () => {
    const definition = loadDefinition(
      "Component",
      "components/date-grid-picker/index.js",
    );
    const props = definition.properties as Record<
      string,
      { observer?: (this: unknown, value: boolean) => void }
    >;
    const comp = createComponentInstance(definition, {
      visible: true,
      value: "2024-02-29",
      minYear: 1900,
      maxYear: 0,
    });
    props.visible.observer?.call(comp, true);
    (
      comp.onSelectYear as (e: {
        currentTarget: { dataset: { value: string } };
      }) => void
    )({ currentTarget: { dataset: { value: "2001" } } });
    expect(comp.data.month).toBe(2);
    expect(comp.data.day).toBe(28);

    (comp.onMaskTap as () => void)();
    expect(comp.triggerEvent).toHaveBeenCalledWith("cancel");
  });
});

describe("个人资料页整合隐私与统一保存（ADR-0153）", () => {
  it("打开个人资料加载资料与隐私可见范围；unknown 性别显示未选择", async () => {
    const authedGet = vi.fn().mockResolvedValue({
      name: "陈大明",
      profile: { sex: "unknown", birthDate: "1990-05-12" },
      profilePrivacy: "private",
    });
    const { page } = setupProfilePage({ authedGet });
    await (page.loadProfile as () => Promise<void>)();

    expect(page.data.loading).toBe(false);
    expect((page.data.profile as Record<string, unknown>).sex).toBe("");
    expect(page.data.sexLabel).toBe("");
    expect(page.data.selectedPrivacy).toBe("private");
    expect(page.data.savedPrivacy).toBe("private");
  });

  it("选择可见范围只更新本地待保存值，不单独发请求", () => {
    const authedMutate = vi.fn();
    const { page } = setupProfilePage({ authedMutate });
    (
      page.onSelectPrivacy as (e: {
        currentTarget: { dataset: { value: string } };
      }) => void
    )({ currentTarget: { dataset: { value: "partial" } } });

    expect(page.data.selectedPrivacy).toBe("partial");
    expect(page.data.savedPrivacy).toBe("public");
    expect(authedMutate).not.toHaveBeenCalled();

    (
      page.onSelectPrivacy as (e: {
        currentTarget: { dataset: { value: string } };
      }) => void
    )({ currentTarget: { dataset: { value: "bogus" } } });
    expect(page.data.selectedPrivacy).toBe("partial");
  });

  it("统一保存：先 PATCH /account，再在可见范围变更时 PATCH /account/privacy", async () => {
    const authedMutate = vi
      .fn()
      .mockResolvedValueOnce({
        name: "陈大明",
        profile: { sex: "male", birthDate: "1990-05-12" },
      })
      .mockResolvedValueOnce({});
    const { page, wx } = setupProfilePage({ authedMutate });
    page.data.profile = {
      ...(page.data.profile as Record<string, unknown>),
      name: "陈大明",
      sex: "male",
      birthDate: "1990-05-12",
    };
    page.data.selectedPrivacy = "partial";
    page.data.savedPrivacy = "public";

    await (page.onSave as () => Promise<void>)();

    expect(authedMutate).toHaveBeenCalledTimes(2);
    expect(authedMutate).toHaveBeenNthCalledWith(
      1,
      "PATCH",
      "/api/v1/account",
      expect.objectContaining({
        name: "陈大明",
        profile: expect.objectContaining({
          sex: "male",
          birthDate: "1990-05-12",
        }),
      }),
    );
    expect(authedMutate).toHaveBeenNthCalledWith(
      2,
      "PATCH",
      "/api/v1/account/privacy",
      { profilePrivacy: "partial" },
    );
    expect(page.data.savedPrivacy).toBe("partial");
    expect(page.data.selectedPrivacy).toBe("partial");
    expect(wx.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "已保存个人资料" }),
    );
  });

  it("可见范围未变时不调用隐私接口；必填校验不通过时不发请求", async () => {
    const authedMutate = vi.fn().mockResolvedValue({
      name: "陈大明",
      profile: { sex: "female", birthDate: "1992-03-04" },
    });
    const { page } = setupProfilePage({ authedMutate });
    page.data.profile = {
      ...(page.data.profile as Record<string, unknown>),
      name: "陈大明",
      sex: "female",
      birthDate: "1992-03-04",
    };
    page.data.selectedPrivacy = "public";
    page.data.savedPrivacy = "public";

    await (page.onSave as () => Promise<void>)();
    expect(authedMutate).toHaveBeenCalledTimes(1);

    const second = setupProfilePage({ authedMutate: vi.fn() });
    await (second.page.onSave as () => Promise<void>)();
    expect(second.page.data.errors).toEqual({
      name: "请输入姓名",
      sex: "请选择性别",
      birthDate: "请选择出生日期",
    });
    expect(second.wx.pageScrollTo).toHaveBeenCalledWith(
      expect.objectContaining({ selector: "#field-name" }),
    );
    expect(second.page.data.saving).toBe(false);
  });

  it("隐私接口失败时保留错误反馈，不推进已保存值", async () => {
    const authedMutate = vi
      .fn()
      .mockResolvedValueOnce({
        name: "陈大明",
        profile: { sex: "male", birthDate: "1990-05-12" },
      })
      .mockRejectedValueOnce(new Error("隐私保存失败"));
    const { page } = setupProfilePage({ authedMutate });
    page.data.profile = {
      ...(page.data.profile as Record<string, unknown>),
      name: "陈大明",
      sex: "male",
      birthDate: "1990-05-12",
    };
    page.data.selectedPrivacy = "private";
    page.data.savedPrivacy = "public";

    await (page.onSave as () => Promise<void>)();
    expect(page.data.formError).toBe("隐私保存失败");
    expect(page.data.savedPrivacy).toBe("public");
    expect(page.data.saving).toBe(false);
  });

  it("出生日期改用网格选择器状态：打开、确认写入 YYYY-MM-DD、取消关闭", () => {
    const { page } = setupProfilePage();
    (page.onOpenBirthDatePicker as () => void)();
    expect(page.data.birthDatePickerVisible).toBe(true);

    (page.onBirthDateConfirm as (e: { detail: { value: string } }) => void)({
      detail: { value: "2000-02-15" },
    });
    expect((page.data.profile as Record<string, unknown>).birthDate).toBe(
      "2000-02-15",
    );
    expect(page.data.birthDatePickerVisible).toBe(false);

    (page.onOpenBirthDatePicker as () => void)();
    (page.onBirthDateCancel as () => void)();
    expect(page.data.birthDatePickerVisible).toBe(false);
  });

  it("点「隐私政策」调用 wx.openPrivacyContract，失败或不可用时提示打开失败", () => {
    const openPrivacyContract = vi.fn((opts: { fail?: () => void }) =>
      opts.fail?.(),
    );
    const { page, wx } = setupProfilePage({
      wxExtra: { openPrivacyContract },
    });
    (page.onOpenPrivacyPolicy as () => void)();
    expect(openPrivacyContract).toHaveBeenCalledTimes(1);
    expect(wx.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "打开失败" }),
    );

    const fallback = setupProfilePage({
      wxExtra: { openPrivacyContract: undefined },
    });
    (fallback.page.onOpenPrivacyPolicy as () => void)();
    expect(fallback.wx.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "打开失败" }),
    );
  });
});

describe("信息架构与文案收口（ADR-0153）", () => {
  it("移除独立隐私页与「我的」页旧入口行，个人分组仅剩日历/订阅", () => {
    const appJson = JSON.parse(
      readFileSync(resolve(MINI_ROOT, "app.json"), "utf8"),
    ) as { pages: string[] };
    expect(appJson.pages).not.toContain("pages/me/privacy");
    for (const ext of ["js", "json", "wxml", "wxss"]) {
      expect(existsSync(resolve(MINI_ROOT, `pages/me/privacy.${ext}`))).toBe(
        false,
      );
    }

    const indexWxml = readFileSync(
      resolve(MINI_ROOT, "pages/me/index.wxml"),
      "utf8",
    );
    expect(indexWxml).not.toContain(">个人资料<");
    expect(indexWxml).not.toContain(">隐私设置<");
    expect(indexWxml).not.toContain("onGoToPrivacy");
    expect(indexWxml).toContain("我的日历");
    expect(indexWxml).toContain("微信消息订阅");

    const indexJs = readFileSync(
      resolve(MINI_ROOT, "pages/me/index.js"),
      "utf8",
    );
    expect(indexJs).not.toContain("onGoToPrivacy");
    expect(indexJs).not.toContain("pages/me/privacy");
  });

  it("个人资料页段落为 基本/其他/传记/隐私，底部隐私段落含可见范围与隐私政策", () => {
    const wxml = readFileSync(
      resolve(MINI_ROOT, "pages/me/profile.wxml"),
      "utf8",
    );
    expect(wxml).toContain(">基本<");
    expect(wxml).toContain(">其他<");
    expect(wxml).toContain(">传记<");
    expect(wxml).toContain(">隐私<");
    expect(wxml).toContain("资料可见范围");
    expect(wxml).toContain("隐私政策");
    expect(wxml).toContain("<date-grid-picker");
    expect(wxml).not.toContain("重要资料");
    expect(wxml).not.toContain("基本资料");
    expect(wxml).not.toContain('mode="date"');
  });

  it("邀请页同步段落名 基本/其他 与性别选项 男/女", () => {
    const acceptWxml = readFileSync(
      resolve(MINI_ROOT, "pages/invite/accept.wxml"),
      "utf8",
    );
    expect(acceptWxml).toContain(">基本<");
    expect(acceptWxml).toContain(">其他<");
    expect(acceptWxml).not.toContain("重要资料");
    expect(acceptWxml).not.toContain("基本资料");

    const acceptJs = readFileSync(
      resolve(MINI_ROOT, "pages/invite/accept.js"),
      "utf8",
    );
    expect(acceptJs).toContain('{ key: "male", label: "男" }');
    expect(acceptJs).toContain('{ key: "female", label: "女" }');
    expect(acceptJs).not.toContain("男性");
    expect(acceptJs).not.toContain("女性");
  });
});
