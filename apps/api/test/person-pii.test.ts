import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  canViewVisibility,
  decryptSensitiveValue,
  defaultVisibilityForAttributeKind,
  encryptSensitiveValue,
  filterVisibleItems,
  isViewerSensitiveAttributeKind,
  maskSensitiveValue,
} from "../src/modules/person/pii";
import { derivePiiKeys } from "../src/modules/person/pii-keys";

const TEST_KEY = Buffer.alloc(32, 0x42);

describe("person PII crypto, masking, blind index & visibility seam", () => {
  it("encrypts and decrypts sensitive values with AES-256-GCM and rejects tampered ciphertext", () => {
    const plain = "511402199001011234";
    const enc1 = encryptSensitiveValue(plain, TEST_KEY);
    const enc2 = encryptSensitiveValue(plain, TEST_KEY);

    assert.notDeepEqual(enc1, enc2, "random IV must produce distinct ciphertexts");
    assert.equal(decryptSensitiveValue(enc1, TEST_KEY), plain);
    assert.equal(decryptSensitiveValue(enc2, TEST_KEY), plain);

    const tampered = Buffer.from(enc1);
    tampered[tampered.length - 1] ^= 0xff;
    assert.throws(() => decryptSensitiveValue(tampered, TEST_KEY));
  });

  it("masks id_card, passport, and phone without leaking full numbers", () => {
    assert.equal(
      maskSensitiveValue("id_card", "511402199001011234"),
      "511402********1234",
    );
    assert.equal(maskSensitiveValue("wechat", "wxid_123456"), "wx******456");
    assert.equal(maskSensitiveValue("phone", "13812345678"), "138****5678");
  });

  it("enforces role-based visibility filtering and sensitive defaults", () => {
    assert.equal(isViewerSensitiveAttributeKind("phone"), true);
    assert.equal(isViewerSensitiveAttributeKind("wechat"), true);
    assert.equal(isViewerSensitiveAttributeKind("email"), true);
    assert.equal(isViewerSensitiveAttributeKind("address"), true);
    assert.equal(isViewerSensitiveAttributeKind("occupation"), false);

    assert.equal(defaultVisibilityForAttributeKind("address"), "editors_only");
    assert.equal(defaultVisibilityForAttributeKind("phone"), "editors_only");
    assert.equal(defaultVisibilityForAttributeKind("occupation"), "clan");

    assert.equal(canViewVisibility("viewer", "public"), true);
    assert.equal(canViewVisibility("viewer", "clan"), true);
    assert.equal(canViewVisibility("viewer", "editors_only"), false);
    assert.equal(canViewVisibility("editor", "editors_only"), true);
    assert.equal(canViewVisibility("owner", "editors_only"), true);

    const rows = [
      { id: "1", visibility: "public" as const },
      { id: "2", visibility: "clan" as const },
      { id: "3", visibility: "editors_only" as const },
    ];
    assert.deepEqual(
      filterVisibleItems(rows, "viewer").map((r) => r.id),
      ["1", "2"],
    );
    assert.deepEqual(
      filterVisibleItems(rows, "editor").map((r) => r.id),
      ["1", "2", "3"],
    );
  });

  it("derives independent 32-byte encryption and blind-index keys via HKDF-SHA256", () => {
    const k1 = derivePiiKeys("test-master-secret-32-bytes-minimum");
    const k2 = derivePiiKeys("test-master-secret-32-bytes-minimum");
    const kOther = derivePiiKeys("another-master-secret-32-bytes-min");

    assert.equal(k1.encryptionKey.length, 32);
    assert.equal(k1.blindIndexPepper.length, 32);
    assert.deepEqual(k1.encryptionKey, k2.encryptionKey);
    assert.notDeepEqual(k1.encryptionKey, k1.blindIndexPepper);
    assert.notDeepEqual(k1.encryptionKey, kOther.encryptionKey);
  });
});
