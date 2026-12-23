"use strict";
/**
 * 云谱谱系共享核心（ADR-0085）。
 *
 * 纯 TypeScript：不依赖 React / DOM / wx / 数据库，Web 工作台与微信小程序共用同一套
 * 拓扑判定、布局次序、世次、亲属称谓、卡片文案、标尺缩放、权限谓词、人物详情派生、写命令与谱书展示视图模型规则。
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
__exportStar(require("./bookPublication"), exports);
__exportStar(require("./canvasControls"), exports);
__exportStar(require("./date"), exports);
__exportStar(require("./display"), exports);
__exportStar(require("./generation"), exports);
__exportStar(require("./kinship"), exports);
__exportStar(require("./layout"), exports);
__exportStar(require("./permissions"), exports);
__exportStar(require("./personCommands"), exports);
__exportStar(require("./personDetail"), exports);
__exportStar(require("./personEditor"), exports);
__exportStar(require("./personEventModel"), exports);
__exportStar(require("./personNameTaxonomy"), exports);
__exportStar(require("./progressiveFolding"), exports);
__exportStar(require("./projection"), exports);
__exportStar(require("./relativeGraphCommands"), exports);
__exportStar(require("./topology"), exports);
__exportStar(require("./types"), exports);
