import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const {
  canAddRelative,
  canAssignMemberRole,
  canEditPerson,
  canExportBookPdf,
  canManageTargetRole,
  canMemberInvite,
  formatRoleLabel,
  MEMBER_ROLES,
  resolveProjectCapabilities,
} = require("../../apps/miniprogram/lib/generated/genealogy-core/index.js") as {
  MEMBER_ROLES: readonly string[];
  formatRoleLabel: (role?: string | null) => string;
  resolveProjectCapabilities: (role?: string | null) => {
    canRead: boolean;
    canWrite: boolean;
    canManageMembers: boolean;
    canEditFamilyInfo: boolean;
    canEditFamilyLayout: boolean;
    canDeleteProject: boolean;
    canAccessSettings: boolean;
    canExportBookPdf: boolean;
    isOwner: boolean;
    isAdmin: boolean;
    isViewer: boolean;
  };
  canEditPerson: (
    role: string | null | undefined,
    bound: { personId?: string | null } | null | undefined,
    personId: string | null | undefined,
  ) => boolean;
  canAddRelative: (role: string | null | undefined) => boolean;
  canExportBookPdf: (role: string | null | undefined) => boolean;
  canManageTargetRole: (
    actor: string | null | undefined,
    target: string | null | undefined,
  ) => boolean;
  canAssignMemberRole: (
    actor: string | null | undefined,
    next: string | null | undefined,
  ) => boolean;
  canMemberInvite: (
    project: {
      id: string;
      myRole?: string;
      memberInvitePolicy?: string;
    },
    bound?: { personId?: string } | null,
  ) => boolean;
};

const MP_ROOT = resolve(__dirname, "../../apps/miniprogram");

function collectJsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (entry === "generated" || entry === "node_modules") continue;
      results.push(...collectJsFiles(full));
    } else if (entry.endsWith(".js")) {
      results.push(full);
    }
  }
  return results;
}

describe("4-role family capability policy SSOT (ADR-0154)", () => {
  it("enforces identical 4-role matrix across owner, admin, editor, and viewer", () => {
    expect([...MEMBER_ROLES]).toEqual(["owner", "admin", "editor", "viewer"]);
    expect(formatRoleLabel("owner")).toBe("所有者");
    expect(formatRoleLabel("admin")).toBe("管理者");
    expect(formatRoleLabel("editor")).toBe("编辑者");
    expect(formatRoleLabel("viewer")).toBe("查看者");
    expect(formatRoleLabel("unknown")).toBe("查看者");

    const owner = resolveProjectCapabilities("owner");
    expect(owner).toMatchObject({
      canRead: true,
      canWrite: true,
      canManageMembers: true,
      canEditFamilyInfo: true,
      canEditFamilyLayout: true,
      canDeleteProject: true,
      canExportBookPdf: true,
      isOwner: true,
    });

    const admin = resolveProjectCapabilities("admin");
    expect(admin).toMatchObject({
      canRead: true,
      canWrite: true,
      canManageMembers: true,
      canEditFamilyInfo: true,
      canEditFamilyLayout: true,
      canDeleteProject: false,
      canExportBookPdf: true,
      isAdmin: true,
    });

    const editor = resolveProjectCapabilities("editor");
    expect(editor).toMatchObject({
      canRead: true,
      canWrite: true,
      canManageMembers: false,
      canEditFamilyInfo: false,
      canEditFamilyLayout: false,
      canDeleteProject: false,
      canExportBookPdf: true,
    });

    const viewer = resolveProjectCapabilities("viewer");
    expect(viewer).toMatchObject({
      canRead: true,
      canWrite: false,
      canManageMembers: false,
      canDeleteProject: false,
      canExportBookPdf: false,
      isViewer: true,
    });
  });

  it("grants admin person edit, add relative, PDF export, invite, and editor/viewer governance", () => {
    expect(canEditPerson("admin", null, "p-1")).toBe(true);
    expect(canAddRelative("admin")).toBe(true);
    expect(canExportBookPdf("admin")).toBe(true);
    expect(
      canMemberInvite({
        id: "proj-1",
        myRole: "admin",
        memberInvitePolicy: "disabled",
      }),
    ).toBe(true);
    expect(canManageTargetRole("admin", "editor")).toBe(true);
    expect(canManageTargetRole("admin", "viewer")).toBe(true);
    expect(canManageTargetRole("admin", "admin")).toBe(false);
    expect(canManageTargetRole("admin", "owner")).toBe(false);
    expect(canAssignMemberRole("admin", "editor")).toBe(true);
    expect(canAssignMemberRole("admin", "admin")).toBe(false);
    expect(canAssignMemberRole("owner", "admin")).toBe(true);

    // viewer can only edit self-bound person
    expect(canEditPerson("viewer", { personId: "p-self" }, "p-self")).toBe(
      true,
    );
    expect(canEditPerson("viewer", { personId: "p-self" }, "p-other")).toBe(
      false,
    );
  });

  it("forbids bare myRole === / !== literal comparisons in Mini Program business JS", () => {
    const offenders: string[] = [];
    for (const filePath of collectJsFiles(MP_ROOT)) {
      const rel = relative(MP_ROOT, filePath).replaceAll("\\", "/");
      const source = readFileSync(filePath, "utf8");
      if (/\bmyRole\s*(===|!==)/.test(source)) {
        offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });
});
