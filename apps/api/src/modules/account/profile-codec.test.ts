import { describe, expect, it } from "vitest";
import {
  buildInvitePrefillProfile,
  mergeInviteProfileBackfill,
  normalizeAccountProfileInput,
  parseAccountProfile,
} from "./profile-codec";

describe("account profile codec (ADR-0140)", () => {
  it("normalizes optional blank strings to null while preserving required sex and birthDate", () => {
    const normalized = normalizeAccountProfileInput({
      sex: "male",
      birthDate: " 1990-05-12 ",
      birthPlace: "  贵州桐梓  ",
      alias: "   ",
      education: "本科",
      occupation: "",
      phone: "13800138000",
      email: "  ",
      currentResidence: "贵阳",
      biography: "  热爱家族文化  ",
    });

    expect(normalized).toEqual({
      sex: "male",
      birthDate: "1990-05-12",
      birthPlace: "贵州桐梓",
      alias: null,
      education: "本科",
      occupation: null,
      phone: "13800138000",
      email: null,
      currentResidence: "贵阳",
      biography: "热爱家族文化",
    });
  });

  it("parses raw JSONB safely and returns null for empty or invalid payloads", () => {
    expect(parseAccountProfile(null)).toBeNull();
    expect(parseAccountProfile("invalid")).toBeNull();
    expect(
      parseAccountProfile({
        sex: "female",
        birthDate: "1992-08-08",
        occupation: "教师",
      }),
    ).toEqual({
      sex: "female",
      birthDate: "1992-08-08",
      birthPlace: null,
      alias: null,
      education: null,
      occupation: "教师",
      phone: null,
      email: null,
      currentResidence: null,
      biography: null,
    });
  });

  it("backfills only empty fields in existing account profile without overwriting user-edited values", () => {
    const merged = mergeInviteProfileBackfill(
      {
        sex: "male",
        birthDate: "1990-05-12",
        birthPlace: "贵州遵义",
        alias: null,
        education: null,
        occupation: "软件工程师",
        phone: "13800138000",
        email: null,
        currentResidence: null,
        biography: null,
      },
      {
        displayName: "陈大明",
        sex: "female",
        birthDate: "1991-01-01",
        birthPlace: "贵州桐梓",
        alias: "明明",
        education: "本科",
        occupation: "产品经理",
        phone: "13900139000",
        email: "chen@example.com",
        currentResidence: "杭州",
        biography: "宗谱编修志愿者",
      },
    );

    expect(merged).toEqual({
      sex: "male", // preserved existing
      birthDate: "1990-05-12", // preserved existing
      birthPlace: "贵州遵义", // preserved existing
      alias: "明明", // backfilled
      education: "本科", // backfilled
      occupation: "软件工程师", // preserved existing
      phone: "13800138000", // preserved existing
      email: "chen@example.com", // backfilled
      currentResidence: "杭州", // backfilled
      biography: "宗谱编修志愿者", // backfilled
    });
  });

  it("builds invite prefill from account profile when no join request snapshot exists, and lets snapshot win when present", () => {
    const prefilled = buildInvitePrefillProfile(
      null,
      {
        sex: "male",
        birthDate: "1990-05-12",
        birthPlace: "贵州桐梓",
        alias: "阿明",
        education: "本科",
        occupation: "工程师",
        phone: null,
        email: null,
        currentResidence: "贵阳",
        biography: "个人简介",
      },
      "陈大明",
      "13800138000",
      "chen@example.com",
    );

    expect(prefilled).toMatchObject({
      displayName: "陈大明",
      sex: "male",
      birthDate: "1990-05-12",
      birthPlace: "贵州桐梓",
      alias: "阿明",
      education: "本科",
      occupation: "工程师",
      phone: "13800138000",
      email: "chen@example.com",
      currentResidence: "贵阳",
      biography: "个人简介",
    });

    const withSnapshot = buildInvitePrefillProfile(
      {
        displayName: "陈小明",
        sex: "male",
        birthDate: "1990-05-12",
        birthPlace: "遵义",
        alias: null,
        education: null,
        occupation: null,
        phone: null,
        email: null,
        currentResidence: null,
        biography: null,
      },
      {
        sex: "female",
        birthDate: "1988-01-01",
        birthPlace: "桐梓",
        alias: "阿明",
        education: "硕士",
        occupation: "医生",
        phone: "13800138000",
        email: "chen@example.com",
        currentResidence: "贵阳",
        biography: "账号传记",
      },
      "陈大明",
      "13800138000",
      "chen@example.com",
    );

    expect(withSnapshot).toMatchObject({
      displayName: "陈小明", // snapshot wins
      sex: "male", // snapshot wins
      birthPlace: "遵义", // snapshot wins
      alias: "阿明", // filled from account profile
      education: "硕士", // filled from account profile
    });
  });
});
