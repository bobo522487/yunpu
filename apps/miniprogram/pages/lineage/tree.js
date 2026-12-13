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
  toChineseGeneration,
  getPersonSealChar,
  buildTreeLayout,
  computeSimpleKinshipLabel,
  formatPersonBiography,
} = require("../../lib/tree-layout");

const SEX_LABELS = {
  male: "男",
  female: "女",
  other: "其他",
  unknown: "未知",
};

Page({
  data: {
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
    scrollTitle: "",

    // Tree layout view model
    units: [],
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

    // Read-only person detail bottom sheet
    detailVisible: false,
    detailPerson: null,
    detailSealChar: "",
    detailGeneration: "",
    detailSexLabel: "",
    detailLifeText: "",
    detailBiography: "",
    detailKinship: "",
    canBindAsMe: false,
    bindingSubmitting: false,
  },

  _rawPersons: [],
  _rawRelations: [],
  _personMap: {},
  _generationMap: {},
  _personToUnitMap: {},
  _viewportWidth: 375,
  _viewportHeight: 520,
  _searchTimer: null,

  onLoad() {
    try {
      const info = wx.getWindowInfo
        ? wx.getWindowInfo()
        : wx.getSystemInfoSync();
      this._viewportWidth = (info && info.windowWidth) || 375;
      this._viewportHeight = Math.max(
        360,
        ((info && info.windowHeight) || 640) - 130,
      );
    } catch (_) {
      this._viewportWidth = 375;
      this._viewportHeight = 520;
    }
  },

  onShow() {
    this.bootstrap();
  },

  onUnload() {
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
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
        this.setData({
          projects: [],
          activeProject: null,
          lineages: [],
          activeLineage: null,
          units: [],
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
        scrollTitle: activeProject.hallName || activeProject.name || "云谱",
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
        this.setData({
          lineages: [],
          activeLineage: null,
          boundPerson,
          units: [],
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

      const scrollTitle =
        activeLineage.hallName ||
        (this.data.activeProject && this.data.activeProject.hallName) ||
        activeLineage.name ||
        (this.data.activeProject && this.data.activeProject.name) ||
        "云谱";

      this.setData({
        lineages,
        lineageIndex: lIdx,
        activeLineage,
        boundPerson,
        scrollTitle,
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
          this._rawPersons = [];
          this._rawRelations = [];
          this.setData({
            units: [],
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

      const boundPersonId =
        (this.data.boundPerson && this.data.boundPerson.personId) || "";
      const layout = buildTreeLayout(persons, relations, {
        focusPersonId: targetRootId,
        boundPersonId,
        startGeneration: (lineage && lineage.startGeneration) || 1,
      });

      this._generationMap = layout.generationMap;
      this._personToUnitMap = layout.personToUnitMap;

      const viewX = Math.min(
        0,
        Math.round(this._viewportWidth / 2 - layout.focusPoint.x),
      );
      const viewY = Math.min(
        0,
        Math.round(this._viewportHeight * 0.35 - layout.focusPoint.y),
      );

      this.setData({
        units: layout.units,
        connectors: layout.connectors,
        generationRuler: layout.generationRuler,
        canvasWidth: layout.width,
        canvasHeight: layout.height,
        viewX,
        viewY,
        scaleValue: 1,
        focusPersonId: targetRootId,
        hasMoreAncestors: Boolean(sub && sub.hasMoreAncestors),
        hasMoreDescendants: Boolean(sub && sub.hasMoreDescendants),
        loadingTree: false,
      });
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
      scrollTitle:
        lineage.hallName ||
        this.data.activeProject.hallName ||
        lineage.name ||
        "云谱",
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
    if (this._searchTimer) clearTimeout(this._searchTimer);
    if (!keyword) {
      this.setData({ searchResults: [], searching: false });
      return;
    }
    this._searchTimer = setTimeout(() => {
      this.runSearch(keyword);
    }, 280);
  },

  async runSearch(keyword) {
    if (!this.data.activeProject) return;
    this.setData({ searching: true });
    try {
      const query = { q: keyword, limit: 12 };
      if (this.data.activeLineage) {
        query.lineageId = this.data.activeLineage.id;
      }
      const res = await authedGet(
        `/api/v1/projects/${this.data.activeProject.id}/persons`,
        query,
      );
      this.setData({
        searchResults: (res && res.persons) || [],
        searching: false,
      });
    } catch (_) {
      this.setData({ searchResults: [], searching: false });
    }
  },

  onClearSearch() {
    this.setData({ searchKeyword: "", searchResults: [], searching: false });
  },

  async onSelectSearchResult(e) {
    const personId = e.currentTarget && e.currentTarget.dataset.id;
    if (!personId || !this.data.activeProject || !this.data.activeLineage) {
      return;
    }
    this.setData({ searchResults: [] });
    await this.loadSubtreeForLineage(
      this.data.activeProject.id,
      this.data.activeLineage,
      personId,
    );
    this.openPersonDetail(personId);
  },

  async onLocateMe() {
    const bound = this.data.boundPerson;
    if (!bound || !this.data.activeProject) {
      wx.showToast({
        title: "尚未绑定本人，点选人物后可绑定",
        icon: "none",
      });
      return;
    }
    let lineage = this.data.activeLineage;
    if (bound.lineageId && (!lineage || lineage.id !== bound.lineageId)) {
      const lIdx = this.data.lineages.findIndex(
        (l) => l.id === bound.lineageId,
      );
      if (lIdx >= 0) {
        lineage = this.data.lineages[lIdx];
        setActiveLineageId(lineage.id);
        this.setData({ lineageIndex: lIdx, activeLineage: lineage });
      }
    }
    if (!lineage) return;
    await this.loadSubtreeForLineage(
      this.data.activeProject.id,
      lineage,
      bound.personId,
    );
  },

  onZoomIn() {
    const next = Math.min(1.8, Number((this.data.scaleValue + 0.2).toFixed(2)));
    this.setData({ scaleValue: next });
  },

  onZoomOut() {
    const next = Math.max(
      0.45,
      Number((this.data.scaleValue - 0.2).toFixed(2)),
    );
    this.setData({ scaleValue: next });
  },

  onResetView() {
    const pos = this._personToUnitMap[this.data.focusPersonId];
    const targetX = pos ? pos.x : this.data.canvasWidth / 2;
    const targetY = pos ? pos.y : 160;
    this.setData({
      scaleValue: 1,
      viewX: Math.min(0, Math.round(this._viewportWidth / 2 - targetX)),
      viewY: Math.min(0, Math.round(this._viewportHeight * 0.35 - targetY)),
    });
  },

  onTapPerson(e) {
    const personId = e.currentTarget && e.currentTarget.dataset.id;
    if (!personId) return;
    this.openPersonDetail(personId);
  },

  openPersonDetail(personId) {
    const person = this._personMap[personId];
    if (!person) return;
    const gen = this._generationMap[personId];
    const generationLabel = gen ? toChineseGeneration(gen) : "";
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

    this.setData({
      detailVisible: true,
      detailPerson: person,
      detailSealChar: getPersonSealChar(person.displayName),
      detailGeneration: generationLabel,
      detailSexLabel: SEX_LABELS[person.sex] || "未知",
      detailLifeText: lifeParts.join(" · "),
      detailBiography: formatPersonBiography(person, generationLabel),
      detailKinship: kinship,
      canBindAsMe: !boundId && person.isLiving !== false,
      bindingSubmitting: false,
    });
  },

  onCloseDetail() {
    this.setData({ detailVisible: false });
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

  async onBindAsMe() {
    const person = this.data.detailPerson;
    if (!person || !this.data.activeProject || this.data.bindingSubmitting) {
      return;
    }
    this.setData({ bindingSubmitting: true });
    try {
      const res = await authedMutate(
        "PUT",
        `/api/v1/projects/${this.data.activeProject.id}/person-binding`,
        { personId: person.id },
      );
      const boundPerson = (res && res.boundPerson) || {
        personId: person.id,
        lineageId: person.lineageId,
        displayName: person.displayName,
      };
      this.setData({
        boundPerson,
        canBindAsMe: false,
        detailKinship: "本人",
        bindingSubmitting: false,
      });
      wx.showToast({ title: "已绑定为本人", icon: "success" });
    } catch (err) {
      this.setData({ bindingSubmitting: false });
      wx.showToast({
        title: (err && err.message) || "绑定失败，请重试",
        icon: "none",
      });
    }
  },

  onGoToMe() {
    wx.switchTab({ url: "/pages/me/index" });
  },

  noop() {},
});
