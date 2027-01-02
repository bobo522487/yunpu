import type {
  CreateFolderInput,
  CreateLineageInput,
  CreateMediaLinkInput,
  CreatePersonAttributeInput,
  CreatePersonInput,
  CreateRelativeInput,
  CreateRelativePayload,
  DerivedPersonAvatar,
  FolderDto,
  FolderKind,
  CommitExcelLineageInput,
  ImportGedcomInput,
  PreviewExcelLineageInput,
  PreviewExcelLineagePayload,
  ImportGedcomPayload,
  MergeGedcomInput,
  PreviewGedcomInput,
  PreviewGedcomPayload,
  LineageDirectoryPayload,
  LineageDto,
  LineageGraphPayload,
  MediaAssetDto,
  MediaLinkDto,
  MediaLinkItem,
  MediaUploadPayload,
  PersonAggregatePayload,
  PersonAttributeDto,
  PersonDto,
  PersonEventDto,
  PersonNameDto,
  PersonPagePayload,
  ProjectionDto,
  SubgraphPayload,
  UpdateFolderInput,
  UpdateLineageInput,
  UpdatePersonAggregateInput,
  UpdatePersonAttributeInput,
} from '@yunpu/shared';
import { ApiError, apiUpload } from '../../lib/api';
import { contractRequest } from '../../lib/contract-client';

export type DerivedPersonAvatarDto = DerivedPersonAvatar;
export type ProjectMediaUploadPayload = MediaUploadPayload;
export type PersonMediaLinkItem = MediaLinkItem;

export type {
  CreateMediaLinkInput,
  CreatePersonAttributeInput,
  CreateRelativePayload,
  FolderDto,
  FolderKind,
  ImportGedcomInput,
  ImportGedcomPayload,
  MergeGedcomInput,
  PreviewGedcomInput,
  PreviewGedcomPayload,
  LineageDirectoryPayload,
  LineageDto,
  LineageGraphPayload,
  MediaAssetDto,
  MediaLinkDto,
  PersonAggregatePayload,
  PersonAttributeDto,
  PersonDto,
  PersonEventDto,
  PersonNameDto,
  PersonPagePayload,
  ProjectionDto,
  SubgraphPayload,
  UpdatePersonAttributeInput,
};

export interface SubgraphQueryOptions {
  rootPersonId?: string;
  lineageId?: string;
  mode?: 'window' | 'wufu';
  upDepth?: number;
  downDepth?: number;
  limit?: number;
}

export function projectMediaUrl(projectId: string, avatarKey: string): string {
  return `/api/v1/projects/${projectId}/media/${encodeURIComponent(avatarKey)}`;
}

// ---- 平铺分组 & 世系图 ----

export const fetchLineageDirectory = (projectId: string) =>
  contractRequest('GET', '/api/v1/projects/{projectId}/lineages', {
    params: { projectId },
  });

export const createFolderRequest = (
  projectId: string,
  payload: CreateFolderInput,
) =>
  contractRequest('POST', '/api/v1/projects/{projectId}/folders', {
    params: { projectId },
    body: payload,
  });

export const updateFolderRequest = (
  projectId: string,
  folderId: string,
  payload: UpdateFolderInput,
) =>
  contractRequest(
    'PATCH',
    '/api/v1/projects/{projectId}/folders/{folderId}',
    {
      params: { projectId, folderId },
      body: payload,
    },
  );

export const deleteFolderRequest = (projectId: string, folderId: string) =>
  contractRequest(
    'DELETE',
    '/api/v1/projects/{projectId}/folders/{folderId}',
    {
      params: { projectId, folderId },
    },
  );

export const createLineageRequest = (
  projectId: string,
  payload: CreateLineageInput,
) =>
  contractRequest('POST', '/api/v1/projects/{projectId}/lineages', {
    params: { projectId },
    body: payload,
  });

export const updateLineageRequest = (
  projectId: string,
  lineageId: string,
  payload: UpdateLineageInput,
) =>
  contractRequest(
    'PATCH',
    '/api/v1/projects/{projectId}/lineages/{lineageId}',
    {
      params: { projectId, lineageId },
      body: payload,
    },
  );

export const deleteLineageRequest = (projectId: string, lineageId: string) =>
  contractRequest(
    'DELETE',
    '/api/v1/projects/{projectId}/lineages/{lineageId}',
    {
      params: { projectId, lineageId },
    },
  );

export const fetchLineageGraph = (
  projectId: string,
  lineageId: string,
  options: { includeDetails?: boolean } = {},
) =>
  contractRequest(
    'GET',
    '/api/v1/projects/{projectId}/lineages/{lineageId}/graph',
    {
      params: { projectId, lineageId },
      ...(options.includeDetails
        ? { query: { includeDetails: 'true' as const } }
        : {}),
    },
  );

export const fetchPersonDetail = (projectId: string, personId: string) =>
  contractRequest(
    'GET',
    '/api/v1/projects/{projectId}/persons/{personId}',
    {
      params: { projectId, personId },
    },
  );

export const fetchLineagePersonsPage = (
  projectId: string,
  options: { lineageId?: string; cursor?: string; limit?: number; q?: string } = {},
) => {
  const trimmedQuery = options.q?.trim();
  return contractRequest('GET', '/api/v1/projects/{projectId}/persons', {
    params: { projectId },
    query: {
      ...(options.lineageId ? { lineageId: options.lineageId } : {}),
      ...(options.cursor ? { cursor: options.cursor } : {}),
      ...(options.limit !== undefined ? { limit: options.limit } : {}),
      ...(trimmedQuery ? { q: trimmedQuery } : {}),
    },
  });
};

export const fetchSubgraph = (
  projectId: string,
  options: SubgraphQueryOptions,
) =>
  contractRequest('GET', '/api/v1/projects/{projectId}/subgraph', {
    params: { projectId },
    query: {
      ...(options.rootPersonId ? { rootPersonId: options.rootPersonId } : {}),
      ...(options.lineageId ? { lineageId: options.lineageId } : {}),
      ...(options.mode ? { mode: options.mode } : {}),
      ...(options.upDepth !== undefined ? { upDepth: options.upDepth } : {}),
      ...(options.downDepth !== undefined
        ? { downDepth: options.downDepth }
        : {}),
      ...(options.limit !== undefined ? { limit: options.limit } : {}),
    },
  });

// ---- 人物（聚合与创建/删除） ----

export const createPersonRequest = (
  projectId: string,
  payload: CreatePersonInput,
) =>
  contractRequest('POST', '/api/v1/projects/{projectId}/persons', {
    params: { projectId },
    body: payload,
  });

export const updatePersonAggregateRequest = (
  projectId: string,
  personId: string,
  payload: UpdatePersonAggregateInput,
) =>
  contractRequest(
    'PUT',
    '/api/v1/projects/{projectId}/persons/{personId}/aggregate',
    {
      params: { projectId, personId },
      body: payload,
    },
  );

export const createRelativeRequest = (
  projectId: string,
  payload: CreateRelativeInput,
) =>
  contractRequest('POST', '/api/v1/projects/{projectId}/relatives', {
    params: { projectId },
    body: payload,
  });

export const deletePersonRequest = (projectId: string, personId: string) =>
  contractRequest(
    'DELETE',
    '/api/v1/projects/{projectId}/persons/{personId}',
    {
      params: { projectId, personId },
    },
  );

export const reorderPersonChildrenRequest = (
  projectId: string,
  personId: string,
  childIds: string[],
) =>
  contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/persons/{personId}/children/reorder',
    {
      params: { projectId, personId },
      body: { childIds },
    },
  );

// ---- 项目媒体 ----

export const uploadProjectMediaRequest = (
  projectId: string,
  blob: Blob,
  contentType = blob.type || 'image/jpeg',
) =>
  apiUpload<ProjectMediaUploadPayload>(
    `/api/v1/projects/${projectId}/media`,
    blob,
    contentType,
  );

// ---- 世系 GEDCOM 7.0 导出与导入 ----

export interface GedcomImportStreamStageEvent {
  phase:
    | 'auth'
    | 'parse'
    | 'clearing'
    | 'persons'
    | 'relations'
    | 'couple_events'
    | 'activity'
    | 'commit';
  status: 'started' | 'progress' | 'completed' | 'failed';
  message: string;
  current?: number;
  total?: number;
  durationMs?: number;
}

export interface GedcomImportStreamCallbacks {
  onStage?: (event: GedcomImportStreamStageEvent) => void;
  signal?: AbortSignal;
}

export const previewLineageGedcomRequest = (
  projectId: string,
  payload: PreviewGedcomInput,
) =>
  contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/lineages/preview-gedcom',
    {
      params: { projectId },
      body: payload,
      timeoutMs: 30_000,
    },
  );

async function streamGedcomImportEndpoint(
  url: string,
  payload: ImportGedcomInput | MergeGedcomInput,
  callbacks?: GedcomImportStreamCallbacks,
): Promise<ImportGedcomPayload> {
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      accept: 'text/event-stream, application/json',
    },
    body: JSON.stringify(payload),
    signal: callbacks?.signal ?? AbortSignal.timeout(120_000),
  });

  const contentType = response.headers.get('content-type') ?? '';

  if (!response.ok) {
    let message = `导入失败（HTTP ${response.status}）`;
    let code = 'INTERNAL';
    try {
      const errBody = (await response.json()) as {
        code?: string;
        message?: string;
      };
      if (errBody?.message) message = errBody.message;
      if (errBody?.code) code = errBody.code;
    } catch {
      // 忽略非 JSON 错误体
    }
    throw new ApiError(message, code, response.status);
  }

  // 若服务端或代理返回普通 JSON，平滑降级兼容
  if (!contentType.includes('text/event-stream') || !response.body) {
    const json = (await response.json()) as {
      ok?: boolean;
      data?: ImportGedcomPayload;
      code?: string;
      message?: string;
    };
    if (!json.ok || !json.data) {
      throw new ApiError(
        json.message ?? '导入失败',
        json.code ?? 'INTERNAL',
        response.status,
      );
    }
    return json.data;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let completedPayload: ImportGedcomPayload | null = null;
  let streamError: ApiError | null = null;

  const processBlock = (block: string) => {
    const trimmed = block.trim();
    if (!trimmed) return;
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of trimmed.split(/\r?\n/)) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    try {
      const parsed = JSON.parse(rawData) as Record<string, unknown>;
      if (eventName === 'stage') {
        callbacks?.onStage?.(parsed as unknown as GedcomImportStreamStageEvent);
      } else if (eventName === 'complete') {
        completedPayload = (parsed.data ?? null) as ImportGedcomPayload | null;
      } else if (eventName === 'error') {
        const msg =
          typeof parsed.message === 'string' ? parsed.message : '导入失败';
        const code =
          typeof parsed.code === 'string' ? parsed.code : 'INTERNAL';
        const phase =
          typeof parsed.phase === 'string' ? parsed.phase : undefined;
        callbacks?.onStage?.({
          phase: (phase as GedcomImportStreamStageEvent['phase']) ?? 'commit',
          status: 'failed',
          message: msg,
        });
        const status =
          code === 'FORBIDDEN'
            ? 403
            : code === 'NOT_FOUND'
              ? 404
              : code === 'VALIDATION_ERROR'
                ? 400
                : 500;
        streamError = new ApiError(msg, code, status);
      }
    } catch {
      // 忽略无法解析的 SSE 帧
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let sepIdx = buffer.indexOf('\n\n');
    while (sepIdx !== -1) {
      const block = buffer.slice(0, sepIdx);
      buffer = buffer.slice(sepIdx + 2);
      processBlock(block);
      sepIdx = buffer.indexOf('\n\n');
    }
  }
  if (buffer.trim()) {
    processBlock(buffer);
  }

  if (streamError) {
    throw streamError;
  }
  if (!completedPayload) {
    throw new ApiError('导入流提前中断，未收到完成确认', 'STREAM_INTERRUPTED', 500);
  }
  return completedPayload;
}

export const streamImportLineageGedcomRequest = (
  projectId: string,
  payload: ImportGedcomInput,
  callbacks?: GedcomImportStreamCallbacks,
) =>
  streamGedcomImportEndpoint(
    `/api/v1/projects/${projectId}/lineages/import-gedcom`,
    payload,
    callbacks,
  );

export const streamReplaceLineageGedcomRequest = (
  projectId: string,
  lineageId: string,
  payload: ImportGedcomInput,
  callbacks?: GedcomImportStreamCallbacks,
) =>
  streamGedcomImportEndpoint(
    `/api/v1/projects/${projectId}/lineages/${lineageId}/import-gedcom`,
    payload,
    callbacks,
  );

export const streamMergeLineageGedcomRequest = (
  projectId: string,
  lineageId: string,
  payload: MergeGedcomInput,
  callbacks?: GedcomImportStreamCallbacks,
) =>
  streamGedcomImportEndpoint(
    `/api/v1/projects/${projectId}/lineages/${lineageId}/merge-gedcom`,
    payload,
    callbacks,
  );

export const importLineageGedcomRequest = (
  projectId: string,
  payload: ImportGedcomInput,
) =>
  contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/lineages/import-gedcom',
    {
      params: { projectId },
      body: payload,
      timeoutMs: 60_000,
    },
  );

export const replaceLineageGedcomRequest = (
  projectId: string,
  lineageId: string,
  payload: ImportGedcomInput,
) =>
  contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/lineages/{lineageId}/import-gedcom',
    {
      params: { projectId, lineageId },
      body: payload,
      timeoutMs: 60_000,
    },
  );

export async function exportLineageGedcomRequest(
  projectId: string,
  lineageId: string,
  fallbackFileName: string,
): Promise<{ blob: Blob; fileName: string }> {
  const response = await fetch(
    `/api/v1/projects/${projectId}/lineages/${lineageId}/gedcom`,
    {
      method: 'GET',
      credentials: 'include',
      signal: AbortSignal.timeout(30_000),
    },
  );

  if (!response.ok) {
    let message = `导出失败（HTTP ${response.status}）`;
    let code = 'INTERNAL';
    try {
      const payload = (await response.json()) as {
        ok?: boolean;
        code?: string;
        message?: string;
      };
      if (payload?.message) message = payload.message;
      if (payload?.code) code = payload.code;
    } catch {
      // 忽略非 JSON 错误体
    }
    throw new ApiError(message, code, response.status);
  }

  const disposition = response.headers.get('content-disposition') ?? '';
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  let fileName = fallbackFileName;
  if (utf8Match?.[1]) {
    try {
      fileName = decodeURIComponent(utf8Match[1]);
    } catch {
      fileName = fallbackFileName;
    }
  }

  const blob = await response.blob();
  return { blob, fileName };
}


// ---- Excel / CSV 批量导入 (ADR-0243) ----

export async function downloadExcelImportTemplateRequest(
  projectId: string,
): Promise<{ blob: Blob; fileName: string }> {
  const response = await fetch(
    `/api/v1/projects/${projectId}/lineages/import-excel/template`,
    {
      method: 'GET',
      credentials: 'include',
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!response.ok) {
    throw new ApiError(
      `模板下载失败（HTTP ${response.status}）`,
      'INTERNAL',
      response.status,
    );
  }
  const disposition = response.headers.get('content-disposition') ?? '';
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  let fileName = '天天族谱-人员批量导入模板.xlsx';
  if (utf8Match?.[1]) {
    try {
      fileName = decodeURIComponent(utf8Match[1]);
    } catch {
      // fallback
    }
  }
  const blob = await response.blob();
  return { blob, fileName };
}

export const previewExcelLineageRequest = (
  projectId: string,
  payload: PreviewExcelLineageInput,
): Promise<PreviewExcelLineagePayload> =>
  contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/lineages/import-excel/preview',
    {
      params: { projectId },
      body: payload,
      timeoutMs: 30_000,
    },
  );

export const commitExcelLineageRequest = (
  projectId: string,
  payload: CommitExcelLineageInput,
): Promise<ImportGedcomPayload> =>
  contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/lineages/import-excel/commit',
    {
      params: { projectId },
      body: payload,
      timeoutMs: 60_000,
    },
  );

// ---- 人物图片资产挂载 ----

export const fetchPersonMediaLinks = (projectId: string, personId: string) =>
  contractRequest(
    'GET',
    '/api/v1/projects/{projectId}/persons/{personId}/media',
    {
      params: { projectId, personId },
    },
  );

export const fetchTargetMediaLinks = (
  projectId: string,
  targetType: 'person' | 'person_event' | 'person_relation',
  targetId: string,
) =>
  contractRequest('GET', '/api/v1/projects/{projectId}/media-links', {
    params: { projectId },
    query: { targetType, targetId },
  });

export const createMediaLinkRequest = (
  projectId: string,
  payload: CreateMediaLinkInput,
) =>
  contractRequest('POST', '/api/v1/projects/{projectId}/media-links', {
    params: { projectId },
    body: payload,
  });

export const deleteMediaLinkRequest = (projectId: string, linkId: string) =>
  contractRequest(
    'DELETE',
    '/api/v1/projects/{projectId}/media-links/{linkId}',
    {
      params: { projectId, linkId },
    },
  );
