import { hkdfSync } from "node:crypto";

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
