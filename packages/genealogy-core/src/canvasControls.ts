/**
 * 画布世次标尺投影与缩放控制纯规则（ADR-0085）。
 *
 * 像素尺寸（卡片宽高、代间距、标尺最小文字步距）由各端按屏幕密度注入，
 * 本模块只封装与平台无关的屏幕投影、视口裁剪、低缩放抽稀与缩放边界判定。
 */

export interface GenerationRulerTick {
  generation: number;
  /** 屏幕坐标系下该世次区段的起始边偏移量（横向为左缘 X，竖向为上缘 Y） */
  positionPx: number;
  /** 屏幕坐标系下该世次区段的长度（横向为格宽，竖向为格高） */
  sizePx: number;
  isActive: boolean;
  /** 低缩放时防文字碰撞抽稀标志（当前高亮世次始终显示） */
  showLabel: boolean;
}

export interface ComputeGenerationRulerTicksInput {
  minGeneration: number;
  maxGeneration: number;
  activeGeneration: number | null;
  /** 主轴视口平移量（横向为 viewportX，竖向为 viewportY） */
  viewportOffsetPx: number;
  zoom: number;
  /** 画布主轴视口尺寸（横向为宽、竖向为高）；为 0 时不做裁剪 */
  viewportExtentPx: number;
  /** 单代世界坐标步距（px） */
  stepWorld: number;
  /** 首代（minGeneration）在世界坐标系下的区段起始位置（px） */
  originWorld: number;
  /** 相邻标签不碰撞的最小屏幕像素步距 */
  minLabelSpacingPx: number;
  /** 视口外扩缓冲下限（默认 96px） */
  minOverscanPx?: number;
}

export function computeGenerationRulerTicks(
  input: ComputeGenerationRulerTicksInput,
): GenerationRulerTick[] {
  const startGen = Math.max(1, input.minGeneration);
  const count = Math.max(input.maxGeneration - startGen + 1, 1);
  const safeZoom = Number.isFinite(input.zoom) ? Math.max(0.05, input.zoom) : 1;
  const viewportOffset = Number.isFinite(input.viewportOffsetPx)
    ? input.viewportOffsetPx
    : 0;

  const stepScreen = input.stepWorld * safeZoom;
  const stride = Math.max(1, Math.ceil(input.minLabelSpacingPx / stepScreen));
  const overscanPx = Math.max(stepScreen, input.minOverscanPx ?? 96);

  const getBandStartPx = (idx: number): number =>
    viewportOffset + (input.originWorld + idx * input.stepWorld) * safeZoom;

  const isInViewport = (startPx: number): boolean => {
    if (input.viewportExtentPx <= 0) return true;
    const endPx = startPx + stepScreen;
    return (
      endPx >= -overscanPx && startPx <= input.viewportExtentPx + overscanPx
    );
  };

  const activeIdx =
    input.activeGeneration !== null &&
    input.activeGeneration >= startGen &&
    input.activeGeneration < startGen + count
      ? input.activeGeneration - startGen
      : -1;
  const activeCenterPx =
    activeIdx >= 0 ? getBandStartPx(activeIdx) + stepScreen / 2 : null;

  const ticks: GenerationRulerTick[] = [];

  for (let idx = 0; idx < count; idx += 1) {
    const positionPx = getBandStartPx(idx);
    if (!isInViewport(positionPx)) continue;

    const isActive = idx === activeIdx;
    const isStrided = idx % stride === 0;
    const centerPx = positionPx + stepScreen / 2;

    let showLabel = isActive || isStrided;
    if (
      showLabel &&
      !isActive &&
      stride > 1 &&
      activeCenterPx !== null &&
      Math.abs(centerPx - activeCenterPx) < input.minLabelSpacingPx
    ) {
      showLabel = false;
    }

    ticks.push({
      generation: startGen + idx,
      positionPx,
      sizePx: stepScreen,
      isActive,
      showLabel,
    });
  }

  return ticks;
}

export interface ZoomControlState {
  zoomPercent: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
}

/**
 * 画布工具条缩放状态：百分比与边界禁用态（与 Web CanvasToolbar / 小程序工具条同口径）。
 */
export function computeZoomControlState(
  scale: number,
  minScale: number,
  maxScale: number,
  epsilon = 0.001,
): ZoomControlState {
  const numeric = Number(scale);
  const value = Number.isFinite(numeric) && numeric > 0 ? numeric : 1;
  return {
    zoomPercent: Math.round(value * 100),
    canZoomIn: value < maxScale - epsilon,
    canZoomOut: value > minScale + epsilon,
  };
}
