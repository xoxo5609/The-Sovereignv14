import { validateSavedGame } from '../engine/saveGame';
import { PieceKind, SavedGame } from '../types/game';
import { MAX_PAYLOAD_BYTES, sanitizePeerName, utf8ByteLength } from './transport';

export const PROTOCOL_VERSION = 1;
export const PROTOCOL_APP_ID = 'the-sovereign';

export type MsgType =
  | 'HELLO'
  | 'AUTH1'
  | 'AUTH2'
  | 'AUTH_OK'
  | 'AUTH_FAIL'
  | 'CONFIG'
  | 'READY'
  | 'START'
  | 'MOVE'
  | 'MOVE_ACK'
  | 'UNDO_REQ'
  | 'UNDO_RES'
  | 'DRAW_OFFER'
  | 'DRAW_RES'
  | 'RESIGN'
  | 'SWAP_REQ'
  | 'SWAP_RES'
  | 'CONFIG_REQ'
  | 'CONFIG_RES'
  | 'REMATCH_REQ'
  | 'REMATCH_RES'
  | 'RETURN_LOBBY'
  | 'GAME_END'
  | 'SNAPSHOT_REQ'
  | 'SNAPSHOT'
  | 'PING'
  | 'PONG'
  | 'BYE'
  | 'DIAG_PING'
  | 'DIAG_PONG'
  | 'DIAG_BLOB'
  | 'DIAG_BLOB_ACK';

export interface OnlineConfigPayload {
  hostWhite: boolean;
  fide: boolean;
  moveSeconds: number;
  rev: number;
}

export interface MovePayload {
  from: [number, number];
  to: [number, number];
  promo?: PieceKind;
  ply: number;
  key: string;
  thinkMs: number;
  auto: boolean;
}

export interface PayloadMap {
  HELLO: {
    app: string;
    proto: number;
    name: string;
    sessionId?: string;
    resume?: { plies: number; posKey: string };
  };
  AUTH1: { nonceA: string };
  AUTH2: { nonceB: string; mac: string };
  AUTH_OK: { sessionId: string };
  AUTH_FAIL: { reason: string };
  CONFIG: OnlineConfigPayload;
  READY: { ready: boolean };
  START: { startAt: number };
  MOVE: MovePayload;
  MOVE_ACK: { ply: number; key: string };
  UNDO_REQ: { id: string };
  UNDO_RES: { id: string; ok: boolean };
  DRAW_OFFER: { id: string };
  DRAW_RES: { id: string; ok: boolean };
  RESIGN: { sideWhite?: boolean };
  SWAP_REQ: { id: string };
  SWAP_RES: { id: string; ok: boolean };
  CONFIG_REQ: { id: string; config: OnlineConfigPayload };
  CONFIG_RES: { id: string; config: OnlineConfigPayload; ok: boolean };
  REMATCH_REQ: { id: string };
  REMATCH_RES: { id: string; ok: boolean };
  RETURN_LOBBY: Record<string, never>;
  GAME_END: { kind: string; side: boolean | null };
  SNAPSHOT_REQ: Record<string, never>;
  SNAPSHOT: { game: SavedGame };
  PING: { t: number };
  PONG: { t: number };
  BYE: { reason: string };
  DIAG_PING: { seq: number; t: number };
  DIAG_PONG: { seq: number; t: number };
  DIAG_BLOB: { id: string; size: number; checksum: string; data: string };
  DIAG_BLOB_ACK: { id: string; size: number; checksum: string; ok: boolean };
}

export interface WireEnvelope<T extends MsgType = MsgType> {
  v: 1;
  t: T;
  n: number;
  sid: string;
  p: PayloadMap[T];
}

const VALID_KINDS = new Set<string>(['K', 'Q', 'R', 'B', 'N', 'P']);
const PROMO_KINDS = new Set<string>(['Q', 'R', 'B', 'N']);
const VALID_MSG_TYPES = new Set<string>([
  'HELLO',
  'AUTH1',
  'AUTH2',
  'AUTH_OK',
  'AUTH_FAIL',
  'CONFIG',
  'READY',
  'START',
  'MOVE',
  'MOVE_ACK',
  'UNDO_REQ',
  'UNDO_RES',
  'DRAW_OFFER',
  'DRAW_RES',
  'RESIGN',
  'SWAP_REQ',
  'SWAP_RES',
  'CONFIG_REQ',
  'CONFIG_RES',
  'REMATCH_REQ',
  'REMATCH_RES',
  'RETURN_LOBBY',
  'GAME_END',
  'SNAPSHOT_REQ',
  'SNAPSHOT',
  'PING',
  'PONG',
  'BYE',
  'DIAG_PING',
  'DIAG_PONG',
  'DIAG_BLOB',
  'DIAG_BLOB_ACK',
]);

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isStr(v: unknown, maxLen = 256, minLen = 0): v is string {
  return typeof v === 'string' && v.length >= minLen && v.length <= maxLen;
}

function isCoord(v: unknown): v is [number, number] {
  return (
    Array.isArray(v) &&
    v.length === 2 &&
    Number.isInteger(v[0]) &&
    Number.isInteger(v[1]) &&
    v[0] >= 0 &&
    v[0] <= 7 &&
    v[1] >= 0 &&
    v[1] <= 7
  );
}

function isValidConfig(v: unknown): v is OnlineConfigPayload {
  if (!isObj(v)) return false;
  return (
    typeof v.hostWhite === 'boolean' &&
    typeof v.fide === 'boolean' &&
    typeof v.moveSeconds === 'number' &&
    Number.isFinite(v.moveSeconds) &&
    v.moveSeconds >= 0 &&
    v.moveSeconds <= 1800 &&
    typeof v.rev === 'number' &&
    Number.isInteger(v.rev) &&
    v.rev >= 0 &&
    v.rev <= 100000
  );
}

function isValidPayload(t: MsgType, p: unknown): boolean {
  if (!isObj(p)) return false;
  switch (t) {
    case 'HELLO': {
      if (!isStr(p.app, 40, 1) || !Number.isInteger(p.proto) || !isStr(p.name, 32, 1)) return false;
      if (p.sessionId !== undefined && !isStr(p.sessionId, 64, 1)) return false;
      if (p.resume !== undefined) {
        if (!isObj(p.resume)) return false;
        if (
          typeof p.resume.plies !== 'number' ||
          !Number.isInteger(p.resume.plies) ||
          p.resume.plies < 0 ||
          !isStr(p.resume.posKey, 512, 1)
        ) {
          return false;
        }
      }
      return true;
    }
    case 'AUTH1':
      return isStr(p.nonceA, 128, 8);
    case 'AUTH2':
      return isStr(p.nonceB, 128, 8) && isStr(p.mac, 128, 16);
    case 'AUTH_OK':
      return isStr(p.sessionId, 64, 1);
    case 'AUTH_FAIL':
      return isStr(p.reason, 128, 1);
    case 'CONFIG':
      return isValidConfig(p);
    case 'READY':
      return typeof p.ready === 'boolean';
    case 'START':
      return typeof p.startAt === 'number' && Number.isFinite(p.startAt);
    case 'MOVE': {
      if (!isCoord(p.from) || !isCoord(p.to)) return false;
      if (p.promo !== undefined && (typeof p.promo !== 'string' || !PROMO_KINDS.has(p.promo))) return false;
      if (!Number.isInteger(p.ply) || (p.ply as number) < 1) return false;
      if (!isStr(p.key, 512, 1)) return false;
      if (typeof p.thinkMs !== 'number' || !Number.isFinite(p.thinkMs) || p.thinkMs < 0 || p.thinkMs > 86400000) {
        return false;
      }
      return typeof p.auto === 'boolean';
    }
    case 'MOVE_ACK':
      return Number.isInteger(p.ply) && (p.ply as number) >= 1 && isStr(p.key, 512, 1);
    case 'UNDO_REQ':
    case 'DRAW_OFFER':
    case 'SWAP_REQ':
    case 'REMATCH_REQ':
      return isStr(p.id, 64, 1);
    case 'UNDO_RES':
    case 'DRAW_RES':
    case 'SWAP_RES':
    case 'REMATCH_RES':
      return isStr(p.id, 64, 1) && typeof p.ok === 'boolean';
    case 'RESIGN':
      return p.sideWhite === undefined || typeof p.sideWhite === 'boolean';
    case 'CONFIG_REQ':
      return isStr(p.id, 64, 1) && isValidConfig(p.config);
    case 'CONFIG_RES':
      return isStr(p.id, 64, 1) && isValidConfig(p.config) && typeof p.ok === 'boolean';
    case 'GAME_END':
      return isStr(p.kind, 40, 1) && (p.side === null || typeof p.side === 'boolean');
    case 'RETURN_LOBBY':
    case 'SNAPSHOT_REQ':
      return true;
    case 'SNAPSHOT':
      return validateSavedGame(p.game);
    case 'PING':
    case 'PONG':
      return typeof p.t === 'number' && Number.isFinite(p.t);
    case 'BYE':
      return isStr(p.reason, 128, 1);
    case 'DIAG_PING':
    case 'DIAG_PONG':
      return Number.isInteger(p.seq) && (p.seq as number) >= 0 && typeof p.t === 'number' && Number.isFinite(p.t);
    case 'DIAG_BLOB':
      return (
        isStr(p.id, 64, 1) &&
        Number.isInteger(p.size) &&
        (p.size as number) >= 0 &&
        (p.size as number) <= MAX_PAYLOAD_BYTES &&
        isStr(p.checksum, 32, 4) &&
        isStr(p.data, MAX_PAYLOAD_BYTES, 0)
      );
    case 'DIAG_BLOB_ACK':
      return (
        isStr(p.id, 64, 1) &&
        Number.isInteger(p.size) &&
        (p.size as number) >= 0 &&
        isStr(p.checksum, 32, 4) &&
        typeof p.ok === 'boolean'
      );
    default:
      return false;
  }
}

export function encodeEnvelope<T extends MsgType>(env: WireEnvelope<T>): string {
  const json = JSON.stringify(env);
  if (utf8ByteLength(json) > MAX_PAYLOAD_BYTES) {
    throw new Error(`Payload exceeds ${MAX_PAYLOAD_BYTES} bytes (${env.t})`);
  }
  return json;
}

export function decodeEnvelope(raw: string): WireEnvelope | null {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  if (utf8ByteLength(raw) > MAX_PAYLOAD_BYTES) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isObj(parsed)) return null;
    if (parsed.v !== PROTOCOL_VERSION) return null;
    if (typeof parsed.t !== 'string' || !VALID_MSG_TYPES.has(parsed.t)) return null;
    if (!Number.isInteger(parsed.n) || (parsed.n as number) < 1) return null;
    if (!isStr(parsed.sid, 64, 1)) return null;
    const t = parsed.t as MsgType;
    if (!isValidPayload(t, parsed.p)) return null;
    if (t === 'HELLO') {
      const helloP = parsed.p as PayloadMap['HELLO'];
      helloP.name = sanitizePeerName(helloP.name);
    }
    return parsed as unknown as WireEnvelope;
  } catch {
    return null;
  }
}

export function isValidPieceKindChar(k: unknown): k is PieceKind {
  return typeof k === 'string' && VALID_KINDS.has(k);
}

/**
 * Tracks consecutive malformed messages, duplicate sequence numbers, sequence gaps, and message rate.
 */
export class PeerGuard {
  private badStreak = 0;
  private lastSeq = 0;
  private windowTimestamps: number[] = [];
  readonly maxBadStreak: number;
  readonly maxMsgsPerSec: number;

  constructor(maxBadStreak = 5, maxMsgsPerSec = 20) {
    this.maxBadStreak = maxBadStreak;
    this.maxMsgsPerSec = maxMsgsPerSec;
  }

  reset() {
    this.badStreak = 0;
    this.lastSeq = 0;
    this.windowTimestamps = [];
  }

  resetSeqOnly() {
    this.lastSeq = 0;
  }

  ingest(
    raw: string,
    now = Date.now()
  ):
    | { status: 'ok'; env: WireEnvelope; gap: boolean }
    | { status: 'duplicate' }
    | { status: 'malformed'; disconnect: boolean }
    | { status: 'rate_limited'; disconnect: boolean } {
    this.windowTimestamps = this.windowTimestamps.filter((ts) => now - ts < 1000);
    this.windowTimestamps.push(now);
    if (this.windowTimestamps.length > this.maxMsgsPerSec) {
      this.badStreak++;
      return { status: 'rate_limited', disconnect: this.badStreak > this.maxBadStreak };
    }

    const env = decodeEnvelope(raw);
    if (!env) {
      this.badStreak++;
      return { status: 'malformed', disconnect: this.badStreak > this.maxBadStreak };
    }

    this.badStreak = 0;
    if (env.n <= this.lastSeq) {
      return { status: 'duplicate' };
    }
    const gap = this.lastSeq > 0 && env.n > this.lastSeq + 1;
    this.lastSeq = env.n;
    return { status: 'ok', env, gap };
  }
}
