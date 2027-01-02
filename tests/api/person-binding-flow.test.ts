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

  test("supports ADR-0244 verification context, rejection reason echo, L2 SMS self-verify, and delegated relative approval", async () => {
    const { cookie: ownerCookie, projectId } =
      await seedOwnerProject("bind-adr0244");
    const relativeViewer = await addMember(
      projectId,
      uniqueEmail("bind-rel-viewer"),
      "viewer",
    );
    const applicantViewer = await addMember(
      projectId,
      uniqueEmail("bind-applicant"),
      "viewer",
    );
    const smsViewer = await addMember(
      projectId,
      uniqueEmail("bind-sms-viewer"),
      "viewer",
    );

    const linRes = await call(
      `/api/v1/projects/${projectId}/lineages`,
      ownerCookie,
      { method: "POST", body: JSON.stringify({ name: "桐梓毛台箕公" }) },
    );
    expect(linRes.status).toBe(201);
    const lineageId = (linRes.data?.lineage as { id: string }).id;

    // 父（张建国）、子女（李婉琳）、另一成员（张敏，预留手机号用于 L2 短信秒过）
    const fatherRes = await call(
      `/api/v1/projects/${projectId}/persons`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          lineageId,
          displayName: "张建国",
          sex: "male",
          isLiving: true,
        }),
      },
    );
    const fatherId = (fatherRes.data?.person as { id: string }).id;

    const childRes = await call(
      `/api/v1/projects/${projectId}/persons`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          lineageId,
          displayName: "李婉琳",
          sex: "female",
          isLiving: true,
          birthYear: 1981,
        }),
      },
    );
    const childId = (childRes.data?.person as { id: string }).id;

    const smsPersonRes = await call(
      `/api/v1/projects/${projectId}/persons`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          lineageId,
          displayName: "张敏",
          sex: "female",
          isLiving: true,
        }),
      },
    );
    const smsPersonId = (smsPersonRes.data?.person as { id: string }).id;

    // 建立父子关系，使张建国成为李婉琳的亲属锚点与直系委托审批人
    const relRes = await call(
      `/api/v1/projects/${projectId}/relations`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          fromPersonId: fatherId,
          toPersonId: childId,
          kind: "biological_parent",
          isPrimary: true,
        }),
      },
    );
    expect(relRes.status).toBe(201);

    // 为李婉琳和张敏登记预留手机号属性
    await call(
      `/api/v1/projects/${projectId}/persons/${childId}/attributes`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          kind: "phone",
          label: "手机",
          value: "13800138111",
          visibility: "editors_only",
        }),
      },
    );
    await call(
      `/api/v1/projects/${projectId}/persons/${smsPersonId}/attributes`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          kind: "phone",
          label: "手机",
          value: "13900139222",
          visibility: "editors_only",
        }),
      },
    );

    // 1. L3 申请携带 contactPhone + verificationNote，管理员可看到亲属锚点、谱内手机与匹配标记
    const req1 = await call(
      `/api/v1/projects/${projectId}/person-binding-requests`,
      applicantViewer.cookie,
      {
        method: "POST",
        body: JSON.stringify({
          personId: childId,
          contactPhone: "13800138111",
          verificationNote: "父张建国，1981年生",
        }),
      },
    );
    expect(req1.status).toBe(201);
    expect(req1.data?.autoApproved).toBe(false);
    const req1Id = (req1.data?.request as { id: string }).id;

    const adminList = await call(
      `/api/v1/projects/${projectId}/person-binding-requests`,
      ownerCookie,
    );
    expect(adminList.status).toBe(200);
    const adminItems = adminList.data?.items as Array<{
      id: string;
      contactPhone: string | null;
      verificationNote: string | null;
      fatherName: string | null;
      personPhone: string | null;
      phoneMatched: boolean;
    }>;
    expect(adminItems).toHaveLength(1);
    expect(adminItems[0]?.contactPhone).toBe("13800138111");
    expect(adminItems[0]?.verificationNote).toBe("父张建国，1981年生");
    expect(adminItems[0]?.fatherName).toBe("张建国");
    expect(adminItems[0]?.personPhone).toBe("13800138111");
    expect(adminItems[0]?.phoneMatched).toBe(true);

    // 2. 管理员附带理由拒绝后，申请人 GET /person-binding 可看到 lastRejectedRequest
    const rejectRes = await call(
      `/api/v1/projects/${projectId}/person-binding-requests/${req1Id}/reject`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({ reason: "请补充母亲姓名便于确认" }),
      },
    );
    expect(rejectRes.status).toBe(200);

    const applicantState = await call(
      `/api/v1/projects/${projectId}/person-binding`,
      applicantViewer.cookie,
    );
    expect(applicantState.status).toBe(200);
    expect(
      (
        applicantState.data?.lastRejectedRequest as {
          personId: string;
          rejectionReason: string;
        }
      )?.rejectionReason,
    ).toBe("请补充母亲姓名便于确认");

    // 3. 开启 delegated_approval 并把 relativeViewer 绑定到父亲张建国 -> 近亲可查看并代审（且不泄露 personPhone）
    const projRes = await call(`/api/v1/projects/${projectId}`, ownerCookie);
    const projVersion = (projRes.data?.project as { version: number }).version;
    const policyRes = await call(`/api/v1/projects/${projectId}`, ownerCookie, {
      method: "PATCH",
      body: JSON.stringify({
        memberInvitePolicy: "delegated_approval",
        version: projVersion,
      }),
    });
    expect(policyRes.status).toBe(200);

    const bindFather = await call(
      `/api/v1/projects/${projectId}/members/${relativeViewer.userId}/person-binding`,
      ownerCookie,
      { method: "PUT", body: JSON.stringify({ personId: fatherId }) },
    );
    expect(bindFather.status).toBe(200);

    const req2 = await call(
      `/api/v1/projects/${projectId}/person-binding-requests`,
      applicantViewer.cookie,
      {
        method: "POST",
        body: JSON.stringify({
          personId: childId,
          contactPhone: "13800138111",
          verificationNote: "父张建国，补充核验",
        }),
      },
    );
    expect(req2.status).toBe(201);
    const req2Id = (req2.data?.request as { id: string }).id;

    const delegatedList = await call(
      `/api/v1/projects/${projectId}/person-binding-requests`,
      relativeViewer.cookie,
    );
    expect(delegatedList.status).toBe(200);
    const delegatedItems = delegatedList.data?.items as Array<{
      id: string;
      personPhone: string | null;
      phoneMatched: boolean;
    }>;
    expect(delegatedItems).toHaveLength(1);
    expect(delegatedItems[0]?.id).toBe(req2Id);
    expect(delegatedItems[0]?.personPhone).toBeNull();
    expect(delegatedItems[0]?.phoneMatched).toBe(true);

    const delegatedApprove = await call(
      `/api/v1/projects/${projectId}/person-binding-requests/${req2Id}/approve`,
      relativeViewer.cookie,
      { method: "POST" },
    );
    expect(delegatedApprove.status).toBe(200);
    expect(
      (delegatedApprove.data?.boundPerson as { personId: string }).personId,
    ).toBe(childId);

    // 4. L2 短信自助核验：不匹配手机号返回 matched=false；匹配手机号发码并验证即刻绑定
    const smsMiss = await call(
      `/api/v1/projects/${projectId}/person-binding-requests/sms/send`,
      smsViewer.cookie,
      {
        method: "POST",
        body: JSON.stringify({ personId: smsPersonId, phone: "13700137000" }),
      },
    );
    expect(smsMiss.status).toBe(200);
    expect(smsMiss.data?.matched).toBe(false);

    const smsHit = await call(
      `/api/v1/projects/${projectId}/person-binding-requests/sms/send`,
      smsViewer.cookie,
      {
        method: "POST",
        body: JSON.stringify({ personId: smsPersonId, phone: "13900139222" }),
      },
    );
    expect(smsHit.status).toBe(200);
    expect(smsHit.data?.matched).toBe(true);
    const devCode = smsHit.data?.devCode as string;
    expect(devCode).toMatch(/^\d{6}$/);

    const smsConfirm = await call(
      `/api/v1/projects/${projectId}/person-binding-requests/sms/confirm`,
      smsViewer.cookie,
      {
        method: "POST",
        body: JSON.stringify({
          personId: smsPersonId,
          phone: "13900139222",
          code: devCode,
        }),
      },
    );
    expect(smsConfirm.status).toBe(200);
    expect(
      smsConfirm.data?.boundPerson as {
        personId: string;
        verificationMethod: string;
      },
    ).toMatchObject({
      personId: smsPersonId,
      verificationMethod: "sms_phone",
    });
  });
});
