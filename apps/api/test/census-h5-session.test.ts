import { describe, expect, it } from "vitest";
import {
  deriveCensusPhoneLookupId,
  deriveH5SubmitterKey,
  generateH5SubmitterToken,
  parsePhoneRecoveryRecord,
  signMpCensusToken,
  verifyH5SubmitterToken,
  verifyMpCensusToken,
} from "../src/modules/census/submission-codec";

describe("H5 census submitter codec", () => {
  const secret = "test-secret-for-h5-census";

  it("generates server-signed high-entropy submitter tokens and rejects forged tokens", () => {
    const tokenA = generateH5SubmitterToken({ secret });
    const tokenB = generateH5SubmitterToken({ secret });

    expect(tokenA).toMatch(/^[a-f0-9]{64}\.[a-f0-9]{32}$/);
    expect(tokenB).toMatch(/^[a-f0-9]{64}\.[a-f0-9]{32}$/);
    expect(tokenA).not.toBe(tokenB);

    expect(verifyH5SubmitterToken(tokenA, { secret })).toBe(tokenA);
    expect(verifyH5SubmitterToken(tokenA, { secret: "wrong-secret" })).toBeNull();
    expect(
      verifyH5SubmitterToken("client-forged-arbitrary-token-123456", { secret }),
    ).toBeNull();
    expect(verifyH5SubmitterToken(`${tokenA}0`, { secret })).toBeNull();

    const keyA1 = deriveH5SubmitterKey(tokenA, { secret });
    const keyA2 = deriveH5SubmitterKey(tokenA, { secret });
    const keyB = deriveH5SubmitterKey(tokenB, { secret });

    expect(keyA1).toBe(keyA2);
    expect(keyA1).toMatch(/^h5:[a-f0-9]{32}$/);
    expect(keyA1).not.toContain(tokenA);
    expect(keyA1).not.toBe(keyB);
  });

  it("round-trips an H5 submitter key and submitterToken through signed census tokens", () => {
    const token = generateH5SubmitterToken({ secret });
    const submitterKey = deriveH5SubmitterKey(token, { secret });
    const nowMs = Date.UTC(2026, 11, 13, 8, 0, 0);

    const signed = signMpCensusToken(submitterKey, {
      secret,
      ttlSeconds: 3600,
      nowMs,
      submitterToken: token,
    });

    const verified = verifyMpCensusToken(signed.mpToken, {
      secret,
      nowMs: nowMs + 1000,
    });
    expect(verified?.openid).toBe(submitterKey);
    expect(verified?.submitterToken).toBe(token);

    const expired = verifyMpCensusToken(signed.mpToken, {
      secret,
      nowMs: nowMs + 3601 * 1000,
    });
    expect(expired).toBeNull();
  });

  it("hashes normalized phone numbers with server HMAC secret without leaking plaintext", () => {
    const id1 = deriveCensusPhoneLookupId("13800138000", { secret });
    const id2 = deriveCensusPhoneLookupId(" 13800138000 ", { secret });
    const id3 = deriveCensusPhoneLookupId("13900139000", { secret });
    const idOtherSecret = deriveCensusPhoneLookupId("13800138000", {
      secret: "another-secret",
    });

    expect(id1).toBe(id2);
    expect(id1).toMatch(/^census:phone-key:[a-f0-9]{32}$/);
    expect(id1).not.toContain("13800138000");
    expect(id1).not.toBe(id3);
    expect(id1).not.toBe(idOtherSecret);
  });

  it("parses both structured JSON and legacy plain phone recovery records", () => {
    const token = generateH5SubmitterToken({ secret });
    const key = deriveH5SubmitterKey(token, { secret });

    expect(
      parsePhoneRecoveryRecord(
        JSON.stringify({ submitterKey: key, submitterToken: token }),
      ),
    ).toEqual({ submitterKey: key, submitterToken: token });

    expect(parsePhoneRecoveryRecord(key)).toEqual({
      submitterKey: key,
      submitterToken: null,
    });
  });
});
