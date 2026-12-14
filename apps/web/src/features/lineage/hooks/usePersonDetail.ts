import { useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  createPersonDetailSession,
  EMPTY_PERSON_DETAIL_SNAPSHOT,
  type PersonDetailSession,
  type PersonDetailSnapshot,
} from '../domain/personDetail';

export interface UsePersonDetailResult extends PersonDetailSnapshot {
  session: PersonDetailSession;
  clearActionError: () => void;
  selectPerson: PersonDetailSession['selectPerson'];
  retryDetail: PersonDetailSession['retryDetail'];
  retryMedia: PersonDetailSession['retryMedia'];
  createAttribute: PersonDetailSession['createAttribute'];
  updateAttribute: PersonDetailSession['updateAttribute'];
  deleteAttribute: PersonDetailSession['deleteAttribute'];
  uploadGalleryImage: PersonDetailSession['uploadGalleryImage'];
  uploadAndSetAvatar: PersonDetailSession['uploadAndSetAvatar'];
  setGalleryItemAsAvatar: PersonDetailSession['setGalleryItemAsAvatar'];
  deleteMediaLink: PersonDetailSession['deleteMediaLink'];
  removeActiveAvatar: PersonDetailSession['removeActiveAvatar'];
  resolveMediaUrl: PersonDetailSession['resolveMediaUrl'];
}

const SERVER_SNAPSHOT = EMPTY_PERSON_DETAIL_SNAPSHOT;

/**
 * Thin React binding over PersonDetailSession: manages lifecycle cleanup on unmount
 * (StrictMode safe) and exposes layered detail/media/attribute state via useSyncExternalStore.
 */
export function usePersonDetail(): UsePersonDetailResult {
  const session = useMemo(() => createPersonDetailSession(), []);

  useEffect(() => {
    session.reactivate();
    return () => {
      session.dispose();
    };
  }, [session]);

  const snapshot = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    () => SERVER_SNAPSHOT,
  );

  return {
    ...snapshot,
    session,
    clearActionError: session.clearActionError,
    selectPerson: session.selectPerson,
    retryDetail: session.retryDetail,
    retryMedia: session.retryMedia,
    createAttribute: session.createAttribute,
    updateAttribute: session.updateAttribute,
    deleteAttribute: session.deleteAttribute,
    uploadGalleryImage: session.uploadGalleryImage,
    uploadAndSetAvatar: session.uploadAndSetAvatar,
    setGalleryItemAsAvatar: session.setGalleryItemAsAvatar,
    deleteMediaLink: session.deleteMediaLink,
    removeActiveAvatar: session.removeActiveAvatar,
    resolveMediaUrl: session.resolveMediaUrl,
  };
}
