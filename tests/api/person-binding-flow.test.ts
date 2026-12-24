import { describe, expect, test } from "vitest";
import { uniqueEmail } from "../auth/fixtures";
import { addMember } from "../fixtures/members";
import { call, seedOwnerProject } from "../genealogy/fixtures/helpers";

describe("person binding self-bind, approval workflow, and multi-lineage disambiguation", () => {
  test("supports direct bind for collaborators, request+approve/reject/withdraw for viewers, and exposes lineageName everywhere", async () => {
    const { cookie: ownerCookie, projectId } =
      await seedOwnerProject("bind-flow");
    const editor = await addMember(
      projectId,
      uniqueEmail("bind-editor"),
      "editor",
    );
    const viewer1 = await addMember(
      projectId,
      uniqueEmail("bind-viewer1"),
      "viewer",
    );
    const viewer2 = await addMember(
      projectId,
      uniqueEmail("bind-viewer2"),
      "viewer",
    );

    // 创建两条不同世系，故意放入同名人物「张明」验证多世系重名消歧
    const linARes = await call(
      `/api/v1/projects/${projectId}/lineages`,
      ownerCookie,
      { method: "POST", body: JSON.stringify({ name: "东支世系" }) },
    );
    expect(linARes.status).toBe(201);
    const linAId = (linARes.data?.lineage as { id: string }).id;

    const linBRes = await call(
      `/api/v1/projects/${projectId}/lineages`,
      ownerCookie,
      { method: "POST", body: JSON.stringify({ name: "西支世系" }) },
    );
    expect(linBRes.status).toBe(201);
    const linBId = (linBRes.data?.lineage as { id: string }).id;

    const pARes = await call(
      `/api/v1/projects/${projectId}/persons`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          lineageId: linAId,
          displayName: "张明",
          sex: "male",
          isLiving: true,
        }),
      },
    );
    const pAId = (pARes.data?.person as { id: string }).id;

    const pBRes = await call(
      `/api/v1/projects/${projectId}/persons`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          lineageId: linBId,
          displayName: "张明",
          sex: "male",
          isLiving: true,
        }),
      },
    );
    const pBId = (pBRes.data?.person as { id: string }).id;

    const pDeadRes = await call(
      `/api/v1/projects/${projectId}/persons`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          lineageId: linBId,
          displayName: "张祖",
          sex: "male",
          isLiving: false,
        }),
      },
    );
    const pDeadId = (pDeadRes.data?.person as { id: string }).id;

    // 1. GET /persons 返回 lineageName，同名人物可区分东支/西支
    const personsRes = await call(
      `/api/v1/projects/${projectId}/persons?q=张明`,
      ownerCookie,
    );
    expect(personsRes.status).toBe(200);
    const matched = personsRes.data?.persons as Array<{
      id: string;
      lineageName: string | null;
    }>;
    expect(matched.map((p) => p.lineageName).sort()).toEqual([
      "东支世系",
      "西支世系",
    ]);

    // 2. editor 一键直绑成功并返回 lineageName；已故人物拒绝
    const deadBind = await call(
      `/api/v1/projects/${projectId}/person-binding/self`,
      editor.cookie,
      { method: "PUT", body: JSON.stringify({ personId: pDeadId }) },
    );
    expect(deadBind.status).toBe(400);

    const editorSelfBind = await call(
      `/api/v1/projects/${projectId}/person-binding/self`,
      editor.cookie,
      { method: "PUT", body: JSON.stringify({ personId: pAId }) },
    );
    expect(editorSelfBind.status).toBe(200);
    expect(
      (editorSelfBind.data?.boundPerson as { lineageName: string }).lineageName,
    ).toBe("东支世系");

    // 3. viewer 禁止零核验直接自绑（403）
    const viewerDirect = await call(
      `/api/v1/projects/${projectId}/person-binding/self`,
      viewer1.cookie,
      { method: "PUT", body: JSON.stringify({ personId: pBId }) },
    );
    expect(viewerDirect.status).toBe(403);

    // 4. viewer 申请绑定已被 editor 绑定的人物 -> 409
    const reqTaken = await call(
      `/api/v1/projects/${projectId}/person-binding-requests`,
      viewer1.cookie,
      { method: "POST", body: JSON.stringify({ personId: pAId }) },
    );
    expect(reqTaken.status).toBe(409);

    // 5. viewer1 申请绑定 pB，可撤回
    const req1 = await call(
      `/api/v1/projects/${projectId}/person-binding-requests`,
      viewer1.cookie,
      { method: "POST", body: JSON.stringify({ personId: pBId }) },
    );
    expect(req1.status).toBe(201);
    const req1Data = req1.data?.request as {
      id: string;
      lineageName: string;
    };
    expect(req1Data.lineageName).toBe("西支世系");

    // viewer1 无权查管理员审批列表
    const viewerList = await call(
      `/api/v1/projects/${projectId}/person-binding-requests`,
      viewer1.cookie,
    );
    expect(viewerList.status).toBe(403);

    // 撤回
    const withdrawn = await call(
      `/api/v1/projects/${projectId}/person-binding-requests/${req1Data.id}`,
      viewer1.cookie,
      { method: "DELETE" },
    );
    expect(withdrawn.status).toBe(200);

    // 重新提交并验证 owner 审批列表包含 lineageName
    const req2 = await call(
      `/api/v1/projects/${projectId}/person-binding-requests`,
      viewer1.cookie,
      { method: "POST", body: JSON.stringify({ personId: pBId }) },
    );
    expect(req2.status).toBe(201);
    const req2Id = (req2.data?.request as { id: string }).id;

    // GET /person-binding 含 pendingRequest 与 boundPersonIds
    const viewerState = await call(
      `/api/v1/projects/${projectId}/person-binding`,
      viewer1.cookie,
    );
    expect(viewerState.status).toBe(200);
    expect(
      (viewerState.data?.pendingRequest as { lineageName: string })
        ?.lineageName,
    ).toBe("西支世系");
    expect(viewerState.data?.boundPersonIds as string[]).toEqual([pAId]);

    const adminList = await call(
      `/api/v1/projects/${projectId}/person-binding-requests`,
      ownerCookie,
    );
    expect(adminList.status).toBe(200);
    const items = adminList.data?.items as Array<{
      id: string;
      lineageName: string;
    }>;
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe(req2Id);
    expect(items[0]?.lineageName).toBe("西支世系");

    // viewer2 也提交同人申请，然后 owner 通过 viewer1 -> viewer2 再通过应 409
    const reqV2 = await call(
      `/api/v1/projects/${projectId}/person-binding-requests`,
      viewer2.cookie,
      { method: "POST", body: JSON.stringify({ personId: pBId }) },
    );
    expect(reqV2.status).toBe(201);
    const reqV2Id = (reqV2.data?.request as { id: string }).id;

    const approved = await call(
      `/api/v1/projects/${projectId}/person-binding-requests/${req2Id}/approve`,
      ownerCookie,
      { method: "POST" },
    );
    expect(approved.status).toBe(200);
    expect(
      (approved.data?.boundPerson as { lineageName: string }).lineageName,
    ).toBe("西支世系");

    const conflictApprove = await call(
      `/api/v1/projects/${projectId}/person-binding-requests/${reqV2Id}/approve`,
      ownerCookie,
      { method: "POST" },
    );
    expect(conflictApprove.status).toBe(409);

    // 拒绝 viewer2 的申请
    const rejected = await call(
      `/api/v1/projects/${projectId}/person-binding-requests/${reqV2Id}/reject`,
      ownerCookie,
      { method: "POST" },
    );
    expect(rejected.status).toBe(200);

    const adminListAfter = await call(
      `/api/v1/projects/${projectId}/person-binding-requests`,
      ownerCookie,
    );
    expect(adminListAfter.data?.items).toEqual([]);
  });
});
