import { describe, expect, it } from "vitest";
import {
  deriveCensusPhoneLookupId,
  deriveH5SubmitterKey,
  generateH5SubmitterToken,
  signMpCensusToken,
  verifyMpCensusToken,
} from "../src/modules/census/submission-codec";

describe("H5 census submitter codec", () => {
  it("generates unique high-entropy submitter tokens and derives deterministic prefixed keys", () => {
    const tokenA = generateH5SubmitterToken();
    const tokenB = generateH5SubmitterToken();

    expect(tokenA).toMatch(/^[a-f0-9]{64}$/);
    expect(tokenB).toMatch(/^[a-f0-9]{64}$/);
    expect(tokenA).not.toBe(tokenB);

    const keyA1 = deriveH5SubmitterKey(tokenA);
    const keyA2 = deriveH5SubmitterKey(tokenA);
    const keyB = deriveH5SubmitterKey(tokenB);

    expect(keyA1).toBe(keyA2);
    expect(keyA1).toMatch(/^h5:[a-f0-9]{32}$/);
    expect(keyA1).not.toContain(tokenA);
    expect(keyA1).not.toBe(keyB);
  });

  it("round-trips an H5 submitter key through signed census tokens", () => {
    const token = generateH5SubmitterToken();
    const submitterKey = deriveH5SubmitterKey(token);
    const nowMs = Date.UTC(2026, 11, 13, 8, 0, 0);

    const signed = signMpCensusToken(submitterKey, {
      secret: "test-secret-for-h5-census",
      ttlSeconds: 3600,
      nowMs,
    });

    const verified = verifyMpCensusToken(signed.mpToken, {
      secret: "test-secret-for-h5-census",
      nowMs: nowMs + 1000,
    });
    expect(verified?.openid).toBe(submitterKey);

    const expired = verifyMpCensusToken(signed.mpToken, {
      secret: "test-secret-for-h5-census",
      nowMs: nowMs + 3601 * 1000,
    });
    expect(expired).toBeNull();
  });

  it("hashes normalized phone numbers without leaking plaintext", () => {
    const id1 = deriveCensusPhoneLookupId("13800138000");
    const id2 = deriveCensusPhoneLookupId(" 13800138000 ");
    const id3 = deriveCensusPhoneLookupId("13900139000");

    expect(id1).toBe(id2);
    expect(id1).toMatch(/^census:phone-key:[a-f0-9]{32}$/);
    expect(id1).not.toContain("13800138000");
    expect(id1).not.toBe(id3);
  });
});
