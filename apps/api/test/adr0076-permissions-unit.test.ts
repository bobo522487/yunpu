import {
  AUDIT_ACTIONS,
  PROJECT_ACTIONS,
  SENSITIVE_FIELDS,
} from "@yunpu/shared";
import { describe, expect, it } from "vitest";
import {
  evaluateProjectAction,
  hasMinimumRole,
  parseMemberRole,
  ROLE_ALLOW,
} from "../src/access-helpers";
import {
  filterAddressesForRole,
  filterAttributesForRole,
  redact,
} from "../src/modules/person/pii";

describe("ADR-0076 / ADR-0078: 单表三角色（owner / editor / viewer）权限模型与脱敏", () => {
  it("owner 拥有全部四项显式动作，软删除家族一律拒绝", () => {
    for (const action of PROJECT_ACTIONS) {
      expect(
        evaluateProjectAction({ deletedAt: null, role: "owner" }, action),
      ).toBe(true);
      expect(
        evaluateProjectAction(
          { deletedAt: "2026-12-04T00:00:00Z", role: "owner" },
          action,
        ),
      ).toBe(false);
    }
  });

  it("editor 仅允许 read / write，禁止 manage_members 与 delete_project", () => {
    expect(evaluateProjectAction({ deletedAt: null, role: "editor" }, "read")).toBe(true);
    expect(evaluateProjectAction({ deletedAt: null, role: "editor" }, "write")).toBe(true);
    expect(
      evaluateProjectAction({ deletedAt: null, role: "editor" }, "manage_members"),
    ).toBe(false);
    expect(
      evaluateProjectAction({ deletedAt: null, role: "editor" }, "delete_project"),
    ).toBe(false);
  });

  it("viewer 仅允许 read，未知或空角色默认全部拒绝", () => {
    expect(evaluateProjectAction({ deletedAt: null, role: "viewer" }, "read")).toBe(true);
    expect(evaluateProjectAction({ deletedAt: null, role: "viewer" }, "write")).toBe(false);
    expect(evaluateProjectAction({ deletedAt: null, role: "admin" }, "read")).toBe(false);
    expect(evaluateProjectAction({ deletedAt: null, role: null }, "read")).toBe(false);
  });

  it("ROLE_ALLOW 与 parseMemberRole 严格收口为 owner / editor / viewer", () => {
    expect(Object.keys(ROLE_ALLOW).sort()).toEqual(["editor", "owner", "viewer"]);
    expect(parseMemberRole("owner")).toBe("owner");
    expect(parseMemberRole("editor")).toBe("editor");
    expect(parseMemberRole("viewer")).toBe("viewer");
    expect(parseMemberRole("admin")).toBeNull();
    expect(hasMinimumRole("owner", "owner")).toBe(true);
    expect(hasMinimumRole("editor", "owner")).toBe(false);
    expect(hasMinimumRole("editor", "editor")).toBe(true);
    expect(hasMinimumRole("viewer", "editor")).toBe(false);
    expect(hasMinimumRole("viewer", null)).toBe(true);
  });

  it("redact() 默认 fail-closed 且强制剔除 SENSITIVE_FIELDS", () => {
    const entity = {
      name: "陈明",
      id_card: "110101199001011234",
      phone: "13800138000",
      address: "贵州桐梓",
      email: "a@b.com",
    };
    expect(redact(entity, [])).toEqual({});
    expect(redact(entity, null)).toEqual({});
    expect(redact(entity, ["name", ...SENSITIVE_FIELDS])).toEqual({
      name: "陈明",
    });
  });

  it("viewer 读路径剔除敏感属性与住址；owner / editor 全量可见", () => {
    const attrs = [
      { kind: "phone" as const, visibility: "clan" as const },
      { kind: "id_card" as const, visibility: "editors_only" as const },
      { kind: "occupation" as const, visibility: "clan" as const },
    ];
    const addrs = [{ id: "addr-1", visibility: "clan" as const }];

    expect(filterAttributesForRole(attrs, "owner")).toHaveLength(3);
    expect(filterAttributesForRole(attrs, "editor")).toHaveLength(3);
    expect(filterAttributesForRole(attrs, "viewer").map((a) => a.kind)).toEqual([
      "occupation",
    ]);
    expect(filterAddressesForRole(addrs, "owner")).toHaveLength(1);
    expect(filterAddressesForRole(addrs, "viewer")).toHaveLength(0);
  });

  it("AUDIT_ACTIONS 包含成员、家族软删除与人物绑定审计动作", () => {
    expect(AUDIT_ACTIONS).toContain("member.grant");
    expect(AUDIT_ACTIONS).toContain("member.revoke");
    expect(AUDIT_ACTIONS).toContain("member.role_change");
    expect(AUDIT_ACTIONS).toContain("project.delete");
    expect(AUDIT_ACTIONS).toContain("person.bind");
    expect(AUDIT_ACTIONS).toContain("person.unbind");
  });
});
