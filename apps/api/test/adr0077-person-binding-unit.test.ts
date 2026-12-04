import { describe, expect, it } from "vitest";
import {
  canDirectBindSelf,
  canReadPersonSensitiveFields,
  findUniquePhoneMatchCandidate,
  normalizePhoneForMatch,
  type PhoneMatchCandidate,
} from "../src/modules/person-binding/helpers";
import {
  filterAddressesForRole,
  filterAttributesForRole,
} from "../src/modules/person/pii";

describe("ADR-0077: 账号绑定谱系人物纯规则单测", () => {
  it("normalizePhoneForMatch 正确归一化空格、连字符与 +86/0086 前缀", () => {
    expect(normalizePhoneForMatch("138 0013 8000")).toBe("13800138000");
    expect(normalizePhoneForMatch("+86 138-0013-8000")).toBe("13800138000");
    expect(normalizePhoneForMatch("008613800138000")).toBe("13800138000");
    expect(normalizePhoneForMatch("8613800138000")).toBe("13800138000");
    expect(normalizePhoneForMatch("13800138000")).toBe("13800138000");
    expect(normalizePhoneForMatch("")).toBeNull();
    expect(normalizePhoneForMatch("123")).toBeNull();
  });

  it("findUniquePhoneMatchCandidate 仅返回唯一在世未绑定且未合并的候选人物", () => {
    const base: PhoneMatchCandidate = {
      personId: "p1",
      lineageId: "l1",
      displayName: "陈明",
      isLiving: true,
      mergedIntoId: null,
      isBound: false,
      phoneValue: "+86 138-0013-8000",
    };

    // 精确唯一命中
    expect(findUniquePhoneMatchCandidate("13800138000", [base])?.personId).toBe(
      "p1",
    );

    // 同一人物录入多条相同手机号仍视为唯一命中
    expect(
      findUniquePhoneMatchCandidate("13800138000", [
        base,
        { ...base, phoneValue: "138 0013 8000" },
      ])?.personId,
    ).toBe("p1");

    // 两位不同在世人物共用同一手机号 -> 返回 null（防误绑）
    expect(
      findUniquePhoneMatchCandidate("13800138000", [
        base,
        { ...base, personId: "p2", displayName: "陈父" },
      ]),
    ).toBeNull();

    // 已故人物、已绑定人物、已合并人物均不命中
    expect(
      findUniquePhoneMatchCandidate("13800138000", [
        { ...base, isLiving: false },
      ]),
    ).toBeNull();
    expect(
      findUniquePhoneMatchCandidate("13800138000", [
        { ...base, isBound: true },
      ]),
    ).toBeNull();
    expect(
      findUniquePhoneMatchCandidate("13800138000", [
        { ...base, mergedIntoId: "p9" },
      ]),
    ).toBeNull();
  });

  it("canDirectBindSelf 仅允许 owner/admin 与 editor，viewer 必须短信核验", () => {
    expect(canDirectBindSelf("admin")).toBe(true);
    expect(canDirectBindSelf("editor")).toBe(true);
    expect(canDirectBindSelf("viewer")).toBe(false);
  });

  it("canReadPersonSensitiveFields 仅放开 viewer 自己已绑定人物的敏感字段", () => {
    expect(canReadPersonSensitiveFields("admin", null, "p1")).toBe(true);
    expect(canReadPersonSensitiveFields("editor", null, "p1")).toBe(true);
    expect(canReadPersonSensitiveFields("viewer", null, "p1")).toBe(false);
    expect(canReadPersonSensitiveFields("viewer", "p2", "p1")).toBe(false);
    expect(canReadPersonSensitiveFields("viewer", "p1", "p1")).toBe(true);
  });

  it("viewer 过滤属性与住址时：默认全剔除高敏项，isSelfBound=true 时放行本人敏感项", () => {
    const attrs = [
      { kind: "phone" as const, visibility: "editors_only" as const },
      { kind: "id_card" as const, visibility: "editors_only" as const },
      { kind: "occupation" as const, visibility: "clan" as const },
    ];
    const addrs = [{ id: "a1", visibility: "clan" as const }];

    expect(filterAttributesForRole(attrs, "viewer").map((a) => a.kind)).toEqual(
      ["occupation"],
    );
    expect(filterAddressesForRole(addrs, "viewer")).toEqual([]);

    expect(
      filterAttributesForRole(attrs, "viewer", { isSelfBound: true }).map(
        (a) => a.kind,
      ),
    ).toEqual(["phone", "id_card", "occupation"]);
    expect(
      filterAddressesForRole(addrs, "viewer", { isSelfBound: true }),
    ).toEqual(addrs);
  });
});
