import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { PaginationPlus } from 'tiptap-pagination-plus';
import { DEFAULT_ARTICLE_SHEET_SPEC } from '../domain/articleBookLayout';

export const PAGINATION_COUNT_META_KEY = 'PAGE_COUNT_META_KEY';
export const PAGINATION_SYNC_META_KEY = 'paginationSync';
export const PAGINATION_RESET_META_KEY = 'paginationReset';

const MAX_REFLOWS_PER_DOC = 8;
const LAYOUT_TOLERANCE_PX = 2;

export interface StablePageConfig {
  enabled: boolean;
  pageHeight: number;
  pageWidth: number;
  marginTop: number;
  marginBottom: number;
  marginLeft: number;
  marginRight: number;
  pageGap: number;
  pageGapBorderSize: number;
  pageGapBorderColor: string;
  pageBreakBackground: string;
  contentMarginTop: number;
  contentMarginBottom: number;
  headerLeft: string;
  headerRight: string;
  footerLeft: string;
  footerRight: string;
}

export interface PageCountMeasurement {
  currentPageCount: number;
  pageContentAreaHeight: number;
  /** Effective visual scale factor (e.g. 1.25 under CSS zoom: 1.25). Defaults to 1. */
  visualScale?: number;
  /** Bottom viewport coordinate of the last content element in editorDom. */
  lastElementBottom: number;
  /** Bottom viewport coordinate of the last .breaker element. */
  lastBreakerBottom: number;
  /** Top viewport coordinates of all .breaker elements in DOM order. */
  breakerTops: number[];
}

/**
 * Computes the next stable page count from DOM measurements (ADR-0133 Rev 2).
 * Fixes two upstream `tiptap-pagination-plus` bugs:
 * 1. Divides `getBoundingClientRect()` deltas by the effective CSS `zoom`/scale
 *    so zoomed viewports (e.g. default 125%) never over-allocate pages.
 * 2. Subtracts `(breakersBelowContent - 1)` when shrinking instead of
 *    `breakersBelowContent`, because the last occupied page's own `.breaker`
 *    always sits below `lastElementBottom` (preventing 1 <-> 3 infinite loops).
 */
export function computeNextPageCount(measurement: PageCountMeasurement): number {
  const current = Math.max(1, Math.floor(measurement.currentPageCount));
  const logicalContentArea = Math.max(1, measurement.pageContentAreaHeight);
  const scale =
    measurement.visualScale &&
    Number.isFinite(measurement.visualScale) &&
    measurement.visualScale > 0
      ? measurement.visualScale
      : 1;

  const lastPageGapLogical =
    (measurement.lastElementBottom - measurement.lastBreakerBottom) / scale;

  if (lastPageGapLogical > LAYOUT_TOLERANCE_PX) {
    const addPages = Math.ceil(lastPageGapLogical / logicalContentArea);
    return current + addPages;
  }

  const breakersBelowContent = measurement.breakerTops.filter(
    (breakerTop) =>
      (breakerTop - measurement.lastElementBottom) / scale > LAYOUT_TOLERANCE_PX,
  ).length;

  // The last occupied page naturally has 1 breaker below its final element;
  // only surplus breakers beyond that represent truly empty trailing pages.
  const removableEmptyPages = Math.max(0, breakersBelowContent - 1);
  return Math.max(1, current - removableEmptyPages);
}

/**
 * Pure hysteresis & circuit-breaker guard for pagination page-count reflows
 * (ADR-0133). Prevents 60fps N <-> N+1 oscillation loops when tall flex blocks
 * (such as images near page breaks) shift across float `.breaker` spacers.
 */
export class PaginationOscillationGuard {
  private recentCounts: number[] = [];
  private reflowCount = 0;
  private locked = false;
  private targetLockCount: number | null = null;

  reset(): void {
    this.recentCounts = [];
    this.reflowCount = 0;
    this.locked = false;
    this.targetLockCount = null;
  }

  isLocked(): boolean {
    return this.locked;
  }

  /**
   * Evaluates whether a pagination-only reflow transaction should proceed given
   * the current rendered DOM page count.
   * - Monotonic growth (1 -> 2 -> 3) or shrink (3 -> 2) is always allowed.
   * - Reversal on the same document (e.g. 2 -> 3 -> 2) triggers hysteresis:
   *   allows stepping up to max(2, 3) once if currently on the lower count,
   *   then locks until the next real document edit or layout change.
   */
  shouldAllowReflow(currentDomPageCount: number): boolean {
    const count = Math.max(1, Math.floor(currentDomPageCount));
    if (this.locked) {
      return false;
    }

    if (this.targetLockCount !== null) {
      if (count >= this.targetLockCount) {
        this.locked = true;
        return false;
      }
      // Allow one step to reach the higher stable page count, then lock.
      this.locked = true;
      return true;
    }

    this.reflowCount += 1;
    if (this.reflowCount > MAX_REFLOWS_PER_DOC) {
      this.locked = true;
      return false;
    }

    const last = this.recentCounts[this.recentCounts.length - 1];
    if (last !== count) {
      this.recentCounts.push(count);
    }

    // Detect A -> B -> A oscillation (or any revisit of a prior count on same doc)
    if (this.recentCounts.length >= 3) {
      const len = this.recentCounts.length;
      const a = this.recentCounts[len - 3];
      const b = this.recentCounts[len - 2];
      const c = this.recentCounts[len - 1];
      if (a === c && a !== b) {
        const stableMax = Math.max(a, b);
        this.targetLockCount = stableMax;
        if (count >= stableMax) {
          this.locked = true;
          return false;
        }
        // Currently at the lower count; permit one final reflow toward stableMax.
        return true;
      }
    }

    return true;
  }
}

interface StablePaginationState {
  pageCount: number;
  enabled: boolean;
  configSignature: string;
  decorations: DecorationSet;
}

const stablePaginationKey = new PluginKey<StablePaginationState>('stablePagination');

function readEffectiveConfig(
  storage: Record<string, unknown>,
  options: Record<string, unknown>,
): StablePageConfig {
  const num = (key: string, fallback: number): number => {
    const fromStorage = storage[key];
    if (typeof fromStorage === 'number' && Number.isFinite(fromStorage)) {
      return fromStorage;
    }
    const fromOpt = options[key];
    if (typeof fromOpt === 'number' && Number.isFinite(fromOpt)) {
      return fromOpt;
    }
    return fallback;
  };
  const str = (key: string, fallback: string): string => {
    const fromStorage = storage[key];
    if (typeof fromStorage === 'string') return fromStorage;
    const fromOpt = options[key];
    if (typeof fromOpt === 'string') return fromOpt;
    return fallback;
  };
  const bool = (key: string, fallback: boolean): boolean => {
    const fromStorage = storage[key];
    if (typeof fromStorage === 'boolean') return fromStorage;
    const fromOpt = options[key];
    if (typeof fromOpt === 'boolean') return fromOpt;
    return fallback;
  };

  return {
    enabled: bool('enabled', true),
    pageHeight: num('pageHeight', DEFAULT_ARTICLE_SHEET_SPEC.pageHeight),
    pageWidth: num('pageWidth', DEFAULT_ARTICLE_SHEET_SPEC.pageWidth),
    marginTop: num('marginTop', DEFAULT_ARTICLE_SHEET_SPEC.marginTop),
    marginBottom: num('marginBottom', DEFAULT_ARTICLE_SHEET_SPEC.marginBottom),
    marginLeft: num('marginLeft', DEFAULT_ARTICLE_SHEET_SPEC.marginLeft),
    marginRight: num('marginRight', DEFAULT_ARTICLE_SHEET_SPEC.marginRight),
    pageGap: num('pageGap', DEFAULT_ARTICLE_SHEET_SPEC.pageGap),
    pageGapBorderSize: num('pageGapBorderSize', 1),
    pageGapBorderColor: str('pageGapBorderColor', '#e5e5e5'),
    pageBreakBackground: str('pageBreakBackground', '#ffffff'),
    contentMarginTop: num(
      'contentMarginTop',
      DEFAULT_ARTICLE_SHEET_SPEC.contentMarginTop,
    ),
    contentMarginBottom: num(
      'contentMarginBottom',
      DEFAULT_ARTICLE_SHEET_SPEC.contentMarginBottom,
    ),
    headerLeft: str('headerLeft', ''),
    headerRight: str('headerRight', ''),
    footerLeft: str('footerLeft', ''),
    footerRight: str('footerRight', ''),
  };
}

function serializeConfig(config: StablePageConfig): string {
  return [
    config.enabled ? 1 : 0,
    config.pageWidth,
    config.pageHeight,
    config.pageGap,
    config.marginTop,
    config.marginBottom,
    config.marginLeft,
    config.marginRight,
    config.contentMarginTop,
    config.contentMarginBottom,
    config.pageGapBorderColor,
    config.pageBreakBackground,
    config.headerLeft,
    config.headerRight,
    config.footerLeft,
    config.footerRight,
  ].join('|');
}

function getLogicalContentHeight(config: StablePageConfig): {
  headerTotal: number;
  footerTotal: number;
  contentHeight: number;
} {
  const headerTotal = config.marginTop + config.contentMarginTop;
  const footerTotal = config.marginBottom + config.contentMarginBottom;
  const contentHeight = Math.max(
    1,
    config.pageHeight - headerTotal - footerTotal,
  );
  return { headerTotal, footerTotal, contentHeight };
}

function applyPaginationCssVars(
  targetNode: HTMLElement,
  config: StablePageConfig,
): void {
  const { headerTotal, contentHeight } = getLogicalContentHeight(config);
  targetNode.style.setProperty('--rm-page-height', `${config.pageHeight}px`);
  targetNode.style.setProperty('--rm-page-width', `${config.pageWidth}px`);
  targetNode.style.setProperty('--rm-margin-top', `${config.marginTop}px`);
  targetNode.style.setProperty('--rm-margin-bottom', `${config.marginBottom}px`);
  targetNode.style.setProperty('--rm-margin-left', `${config.marginLeft}px`);
  targetNode.style.setProperty('--rm-margin-right', `${config.marginRight}px`);
  targetNode.style.setProperty(
    '--rm-content-margin-top',
    `${config.contentMarginTop}px`,
  );
  targetNode.style.setProperty(
    '--rm-content-margin-bottom',
    `${config.contentMarginBottom}px`,
  );
  targetNode.style.setProperty(
    '--rm-page-gap-border-color',
    config.pageGapBorderColor,
  );
  targetNode.style.setProperty(
    '--rm-page-content-first',
    `${contentHeight + headerTotal}px`,
  );
  targetNode.style.setProperty('--rm-page-content-general', `${contentHeight}px`);
  targetNode.style.setProperty(
    '--rm-max-content-child-height',
    `${Math.max(120, contentHeight - 10)}px`,
  );
}

function syncPaginationMinHeight(
  targetNode: HTMLElement,
  enabled: boolean,
): void {
  if (!enabled) {
    targetNode.setAttribute('rm-pagination-disabled', '');
    targetNode.style.minHeight = 'auto';
    return;
  }
  targetNode.removeAttribute('rm-pagination-disabled');
  const paginationElement = targetNode.querySelector('[data-rm-pagination]');
  const lastBreaker = paginationElement?.lastElementChild?.querySelector(
    '.breaker',
  ) as HTMLElement | null;
  if (lastBreaker) {
    const minHeight = lastBreaker.offsetTop + lastBreaker.offsetHeight;
    if (minHeight > 0) {
      targetNode.style.minHeight = `calc(${minHeight}px + 2px)`;
    }
  }
}

function buildHeaderEl(
  leftContent: string,
  rightContent: string,
  isFirstPage = false,
): HTMLDivElement {
  const header = document.createElement('div');
  header.classList.add('rm-page-header', 'rm-page-header-0');
  if (isFirstPage) header.classList.add('rm-first-page-header');
  header.style.overflow = 'hidden';
  header.style.position = 'relative';

  const content = document.createElement('div');
  content.classList.add('rm-page-header-content');
  content.style.width = '100%';
  content.style.overflow = 'hidden';

  const left = document.createElement('div');
  left.classList.add('rm-page-header-left');
  left.innerHTML = leftContent.replace(
    '{page}',
    '<span class="rm-page-number-plus"></span>',
  );

  const right = document.createElement('div');
  right.classList.add('rm-page-header-right');
  right.innerHTML = rightContent.replace(
    '{page}',
    '<span class="rm-page-number-plus"></span>',
  );

  content.append(left, right);
  header.append(content);
  return header;
}

function buildFooterEl(
  leftContent: string,
  rightContent: string,
): HTMLDivElement {
  const footer = document.createElement('div');
  footer.classList.add('rm-page-footer', 'rm-page-footer-0');
  footer.style.overflow = 'visible';
  footer.style.position = 'relative';

  const content = document.createElement('div');
  content.classList.add('rm-page-footer-content');
  content.style.width = '100%';
  content.style.overflow = 'hidden';

  const left = document.createElement('div');
  left.classList.add('rm-page-footer-left');
  left.innerHTML = leftContent.replace(
    '{page}',
    '<span class="rm-page-number"></span>',
  );

  const right = document.createElement('div');
  right.classList.add('rm-page-footer-right');
  right.innerHTML = rightContent.replace(
    '{page}',
    '<span class="rm-page-number"></span>',
  );

  content.append(left, right);
  footer.append(content);
  return footer;
}

function createPaginationDecorations(
  config: StablePageConfig,
  pageCount: number,
  configSignature: string,
): Decoration[] {
  if (!config.enabled) {
    return [];
  }
  const safeCount = Math.max(1, Math.floor(pageCount));
  const { headerTotal, contentHeight } = getLogicalContentHeight(config);

  const pageWidget = Decoration.widget(
    0,
    () => {
      const wrapper = document.createElement('div');
      wrapper.dataset.rmPagination = 'true';
      wrapper.id = 'pages';
      wrapper.classList.add('rm-pages-wrapper');

      const fragment = document.createDocumentFragment();
      for (let i = 0; i < safeCount; i += 1) {
        const isFirst = i === 0;
        const pageContainer = document.createElement('div');
        pageContainer.classList.add('rm-page-break');

        const page = document.createElement('div');
        page.classList.add('page');
        page.style.position = 'relative';
        page.style.float = 'left';
        page.style.clear = 'both';
        const fallbackMarginTop = isFirst
          ? `calc(${headerTotal}px + ${contentHeight}px)`
          : `${contentHeight}px`;
        page.style.marginTop = isFirst
          ? `var(--rm-page-content-first, ${fallbackMarginTop})`
          : `var(--rm-page-content-general, ${fallbackMarginTop})`;

        const breaker = document.createElement('div');
        breaker.classList.add('breaker');
        breaker.style.width =
          'calc(100% + var(--rm-margin-left) + var(--rm-margin-right))';
        breaker.style.marginLeft = 'calc(-1 * var(--rm-margin-left))';
        breaker.style.marginRight = 'calc(-1 * var(--rm-margin-right))';
        breaker.style.position = 'relative';
        breaker.style.float = 'left';
        breaker.style.clear = 'both';
        breaker.style.left = '0px';
        breaker.style.right = '0px';
        breaker.style.zIndex = '2';

        const pageGapEl = document.createElement('div');
        pageGapEl.classList.add('rm-pagination-gap');
        pageGapEl.style.height = `${config.pageGap}px`;
        pageGapEl.style.borderLeft = '1px solid';
        pageGapEl.style.borderRight = '1px solid';
        pageGapEl.style.position = 'relative';
        pageGapEl.style.setProperty('width', 'calc(100% + 2px)', 'important');
        pageGapEl.style.left = '-1px';
        pageGapEl.style.backgroundColor = config.pageBreakBackground;
        pageGapEl.style.borderLeftColor = config.pageBreakBackground;
        pageGapEl.style.borderRightColor = config.pageBreakBackground;

        breaker.append(
          buildFooterEl(config.footerLeft, config.footerRight),
          pageGapEl,
          buildHeaderEl(config.headerLeft, config.headerRight, false),
        );
        pageContainer.append(page, breaker);
        fragment.appendChild(pageContainer);
      }

      wrapper.append(fragment);
      return wrapper;
    },
    { side: -1, key: `rm-pages-${safeCount}-${configSignature}` },
  );

  const firstHeaderWidget = Decoration.widget(
    0,
    () => buildHeaderEl(config.headerLeft, config.headerRight, true),
    { side: -1, key: `rm-first-header-${configSignature}` },
  );

  return [pageWidget, firstHeaderWidget];
}

function findLastContentElement(
  editorDom: HTMLElement,
  paginationElement: Element | null,
): HTMLElement | null {
  let node = editorDom.lastElementChild as HTMLElement | null;
  while (node) {
    if (
      node !== paginationElement &&
      !node.classList.contains('rm-first-page-header') &&
      !node.hasAttribute('data-rm-pagination')
    ) {
      return node;
    }
    node = node.previousElementSibling as HTMLElement | null;
  }
  return null;
}

function measureVisualScale(editorDom: HTMLElement): number {
  const layoutWidth = editorDom.offsetWidth;
  if (layoutWidth <= 0) return 1;
  const rectWidth = editorDom.getBoundingClientRect().width;
  if (!Number.isFinite(rectWidth) || rectWidth <= 0) return 1;
  const ratio = rectWidth / layoutWidth;
  return ratio > 0.1 && ratio < 10 ? ratio : 1;
}

function measureDomPageCount(
  editorDom: HTMLElement,
  config: StablePageConfig,
  fallbackCount: number,
): number {
  if (!config.enabled) return 1;
  const { contentHeight } = getLogicalContentHeight(config);
  const paginationElement = editorDom.querySelector('[data-rm-pagination]');
  if (!paginationElement) {
    const scrollH = editorDom.scrollHeight;
    return scrollH > 0 ? Math.max(1, Math.ceil(scrollH / contentHeight)) : 1;
  }

  const breakers = Array.from(
    paginationElement.querySelectorAll('.breaker'),
  ) as HTMLElement[];
  const lastBreaker = breakers[breakers.length - 1];
  const lastContent = findLastContentElement(editorDom, paginationElement);

  if (!lastBreaker || !lastContent) {
    return 1;
  }

  const lastContentRect = lastContent.getBoundingClientRect();
  const lastBreakerRect = lastBreaker.getBoundingClientRect();
  if (
    lastContentRect.height === 0 &&
    lastContentRect.bottom === 0 &&
    lastBreakerRect.bottom === 0
  ) {
    return fallbackCount;
  }

  return computeNextPageCount({
    currentPageCount: Math.max(1, breakers.length),
    pageContentAreaHeight: contentHeight,
    visualScale: measureVisualScale(editorDom),
    lastElementBottom: lastContentRect.bottom,
    lastBreakerBottom: lastBreakerRect.bottom,
    breakerTops: breakers.map((el) => el.getBoundingClientRect().top),
  });
}

function parseExplicitPageCount(meta: unknown): number | null {
  if (typeof meta === 'number' && Number.isFinite(meta) && meta >= 1) {
    return Math.floor(meta);
  }
  if (
    meta &&
    typeof meta === 'object' &&
    'pageCount' in meta &&
    typeof (meta as { pageCount?: unknown }).pageCount === 'number'
  ) {
    const count = (meta as { pageCount: number }).pageCount;
    if (Number.isFinite(count) && count >= 1) {
      return Math.floor(count);
    }
  }
  return null;
}

/**
 * Replaces `tiptap-pagination-plus`'s core pagination plugin with a zoom-aware,
 * off-by-one-free, selection-isolated engine while preserving the exact
 * extension name (`PaginationPlus`), CSS variables, DOM structure, commands,
 * and `brDecoration` plugin (ADR-0133 Rev 2).
 */
export const StablePaginationPlus = PaginationPlus.extend({
  addProseMirrorPlugins() {
    const parentPlugins = this.parent?.() ?? [];
    // Keep auxiliary plugins (e.g. brDecoration) but replace the upstream
    // `pagination` plugin whose calculatePageCount has off-by-one shrink & zoom bugs.
    const keptParentPlugins = parentPlugins.filter((plugin) => {
      const key = (plugin.spec as { key?: { key?: string } })?.key?.key ?? '';
      return !key.startsWith('pagination');
    });

    const storage = this.storage as unknown as Record<string, unknown>;
    const options = this.options as unknown as Record<string, unknown>;
    // Seed storage from configured extension options (PaginationPlus.addStorage
    // pre-populates defaultOptions such as pageHeight=800 / pageGap=50, which
    // would otherwise shadow sheetSpec options until explicitly copied).
    const optionKeys = [
      'enabled',
      'pageHeight',
      'pageWidth',
      'marginTop',
      'marginBottom',
      'marginLeft',
      'marginRight',
      'pageGap',
      'pageGapBorderSize',
      'pageGapBorderColor',
      'pageBreakBackground',
      'contentMarginTop',
      'contentMarginBottom',
      'headerLeft',
      'headerRight',
      'footerLeft',
      'footerRight',
    ] as const;
    for (const key of optionKeys) {
      if (options[key] !== undefined) {
        storage[key] = options[key];
      }
    }
    const guard = new PaginationOscillationGuard();

    const stablePlugin = new Plugin<StablePaginationState>({
      key: stablePaginationKey,
      filterTransaction(tr) {
        if (tr.docChanged || tr.getMeta(PAGINATION_RESET_META_KEY)) {
          guard.reset();
        }
        return true;
      },
      state: {
        init: (_, state) => {
          const config = readEffectiveConfig(storage, options);
          const configSignature = serializeConfig(config);
          const decorations = DecorationSet.create(
            state.doc,
            createPaginationDecorations(config, 1, configSignature),
          );
          return {
            pageCount: 1,
            enabled: config.enabled,
            configSignature,
            decorations,
          };
        },
        apply: (tr, prev, _oldState, newState) => {
          const config = readEffectiveConfig(storage, options);
          const configSignature = serializeConfig(config);
          const explicitCount = parseExplicitPageCount(
            tr.getMeta(PAGINATION_COUNT_META_KEY),
          );

          if (!config.enabled) {
            if (!prev.enabled && prev.configSignature === configSignature) {
              return prev;
            }
            return {
              pageCount: 1,
              enabled: false,
              configSignature,
              decorations: DecorationSet.empty,
            };
          }

          const nextPageCount = explicitCount ?? prev.pageCount;
          const needsRebuild =
            !prev.enabled ||
            prev.configSignature !== configSignature ||
            nextPageCount !== prev.pageCount;

          if (needsRebuild) {
            return {
              pageCount: nextPageCount,
              enabled: true,
              configSignature,
              decorations: DecorationSet.create(
                newState.doc,
                createPaginationDecorations(
                  config,
                  nextPageCount,
                  configSignature,
                ),
              ),
            };
          }

          // Selection, focus, click, and non-structural transactions NEVER
          // rebuild pagination DOM (ADR-0133 Rev 2).
          if (tr.docChanged) {
            return {
              ...prev,
              decorations: prev.decorations.map(tr.mapping, newState.doc),
            };
          }
          return prev;
        },
      },
      props: {
        decorations(state) {
          return stablePaginationKey.getState(state)?.decorations ?? DecorationSet.empty;
        },
      },
      view: (editorView: EditorView) => {
        let rafId = 0;
        let lastAppliedConfigSig = '';
        let lastAppliedPageCount = 0;

        const scheduleMeasure = (view: EditorView) => {
          cancelAnimationFrame(rafId);
          rafId = requestAnimationFrame(() => {
            rafId = 0;
            if (view.isDestroyed) return;
            const pluginState = stablePaginationKey.getState(view.state);
            if (!pluginState || !pluginState.enabled) return;
            const config = readEffectiveConfig(storage, options);
            const nextCount = measureDomPageCount(
              view.dom,
              config,
              pluginState.pageCount,
            );
            if (nextCount === pluginState.pageCount) {
              syncPaginationMinHeight(view.dom, true);
              return;
            }
            if (!guard.shouldAllowReflow(pluginState.pageCount)) {
              syncPaginationMinHeight(view.dom, true);
              return;
            }
            const tr = view.state.tr.setMeta(PAGINATION_COUNT_META_KEY, {
              pageCount: nextCount,
            });
            tr.setMeta('addToHistory', false);
            view.dispatch(tr);
          });
        };

        // Initial post-mount sync & measure
        const initialConfig = readEffectiveConfig(storage, options);
        applyPaginationCssVars(editorView.dom, initialConfig);
        syncPaginationMinHeight(editorView.dom, initialConfig.enabled);
        lastAppliedConfigSig = serializeConfig(initialConfig);
        lastAppliedPageCount = 1;
        if (initialConfig.enabled) {
          scheduleMeasure(editorView);
        }

        return {
          update: (view, prevState) => {
            const config = readEffectiveConfig(storage, options);
            const pluginState = stablePaginationKey.getState(view.state);
            const prevPluginState = stablePaginationKey.getState(prevState);
            const configSig = serializeConfig(config);

            if (configSig !== lastAppliedConfigSig) {
              lastAppliedConfigSig = configSig;
              applyPaginationCssVars(view.dom, config);
              syncPaginationMinHeight(view.dom, config.enabled);
              guard.reset();
              if (config.enabled) {
                scheduleMeasure(view);
              }
              return;
            }

            if (!config.enabled) {
              syncPaginationMinHeight(view.dom, false);
              return;
            }

            const currentCount = pluginState?.pageCount ?? 1;
            const prevCount = prevPluginState?.pageCount ?? 1;
            const pageCountChanged =
              currentCount !== prevCount || currentCount !== lastAppliedPageCount;
            if (pageCountChanged) {
              lastAppliedPageCount = currentCount;
              syncPaginationMinHeight(view.dom, true);
              scheduleMeasure(view);
              return;
            }

            if (view.state.doc !== prevState.doc) {
              scheduleMeasure(view);
            }
          },
          destroy: () => {
            cancelAnimationFrame(rafId);
          },
        };
      },
    });

    // Also allow explicit `paginationSync` / `paginationReset` meta transactions
    // from `useWordPaginationSync` (e.g. after image `load` or `fonts.ready`)
    // to trigger a single coalesced measurement without touching selection txns.
    const syncTriggerPlugin = new Plugin({
      key: new PluginKey('stablePaginationSyncTrigger'),
      state: {
        init: () => 0,
        apply: (tr, prev) =>
          tr.getMeta(PAGINATION_SYNC_META_KEY) !== undefined ||
          tr.getMeta(PAGINATION_RESET_META_KEY) !== undefined
            ? prev + 1
            : prev,
      },
      view: () => {
        let rafId = 0;
        let lastTick = 0;
        return {
          update: (view) => {
            const tick =
              (syncTriggerPlugin.getState(view.state) as number | undefined) ?? 0;
            if (tick === lastTick) return;
            lastTick = tick;
            cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(() => {
              rafId = 0;
              if (view.isDestroyed) return;
              const pluginState = stablePaginationKey.getState(view.state);
              if (!pluginState || !pluginState.enabled) return;
              const config = readEffectiveConfig(storage, options);
              const nextCount = measureDomPageCount(
                view.dom,
                config,
                pluginState.pageCount,
              );
              if (nextCount === pluginState.pageCount) {
                syncPaginationMinHeight(view.dom, true);
                return;
              }
              if (!guard.shouldAllowReflow(pluginState.pageCount)) {
                syncPaginationMinHeight(view.dom, true);
                return;
              }
              const tr = view.state.tr.setMeta(PAGINATION_COUNT_META_KEY, {
                pageCount: nextCount,
              });
              tr.setMeta('addToHistory', false);
              view.dispatch(tr);
            });
          },
          destroy: () => {
            cancelAnimationFrame(rafId);
          },
        };
      },
    });

    return [stablePlugin, syncTriggerPlugin, ...keptParentPlugins];
  },
});
