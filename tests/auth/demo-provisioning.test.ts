import { describe, expect, test } from "vitest";
import {
  DEMO_LINEAGE_FOLDER_NAME,
  DEMO_LINEAGE_NAME,
  DEMO_PERSONS,
  DEMO_PROJECT_NAME,
  DEMO_RELATIONS,
} from "../../apps/api/src/modules/auth/demo-seed-data";
import { call } from "../fixtures/http";
import {
  createProject,
  findUserIdByEmail,
  insertInvite,
  listProjects,
  signUp,
  uniqueEmail,
} from "./fixtures";

describe("new user demo family provisioning (auth)", () => {
  test("a new user receives an editable and deletable demo family project", async () => {
    const email = uniqueEmail("demo-seed");
    const signedUp = await signUp(email);
    expect(signedUp.response.status).toBe(201);

    const projects = await listProjects(signedUp.cookie);
    const items = projects.data?.items as {
      id: string;
      name: string;
      version: number;
      myRole: string;
    }[];
    expect(items.length).toBe(1);
    expect(items[0]?.name).toBe(DEMO_PROJECT_NAME);
    expect(items[0]?.myRole).toBe("owner");
    const demoProjectId = items[0].id;

    const directory = await call(
      `/api/v1/projects/${demoProjectId}/lineages`,
      signedUp.cookie,
    );
    expect(directory.status).toBe(200);
    const folders = directory.data?.folders as { id: string; name: string }[];
    const lineages = directory.data?.lineages as { id: string; name: string }[];
    expect(folders.map((folder) => folder.name)).toEqual([
      DEMO_LINEAGE_FOLDER_NAME,
    ]);
    expect(lineages.map((lineage) => lineage.name)).toEqual([
      DEMO_LINEAGE_NAME,
    ]);

    const graph = await call(
      `/api/v1/projects/${demoProjectId}/lineages/${lineages[0].id}/graph`,
      signedUp.cookie,
    );
    expect(graph.status).toBe(200);
    const persons = graph.data?.persons as {
      id: string;
      names?: unknown[];
      events?: unknown[];
    }[];
    const relations = graph.data?.relations as { kind: string }[];
    expect(persons).toHaveLength(DEMO_PERSONS.length);
    expect(relations).toHaveLength(DEMO_RELATIONS.length);
    expect(persons.every((person) => !("events" in person))).toBe(true);
    expect(persons.some((person) => (person.names?.length ?? 0) > 1)).toBe(
      true,
    );

    // 事件按需通过 GET /persons/:personId 加载，而不是随 /graph 返回。
    let hasDemoEvents = false;
    for (const person of persons) {
      const detail = await call(
        `/api/v1/projects/${demoProjectId}/persons/${person.id}`,
        signedUp.cookie,
      );
      expect(detail.status).toBe(200);
      const detailPerson = detail.data?.person as { events?: unknown[] };
      if ((detailPerson.events?.length ?? 0) > 0) {
        hasDemoEvents = true;
        break;
      }
    }
    expect(hasDemoEvents).toBe(true);

    const edited = await call(
      `/api/v1/projects/${demoProjectId}`,
      signedUp.cookie,
      {
        method: "PATCH",
        body: JSON.stringify({
          name: "我修改后的眉山苏氏族谱",
          version: items[0].version,
        }),
      },
    );
    expect(edited.status).toBe(200);

    const deleted = await call(
      `/api/v1/projects/${demoProjectId}`,
      signedUp.cookie,
      { method: "DELETE" },
    );
    expect(deleted.status).toBe(200);

    const afterDelete = await listProjects(signedUp.cookie);
    expect((afterDelete.data?.items as unknown[]).length).toBe(0);
  });

  test("signing up via valid invite joins the inviter family without seeding a duplicate demo project", async () => {
    const ownerEmail = uniqueEmail("invite-host");
    const owner = await signUp(ownerEmail);
    const ownerUserId = await findUserIdByEmail(ownerEmail);
    expect(ownerUserId).toBeDefined();
    if (!ownerUserId) throw new Error("owner user id not found");

    const created = await createProject(owner.cookie, "邀请家族");
    const projectId = (created.data?.project as { id: string }).id;

    const inviteeEmail = uniqueEmail("invite-guest");
    const token = `demo-skip-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await insertInvite({
      projectId,
      email: inviteeEmail,
      token,
      invitedBy: ownerUserId,
      role: "editor",
    });

    const guest = await signUp(inviteeEmail, { inviteToken: token });
    expect(guest.response.status).toBe(201);
    expect((guest.json.data?.invite as { accepted: boolean }).accepted).toBe(
      true,
    );

    const guestFamilies = await listProjects(guest.cookie);
    const guestItems = guestFamilies.data?.items as {
      id: string;
      myRole: string;
    }[];
    expect(guestItems).toHaveLength(1);
    expect(guestItems[0]?.id).toBe(projectId);
    expect(guestItems[0]?.myRole).toBe("editor");

    const ownerFamilies = await listProjects(owner.cookie);
    expect((ownerFamilies.data?.items as unknown[]).length).toBe(2);
  });
});
