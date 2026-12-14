/**
 * 云谱谱系共享核心（ADR-0085）。
 *
 * 纯 TypeScript：不依赖 React / DOM / wx / 数据库，Web 工作台与微信小程序共用同一套
 * 拓扑判定、布局次序、世次、亲属称谓与卡片文案规则。
 */

export * from "./date";
export * from "./display";
export * from "./generation";
export * from "./kinship";
export * from "./layout";
export * from "./projection";
export * from "./topology";
export * from "./types";
