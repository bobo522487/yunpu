export interface MediaStorageAdapter {
  putObject(key: string, body: Uint8Array, contentType: string): Promise<void>;
  getObject(key: string): Promise<Uint8Array | null>;
}

/**
 * In-memory storage adapter for unit tests (tests truncation, magic-byte validation,
 * and ADR-0019 namespace isolation without touching S3).
 */
export function createInMemoryMediaStorageAdapter(): MediaStorageAdapter & {
  objects: Map<string, { body: Uint8Array; contentType: string }>;
} {
  const objects = new Map<string, { body: Uint8Array; contentType: string }>();
  return {
    objects,
    async putObject(key, body, contentType) {
      objects.set(key, { body: new Uint8Array(body), contentType });
    },
    async getObject(key) {
      const found = objects.get(key);
      return found ? new Uint8Array(found.body) : null;
    },
  };
}
