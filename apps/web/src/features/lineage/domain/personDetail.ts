import { errorMessage } from '../../../lib/api';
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
  type CreateMediaLinkInput,
  type CreatePersonAddressInput,
  type CreatePersonAttributeInput,
  type DerivedPersonAvatarDto,
  type MediaLinkDto,
  type PersonAddressDto,
  type PersonAttributeDto,
  type PersonDto,
  type PersonMediaLinkItem,
  type ProjectMediaUploadPayload,
  type UpdatePersonAddressInput,
  type UpdatePersonAttributeInput,
} from '../api';

export const PII_REVEAL_TTL_SECONDS = 30;

export type PersonDetailLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface RevealedAttributeEntry {
  value: string;
  expiresAt: number;
}

export interface PersonDetailTransportPort {
  fetchPersonDetail: (
    projectId: string,
    personId: string,
  ) => Promise<{ person: PersonDto }>;
  fetchPersonMediaLinks: (
    projectId: string,
    personId: string,
  ) => Promise<{ items: PersonMediaLinkItem[] }>;
  createAttribute: (
    projectId: string,
    personId: string,
    payload: CreatePersonAttributeInput,
  ) => Promise<{ attribute: PersonAttributeDto }>;
  updateAttribute: (
    projectId: string,
    personId: string,
    attributeId: string,
    payload: UpdatePersonAttributeInput,
  ) => Promise<{ attribute: PersonAttributeDto }>;
  deleteAttribute: (
    projectId: string,
    personId: string,
    attributeId: string,
  ) => Promise<unknown>;
  revealAttribute: (
    projectId: string,
    personId: string,
    attributeId: string,
  ) => Promise<{ id: string; kind: PersonAttributeDto['kind']; value: string }>;
  createAddress: (
    projectId: string,
    personId: string,
    payload: CreatePersonAddressInput,
  ) => Promise<{ address: PersonAddressDto }>;
  updateAddress: (
    projectId: string,
    personId: string,
    addressId: string,
    payload: UpdatePersonAddressInput,
  ) => Promise<{ address: PersonAddressDto }>;
  deleteAddress: (
    projectId: string,
    personId: string,
    addressId: string,
  ) => Promise<unknown>;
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

export const httpPersonDetailTransport: PersonDetailTransportPort = {
  fetchPersonDetail,
  fetchPersonMediaLinks,
  createAttribute: createPersonAttributeRequest,
  updateAttribute: updatePersonAttributeRequest,
  deleteAttribute: deletePersonAttributeRequest,
  revealAttribute: revealPersonAttributeRequest,
  createAddress: createPersonAddressRequest,
  updateAddress: updatePersonAddressRequest,
  deleteAddress: deletePersonAddressRequest,
  uploadMedia: uploadProjectMediaRequest,
  createMediaLink: createMediaLinkRequest,
  deleteMediaLink: deleteMediaLinkRequest,
};

export interface PersonDetailSnapshot {
  projectId: string | null;
  personId: string | null;
  person: PersonDto | null;
  isDetailHydrated: boolean;
  detailStatus: PersonDetailLoadStatus;
  detailError: string | null;
  mediaStatus: PersonDetailLoadStatus;
  mediaError: string | null;
  actionError: string | null;
  attributes: PersonAttributeDto[];
  addresses: PersonAddressDto[];
  mediaItems: PersonMediaLinkItem[];
  revealed: Record<string, RevealedAttributeEntry>;
  revealingId: string | null;
  nowMs: number;
}

export interface PersonDetailCollaborators {
  onPersonSynced?: (person: PersonDto) => void;
  onAvatarChanged?: (personId: string, avatar: DerivedPersonAvatarDto) => void;
}

export interface CreatePersonDetailOptions extends PersonDetailCollaborators {
  transport?: PersonDetailTransportPort;
  now?: () => number;
}

export type PersonDetailSession = ReturnType<typeof createPersonDetailSession>;

export const EMPTY_PERSON_DETAIL_SNAPSHOT: PersonDetailSnapshot = {
  projectId: null,
  personId: null,
  person: null,
  isDetailHydrated: false,
  detailStatus: 'idle',
  detailError: null,
  mediaStatus: 'idle',
  mediaError: null,
  actionError: null,
  attributes: [],
  addresses: [],
  mediaItems: [],
  revealed: {},
  revealingId: null,
  nowMs: 0,
};

function normalizeId(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function fileNameFromObjectKey(objectKey: string): string {
  return objectKey.split('/').pop() ?? objectKey;
}

/**
 * Deep external-store module owning the focused person's full archive, gallery media,
 * layered loading/error states, portrait sync, and 30s PII reveal lifecycle.
 */
export function createPersonDetailSession(
  options: CreatePersonDetailOptions = {},
) {
  const transport = options.transport ?? httpPersonDetailTransport;
  const now = options.now ?? (() => Date.now());
  let collaborators: PersonDetailCollaborators = {
    onPersonSynced: options.onPersonSynced,
    onAvatarChanged: options.onAvatarChanged,
  };

  let disposed = false;
  let contextSeq = 0;
  let detailSeq = 0;
  let mediaSeq = 0;
  let revealEpoch = 0;
  const revealAttrSeq = new Map<string, number>();
  const revealTimers = new Map<string, ReturnType<typeof setTimeout>>();
  let countdownInterval: ReturnType<typeof setInterval> | null = null;
  const listeners = new Set<() => void>();

  let snapshot: PersonDetailSnapshot = {
    ...EMPTY_PERSON_DETAIL_SNAPSHOT,
    nowMs: now(),
  };

  function emit(next: PersonDetailSnapshot): PersonDetailSnapshot {
    snapshot = next;
    for (const listener of listeners) {
      listener();
    }
    return snapshot;
  }

  function stopCountdownIfEmpty(nextRevealed: Record<string, RevealedAttributeEntry>) {
    if (Object.keys(nextRevealed).length === 0 && countdownInterval !== null) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
  }

  function ensureCountdownRunning() {
    if (disposed || countdownInterval !== null) return;
    countdownInterval = setInterval(() => {
      if (disposed || Object.keys(snapshot.revealed).length === 0) {
        stopCountdownIfEmpty({});
        return;
      }
      emit({ ...snapshot, nowMs: now() });
    }, 1000);
  }

  function clearAllRevealTimers(): void {
    for (const timer of revealTimers.values()) {
      clearTimeout(timer);
    }
    revealTimers.clear();
    if (countdownInterval !== null) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
  }

  function clearRevealed(): void {
    revealEpoch += 1;
    revealAttrSeq.clear();
    clearAllRevealTimers();
    if (Object.keys(snapshot.revealed).length > 0 || snapshot.revealingId !== null) {
      emit({
        ...snapshot,
        revealed: {},
        revealingId: null,
      });
    }
  }

  function hideRevealed(attributeId: string): void {
    revealAttrSeq.set(attributeId, (revealAttrSeq.get(attributeId) ?? 0) + 1);
    const existing = revealTimers.get(attributeId);
    if (existing !== undefined) {
      clearTimeout(existing);
      revealTimers.delete(attributeId);
    }
    if (!(attributeId in snapshot.revealed)) return;
    const nextRevealed = { ...snapshot.revealed };
    delete nextRevealed[attributeId];
    stopCountdownIfEmpty(nextRevealed);
    emit({ ...snapshot, revealed: nextRevealed });
  }

  function resetToEmpty(): void {
    contextSeq += 1;
    detailSeq += 1;
    mediaSeq += 1;
    revealEpoch += 1;
    revealAttrSeq.clear();
    clearAllRevealTimers();
    emit({
      ...EMPTY_PERSON_DETAIL_SNAPSHOT,
      nowMs: now(),
    });
  }

  async function loadDetail(
    projectId: string,
    personId: string,
    summaryFallback: PersonDto | null,
    loadOpts: { notifySync?: boolean } = {},
  ): Promise<PersonDto | null> {
    const reqContextSeq = contextSeq;
    const reqDetailSeq = ++detailSeq;
    const notifySync = loadOpts.notifySync ?? true;

    emit({
      ...snapshot,
      person: snapshot.person ?? summaryFallback,
      detailStatus: 'loading',
      detailError: null,
    });

    try {
      const { person } = await transport.fetchPersonDetail(projectId, personId);
      if (disposed || reqContextSeq !== contextSeq || reqDetailSeq !== detailSeq) {
        return null;
      }
      const nextPerson: PersonDto = {
        ...person,
        attributes: person.attributes ?? [],
        addresses: person.addresses ?? [],
      };
      emit({
        ...snapshot,
        person: nextPerson,
        isDetailHydrated: true,
        detailStatus: 'ready',
        detailError: null,
        attributes: nextPerson.attributes ?? [],
        addresses: nextPerson.addresses ?? [],
      });
      if (notifySync) {
        collaborators.onPersonSynced?.(nextPerson);
      }
      return nextPerson;
    } catch (err) {
      if (disposed || reqContextSeq !== contextSeq || reqDetailSeq !== detailSeq) {
        return null;
      }
      emit({
        ...snapshot,
        person: snapshot.person ?? summaryFallback,
        detailStatus: 'error',
        detailError: errorMessage(err),
      });
      return null;
    }
  }

  async function loadMedia(
    projectId: string,
    personId: string,
  ): Promise<PersonMediaLinkItem[] | null> {
    const reqContextSeq = contextSeq;
    const reqMediaSeq = ++mediaSeq;

    emit({
      ...snapshot,
      mediaStatus: 'loading',
      mediaError: null,
    });

    try {
      const { items } = await transport.fetchPersonMediaLinks(projectId, personId);
      if (disposed || reqContextSeq !== contextSeq || reqMediaSeq !== mediaSeq) {
        return null;
      }
      const nextItems = items ?? [];
      emit({
        ...snapshot,
        mediaStatus: 'ready',
        mediaError: null,
        mediaItems: nextItems,
      });
      return nextItems;
    } catch (err) {
      if (disposed || reqContextSeq !== contextSeq || reqMediaSeq !== mediaSeq) {
        return null;
      }
      emit({
        ...snapshot,
        mediaStatus: 'error',
        mediaError: errorMessage(err),
      });
      return null;
    }
  }

  function startNewPersonContext(
    projectId: string,
    personId: string,
    summaryPerson: PersonDto | null,
  ): void {
    contextSeq += 1;
    detailSeq += 1;
    mediaSeq += 1;
    revealEpoch += 1;
    revealAttrSeq.clear();
    clearAllRevealTimers();

    emit({
      projectId,
      personId,
      person: summaryPerson,
      isDetailHydrated: false,
      detailStatus: 'loading',
      detailError: null,
      mediaStatus: 'loading',
      mediaError: null,
      actionError: null,
      attributes: summaryPerson?.attributes ?? [],
      addresses: summaryPerson?.addresses ?? [],
      mediaItems: [],
      revealed: {},
      revealingId: null,
      nowMs: now(),
    });
  }

  function selectPerson(
    rawProjectId: string | null | undefined,
    rawPersonId: string | null | undefined,
    summaryPerson: PersonDto | null = null,
  ): void {
    if (disposed) return;
    const projectId = normalizeId(rawProjectId);
    const personId = normalizeId(rawPersonId);

    if (!projectId || !personId) {
      if (snapshot.projectId !== null || snapshot.personId !== null) {
        resetToEmpty();
      }
      return;
    }

    if (snapshot.projectId === projectId && snapshot.personId === personId) {
      if (!snapshot.isDetailHydrated && summaryPerson && summaryPerson !== snapshot.person) {
        emit({ ...snapshot, person: summaryPerson });
      }
      return;
    }

    startNewPersonContext(projectId, personId, summaryPerson);
    void loadDetail(projectId, personId, summaryPerson, { notifySync: true });
    void loadMedia(projectId, personId);
  }

  async function hydrateFromCanvas(
    rawProjectId: string | null | undefined,
    rawPersonId: string | null | undefined,
    summaryPerson: PersonDto | null,
    opts: { reloadMedia?: boolean } = {},
  ): Promise<PersonDto | null> {
    if (disposed) return null;
    const projectId = normalizeId(rawProjectId);
    const personId = normalizeId(rawPersonId);
    if (!projectId || !personId) {
      if (snapshot.projectId !== null || snapshot.personId !== null) {
        resetToEmpty();
      }
      return null;
    }

    const sameContext =
      snapshot.projectId === projectId && snapshot.personId === personId;

    if (!sameContext) {
      startNewPersonContext(projectId, personId, summaryPerson);
      const detailPromise = loadDetail(projectId, personId, summaryPerson, {
        notifySync: false,
      });
      void loadMedia(projectId, personId);
      return detailPromise;
    }

    if (!snapshot.isDetailHydrated && summaryPerson) {
      emit({ ...snapshot, person: summaryPerson });
    }
    const detailPromise = loadDetail(projectId, personId, summaryPerson, {
      notifySync: false,
    });
    if (
      opts.reloadMedia ||
      snapshot.mediaStatus === 'idle' ||
      snapshot.mediaStatus === 'error'
    ) {
      void loadMedia(projectId, personId);
    }
    return detailPromise;
  }

  function syncExternalPerson(person: PersonDto | null): void {
    if (disposed || !person || snapshot.personId !== person.id) return;
    const nextAttributes = person.attributes ?? snapshot.attributes;
    const nextAddresses = person.addresses ?? snapshot.addresses;
    const hasEvents = person.events !== undefined;
    emit({
      ...snapshot,
      person: {
        ...person,
        attributes: nextAttributes,
        addresses: nextAddresses,
      },
      attributes: nextAttributes,
      addresses: nextAddresses,
      ...(hasEvents
        ? {
            isDetailHydrated: true,
            detailStatus: 'ready' as const,
            detailError: null,
          }
        : {}),
    });
  }

  async function retryDetail(): Promise<PersonDto | null> {
    if (disposed || !snapshot.projectId || !snapshot.personId) return null;
    return loadDetail(snapshot.projectId, snapshot.personId, snapshot.person, {
      notifySync: true,
    });
  }

  async function retryMedia(): Promise<PersonMediaLinkItem[] | null> {
    if (disposed || !snapshot.projectId || !snapshot.personId) return null;
    return loadMedia(snapshot.projectId, snapshot.personId);
  }

  function commitAttributesAndAddresses(
    reqContextSeq: number,
    nextAttributes: PersonAttributeDto[],
    nextAddresses: PersonAddressDto[],
  ): void {
    if (disposed || reqContextSeq !== contextSeq) return;
    const nextPerson = snapshot.person
      ? {
          ...snapshot.person,
          attributes: nextAttributes,
          addresses: nextAddresses,
        }
      : null;
    emit({
      ...snapshot,
      person: nextPerson,
      attributes: nextAttributes,
      addresses: nextAddresses,
    });
    if (nextPerson) {
      collaborators.onPersonSynced?.(nextPerson);
    }
  }

  function applyAvatarChange(
    reqContextSeq: number,
    reqPersonId: string,
    nextMediaItems: PersonMediaLinkItem[],
    avatar: DerivedPersonAvatarDto,
  ): void {
    if (
      disposed ||
      reqContextSeq !== contextSeq ||
      snapshot.personId !== reqPersonId
    ) {
      return;
    }
    const nextPerson = snapshot.person
      ? {
          ...snapshot.person,
          avatarKey: avatar.avatarKey,
          avatarAssetId: avatar.avatarAssetId,
        }
      : null;
    emit({
      ...snapshot,
      person: nextPerson,
      mediaItems: nextMediaItems,
    });
    collaborators.onAvatarChanged?.(reqPersonId, avatar);
  }

  async function toggleRevealAttribute(attributeId: string): Promise<boolean> {
    if (disposed || !snapshot.projectId || !snapshot.personId) return false;
    if (snapshot.revealed[attributeId]) {
      hideRevealed(attributeId);
      return true;
    }

    const reqProjectId = snapshot.projectId;
    const reqPersonId = snapshot.personId;
    const reqContextSeq = contextSeq;
    const reqRevealEpoch = revealEpoch;
    const nextAttrSeq = (revealAttrSeq.get(attributeId) ?? 0) + 1;
    revealAttrSeq.set(attributeId, nextAttrSeq);

    emit({
      ...snapshot,
      revealingId: attributeId,
      actionError: null,
    });

    const isStillCurrent = (): boolean =>
      !disposed &&
      contextSeq === reqContextSeq &&
      revealEpoch === reqRevealEpoch &&
      snapshot.projectId === reqProjectId &&
      snapshot.personId === reqPersonId &&
      revealAttrSeq.get(attributeId) === nextAttrSeq;

    try {
      const res = await transport.revealAttribute(
        reqProjectId,
        reqPersonId,
        attributeId,
      );
      if (!isStillCurrent()) {
        return false;
      }
      const currentNow = now();
      const expiresAt = currentNow + PII_REVEAL_TTL_SECONDS * 1000;
      const existingTimer = revealTimers.get(attributeId);
      if (existingTimer !== undefined) {
        clearTimeout(existingTimer);
      }
      const timer = setTimeout(() => {
        if (!isStillCurrent()) return;
        hideRevealed(attributeId);
      }, PII_REVEAL_TTL_SECONDS * 1000);
      revealTimers.set(attributeId, timer);

      emit({
        ...snapshot,
        revealingId: snapshot.revealingId === attributeId ? null : snapshot.revealingId,
        nowMs: currentNow,
        revealed: {
          ...snapshot.revealed,
          [attributeId]: { value: res.value, expiresAt },
        },
      });
      ensureCountdownRunning();
      return true;
    } catch (err) {
      if (isStillCurrent()) {
        emit({
          ...snapshot,
          revealingId:
            snapshot.revealingId === attributeId ? null : snapshot.revealingId,
          actionError: errorMessage(err),
        });
      }
      return false;
    }
  }

  async function createAttribute(
    payload: CreatePersonAttributeInput,
  ): Promise<PersonAttributeDto | null> {
    if (disposed || !snapshot.projectId || !snapshot.personId) return null;
    const reqProjectId = snapshot.projectId;
    const reqPersonId = snapshot.personId;
    const reqContextSeq = contextSeq;
    emit({ ...snapshot, actionError: null });
    try {
      const { attribute } = await transport.createAttribute(
        reqProjectId,
        reqPersonId,
        payload,
      );
      if (disposed || reqContextSeq !== contextSeq) return null;
      commitAttributesAndAddresses(
        reqContextSeq,
        [...snapshot.attributes, attribute],
        snapshot.addresses,
      );
      return attribute;
    } catch (err) {
      if (!disposed && reqContextSeq === contextSeq) {
        emit({ ...snapshot, actionError: errorMessage(err) });
      }
      return null;
    }
  }

  async function updateAttribute(
    attributeId: string,
    payload: UpdatePersonAttributeInput,
  ): Promise<PersonAttributeDto | null> {
    if (disposed || !snapshot.projectId || !snapshot.personId) return null;
    const reqProjectId = snapshot.projectId;
    const reqPersonId = snapshot.personId;
    const reqContextSeq = contextSeq;
    emit({ ...snapshot, actionError: null });
    try {
      const { attribute } = await transport.updateAttribute(
        reqProjectId,
        reqPersonId,
        attributeId,
        payload,
      );
      if (disposed || reqContextSeq !== contextSeq) return null;
      hideRevealed(attributeId);
      commitAttributesAndAddresses(
        reqContextSeq,
        snapshot.attributes.map((item) =>
          item.id === attributeId ? attribute : item,
        ),
        snapshot.addresses,
      );
      return attribute;
    } catch (err) {
      if (!disposed && reqContextSeq === contextSeq) {
        emit({ ...snapshot, actionError: errorMessage(err) });
      }
      return null;
    }
  }

  async function deleteAttribute(attributeId: string): Promise<boolean> {
    if (disposed || !snapshot.projectId || !snapshot.personId) return false;
    const reqProjectId = snapshot.projectId;
    const reqPersonId = snapshot.personId;
    const reqContextSeq = contextSeq;
    emit({ ...snapshot, actionError: null });
    try {
      await transport.deleteAttribute(reqProjectId, reqPersonId, attributeId);
      if (disposed || reqContextSeq !== contextSeq) return false;
      hideRevealed(attributeId);
      commitAttributesAndAddresses(
        reqContextSeq,
        snapshot.attributes.filter((item) => item.id !== attributeId),
        snapshot.addresses,
      );
      return true;
    } catch (err) {
      if (!disposed && reqContextSeq === contextSeq) {
        emit({ ...snapshot, actionError: errorMessage(err) });
      }
      return false;
    }
  }

  async function createAddress(
    payload: CreatePersonAddressInput,
  ): Promise<PersonAddressDto | null> {
    if (disposed || !snapshot.projectId || !snapshot.personId) return null;
    const reqProjectId = snapshot.projectId;
    const reqPersonId = snapshot.personId;
    const reqContextSeq = contextSeq;
    emit({ ...snapshot, actionError: null });
    try {
      const { address } = await transport.createAddress(
        reqProjectId,
        reqPersonId,
        payload,
      );
      if (disposed || reqContextSeq !== contextSeq) return null;
      const nextAddresses = address.isPrimary
        ? [
            ...snapshot.addresses.map((a) =>
              a.kind === address.kind ? { ...a, isPrimary: false } : a,
            ),
            address,
          ]
        : [...snapshot.addresses, address];
      commitAttributesAndAddresses(
        reqContextSeq,
        snapshot.attributes,
        nextAddresses,
      );
      return address;
    } catch (err) {
      if (!disposed && reqContextSeq === contextSeq) {
        emit({ ...snapshot, actionError: errorMessage(err) });
      }
      return null;
    }
  }

  async function updateAddress(
    addressId: string,
    payload: UpdatePersonAddressInput,
  ): Promise<PersonAddressDto | null> {
    if (disposed || !snapshot.projectId || !snapshot.personId) return null;
    const reqProjectId = snapshot.projectId;
    const reqPersonId = snapshot.personId;
    const reqContextSeq = contextSeq;
    emit({ ...snapshot, actionError: null });
    try {
      const { address } = await transport.updateAddress(
        reqProjectId,
        reqPersonId,
        addressId,
        payload,
      );
      if (disposed || reqContextSeq !== contextSeq) return null;
      const nextAddresses = snapshot.addresses.map((item) => {
        if (item.id === addressId) return address;
        if (address.isPrimary && item.kind === address.kind) {
          return { ...item, isPrimary: false };
        }
        return item;
      });
      commitAttributesAndAddresses(
        reqContextSeq,
        snapshot.attributes,
        nextAddresses,
      );
      return address;
    } catch (err) {
      if (!disposed && reqContextSeq === contextSeq) {
        emit({ ...snapshot, actionError: errorMessage(err) });
      }
      return null;
    }
  }

  async function deleteAddress(addressId: string): Promise<boolean> {
    if (disposed || !snapshot.projectId || !snapshot.personId) return false;
    const reqProjectId = snapshot.projectId;
    const reqPersonId = snapshot.personId;
    const reqContextSeq = contextSeq;
    emit({ ...snapshot, actionError: null });
    try {
      await transport.deleteAddress(reqProjectId, reqPersonId, addressId);
      if (disposed || reqContextSeq !== contextSeq) return false;
      commitAttributesAndAddresses(
        reqContextSeq,
        snapshot.attributes,
        snapshot.addresses.filter((item) => item.id !== addressId),
      );
      return true;
    } catch (err) {
      if (!disposed && reqContextSeq === contextSeq) {
        emit({ ...snapshot, actionError: errorMessage(err) });
      }
      return false;
    }
  }

  async function uploadGalleryImage(
    file: File,
  ): Promise<PersonMediaLinkItem | null> {
    if (disposed || !snapshot.projectId || !snapshot.personId) return null;
    const reqProjectId = snapshot.projectId;
    const reqPersonId = snapshot.personId;
    const reqContextSeq = contextSeq;
    emit({ ...snapshot, actionError: null });
    try {
      const uploaded = await transport.uploadMedia(
        reqProjectId,
        file,
        file.type || 'image/jpeg',
      );
      if (!uploaded.asset) {
        throw new Error('图片资产登记失败');
      }
      const { link } = await transport.createMediaLink(reqProjectId, {
        assetId: uploaded.asset.id,
        targetType: 'person',
        targetId: reqPersonId,
        role: 'gallery',
      });
      if (disposed || reqContextSeq !== contextSeq) return null;
      const entry: PersonMediaLinkItem = { link, asset: uploaded.asset };
      emit({
        ...snapshot,
        mediaStatus: 'ready',
        mediaError: null,
        mediaItems: [...snapshot.mediaItems, entry],
      });
      return entry;
    } catch (err) {
      if (!disposed && reqContextSeq === contextSeq) {
        emit({ ...snapshot, actionError: errorMessage(err) });
      }
      return null;
    }
  }

  async function uploadAndSetAvatar(
    blob: Blob,
    contentType: string,
  ): Promise<DerivedPersonAvatarDto | null> {
    if (disposed || !snapshot.projectId || !snapshot.personId) return null;
    const reqProjectId = snapshot.projectId;
    const reqPersonId = snapshot.personId;
    const reqContextSeq = contextSeq;
    emit({ ...snapshot, actionError: null });
    try {
      const uploaded = await transport.uploadMedia(
        reqProjectId,
        blob,
        contentType,
      );
      if (!uploaded.asset) {
        throw new Error('图片资产登记失败');
      }
      const { link, avatar } = await transport.createMediaLink(reqProjectId, {
        assetId: uploaded.asset.id,
        targetType: 'person',
        targetId: reqPersonId,
        role: 'avatar',
      });
      if (disposed || reqContextSeq !== contextSeq) return null;
      const entry: PersonMediaLinkItem = { link, asset: uploaded.asset };
      const derivedAvatar: DerivedPersonAvatarDto = avatar ?? {
        avatarKey: fileNameFromObjectKey(uploaded.asset.objectKey || uploaded.key),
        avatarAssetId: uploaded.asset.id,
      };
      const nextMediaItems = [
        ...snapshot.mediaItems.filter((item) => item.link.role !== 'avatar'),
        entry,
      ];
      applyAvatarChange(reqContextSeq, reqPersonId, nextMediaItems, derivedAvatar);
      return derivedAvatar;
    } catch (err) {
      if (!disposed && reqContextSeq === contextSeq) {
        emit({ ...snapshot, actionError: errorMessage(err) });
      }
      return null;
    }
  }

  async function setGalleryItemAsAvatar(
    item: PersonMediaLinkItem,
  ): Promise<DerivedPersonAvatarDto | null> {
    if (disposed || !snapshot.projectId || !snapshot.personId) return null;
    const reqProjectId = snapshot.projectId;
    const reqPersonId = snapshot.personId;
    const reqContextSeq = contextSeq;
    emit({ ...snapshot, actionError: null });
    try {
      const { link, avatar } = await transport.createMediaLink(reqProjectId, {
        assetId: item.asset.id,
        targetType: 'person',
        targetId: reqPersonId,
        role: 'avatar',
      });
      if (disposed || reqContextSeq !== contextSeq) return null;
      const entry: PersonMediaLinkItem = { link, asset: item.asset };
      const derivedAvatar: DerivedPersonAvatarDto = avatar ?? {
        avatarKey: fileNameFromObjectKey(item.asset.objectKey),
        avatarAssetId: item.asset.id,
      };
      const nextMediaItems = [
        ...snapshot.mediaItems.filter((existing) => existing.link.role !== 'avatar'),
        entry,
      ];
      applyAvatarChange(reqContextSeq, reqPersonId, nextMediaItems, derivedAvatar);
      return derivedAvatar;
    } catch (err) {
      if (!disposed && reqContextSeq === contextSeq) {
        emit({ ...snapshot, actionError: errorMessage(err) });
      }
      return null;
    }
  }

  async function deleteMediaLink(
    linkId: string,
  ): Promise<{ ok: boolean; avatar: DerivedPersonAvatarDto | null }> {
    if (disposed || !snapshot.projectId || !snapshot.personId) {
      return { ok: false, avatar: null };
    }
    const reqProjectId = snapshot.projectId;
    const reqPersonId = snapshot.personId;
    const reqContextSeq = contextSeq;
    const targetItem = snapshot.mediaItems.find((item) => item.link.id === linkId);
    emit({ ...snapshot, actionError: null });
    try {
      const res = await transport.deleteMediaLink(reqProjectId, linkId);
      if (disposed || reqContextSeq !== contextSeq) {
        return { ok: false, avatar: null };
      }
      const nextMediaItems = snapshot.mediaItems.filter(
        (item) => item.link.id !== linkId,
      );
      const removedAvatar =
        res.avatar !== undefined || targetItem?.link.role === 'avatar';
      if (removedAvatar) {
        const derivedAvatar: DerivedPersonAvatarDto = res.avatar ?? {
          avatarKey: null,
          avatarAssetId: null,
        };
        applyAvatarChange(
          reqContextSeq,
          reqPersonId,
          nextMediaItems,
          derivedAvatar,
        );
        return { ok: true, avatar: derivedAvatar };
      }
      emit({
        ...snapshot,
        mediaItems: nextMediaItems,
      });
      return { ok: true, avatar: null };
    } catch (err) {
      if (!disposed && reqContextSeq === contextSeq) {
        emit({ ...snapshot, actionError: errorMessage(err) });
      }
      return { ok: false, avatar: null };
    }
  }

  async function removeActiveAvatar(): Promise<DerivedPersonAvatarDto | null> {
    if (disposed || !snapshot.projectId || !snapshot.personId) return null;
    const reqProjectId = snapshot.projectId;
    const reqPersonId = snapshot.personId;
    const reqContextSeq = contextSeq;
    emit({ ...snapshot, actionError: null });
    try {
      const avatarLinks = snapshot.mediaItems.filter(
        (item) => item.link.role === 'avatar',
      );
      const resolvedLinks =
        avatarLinks.length > 0
          ? avatarLinks
          : (await transport.fetchPersonMediaLinks(reqProjectId, reqPersonId)).items.filter(
              (item) => item.link.role === 'avatar',
            );
      if (disposed || reqContextSeq !== contextSeq) return null;
      let latestAvatar: DerivedPersonAvatarDto = {
        avatarKey: null,
        avatarAssetId: null,
      };
      for (const item of resolvedLinks) {
        const res = await transport.deleteMediaLink(reqProjectId, item.link.id);
        if (disposed || reqContextSeq !== contextSeq) return null;
        if (res.avatar) {
          latestAvatar = res.avatar;
        }
      }
      const removedIds = new Set(resolvedLinks.map((item) => item.link.id));
      const nextMediaItems =
        removedIds.size > 0
          ? snapshot.mediaItems.filter((item) => !removedIds.has(item.link.id))
          : snapshot.mediaItems;
      applyAvatarChange(reqContextSeq, reqPersonId, nextMediaItems, latestAvatar);
      return latestAvatar;
    } catch (err) {
      if (!disposed && reqContextSeq === contextSeq) {
        emit({ ...snapshot, actionError: errorMessage(err) });
      }
      return null;
    }
  }

  return {
    getSnapshot: (): PersonDetailSnapshot => snapshot,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setCollaborators(next: PersonDetailCollaborators) {
      collaborators = next;
    },
    clearActionError() {
      if (snapshot.actionError === null) return;
      emit({ ...snapshot, actionError: null });
    },
    selectPerson,
    hydrateFromCanvas,
    syncExternalPerson,
    retryDetail,
    retryMedia,
    clearRevealed,
    hideRevealed,
    toggleRevealAttribute,
    createAttribute,
    updateAttribute,
    deleteAttribute,
    createAddress,
    updateAddress,
    deleteAddress,
    uploadGalleryImage,
    uploadAndSetAvatar,
    setGalleryItemAsAvatar,
    deleteMediaLink,
    removeActiveAvatar,
    resolveMediaUrl: (key: string) =>
      snapshot.projectId ? projectMediaUrl(snapshot.projectId, key) : undefined,
    reactivate() {
      disposed = false;
    },
    dispose() {
      disposed = true;
      contextSeq += 1;
      detailSeq += 1;
      mediaSeq += 1;
      revealEpoch += 1;
      revealAttrSeq.clear();
      clearAllRevealTimers();
      if (
        Object.keys(snapshot.revealed).length > 0 ||
        snapshot.revealingId !== null
      ) {
        emit({ ...snapshot, revealed: {}, revealingId: null });
      }
    },
  };
}
