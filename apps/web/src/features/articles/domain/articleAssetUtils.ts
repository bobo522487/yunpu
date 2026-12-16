export function extractAssetFileName(objectKey: string): string {
  return objectKey.split('/').pop() ?? objectKey;
}
