import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

export interface StorageConfig {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  /** S3 path-style 开关：本地 pgsty/silo 为 true，阿里云 OSS S3 兼容端点必须为 false。 */
  forcePathStyle?: boolean;
}

export interface StoredObjectSummary {
  key: string;
  lastModified?: Date;
  size?: number;
}

/**
 * Unified 4-operation object storage seam (put / get / list / delete).
 * Production uses the S3/OSS adapter; unit tests inject or activate the
 * in-memory adapter without spying on module exports.
 */
export interface ObjectStorageAdapter {
  putObject(key: string, body: Uint8Array, contentType?: string): Promise<void>;
  getObject(key: string): Promise<Uint8Array | undefined>;
  listObjects(prefix: string): Promise<StoredObjectSummary[]>;
  deleteObjects(keys: string[]): Promise<string[]>;
}

export interface InMemoryStoredObject {
  body: Uint8Array;
  contentType?: string;
  lastModified?: Date;
}

export type InMemoryObjectStorageAdapter = ObjectStorageAdapter & {
  objects: Map<string, InMemoryStoredObject>;
};

export interface InMemoryObjectSeed {
  key: string;
  body?: Uint8Array;
  contentType?: string;
  lastModified?: Date;
}

/**
 * In-memory ObjectStorageAdapter for unit tests (supports put/get/list/delete,
 * optional pre-seeded entries with custom lastModified for GC tests, and direct
 * `.objects` map inspection).
 */
export function createInMemoryObjectStorageAdapter(
  initial: ReadonlyArray<InMemoryObjectSeed> = [],
): InMemoryObjectStorageAdapter {
  const objects = new Map<string, InMemoryStoredObject>();
  for (const entry of initial) {
    objects.set(entry.key, {
      body: entry.body ? new Uint8Array(entry.body) : new Uint8Array(),
      contentType: entry.contentType,
      lastModified: entry.lastModified,
    });
  }

  return {
    objects,
    async putObject(key, body, contentType) {
      objects.set(key, {
        body: new Uint8Array(body),
        contentType,
        lastModified: new Date(),
      });
    },
    async getObject(key) {
      const found = objects.get(key);
      return found ? new Uint8Array(found.body) : undefined;
    },
    async listObjects(prefix) {
      const results: StoredObjectSummary[] = [];
      for (const [key, item] of objects.entries()) {
        if (!key.startsWith(prefix)) continue;
        results.push({
          key,
          lastModified: item.lastModified,
          size: item.body.byteLength,
        });
      }
      return results;
    },
    async deleteObjects(keys) {
      if (keys.length === 0) return [];
      const deleted: string[] = [];
      for (const key of keys) {
        objects.delete(key);
        deleted.push(key);
      }
      return deleted;
    },
  };
}

let s3Client: S3Client | undefined;
let storageConfig: StorageConfig | undefined;
let activeStorageOverride: ObjectStorageAdapter | undefined;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Initialise the S3-compatible client. Failures are thrown: the caller owns
 * the process lifecycle and decides whether a bad storage config is fatal.
 */
export async function initStorage(config: StorageConfig): Promise<void> {
  storageConfig = config;
  s3Client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle ?? true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  try {
    await s3Client.send(new HeadBucketCommand({ Bucket: config.bucket }));
  } catch (headError) {
    const statusCode = (
      headError as { $metadata?: { httpStatusCode?: number } } | undefined
    )?.$metadata?.httpStatusCode;
    if (statusCode === 403) {
      throw new Error(
        `storage init failed: HeadBucket HTTP 403 Forbidden for bucket "${config.bucket}" at ${config.endpoint} (verify RAM oss:GetBucketInfo permission on bucket resource and bucket region/owner)`,
      );
    }
    try {
      await s3Client.send(new CreateBucketCommand({ Bucket: config.bucket }));
    } catch (createError) {
      throw new Error(
        `storage init failed: head=${errorMessage(headError)}; create=${errorMessage(createError)}`,
      );
    }
  }
}

export interface StorageCheck {
  up: boolean;
  reason?: string;
}

export async function checkStorage(): Promise<StorageCheck> {
  const config = storageConfig;
  if (!config) {
    return { up: false, reason: "storage not initialized" };
  }

  try {
    await s3().send(new HeadBucketCommand({ Bucket: config.bucket }));
    return { up: true };
  } catch (error) {
    return {
      up: false,
      reason: `bucket not accessible with environment credentials: ${errorMessage(error)}`,
    };
  }
}

function s3(): S3Client {
  if (!s3Client) {
    throw new Error("storage not initialized");
  }
  return s3Client;
}

export const s3ObjectStorageAdapter: ObjectStorageAdapter = {
  async putObject(
    key: string,
    body: Uint8Array,
    contentType?: string,
  ): Promise<void> {
    const config = storageConfig;
    if (!config) throw new Error("storage not initialized");
    await s3().send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: key,
        Body: body,
        ...(contentType ? { ContentType: contentType } : {}),
      }),
    );
  },

  async listObjects(prefix: string): Promise<StoredObjectSummary[]> {
    const config = storageConfig;
    if (!config) throw new Error("storage not initialized");

    const results: StoredObjectSummary[] = [];
    let continuationToken: string | undefined;
    do {
      const response = await s3().send(
        new ListObjectsV2Command({
          Bucket: config.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );
      for (const item of response.Contents ?? []) {
        if (!item.Key) continue;
        results.push({
          key: item.Key,
          lastModified: item.LastModified,
          size: item.Size,
        });
      }
      continuationToken = response.IsTruncated
        ? response.NextContinuationToken
        : undefined;
    } while (continuationToken);
    return results;
  },

  async deleteObjects(keys: string[]): Promise<string[]> {
    const config = storageConfig;
    if (!config) throw new Error("storage not initialized");
    if (keys.length === 0) return [];

    const deleted: string[] = [];
    const errors: string[] = [];
    const chunkSize = 1000;
    for (let offset = 0; offset < keys.length; offset += chunkSize) {
      const chunk = keys.slice(offset, offset + chunkSize);
      const response = await s3().send(
        new DeleteObjectsCommand({
          Bucket: config.bucket,
          Delete: {
            Objects: chunk.map((Key) => ({ Key })),
            Quiet: false,
          },
        }),
      );
      for (const entry of response.Deleted ?? []) {
        if (entry.Key) deleted.push(entry.Key);
      }
      for (const err of response.Errors ?? []) {
        errors.push(
          `${err.Key ?? "unknown"}: ${err.Code ?? "error"} ${err.Message ?? ""}`.trim(),
        );
      }
    }
    if (errors.length > 0) {
      throw new Error(`storage deleteObjects failed: ${errors.join("; ")}`);
    }
    return deleted;
  },

  async getObject(key: string): Promise<Uint8Array | undefined> {
    const config = storageConfig;
    if (!config) throw new Error("storage not initialized");
    try {
      const result = await s3().send(
        new GetObjectCommand({
          Bucket: config.bucket,
          Key: key,
        }),
      );
      if (!result.Body) return undefined;
      const bytes = await result.Body.transformToByteArray();
      return new Uint8Array(bytes);
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (name === "NoSuchKey" || name === "NotFound") return undefined;
      throw error;
    }
  },
};

/**
 * Override the active storage adapter (intended for tests using `app.request`).
 * Pass `undefined` to restore the default S3/OSS adapter.
 */
export function setActiveObjectStorage(
  adapter: ObjectStorageAdapter | undefined,
): void {
  activeStorageOverride = adapter;
}

export function getActiveObjectStorage(): ObjectStorageAdapter {
  return activeStorageOverride ?? s3ObjectStorageAdapter;
}

/**
 * Default ObjectStorageAdapter delegating to the active override (if any) or
 * the S3/OSS adapter.
 */
export const defaultObjectStorage: ObjectStorageAdapter = {
  putObject: (key, body, contentType) =>
    getActiveObjectStorage().putObject(key, body, contentType),
  getObject: (key) => getActiveObjectStorage().getObject(key),
  listObjects: (prefix) => getActiveObjectStorage().listObjects(prefix),
  deleteObjects: (keys) => getActiveObjectStorage().deleteObjects(keys),
};

export function putObject(
  key: string,
  body: Uint8Array,
  contentType?: string,
): Promise<void> {
  return defaultObjectStorage.putObject(key, body, contentType);
}

export function listObjects(prefix: string): Promise<StoredObjectSummary[]> {
  return defaultObjectStorage.listObjects(prefix);
}

export function deleteObjects(keys: string[]): Promise<string[]> {
  return defaultObjectStorage.deleteObjects(keys);
}

export function getObject(key: string): Promise<Uint8Array | undefined> {
  return defaultObjectStorage.getObject(key);
}
