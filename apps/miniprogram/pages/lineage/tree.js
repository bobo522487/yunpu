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
  formatGregorianLifespan,
  buildTreeLayout,
  buildHorizontalTreeLayout,
  buildPersonFamilyGroups,
  canLocateSelfInLineage,
  resolveOrientationViewMode,
  computeSimpleKinshipLabel,
  formatPersonBiography,
} = require("../../lib/tree-layout");
const {
  applyPageTheme,
  subscribeThemeChange,
} = require("../../lib/theme");

const SEX_LABELS = {
  male: "男",
  female: "女",
  other: "其他",
  unknown: "未知",
};

Page({
  data: {
    themePreset: "default",
    colorScheme: "light",
    themeClass: "theme-default theme-light",

    authState: "loading", // loading | guest | ready
    loadingTree: false,
    errorMsg: "",

    projects: [],
    projectIndex: 0,
    activeProject: null,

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
    generationRuler: [],
    canvasWidth: 375,
    canvasHeight: 520,
    viewX: 0,
    viewY: 0,
    scaleValue: 1,
    hasMoreAncestors: false,
    hasMoreDescendants: false,
    focusPersonId: "",

    // Search
    searchKeyword: "",
    searchResults: [],
    searching: false,

    // Read-only person detail bottom sheet (Web PersonDetailPanel parity)
    detailVisible: false,
    detailPerson: null,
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
    bindingSubmitting: false,

    // Viewer SMS self-binding (ADR-0077)
    bindSmsMode: false,
    bindSmsCode: "",
    bindSmsSending: false,
    bindSmsCooldown: 0,
  },

  _rawPersons: [],
  _rawRelations: [],
  _personMap: {},
  _generationMap: {},
  _personToUnitMap: {},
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

  onLoad() {
    this._syncViewportMetrics();
    this._unsubTheme = subscribeThemeChange(() => {
      applyPageTheme(this, { isTabPage: true });
    });
  },

  onShow() {
    applyPageTheme(this, { isTabPage: true });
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
    this._viewportWidth = w;
    this._rawWindowHeight = h;
    this._viewportHeight = Math.max(240, h - (isLandscape ? 56 : 112));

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
      this._viewportHeight = Math.max(240, h - (isLandscape ? 56 : 112));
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
    this._personMap = {};
    this._generationMap = {};
    this._personToUnitMap = {};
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
  },

  async bootstrap() {
    const session = await ensureMiniProgramSession();
    if (!session.authenticated) {
      this.setData({ authState: "guest", errorMsg: "" });
      wx.setNavigationBarTitle({ title: "云谱" });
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
          lineages: [],
          activeLineage: null,
          canLocateSelf: false,
          units: [],
          horizontalRows: [],
          connectors: [],
          generationRuler: [],
        });
        wx.setNavigationBarTitle({ title: "云谱" });
        return;
      }

      const savedProjectId = getActiveProjectId();
      let idx = projects.findIndex((p) => p.id === savedProjectId);
      if (idx < 0) idx = 0;
      const activeProject = projects[idx];
      if (activeProject.id !== savedProjectId) {
        setActiveProjectId(activeProject.id);
      }

      wx.setNavigationBarTitle({ title: activeProject.name || "云谱" });
      this.setData({
        projects,
        projectIndex: idx,
        activeProject,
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
    this.setData({ loadingTree: true, errorMsg: "", searchResults: [] });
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
          generationRuler: [],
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

      this.setData({
        lineages,
        lineageIndex: lIdx,
        activeLineage,
        boundPerson,
        canLocateSelf: canLocateSelfInLineage(boundPerson, activeLineage),
      });

      const preferredRootId =
        boundPerson && boundPerson.lineageId === activeLineage.id
          ? boundPerson.personId
          : "";
      await this.loadSubtreeForLineage(
        projectId,
        activeLineage,
        preferredRootId,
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
    };

    const isHorizontal = mode === "horizontal";
    const layout = isHorizontal
      ? buildHorizontalTreeLayout(
          this._rawPersons,
          this._rawRelations,
          layoutOptions,
        )
      : buildTreeLayout(this._rawPersons, this._rawRelations, layoutOptions);

    this._generationMap = layout.generationMap;
    this._personToUnitMap = layout.personToUnitMap;

    const viewX = isHorizontal
      ? Math.min(0, Math.round(48 - layout.focusPoint.x + Math.round(H_CARD_WIDTH / 2)))
      : Math.min(0, Math.round(this._viewportWidth / 2 - layout.focusPoint.x));
    const viewY = Math.min(
      0,
      Math.round(this._viewportHeight * 0.35 - layout.focusPoint.y),
    );
    this._currentX = viewX;
    this._currentY = viewY;
    this._currentScale = 1;

    this.setData({
      viewMode: mode,
      units: isHorizontal ? [] : layout.units,
      horizontalRows: isHorizontal ? layout.rows : [],
      connectors: layout.connectors,
      generationRuler: isHorizontal ? [] : layout.generationRuler,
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
  },

  async loadSubtreeForLineage(projectId, lineage, rootPersonId) {
    this.setData({ loadingTree: true, errorMsg: "" });
    try {
      let targetRootId = rootPersonId;
      if (!targetRootId) {
        const listPayload = await authedGet(
          `/api/v1/projects/${projectId}/persons`,
          { lineageId: lineage.id, limit: 1 },
        );
        const first =
          listPayload &&
          Array.isArray(listPayload.persons) &&
          listPayload.persons[0];
        if (!first) {
          this._resetTreeData();
          this.setData({
            units: [],
            horizontalRows: [],
            connectors: [],
            generationRuler: [],
            loadingTree: false,
          });
          return;
        }
        targetRootId = first.id;
      }

      const sub = await authedGet(`/api/v1/projects/${projectId}/subgraph`, {
        rootPersonId: targetRootId,
        upDepth: 3,
        downDepth: 4,
        limit: 150,
      });

      const persons = (sub && sub.persons) || [];
      const relations = (sub && sub.relations) || [];
      this._rawPersons = persons;
      this._rawRelations = relations;
      this._personMap = {};
      for (const p of persons) {
        this._personMap[p.id] = p;
      }

      this._applyLayout(
        targetRootId,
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
        errorMsg: (err && err.message) || "加载世系树失败",
      });
    }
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

  onProjectChange(e) {
    const idx = Number(e.detail && e.detail.value);
    const project = this.data.projects[idx];
    if (!project) return;
    setActiveProjectId(project.id);
    wx.setNavigationBarTitle({ title: project.name || "云谱" });
    this.setData({
      projectIndex: idx,
      activeProject: project,
      searchKeyword: "",
      searchResults: [],
    });
    this.loadProjectContext(project.id);
  },

  onLineageChange(e) {
    const idx = Number(e.detail && e.detail.value);
    const lineage = this.data.lineages[idx];
    if (!lineage || !this.data.activeProject) return;
    setActiveLineageId(lineage.id);
    this.setData({
      lineageIndex: idx,
      activeLineage: lineage,
      canLocateSelf: canLocateSelfInLineage(this.data.boundPerson, lineage),
      searchKeyword: "",
      searchResults: [],
    });
    const bound = this.data.boundPerson;
    const preferredRootId =
      bound && bound.lineageId === lineage.id ? bound.personId : "";
    this.loadSubtreeForLineage(
      this.data.activeProject.id,
      lineage,
      preferredRootId,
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
    );
  },

  onCanvasChange(e) {
    if (e && e.detail) {
      this._currentX = Number(e.detail.x) || 0;
      this._currentY = Number(e.detail.y) || 0;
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
    }
  },

  onZoomIn() {
    const next = Math.min(
      1.8,
      Number((this._currentScale + 0.2).toFixed(2)),
    );
    this._currentScale = next;
    this.setData({ scaleValue: next });
  },

  onZoomOut() {
    const next = Math.max(
      0.45,
      Number((this._currentScale - 0.2).toFixed(2)),
    );
    this._currentScale = next;
    this.setData({ scaleValue: next });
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
      Math.round(this._viewportHeight * 0.35 - pos.y),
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
      Math.round(this._viewportHeight * 0.35 - targetY),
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
    const gen = this._generationMap[personId];
    const generationLabel =
      !this.data.hasMoreAncestors && gen ? toChineseGeneration(gen) : "";
    const boundId =
      (this.data.boundPerson && this.data.boundPerson.personId) || "";
    const kinship = boundId
      ? computeSimpleKinshipLabel(
          boundId,
          personId,
          this._rawPersons,
          this._rawRelations,
        )
      : "";
    const lifeParts = [];
    if (person.birthYear) lifeParts.push(`${person.birthYear}年生`);
    if (person.deathYear) lifeParts.push(`${person.deathYear}年卒`);
    else if (person.isLiving === false) lifeParts.push("已故");
    else lifeParts.push("健在");

    const family = buildPersonFamilyGroups(
      personId,
      this._rawPersons,
      this._rawRelations,
    );
    const hasDetailFamily =
      family.parents.length > 0 ||
      family.spouses.length > 0 ||
      family.children.length > 0;

    this.setData({
      detailVisible: true,
      detailPerson: person,
      detailTone: getPersonTone(person),
      detailSealChar: getPersonSealChar(person.displayName),
      detailGeneration: generationLabel,
      detailLifespan: formatGregorianLifespan(person),
      detailSexLabel: SEX_LABELS[person.sex] || "未知",
      detailLifeText: lifeParts.join(" · "),
      detailBiography: formatPersonBiography(person, generationLabel),
      detailKinship: kinship,
      detailFamily: family,
      hasDetailFamily,
      canBindAsMe: !boundId && person.isLiving !== false,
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
    await this.loadSubtreeForLineage(
      this.data.activeProject.id,
      this.data.activeLineage,
      person.id,
    );
  },

  _finishBinding(person, boundPerson) {
    const resolved = boundPerson || {
      personId: person.id,
      lineageId: person.lineageId,
      displayName: person.displayName,
    };
    this.setData({
      boundPerson: resolved,
      canLocateSelf: canLocateSelfInLineage(resolved, this.data.activeLineage),
      canBindAsMe: false,
      detailKinship: "本人",
      bindingSubmitting: false,
      bindSmsMode: false,
      bindSmsCode: "",
    });
    this._applyLayout(
      this.data.focusPersonId || person.id,
      this.data.hasMoreAncestors,
      this.data.hasMoreDescendants,
    );
    wx.showToast({ title: "已绑定为本人", icon: "success" });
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
      this._finishBinding(person, res && res.boundPerson);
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
      this._finishBinding(person, res && res.boundPerson);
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
