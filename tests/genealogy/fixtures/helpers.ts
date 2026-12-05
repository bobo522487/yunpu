import { createProject, signUp, uniqueEmail } from "../../auth/fixtures";
import { call, type Envelope } from "../../fixtures/http";

export { call, type Envelope };

export async function seedOwnerProject(prefix: string): Promise<{
  cookie: string;
  projectId: string;
}> {
  const owner = await signUp(uniqueEmail(prefix));
  const created = await createProject(owner.cookie, `${prefix}-谱`);
  const project = created.data?.project as { id: string } | undefined;
  if (!project) {
    throw new Error("createProject did not return a project");
  }
  return {
    cookie: owner.cookie,
    projectId: project.id,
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

export async function createRelation(
  cookie: string,
  projectId: string,
  body: Record<string, unknown>,
): Promise<Envelope> {
  return call(`/api/v1/projects/${projectId}/relations`, cookie, {
    method: "POST",
    body: JSON.stringify(body),
  });
}
