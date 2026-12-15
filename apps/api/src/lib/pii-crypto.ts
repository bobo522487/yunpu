import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import type { PersonAttributeKind } from "@yunpu/shared";

const CIPHER_VERSION = 1;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

export interface PiiKeyMaterial {
  encryptionKey: Buffer;
  blindIndexPepper: Buffer;
}

/**
 * Derive 32-byte AES-256-GCM key and 32-byte HMAC blind-index pepper via HKDF-SHA256.
 * Production should configure dedicated `PERSON_PII_KEY`; falls back to `BETTER_AUTH_SECRET`
 * in development/test environments.
 */
export function derivePiiKeys(secretInput?: string): PiiKeyMaterial {
  const secret =
    secretInput ??
    process.env.PERSON_PII_KEY ??
    process.env.BETTER_AUTH_SECRET ??
    "yunpu-dev-fallback-pii-secret-32b!";
  const ikm = Buffer.from(secret, "utf8");
  const salt = Buffer.from("yunpu:person-pii:v1", "utf8");

  const encryptionKey = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("aes-256-gcm", "utf8"), 32),
  );
  const blindIndexPepper = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("hmac-blind-index", "utf8"), 32),
  );

  return { encryptionKey, blindIndexPepper };
}

export function encryptSensitiveValue(plainText: string, key: Buffer): Buffer {
  if (key.length !== 32) {
    throw new Error("AES-256-GCM key must be exactly 32 bytes");
  }
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainText, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from([CIPHER_VERSION]), iv, tag, encrypted]);
}

export function decryptSensitiveValue(payload: Buffer, key: Buffer): string {
  if (key.length !== 32) {
    throw new Error("AES-256-GCM key must be exactly 32 bytes");
  }
  const minLength = 1 + IV_BYTES + AUTH_TAG_BYTES;
  if (payload.length < minLength) {
    throw new Error("Encrypted payload is truncated");
  }
  const version = payload[0];
  if (version !== CIPHER_VERSION) {
    throw new Error(`Unsupported cipher version: ${version}`);
  }
  const iv = payload.subarray(1, 1 + IV_BYTES);
  const tag = payload.subarray(1 + IV_BYTES, 1 + IV_BYTES + AUTH_TAG_BYTES);
  const ciphertext = payload.subarray(1 + IV_BYTES + AUTH_TAG_BYTES);

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}

export function maskSensitiveValue(
  kind: PersonAttributeKind | "id_card",
  rawValue: string,
): string {
  const value = rawValue.trim();
  if (value.length === 0) return "";
  if (kind === "id_card" && value.length >= 10) {
    return `${value.slice(0, 6)}${"*".repeat(value.length - 10)}${value.slice(-4)}`;
  }
  if (kind === "phone" && value.length >= 7) {
    return `${value.slice(0, 3)}****${value.slice(-4)}`;
  }
  if (value.length <= 4) {
    return "*".repeat(value.length);
  }
  return `${value.slice(0, 2)}${"*".repeat(Math.max(2, value.length - 5))}${value.slice(-3)}`;
}
