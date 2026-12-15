import {
  createMediaLinkRequest,
  deleteMediaLinkRequest,
  fetchPersonMediaLinks,
  projectMediaUrl,
  uploadProjectMediaRequest,
  type CreateMediaLinkInput,
  type DerivedPersonAvatarDto,
  type MediaLinkDto,
  type PersonMediaLinkItem,
  type ProjectMediaUploadPayload,
} from '../api';

export interface PersonMediaTransportPort {
  fetchPersonMediaLinks: (
    projectId: string,
    personId: string,
  ) => Promise<{ items: PersonMediaLinkItem[] }>;
  uploadMedia: (
    projectId: string,
    blob: Blob,
    contentType?: string,
  ) => Promise<ProjectMediaUploadPayload>;
  createMediaLink: (
    projectId: string,
    payload: CreateMediaLinkInput,
  ) => Promise<{ link: MediaLinkDto; avatar?: DerivedPersonAvatarDto }>;
  deleteMediaLink: (
    projectId: string,
    linkId: string,
  ) => Promise<{ avatar?: DerivedPersonAvatarDto }>;
}

export const httpPersonMediaTransport: PersonMediaTransportPort = {
  fetchPersonMediaLinks,
  uploadMedia: uploadProjectMediaRequest,
  createMediaLink: createMediaLinkRequest,
  deleteMediaLink: deleteMediaLinkRequest,
};

function fileNameFromObjectKey(objectKey: string): string {
  return objectKey.split('/').pop() ?? objectKey;
}

export function resolvePersonMediaUrl(
  projectId: string | null | undefined,
  key: string,
): string | undefined {
  return projectId ? projectMediaUrl(projectId, key) : undefined;
}

/**
 * 上传相册图片并建立 gallery 关联（无状态请求流，由 LineageSession 负责时序守卫与状态落盘）。
 */
export async function uploadPersonGalleryImage(
  transport: PersonMediaTransportPort,
  projectId: string,
  personId: string,
  currentMediaItems: readonly PersonMediaLinkItem[],
  file: File,
): Promise<{
  entry: PersonMediaLinkItem;
  nextMediaItems: PersonMediaLinkItem[];
}> {
  const uploaded = await transport.uploadMedia(
    projectId,
    file,
    file.type || 'image/jpeg',
  );
  if (!uploaded.asset) {
    throw new Error('图片资产登记失败');
  }
  const { link } = await transport.createMediaLink(projectId, {
    assetId: uploaded.asset.id,
    targetType: 'person',
    targetId: personId,
    role: 'gallery',
  });
  const entry: PersonMediaLinkItem = { link, asset: uploaded.asset };
  return {
    entry,
    nextMediaItems: [...currentMediaItems, entry],
  };
}

/**
 * 上传裁切头像并建立 avatar 关联，返回派生头像摘要与更新后的媒体列表。
 */
export async function uploadAndSetPersonAvatar(
  transport: PersonMediaTransportPort,
  projectId: string,
  personId: string,
  currentMediaItems: readonly PersonMediaLinkItem[],
  blob: Blob,
  contentType: string,
): Promise<{
  derivedAvatar: DerivedPersonAvatarDto;
  nextMediaItems: PersonMediaLinkItem[];
}> {
  const uploaded = await transport.uploadMedia(projectId, blob, contentType);
  if (!uploaded.asset) {
    throw new Error('图片资产登记失败');
  }
  const { link, avatar } = await transport.createMediaLink(projectId, {
    assetId: uploaded.asset.id,
    targetType: 'person',
    targetId: personId,
    role: 'avatar',
  });
  const entry: PersonMediaLinkItem = { link, asset: uploaded.asset };
  const derivedAvatar: DerivedPersonAvatarDto = avatar ?? {
    avatarKey: fileNameFromObjectKey(uploaded.asset.objectKey || uploaded.key),
    avatarAssetId: uploaded.asset.id,
  };
  const nextMediaItems = [
    ...currentMediaItems.filter((item) => item.link.role !== 'avatar'),
    entry,
  ];
  return { derivedAvatar, nextMediaItems };
}

/**
 * 将相册既有图片设为头像。
 */
export async function setPersonGalleryItemAsAvatar(
  transport: PersonMediaTransportPort,
  projectId: string,
  personId: string,
  currentMediaItems: readonly PersonMediaLinkItem[],
  item: PersonMediaLinkItem,
): Promise<{
  derivedAvatar: DerivedPersonAvatarDto;
  nextMediaItems: PersonMediaLinkItem[];
}> {
  const { link, avatar } = await transport.createMediaLink(projectId, {
    assetId: item.asset.id,
    targetType: 'person',
    targetId: personId,
    role: 'avatar',
  });
  const entry: PersonMediaLinkItem = { link, asset: item.asset };
  const derivedAvatar: DerivedPersonAvatarDto = avatar ?? {
    avatarKey: fileNameFromObjectKey(item.asset.objectKey),
    avatarAssetId: item.asset.id,
  };
  const nextMediaItems = [
    ...currentMediaItems.filter((existing) => existing.link.role !== 'avatar'),
    entry,
  ];
  return { derivedAvatar, nextMediaItems };
}

/**
 * 删除人物的单个媒体关联，若涉及头像则返回新的派生头像摘要。
 */
export async function deletePersonMediaLink(
  transport: PersonMediaTransportPort,
  projectId: string,
  currentMediaItems: readonly PersonMediaLinkItem[],
  linkId: string,
): Promise<{
  nextMediaItems: PersonMediaLinkItem[];
  derivedAvatar: DerivedPersonAvatarDto | null;
}> {
  const targetItem = currentMediaItems.find((item) => item.link.id === linkId);
  const res = await transport.deleteMediaLink(projectId, linkId);
  const nextMediaItems = currentMediaItems.filter(
    (item) => item.link.id !== linkId,
  );
  const removedAvatar =
    res.avatar !== undefined || targetItem?.link.role === 'avatar';
  if (removedAvatar) {
    return {
      nextMediaItems,
      derivedAvatar: res.avatar ?? {
        avatarKey: null,
        avatarAssetId: null,
      },
    };
  }
  return { nextMediaItems, derivedAvatar: null };
}

/**
 * 移除人物当前生效的全部 avatar 关联。
 */
export async function removePersonActiveAvatar(
  transport: PersonMediaTransportPort,
  projectId: string,
  personId: string,
  currentMediaItems: readonly PersonMediaLinkItem[],
): Promise<{
  derivedAvatar: DerivedPersonAvatarDto;
  nextMediaItems: PersonMediaLinkItem[];
}> {
  const avatarLinks = currentMediaItems.filter(
    (item) => item.link.role === 'avatar',
  );
  const resolvedLinks =
    avatarLinks.length > 0
      ? avatarLinks
      : (await transport.fetchPersonMediaLinks(projectId, personId)).items.filter(
          (item) => item.link.role === 'avatar',
        );
  let latestAvatar: DerivedPersonAvatarDto = {
    avatarKey: null,
    avatarAssetId: null,
  };
  for (const item of resolvedLinks) {
    const res = await transport.deleteMediaLink(projectId, item.link.id);
    if (res.avatar) {
      latestAvatar = res.avatar;
    }
  }
  const removedIds = new Set(resolvedLinks.map((item) => item.link.id));
  const nextMediaItems =
    removedIds.size > 0
      ? currentMediaItems.filter((item) => !removedIds.has(item.link.id))
      : [...currentMediaItems];
  return { derivedAvatar: latestAvatar, nextMediaItems };
}
