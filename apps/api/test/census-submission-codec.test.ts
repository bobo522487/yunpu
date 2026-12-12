import { describe, expect, it } from "vitest";
import {
  openCensusSensitivePayload,
  sealCensusHouseholdPayload,
  signMpCensusToken,
  verifyMpCensusToken,
} from "../src/modules/census/submission-codec";
import { derivePiiKeys } from "../src/modules/person/pii-keys";

describe("census mp session token & household PII codec", () => {
  it("signs, verifies, and rejects tampered or expired mp tokens", () => {
    const secret = "test-secret-key-for-mp-census-32bytes";
    const nowMs = Date.parse("2026-06-01T00:00:00.000Z");

    const { mpToken } = signMpCensusToken("o_wx_openid_12345", {
      secret,
      ttlSeconds: 300,
      nowMs,
    });

    expect(
      verifyMpCensusToken(mpToken, { secret, nowMs: nowMs + 60_000 }),
    ).toEqual({
      openid: "o_wx_openid_12345",
      exp: Math.floor(nowMs / 1000) + 300,
    });

    // Expired
    expect(
      verifyMpCensusToken(mpToken, { secret, nowMs: nowMs + 301_000 }),
    ).toBeNull();

    // Tampered
    expect(
      verifyMpCensusToken(`${mpToken.slice(0, -2)}AA`, {
        secret,
        nowMs: nowMs + 10_000,
      }),
    ).toBeNull();
  });

  it("strips plaintext phone, idCard, and detailed residence from public payload and encrypts them", () => {
    const { encryptionKey } = derivePiiKeys("test-pii-secret-material-32bytes!");

    const sealed = sealCensusHouseholdPayload(
      {
        relationToAnchor: "child",
        relationNote: "长房二支",
        mainPerson: {
          displayName: "张明远",
          sex: "male",
          isLiving: true,
          phone: "13812345678",
          idCard: "320102199001011234",
          currentResidence: "江苏省南京市玄武区中山路88号3栋201",
        },
        spouse: {
          displayName: "李秀兰",
          sex: "female",
          isLiving: true,
          phone: "13987654321",
        },
        children: [
          {
            displayName: "张思源",
            sex: "male",
            isLiving: true,
            idCard: "320102201805060011",
          },
        ],
      },
      { collectIdCard: true, encryptionKey },
    );

    expect(sealed.memberCount).toBe(3);
    expect(sealed.sensitivePayloadEnc).toBeInstanceOf(Buffer);

    const serializedPublic = JSON.stringify(sealed.publicPayload);
    expect(serializedPublic).not.toContain("13812345678");
    expect(serializedPublic).not.toContain("13987654321");
    expect(serializedPublic).not.toContain("320102199001011234");
    expect(serializedPublic).not.toContain("320102201805060011");
    expect(serializedPublic).not.toContain("中山路88号");

    expect(sealed.publicPayload.mainPerson.hasPhone).toBe(true);
    expect(sealed.publicPayload.mainPerson.phoneMasked).toBe("138****5678");
    expect(sealed.publicPayload.mainPerson.hasIdCard).toBe(true);
    expect(sealed.publicPayload.mainPerson.hasCurrentResidence).toBe(true);

    const opened = openCensusSensitivePayload(
      sealed.sensitivePayloadEnc,
      encryptionKey,
    );
    expect(opened.mainPerson).toEqual({
      phone: "13812345678",
      idCard: "320102199001011234",
      currentResidence: "江苏省南京市玄武区中山路88号3栋201",
    });
    expect(opened.spouse).toEqual({ phone: "13987654321" });
    expect(opened.children?.["0"]).toEqual({
      idCard: "320102201805060011",
    });
  });

  it("drops idCard completely when collectIdCard is disabled on the task", () => {
    const { encryptionKey } = derivePiiKeys("test-pii-secret-material-32bytes!");

    const sealed = sealCensusHouseholdPayload(
      {
        relationToAnchor: "child",
        mainPerson: {
          displayName: "张小宝",
          sex: "male",
          isLiving: true,
          idCard: "320102199502021234",
        },
        children: [],
      },
      { collectIdCard: false, encryptionKey },
    );

    expect(sealed.publicPayload.mainPerson.hasIdCard).toBe(false);
    expect(sealed.publicPayload.mainPerson.idCardMasked).toBeNull();
    expect(sealed.sensitivePayloadEnc).toBeNull();
  });
});
