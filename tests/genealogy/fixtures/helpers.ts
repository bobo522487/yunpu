import { createOrganization, signUp, uniqueEmail } from "../../auth/fixtures";
import { call, type Envelope } from "../../fixtures/http";

export { call, type Envelope };

export async function seedOwnerProject(prefix: string): Promise<{
  cookie: string;
  organizationId: string;
  projectId: string;
}> {
  const owner = await signUp(uniqueEmail(prefix));
  const created = await createOrganization(owner.cookie, `${prefix}-org`);
  const organizationId = (created.data?.organization as { id: string }).id;
  const project = await call(
    `/api/v1/organizations/${organizationId}/projects`,
    owner.cookie,
    { method: "POST", body: JSON.stringify({ name: `${prefix}-谱` }) },
  );
  return {
    cookie: owner.cookie,
    organizationId,
    projectId: (project.data?.project as { id: string }).id,
  };
}

export async function createPerson(
  cookie: string,
  projectId: string,
  body: Record<string, unknown>,
): Promise<Envelope> {
  return call(`/api/v1/projects/${projectId}/persons`, cookie, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function updatePersonAggregate(
  cookie: string,
  projectId: string,
  personId: string,
  body: Record<string, unknown>,
): Promise<Envelope> {
  return call(
    `/api/v1/projects/${projectId}/persons/${personId}/aggregate`,
    cookie,
    {
      method: "PUT",
      body: JSON.stringify(body),
    },
  );
}

export async function createRelation(
  cookie: string,
  projectId: string,
  body: Record<string, unknown>,
): Promise<Envelope> {
  const fromPersonId = String(body.fromPersonId ?? "");
  const toPersonId = String(body.toPersonId ?? "");
  const kind = String(body.kind ?? "");
  const anchorPersonId =
    String(body.anchorPersonId ?? toPersonId) || fromPersonId;
  let version = typeof body.version === "number" ? body.version : undefined;

  if (version === undefined) {
    const detail = await call(
      `/api/v1/projects/${projectId}/persons/${anchorPersonId}`,
      cookie,
    );
    version =
      detail.status === 200
        ? ((detail.data?.person as { version?: number } | undefined)?.version ??
          1)
        : 1;
  }

  const { anchorPersonId: _anchor, version: _ver, ...relationSpec } = body;
  const agg = await updatePersonAggregate(cookie, projectId, anchorPersonId, {
    version,
    relations: { create: [relationSpec] },
  });
  if (agg.status !== 200 || !agg.data) return agg;

  const relations = (agg.data.relations ?? []) as Array<{
    fromPersonId: string;
    toPersonId: string;
    kind: string;
  }>;
  const symmetric = kind === "spouse" || kind === "partner";
  const matched =
    relations.find(
      (r) =>
        r.kind === kind &&
        ((r.fromPersonId === fromPersonId && r.toPersonId === toPersonId) ||
          (symmetric &&
            r.fromPersonId === toPersonId &&
            r.toPersonId === fromPersonId)),
    ) ?? relations[relations.length - 1];

  return {
    ...agg,
    data: {
      ...agg.data,
      ...(matched ? { relation: matched } : {}),
    },
  };
}
