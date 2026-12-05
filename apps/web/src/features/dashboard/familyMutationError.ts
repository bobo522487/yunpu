/**
 * 按错误码分类家族写入失败（ADR-0031）。
 *
 * 只有 `VERSION_CONFLICT` 才属于版本冲突，可以提供「刷新最新数据」入口；
 * 其它 409（最后一位所有者保护等）只是普通冲突，刷新无法解决，
 * 只展示调用点传入的具体指引文案。
 */
export function classifyFamilyMutationError(
  code: string | undefined,
  fallbackMessage: string,
): { kind: 'version_conflict' | 'conflict'; message: string } {
  return {
    kind: code === 'VERSION_CONFLICT' ? 'version_conflict' : 'conflict',
    message: fallbackMessage,
  };
}