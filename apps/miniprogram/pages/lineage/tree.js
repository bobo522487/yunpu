const {
  ensureMiniProgramSession,
  getActiveProjectId,
  setActiveProjectId,
  getActiveLineageId,
  setActiveLineageId,
  authedGet,
  authedMutate,
} = require("../../lib/session");
const {
  H_CARD_WIDTH,
  toChineseGeneration,
  getPersonSealChar,
  getPersonTone,
  resolveCardName,
  isAttachedSpouseNode,
  formatGregorianLifespan,
  buildTreeLayout,
  buildHorizontalTreeLayout,
  buildPersonFamilyGroups,
  canLocateSelfInLineage,
  resolveOrientationViewMode,
  computeKinshipTitle,
  formatPersonBiography,
  computeFloatingRulerItems,
  computeHorizontalRulerItems,
  computeZoomControlState,
  ZOOM_SCALE_MIN,
  ZOOM_SCALE_MAX,
  canEditPerson,
  canAddRelative,
  buildEditPersonAggregatePayload,
  buildCreateRelativePayload,
  buildCreateProgenitorPayload,
} = require("../../lib/tree-layout");
const {
  applyPageTheme,
  subscribeThemeChange,
} = require("../../lib/theme");

const SEX_LABELS = {
  male: "男",
  female: "女",
  unknown: "未知",
};

const RELATIVE_ROLES = [
  { key: "father", label: "父亲", defaultSex: "male" },
  { key: "mother", label: "母亲", defaultSex: "female" },
  { key: "spouse", label: "配偶", defaultSex: "unknown" },
  { key: "son", label: "儿子", defaultSex: "male" },
  { key: "daughter", label: "女儿", defaultSex: "female" },
];

const SEX_OPTIONS = [
  { key: "male", label: "男" },
  { key: "female", label: "女" },
  { key: "unknown", label: "未知" },
];

Page({
  data: {
    themePreset: "default",
    colorScheme: "light",
    themeClass: "theme-default theme-light",

    // Custom navigation bar metrics (physical px aligned with capsule)
    navTopPx: 24,
    navHeightPx: 44,
    navTotalHeightPx: 68,
    navRightPadPx: 96,

    authState: "loading", // loading | guest | ready
    loadingTree: false,
    errorMsg: "",

    projects: [],
    activeProject: null,
    myRole: "viewer",
    canAddPerson: false,

    lineages: [],
    lineageIndex: 0,
    activeLineage: null,

    boundPerson: null,
    canLocateSelf: false,

    // Orientation & view mode (portrait -> vertical, landscape -> horizontal)
    isLandscape: false,
    viewMode: "vertical", // vertical | horizontal

    // Tree layout view model
    units: [],
    horizontalRows: [],
    connectors: [],
    floatingRuler: [],
    horizontalRuler: [],
    canvasWidth: 375,
    canvasHeight: 520,
    viewX: 0,
    viewY: 0,
    scaleValue: 1,
    zoomPercent: 100,
    canZoomIn: true,
    canZoomOut: true,
    hasMoreAncestors: false,
    hasMoreDescendants: false,
    focusPersonId: "",

    // Search
    searchKeyword: "",
    searchResults: [],
    searching: false,

    // Person detail bottom sheet
    detailVisible: false,
    detailPerson: null,
    detailDisplayName: "",
    detailTone: "unknown",
    detailSealChar: "",
    detailGeneration: "",
    detailLifespan: "",
    detailSexLabel: "",
    detailLifeText: "",
    detailBiography: "",
    detailKinship: "",
    detailFamily: { parents: [], spouses: [], children: [] },
    hasDetailFamily: false,
    canBindAsMe: false,
    canEditDetail: false,
    canAddDetailRelative: false,
    isEditingSelfOnly: false,
    bindingSubmitting: false,

    // Viewer SMS self-binding (ADR-0077)
    bindSmsMode: false,
    bindSmsCode: "",
    bindSmsSending: false,
    bindSmsCooldown: 0,

    // Edit person modal
    editModalVisible: false,
    editLoading: false,
    editLoadFailed: false,
    editSubmitting: false,
    editForm: {
      displayName: "",
      surname: "",
      sex: "unknown",
      isLiving: true,
      birthYear: "",
      deathYear: "",
      generationWord: "",
      relationTitle: "",
      biography: "",
    },

    // Add relative / progenitor modal
    addModalVisible: false,
    addModalMode: "relative", // relative | progenitor
    addRelativeRole: "son",
    addSubmitting: false,
    addForm: {
      displayName: "",
      surname: "",
      sex: "male",
      isLiving: true,
      birthYear: "",
      deathYear: "",
      generationWord: "",
      relationTitle: "",
      biography: "",
    },

    relativeRoles: RELATIVE_ROLES,
    sexOptions: SEX_OPTIONS,
  },

  _rawPersons: [],
  _rawRelations: [],
  _serverGenerations: null,
  _generationRuler: [],
  _personMap: {},
  _generationMap: {},
  _personToUnitMap: {},
  _editPersonDetail: null,
  _viewportWidth: 375,
  _viewportHeight: 520,
  _rawWindowHeight: 640,
  _currentX: 0,
  _currentY: 0,
  _currentScale: 1,
  _searchTimer: null,
  _searchSeq: 0,
  _bindSmsTimer: null,
  _bindSmsExpiresAt: 0,
  _unsubTheme: null,
  _rulerTimer: null,
  _lastRulerSig: "",

  onLoad() {
    this._syncNavBarMetrics();
    this._syncViewportMetrics();
    this._unsubTheme = subscribeThemeChange(() => {
      applyPageTheme(this, { isTabPage: true });
    });
  },

  onShow() {
    applyPageTheme(this, { isTabPage: true });
    this._syncNavBarMetrics();
    this._syncViewportMetrics();
    this._syncSmsCooldown();
    this.bootstrap();
  },

  onResize(res) {
    const size = res && res.size;
    const w = (size && size.windowWidth) || this._viewportWidth;
    const h = (size && size.windowHeight) || this._rawWindowHeight;
    const nextMode = resolveOrientationViewMode(w, h);
    const isLandscape = nextMode === "horizontal";
    this._syncNavBarMetrics();
    this._viewportWidth = w;
    this._rawWindowHeight = h;
    const topChrome = this.data.navTotalHeightPx + (isLandscape ? 0 : 51);
    this._viewportHeight = Math.max(220, h - topChrome);

    const orientationChanged = this.data.isLandscape !== isLandscape;
    if (!orientationChanged) return;
    this.setData({
      isLandscape,
      viewMode: nextMode,
    });
    if (this._rawPersons.length > 0) {
      this._applyLayout(
        this.data.focusPersonId,
        this.data.hasMoreAncestors,
        this.data.hasMoreDescendants,
        nextMode,
      );
    }
  },

  onHide() {
    this._clearTimers();
  },

  onUnload() {
    this._clearTimers();
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  _syncNavBarMetrics() {
    try {
      const winInfo = wx.getWindowInfo
        ? wx.getWindowInfo()
        : wx.getSystemInfoSync();
      const statusBarHeight = (winInfo && winInfo.statusBarHeight) || 24;
      const winWidth = (winInfo && winInfo.windowWidth) || 375;
      let navTopPx = statusBarHeight;
      let navHeightPx = 44;
      let navRightPadPx = 96;
      if (wx.getMenuButtonBoundingClientRect) {
        const menu = wx.getMenuButtonBoundingClientRect();
        if (menu && menu.height > 0) {
          const gap = Math.max(4, menu.top - statusBarHeight);
          navTopPx = statusBarHeight;
          navHeightPx = Math.max(38, menu.height + gap * 2);
          navRightPadPx = Math.max(88, winWidth - menu.left + 8);
        }
      }
      const navTotalHeightPx = navTopPx + navHeightPx;
      if (
        this.data.navTopPx !== navTopPx ||
        this.data.navHeightPx !== navHeightPx ||
        this.data.navRightPadPx !== navRightPadPx
      ) {
        this.setData({
          navTopPx,
          navHeightPx,
          navTotalHeightPx,
          navRightPadPx,
        });
      }
    } catch (_) {
      // keep safe defaults
    }
  },

  _syncViewportMetrics() {
    try {
      const info = wx.getWindowInfo
        ? wx.getWindowInfo()
        : wx.getSystemInfoSync();
      const w = (info && info.windowWidth) || 375;
      const h = (info && info.windowHeight) || 640;
      const mode = resolveOrientationViewMode(w, h);
      const isLandscape = mode === "horizontal";
      this._viewportWidth = w;
      this._rawWindowHeight = h;
      const topChrome = this.data.navTotalHeightPx + (isLandscape ? 0 : 51);
      this._viewportHeight = Math.max(220, h - topChrome);
      if (this.data.isLandscape !== isLandscape) {
        this.setData({ isLandscape, viewMode: mode });
      }
    } catch (_) {
      this._viewportWidth = 375;
      this._rawWindowHeight = 640;
      this._viewportHeight = 520;
    }
  },

  _resetTreeData() {
    this._rawPersons = [];
    this._rawRelations = [];
    this._serverGenerations = null;
    this._generationRuler = [];
    this._personMap = {};
    this._generationMap = {};
    this._personToUnitMap = {};
  },

  _syncFloatingRuler(immediate) {
    const flush = () => {
      this._rulerTimer = null;
      if (this._generationRuler.length === 0) {
        if (this.data.floatingRuler.length > 0 || this.data.horizontalRuler.length > 0) {
          this._lastRulerSig = "";
          this.setData({ floatingRuler: [], horizontalRuler: [] });
        }
        return;
      }
      const isHorizontal = this.data.viewMode === "horizontal";
      const items = isHorizontal
        ? computeHorizontalRulerItems(
            this._generationRuler,
            this._currentX,
            this._currentScale,
            this._generationMap[this.data.focusPersonId] || null,
          )
        : computeFloatingRulerItems(
            this._generationRuler,
            this._currentY,
            this._currentScale,
          );
      const sig = isHorizontal
        ? items
            .map(
              (it) =>
                `${it.generation}:${it.leftPx}:${it.widthPx}:${it.count}:${it.isActive}`,
            )
            .join("|")
        : items.map((it) => `${it.generation}:${it.topPx}:${it.heightPx}`).join("|");
      if (sig === this._lastRulerSig) return;
      this._lastRulerSig = sig;
      this.setData(
        isHorizontal ? { horizontalRuler: items } : { floatingRuler: items },
      );
    };
    if (immediate) {
      if (this._rulerTimer) {
        clearTimeout(this._rulerTimer);
        this._rulerTimer = null;
      }
      flush();
      return;
    }
    if (!this._rulerTimer) {
      this._rulerTimer = setTimeout(flush, 32);
    }
  },

  _syncSmsCooldown() {
    if (!this._bindSmsExpiresAt) return;
    const remaining = Math.ceil((this._bindSmsExpiresAt - Date.now()) / 1000);
    if (remaining <= 0) {
      this._bindSmsExpiresAt = 0;
      if (this.data.bindSmsCooldown !== 0) {
        this.setData({ bindSmsCooldown: 0 });
      }
      return;
    }
    this.setData({ bindSmsCooldown: remaining });
    if (this._bindSmsTimer) clearInterval(this._bindSmsTimer);
    this._bindSmsTimer = setInterval(() => {
      const left = Math.ceil((this._bindSmsExpiresAt - Date.now()) / 1000);
      if (left <= 0) {
        clearInterval(this._bindSmsTimer);
        this._bindSmsTimer = null;
        this._bindSmsExpiresAt = 0;
        this.setData({ bindSmsCooldown: 0 });
      } else {
        this.setData({ bindSmsCooldown: left });
      }
    }, 1000);
  },

  _clearTimers() {
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
    }
    if (this._bindSmsTimer) {
      clearInterval(this._bindSmsTimer);
      this._bindSmsTimer = null;
    }
    if (this._rulerTimer) {
      clearTimeout(this._rulerTimer);
      this._rulerTimer = null;
    }
  },

  async bootstrap() {
    const session = await ensureMiniProgramSession();
    if (!session.authenticated) {
      this.setData({ authState: "guest", errorMsg: "" });
      return;
    }

    this.setData({ authState: "ready", errorMsg: "" });
    try {
      const payload = await authedGet("/api/v1/projects");
      const projects = (payload && payload.items) || [];
      if (projects.length === 0) {
        this._resetTreeData();
        this.setData({
          projects: [],
          activeProject: null,
          myRole: "viewer",
          canAddPerson: false,
          lineages: [],
          activeLineage: null,
          canLocateSelf: false,
          units: [],
          horizontalRows: [],
          connectors: [],
          floatingRuler: [],
          horizontalRuler: [],
        });
        return;
      }

      const savedProjectId = getActiveProjectId();
      let idx = projects.findIndex((p) => p.id === savedProjectId);
      if (idx < 0) idx = 0;
      const activeProject = projects[idx];
      if (activeProject.id !== savedProjectId) {
        setActiveProjectId(activeProject.id);
      }

      const myRole = activeProject.myRole || "viewer";
      this.setData({
        projects,
        activeProject,
        myRole,
        canAddPerson: canAddRelative(myRole),
      });

      await this.loadProjectContext(activeProject.id);
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        this.setData({ authState: "guest" });
        return;
      }
      this.setData({
        errorMsg: (err && err.message) || "加载家族列表失败",
      });
    }
  },

  async loadProjectContext(projectId) {
    this.setData({
      loadingTree: true,
      errorMsg: "",
      searchKeyword: "",
      searchResults: [],
      detailVisible: false,
      editModalVisible: false,
      addModalVisible: false,
    });
    try {
      const [dirPayload, bindingPayload] = await Promise.all([
        authedGet(`/api/v1/projects/${projectId}/lineages`),
        authedGet(`/api/v1/projects/${projectId}/person-binding`).catch(
          () => ({ boundPerson: null }),
        ),
      ]);
      const lineages = (dirPayload && dirPayload.lineages) || [];
      const boundPerson = (bindingPayload && bindingPayload.boundPerson) || null;

      if (lineages.length === 0) {
        this._resetTreeData();
        this.setData({
          lineages: [],
          activeLineage: null,
          boundPerson,
          canLocateSelf: false,
          units: [],
          horizontalRows: [],
          connectors: [],
          floatingRuler: [],
          horizontalRuler: [],
          loadingTree: false,
        });
        return;
      }

      const savedLineageId = getActiveLineageId();
      let lIdx = lineages.findIndex((l) => l.id === savedLineageId);
      if (lIdx < 0 && boundPerson && boundPerson.lineageId) {
        lIdx = lineages.findIndex((l) => l.id === boundPerson.lineageId);
      }
      if (lIdx < 0) lIdx = 0;
      const activeLineage = lineages[lIdx];
      setActiveLineageId(activeLineage.id);

      const canLocate = canLocateSelfInLineage(boundPerson, activeLineage);
      this.setData({
        lineages,
        lineageIndex: lIdx,
        activeLineage,
        boundPerson,
        canLocateSelf: canLocate,
      });

      const preferredRootId = canLocate ? boundPerson.personId : "";
      await this.loadSubtreeForLineage(
        projectId,
        activeLineage,
        preferredRootId,
        canLocate ? "wufu" : "window",
      );
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        this.setData({ authState: "guest", loadingTree: false });
        return;
      }
      this.setData({
        loadingTree: false,
        errorMsg: (err && err.message) || "加载谱系失败",
      });
    }
  },

  _applyLayout(
    targetRootId,
    hasMoreAncestors,
    hasMoreDescendants,
    explicitViewMode,
  ) {
    const mode = explicitViewMode || this.data.viewMode || "vertical";
    const boundPersonId =
      (this.data.boundPerson && this.data.boundPerson.personId) || "";
    const layoutOptions = {
      focusPersonId: targetRootId,
      boundPersonId,
      startGeneration:
        (this.data.activeLineage && this.data.activeLineage.startGeneration) ||
        1,
      hasMoreAncestors,
      serverGenerations: this._serverGenerations,
      // 卡片名与 Web 同口径：谱系姓氏优先，其次家族姓氏（ADR-0071 / ADR-0085）。
      clanSurname:
        (this.data.activeLineage && this.data.activeLineage.surname) ||
        (this.data.activeProject && this.data.activeProject.surname) ||
        "",
    };

    const isHorizontal = mode === "horizontal";
    const layout = isHorizontal
      ? buildHorizontalTreeLayout(
          this._rawPersons,
          this._rawRelations,
          layoutOptions,
        )
      : buildTreeLayout(this._rawPersons, this._rawRelations, layoutOptions);

    this._topology = layout.topology || null;
    this._generationMap = layout.generationMap;
    this._personToUnitMap = layout.personToUnitMap;
    this._generationRuler = layout.generationRuler || [];

    const viewX = isHorizontal
      ? Math.min(
          0,
          Math.round(48 - layout.focusPoint.x + Math.round(H_CARD_WIDTH / 2)),
        )
      : Math.min(0, Math.round(this._viewportWidth / 2 - layout.focusPoint.x));
    const viewY = Math.min(
      0,
      Math.round(this._viewportHeight * 0.38 - layout.focusPoint.y),
    );
    this._currentX = viewX;
    this._currentY = viewY;
    this._currentScale = 1;

    const floatingRuler = isHorizontal
      ? []
      : computeFloatingRulerItems(this._generationRuler, viewY, 1);
    const horizontalRuler = isHorizontal
      ? computeHorizontalRulerItems(
          this._generationRuler,
          viewX,
          1,
          this._generationMap[targetRootId] || null,
        )
      : [];

    this.setData({
      viewMode: mode,
      units: isHorizontal ? [] : layout.units,
      horizontalRows: isHorizontal ? layout.rows : [],
      connectors: layout.connectors,
      floatingRuler,
      horizontalRuler,
      canvasWidth: layout.width,
      canvasHeight: layout.height,
      viewX,
      viewY,
      scaleValue: 1,
      focusPersonId: targetRootId,
      hasMoreAncestors,
      hasMoreDescendants,
      canLocateSelf: canLocateSelfInLineage(
        this.data.boundPerson,
        this.data.activeLineage,
      ),
      loadingTree: false,
    });
    this._syncZoomControls();
  },

  async loadSubtreeForLineage(projectId, lineage, rootPersonId, explicitMode) {
    this.setData({ loadingTree: true, errorMsg: "" });
    try {
      const bound = this.data.boundPerson;
      const useWufu =
        explicitMode === "wufu" ||
        (explicitMode !== "window" &&
          Boolean(rootPersonId && bound && bound.personId && rootPersonId === bound.personId));

      const query = {
        lineageId: lineage.id,
        mode: useWufu ? "wufu" : "window",
        upDepth: 4,
        downDepth: 5,
        limit: useWufu ? 250 : 200,
      };
      if (rootPersonId) {
        query.rootPersonId = rootPersonId;
      }

      const sub = await authedGet(`/api/v1/projects/${projectId}/subgraph`, query);
      const persons = (sub && sub.persons) || [];
      const relations = (sub && sub.relations) || [];
      if (persons.length === 0 || !(sub && sub.rootPersonId)) {
        this._resetTreeData();
        this.setData({
          units: [],
          horizontalRows: [],
          connectors: [],
          floatingRuler: [],
          horizontalRuler: [],
          loadingTree: false,
        });
        return;
      }

      const resolvedRootId = rootPersonId || sub.rootPersonId;
      this._rawPersons = persons;
      this._rawRelations = relations;
      this._serverGenerations = (sub && sub.generations) || null;
      this._personMap = {};
      for (const p of persons) {
        this._personMap[p.id] = p;
      }

      this._applyLayout(
        resolvedRootId,
        Boolean(sub && sub.hasMoreAncestors),
        Boolean(sub && sub.hasMoreDescendants),
      );
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        this.setData({ authState: "guest", loadingTree: false });
        return;
      }
      this.setData({
        loadingTree: false,
        errorMsg: (err && err.message) || "加载谱系树失败",
      });
    }
  },

  onBackToFamily() {
    wx.switchTab({ url: "/pages/family/index" });
  },

  onToggleViewMode() {
    const nextMode =
      this.data.viewMode === "horizontal" ? "vertical" : "horizontal";
    if (this._rawPersons.length === 0) {
      this.setData({ viewMode: nextMode });
      return;
    }
    this._applyLayout(
      this.data.focusPersonId,
      this.data.hasMoreAncestors,
      this.data.hasMoreDescendants,
      nextMode,
    );
  },

  onLineageChange(e) {
    const idx = Number(e.detail && e.detail.value);
    const lineage = this.data.lineages[idx];
    if (!lineage || !this.data.activeProject) return;
    setActiveLineageId(lineage.id);
    const canLocate = canLocateSelfInLineage(this.data.boundPerson, lineage);
    this.setData({
      lineageIndex: idx,
      activeLineage: lineage,
      canLocateSelf: canLocate,
      searchKeyword: "",
      searchResults: [],
      detailVisible: false,
      editModalVisible: false,
      addModalVisible: false,
    });
    const preferredRootId = canLocate ? this.data.boundPerson.personId : "";
    this.loadSubtreeForLineage(
      this.data.activeProject.id,
      lineage,
      preferredRootId,
      canLocate ? "wufu" : "window",
    );
  },

  onSearchInput(e) {
    const keyword = String((e.detail && e.detail.value) || "").trim();
    this.setData({ searchKeyword: keyword });
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
    }
    if (!keyword) {
      this._searchSeq += 1;
      this.setData({ searchResults: [], searching: false });
      return;
    }
    this._searchTimer = setTimeout(() => {
      this._searchTimer = null;
      this.runSearch(keyword);
    }, 280);
  },

  async runSearch(keyword) {
    if (!this.data.activeProject) return;
    const seq = ++this._searchSeq;
    this.setData({ searching: true });
    try {
      const res = await authedGet(
        `/api/v1/projects/${this.data.activeProject.id}/persons`,
        { q: keyword, limit: 12 },
      );
      if (seq !== this._searchSeq) return;
      this.setData({
        searchResults: (res && res.persons) || [],
        searching: false,
      });
    } catch (_) {
      if (seq !== this._searchSeq) return;
      this.setData({ searchResults: [], searching: false });
    }
  },

  onClearSearch() {
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
    }
    this._searchSeq += 1;
    this.setData({ searchKeyword: "", searchResults: [], searching: false });
  },

  async onSelectSearchResult(e) {
    const dataset = (e.currentTarget && e.currentTarget.dataset) || {};
    const personId = dataset.id;
    const targetLineageId = dataset.lineageid;
    if (!personId || !this.data.activeProject) return;

    let lineage = this.data.activeLineage;
    if (targetLineageId && (!lineage || lineage.id !== targetLineageId)) {
      const lIdx = this.data.lineages.findIndex(
        (l) => l.id === targetLineageId,
      );
      if (lIdx >= 0) {
        lineage = this.data.lineages[lIdx];
        setActiveLineageId(lineage.id);
        this.setData({
          lineageIndex: lIdx,
          activeLineage: lineage,
          canLocateSelf: canLocateSelfInLineage(this.data.boundPerson, lineage),
        });
      }
    }
    if (!lineage) return;

    this.setData({ searchResults: [] });
    await this.loadSubtreeForLineage(
      this.data.activeProject.id,
      lineage,
      personId,
      "window",
    );
    this.openPersonDetail(personId);
  },

  async onLocateMe() {
    const bound = this.data.boundPerson;
    const lineage = this.data.activeLineage;
    if (
      !canLocateSelfInLineage(bound, lineage) ||
      !this.data.activeProject
    ) {
      return;
    }
    await this.loadSubtreeForLineage(
      this.data.activeProject.id,
      lineage,
      bound.personId,
      "wufu",
    );
  },

  onCanvasChange(e) {
    if (e && e.detail) {
      this._currentX = Number(e.detail.x) || 0;
      this._currentY = Number(e.detail.y) || 0;
      this._syncFloatingRuler(false);
    }
  },

  onCanvasScale(e) {
    if (e && e.detail) {
      this._currentX = Number(e.detail.x) || 0;
      this._currentY = Number(e.detail.y) || 0;
      const s = Number(e.detail.scale);
      if (Number.isFinite(s) && s > 0) {
        this._currentScale = s;
      }
      this._syncZoomControls();
      this._syncFloatingRuler(false);
    }
  },

  /** 工具条缩放状态（百分比与边界禁用态），与 Web CanvasToolbar 同口径。 */
  _syncZoomControls() {
    const state = computeZoomControlState(this._currentScale);
    if (
      state.zoomPercent === this.data.zoomPercent &&
      state.canZoomIn === this.data.canZoomIn &&
      state.canZoomOut === this.data.canZoomOut
    ) {
      return;
    }
    this.setData(state);
  },

  onZoomIn() {
    const next = Math.min(
      ZOOM_SCALE_MAX,
      Number((this._currentScale + 0.2).toFixed(2)),
    );
    this._currentScale = next;
    this.setData({ scaleValue: next });
    this._syncZoomControls();
    this._syncFloatingRuler(false);
  },

  onZoomOut() {
    const next = Math.max(
      ZOOM_SCALE_MIN,
      Number((this._currentScale - 0.2).toFixed(2)),
    );
    this._currentScale = next;
    this.setData({ scaleValue: next });
    this._syncZoomControls();
    this._syncFloatingRuler(false);
  },

  /** 恢复 100% 缩放（对应 Web 点击缩放百分比按钮）。 */
  onZoomReset() {
    this._currentScale = 1;
    this.setData({ scaleValue: 1 });
    this._syncZoomControls();
    this._syncFloatingRuler(false);
  },

  _panToPerson(personId) {
    const pos = this._personToUnitMap[personId];
    if (!pos) return;
    const isHorizontal = this.data.viewMode === "horizontal";
    const targetX = isHorizontal
      ? Math.min(0, Math.round(48 - pos.x + Math.round(H_CARD_WIDTH / 2)))
      : Math.min(0, Math.round(this._viewportWidth / 2 - pos.x));
    const targetY = Math.min(
      0,
      Math.round(this._viewportHeight * 0.38 - pos.y),
    );
    this.setData(
      {
        viewX: this._currentX,
        viewY: this._currentY,
        scaleValue: this._currentScale,
      },
      () => {
        this._currentX = targetX;
        this._currentY = targetY;
        this._currentScale = 1;
        this.setData({
          viewX: targetX,
          viewY: targetY,
          scaleValue: 1,
        });
        this._syncZoomControls();
        this._syncFloatingRuler(true);
      },
    );
  },

  onResetView() {
    const pos = this._personToUnitMap[this.data.focusPersonId];
    const isHorizontal = this.data.viewMode === "horizontal";
    const targetX = pos ? pos.x : this.data.canvasWidth / 2;
    const targetY = pos ? pos.y : 160;
    const resetX = isHorizontal
      ? pos
        ? Math.min(0, Math.round(48 - pos.x + Math.round(H_CARD_WIDTH / 2)))
        : 0
      : Math.min(0, Math.round(this._viewportWidth / 2 - targetX));
    const resetY = Math.min(
      0,
      Math.round(this._viewportHeight * 0.38 - targetY),
    );
    this.setData(
      {
        viewX: this._currentX,
        viewY: this._currentY,
        scaleValue: this._currentScale,
      },
      () => {
        this._currentX = resetX;
        this._currentY = resetY;
        this._currentScale = 1;
        this.setData({
          viewX: resetX,
          viewY: resetY,
          scaleValue: 1,
        });
        this._syncZoomControls();
        this._syncFloatingRuler(true);
      },
    );
  },

  onTapPerson(e) {
    const personId = e.currentTarget && e.currentTarget.dataset.id;
    if (!personId) return;
    this.openPersonDetail(personId);
  },

  onTapFamilyMember(e) {
    const memberId = e.currentTarget && e.currentTarget.dataset.id;
    if (!memberId || !this._personMap[memberId]) return;
    this.openPersonDetail(memberId);
    this._panToPerson(memberId);
  },

  openPersonDetail(personId) {
    const person = this._personMap[personId];
    if (!person) return;
    // 卡片名与 Web 同口径：谱系姓氏优先，其次家族姓氏（ADR-0071 / ADR-0085）。
    const clanSurname =
      (this.data.activeLineage && this.data.activeLineage.surname) ||
      (this.data.activeProject && this.data.activeProject.surname) ||
      "";
    const topology = this._topology;
    const isAttachedSpouse = topology
      ? isAttachedSpouseNode(topology, personId)
      : false;
    const { displayName: detailDisplayName } = resolveCardName(
      person,
      isAttachedSpouse,
      clanSurname,
    );
    const gen = this._generationMap[personId];
    const generationLabel = gen ? toChineseGeneration(gen) : "";
    const boundId =
      (this.data.boundPerson && this.data.boundPerson.personId) || "";
    const kinshipResult =
      boundId && topology
        ? computeKinshipTitle({
            graphIndex: topology,
            personsById: topology.personById,
            selfPersonId: boundId,
            targetPersonId: personId,
          })
        : null;
    const kinship = kinshipResult ? kinshipResult.title : "";
    const lifeParts = [];
    if (person.birthYear) lifeParts.push(`${person.birthYear}年生`);
    if (person.deathYear) lifeParts.push(`${person.deathYear}年卒`);
    else if (person.isLiving === false) lifeParts.push("已故");
    else lifeParts.push("健在");
    // 与 Web 身份卡的年龄口径一致：仅当生卒年齐备时计算，异常年差（>130）不展示。
    let detailAgeLabel = "";
    if (person.birthYear && person.deathYear) {
      const age = person.deathYear - person.birthYear;
      if (age >= 0 && age <= 130) {
        detailAgeLabel = `享年 ${age} 岁`;
        lifeParts.push(detailAgeLabel);
      }
    }
    const rankBadge =
      person.relationTitle || (isAttachedSpouse ? "配" : "");

    const family = buildPersonFamilyGroups(personId, topology, clanSurname);
    const hasDetailFamily =
      family.parents.length > 0 ||
      family.spouses.length > 0 ||
      family.children.length > 0;

    const myRole = this.data.myRole;
    const editable = canEditPerson(myRole, this.data.boundPerson, personId);
    const addable = canAddRelative(myRole);

    this.setData({
      detailVisible: true,
      detailPerson: person,
      detailDisplayName,
      detailTone: getPersonTone(person),
      detailSealChar: getPersonSealChar(detailDisplayName),
      detailGeneration: generationLabel,
      detailLifespan: formatGregorianLifespan(person),
      detailSexLabel: SEX_LABELS[person.sex] || "未知",
      detailLifeText: lifeParts.join(" · "),
      detailAgeLabel,
      detailBiography: formatPersonBiography(person, generationLabel),
      detailKinship: kinship,
      detailRankBadge: rankBadge,
      detailIsSelf: boundId === personId,
      detailFamily: family,
      hasDetailFamily,
      canBindAsMe: !boundId && person.isLiving !== false,
      canEditDetail: editable,
      canAddDetailRelative: addable,
      isEditingSelfOnly: myRole === "viewer" && editable,
      bindingSubmitting: false,
      bindSmsMode: false,
      bindSmsCode: "",
    });
  },

  onCloseDetail() {
    this.setData({ detailVisible: false, bindSmsMode: false, bindSmsCode: "" });
  },

  async onRecenterOnDetail() {
    const person = this.data.detailPerson;
    if (!person || !this.data.activeProject || !this.data.activeLineage) return;
    this.setData({ detailVisible: false });
    const bound = this.data.boundPerson;
    const isMe = Boolean(bound && bound.personId === person.id);
    await this.loadSubtreeForLineage(
      this.data.activeProject.id,
      this.data.activeLineage,
      person.id,
      isMe ? "wufu" : "window",
    );
  },

  // ---- Edit Person Flow (owner/editor any person; viewer self-only) ----

  async onOpenEditModal() {
    const person = this.data.detailPerson;
    const project = this.data.activeProject;
    if (!person || !project || !this.data.canEditDetail) return;

    this.setData({
      editModalVisible: true,
      editLoading: true,
      editLoadFailed: false,
      editSubmitting: false,
      editForm: {
        displayName: person.displayName || "",
        surname: person.surname || "",
        sex: person.sex || "unknown",
        isLiving: person.isLiving !== false,
        birthYear: person.birthYear != null ? String(person.birthYear) : "",
        deathYear: person.deathYear != null ? String(person.deathYear) : "",
        generationWord: person.generationWord || "",
        relationTitle: person.relationTitle || "",
        biography: person.biography || "",
      },
    });

    try {
      const res = await authedGet(
        `/api/v1/projects/${project.id}/persons/${person.id}`,
      );
      const full = (res && res.person) || person;
      this._editPersonDetail = full;
      this.setData({
        editLoading: false,
        editForm: {
          displayName: full.displayName || "",
          surname: full.surname || "",
          sex: full.sex || "unknown",
          isLiving: full.isLiving !== false,
          birthYear: full.birthYear != null ? String(full.birthYear) : "",
          deathYear: full.deathYear != null ? String(full.deathYear) : "",
          generationWord: full.generationWord || "",
          relationTitle: full.relationTitle || "",
          biography: full.biography || "",
        },
      });
    } catch (err) {
      this._editPersonDetail = null;
      this.setData({ editLoading: false, editLoadFailed: true });
      wx.showToast({
        title: (err && err.message) || "加载最新资料失败，请关闭重试",
        icon: "none",
      });
    }
  },

  onCloseEditModal() {
    this.setData({ editModalVisible: false, editSubmitting: false });
  },

  onEditFieldInput(e) {
    const field = e.currentTarget && e.currentTarget.dataset.field;
    if (!field) return;
    const val = (e.detail && e.detail.value) || "";
    this.setData({ [`editForm.${field}`]: val });
  },

  onEditSexSelect(e) {
    const sex = e.currentTarget && e.currentTarget.dataset.sex;
    if (!sex) return;
    this.setData({ "editForm.sex": sex });
  },

  onEditLivingChange(e) {
    const isLiving = Boolean(e.detail && e.detail.value);
    this.setData({
      "editForm.isLiving": isLiving,
      "editForm.deathYear": isLiving ? "" : this.data.editForm.deathYear,
    });
  },

  async onSubmitEditPerson() {
    const project = this.data.activeProject;
    const lineage = this.data.activeLineage;
    const detail = this._editPersonDetail || this.data.detailPerson;
    if (!project || !lineage || !detail || this.data.editSubmitting || this.data.editLoadFailed) return;

    const displayName = String(this.data.editForm.displayName || "").trim();
    if (!displayName) {
      wx.showToast({ title: "请输入姓名", icon: "none" });
      return;
    }

    this.setData({ editSubmitting: true });
    try {
      const payload = buildEditPersonAggregatePayload(
        detail,
        this.data.editForm,
      );
      await authedMutate(
        "PUT",
        `/api/v1/projects/${project.id}/persons/${detail.id}/aggregate`,
        payload,
      );
      this.setData({ editModalVisible: false, editSubmitting: false });
      wx.showToast({ title: "资料已保存", icon: "success" });
      await this.loadSubtreeForLineage(
        project.id,
        lineage,
        this.data.focusPersonId || detail.id,
      );
      if (this._personMap[detail.id]) {
        this.openPersonDetail(detail.id);
      }
    } catch (err) {
      this.setData({ editSubmitting: false });
      wx.showToast({
        title: (err && err.message) || "保存失败，请重试",
        icon: "none",
      });
    }
  },

  // ---- Add Relative / Progenitor Flow (owner/editor only) ----

  onOpenAddRelativeModal() {
    const person = this.data.detailPerson;
    if (!person || !this.data.canAddDetailRelative) return;
    const defaultSurname =
      person.surname ||
      (this.data.activeLineage && this.data.activeLineage.surname) ||
      (this.data.activeProject && this.data.activeProject.surname) ||
      "";
    this.setData({
      addModalVisible: true,
      addModalMode: "relative",
      addRelativeRole: "son",
      addSubmitting: false,
      addForm: {
        displayName: "",
        surname: defaultSurname,
        sex: "male",
        isLiving: true,
        birthYear: "",
        deathYear: "",
        generationWord: "",
        relationTitle: "",
        biography: "",
      },
    });
  },

  onOpenAddProgenitorModal() {
    if (!this.data.canAddPerson || !this.data.activeLineage) return;
    const defaultSurname =
      (this.data.activeLineage && this.data.activeLineage.surname) ||
      (this.data.activeProject && this.data.activeProject.surname) ||
      "";
    this.setData({
      addModalVisible: true,
      addModalMode: "progenitor",
      addSubmitting: false,
      addForm: {
        displayName: "",
        surname: defaultSurname,
        sex: "male",
        isLiving: false,
        birthYear: "",
        deathYear: "",
        generationWord: "",
        relationTitle: "始祖",
        biography: "",
      },
    });
  },

  onCloseAddModal() {
    this.setData({ addModalVisible: false, addSubmitting: false });
  },

  onSelectRelativeRole(e) {
    const role = e.currentTarget && e.currentTarget.dataset.role;
    if (!role) return;
    const found = RELATIVE_ROLES.find((r) => r.key === role);
    const updates = { addRelativeRole: role };
    if (found && found.defaultSex !== "unknown") {
      updates["addForm.sex"] = found.defaultSex;
    }
    this.setData(updates);
  },

  onAddFieldInput(e) {
    const field = e.currentTarget && e.currentTarget.dataset.field;
    if (!field) return;
    const val = (e.detail && e.detail.value) || "";
    this.setData({ [`addForm.${field}`]: val });
  },

  onAddSexSelect(e) {
    const sex = e.currentTarget && e.currentTarget.dataset.sex;
    if (!sex) return;
    this.setData({ "addForm.sex": sex });
  },

  onAddLivingChange(e) {
    const isLiving = Boolean(e.detail && e.detail.value);
    this.setData({
      "addForm.isLiving": isLiving,
      "addForm.deathYear": isLiving ? "" : this.data.addForm.deathYear,
    });
  },

  async onSubmitAddPerson() {
    const project = this.data.activeProject;
    const lineage = this.data.activeLineage;
    if (!project || !lineage || this.data.addSubmitting) return;

    const displayName = String(this.data.addForm.displayName || "").trim();
    if (!displayName) {
      wx.showToast({ title: "请输入姓名", icon: "none" });
      return;
    }

    this.setData({ addSubmitting: true });
    try {
      let focusId = this.data.focusPersonId;
      if (this.data.addModalMode === "progenitor") {
        const body = buildCreateProgenitorPayload(lineage.id, this.data.addForm);
        const res = await authedMutate(
          "POST",
          `/api/v1/projects/${project.id}/persons`,
          body,
        );
        focusId = (res && res.person && res.person.id) || focusId;
      } else {
        const anchor = this.data.detailPerson;
        if (!anchor) {
          this.setData({ addSubmitting: false });
          return;
        }
        const payload = buildCreateRelativePayload(
          anchor.id,
          this.data.addRelativeRole,
          this.data.addForm,
          lineage.id,
        );
        await authedMutate(
          "POST",
          `/api/v1/projects/${project.id}/relatives`,
          payload,
        );
        focusId = anchor.id;
      }

      this.setData({
        addModalVisible: false,
        addSubmitting: false,
        detailVisible: false,
      });
      wx.showToast({ title: "添加成功", icon: "success" });
      await this.loadSubtreeForLineage(project.id, lineage, focusId);
    } catch (err) {
      this.setData({ addSubmitting: false });
      wx.showToast({
        title: (err && err.message) || "添加失败，请重试",
        icon: "none",
      });
    }
  },

  // ---- Self Binding Flow (ADR-0077) ----

  async _finishBinding(person, boundPerson) {
    const resolved = boundPerson || {
      personId: person.id,
      lineageId: person.lineageId,
      displayName: person.displayName,
    };
    const canLocate = canLocateSelfInLineage(resolved, this.data.activeLineage);
    const editable = canEditPerson(this.data.myRole, resolved, person.id);
    this.setData({
      boundPerson: resolved,
      canLocateSelf: canLocate,
      canBindAsMe: false,
      canEditDetail: editable,
      isEditingSelfOnly: this.data.myRole === "viewer" && editable,
      detailKinship: "本人",
      bindingSubmitting: false,
      bindSmsMode: false,
      bindSmsCode: "",
    });
    wx.showToast({ title: "已绑定为本人", icon: "success" });
    if (this.data.activeProject && this.data.activeLineage && canLocate) {
      await this.loadSubtreeForLineage(
        this.data.activeProject.id,
        this.data.activeLineage,
        resolved.personId,
        "wufu",
      );
    } else {
      this._applyLayout(
        this.data.focusPersonId || person.id,
        this.data.hasMoreAncestors,
        this.data.hasMoreDescendants,
      );
    }
  },

  async onBindAsMe() {
    const person = this.data.detailPerson;
    const project = this.data.activeProject;
    if (!person || !project || this.data.bindingSubmitting) return;

    if (project.myRole === "viewer") {
      this.setData({ bindSmsMode: true });
      return;
    }

    this.setData({ bindingSubmitting: true });
    try {
      const res = await authedMutate(
        "PUT",
        `/api/v1/projects/${project.id}/person-binding`,
        { personId: person.id },
      );
      await this._finishBinding(person, res && res.boundPerson);
    } catch (err) {
      this.setData({ bindingSubmitting: false });
      wx.showToast({
        title: (err && err.message) || "绑定失败，请重试",
        icon: "none",
      });
    }
  },

  onBindSmsCodeInput(e) {
    const code = String((e.detail && e.detail.value) || "")
      .replace(/\D/g, "")
      .slice(0, 6);
    this.setData({ bindSmsCode: code });
  },

  async onSendBindSms() {
    const person = this.data.detailPerson;
    const project = this.data.activeProject;
    if (
      !person ||
      !project ||
      this.data.bindSmsSending ||
      this.data.bindSmsCooldown > 0
    ) {
      return;
    }
    this.setData({ bindSmsSending: true });
    try {
      await authedMutate(
        "POST",
        `/api/v1/projects/${project.id}/person-binding/sms/send`,
        { personId: person.id },
      );
      wx.showToast({ title: "验证码已发送至预留手机", icon: "none" });
      this._bindSmsExpiresAt = Date.now() + 60 * 1000;
      this._syncSmsCooldown();
    } catch (err) {
      wx.showToast({
        title: (err && err.message) || "发送失败，请确认谱中已预留手机号",
        icon: "none",
      });
    } finally {
      this.setData({ bindSmsSending: false });
    }
  },

  async onVerifyBindSms() {
    const person = this.data.detailPerson;
    const project = this.data.activeProject;
    if (!person || !project || this.data.bindingSubmitting) return;
    if (!/^\d{6}$/.test(this.data.bindSmsCode)) {
      wx.showToast({ title: "请输入 6 位短信验证码", icon: "none" });
      return;
    }
    this.setData({ bindingSubmitting: true });
    try {
      const res = await authedMutate(
        "POST",
        `/api/v1/projects/${project.id}/person-binding/sms/verify`,
        { personId: person.id, code: this.data.bindSmsCode },
      );
      await this._finishBinding(person, res && res.boundPerson);
    } catch (err) {
      this.setData({ bindingSubmitting: false });
      wx.showToast({
        title: (err && err.message) || "验证失败，请重试",
        icon: "none",
      });
    }
  },

  onGoToMe() {
    wx.switchTab({ url: "/pages/me/index" });
  },

  noop() {},
});
