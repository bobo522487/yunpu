import { personName } from "@yunpu/db";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { withProjectAction } from "../../access";
import { createContractBinder } from "../../lib/contract";
import { forbidden, notFound } from "../../lib/errors";
import type { ApiEnv } from "../../types";
import { listPersonMediaLinksForProject } from "../media/service";
import { isUserBoundToPerson } from "../person-binding/service";
import {
  createPersonAddressMutation,
  createPersonAttributeMutation,
  deletePersonAddressMutation,
  deletePersonAttributeMutation,
  revealPersonAttributeMutation,
  updatePersonAddressMutation,
  updatePersonAttributeMutation,
} from "./attributes-addresses";
import {
  createPersonEventMutation,
  createPersonMutation,
  createPersonNameMutation,
  createRelationMutation,
  createRelativeMutation,
  deletePersonEventMutation,
  deletePersonMutation,
  deletePersonNameMutation,
  deleteRelationMutation,
  updatePersonAggregateMutation,
  updatePersonEventMutation,
  updatePersonNameMutation,
  updateRelationMutation,
} from "./mutations";
import { getPerson, listPersons, querySubgraph } from "./reads";
import { assertViewerSelfEditAllowed } from "./self-edit-policy";

export const personRouter = new Hono<ApiEnv>();
const route = createContractBinder(
  personRouter,
  "apps/api/src/modules/person/router.ts",
);

route(
  "post",
  "/projects/:projectId/persons",
  async (c, { user, params, body }) => {
    const person = await withProjectAction(
      user.id,
      params.projectId,
      "write",
      (tx) => createPersonMutation(tx, body),
    );
    return c.json({ ok: true, data: { person } }, 201);
  },
);

route(
  "get",
  "/projects/:projectId/persons",
  async (c, { user, params, query }) => {
    const page = await withProjectAction(
      user.id,
      params.projectId,
      "read",
      (tx) =>
        listPersons(tx, {
          lineageId: query.lineageId,
          cursor: query.cursor,
          limit: query.limit ?? 50,
          q: query.q,
        }),
    );
    return c.json({ ok: true, data: page });
  },
);

route(
  "get",
  "/projects/:projectId/persons/:personId",
  async (c, { user, params }) => {
    const person = await withProjectAction(
      user.id,
      params.projectId,
      "read",
      async (tx) => {
        const found = await getPerson(tx, params.personId);
        if (!found) throw notFound();
        return found;
      },
    );
    return c.json({ ok: true, data: { person } });
  },
);

route(
  "put",
  "/projects/:projectId/persons/:personId/aggregate",
  async (c, { user, params, body }) => {
    const data = await withProjectAction(
      user.id,
      params.projectId,
      "read",
      async (tx) => {
        if (tx.role === "viewer") {
          const isSelf = await isUserBoundToPerson(
            tx.db,
            tx.projectId,
            user.id,
            params.personId,
          );
          if (!isSelf) {
            throw forbidden("查看者仅可修改已绑定的本人资料");
          }
          assertViewerSelfEditAllowed(body);
          const targetName = body.names?.update?.[0];
          if (targetName) {
            const matched = await tx.db
              .select({ id: personName.id })
              .from(personName)
              .where(
                and(
                  eq(personName.projectId, tx.projectId),
                  eq(personName.personId, params.personId),
                  eq(personName.id, targetName.id),
                  eq(personName.isPrimary, true),
                ),
              )
              .limit(1);
            if (matched.length === 0) {
              throw forbidden("查看者仅可更新本人现有主姓名");
            }
          }
        }
        return updatePersonAggregateMutation(tx, params.personId, body);
      },
      { readOnly: false },
    );
    return c.json({ ok: true, data });
  },
);

route(
  "post",
  "/projects/:projectId/relatives",
  async (c, { user, params, body }) => {
    const data = await withProjectAction(
      user.id,
      params.projectId,
      "write",
      (tx) => createRelativeMutation(tx, body),
    );
    return c.json({ ok: true, data }, 201);
  },
);

route(
  "delete",
  "/projects/:projectId/persons/:personId",
  async (c, { user, params }) => {
    await withProjectAction(user.id, params.projectId, "write", (tx) =>
      deletePersonMutation(tx, params.personId),
    );
    return c.json({ ok: true });
  },
);

route(
  "post",
  "/projects/:projectId/persons/:personId/names",
  async (c, { user, params, body }) => {
    const name = await withProjectAction(
      user.id,
      params.projectId,
      "write",
      (tx) => createPersonNameMutation(tx, params.personId, body),
    );
    return c.json({ ok: true, data: { name } }, 201);
  },
);

route(
  "patch",
  "/projects/:projectId/persons/:personId/names/:nameId",
  async (c, { user, params, body }) => {
    const name = await withProjectAction(
      user.id,
      params.projectId,
      "write",
      (tx) =>
        updatePersonNameMutation(tx, params.personId, params.nameId, body),
    );
    return c.json({ ok: true, data: { name } });
  },
);

route(
  "delete",
  "/projects/:projectId/persons/:personId/names/:nameId",
  async (c, { user, params }) => {
    await withProjectAction(user.id, params.projectId, "write", (tx) =>
      deletePersonNameMutation(tx, params.personId, params.nameId),
    );
    return c.json({ ok: true });
  },
);

route(
  "post",
  "/projects/:projectId/relations",
  async (c, { user, params, body }) => {
    const relation = await withProjectAction(
      user.id,
      params.projectId,
      "write",
      (tx) => createRelationMutation(tx, body),
    );
    return c.json({ ok: true, data: { relation } }, 201);
  },
);

route(
  "patch",
  "/projects/:projectId/relations/:relationId",
  async (c, { user, params, body }) => {
    const relation = await withProjectAction(
      user.id,
      params.projectId,
      "write",
      (tx) => updateRelationMutation(tx, params.relationId, body),
    );
    return c.json({ ok: true, data: { relation } });
  },
);

route(
  "delete",
  "/projects/:projectId/relations/:relationId",
  async (c, { user, params }) => {
    await withProjectAction(user.id, params.projectId, "write", (tx) =>
      deleteRelationMutation(tx, params.relationId),
    );
    return c.json({ ok: true });
  },
);

route(
  "post",
  "/projects/:projectId/persons/:personId/events",
  async (c, { user, params, body }) => {
    const event = await withProjectAction(
      user.id,
      params.projectId,
      "write",
      (tx) => createPersonEventMutation(tx, params.personId, body),
    );
    return c.json({ ok: true, data: { event } }, 201);
  },
);

route(
  "patch",
  "/projects/:projectId/persons/:personId/events/:eventId",
  async (c, { user, params, body }) => {
    const event = await withProjectAction(
      user.id,
      params.projectId,
      "write",
      (tx) =>
        updatePersonEventMutation(tx, params.personId, params.eventId, body),
    );
    return c.json({ ok: true, data: { event } });
  },
);

route(
  "delete",
  "/projects/:projectId/persons/:personId/events/:eventId",
  async (c, { user, params }) => {
    await withProjectAction(user.id, params.projectId, "write", (tx) =>
      deletePersonEventMutation(tx, params.personId, params.eventId),
    );
    return c.json({ ok: true });
  },
);

route(
  "get",
  "/projects/:projectId/subgraph",
  async (c, { user, params, query }) => {
    const data = await withProjectAction(
      user.id,
      params.projectId,
      "read",
      async (tx) => {
        const graph = await querySubgraph(tx, {
          rootPersonId: query.rootPersonId,
          lineageId: query.lineageId,
          userId: user.id,
          mode: query.mode ?? "window",
          upDepth: query.upDepth ?? 4,
          downDepth: query.downDepth ?? 5,
          limit: query.limit ?? 200,
        });
        if (!graph) throw notFound();
        return graph;
      },
    );
    return c.json({ ok: true, data });
  },
);

route(
  "post",
  "/projects/:projectId/persons/:personId/attributes",
  async (c, { user, params, body }) => {
    const attribute = await withProjectAction(
      user.id,
      params.projectId,
      "write",
      (tx) => createPersonAttributeMutation(tx, params.personId, body),
    );
    return c.json({ ok: true, data: { attribute } }, 201);
  },
);

route(
  "patch",
  "/projects/:projectId/persons/:personId/attributes/:attributeId",
  async (c, { user, params, body }) => {
    const attribute = await withProjectAction(
      user.id,
      params.projectId,
      "write",
      (tx) =>
        updatePersonAttributeMutation(
          tx,
          params.personId,
          params.attributeId,
          body,
        ),
    );
    return c.json({ ok: true, data: { attribute } });
  },
);

route(
  "delete",
  "/projects/:projectId/persons/:personId/attributes/:attributeId",
  async (c, { user, params }) => {
    await withProjectAction(user.id, params.projectId, "write", (tx) =>
      deletePersonAttributeMutation(tx, params.personId, params.attributeId),
    );
    return c.json({ ok: true });
  },
);

route(
  "post",
  "/projects/:projectId/persons/:personId/attributes/:attributeId/reveal",
  async (c, { user, params }) => {
    const revealed = await withProjectAction(
      user.id,
      params.projectId,
      "read",
      (tx) =>
        revealPersonAttributeMutation(tx, params.personId, params.attributeId),
    );
    return c.json({ ok: true, data: revealed });
  },
);

route(
  "post",
  "/projects/:projectId/persons/:personId/addresses",
  async (c, { user, params, body }) => {
    const address = await withProjectAction(
      user.id,
      params.projectId,
      "write",
      (tx) => createPersonAddressMutation(tx, params.personId, body),
    );
    return c.json({ ok: true, data: { address } }, 201);
  },
);

route(
  "patch",
  "/projects/:projectId/persons/:personId/addresses/:addressId",
  async (c, { user, params, body }) => {
    const address = await withProjectAction(
      user.id,
      params.projectId,
      "write",
      (tx) =>
        updatePersonAddressMutation(
          tx,
          params.personId,
          params.addressId,
          body,
        ),
    );
    return c.json({ ok: true, data: { address } });
  },
);

route(
  "delete",
  "/projects/:projectId/persons/:personId/addresses/:addressId",
  async (c, { user, params }) => {
    await withProjectAction(user.id, params.projectId, "write", (tx) =>
      deletePersonAddressMutation(tx, params.personId, params.addressId),
    );
    return c.json({ ok: true });
  },
);

route(
  "get",
  "/projects/:projectId/persons/:personId/media",
  async (c, { user, params }) => {
    const items = await listPersonMediaLinksForProject(
      user.id,
      params.projectId,
      params.personId,
    );
    return c.json({ ok: true, data: { items } });
  },
);

export default personRouter;
