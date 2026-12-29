import { expect, type Page } from '@playwright/test';
import { DEFAULT_E2E_PASSWORD, uniqueEmail } from '../auth/helpers';

export interface IsolatedTenantSession {
  email: string;
  password: string;
  userId: string;
  demoProjectId: string;
}

interface Envelope<T> {
  ok?: boolean;
  data?: T;
}

interface ProjectSummary {
  id: string;
  name?: string;
}

/**
 * 通过后端 API 快速创建独立测试账号并自动注入浏览器会话 Cookie（ADR-0213）。
 * 账号注册后后端会自动初始化一个独立隔离的范例家族项目，各 spec 零状态串扰。
 */
export async function createIsolatedTenantViaApi(
  page: Page,
  options?: { emailPrefix?: string; password?: string },
): Promise<IsolatedTenantSession> {
  const email = uniqueEmail(options?.emailPrefix ?? 'e2e-tenant');
  const password = options?.password ?? DEFAULT_E2E_PASSWORD;

  const signUpRes = await page.request.post('/api/v1/auth/sign-up', {
    data: { email, password },
  });
  expect(
    signUpRes.status(),
    `POST /api/v1/auth/sign-up failed with status ${signUpRes.status()}`,
  ).toBe(201);
  const signUpJson = (await signUpRes.json()) as Envelope<{
    user?: { id?: string };
  }>;
  const userId = signUpJson.data?.user?.id;
  expect(userId, 'Expected user.id in sign-up response').toBeTruthy();

  const projectsRes = await page.request.get('/api/v1/projects');
  expect(
    projectsRes.status(),
    `GET /api/v1/projects failed with status ${projectsRes.status()}`,
  ).toBe(200);
  const projectsJson = (await projectsRes.json()) as Envelope<{
    items?: ProjectSummary[];
    projects?: ProjectSummary[];
  }>;
  const list = projectsJson.data?.items ?? projectsJson.data?.projects ?? [];
  const demoProjectId = list[0]?.id;
  expect(
    demoProjectId,
    'Expected at least one seeded demo project for newly registered E2E tenant',
  ).toBeTruthy();

  return {
    email,
    password,
    userId: userId as string,
    demoProjectId: demoProjectId as string,
  };
}

/**
 * 在已认证的隔离租户下通过 API 创建一篇谱文，供谱文/谱书 E2E 作为快速前置数据。
 */
export async function createArticleViaApi(
  page: Page,
  projectId: string,
  input: {
    title: string;
    templateId?: string;
    contentText?: string;
  },
): Promise<{ id: string; title: string }> {
  const res = await page.request.post(`/api/v1/projects/${projectId}/articles`, {
    data: {
      title: input.title,
      templateId: input.templateId ?? 'preface',
      contentJson: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: input.contentText ?? '测试谱文正文内容。' }],
          },
        ],
      },
    },
  });
  expect(
    res.status(),
    `POST /api/v1/projects/${projectId}/articles failed with status ${res.status()}`,
  ).toBe(201);
  const json = (await res.json()) as Envelope<{
    article?: { id?: string; title?: string };
    id?: string;
    title?: string;
  }>;
  const id = json.data?.article?.id ?? json.data?.id;
  const title = json.data?.article?.title ?? json.data?.title ?? input.title;
  expect(id, 'Expected article id in createArticleViaApi response').toBeTruthy();
  return { id: id as string, title };
}

/**
 * 在已认证的隔离租户下通过 API 创建一本谱书，供谱书 E2E 作为快速前置数据。
 */
export async function createBookViaApi(
  page: Page,
  projectId: string,
  input: {
    bookName: string;
    volumeNo?: string;
  },
): Promise<{ id: string; bookName: string }> {
  const res = await page.request.post(`/api/v1/projects/${projectId}/books`, {
    data: {
      bookName: input.bookName,
      ...(input.volumeNo ? { volumeNo: input.volumeNo } : {}),
    },
  });
  expect(
    res.status(),
    `POST /api/v1/projects/${projectId}/books failed with status ${res.status()}`,
  ).toBe(201);
  const json = (await res.json()) as Envelope<{
    book?: { id?: string; bookName?: string };
    id?: string;
    bookName?: string;
  }>;
  const id = json.data?.book?.id ?? json.data?.id;
  const bookName = json.data?.book?.bookName ?? json.data?.bookName ?? input.bookName;
  expect(id, 'Expected book id in createBookViaApi response').toBeTruthy();
  return { id: id as string, bookName };
}
