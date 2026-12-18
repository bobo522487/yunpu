import type {
  ArticleMediaLibraryPayload,
  ArticlesDirectoryPayload,
  CreateArticleInput,
  CreateArticleRevisionInput,
  MediaUploadPayload,
  RestoreArticleRevisionInput,
  UpdateArticleInput,
} from '@yunpu/shared';
import { ApiError, apiUpload } from '../../lib/api';
import { contractRequest } from '../../lib/contract-client';
import type { ArticleDocument } from './types';

export type ArticleAssetUploadPayload = MediaUploadPayload;
export type { ArticleMediaLibraryPayload, ArticlesDirectoryPayload };

export interface ArticleWriteRequest {
  projectId?: string;
  articleId: string;
  expectedVersion: number;
  article: ArticleDocument;
}

export function articleAssetUrl(projectId: string, assetId: string): string {
  const clean = assetId.trim();
  if (!clean) return '';
  if (
    clean.startsWith('/api/') ||
    clean.startsWith('http://') ||
    clean.startsWith('https://')
  ) {
    return clean;
  }
  return `/api/v1/projects/${projectId}/article-assets/${encodeURIComponent(clean)}`;
}

export async function saveArticleRemote(
  projectId: string,
  request: ArticleWriteRequest,
): Promise<
  | { ok: true; article: ArticleDocument }
  | { ok: false; status: 409; server: ArticleDocument }
> {
  const doc = request.article;
  const body: UpdateArticleInput = {
    version: request.expectedVersion,
    title: doc.title?.trim() || '未命名谱文',
    subtitle: doc.subtitle ?? '',
    author: doc.author ?? '',
    docType: doc.docType,
    status: doc.status,
    privacy: doc.privacy,
    ...(doc.contentJson && typeof doc.contentJson.type === 'string'
      ? { contentJson: doc.contentJson as UpdateArticleInput['contentJson'] }
      : {}),
    citations: doc.citations ?? [],
    wordCount: Math.max(0, doc.wordCount ?? 0),
  };

  try {
    const data = await contractRequest(
      'PATCH',
      '/api/v1/projects/{projectId}/articles/{articleId}',
      {
        params: { projectId, articleId: request.articleId },
        body,
      },
    );
    if (!data?.article) {
      throw new ApiError('谱文保存响应缺少文档数据', 'INVALID_RESPONSE', 500);
    }
    return { ok: true, article: data.article };
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      const serverArticle = error.details?.article as
        | ArticleDocument
        | undefined;
      if (serverArticle) {
        return { ok: false, status: 409, server: serverArticle };
      }
    }
    throw error;
  }
}

export const fetchArticlesDirectory = (projectId: string) =>
  contractRequest('GET', '/api/v1/projects/{projectId}/articles', {
    params: { projectId },
  });

export const createArticleRequest = (
  projectId: string,
  payload: CreateArticleInput,
) =>
  contractRequest('POST', '/api/v1/projects/{projectId}/articles', {
    params: { projectId },
    body: payload,
  });

export const updateArticleRequest = (
  projectId: string,
  articleId: string,
  payload: UpdateArticleInput,
) =>
  contractRequest(
    'PATCH',
    '/api/v1/projects/{projectId}/articles/{articleId}',
    {
      params: { projectId, articleId },
      body: payload,
    },
  );

export const duplicateArticleRequest = (projectId: string, articleId: string) =>
  contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/articles/{articleId}/duplicate',
    {
      params: { projectId, articleId },
    },
  );

export const deleteArticleRequest = (projectId: string, articleId: string) =>
  contractRequest(
    'DELETE',
    '/api/v1/projects/{projectId}/articles/{articleId}',
    {
      params: { projectId, articleId },
    },
  );

export const fetchArticleRevisions = (projectId: string, articleId: string) =>
  contractRequest(
    'GET',
    '/api/v1/projects/{projectId}/articles/{articleId}/revisions',
    {
      params: { projectId, articleId },
    },
  );

export const createArticleRevisionRequest = (
  projectId: string,
  articleId: string,
  payload: CreateArticleRevisionInput,
) =>
  contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/articles/{articleId}/revisions',
    {
      params: { projectId, articleId },
      body: payload,
    },
  );

export const restoreArticleRevisionRequest = (
  projectId: string,
  articleId: string,
  revisionId: string,
  payload: RestoreArticleRevisionInput,
) =>
  contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/articles/{articleId}/revisions/{revisionId}/restore',
    {
      params: { projectId, articleId, revisionId },
      body: payload,
    },
  );

export const fetchArticleMediaLibrary = (projectId: string) =>
  contractRequest('GET', '/api/v1/projects/{projectId}/article-assets', {
    params: { projectId },
  });

export const uploadArticleAssetRequest = (
  projectId: string,
  blob: Blob,
  contentType = blob.type || 'image/png',
  options?: { folderId?: string | null; title?: string },
) => {
  const params = new URLSearchParams();
  if (options?.folderId) params.set('folderId', options.folderId);
  if (options?.title) params.set('title', options.title);
  const qs = params.toString();
  return apiUpload<ArticleAssetUploadPayload>(
    `/api/v1/projects/${projectId}/article-assets${qs ? `?${qs}` : ''}`,
    blob,
    contentType,
  );
};

export const updateArticleMediaAssetRequest = (
  projectId: string,
  assetId: string,
  patch: { folderId?: string | null; title?: string | null },
) =>
  contractRequest(
    'PATCH',
    '/api/v1/projects/{projectId}/article-assets/{assetId}',
    {
      params: { projectId, assetId },
      body: patch,
    },
  );

export const deleteArticleMediaAssetRequest = (
  projectId: string,
  assetId: string,
) =>
  contractRequest(
    'DELETE',
    '/api/v1/projects/{projectId}/article-assets/{assetId}',
    {
      params: { projectId, assetId },
    },
  );
