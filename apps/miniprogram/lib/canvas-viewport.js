/**
 * 谱系画布视口裁剪纯函数（P1 性能优化）：
 * 仅在 100% 缩放且节点总数超过阈值时，按当前视口 + 边距过滤 units/horizontalRows/connectors，
 * 降低大树展开全谱时的 WXML 节点数与 setData 负载；缩放不为 1 或小树时原样返回全量。
 *
 * 坐标约定：scale=1 时 movable-view 输出 screen = world + view（与 lineage-viewport.js 一致）。
 */

const DEFAULT_VIEWPORT_MARGIN_PX = 120;
const DEFAULT_CULL_THRESHOLD = 120;

function finiteNumber(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function intersects(rect, box) {
  if (!rect) return false;
  const x = finiteNumber(rect.x, 0);
  const y = finiteNumber(rect.y, 0);
  const width = Math.max(0, finiteNumber(rect.width, 0));
  const height = Math.max(0, finiteNumber(rect.height, 0));
  return (
    x < box.right &&
    x + width > box.left &&
    y < box.bottom &&
    y + height > box.top
  );
}

function hashString(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function buildSignature(units, rows, connectors, culled) {
  const unitIds = units.map((u) => u && u.id).join(",");
  const rowIds = rows.map((r) => r && r.id).join(",");
  const connectorKey = connectors
    .map((c) => `${c && c.x},${c && c.y},${c && c.width},${c && c.height}`)
    .join(";");
  return `${culled ? "c" : "f"}:${units.length}:${rows.length}:${connectors.length}:${hashString(unitIds)}:${hashString(rowIds)}:${hashString(connectorKey)}`;
}

function computeVisibleCanvasItems(input) {
  const opts = input || {};
  const units = Array.isArray(opts.units) ? opts.units : [];
  const rows = Array.isArray(opts.rows) ? opts.rows : [];
  const connectors = Array.isArray(opts.connectors) ? opts.connectors : [];
  const scale = finiteNumber(opts.scale, 1);
  const threshold = finiteNumber(opts.threshold, DEFAULT_CULL_THRESHOLD);
  const margin = Math.max(
    0,
    finiteNumber(opts.marginPx, DEFAULT_VIEWPORT_MARGIN_PX),
  );

  const total = units.length + rows.length;
  const fallback = () => ({
    units,
    rows,
    connectors,
    culled: false,
    signature: buildSignature(units, rows, connectors, false),
  });

  if (scale !== 1 || total <= threshold) {
    return fallback();
  }

  const viewportWidth = finiteNumber(opts.viewportWidth, 0);
  const viewportHeight = finiteNumber(opts.viewportHeight, 0);
  if (viewportWidth <= 0 || viewportHeight <= 0) {
    return fallback();
  }

  const viewX = finiteNumber(opts.viewX, 0);
  const viewY = finiteNumber(opts.viewY, 0);
  const box = {
    left: -viewX - margin,
    top: -viewY - margin,
    right: -viewX + viewportWidth + margin,
    bottom: -viewY + viewportHeight + margin,
  };

  const visibleUnits = units.filter((unit) => intersects(unit, box));
  const visibleRows = rows.filter((row) => intersects(row, box));
  const visibleConnectors = connectors.filter((connector) =>
    intersects(connector, box),
  );

  return {
    units: visibleUnits,
    rows: visibleRows,
    connectors: visibleConnectors,
    culled: true,
    signature: buildSignature(
      visibleUnits,
      visibleRows,
      visibleConnectors,
      true,
    ),
  };
}

module.exports = {
  DEFAULT_VIEWPORT_MARGIN_PX,
  DEFAULT_CULL_THRESHOLD,
  computeVisibleCanvasItems,
};
