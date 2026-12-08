import { BotLevel, MoveNotationEntry, MoveRec, Piece, PieceKind, SavedGame, SavedUndo } from '../types/game';

const KEY = 'sovereign.savedGame.v1';
const KINDS: PieceKind[] = ['K', 'Q', 'R', 'B', 'N', 'P'];

function validBoard(b: unknown): b is (Piece | null)[][] {
  if (!Array.isArray(b) || b.length !== 8) return false;
  for (const row of b) {
    if (!Array.isArray(row) || row.length !== 8) return false;
    for (const p of row) {
      if (p === null) continue;
      if (typeof p !== 'object' || typeof (p as Piece).white !== 'boolean' || !KINDS.includes((p as Piece).kind)) {
        return false;
      }
    }
  }
  return true;
}

function validRights(r: unknown): r is [boolean, boolean, boolean, boolean] {
  return Array.isArray(r) && r.length === 4 && r.every((x) => typeof x === 'boolean');
}

function validSq(s: unknown): s is [number, number] | null {
  if (s === null) return true;
  return (
    Array.isArray(s) &&
    s.length === 2 &&
    s.every((n) => Number.isInteger(n) && n >= 0 && n <= 7)
  );
}

function validLogs(a: unknown, b: unknown): boolean {
  return Array.isArray(a) && Array.isArray(b);
}

function kingsOk(b: (Piece | null)[][], fide: boolean): boolean {
  let wk = 0;
  let bk = 0;
  for (const row of b) {
    for (const p of row) {
      if (p && p.kind === 'K') {
        if (p.white) wk++;
        else bk++;
      }
    }
  }
  return fide ? wk === 1 && bk === 1 : wk <= 1 && bk <= 1 && wk + bk === 2;
}

function validUndo(u: unknown): u is SavedUndo {
  if (typeof u !== 'object' || u === null) return false;
  const o = u as SavedUndo;
  return (
    validBoard(o.board) &&
    typeof o.turnWhite === 'boolean' &&
    validRights(o.castleRights) &&
    validSq(o.epTarget) &&
    validSq(o.lastFrom) &&
    validSq(o.lastTo) &&
    Number.isInteger(o.plies) &&
    Number.isInteger(o.halfmove) &&
    Number.isInteger(o.posLen) &&
    validLogs(o.moveLog, o.notationLog) &&
    Array.isArray(o.capturedByWhite) &&
    Array.isArray(o.capturedByBlack)
  );
}

function validOnlineMeta(m: unknown): boolean {
  if (m === undefined) return true;
  if (typeof m !== 'object' || m === null) return false;
  const o = m as Record<string, unknown>;
  return (
    (o.role === 'host' || o.role === 'guest') &&
    typeof o.sessionId === 'string' &&
    o.sessionId.length > 0 &&
    o.sessionId.length <= 64 &&
    typeof o.peerName === 'string' &&
    o.peerName.length > 0 &&
    o.peerName.length <= 32 &&
    typeof o.codeHash === 'string' &&
    o.codeHash.length >= 8 &&
    o.codeHash.length <= 128 &&
    typeof o.roomTag === 'string' &&
    o.roomTag.length >= 4 &&
    o.roomTag.length <= 32
  );
}

/** Validates untrusted JSON (corrupted / old-version storage / network snapshot) before the board is allowed to use it. */
export function validateSavedGame(g: unknown): g is SavedGame {
  if (typeof g !== 'object' || g === null) return false;
  const o = g as SavedGame;
  if (o.v !== 1) return false;
  if (!validBoard(o.board)) return false;
  if (typeof o.botMode !== 'boolean' || typeof o.playerWhite !== 'boolean' || typeof o.fide !== 'boolean') return false;
  if (typeof o.flipped !== 'boolean' || typeof o.turnWhite !== 'boolean') return false;
  if (!Object.values(BotLevel).includes(o.botLevel)) return false;
  if (!validRights(o.castleRights) || !validSq(o.epTarget) || !validSq(o.lastFrom) || !validSq(o.lastTo)) return false;
  if (!validOnlineMeta(o.online)) return false;
  const minPlies = o.online ? 0 : 1;
  if (!Number.isInteger(o.plies) || o.plies < minPlies) return false;
  if (!Number.isInteger(o.halfmove) || o.halfmove < 0) return false;
  if (!Array.isArray(o.posHistory) || o.posHistory.length < 1 || !o.posHistory.every((k) => typeof k === 'string')) {
    return false;
  }
  if (!validLogs(o.moveLog, o.notationLog)) return false;
  if (!Array.isArray(o.capturedByWhite) || !Array.isArray(o.capturedByBlack)) return false;
  if (!Array.isArray(o.undo) || !o.undo.every(validUndo)) return false;
  if (!Number.isFinite(o.elapsedMs) || o.elapsedMs < 0) return false;
  if (!kingsOk(o.board, o.fide)) return false;
  return true;
}

export const SavedGameStore = {
  save(g: SavedGame): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(g));
    } catch {
      // storage full / unavailable: silently skip, the game itself keeps running
    }
  },
  load(): SavedGame | null {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (validateSavedGame(parsed)) return parsed;
      localStorage.removeItem(KEY);
      return null;
    } catch {
      return null;
    }
  },
  clear(): void {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // ignore
    }
  },
};

export type { MoveNotationEntry, MoveRec };
