import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";
import { UpdatePersonAggregateSchema } from "../../packages/shared/src/schemas.ts";

const require = createRequire(import.meta.url);
const {
  canLocateSelfInLineage,
  canEditPerson,
  canAddRelative,
  buildDetailVitals,
  createMiniProgramLineageSession,
} = require("../../apps/miniprogram/lib/lineage-session.js");
const {
  buildInlinePersonAggregateCommand,
  buildEditPersonAggregateCommand,
  buildCreateRelativeCommand,
  buildCreateProgenitorCommand,
} = require("../../apps/miniprogram/lib/generated/genealogy-core/index.js");

function createFakeClock(startMs = 1_700_000_000_000) {
  let nowMs = startMs;
  let nextId = 1;
  const timeouts = new Map<number, { fn: () => void; at: number }>();
  const intervals = new Map<
    number,
    { fn: () => void; every: number; nextAt: number }
  >();

  return {
    clock: {
      now: () => nowMs,
      setTimeout: (fn: () => void, ms: number) => {
        const id = nextId++;
        timeouts.set(id, { fn, at: nowMs + ms });
        return id;
      },
      clearTimeout: (id: number) => {
        timeouts.delete(id);
      },
      setInterval: (fn: () => void, ms: number) => {
        const id = nextId++;
        intervals.set(id, { fn, every: ms, nextAt: nowMs + ms });
        return id;
      },
      clearInterval: (id: number) => {
        intervals.delete(id);
      },
    },
    advance(ms: number) {
      const target = nowMs + ms;
      while (true) {
        let soonestTime = target + 1;
        let kind: "timeout" | "interval" | null = null;
        let soonestId = -1;

        for (const [id, t] of timeouts.entries()) {
          if (t.at <= target && t.at < soonestTime) {
            soonestTime = t.at;
            kind = "timeout";
            soonestId = id;
          }
        }
        for (const [id, iv] of intervals.entries()) {
          if (iv.nextAt <= target && iv.nextAt < soonestTime) {
            soonestTime = iv.nextAt;
            kind = "interval";
            soonestId = id;
          }
        }
        if (!kind) break;
        nowMs = soonestTime;
        if (kind === "timeout") {
          const item = timeouts.get(soonestId);
          timeouts.delete(soonestId);
          item?.fn();
        } else {
          const item = intervals.get(soonestId);
          if (item) {
            item.nextAt = nowMs + item.every;
            item.fn();
          }
        }
      }
      nowMs = target;
    },
  };
}

const sampleSubgraph = {
  rootPersonId: "p1",
  hasMoreAncestors: false,
  hasMoreDescendants: false,
  generations: { p1: 1, p2: 2, p3: 2 },
  persons: [
    {
      id: "p1",
      lineageId: "lin-1",
      displayName: "张三丰",
      surname: "张",
      sex: "male",
      birthYear: 1373,
      deathYear: 1458,
      isLiving: false,
    },
    {
      id: "p2",
      lineageId: "lin-1",
      displayName: "张翠山",
      surname: "张",
      sex: "male",
      birthYear: 1400,
      isLiving: true,
    },
    {
      id: "p3",
      lineageId: "lin-1",
      displayName: "殷素素",
      surname: "殷",
      sex: "female",
      birthYear: 1402,
      isLiving: true,
    },
  ],
  relations: [
    {
      id: "r1",
      fromPersonId: "p1",
      toPersonId: "p2",
      kind: "biological_parent",
      isPrimary: true,
      sortOrder: 1,
    },
    {
      id: "r2",
      fromPersonId: "p2",
      toPersonId: "p3",
      kind: "spouse",
      sortOrder: 1,
    },
  ],
};

function createHarness(
  overrides: {
    authenticated?: boolean;
    myRole?: string;
    boundPerson?: Record<string, unknown> | null;
    getHandler?: (
      path: string,
      query?: Record<string, unknown>,
    ) => Promise<unknown>;
    mutateHandler?: (
      method: string,
      path: string,
      body?: Record<string, unknown>,
    ) => Promise<unknown>;
    isFresh?: (path: string, query?: Record<string, unknown>) => boolean;
  } = {},
) {
  let savedProjectId = "";
  let savedLineageId = "";
  const toasts: Array<{ title: string; icon?: string }> = [];
  const layouts: Array<{ mode: string; focusPersonId: string }> = [];
  const getCalls: Array<{ path: string; query?: Record<string, unknown> }> = [];
  const mutateCalls: Array<{
    method: string;
    path: string;
    body?: Record<string, unknown>;
  }> = [];
  const fakeClock = createFakeClock();

  const myRole = overrides.myRole ?? "owner";
  const boundPerson =
    overrides.boundPerson === undefined
      ? { personId: "p2", lineageId: "lin-1", displayName: "张翠山" }
      : overrides.boundPerson;

  const session = createMiniProgramLineageSession({
    apiBaseUrl: "https://api.example.com",
    transport: {
      ensureSession: async () => ({
        authenticated: overrides.authenticated !== false,
      }),
      isFresh: overrides.isFresh,
      get: async (path: string, query?: Record<string, unknown>) => {
        getCalls.push({ path, query });
        if (overrides.getHandler) {
          const custom = await overrides.getHandler(path, query);
          if (custom !== undefined) return custom;
        }
        if (path === "/api/v1/projects") {
          return {
            items: [{ id: "proj-1", name: "张氏家族", surname: "张", myRole }],
          };
        }
        if (path === "/api/v1/projects/proj-1/lineages") {
          return {
            lineages: [
              {
                id: "lin-1",
                name: "主支世系",
                surname: "张",
                startGeneration: 1,
              },
              {
                id: "lin-2",
                name: "分支世系",
                surname: "张",
                startGeneration: 5,
              },
            ],
          };
        }
        if (path === "/api/v1/projects/proj-1/person-binding") {
          return { boundPerson };
        }
        if (
          path === "/api/v1/projects/proj-1/lineages/lin-1/graph" ||
          path === "/api/v1/projects/proj-1/lineages/lin-2/graph"
        ) {
          return sampleSubgraph;
        }
        if (path === "/api/v1/projects/proj-1/persons/p2") {
          return {
            person: {
              ...sampleSubgraph.persons[1],
              version: 3,
              names: [{ id: "n1", value: "张翠山", isPrimary: true }],
            },
          };
        }
        return {};
      },
      mutate: async (
        method: string,
        path: string,
        body?: Record<string, unknown>,
      ) => {
        mutateCalls.push({ method, path, body });
        if (overrides.mutateHandler) {
          return overrides.mutateHandler(method, path, body);
        }
        return {};
      },
    },
    storage: {
      getActiveProjectId: () => savedProjectId,
      setActiveProjectId: (id: string) => {
        savedProjectId = id;
      },
      getActiveLineageId: () => savedLineageId,
      setActiveLineageId: (id: string) => {
        savedLineageId = id;
      },
    },
    clock: fakeClock.clock,
    onLayout: ({
      mode,
      focusPersonId,
    }: {
      mode: string;
      focusPersonId: string;
    }) => {
      layouts.push({ mode, focusPersonId });
    },
    onToast: (t: { title: string; icon?: string }) => {
      toasts.push(t);
    },
  });

  return {
    session,
    fakeClock,
    toasts,
    layouts,
    getCalls,
    mutateCalls,
    getSavedLineageId: () => savedLineageId,
  };
}

describe("miniprogram lineage-session", () => {
  it("enforces ADR-0077 same-lineage locate-self and role-based edit/add permissions & payload builders", () => {
    expect(
      canLocateSelfInLineage(
        { personId: "p2", lineageId: "lin-1" },
        { id: "lin-1" },
      ),
    ).toBe(true);
    expect(
      canLocateSelfInLineage(
        { personId: "p2", lineageId: "lin-1" },
        { id: "lin-2" },
      ),
    ).toBe(false);
    expect(canEditPerson("viewer", { personId: "p2" }, "p2")).toBe(true);
    expect(canEditPerson("viewer", { personId: "p2" }, "p1")).toBe(false);
    expect(canEditPerson("editor", null, "p1")).toBe(true);
    expect(canAddRelative("owner")).toBe(true);
    expect(canAddRelative("viewer")).toBe(false);

    const editRes = buildEditPersonAggregateCommand(
      {
        id: "p2",
        version: 3,
        displayName: "张翠山",
        sex: "male",
        names: [{ id: "n1", isPrimary: true }],
      },
      {
        displayName: "张五侠",
        surname: "张",
        sex: "male",
        isLiving: true,
        birthYear: "1400",
      },
    );
    expect(editRes.ok).toBe(true);
    expect(editRes.payload.version).toBe(3);
    expect(editRes.payload.names).toEqual({
      update: [{ id: "n1", value: "张五侠", surname: "张" }],
    });

    const relRes = buildCreateRelativeCommand({
      anchorPersonId: "p2",
      role: "son",
      form: { displayName: "张无忌", surname: "张" },
      lineageId: "lin-1",
    });
    expect(relRes.ok).toBe(true);
    expect(relRes.payload.relations).toEqual([
      { direction: "other_to_new", kind: "biological_parent" },
    ]);

    const progRes = buildCreateProgenitorCommand({
      lineageId: "lin-1",
      form: {
        displayName: "张始祖",
        isLiving: false,
        birthYear: "1300",
      },
    });
    expect(progRes.ok).toBe(true);
    expect(progRes.payload).toMatchObject({
      displayName: "张始祖",
      lineageId: "lin-1",
      isLiving: false,
      birthYear: 1300,
    });
  });

  it("bootstraps authenticated project, prefers bound lineage in wufu mode, and switches lineages to window mode", async () => {
    const h = createHarness();
    await h.session.bootstrap();

    const st = h.session.getState();
    expect(st.authState).toBe("ready");
    expect(st.activeLineage.id).toBe("lin-1");
    expect(st.canLocateSelf).toBe(true);
    expect(h.layouts).toHaveLength(1);
    expect(h.layouts[0]).toEqual({ mode: "vertical", focusPersonId: "p2" });

    // ADR-0092：小程序统一走 `/lineages/:id/graph`，不再请求 `/subgraph`
    expect(h.getCalls.some((c) => c.path.endsWith("/subgraph"))).toBe(false);
    const graphCalls = h.getCalls.filter((c) => c.path.endsWith("/graph"));
    expect(graphCalls[0]?.path).toBe(
      "/api/v1/projects/proj-1/lineages/lin-1/graph",
    );
    expect(st.viewScope).toBe("wufu");

    // 0ms 本地视角切换与定位到我不触发额外网络请求
    h.session.setViewScope("full");
    expect(h.session.getState().viewScope).toBe("full");
    await h.session.locateSelf();
    // ADR-0092：定位到我保留已展开分支（按最小路径展开），仅聚焦本人
    expect(h.session.getState().viewScope).toBe("full");
    expect(h.session.getState().focusPersonId).toBe("p2");
    h.session.setViewScope("wufu");
    expect(h.session.getState().viewScope).toBe("wufu");
    expect(h.getCalls.filter((c) => c.path.endsWith("/graph"))).toHaveLength(1);

    await h.session.selectLineageByIndex(1);
    expect(h.getSavedLineageId()).toBe("lin-2");
    expect(h.session.getState().canLocateSelf).toBe(false);
    const afterSwitchGraphCalls = h.getCalls.filter((c) =>
      c.path.endsWith("/graph"),
    );
    expect(afterSwitchGraphCalls[1]?.path).toBe(
      "/api/v1/projects/proj-1/lineages/lin-2/graph",
    );
  });

  it("handles debounced search race control by ignoring stale responses", async () => {
    let resolveFirst!: (val: unknown) => void;
    let resolveSecond!: (val: unknown) => void;
    let callCount = 0;

    const h = createHarness({
      getHandler: async (path) => {
        if (path === "/api/v1/projects/proj-1/persons") {
          callCount += 1;
          if (callCount === 1) {
            return new Promise((r) => {
              resolveFirst = r;
            });
          }
          return new Promise((r) => {
            resolveSecond = r;
          });
        }
        return undefined;
      },
    });
    await h.session.bootstrap();

    h.session.inputSearch("张");
    h.fakeClock.advance(280);
    expect(callCount).toBe(1);

    h.session.inputSearch("张三");
    h.fakeClock.advance(280);
    expect(callCount).toBe(2);

    // Second resolves first, then stale first resolves later -> must keep second result
    resolveSecond({ persons: [{ id: "p1", displayName: "张三丰" }] });
    await new Promise((r) => setImmediate(r));
    expect(h.session.getState().searchResults).toEqual([
      { id: "p1", displayName: "张三丰" },
    ]);

    resolveFirst({ persons: [{ id: "p99", displayName: "旧结果" }] });
    await new Promise((r) => setImmediate(r));
    expect(h.session.getState().searchResults).toEqual([
      { id: "p1", displayName: "张三丰" },
    ]);
  });

  it("opens edit modal, submits aggregate update, and reloads subgraph + detail", async () => {
    const h = createHarness({ myRole: "owner" });
    await h.session.bootstrap();
    h.session.openPersonDetail("p2");

    await h.session.openEditModal();
    expect(h.session.getState().editModalVisible).toBe(true);
    expect(h.session.getState().editLoading).toBe(false);

    h.session.updateEditField("displayName", "张五侠");
    await h.session.submitEditPerson();

    expect(h.mutateCalls[0]).toMatchObject({
      method: "PUT",
      path: "/api/v1/projects/proj-1/persons/p2/aggregate",
    });
    expect(h.session.getState().editModalVisible).toBe(false);
    expect(h.toasts.at(-1)).toEqual({ title: "资料已保存", icon: "success" });
    expect(h.session.getState().detailVisible).toBe(true);
  });

  it("身份卡排行徽标：独生子「之子」、依附配偶「配」（ADR-0123）", async () => {
    const h = createHarness();
    await h.session.bootstrap();

    // p2 是 p1 的唯一儿子 → 之子
    h.session.openPersonDetail("p2");
    expect(h.session.getState().detailRankBadge).toBe("之子");

    // p3 是 p2 的配偶，依附配偶徽标「配」
    h.session.openPersonDetail("p3");
    expect(h.session.getState().detailRankBadge).toBe("配");
  });

  it("handles guest session without issuing project requests", async () => {
    const onToast = vi.fn();
    const h = createHarness({ authenticated: false });
    await h.session.bootstrap();
    expect(h.session.getState().authState).toBe("guest");
    expect(h.getCalls).toHaveLength(0);
    expect(onToast).not.toHaveBeenCalled();
  });

  it("resets detail drawer and focuses bound self or falls back to ancestor on entry and lineage switch (ADR-0088)", async () => {
    const h = createHarness({
      boundPerson: {
        personId: "p2",
        lineageId: "lin-1",
        displayName: "张翠山",
      },
    });
    await h.session.bootstrap();
    expect(h.session.getState().detailVisible).toBe(false);
    expect(h.layouts.at(-1)?.focusPersonId).toBe("p2");

    // 打开详情后切换到未绑定本人的分支世系：关闭详情并回退始祖视角
    h.session.openPersonDetail("p1");
    expect(h.session.getState().detailVisible).toBe(true);

    await h.session.selectLineageByIndex(1);
    expect(h.session.getState().detailVisible).toBe(false);
    expect(h.layouts.at(-1)?.focusPersonId).toBe("p1");

    // 切回包含本人的主支世系：再次初始化定位到本人且不自动弹详情
    await h.session.selectLineageByIndex(0);
    expect(h.session.getState().detailVisible).toBe(false);
    expect(h.layouts.at(-1)?.focusPersonId).toBe("p2");
  });

  it("ADR-0093: expandAll 与 resetFoldState 正确展开全谱并复位回初始预设", async () => {
    const h = createHarness({
      boundPerson: {
        personId: "p2",
        lineageId: "lin-1",
        displayName: "张翠山",
      },
    });
    await h.session.bootstrap();
    h.session.toggleCollapse("p1");
    expect(h.session.getState().viewScope).toBe("custom");

    h.session.expandAll();
    expect(h.session.getState().viewScope).toBe("full");

    h.session.resetFoldState();
    expect(h.session.getState().viewScope).toBe("wufu");
    expect(h.layouts.at(-1)?.focusPersonId).toBe("p2");
  });

  it("ADR-0093: 人物详情合并名号与属性为 detailBasicInfo（空态折叠），并支持点击亲属跳转且展开最小路径", async () => {
    const h = createHarness({
      getHandler: async (path) => {
        if (path === "/api/v1/projects") {
          return {
            items: [
              {
                id: "proj-1",
                name: "张氏家族",
                surname: "张",
                myRole: "viewer",
              },
            ],
          };
        }
        if (path === "/api/v1/projects/proj-1/person-binding") {
          return { boundPerson: null };
        }
        if (path === "/api/v1/projects/proj-1/lineages") {
          return {
            lineages: [
              { id: "lin-1", name: "主支", surname: "张", startGeneration: 1 },
            ],
          };
        }
        if (path === "/api/v1/projects/proj-1/lineages/lin-1/graph") {
          return sampleSubgraph;
        }
        if (path === "/api/v1/projects/proj-1/persons/p2") {
          return {
            person: {
              id: "p2",
              displayName: "张翠山",
              sex: "male",
              names: [
                { id: "n1", type: "given", value: "张翠山", isPrimary: true },
                { id: "n2", type: "zi", value: "五侠", isPrimary: false },
              ],
              attributes: [
                {
                  id: "a1",
                  kind: "custom",
                  label: "称号",
                  valuePlain: "武当七侠",
                },
              ],
              events: [{ id: "e1", type: "career", description: "拜入武当" }],
            },
          };
        }
        if (path === "/api/v1/projects/proj-1/persons/p2/media") {
          return {
            items: [
              {
                link: { id: "link-1", caption: "武当合影" },
                asset: {
                  id: "asset-1",
                  objectKey: "projects/proj-1/media/wudang.jpg",
                },
              },
            ],
          };
        }
        return {};
      },
    });
    await h.session.bootstrap();
    h.session.openPersonDetail("p2");
    await new Promise((r) => setTimeout(r, 10));

    const st = h.session.getState();
    expect(st.hasDetailBasicInfo).toBe(true);
    expect(st.detailBasicInfoExpanded).toBe(true);
    expect(st.detailBasicInfo).toMatchObject([
      {
        id: "name:n2",
        rawId: "n2",
        rawKind: "zi",
        label: "字",
        value: "五侠",
        kind: "name",
      },
      {
        id: "a1",
        rawId: "a1",
        rawKind: "custom",
        label: "称号",
        value: "武当七侠",
        kind: "attribute",
      },
    ]);
    expect(st.detailEventsExpanded).toBe(true);
    expect(st.hasDetailPhotos).toBe(true);
    expect(st.detailPhotos).toEqual([
      {
        id: "link-1",
        url: "https://api.example.com/api/v1/projects/proj-1/media/wudang.jpg",
        caption: "武当合影",
      },
    ]);

    // 折叠 p1 后点击家庭成员 p1 跳转：应展开路径并切换详情至 p1
    h.session.toggleCollapse("p1");
    h.session.selectFamilyMember("p1");
    expect(h.session.getState().detailPerson).toMatchObject({ id: "p1" });
    expect(h.layouts.at(-1)?.focusPersonId).toBe("p1");

    // closeDetail 应清空全部详情扩展状态
    h.session.closeDetail();
    const closed = h.session.getState();
    expect(closed.detailVisible).toBe(false);
    expect(closed.detailBasicInfo).toEqual([]);
    expect(closed.detailPhotos).toEqual([]);
    expect(closed.hasDetailPhotos).toBe(false);
    expect(closed.detailAvatarUrl).toBe("");
  });

  it("ADR-0093 §6: buildDetailVitals 与 buildInlinePersonAggregateCommand 对齐 Web 重要资料五项与全分区就地编辑（全量通过 UpdatePersonAggregateSchema 校验）", () => {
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
      sex: "male",
      isLiving: false,
      birthYear: 1920,
      deathYear: 1998,
      generationWord: "守",
      names: [{ id: N1, kind: "formal", value: "陈守仁", isPrimary: true }],
      events: [
        {
          id: EV_B,
          type: "birth",
          structuredDate: {
            schemaVersion: 1,
            kind: "date",
            qualifier: "exact",
            calendar: "gregorian",
            precision: "day",
            parts: { year: 1920, month: 3, day: 8 },
          },
          structuredPlace: { originalText: "贵州桐梓" },
        },
        {
          id: EV_D,
          type: "death",
          structuredDate: { originalText: "1998-11-02" },
        },
        {
          id: EV_BUR,
          type: "burial",
          structuredPlace: { originalText: "毛台山" },
        },
      ],
    };

    const vitals = buildDetailVitals(deceased, deceased);
    expect(vitals.displayName).toBe("陈守仁");
    expect(vitals.generationWordText).toBe("守字辈");
    expect(vitals.sexLabel).toBe("男");
    expect(vitals.isLiving).toBe(false);
    expect(vitals.birth).toMatchObject({
      hasValue: true,
      dateText: "1920-03-08",
      placeText: "贵州桐梓",
      eventId: EV_B,
    });
    expect(vitals.death).toMatchObject({
      hasValue: true,
      dateText: "1998-11-02",
      eventId: EV_D,
    });
    expect(vitals.burial).toMatchObject({
      hasValue: true,
      placeText: "毛台山",
      eventId: EV_BUR,
    });

    // 1. 改名 + 字辈 + 排行
    const namePayload = ((...a) => {
      const r = buildInlinePersonAggregateCommand(...a);
      expect(r.ok).toBe(true);
      return r.payload;
    })(deceased, "name", {
      displayName: "陈守义",
      surname: "陈",
      generationWord: "守",
      relationTitle: "长子",
    });
    expect(() => UpdatePersonAggregateSchema.parse(namePayload)).not.toThrow();
    expect(namePayload).toEqual({
      version: 3,
      person: { surname: "陈", generationWord: "守", relationTitle: "长子" },
      names: { update: [{ id: N1, value: "陈守义", surname: "陈" }] },
    });

    // 2. 切回在世应自动清空 deathYear 并删除 death + burial 事件
    const livingPayload = ((...a) => {
      const r = buildInlinePersonAggregateCommand(...a);
      expect(r.ok).toBe(true);
      return r.payload;
    })(deceased, "death", {
      isLiving: true,
    });
    expect(() =>
      UpdatePersonAggregateSchema.parse(livingPayload),
    ).not.toThrow();
    expect(livingPayload).toEqual({
      version: 3,
      person: { isLiving: true, deathYear: null },
      events: { deleteIds: [EV_D, EV_BUR] },
    });

    // 3. 查看者编辑本人出生仅更新 birthYear 标量（严守后端白名单）
    const viewerBirthPayload = ((...a) => {
      const r = buildInlinePersonAggregateCommand(...a);
      expect(r.ok).toBe(true);
      return r.payload;
    })(
      deceased,
      "birth",
      { dateText: "1988-05-12", placeText: "贵阳" },
      { isViewerSelf: true },
    );
    expect(() =>
      UpdatePersonAggregateSchema.parse(viewerBirthPayload),
    ).not.toThrow();
    expect(viewerBirthPayload).toEqual({
      version: 3,
      person: { birthYear: 1988 },
    });

    // 4. 编者新建出生事件（空描述不得传 description: null，且精确日期必须走 kind:"date"+qualifier:"exact"+parts）
    const editorBirthCreate = ((...a) => {
      const r = buildInlinePersonAggregateCommand(...a);
      expect(r.ok).toBe(true);
      return r.payload;
    })(deceased, "birth", {
      dateText: "1988-05-12",
      placeText: "贵阳",
      descText: "",
    });
    expect(() =>
      UpdatePersonAggregateSchema.parse(editorBirthCreate),
    ).not.toThrow();
    expect(editorBirthCreate.events.create[0]).not.toHaveProperty(
      "description",
    );
    expect(editorBirthCreate.events.create[0].structuredDate).toEqual({
      schemaVersion: 1,
      kind: "date",
      qualifier: "exact",
      calendar: "gregorian",
      precision: "day",
      parts: { year: 1988, month: 5, day: 12 },
      originalText: "1988-05-12",
    });

    // 5. 新增字号与自定义属性 & 删除
    const nameCreate = ((...a) => {
      const r = buildInlinePersonAggregateCommand(...a);
      expect(r.ok).toBe(true);
      return r.payload;
    })(deceased, "basicInfo", {
      group: "name",
      code: "courtesy",
      value: "德明",
    });
    expect(() => UpdatePersonAggregateSchema.parse(nameCreate)).not.toThrow();
    expect(nameCreate).toEqual({
      version: 3,
      names: {
        create: [{ kind: "courtesy", value: "德明", isPrimary: false }],
      },
    });
    const attrDelete = ((...a) => {
      const r = buildInlinePersonAggregateCommand(...a);
      expect(r.ok).toBe(true);
      return r.payload;
    })(
      deceased,
      "basicInfo",
      { group: "attribute", rawId: ATTR_1 },
      { isDelete: true },
    );
    expect(() => UpdatePersonAggregateSchema.parse(attrDelete)).not.toThrow();
    expect(attrDelete).toEqual({
      version: 3,
      attributes: { deleteIds: [ATTR_1] },
    });

    // 6. 新增个人事件（含描述与空描述两种情况）
    const eventWithDesc = ((...a) => {
      const r = buildInlinePersonAggregateCommand(...a);
      expect(r.ok).toBe(true);
      return r.payload;
    })(deceased, "event", {
      eventType: "career",
      dateText: "1952",
      placeText: "遵义",
      descText: "任教",
    });
    expect(() =>
      UpdatePersonAggregateSchema.parse(eventWithDesc),
    ).not.toThrow();
    expect(eventWithDesc).toEqual({
      version: 3,
      events: {
        create: [
          {
            type: "career",
            structuredDate: {
              schemaVersion: 1,
              kind: "date",
              qualifier: "exact",
              calendar: "gregorian",
              precision: "year",
              parts: { year: 1952 },
              originalText: "1952",
            },
            structuredPlace: {
              schemaVersion: 1,
              kind: "phrase",
              originalText: "遵义",
            },
            description: "任教",
          },
        ],
      },
    });

    const eventBlankDesc = ((...a) => {
      const r = buildInlinePersonAggregateCommand(...a);
      expect(r.ok).toBe(true);
      return r.payload;
    })(deceased, "event", {
      eventType: "residence",
      dateText: "清光绪年间",
      placeText: "毛台村",
      descText: "",
    });
    expect(() =>
      UpdatePersonAggregateSchema.parse(eventBlankDesc),
    ).not.toThrow();
    expect(eventBlankDesc.events.create[0]).not.toHaveProperty("description");
  });

  it("re-running bootstrap within fresh GET cache skips graph refetch and preserves fold/viewport layout", async () => {
    const h = createHarness({ isFresh: () => true });
    await h.session.bootstrap();
    const firstLayoutCount = h.layouts.length;
    const firstGraphCalls = h.getCalls.filter((c) => c.path.endsWith("/graph"));
    expect(firstLayoutCount).toBe(1);
    expect(firstGraphCalls).toHaveLength(1);

    // 用户在谱系页折叠某个分支后切到其它 tab 再回来
    h.session.toggleCollapse("p1");
    expect(h.session.getState().viewScope).toBe("custom");
    const layoutCountAfterFold = h.layouts.length;

    const callsBeforeSecondBootstrap = h.getCalls.length;
    await h.session.bootstrap();

    const addedPaths = h.getCalls
      .slice(callsBeforeSecondBootstrap)
      .map((c) => c.path);
    // 仅重新校验 /projects 当前上下文；lineages/binding/graph 命中新鲜缓存不再请求
    expect(addedPaths).toEqual(["/api/v1/projects"]);
    expect(h.getCalls.filter((c) => c.path.endsWith("/graph"))).toHaveLength(1);
    expect(h.layouts.length).toBe(layoutCountAfterFold);
    expect(h.session.getState().viewScope).toBe("custom");
    expect(h.session.getState().loadingTree).toBe(false);
  });

  it("refreshes stale metadata silently and keeps fold state when graph payload is unchanged", async () => {
    let fresh = true;
    const h = createHarness({ isFresh: () => fresh });
    await h.session.bootstrap();
    h.session.toggleCollapse("p1");
    const layoutCountBefore = h.layouts.length;
    const callsBefore = h.getCalls.length;

    fresh = false;
    await h.session.bootstrap();

    const addedPaths = h.getCalls.slice(callsBefore).map((c) => c.path);
    expect(addedPaths).toEqual([
      "/api/v1/projects",
      "/api/v1/projects/proj-1/lineages",
      "/api/v1/projects/proj-1/person-binding",
      "/api/v1/projects/proj-1/lineages/lin-1/graph",
    ]);
    expect(h.layouts.length).toBe(layoutCountBefore);
    expect(h.session.getState().viewScope).toBe("custom");
    expect(h.session.getState().loadingTree).toBe(false);
  });

  it("re-applies layout only when refreshed graph content actually changed", async () => {
    let extraPerson = false;
    const h = createHarness({
      isFresh: () => false,
      getHandler: async (path) => {
        if (path === "/api/v1/projects/proj-1/lineages/lin-1/graph") {
          return extraPerson
            ? {
                ...sampleSubgraph,
                persons: [
                  ...sampleSubgraph.persons,
                  {
                    id: "p4",
                    lineageId: "lin-1",
                    displayName: "张四",
                    surname: "张",
                    sex: "male",
                    isLiving: true,
                  },
                ],
              }
            : sampleSubgraph;
        }
        return undefined;
      },
    });
    await h.session.bootstrap();
    const layoutsBeforeSecond = h.layouts.length;

    extraPerson = true;
    await h.session.bootstrap();
    expect(h.session.hasPerson("p4")).toBe(true);
    expect(h.layouts.length).toBeGreaterThan(layoutsBeforeSecond);
  });

  it("surfaces search failure state instead of silently showing empty results", async () => {
    const h = createHarness({
      getHandler: async (path) => {
        if (path === "/api/v1/projects/proj-1/persons") {
          throw new Error("network down");
        }
        return undefined;
      },
    });
    await h.session.bootstrap();

    h.session.inputSearch("张");
    h.fakeClock.advance(300);
    await new Promise((resolve) => setImmediate(resolve));

    expect(h.session.getState().searchError).toBe("搜索失败，请稍后重试");
    expect(h.session.getState().searching).toBe(false);
    expect(h.session.getState().searchResults).toEqual([]);

    h.session.inputSearch("张三");
    expect(h.session.getState().searchError).toBe("");
  });

  it("clears cached graph and switches to guest on 401 in loadSubtreeForLineage", async () => {
    let throw401 = false;
    const h = createHarness({
      getHandler: async (path) => {
        if (throw401 && path.endsWith("/graph")) {
          throw Object.assign(new Error("Unauthorized"), { statusCode: 401 });
        }
        return undefined;
      },
    });
    await h.session.bootstrap();
    expect(h.session.hasGraph()).toBe(true);

    throw401 = true;
    await h.session.loadSubtreeForLineage(
      "proj-1",
      { id: "lin-1", startGeneration: 1 },
      "p1",
      "window",
    );

    expect(h.session.hasGraph()).toBe(false);
    expect(h.session.getState().authState).toBe("guest");
    expect(h.session.getState().loadingTree).toBe(false);
    expect(h.session.getState().errorMsg).toBe("");
  });

  it("clears cached graph and switches to guest on 401 in loadProjectContext", async () => {
    let throw401 = false;
    const h = createHarness({
      getHandler: async (path) => {
        if (throw401 && path === "/api/v1/projects/proj-1/lineages") {
          throw Object.assign(new Error("Unauthorized"), { statusCode: 401 });
        }
        return undefined;
      },
    });
    await h.session.bootstrap();
    expect(h.session.hasGraph()).toBe(true);

    throw401 = true;
    await h.session.loadProjectContext("proj-1");

    expect(h.session.hasGraph()).toBe(false);
    expect(h.session.getState().authState).toBe("guest");
    expect(h.session.getState().loadingTree).toBe(false);
    expect(h.session.getState().errorMsg).toBe("");
  });

  it("ignores stale error from superseded loadSubtreeForLineage request", async () => {
    let rejectFirst: ((err: Error) => void) | null = null;
    let firstPending = false;
    const h = createHarness({
      getHandler: async (path) => {
        if (firstPending && path.endsWith("/graph")) {
          firstPending = false;
          return new Promise((_resolve, reject) => {
            rejectFirst = reject;
          });
        }
        return undefined;
      },
    });
    await h.session.bootstrap();

    firstPending = true;
    const firstReq = h.session.loadSubtreeForLineage(
      "proj-1",
      { id: "lin-1", startGeneration: 1 },
      "p1",
      "window",
    );
    const secondReq = h.session.loadSubtreeForLineage(
      "proj-1",
      { id: "lin-1", startGeneration: 1 },
      "p1",
      "window",
    );
    await secondReq;
    expect(rejectFirst).toBeTypeOf("function");
    rejectFirst?.(new Error("stale network failure"));
    await firstReq;

    expect(h.session.hasPerson("p2")).toBe(true);
    expect(h.session.getState().errorMsg).toBe("");
    expect(h.session.getState().loadingTree).toBe(false);
  });

  it("cancels in-flight refresh when concurrent request hits 401", async () => {
    let refreshCall = 0;
    let rejectStaleRefresh: ((err: Error) => void) | null = null;
    let rejectWith401: ((err: Error) => void) | null = null;
    const h = createHarness({
      isFresh: () => false,
      getHandler: async (path) => {
        if (path === "/api/v1/projects/proj-1/lineages") {
          refreshCall += 1;
          if (refreshCall === 1) return undefined;
          if (refreshCall === 2) {
            return new Promise((_resolve, reject) => {
              rejectStaleRefresh = reject;
            });
          }
          if (refreshCall === 3) {
            return new Promise((_resolve, reject) => {
              rejectWith401 = reject;
            });
          }
        }
        return undefined;
      },
    });
    await h.session.bootstrap();
    expect(h.session.hasGraph()).toBe(true);

    const staleReq = h.session.bootstrap();
    const unauthorizedReq = h.session.bootstrap();
    await new Promise((resolve) => setImmediate(resolve));

    expect(rejectWith401).toBeTypeOf("function");
    expect(rejectStaleRefresh).toBeTypeOf("function");
    rejectWith401?.(
      Object.assign(new Error("Unauthorized"), { statusCode: 401 }),
    );
    await unauthorizedReq;

    const toastsAfter401 = h.toasts.length;
    rejectStaleRefresh?.(new Error("late network error"));
    await staleReq;

    expect(h.session.getState().authState).toBe("guest");
    expect(h.session.hasGraph()).toBe(false);
    expect(h.toasts.length).toBe(toastsAfter401);
  });
});
