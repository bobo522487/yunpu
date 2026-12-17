"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.toChineseNumber = toChineseNumber;
exports.formatGenerationLabel = formatGenerationLabel;
exports.getPersonSiblingSortOrder = getPersonSiblingSortOrder;
const CN_DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
/** 阿拉伯数字转中文小写数字（1 → 一，12 → 十二，105 → 一百零五）。 */
function toChineseNumber(value) {
    const num = Math.floor(Number(value));
    if (!Number.isFinite(num) || num <= 0)
        return "";
    if (num < 10)
        return CN_DIGITS[num];
    if (num === 10)
        return "十";
    if (num < 20)
        return `十${CN_DIGITS[num - 10]}`;
    if (num < 100) {
        const tens = Math.floor(num / 10);
        const ones = num % 10;
        return `${CN_DIGITS[tens]}十${ones > 0 ? CN_DIGITS[ones] : ""}`;
    }
    return String(num);
}
/**
 * 规范世次文案：`12世`（阿拉伯数字紧接「世」字，无「第」字与空格）；非法世次回退空串。
 * 谱书版面（古籍排版）另按 Web `toChineseNumeral` 产 `第十二世`，属版面字体域，
 * 不复用本函数（ADR-0085 PR3 第六批）。
 */
function formatGenerationLabel(generation) {
    const num = Math.floor(Number(generation));
    if (!Number.isFinite(num) || num <= 0)
        return "";
    return `${num}世`;
}
/** 兄弟排序号：取自「主父」亲子关系的 sortOrder，缺省返回 null。 */
function getPersonSiblingSortOrder(topology, personId) {
    var _a;
    var _b;
    return (_b = (_a = topology.primaryParentByChild.get(personId)) === null || _a === void 0 ? void 0 : _a.sortOrder) !== null && _b !== void 0 ? _b : null;
}
