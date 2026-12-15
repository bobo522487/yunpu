import type { LayoutFixture } from './types'
import { topWifeUuidFixture } from './f1-top-wife-uuid'
import { multiSpouseFixture } from './f2-multi-spouse'
import { marriedInFixture } from './f3-married-in'
import { siblingOrderFixture } from './f4-sibling-order'
import { truncatedWindowFixture } from './f5-truncated-window'
import { viewerVisibilityFixture } from './f6-viewer-visibility'

/** 合成数据金样本：禁止使用真实族谱（含隐私），全部人物与关系均为虚构。 */
export const layoutFixtures: LayoutFixture[] = [
  topWifeUuidFixture,
  multiSpouseFixture,
  marriedInFixture,
  siblingOrderFixture,
  truncatedWindowFixture,
  viewerVisibilityFixture,
]

export type { ExpectedEdge, ExpectedNode, LayoutFixture } from './types'
export { topWifeUuidFixture } from './f1-top-wife-uuid'
export { multiSpouseFixture } from './f2-multi-spouse'
export { marriedInFixture } from './f3-married-in'
export { siblingOrderFixture } from './f4-sibling-order'
export { truncatedWindowFixture } from './f5-truncated-window'
export { viewerVisibilityFixture } from './f6-viewer-visibility'