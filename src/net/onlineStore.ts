import { SavedGameStore } from '../engine/saveGame';
import { OnlineSavedMeta, SavedGame } from '../types/game';

const PENDING_SESSION_KEY = 'sovereign.onlineSession.v1';
const TRUSTED_ROOMS_KEY = 'sovereign.trustedRooms.v1';
const TRUSTED_ROOM_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_TRUSTED_ROOMS = 10;

export interface PendingOnlineSessionRecord {
  meta: OnlineSavedMeta;
  savedAt: number;
  hostWhite: boolean;
  fide: boolean;
  moveSeconds: number;
}

export interface TrustedOnlineRoom {
  roomTag: string;
  codeHash: string;
  sessionId: string;
  peerName: string;
  savedAt: number;
}

function safeStorageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, val: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, val);
  } catch {
    // ignore storage quota errors
  }
}

function safeStorageRemove(key: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export const OnlineStore = {
  loadSavedOnlineGame(): SavedGame | null {
    const g = SavedGameStore.load();
    return g && g.online ? g : null;
  },
  saveSessionRecord(rec: PendingOnlineSessionRecord) {
    safeStorageSet(PENDING_SESSION_KEY, JSON.stringify(rec));
  },
  loadSessionRecord(): PendingOnlineSessionRecord | null {
    try {
      const raw = safeStorageGet(PENDING_SESSION_KEY);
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
    safeStorageRemove(PENDING_SESSION_KEY);
    const g = SavedGameStore.load();
    if (g?.online) {
      SavedGameStore.clear();
    }
  },
  loadTrustedRooms(now = Date.now()): TrustedOnlineRoom[] {
    try {
      const raw = safeStorageGet(TRUSTED_ROOMS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const valid: TrustedOnlineRoom[] = [];
      for (const item of parsed) {
        if (
          item &&
          typeof item === 'object' &&
          typeof item.roomTag === 'string' &&
          item.roomTag.length > 0 &&
          typeof item.codeHash === 'string' &&
          item.codeHash.length >= 16 &&
          typeof item.sessionId === 'string' &&
          typeof item.peerName === 'string' &&
          typeof item.savedAt === 'number' &&
          now - item.savedAt <= TRUSTED_ROOM_TTL_MS
        ) {
          valid.push({
            roomTag: item.roomTag,
            codeHash: item.codeHash,
            sessionId: item.sessionId,
            peerName: item.peerName,
            savedAt: item.savedAt,
          });
        }
      }
      return valid.sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_TRUSTED_ROOMS);
    } catch {
      return [];
    }
  },
  saveTrustedRoom(room: TrustedOnlineRoom): TrustedOnlineRoom[] {
    const existing = OnlineStore.loadTrustedRooms().filter((r) => r.roomTag !== room.roomTag);
    const next = [{ ...room, savedAt: room.savedAt || Date.now() }, ...existing].slice(0, MAX_TRUSTED_ROOMS);
    safeStorageSet(TRUSTED_ROOMS_KEY, JSON.stringify(next));
    return next;
  },
  getTrustedRoom(roomTag: string): TrustedOnlineRoom | null {
    if (!roomTag) return null;
    return OnlineStore.loadTrustedRooms().find((r) => r.roomTag === roomTag) ?? null;
  },
  removeTrustedRoom(roomTag: string): TrustedOnlineRoom[] {
    const next = OnlineStore.loadTrustedRooms().filter((r) => r.roomTag !== roomTag);
    safeStorageSet(TRUSTED_ROOMS_KEY, JSON.stringify(next));
    return next;
  },
  clearTrustedRooms() {
    safeStorageRemove(TRUSTED_ROOMS_KEY);
  },
};
