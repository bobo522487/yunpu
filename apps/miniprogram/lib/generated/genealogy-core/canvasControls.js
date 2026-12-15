"use strict";
/**
 * 画布世次标尺投影与缩放控制纯规则（ADR-0085）。
 *
 * 像素尺寸（卡片宽高、代间距、标尺最小文字步距）由各端按屏幕密度注入，
 * 本模块只封装与平台无关的屏幕投影、视口裁剪、低缩放抽稀与缩放边界判定。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.computeGenerationRulerTicks = computeGenerationRulerTicks;
exports.computeZoomControlState = computeZoomControlState;
function computeGenerationRulerTicks(input) {
    var _a;
    const startGen = Math.max(1, input.minGeneration);
    const count = Math.max(input.maxGeneration - startGen + 1, 1);
    const safeZoom = Number.isFinite(input.zoom) ? Math.max(0.05, input.zoom) : 1;
    const viewportOffset = Number.isFinite(input.viewportOffsetPx)
        ? input.viewportOffsetPx
        : 0;
    const stepScreen = input.stepWorld * safeZoom;
    const stride = Math.max(1, Math.ceil(input.minLabelSpacingPx / stepScreen));
    const overscanPx = Math.max(stepScreen, (_a = input.minOverscanPx) !== null && _a !== void 0 ? _a : 96);
    const getBandStartPx = (idx) => viewportOffset + (input.originWorld + idx * input.stepWorld) * safeZoom;
    const isInViewport = (startPx) => {
        if (input.viewportExtentPx <= 0)
            return true;
        const endPx = startPx + stepScreen;
        return (endPx >= -overscanPx && startPx <= input.viewportExtentPx + overscanPx);
    };
    const activeIdx = input.activeGeneration !== null &&
        input.activeGeneration >= startGen &&
        input.activeGeneration < startGen + count
        ? input.activeGeneration - startGen
        : -1;
    const activeCenterPx = activeIdx >= 0 ? getBandStartPx(activeIdx) + stepScreen / 2 : null;
    const ticks = [];
    for (let idx = 0; idx < count; idx += 1) {
        const positionPx = getBandStartPx(idx);
        if (!isInViewport(positionPx))
            continue;
        const isActive = idx === activeIdx;
        const isStrided = idx % stride === 0;
        const centerPx = positionPx + stepScreen / 2;
        let showLabel = isActive || isStrided;
        if (showLabel &&
            !isActive &&
            stride > 1 &&
            activeCenterPx !== null &&
            Math.abs(centerPx - activeCenterPx) < input.minLabelSpacingPx) {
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
/**
 * 画布工具条缩放状态：百分比与边界禁用态（与 Web CanvasToolbar / 小程序工具条同口径）。
 */
function computeZoomControlState(scale, minScale, maxScale, epsilon = 0.001) {
    const numeric = Number(scale);
    const value = Number.isFinite(numeric) && numeric > 0 ? numeric : 1;
    return {
        zoomPercent: Math.round(value * 100),
        canZoomIn: value < maxScale - epsilon,
        canZoomOut: value > minScale + epsilon,
    };
}
