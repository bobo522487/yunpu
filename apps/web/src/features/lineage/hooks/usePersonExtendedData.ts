import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createMediaLinkRequest,
  createPersonAddressRequest,
  createPersonAttributeRequest,
  deleteMediaLinkRequest,
  deletePersonAddressRequest,
  deletePersonAttributeRequest,
  fetchPersonDetail,
  fetchPersonMediaLinks,
  projectMediaUrl,
  revealPersonAttributeRequest,
  updatePersonAddressRequest,
  updatePersonAttributeRequest,
  uploadProjectMediaRequest,
  type CreatePersonAddressInput,
  type CreatePersonAttributeInput,
  type PersonAddressDto,
  type PersonAttributeDto,
  type PersonMediaLinkItem,
  type UpdatePersonAddressInput,
  type UpdatePersonAttributeInput,
} from '../api';

export const PII_REVEAL_TTL_SECONDS = 30;

interface RevealedEntry {
  value: string;
  expiresAt: number;
}

export function usePersonExtendedData(
  projectId: string | undefined,
  personId: string | null,
) {
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [attributes, setAttributes] = useState<PersonAttributeDto[]>([]);
  const [addresses, setAddresses] = useState<PersonAddressDto[]>([]);
  const [mediaItems, setMediaItems] = useState<PersonMediaLinkItem[]>([]);
  const [revealed, setRevealed] = useState<Record<string, RevealedEntry>>({});
  const [revealingId, setRevealingId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  const clearRevealed = useCallback(() => {
    for (const timer of timersRef.current.values()) {
      clearTimeout(timer);
    }
    timersRef.current.clear();
    setRevealed({});
  }, []);

  // 切换人物时立即清空内存明文并拉取新人物的扩展档案与图集
  useEffect(() => {
    clearRevealed();
    setErrorMessage(null);

    if (!projectId || !personId) {
      setAttributes([]);
      setAddresses([]);
      setMediaItems([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    Promise.all([
      fetchPersonDetail(projectId, personId),
      fetchPersonMediaLinks(projectId, personId),
    ])
      .then(([detail, media]) => {
        if (cancelled) return;
        setAttributes(detail.person.attributes ?? []);
        setAddresses(detail.person.addresses ?? []);
        setMediaItems(media.items ?? []);
      })
      .catch(() => {
        if (cancelled) return;
        setAttributes([]);
        setAddresses([]);
        setMediaItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, personId, clearRevealed]);

  // 有已解密条目时，每秒刷新一次倒计时
  const hasRevealed = Object.keys(revealed).length > 0;
  useEffect(() => {
    if (!hasRevealed) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasRevealed]);

  // 卸载时清理全部定时器和内存明文
  useEffect(() => clearRevealed, [clearRevealed]);

  const hideRevealed = useCallback((attributeId: string) => {
    const existing = timersRef.current.get(attributeId);
    if (existing) {
      clearTimeout(existing);
      timersRef.current.delete(attributeId);
    }
    setRevealed((prev) => {
      if (!(attributeId in prev)) return prev;
      const next = { ...prev };
      delete next[attributeId];
      return next;
    });
  }, []);

  const toggleRevealAttribute = useCallback(
    async (attributeId: string) => {
      if (!projectId || !personId) return;
      if (revealed[attributeId]) {
        hideRevealed(attributeId);
        return;
      }
      setRevealingId(attributeId);
      setErrorMessage(null);
      try {
        const res = await revealPersonAttributeRequest(
          projectId,
          personId,
          attributeId,
        );
        const expiresAt = Date.now() + PII_REVEAL_TTL_SECONDS * 1000;
        const prevTimer = timersRef.current.get(attributeId);
        if (prevTimer) clearTimeout(prevTimer);
        const timer = setTimeout(() => {
          hideRevealed(attributeId);
        }, PII_REVEAL_TTL_SECONDS * 1000);
        timersRef.current.set(attributeId, timer);
        setRevealed((prev) => ({
          ...prev,
          [attributeId]: { value: res.value, expiresAt },
        }));
        setNowMs(Date.now());
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : '无权查看明文或解密失败',
        );
      } finally {
        setRevealingId(null);
      }
    },
    [projectId, personId, revealed, hideRevealed],
  );

  const createAttribute = useCallback(
    async (payload: CreatePersonAttributeInput) => {
      if (!projectId || !personId) return null;
      setErrorMessage(null);
      try {
        const { attribute } = await createPersonAttributeRequest(
          projectId,
          personId,
          payload,
        );
        setAttributes((prev) => [...prev, attribute]);
        return attribute;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '保存属性失败');
        throw err;
      }
    },
    [projectId, personId],
  );

  const updateAttribute = useCallback(
    async (attributeId: string, payload: UpdatePersonAttributeInput) => {
      if (!projectId || !personId) return null;
      setErrorMessage(null);
      try {
        const { attribute } = await updatePersonAttributeRequest(
          projectId,
          personId,
          attributeId,
          payload,
        );
        setAttributes((prev) =>
          prev.map((item) => (item.id === attributeId ? attribute : item)),
        );
        hideRevealed(attributeId);
        return attribute;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '更新属性失败');
        throw err;
      }
    },
    [projectId, personId, hideRevealed],
  );

  const deleteAttribute = useCallback(
    async (attributeId: string) => {
      if (!projectId || !personId) return;
      setErrorMessage(null);
      try {
        await deletePersonAttributeRequest(projectId, personId, attributeId);
        hideRevealed(attributeId);
        setAttributes((prev) => prev.filter((item) => item.id !== attributeId));
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '删除属性失败');
        throw err;
      }
    },
    [projectId, personId, hideRevealed],
  );

  const createAddress = useCallback(
    async (payload: CreatePersonAddressInput) => {
      if (!projectId || !personId) return null;
      setErrorMessage(null);
      try {
        const { address } = await createPersonAddressRequest(
          projectId,
          personId,
          payload,
        );
        setAddresses((prev) =>
          address.isPrimary
            ? [
                ...prev.map((a) =>
                  a.kind === address.kind ? { ...a, isPrimary: false } : a,
                ),
                address,
              ]
            : [...prev, address],
        );
        return address;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '保存地址失败');
        throw err;
      }
    },
    [projectId, personId],
  );

  const updateAddress = useCallback(
    async (addressId: string, payload: UpdatePersonAddressInput) => {
      if (!projectId || !personId) return null;
      setErrorMessage(null);
      try {
        const { address } = await updatePersonAddressRequest(
          projectId,
          personId,
          addressId,
          payload,
        );
        setAddresses((prev) =>
          prev.map((item) => {
            if (item.id === addressId) return address;
            if (address.isPrimary && item.kind === address.kind) {
              return { ...item, isPrimary: false };
            }
            return item;
          }),
        );
        return address;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '更新地址失败');
        throw err;
      }
    },
    [projectId, personId],
  );

  const deleteAddress = useCallback(
    async (addressId: string) => {
      if (!projectId || !personId) return;
      setErrorMessage(null);
      try {
        await deletePersonAddressRequest(projectId, personId, addressId);
        setAddresses((prev) => prev.filter((item) => item.id !== addressId));
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '删除地址失败');
        throw err;
      }
    },
    [projectId, personId],
  );

  const uploadGalleryImage = useCallback(
    async (file: File) => {
      if (!projectId || !personId) return null;
      setErrorMessage(null);
      try {
        const uploaded = await uploadProjectMediaRequest(
          projectId,
          file,
          file.type || 'image/jpeg',
        );
        if (!uploaded.asset) {
          throw new Error('图片资产登记失败');
        }
        const { link } = await createMediaLinkRequest(projectId, {
          assetId: uploaded.asset.id,
          targetType: 'person',
          targetId: personId,
          role: 'gallery',
        });
        const entry: PersonMediaLinkItem = { link, asset: uploaded.asset };
        setMediaItems((prev) => [...prev, entry]);
        return entry;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '上传图片失败');
        throw err;
      }
    },
    [projectId, personId],
  );

  const setGalleryItemAsAvatar = useCallback(
    async (item: PersonMediaLinkItem) => {
      if (!projectId || !personId) return null;
      setErrorMessage(null);
      try {
        await createMediaLinkRequest(projectId, {
          assetId: item.asset.id,
          targetType: 'person',
          targetId: personId,
          role: 'avatar',
        });
        const fileName =
          item.asset.objectKey.split('/').pop() ?? item.asset.objectKey;
        return {
          avatarKey: fileName,
          avatarUrl: projectMediaUrl(projectId, fileName),
        };
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '设置肖像失败');
        throw err;
      }
    },
    [projectId, personId],
  );

  const deleteMediaLink = useCallback(
    async (linkId: string) => {
      if (!projectId) return;
      setErrorMessage(null);
      try {
        await deleteMediaLinkRequest(projectId, linkId);
        setMediaItems((prev) => prev.filter((item) => item.link.id !== linkId));
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '解除关联失败');
        throw err;
      }
    },
    [projectId],
  );

  return {
    loading,
    errorMessage,
    clearError: () => setErrorMessage(null),
    attributes,
    addresses,
    mediaItems,
    revealed,
    revealingId,
    nowMs,
    clearRevealed,
    toggleRevealAttribute,
    createAttribute,
    updateAttribute,
    deleteAttribute,
    createAddress,
    updateAddress,
    deleteAddress,
    uploadGalleryImage,
    setGalleryItemAsAvatar,
    deleteMediaLink,
  };
}
