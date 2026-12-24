"use strict";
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
/**
 * 世系人物详情、家庭分组、事件时间线与属性跨端深模块（ADR-0085 / ADR-0086 / ADR-0087）。
 *
 * 纯 TypeScript、零外部运行时依赖；此文件仅作无环子模块的统一门面重导出。
 */
__exportStar(require("./personDetailFormat"), exports);
__exportStar(require("./personDetailTypes"), exports);
__exportStar(require("./personFamilyGroups"), exports);
__exportStar(require("./personTimeline"), exports);
