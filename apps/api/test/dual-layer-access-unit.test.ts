import { describe, expect, it } from "vitest";
import {
  canDeleteProjectByOrgRole,
  hasMinimumRole,
  resolveEffectiveProjectRole,
} from "../src/access-helpers";

describe("ADR-0075 dual-layer project role resolution", () => {
  it("returns null when neither org nor project role exists", () => {
    expect(resolveEffectiveProjectRole(null, null)).toBeNull();
    expect(resolveEffectiveProjectRole(undefined, undefined)).toBeNull();
  });

  it("uses projectRole when user is a single-family collaborator only", () => {
    expect(resolveEffectiveProjectRole(null, "viewer")).toBe("viewer");
    expect(resolveEffectiveProjectRole(null, "editor")).toBe("editor");
    expect(resolveEffectiveProjectRole(null, "admin")).toBe("admin");
  });

  it("uses orgRole when user is an org member without explicit project_member row", () => {
    expect(resolveEffectiveProjectRole("viewer", null)).toBe("viewer");
    expect(resolveEffectiveProjectRole("editor", null)).toBe("editor");
    expect(resolveEffectiveProjectRole("admin", null)).toBe("admin");
  });

  it("takes max(orgRole, projectRole) when user has both roles", () => {
    expect(resolveEffectiveProjectRole("viewer", "editor")).toBe("editor");
    expect(resolveEffectiveProjectRole("viewer", "admin")).toBe("admin");
    expect(resolveEffectiveProjectRole("editor", "viewer")).toBe("editor");
    expect(resolveEffectiveProjectRole("admin", "editor")).toBe("admin");
    expect(resolveEffectiveProjectRole("editor", "admin")).toBe("admin");
  });

  it("enforces minimum role thresholds correctly", () => {
    expect(hasMinimumRole("viewer", null)).toBe(true);
    expect(hasMinimumRole("viewer", "editor")).toBe(false);
    expect(hasMinimumRole("editor", "editor")).toBe(true);
    expect(hasMinimumRole("editor", "admin")).toBe(false);
    expect(hasMinimumRole("admin", "admin")).toBe(true);
    expect(hasMinimumRole(null, null)).toBe(false);
  });

  it("restricts family deletion strictly to org admin/owner (ADR-0075 Q5)", () => {
    expect(canDeleteProjectByOrgRole("admin")).toBe(true);
    expect(canDeleteProjectByOrgRole("editor")).toBe(false);
    expect(canDeleteProjectByOrgRole("viewer")).toBe(false);
    expect(canDeleteProjectByOrgRole(null)).toBe(false);
  });
});
