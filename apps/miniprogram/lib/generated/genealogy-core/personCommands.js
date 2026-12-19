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
exports.parseOptionalYear = exports.normalizeSex = exports.extractYearFromDateText = exports.buildStructuredPlaceFromText = exports.buildStructuredDateFromText = exports.buildVitalNameCommand = exports.buildVitalGenderCommand = exports.buildInlinePersonAggregateCommand = exports.buildEditPersonAggregateCommand = exports.buildCreateRelativeCommand = exports.buildCreateProgenitorCommand = exports.buildBiographySaveCommand = void 0;
/**
 * 人物聚合（Person Aggregate）双端统一写命令模块（ADR-0097 §1）。
 *
 * 零运行时依赖，纯 TypeScript；此文件仅作无环子模块的统一门面重导出。
 */
var personAggregateCommands_1 = require("./personAggregateCommands");
Object.defineProperty(exports, "buildBiographySaveCommand", { enumerable: true, get: function () { return personAggregateCommands_1.buildBiographySaveCommand; } });
Object.defineProperty(exports, "buildCreateProgenitorCommand", { enumerable: true, get: function () { return personAggregateCommands_1.buildCreateProgenitorCommand; } });
Object.defineProperty(exports, "buildCreateRelativeCommand", { enumerable: true, get: function () { return personAggregateCommands_1.buildCreateRelativeCommand; } });
Object.defineProperty(exports, "buildEditPersonAggregateCommand", { enumerable: true, get: function () { return personAggregateCommands_1.buildEditPersonAggregateCommand; } });
Object.defineProperty(exports, "buildInlinePersonAggregateCommand", { enumerable: true, get: function () { return personAggregateCommands_1.buildInlinePersonAggregateCommand; } });
Object.defineProperty(exports, "buildVitalGenderCommand", { enumerable: true, get: function () { return personAggregateCommands_1.buildVitalGenderCommand; } });
Object.defineProperty(exports, "buildVitalNameCommand", { enumerable: true, get: function () { return personAggregateCommands_1.buildVitalNameCommand; } });
var personCommandHelpers_1 = require("./personCommandHelpers");
Object.defineProperty(exports, "buildStructuredDateFromText", { enumerable: true, get: function () { return personCommandHelpers_1.buildStructuredDateFromText; } });
Object.defineProperty(exports, "buildStructuredPlaceFromText", { enumerable: true, get: function () { return personCommandHelpers_1.buildStructuredPlaceFromText; } });
Object.defineProperty(exports, "extractYearFromDateText", { enumerable: true, get: function () { return personCommandHelpers_1.extractYearFromDateText; } });
Object.defineProperty(exports, "normalizeSex", { enumerable: true, get: function () { return personCommandHelpers_1.normalizeSex; } });
Object.defineProperty(exports, "parseOptionalYear", { enumerable: true, get: function () { return personCommandHelpers_1.parseOptionalYear; } });
__exportStar(require("./personCommandTypes"), exports);
