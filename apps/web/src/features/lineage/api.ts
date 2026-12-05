import type {
  CreateFolderInput,
  CreateLineageInput,
  CreateMediaLinkInput,
  CreatePersonAddressInput,
  CreatePersonAttributeInput,
  CreatePersonInput,
  CreateRelativeInput,
  FolderDto,
  FolderKind,
  ImportGedcomInput,
  ImportGedcomPayload,
  LineageDto,
  MediaAssetDto,
  MediaLinkDto,
  PersonAddressDto,
  PersonAttributeDto,
  PersonDto as SharedPersonDto,
  PersonEventDto as SharedPersonEventDto,
  PersonNameDto,
  ProjectionDto,
  RelationDto,
  UpdateFolderInput,
  UpdateLineageInput,
  UpdatePersonAddressInput,
  UpdatePersonAggregateInput,
  UpdatePersonAttributeInput,
} from '@yunpu/shared';
import type { GenealogyDate } from '../date-input/date.types';
import { ApiError, apiRequest, apiUpload } from '../../lib/api';
import type { PersonBirthInfo, PersonDeathInfo } from './types';

export type {
  CreateMediaLinkInput,
  CreatePersonAddressInput,
  CreatePersonAttributeInput,
  FolderDto,
  FolderKind,
  ImportGedcomInput,
  ImportGedcomPayload,
  LineageDto,
  MediaAssetDto,
  MediaLinkDto,
  PersonAddressDto,
  PersonAttributeDto,
  PersonNameDto,
  ProjectionDto,
  UpdatePersonAddressInput,
  UpdatePersonAttributeInput,
};

export interface LineageDirectoryPayload {
  folders: FolderDto[];
  lineages: LineageDto[];
}

export type PersonEventDto = Omit<SharedPersonEventDto, 'structuredDate'> & {
  structuredDate: GenealogyDate | null;
};

export type PersonDto = Omit<
  SharedPersonDto,
  'birthInfo' | 'deathInfo' | 'events'
> & {
  birthInfo: PersonBirthInfo | null;
  deathInfo: PersonDeathInfo | null;
  events?: PersonEventDto[];
};

export interface LineageGraphPayload {
  lineage: LineageDto;
  persons: PersonDto[];
  relations: RelationDto[];
  projections: ProjectionDto[];
}

export interface PersonPagePayload {
  persons: PersonDto[];
  nextCursor: string | null;
}

export interface SubgraphPayload {
  rootPersonId: string;
  persons: PersonDto[];
  relations: RelationDto[];
  hasMoreAncestors: boolean;
  hasMoreDescendants: boolean;
}

export interface SubgraphQueryOptions {
  rootPersonId: string;
  upDepth?: number;
  downDepth?: number;
  limit?: number;
}

export interface PersonAggregatePayload {
  person: PersonDto;
  relations: RelationDto[];
  projection: ProjectionDto | null;
}

export interface CreateRelativePayload {
  person: PersonDto;
  companionPerson: PersonDto | null;
  relations: RelationDto[];
  anchorEvents: PersonEventDto[];
}

export interface ProjectMediaUploadPayload {
  key: string;
  url: string;
  asset?: MediaAssetDto;
}

export interface PersonMediaLinkItem {
  link: MediaLinkDto;
  asset: MediaAssetDto;
}

export function projectMediaUrl(projectId: string, avatarKey: string): string {
  return `/api/v1/projects/${projectId}/media/${encodeURIComponent(avatarKey)}`;
}

// ---- 平铺分组 & 谱系图 ----

export const fetchLineageDirectory = (projectId: string) =>
  apiRequest<LineageDirectoryPayload>(`/api/v1/projects/${projectId}/lineages`);

export const createFolderRequest = (
  projectId: string,
  payload: CreateFolderInput,
) =>
  apiRequest<{ folder: FolderDto }>(`/api/v1/projects/${projectId}/folders`, {
    method: 'POST',
    body: payload,
  });

export const updateFolderRequest = (
  projectId: string,
  folderId: string,
  payload: UpdateFolderInput,
) =>
  apiRequest<{ folder: FolderDto }>(
    `/api/v1/projects/${projectId}/folders/${folderId}`,
    { method: 'PATCH', body: payload },
  );

export const deleteFolderRequest = (projectId: string, folderId: string) =>
  apiRequest<{ deleted: boolean }>(
    `/api/v1/projects/${projectId}/folders/${folderId}`,
    { method: 'DELETE' },
  );

export const createLineageRequest = (
  projectId: string,
  payload: CreateLineageInput,
) =>
  apiRequest<{ lineage: LineageDto; progenitorPerson: PersonDto | null }>(
    `/api/v1/projects/${projectId}/lineages`,
    { method: 'POST', body: payload },
  );

export const updateLineageRequest = (
  projectId: string,
  lineageId: string,
  payload: UpdateLineageInput,
) =>
  apiRequest<{ lineage: LineageDto }>(
    `/api/v1/projects/${projectId}/lineages/${lineageId}`,
    { method: 'PATCH', body: payload },
  );

export const deleteLineageRequest = (projectId: string, lineageId: string) =>
  apiRequest<{ deleted: boolean }>(
    `/api/v1/projects/${projectId}/lineages/${lineageId}`,
    { method: 'DELETE' },
  );

export const fetchLineageGraph = (projectId: string, lineageId: string) =>
  apiRequest<LineageGraphPayload>(
    `/api/v1/projects/${projectId}/lineages/${lineageId}/graph`,
  );

export const fetchPersonDetail = (projectId: string, personId: string) =>
  apiRequest<{ person: PersonDto }>(
    `/api/v1/projects/${projectId}/persons/${personId}`,
  );

export const fetchLineagePersonsPage = (
  projectId: string,
  options: { lineageId?: string; cursor?: string; limit?: number } = {},
) => {
  const search = new URLSearchParams();
  if (options.lineageId) search.set('lineageId', options.lineageId);
  if (options.cursor) search.set('cursor', options.cursor);
  if (options.limit !== undefined) search.set('limit', String(options.limit));
  const qs = search.toString();
  return apiRequest<PersonPagePayload>(
    `/api/v1/projects/${projectId}/persons${qs ? `?${qs}` : ''}`,
  );
};

export const fetchSubgraph = (
  projectId: string,
  options: SubgraphQueryOptions,
) => {
  const search = new URLSearchParams({
    rootPersonId: options.rootPersonId,
  });
  if (options.upDepth !== undefined) {
    search.set('upDepth', String(options.upDepth));
  }
  if (options.downDepth !== undefined) {
    search.set('downDepth', String(options.downDepth));
  }
  if (options.limit !== undefined) {
    search.set('limit', String(options.limit));
  }
  return apiRequest<SubgraphPayload>(
    `/api/v1/projects/${projectId}/subgraph?${search.toString()}`,
  );
};

// ---- 人物（聚合与创建/删除） ----

export const createPersonRequest = (
  projectId: string,
  payload: CreatePersonInput,
) =>
  apiRequest<{ person: PersonDto }>(`/api/v1/projects/${projectId}/persons`, {
    method: 'POST',
    body: payload,
  });

export const updatePersonAggregateRequest = (
  projectId: string,
  personId: string,
  payload: UpdatePersonAggregateInput,
) =>
  apiRequest<PersonAggregatePayload>(
    `/api/v1/projects/${projectId}/persons/${personId}/aggregate`,
    { method: 'PUT', body: payload },
  );

export const createRelativeRequest = (
  projectId: string,
  payload: CreateRelativeInput,
) =>
  apiRequest<CreateRelativePayload>(
    `/api/v1/projects/${projectId}/relatives`,
    { method: 'POST', body: payload },
  );

export const deletePersonRequest = (projectId: string, personId: string) =>
  apiRequest<unknown>(`/api/v1/projects/${projectId}/persons/${personId}`, {
    method: 'DELETE',
  });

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

// ---- 谱系 GEDCOM 7.0 导出与导入 ----

export const importLineageGedcomRequest = (
  projectId: string,
  payload: ImportGedcomInput,
) =>
  apiRequest<ImportGedcomPayload>(
    `/api/v1/projects/${projectId}/lineages/import-gedcom`,
    {
      method: 'POST',
      body: payload,
      timeoutMs: 60_000,
    },
  );

export const replaceLineageGedcomRequest = (
  projectId: string,
  lineageId: string,
  payload: ImportGedcomInput,
) =>
  apiRequest<ImportGedcomPayload>(
    `/api/v1/projects/${projectId}/lineages/${lineageId}/import-gedcom`,
    {
      method: 'POST',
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

// ---- 人物扩展属性、地址与图片资产挂载 ----

export const createPersonAttributeRequest = (
  projectId: string,
  personId: string,
  payload: CreatePersonAttributeInput,
) =>
  apiRequest<{ attribute: PersonAttributeDto }>(
    `/api/v1/projects/${projectId}/persons/${personId}/attributes`,
    { method: 'POST', body: payload },
  );

export const updatePersonAttributeRequest = (
  projectId: string,
  personId: string,
  attributeId: string,
  payload: UpdatePersonAttributeInput,
) =>
  apiRequest<{ attribute: PersonAttributeDto }>(
    `/api/v1/projects/${projectId}/persons/${personId}/attributes/${attributeId}`,
    { method: 'PATCH', body: payload },
  );

export const deletePersonAttributeRequest = (
  projectId: string,
  personId: string,
  attributeId: string,
) =>
  apiRequest<unknown>(
    `/api/v1/projects/${projectId}/persons/${personId}/attributes/${attributeId}`,
    { method: 'DELETE' },
  );

export const revealPersonAttributeRequest = (
  projectId: string,
  personId: string,
  attributeId: string,
) =>
  apiRequest<{ id: string; kind: PersonAttributeDto['kind']; value: string }>(
    `/api/v1/projects/${projectId}/persons/${personId}/attributes/${attributeId}/reveal`,
    { method: 'POST' },
  );

export const createPersonAddressRequest = (
  projectId: string,
  personId: string,
  payload: CreatePersonAddressInput,
) =>
  apiRequest<{ address: PersonAddressDto }>(
    `/api/v1/projects/${projectId}/persons/${personId}/addresses`,
    { method: 'POST', body: payload },
  );

export const updatePersonAddressRequest = (
  projectId: string,
  personId: string,
  addressId: string,
  payload: UpdatePersonAddressInput,
) =>
  apiRequest<{ address: PersonAddressDto }>(
    `/api/v1/projects/${projectId}/persons/${personId}/addresses/${addressId}`,
    { method: 'PATCH', body: payload },
  );

export const deletePersonAddressRequest = (
  projectId: string,
  personId: string,
  addressId: string,
) =>
  apiRequest<unknown>(
    `/api/v1/projects/${projectId}/persons/${personId}/addresses/${addressId}`,
    { method: 'DELETE' },
  );

export const fetchPersonMediaLinks = (projectId: string, personId: string) =>
  apiRequest<{ items: PersonMediaLinkItem[] }>(
    `/api/v1/projects/${projectId}/persons/${personId}/media`,
  );

export const createMediaLinkRequest = (
  projectId: string,
  payload: CreateMediaLinkInput,
) =>
  apiRequest<{ link: MediaLinkDto }>(
    `/api/v1/projects/${projectId}/media-links`,
    { method: 'POST', body: payload },
  );

export const deleteMediaLinkRequest = (projectId: string, linkId: string) =>
  apiRequest<unknown>(`/api/v1/projects/${projectId}/media-links/${linkId}`, {
    method: 'DELETE',
  });
