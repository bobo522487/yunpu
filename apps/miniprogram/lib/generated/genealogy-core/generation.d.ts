/**
 * 世次与辈分文案：绝对世次（X世）是两端唯一的界面世次口径，
 * 不再出现「窗口第 X 世」这类相对世次文案（ADR-0085）。
 */
import type { Topology } from "./topology";
/** 阿拉伯数字转中文小写数字（1 → 一，12 → 十二，105 → 一百零五）。 */
export declare function toChineseNumber(value: number): string;
/**
 * 规范世次文案：`12世`（阿拉伯数字紧接「世」字，无「第」字与空格）；非法世次回退空串。
 * 谱书版面（古籍排版）另按 Web `toChineseNumeral` 产 `第十二世`，属版面字体域，
 * 不复用本函数（ADR-0085 PR3 第六批）。
 */
export declare function formatGenerationLabel(generation: number): string;
/** 兄弟排序号：取自「主父」亲子关系的 sortOrder，缺省返回 null。 */
export declare function getPersonSiblingSortOrder(topology: Topology, personId: string): number | null;
