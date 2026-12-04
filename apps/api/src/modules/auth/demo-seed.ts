import type { TxDatabase } from "../../db/with-tenant-transaction";
import { createArticleInTx } from "../article/service";
import { createBookInTx } from "../book/service";
import { insertFolderInTx } from "../folder/service";
import { createLineageInTx } from "../lineage/service";
import {
  createPersonEventInTx,
  createPersonInTx,
  createPersonNameInTx,
  createRelationInTx,
} from "../person/service";
import { createProjectInTx } from "../project/service";
import {
  buildDemoArticles,
  buildDemoBookInput,
  DEMO_EVENTS,
  DEMO_LINEAGE_FOLDER_NAME,
  DEMO_LINEAGE_NAME,
  DEMO_PERSONS,
  DEMO_PROGENITOR_NAME,
  DEMO_PROJECT_NAME,
  DEMO_RELATIONS,
  PLACES,
} from "./demo-seed-data";

export {
  DEMO_LINEAGE_FOLDER_NAME,
  DEMO_LINEAGE_NAME,
  DEMO_PROGENITOR_NAME,
  DEMO_PROJECT_NAME,
} from "./demo-seed-data";

/** Seed an editable, deletable demo family project (眉山苏氏族谱) for a brand-new user's default organization. */
export async function seedDemoFamilyProjectInTx(
  db: TxDatabase,
  organizationId: string,
  actorUserId?: string,
): Promise<{ projectId: string; lineageId: string; personCount: number }> {
  const project = await createProjectInTx(
    db,
    organizationId,
    {
      name: DEMO_PROJECT_NAME,
      status: "in_progress",
      surname: "苏",
      ancestor: DEMO_PROGENITOR_NAME,
      hallName: "三苏堂",
      originText: "四川眉州眉山县纱縠行",
      description:
        "取材北宋眉山苏氏真实五世谱系（欧苏体修谱鼻祖），内置40位史料可考人物、多配偶与不同生母子女、过继立嗣、女性血脉与幼殇、结构化日期地点、4篇原典谱文与1套苏式体示范谱书目录，可直接编辑体验，也可随时删除。",
      projectLevel: 1,
    },
    { skipStarterLineage: true },
  );

  const lineageFolder = await insertFolderInTx(db, organizationId, project.id, {
    name: DEMO_LINEAGE_FOLDER_NAME,
    kind: "lineage",
    seq: 0,
  });

  const { lineage } = await createLineageInTx(
    db,
    organizationId,
    project.id,
    {
      folderId: lineageFolder.id,
      name: DEMO_LINEAGE_NAME,
      surname: "苏",
      hallName: "三苏堂",
      progenitor: DEMO_PROGENITOR_NAME,
      region: PLACES.meishan,
      seq: 0,
    },
    { skipStarterProgenitor: true },
  );

  const personMap = new Map<string, { id: string; displayName: string }>();

  for (const spec of DEMO_PERSONS) {
    const created = await createPersonInTx(db, organizationId, project.id, {
      ...spec.input,
      lineageId: lineage.id,
    });
    personMap.set(spec.key, {
      id: created.id,
      displayName: created.displayName,
    });

    if (spec.names) {
      for (const alias of spec.names) {
        await createPersonNameInTx(db, organizationId, project.id, created.id, {
          kind: alias.kind,
          value: alias.value,
          label: alias.label,
        });
      }
    }
  }

  const spouseRelationMap = new Map<string, string>();

  for (const rel of DEMO_RELATIONS) {
    const from = personMap.get(rel.from);
    const to = personMap.get(rel.to);
    if (!from || !to) {
      throw new Error(
        `Demo seed relation references unknown key: ${rel.from} -> ${rel.to}`,
      );
    }
    const createdRel = await createRelationInTx(
      db,
      organizationId,
      project.id,
      {
        fromPersonId: from.id,
        toPersonId: to.id,
        kind: rel.kind,
        isPrimary: rel.isPrimary,
        fromRoleLabel: rel.fromRoleLabel,
        toRoleLabel: rel.toRoleLabel,
        sortOrder: rel.sortOrder,
      },
    );
    if (rel.kind === "spouse" || rel.kind === "partner") {
      spouseRelationMap.set(`${rel.from}::${rel.to}`, createdRel.id);
      spouseRelationMap.set(`${rel.to}::${rel.from}`, createdRel.id);
    }
  }

  for (const ev of DEMO_EVENTS) {
    const person = personMap.get(ev.person);
    if (!person) {
      throw new Error(
        `Demo seed event references unknown person: ${ev.person}`,
      );
    }
    const { spouseKey, ...rest } = ev.input;
    const relationId = spouseKey
      ? spouseRelationMap.get(`${ev.person}::${spouseKey}`)
      : undefined;
    if (spouseKey && !relationId) {
      throw new Error(
        `Demo seed event references unknown spouse relation: ${ev.person}::${spouseKey}`,
      );
    }
    await createPersonEventInTx(db, organizationId, project.id, person.id, {
      ...rest,
      ...(relationId ? { relationId } : {}),
    });
  }

  // 谱文文件夹与 4 篇真实原典/体例示范文档（带 @人物 关联引用）
  const articleFolder = await insertFolderInTx(db, organizationId, project.id, {
    name: "谱序与列传",
    kind: "article",
    seq: 0,
  });
  const articleInputs = buildDemoArticles(
    personMap,
    lineage.id,
    articleFolder.id,
  );
  const articleUserId = actorUserId ?? "00000000-0000-0000-0000-000000000000";
  const createdArticles = [];
  for (const articleInput of articleInputs) {
    createdArticles.push(
      await createArticleInTx(
        db,
        organizationId,
        project.id,
        articleUserId,
        articleInput,
      ),
    );
  }

  // 1 套苏式体示范谱书目录（卷首谱序 → 正文碑传 → 五世谱系图）
  const progenitor = personMap.get("suXu");
  if (progenitor && createdArticles.length >= 4) {
    await createBookInTx(
      db,
      organizationId,
      project.id,
      buildDemoBookInput({
        lineageId: lineage.id,
        progenitorId: progenitor.id,
        prefaceArticleId: createdArticles[0].id,
        rulesArticleId: createdArticles[1].id,
        pavilionArticleId: createdArticles[2].id,
        biographyArticleId: createdArticles[3].id,
      }),
    );
  }

  return {
    projectId: project.id,
    lineageId: lineage.id,
    personCount: personMap.size,
  };
}
