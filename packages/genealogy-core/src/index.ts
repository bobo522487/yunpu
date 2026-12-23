/**
 * 云谱谱系共享核心（ADR-0085）。
 *
 * 纯 TypeScript：不依赖 React / DOM / wx / 数据库，Web 工作台与微信小程序共用同一套
 * 拓扑判定、布局次序、世次、亲属称谓、卡片文案、标尺缩放、权限谓词、人物详情派生、写命令与谱书展示视图模型规则。
 */

export * from "./bookPublication";
export * from "./canvasControls";
export * from "./date";
export * from "./display";
export * from "./generation";
export * from "./kinship";
export * from "./layout";
export * from "./permissions";
export * from "./personCommands";
export * from "./personDetail";
export * from "./personEditor";
export * from "./personEventModel";
export * from "./personNameTaxonomy";
export * from "./progressiveFolding";
export * from "./projection";
export * from "./relativeGraphCommands";
export * from "./topology";
export * from "./types";
