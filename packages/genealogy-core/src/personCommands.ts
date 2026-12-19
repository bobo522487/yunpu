/**
 * 人物聚合（Person Aggregate）双端统一写命令模块（ADR-0097 §1）。
 *
 * 零运行时依赖，纯 TypeScript；此文件仅作无环子模块的统一门面重导出。
 */
export {
  buildBiographySaveCommand,
  buildCreateProgenitorCommand,
  buildCreateRelativeCommand,
  buildEditPersonAggregateCommand,
  buildInlinePersonAggregateCommand,
  buildVitalGenderCommand,
  buildVitalNameCommand,
} from "./personAggregateCommands";
export {
  buildStructuredDateFromText,
  buildStructuredPlaceFromText,
  extractYearFromDateText,
  normalizeSex,
  parseOptionalYear,
} from "./personCommandHelpers";
export * from "./personCommandTypes";
