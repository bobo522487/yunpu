/**
 * 云谱小程序谱系画布纯视口数学模块（Candidate 05）：
 * 统一封装竖版与横版谱系图的居中定位、焦点复位与坐标收敛计算，
 * 零 wx 依赖，可独立单测，供 pages/lineage/tree.js 复用。
 */

const HORIZONTAL_LEFT_ANCHOR_PX = 48;
const VERTICAL_FOCUS_Y_RATIO = 0.38;
const DEFAULT_RESET_Y = 160;

function finiteOr(value, fallback) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * 计算将画布某一点居中到当前视口的目标位移与缩放值。
 */
function computeCenteredViewport(opts) {
  const raw = opts || {};
  const mode = raw.mode === "horizontal" ? "horizontal" : "vertical";
  const viewportWidth = finiteOr(raw.viewportWidth, 375);
  const viewportHeight = finiteOr(raw.viewportHeight, 520);
  const hCardWidth = finiteOr(raw.hCardWidth, 108);

  const isHorizontal = mode === "horizontal";
  const px = raw.point ? finiteOr(raw.point.x, 0) : 0;
  const py = raw.point ? finiteOr(raw.point.y, 0) : 0;

  const viewX = isHorizontal
    ? Math.min(
        0,
        Math.round(HORIZONTAL_LEFT_ANCHOR_PX - px + Math.round(hCardWidth / 2)),
      )
    : Math.min(0, Math.round(viewportWidth / 2 - px));

  const viewY = Math.min(
    0,
    Math.round(viewportHeight * VERTICAL_FOCUS_Y_RATIO - py),
  );

  return {
    viewX,
    viewY,
    scaleValue: 1,
  };
}

/**
 * 计算「复位视图」时的目标位移与缩放值：
 * - 若焦点人物存在有限布局坐标，则将其居中；
 * - 否则竖版居中画布水平中线、横版回零，纵轴回落到默认焦点高度。
 */
function computeResetViewport(opts) {
  const raw = opts || {};
  const mode = raw.mode === "horizontal" ? "horizontal" : "vertical";
  const canvasWidth = finiteOr(raw.canvasWidth, 375);
  const viewportWidth = finiteOr(raw.viewportWidth, 375);
  const viewportHeight = finiteOr(raw.viewportHeight, 520);
  const hCardWidth = finiteOr(raw.hCardWidth, 108);
  const focusPoint = raw.focusPoint || null;

  const isHorizontal = mode === "horizontal";
  if (
    focusPoint &&
    typeof focusPoint.x === "number" &&
    Number.isFinite(focusPoint.x) &&
    typeof focusPoint.y === "number" &&
    Number.isFinite(focusPoint.y)
  ) {
    return computeCenteredViewport({
      point: focusPoint,
      mode,
      viewportWidth,
      viewportHeight,
      hCardWidth,
    });
  }

  const viewX = isHorizontal
    ? 0
    : Math.min(0, Math.round(viewportWidth / 2 - canvasWidth / 2));
  const viewY = Math.min(
    0,
    Math.round(viewportHeight * VERTICAL_FOCUS_Y_RATIO - DEFAULT_RESET_Y),
  );

  return {
    viewX,
    viewY,
    scaleValue: 1,
  };
}

module.exports = {
  HORIZONTAL_LEFT_ANCHOR_PX,
  VERTICAL_FOCUS_Y_RATIO,
  DEFAULT_RESET_Y,
  computeCenteredViewport,
  computeResetViewport,
};
