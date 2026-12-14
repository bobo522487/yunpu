"use strict";
/**
 * 双端共享谱系核心的最小结构类型（ADR-0085）。
 *
 * 这里只声明「布局 / 世次 / 文案」真正需要的字段：
 * 端侧可以传入完整的 PersonDto / RelationDto，本包不会引用 React、DOM、wx 或数据库类型。
 */
Object.defineProperty(exports, "__esModule", { value: true });
