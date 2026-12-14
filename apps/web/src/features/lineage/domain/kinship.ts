/**
 * 亲属称谓（ADR-0077）。
 *
 * 实现已收敛到 `@yunpu/genealogy-core`（ADR-0085），Web 与小程序的称谓、辈分口径只此一份；
 * 此文件仅做 re-export，保持既有调用点（`lineageSelfBinding`、`kinship.test`）不变。
 */
export {
  computeKinshipTitle,
  type KinshipGraphIndex,
  type KinshipPersonInfo,
  type KinshipResult,
  type KinshipSex,
} from '@yunpu/genealogy-core'