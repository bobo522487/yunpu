const config = require("../../config");
const {
  ensureMiniProgramSession,
  resolveActiveFamilyContext,
  getActiveProjectId,
  setActiveProjectId,
  getActiveLineageId,
  setActiveLineageId,
  authedGet,
  authedMutate,
  isGetCacheFresh,
} = require("../../lib/session");
const {
  computeCenteredViewport,
  computeResetViewport,
} = require("../../lib/lineage-viewport");
const { computeVisibleCanvasItems } = require("../../lib/canvas-viewport");
const {
  H_CARD_WIDTH,
  resolveOrientationViewMode,
  computeFloatingRulerItems,
  computeHorizontalRulerItems,
  computeZoomControlState,
  ZOOM_SCALE_MIN,
  ZOOM_SCALE_MAX,
} = require("../../lib/tree-layout");
const {
  RELATIVE_ROLES,
  SEX_OPTIONS,
  createInitialSessionState,
  createMiniProgramLineageSession,
} = require("../../lib/lineage-session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");

Page({
  data: {
    themePreset: "default",
    colorScheme: "light",
    themeClass: "theme-default theme-light",

    // Custom navigation bar metrics (physical px aligned with capsule)
    navTopPx: 24,
    navHeightPx: 44,
    navTotalHeightPx: 68,
    navSidePadPx: 96,

    // Orientation & viewport-owned canvas state
    isLandscape: false,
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
    searchOpen: false,
    viewMenuOpen: false,
    avatarErrors: {},

    ...createInitialSessionState(),

    relativeRoles: RELATIVE_ROLES,
    sexOptions: SEX_OPTIONS,
    inviteSheetVisible: false,
  },

  _session: null,
  _generationRuler: [],
  _personToUnitMap: {},
  _viewportWidth: 375,
  _viewportHeight: 520,
  _rawWindowHeight: 640,
  _currentX: 0,
  _currentY: 0,
  _currentScale: 1,
  _unsubTheme: null,
  _rulerTimer: null,
  _lastRulerSig: "",
  _layoutUnits: [],
  _layoutRows: [],
  _layoutConnectors: [],
  _visibleSig: "",
  _cullTimer: null,
  _inviteSharePath: "",

  _ensureSession() {
    if (this._session) return this._session;
    this._session = createMiniProgramLineageSession({
      apiBaseUrl: config.API_BASE_URL || "",
      transport: {
        ensureSession: ensureMiniProgramSession,
        resolveActiveFamilyContext,
        get: authedGet,
        mutate: authedMutate,
        isFresh: (path, query) => isGetCacheFresh(path, query),
      },
      storage: {
        getActiveProjectId,
        setActiveProjectId,
        getActiveLineageId,
        setActiveLineageId,
        readKey: (key) => {
          try {
            return wx.getStorageSync(key) || "";
          } catch (_) {
            return "";
          }
        },
        writeKey: (key, val) => {
          try {
            if (val === null || val === undefined || val === "") {
              wx.removeStorageSync(key);
            } else {
              wx.setStorageSync(key, val);
            }
          } catch (_) {
            // ignore storage errors
          }
        },
      },
      onChange: (patch) => {
        if (patch && Object.keys(patch).length > 0) {
          if (
            patch.units &&
            patch.units.length === 0 &&
            patch.horizontalRows &&
            patch.horizontalRows.length === 0
          ) {
            this._generationRuler = [];
            this._personToUnitMap = {};
            this._lastRulerSig = "";
            this._layoutUnits = [];
            this._layoutRows = [];
            this._layoutConnectors = [];
            this._visibleSig = "";
          }
          this.setData(patch);
        }
      },
      onLayout: ({ layout, mode, focusPersonId }) => {
        this._handleLayoutApplied(layout, mode, focusPersonId);
      },
      onToast: ({ title, icon }) => {
        wx.showToast({ title, icon: icon || "none" });
      },
    });
    return this._session;
  },

  onLoad() {
    this._ensureSession();
    this._syncNavBarMetrics();
    this._syncViewportMetrics();
    this._unsubTheme = subscribeThemeChange(() => {
      applyPageTheme(this, { isTabPage: true });
    });
  },

  onShow() {
    const session = this._ensureSession();
    applyPageTheme(this, { isTabPage: true });
    this._syncNavBarMetrics();
    this._syncViewportMetrics();
    session.bootstrap();
  },

  onRetryBootstrap() {
    this._ensureSession().bootstrap();
  },

  /** 子组件（详情抽屉 / 就地编辑 / 添加亲属）上抛的交互转发到页面既有处理器。 */
  onSheetAction(e) {
    const info = (e && e.detail) || {};
    const name = info.name;
    if (!name) return;
    const handler = this[name];
    if (typeof handler === "function") {
      handler.call(this, info.event || {});
    }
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
    const topChrome = this.data.navTotalHeightPx;
    this._viewportHeight = Math.max(220, h - topChrome);

    if (this.data.isLandscape === isLandscape) return;
    this.setData({ isLandscape });
    this._ensureSession().setViewMode(nextMode);
  },

  onHide() {
    this._clearAdapterTimers();
    if (this._session) this._session.dispose();
  },

  onUnload() {
    this._clearAdapterTimers();
    if (this._session) this._session.dispose();
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  _clearAdapterTimers() {
    if (this._rulerTimer) {
      clearTimeout(this._rulerTimer);
      this._rulerTimer = null;
    }
    if (this._cullTimer) {
      clearTimeout(this._cullTimer);
      this._cullTimer = null;
    }
  },

  _computeVisibleCanvas(viewX, viewY, scale) {
    return computeVisibleCanvasItems({
      units: this._layoutUnits,
      rows: this._layoutRows,
      connectors: this._layoutConnectors,
      viewX,
      viewY,
      scale,
      viewportWidth: this._viewportWidth,
      viewportHeight: this._viewportHeight,
    });
  },

  _syncVisibleCanvas(immediate) {
    const flush = () => {
      this._cullTimer = null;
      const visible = this._computeVisibleCanvas(
        this._currentX,
        this._currentY,
        this._currentScale,
      );
      if (visible.signature === this._visibleSig) return;
      this._visibleSig = visible.signature;
      this.setData({
        units: visible.units,
        horizontalRows: visible.rows,
        connectors: visible.connectors,
      });
    };
    if (immediate) {
      if (this._cullTimer) {
        clearTimeout(this._cullTimer);
        this._cullTimer = null;
      }
      flush();
      return;
    }
    if (!this._cullTimer) {
      this._cullTimer = setTimeout(flush, 32);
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
      let navSidePadPx = 96;
      if (wx.getMenuButtonBoundingClientRect) {
        const menu = wx.getMenuButtonBoundingClientRect();
        if (menu && menu.height > 0) {
          const gap = Math.max(4, menu.top - statusBarHeight);
          navTopPx = statusBarHeight;
          navHeightPx = Math.max(38, menu.height + gap * 2);
          // 两侧对称预留胶囊安全区，保证标题几何中心仍在屏幕全宽中心
          navSidePadPx = Math.max(88, winWidth - menu.left + 8);
        }
      }
      const navTotalHeightPx = navTopPx + navHeightPx;
      if (
        this.data.navTopPx !== navTopPx ||
        this.data.navHeightPx !== navHeightPx ||
        this.data.navSidePadPx !== navSidePadPx
      ) {
        this.setData({
          navTopPx,
          navHeightPx,
          navTotalHeightPx,
          navSidePadPx,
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
      const topChrome = this.data.navTotalHeightPx;
      this._viewportHeight = Math.max(220, h - topChrome);
      if (this.data.isLandscape !== isLandscape) {
        this.setData({ isLandscape });
        this._ensureSession().setViewMode(mode);
      }
    } catch (_) {
      this._viewportWidth = 375;
      this._rawWindowHeight = 640;
      this._viewportHeight = 520;
    }
  },

  _handleLayoutApplied(layout, mode, targetRootId) {
    const isHorizontal = mode === "horizontal";
    this._personToUnitMap = layout.personToUnitMap || {};
    this._generationRuler = layout.generationRuler || [];
    this._lastRulerSig = "";

    const { viewX, viewY } = computeCenteredViewport({
      point: layout.focusPoint,
      mode,
      viewportWidth: this._viewportWidth,
      viewportHeight: this._viewportHeight,
      hCardWidth: H_CARD_WIDTH,
    });
    this._currentX = viewX;
    this._currentY = viewY;
    this._currentScale = 1;

    const session = this._ensureSession();
    const activeGen = session.getGeneration(targetRootId);
    const floatingRuler = isHorizontal
      ? []
      : computeFloatingRulerItems(
          this._generationRuler,
          viewY,
          1,
          activeGen,
          this._rawWindowHeight || 0,
        );
    const horizontalRuler = isHorizontal
      ? computeHorizontalRulerItems(
          this._generationRuler,
          viewX,
          1,
          activeGen,
          this._viewportWidth || 0,
        )
      : [];

    this._layoutUnits = isHorizontal ? [] : layout.units || [];
    this._layoutRows = isHorizontal ? layout.rows || [] : [];
    this._layoutConnectors = layout.connectors || [];
    const visible = this._computeVisibleCanvas(viewX, viewY, 1);
    this._visibleSig = visible.signature;

    this.setData({
      units: visible.units,
      horizontalRows: visible.rows,
      connectors: visible.connectors,
      floatingRuler,
      horizontalRuler,
      canvasWidth: layout.width,
      canvasHeight: layout.height,
      viewX,
      viewY,
      scaleValue: 1,
    });
    this._syncZoomControls();
  },

  _syncFloatingRuler(immediate) {
    const flush = () => {
      this._rulerTimer = null;
      if (this._generationRuler.length === 0) {
        if (
          this.data.floatingRuler.length > 0 ||
          this.data.horizontalRuler.length > 0
        ) {
          this._lastRulerSig = "";
          this.setData({ floatingRuler: [], horizontalRuler: [] });
        }
        return;
      }
      const isHorizontal = this.data.viewMode === "horizontal";
      const session = this._ensureSession();
      const activeGen = session.getGeneration(this.data.focusPersonId);
      const items = isHorizontal
        ? computeHorizontalRulerItems(
            this._generationRuler,
            this._currentX,
            this._currentScale,
            activeGen,
            this._viewportWidth || 0,
          )
        : computeFloatingRulerItems(
            this._generationRuler,
            this._currentY,
            this._currentScale,
            activeGen,
            this._rawWindowHeight || 0,
          );
      const sig = isHorizontal
        ? items
            .map(
              (it) =>
                `${it.generation}:${it.leftPx}:${it.widthPx}:${it.count}:${it.isActive}`,
            )
            .join("|")
        : items
            .map((it) => `${it.generation}:${it.topPx}:${it.heightPx}`)
            .join("|");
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

  onGoToMe() {
    wx.switchTab({ url: "/pages/me/index" });
  },

  onToggleViewMode() {
    this._ensureSession().toggleViewMode();
  },

  onLineageChange(e) {
    const idx = Number(e.detail && e.detail.value);
    this._ensureSession().selectLineageByIndex(idx);
  },

  onSearchInput(e) {
    this._ensureSession().inputSearch(e.detail && e.detail.value);
  },

  onClearSearch() {
    this._ensureSession().clearSearch();
  },

  onOpenSearch() {
    this.setData({ searchOpen: true, viewMenuOpen: false });
  },

  onCloseSearch() {
    this.setData({ searchOpen: false });
    this._ensureSession().clearSearch();
  },

  onToggleViewMenu() {
    this.setData({ viewMenuOpen: !this.data.viewMenuOpen, searchOpen: false });
  },

  onCloseViewMenu() {
    if (this.data.viewMenuOpen) this.setData({ viewMenuOpen: false });
  },

  onSelectViewMode(e) {
    const mode =
      e &&
      e.currentTarget &&
      e.currentTarget.dataset &&
      e.currentTarget.dataset.mode;
    this.setData({ viewMenuOpen: false });
    if (mode === "vertical" || mode === "horizontal") {
      this._ensureSession().setViewMode(mode);
    }
  },

  onExpandAll() {
    this.setData({ viewMenuOpen: false });
    this._ensureSession().expandAll();
  },

  onAvatarError(e) {
    const id =
      e &&
      e.currentTarget &&
      e.currentTarget.dataset &&
      e.currentTarget.dataset.id;
    if (!id || this.data.avatarErrors[id]) return;
    this.setData({ [`avatarErrors.${id}`]: true });
  },

  onSelectSearchResult(e) {
    const dataset = (e.currentTarget && e.currentTarget.dataset) || {};
    this.setData({ searchOpen: false });
    this._ensureSession().selectSearchResult({
      personId: dataset.id,
      targetLineageId: dataset.lineageid,
    });
  },

  onLocateMe() {
    this.setData({ viewMenuOpen: false });
    this._ensureSession().locateSelf();
  },

  onToggleCollapse(e) {
    const personId =
      e &&
      e.currentTarget &&
      e.currentTarget.dataset &&
      e.currentTarget.dataset.id;
    if (personId) {
      this._ensureSession().toggleCollapse(personId);
    }
  },

  onExpandUpward() {
    this._ensureSession().expandUpward();
  },

  onCanvasChange(e) {
    if (e && e.detail) {
      this._currentX = Number(e.detail.x) || 0;
      this._currentY = Number(e.detail.y) || 0;
      this._syncFloatingRuler(false);
      this._syncVisibleCanvas(false);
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
      this._syncVisibleCanvas(false);
    }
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
    this._syncVisibleCanvas(false);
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
    this._syncVisibleCanvas(false);
  },

  /** 恢复 100% 缩放（对应 Web 点击缩放百分比按钮）。 */
  onZoomReset() {
    this._currentScale = 1;
    this.setData({ scaleValue: 1 });
    this._syncZoomControls();
    this._syncFloatingRuler(false);
    this._syncVisibleCanvas(false);
  },

  _animateViewportTo(target, prev) {
    const fromX = prev ? prev.viewX : this._currentX;
    const fromY = prev ? prev.viewY : this._currentY;
    const fromScale = prev ? prev.scaleValue : this._currentScale;
    this.setData(
      {
        viewX: fromX,
        viewY: fromY,
        scaleValue: fromScale,
      },
      () => {
        this._currentX = target.viewX;
        this._currentY = target.viewY;
        this._currentScale = target.scaleValue;
        this.setData({
          viewX: target.viewX,
          viewY: target.viewY,
          scaleValue: target.scaleValue,
        });
        this._syncZoomControls();
        this._syncFloatingRuler(true);
        this._syncVisibleCanvas(true);
      },
    );
  },

  _panToPerson(personId) {
    const pos = this._personToUnitMap[personId];
    if (!pos) return;
    const target = computeCenteredViewport({
      point: pos,
      mode: this.data.viewMode,
      viewportWidth: this._viewportWidth,
      viewportHeight: this._viewportHeight,
      hCardWidth: H_CARD_WIDTH,
    });
    this._animateViewportTo(target);
  },

  onResetView() {
    const prev = {
      viewX: this._currentX,
      viewY: this._currentY,
      scaleValue: this._currentScale,
    };
    this.setData({ viewMenuOpen: false });
    this._ensureSession().resetFoldState();
    const pos = this._personToUnitMap[this.data.focusPersonId] || null;
    const target = computeResetViewport({
      focusPoint: pos,
      canvasWidth: this.data.canvasWidth,
      mode: this.data.viewMode,
      viewportWidth: this._viewportWidth,
      viewportHeight: this._viewportHeight,
      hCardWidth: H_CARD_WIDTH,
    });
    this._animateViewportTo(target, prev);
  },

  onTapPerson(e) {
    const personId = e.currentTarget && e.currentTarget.dataset.id;
    if (!personId) return;
    this._ensureSession().openPersonDetail(personId);
  },

  onToggleDetailBasicInfo() {
    this.setData({
      detailBasicInfoExpanded: !this.data.detailBasicInfoExpanded,
    });
  },

  onToggleDetailEvents() {
    this.setData({ detailEventsExpanded: !this.data.detailEventsExpanded });
  },

  onToggleDetailFamily() {
    this.setData({ detailFamilyExpanded: !this.data.detailFamilyExpanded });
  },

  onTapFamilyMember(e) {
    const memberId = e.currentTarget && e.currentTarget.dataset.id;
    if (!memberId) return;
    const session = this._ensureSession();
    if (!session.hasPerson(memberId)) return;
    session.selectFamilyMember(memberId);
  },

  onPreviewDetailPhoto(e) {
    const current =
      e &&
      e.currentTarget &&
      e.currentTarget.dataset &&
      e.currentTarget.dataset.url;
    const urls = (this.data.detailPhotos || [])
      .map((item) => item.url)
      .filter(Boolean);
    if (current && urls.length > 0 && wx.previewImage) {
      wx.previewImage({ current, urls });
    }
  },

  onCloseDetail() {
    this._ensureSession().closeDetail();
  },

  onRetryDetailExtras() {
    this._ensureSession().retryDetailExtras();
  },

  onRecenterOnDetail() {
    this._ensureSession().recenterOnDetail();
  },

  // ---- Web-Parity In-Place Section Editing (ADR-0093 §6) ----

  onOpenInlineEditor(e) {
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || {};
    const mode = ds.mode || "";
    const itemId = ds.id || "";
    if (!mode) return;
    this._ensureSession().openInlineEditor(mode, itemId);
  },

  onCloseInlineEditor() {
    this._ensureSession().closeInlineEditor();
  },

  onInlineEditorInput(e) {
    const field = e.currentTarget && e.currentTarget.dataset.field;
    this._ensureSession().updateInlineEditorField(
      field,
      (e.detail && e.detail.value) || "",
    );
  },

  onInlineEditorPick(e) {
    const field = e.currentTarget && e.currentTarget.dataset.field;
    this._ensureSession().updateInlineEditorField(
      field,
      Number((e.detail && e.detail.value) || 0),
    );
  },

  onInlineEditorSex(e) {
    const sex = e.currentTarget && e.currentTarget.dataset.sex;
    this._ensureSession().updateInlineEditorField("sex", sex);
  },

  onInlineEditorLiving(e) {
    const val = e.currentTarget && e.currentTarget.dataset.living;
    this._ensureSession().updateInlineEditorField("isLiving", val === "1");
  },

  onSubmitInlineEditor() {
    this._ensureSession().submitInlineEditor(false);
  },

  onDeleteInlineEditor() {
    this._ensureSession().submitInlineEditor(true);
  },

  // ---- Edit Person ----

  onOpenEditModal() {
    this._ensureSession().openEditModal();
  },

  onCloseEditModal() {
    this._ensureSession().closeEditModal();
  },

  onEditFieldInput(e) {
    const field = e.currentTarget && e.currentTarget.dataset.field;
    this._ensureSession().updateEditField(
      field,
      (e.detail && e.detail.value) || "",
    );
  },

  onEditSexSelect(e) {
    const sex = e.currentTarget && e.currentTarget.dataset.sex;
    this._ensureSession().updateEditField("sex", sex);
  },

  onEditLivingChange(e) {
    this._ensureSession().setEditLiving(Boolean(e.detail && e.detail.value));
  },

  onSubmitEditPerson() {
    this._ensureSession().submitEditPerson();
  },

  // ---- Add Relative / Progenitor ----

  onOpenAddRelativeModal() {
    this._ensureSession().openAddRelativeModal();
  },

  onOpenAddProgenitorModal() {
    this._ensureSession().openAddProgenitorModal();
  },

  onCloseAddModal() {
    this._ensureSession().closeAddModal();
  },

  onSelectRelativeRole(e) {
    const role = e.currentTarget && e.currentTarget.dataset.role;
    this._ensureSession().selectRelativeRole(role);
  },

  onAddFieldInput(e) {
    const field = e.currentTarget && e.currentTarget.dataset.field;
    this._ensureSession().updateAddField(
      field,
      (e.detail && e.detail.value) || "",
    );
  },

  onAddSexSelect(e) {
    const sex = e.currentTarget && e.currentTarget.dataset.sex;
    this._ensureSession().updateAddField("sex", sex);
  },

  onAddLivingChange(e) {
    this._ensureSession().setAddLiving(Boolean(e.detail && e.detail.value));
  },

  onSubmitAddPerson() {
    this._ensureSession().submitAddPerson();
  },

  onOpenPersonInviteSheet() {
    const project = this.data.activeProject;
    if (!project || !project.id || this.data.myRole !== "owner") return;
    this.setData({ inviteSheetVisible: true });
  },

  onCloseInviteSheet() {
    if (this.data.inviteSheetVisible) {
      this.setData({ inviteSheetVisible: false });
    }
  },

  onInviteShareChange(e) {
    this._inviteSharePath = (e && e.detail && e.detail.sharePath) || "";
  },

  onShareAppMessage() {
    const project = this.data.activeProject;
    const name = (project && project.name) || "我的家族";
    if (this._inviteSharePath) {
      this.setData({ inviteSheetVisible: false });
      return {
        title: `邀请您加入「${name}」`,
        path: this._inviteSharePath,
      };
    }
    return {
      title: `云谱 · ${name}`,
      path: "/pages/family/index",
    };
  },

  noop() {},
});
