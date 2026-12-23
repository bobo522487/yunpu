import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, test } from "vitest";
import {
  createProject,
  request,
  signUp,
  uniqueEmail,
  withAdminDb,
} from "./fixtures";

describe("family reminders & person subscriptions under read-only tx guard (ADR-0139)", () => {
  const createdProjectIds: string[] = [];
  const createdUserIds: string[] = [];

  afterAll(async () => {
    await withAdminDb(async (client) => {
      for (const projectId of createdProjectIds) {
        await client.query(`DELETE FROM public.project WHERE id = $1`, [
          projectId,
        ]);
      }
      for (const userId of createdUserIds) {
        await client.query(`DELETE FROM auth."user" WHERE id = $1`, [userId]);
      }
    });
  });

  test("bound member with unseeded wufu state receives announcements in latestUpdates and can manage subscriptions", async () => {
    const email = uniqueEmail("reminders-bound");
    const signed = await signUp(email);
    expect(signed.response.status).toBe(201);
    const cookie = signed.cookie;
    const userId = String(
      (signed.json.data?.user as { id?: string } | undefined)?.id ?? "",
    );
    expect(userId).toBeTruthy();
    createdUserIds.push(userId);

    const projectRes = await createProject(cookie, "公告动态回归测试家族");
    expect(projectRes.ok).toBe(true);
    const projectId = String(
      (projectRes.data?.project as { id?: string } | undefined)?.id ?? "",
    );
    expect(projectId).toBeTruthy();
    createdProjectIds.push(projectId);

    const lineageId = randomUUID();
    const personId = randomUUID();
    const relativeId = randomUUID();

    await withAdminDb(async (client) => {
      await client.query(
        `INSERT INTO public.lineage (project_id, id, name) VALUES ($1, $2, '长房支系')`,
        [projectId, lineageId],
      );
      await client.query(
        `INSERT INTO public.person (project_id, id, lineage_id, display_name, sex, is_living)
         VALUES ($1, $2, $3, '测试本人', 'male', true),
                ($1, $4, $3, '测试亲属', 'male', true)`,
        [projectId, personId, lineageId, relativeId],
      );
      await client.query(
        `INSERT INTO public.project_person_binding (project_id, user_id, person_id)
         VALUES ($1, $2, $3)`,
        [projectId, userId, personId],
      );
    });

    for (const payload of [
      {
        title: "置顶公告A",
        content: "置顶内容A",
        isPinned: true,
        notifyWechat: false,
      },
      {
        title: "普通公告B",
        content: "普通内容B",
        isPinned: false,
        notifyWechat: false,
      },
    ]) {
      const res = await request(`/api/v1/projects/${projectId}/announcements`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify(payload),
      });
      expect(res.status).toBe(201);
    }

    const remindersRes = await request(
      `/api/v1/projects/${projectId}/reminders`,
      { headers: { cookie } },
    );
    expect(remindersRes.status).toBe(200);
    const remindersJson = (await remindersRes.json()) as {
      ok: boolean;
      data?: {
        announcements: Array<{ title: string }>;
        latestUpdates: Array<{ tag: string; title: string }>;
      };
    };
    expect(remindersJson.ok).toBe(true);
    expect(remindersJson.data?.announcements.map((a) => a.title)).toEqual([
      "置顶公告A",
      "普通公告B",
    ]);
    expect(
      remindersJson.data?.latestUpdates
        .filter((u) => u.tag === "announcement")
        .map((u) => u.title),
    ).toEqual(["置顶公告A", "普通公告B"]);

    const listSubsRes = await request(
      `/api/v1/projects/${projectId}/person-subscriptions`,
      { headers: { cookie } },
    );
    expect(listSubsRes.status).toBe(200);

    const addSubRes = await request(
      `/api/v1/projects/${projectId}/person-subscriptions/${relativeId}`,
      { method: "POST", headers: { cookie } },
    );
    expect(addSubRes.status).toBe(200);

    const delSubRes = await request(
      `/api/v1/projects/${projectId}/person-subscriptions/${relativeId}`,
      { method: "DELETE", headers: { cookie } },
    );
    expect(delSubRes.status).toBe(200);
  });
});
