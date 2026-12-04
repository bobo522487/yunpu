import {
  PROJECT_ACTIONS,
  type ProjectAction,
  SENSITIVE_FIELDS,
} from "@yunpu/shared";
import { describe, expect, test } from "vitest";
import {
  evaluateProjectAction,
  isManagerOrgRole,
  resolveEffectiveProjectRole,
} from "../src/access-helpers";
import {
  filterAddressesForRole,
  filterAttributesForRole,
  redact,
} from "../src/modules/person/pii";

describe("ADR-0076 five-action permission model", () => {
  test("org owner and admin have all 5 actions on active projects", () => {
    for (const orgRole of ["owner", "admin"] as const) {
      for (const action of PROJECT_ACTIONS) {
        expect(
          evaluateProjectAction(
            {
              deletedAt: null,
              orgMemberRole: orgRole,
              projectCollaboratorRole: null,
            },
            action,
          ),
        ).toBe(true);
      }
    }
  });

  test("external editor with own personal org cannot escalate to manage_members, publish, or delete_project", () => {
    // 回归用例：用户有自己组织的 owner 身份，但对他人家族按 project.organization_id 查询 orgMemberRole 必为 null
    const facts = {
      deletedAt: null,
      orgMemberRole: null,
      projectCollaboratorRole: "editor",
    };
    expect(evaluateProjectAction(facts, "read")).toBe(true);
    expect(evaluateProjectAction(facts, "write")).toBe(true);
    expect(evaluateProjectAction(facts, "manage_members")).toBe(false);
    expect(evaluateProjectAction(facts, "publish")).toBe(false);
    expect(evaluateProjectAction(facts, "delete_project")).toBe(false);
  });

  test("viewer can only read and cannot write or manage", () => {
    const facts = {
      deletedAt: null,
      orgMemberRole: null,
      projectCollaboratorRole: "viewer",
    };
    expect(evaluateProjectAction(facts, "read")).toBe(true);
    for (const action of [
      "write",
      "manage_members",
      "publish",
      "delete_project",
    ] as ProjectAction[]) {
      expect(evaluateProjectAction(facts, action)).toBe(false);
    }
  });

  test("soft-deleted projects deny every action even for org owner", () => {
    for (const action of PROJECT_ACTIONS) {
      expect(
        evaluateProjectAction(
          {
            deletedAt: "2026-12-04T00:00:00.000Z",
            orgMemberRole: "owner",
            projectCollaboratorRole: "editor",
          },
          action,
        ),
      ).toBe(false);
    }
  });

  test("project_member role 'admin' is never accepted as collaborator role", () => {
    expect(
      evaluateProjectAction(
        {
          deletedAt: null,
          orgMemberRole: null,
          projectCollaboratorRole: "admin",
        },
        "read",
      ),
    ).toBe(false);
    expect(resolveEffectiveProjectRole(null, "admin")).toBeNull();
  });

  test("visibleProjects(u).has(p) === can(u, 'read', p) parity across full matrix", () => {
    type UserFixture = { id: string; myOrgId: string; myOrgRole: string };
    type ProjectFixture = {
      id: string;
      organizationId: string;
      deletedAt: string | null;
    };
    type CollabFixture = {
      userId: string;
      projectId: string;
      role: "editor" | "viewer";
    };

    const users: UserFixture[] = [
      { id: "u-owner-a", myOrgId: "org-a", myOrgRole: "owner" },
      { id: "u-admin-a", myOrgId: "org-a", myOrgRole: "admin" },
      { id: "u-owner-b", myOrgId: "org-b", myOrgRole: "owner" },
      { id: "u-outsider", myOrgId: "org-c", myOrgRole: "owner" },
    ];
    const projects: ProjectFixture[] = [
      { id: "p-a1", organizationId: "org-a", deletedAt: null },
      {
        id: "p-a-deleted",
        organizationId: "org-a",
        deletedAt: "2026-12-04T00:00:00.000Z",
      },
      { id: "p-b1", organizationId: "org-b", deletedAt: null },
    ];
    const collabs: CollabFixture[] = [
      { userId: "u-owner-b", projectId: "p-a1", role: "editor" },
      { userId: "u-outsider", projectId: "p-a1", role: "viewer" },
      { userId: "u-outsider", projectId: "p-a-deleted", role: "editor" },
    ];

    const visibleProjectIds = (u: UserFixture): Set<string> => {
      const set = new Set<string>();
      for (const p of projects) {
        if (p.deletedAt !== null) continue;
        const isOwn =
          p.organizationId === u.myOrgId && isManagerOrgRole(u.myOrgRole);
        const hasCollab = collabs.some(
          (c) => c.userId === u.id && c.projectId === p.id,
        );
        if (isOwn || hasCollab) set.add(p.id);
      }
      return set;
    };

    for (const u of users) {
      const visible = visibleProjectIds(u);
      for (const p of projects) {
        const orgMemberRole =
          p.organizationId === u.myOrgId ? u.myOrgRole : null;
        const collab = collabs.find(
          (c) => c.userId === u.id && c.projectId === p.id,
        );
        const canRead = evaluateProjectAction(
          {
            deletedAt: p.deletedAt,
            orgMemberRole,
            projectCollaboratorRole: collab?.role ?? null,
          },
          "read",
        );
        expect(visible.has(p.id)).toBe(canRead);
      }
    }
  });
});

describe("ADR-0076 unified redact() and viewer sensitive-field stripping", () => {
  test("redact is fail-closed and never exposes SENSITIVE_FIELDS even if allowlisted", () => {
    const person = {
      name: "陈某",
      gender: "male",
      id_card: "520322199001011234",
      phone: "13800138000",
      address: "贵州省桐梓县",
      email: "chen@example.com",
    };

    expect(redact(person, [])).toEqual({});
    expect(redact(person, undefined)).toEqual({});
    expect(redact(person, ["name", ...SENSITIVE_FIELDS])).toEqual({
      name: "陈某",
    });
  });

  test("viewer read path strips sensitive attributes and all addresses while owner/editor retain full data", () => {
    const attrs = [
      { id: "1", kind: "id_card" as const, visibility: "public" as const },
      { id: "2", kind: "phone" as const, visibility: "clan" as const },
      { id: "3", kind: "email" as const, visibility: "clan" as const },
      { id: "4", kind: "ethnicity" as const, visibility: "clan" as const },
    ];
    const addrs = [
      { id: "a1", visibility: "clan" as const },
      { id: "a2", visibility: "editors_only" as const },
    ];

    expect(filterAttributesForRole(attrs, "viewer").map((a) => a.id)).toEqual([
      "4",
    ]);
    expect(filterAttributesForRole(attrs, "editor")).toHaveLength(4);
    expect(filterAttributesForRole(attrs, "admin")).toHaveLength(4);

    expect(filterAddressesForRole(addrs, "viewer")).toEqual([]);
    expect(filterAddressesForRole(addrs, "editor")).toHaveLength(2);
    expect(filterAddressesForRole(addrs, "admin")).toHaveLength(2);
  });
});
