/**
 * 云谱小程序谱书结构化只读阅读器薄适配层（ADR-0082）。
 * 核心排版与视图模型逻辑统一收口于 `@yunpu/genealogy-core/bookPublication`，
 * 本文件仅负责将平台无关的 `indentLevel` 换算为小程序 WXML 使用的 `indentRpx`。
 */

const {
  toChineseNumeral,
  htmlToParagraphs,
  extractBookToc,
  normalizeCompiledPage: normalizeCoreCompiledPage,
} = require("./generated/genealogy-core/bookPublication");

const TREE_INDENT_STEP_RPX = 28;

function normalizeCompiledPage(rawPage, index) {
  const vm = normalizeCoreCompiledPage(rawPage, index);
  if (vm.type === "lineage_tree") {
    return {
      ...vm,
      treePersons: vm.treePersons.map((tp) => ({
        ...tp,
        indentRpx: tp.indentLevel * TREE_INDENT_STEP_RPX,
      })),
    };
  }
  return vm;
}

module.exports = {
  toChineseNumeral,
  htmlToParagraphs,
  extractBookToc,
  normalizeCompiledPage,
};
