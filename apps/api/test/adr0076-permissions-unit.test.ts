import {
  AUDIT_ACTIONS,
  PROJECT_ACTIONS,
  SENSITIVE_FIELDS,
} from "@yunpu/shared";
import { describe, expect, it } from "vitest";
import {
  evaluateProjectAction,
  parseMemberRole,
  ROLE_ALLOW,
} from "../src/access-helpers";
import {
  filterAttributesForRole,
  redact,
} from "../src/modules/person/pii";

describe("ADR-0076 / ADR-0078 / ADR-0154: 单表四角色（owner / admin / editor / viewer）权限模型与脱敏", () => {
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

  it("viewer 仅允许 read，admin 拥有除删除外全部权限，未知或空角色默认全部拒绝", () => {
    expect(evaluateProjectAction({ deletedAt: null, role: "viewer" }, "read")).toBe(true);
    expect(evaluateProjectAction({ deletedAt: null, role: "viewer" }, "write")).toBe(false);
    expect(evaluateProjectAction({ deletedAt: null, role: "admin" }, "read")).toBe(true);
    expect(evaluateProjectAction({ deletedAt: null, role: "admin" }, "manage_members")).toBe(true);
    expect(evaluateProjectAction({ deletedAt: null, role: "admin" }, "delete_project")).toBe(false);
    expect(evaluateProjectAction({ deletedAt: null, role: "superadmin" }, "read")).toBe(false);
    expect(evaluateProjectAction({ deletedAt: null, role: null }, "read")).toBe(false);
  });

  it("ROLE_ALLOW 与 parseMemberRole 严格收口为 owner / admin / editor / viewer", () => {
    expect(Object.keys(ROLE_ALLOW).sort()).toEqual([
      "admin",
      "editor",
      "owner",
      "viewer",
    ]);
    expect(parseMemberRole("owner")).toBe("owner");
    expect(parseMemberRole("admin")).toBe("admin");
    expect(parseMemberRole("editor")).toBe("editor");
    expect(parseMemberRole("viewer")).toBe("viewer");
    expect(parseMemberRole("superadmin")).toBeNull();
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

  it("viewer 读路径剔除敏感属性（含地址）；owner / editor 全量可见", () => {
    const attrs = [
      { kind: "phone" as const, visibility: "clan" as const },
      { kind: "address" as const, visibility: "editors_only" as const },
      { kind: "custom" as const, visibility: "clan" as const },
    ];

    expect(filterAttributesForRole(attrs, "owner")).toHaveLength(3);
    expect(filterAttributesForRole(attrs, "editor")).toHaveLength(3);
    expect(filterAttributesForRole(attrs, "viewer").map((a) => a.kind)).toEqual([
      "custom",
    ]);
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
