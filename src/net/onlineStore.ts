import { SavedGameStore } from '../engine/saveGame';
import { OnlineSavedMeta, SavedGame } from '../types/game';

const PENDING_SESSION_KEY = 'sovereign.onlineSession.v1';

export interface PendingOnlineSessionRecord {
  meta: OnlineSavedMeta;
  savedAt: number;
  hostWhite: boolean;
  fide: boolean;
  moveSeconds: number;
}

export const OnlineStore = {
  loadSavedOnlineGame(): SavedGame | null {
    const g = SavedGameStore.load();
    return g && g.online ? g : null;
  },
  saveSessionRecord(rec: PendingOnlineSessionRecord) {
    try {
      localStorage.setItem(PENDING_SESSION_KEY, JSON.stringify(rec));
    } catch {
      // ignore storage quota errors
    }
  },
  loadSessionRecord(): PendingOnlineSessionRecord | null {
    try {
      const raw = localStorage.getItem(PENDING_SESSION_KEY);
      if (!raw) return null;
      const o = JSON.parse(raw) as Partial<PendingOnlineSessionRecord>;
      if (
        !o ||
        typeof o !== 'object' ||
        !o.meta ||
        (o.meta.role !== 'host' && o.meta.role !== 'guest') ||
        typeof o.meta.sessionId !== 'string' ||
        typeof o.meta.peerName !== 'string' ||
        typeof o.meta.codeHash !== 'string' ||
        typeof o.meta.roomTag !== 'string'
      ) {
        return null;
      }
      return {
        meta: o.meta,
        savedAt: typeof o.savedAt === 'number' ? o.savedAt : Date.now(),
        hostWhite: Boolean(o.hostWhite),
        fide: Boolean(o.fide),
        moveSeconds: typeof o.moveSeconds === 'number' ? o.moveSeconds : 15,
      };
    } catch {
      return null;
    }
  },
  clearAll() {
    try {
      localStorage.removeItem(PENDING_SESSION_KEY);
    } catch {
      // ignore
    }
    const g = SavedGameStore.load();
    if (g?.online) {
      SavedGameStore.clear();
    }
  },
};
