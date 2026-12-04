import { describe, expect, it } from "vitest";
import {
  canDeleteProjectByOrgRole,
  hasMinimumRole,
  resolveEffectiveProjectRole,
} from "../src/access-helpers";

describe("ADR-0076 single-org + project collaborator role resolution", () => {
  it("returns null when neither org manager nor project collaborator role exists", () => {
    expect(resolveEffectiveProjectRole(null, null)).toBeNull();
    expect(resolveEffectiveProjectRole(undefined, undefined)).toBeNull();
    expect(resolveEffectiveProjectRole("member", null)).toBeNull();
  });

  it("uses projectRole (editor | viewer only) for family collaborators", () => {
    expect(resolveEffectiveProjectRole(null, "viewer")).toBe("viewer");
    expect(resolveEffectiveProjectRole(null, "editor")).toBe("editor");
    expect(resolveEffectiveProjectRole(null, "admin")).toBeNull();
  });

  it("derives admin role from owning org owner / admin (MANAGER_ROLES)", () => {
    expect(resolveEffectiveProjectRole("owner", null)).toBe("admin");
    expect(resolveEffectiveProjectRole("admin", null)).toBe("admin");
    expect(resolveEffectiveProjectRole("owner", "viewer")).toBe("admin");
    expect(resolveEffectiveProjectRole("admin", "editor")).toBe("admin");
  });

  it("enforces minimum role thresholds correctly", () => {
    expect(hasMinimumRole("viewer", null)).toBe(true);
    expect(hasMinimumRole("viewer", "editor")).toBe(false);
    expect(hasMinimumRole("editor", "editor")).toBe(true);
    expect(hasMinimumRole("editor", "admin")).toBe(false);
    expect(hasMinimumRole("admin", "admin")).toBe(true);
    expect(hasMinimumRole(null, null)).toBe(false);
  });

  it("restricts family deletion strictly to org owner/admin (ADR-0076)", () => {
    expect(canDeleteProjectByOrgRole("owner")).toBe(true);
    expect(canDeleteProjectByOrgRole("admin")).toBe(true);
    expect(canDeleteProjectByOrgRole("member")).toBe(false);
    expect(canDeleteProjectByOrgRole("editor")).toBe(false);
    expect(canDeleteProjectByOrgRole("viewer")).toBe(false);
    expect(canDeleteProjectByOrgRole(null)).toBe(false);
  });
});
