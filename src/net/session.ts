import {
  computeRoomTag,
  constantTimeEqual,
  deriveCodeHash,
  generateRoomCode,
  hmacSha256Hex,
  randomNonce,
  randomSessionId,
} from './crypto';
import { OnlineStore, TrustedOnlineRoom } from './onlineStore';
import {
  encodeEnvelope,
  MovePayload,
  OnlineConfigPayload,
  PayloadMap,
  PeerGuard,
  PROTOCOL_APP_ID,
  PROTOCOL_VERSION,
  WireEnvelope,
} from './protocol';
import { OnlineSavedMeta, SavedGame } from '../types/game';
import {
  BandwidthQuality,
  ConnectionRequestInfo,
  DiscoveredEndpoint,
  sanitizePeerName,
  Transport,
  TransportEvent,
} from './transport';

export type SessionPhase =
  | 'IDLE'
  | 'HOSTING'
  | 'DISCOVERING'
  | 'CONNECTING'
  | 'HANDSHAKE'
  | 'LOBBY_READY'
  | 'ACTIVE'
  | 'PAUSED_DISCONNECTED'
  | 'ENDED';

export type OnlineRole = 'host' | 'guest';

export type PendingRequestKind = 'SWAP' | 'UNDO' | 'DRAW' | 'CONFIG' | 'REMATCH';

export interface IncomingPeerRequest {
  id: string;
  kind: PendingRequestKind;
  config?: OnlineConfigPayload;
}

export interface OnlineSessionSnapshot {
  phase: SessionPhase;
  role: OnlineRole | null;
  myName: string;
  peerName: string;
  roomCode: string;
  roomTag: string;
  sessionId: string;
  endpoints: DiscoveredEndpoint[];
  config: OnlineConfigPayload;
  myReady: boolean;
  peerReady: boolean;
  bandwidth: BandwidthQuality;
  notice: string | null;
  error: string | null;
  wrongAttempts: number;
  lockoutUntilMs: number;
  countdownSec: number;
  peerLeft: boolean;
  incomingRequest: IncomingPeerRequest | null;
  waitingResponseFor: PendingRequestKind | null;
  trustedRooms: TrustedOnlineRoom[];
  autoJoinRoomTag: string | null;
  hasOpenHostRoom: boolean;
  bluetoothEnabled: boolean;
}

export interface ResumeBoardInfo {
  plies: number;
  posKey: string;
  lastMove?: MovePayload | null;
}

export interface OnlineSessionCallbacks {
  onStateChange?: (snap: OnlineSessionSnapshot) => void;
  onStartMatch?: (config: OnlineConfigPayload, localWhite: boolean, resumed: boolean) => void;
  onIncomingMove?: (move: MovePayload) => { ok: boolean; key: string };
  onApplySnapshot?: (game: SavedGame) => boolean;
  onGetResumeState?: () => ResumeBoardInfo;
  onGetSnapshot?: () => SavedGame | null;
  onRemoteUndo?: () => boolean;
  onRemoteDrawAccepted?: () => void;
  onRemoteResign?: (resigningWhite: boolean) => void;
  onRemoteRematchAccepted?: (config: OnlineConfigPayload, localWhite: boolean) => void;
  onReturnToLobby?: () => void;
  onConfigSynced?: (config: OnlineConfigPayload, localWhite: boolean) => void;
  onPersistNeeded?: (meta: OnlineSavedMeta, config: OnlineConfigPayload) => void;
}

const HANDSHAKE_TIMEOUT_MS = 10000;
const PING_INTERVAL_MS = 2000;
const HEARTBEAT_TIMEOUT_MS = 6000;
const MOVE_ACK_RETRY_MS = 3000;
const MAX_WRONG_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 30000;

export class OnlineSession {
  readonly transport: Transport;
  private cb: OnlineSessionCallbacks;
  private unsubTransport: (() => void) | null = null;
  private guard = new PeerGuard(5, 20);
  private seq = 0;

  private phase: SessionPhase = 'IDLE';
  private role: OnlineRole | null = null;
  private myName = 'ผู้เล่น';
  private peerName = '';
  private roomCode = '';
  private roomTag = '';
  private codeHash = '';
  private sessionId = '';
  private activeEndpointId: string | null = null;
  private connectingEndpointId: string | null = null;

  private endpoints = new Map<string, DiscoveredEndpoint>();
  private trustedRooms = new Map<string, TrustedOnlineRoom>();
  private autoJoinRoomTag: string | null = null;
  private usedTrustedAutoAuth = false;
  private suppressNextLocalDisconnect = false;
  private bluetoothEnabled = true;

  private config: OnlineConfigPayload = {
    hostWhite: true,
    fide: false,
    moveSeconds: 15,
    rev: 0,
  };
  private myReady = false;
  private peerReady = false;
  private bandwidth: BandwidthQuality = 'unknown';
  private notice: string | null = null;
  private error: string | null = null;
  private wrongAttempts = 0;
  private lockoutUntilMs = 0;
  private countdownSec = 0;
  private peerLeft = false;
  private incomingRequest: IncomingPeerRequest | null = null;
  private waitingResponseFor: PendingRequestKind | null = null;
  private pendingRematchReqId: string | null = null;

  // Handshake state
  private pendingNonceA = '';
  private receivedNonceA: string | null = null;
  private peerResumeInfo: { plies: number; posKey: string } | null = null;
  private peerHelloOk = false;
  private authDone = false;
  private handshakeTimer: ReturnType<typeof setTimeout> | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;

  // Heartbeat & reliable move
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastRxAt = 0;
  private pendingMove: { move: MovePayload; retries: number; timer: ReturnType<typeof setTimeout> | null } | null = null;
  private lastLocalOrRemoteMove: MovePayload | null = null;
  private snapshotWaitTimer: ReturnType<typeof setTimeout> | null = null;
  private isResumingReconnect = false;

  constructor(transport: Transport, callbacks: OnlineSessionCallbacks = {}) {
    this.transport = transport;
    this.cb = callbacks;
    for (const r of OnlineStore.loadTrustedRooms()) {
      this.trustedRooms.set(r.roomTag, r);
    }
    this.unsubTransport = this.transport.subscribe((ev) => this.handleTransportEvent(ev));
    void this.transport
      .isBluetoothEnabled()
      .then((on) => {
        this.bluetoothEnabled = on;
        this.emitState();
      })
      .catch(() => undefined);
  }

  setCallbacks(callbacks: OnlineSessionCallbacks) {
    this.cb = callbacks;
  }

  destroy() {
    this.clearTimers();
    if (this.unsubTransport) {
      this.unsubTransport();
      this.unsubTransport = null;
    }
  }

  getSnapshot(): OnlineSessionSnapshot {
    const trustedList = Array.from(this.trustedRooms.values()).sort((a, b) => b.savedAt - a.savedAt);
    return {
      phase: this.phase,
      role: this.role,
      myName: this.myName,
      peerName: this.peerName,
      roomCode: this.roomCode,
      roomTag: this.roomTag,
      sessionId: this.sessionId,
      endpoints: Array.from(this.endpoints.values()),
      config: { ...this.config },
      myReady: this.myReady,
      peerReady: this.peerReady,
      bandwidth: this.bandwidth,
      notice: this.notice,
      error: this.error,
      wrongAttempts: this.wrongAttempts,
      lockoutUntilMs: this.lockoutUntilMs,
      countdownSec: this.countdownSec,
      peerLeft: this.peerLeft,
      incomingRequest: this.incomingRequest ? { ...this.incomingRequest } : null,
      waitingResponseFor: this.waitingResponseFor,
      trustedRooms: trustedList,
      autoJoinRoomTag: this.autoJoinRoomTag,
      hasOpenHostRoom: this.role === 'host' && this.roomCode.length > 0 && this.phase !== 'IDLE',
      bluetoothEnabled: this.bluetoothEnabled,
    };
  }

  getTrustedRoom(roomTag: string): TrustedOnlineRoom | null {
    if (!roomTag) return null;
    return this.trustedRooms.get(roomTag) ?? OnlineStore.getTrustedRoom(roomTag);
  }

  isRoomTrusted(roomTag: string): boolean {
    return this.getTrustedRoom(roomTag) !== null;
  }

  forgetTrustedRoom(roomTag: string) {
    this.trustedRooms.delete(roomTag);
    OnlineStore.removeTrustedRoom(roomTag);
    if (this.autoJoinRoomTag === roomTag) {
      this.autoJoinRoomTag = null;
    }
    this.emitState();
  }

  getSavedMeta(): OnlineSavedMeta | null {
    if (!this.role || !this.sessionId || !this.codeHash || !this.roomTag) return null;
    return {
      role: this.role,
      sessionId: this.sessionId,
      peerName: this.peerName || 'เพื่อน',
      codeHash: this.codeHash,
      roomTag: this.roomTag,
    };
  }

  isLocalWhite(): boolean {
    return this.role === 'host' ? this.config.hostWhite : !this.config.hostWhite;
  }

  private emitState() {
    this.cb.onStateChange?.(this.getSnapshot());
  }

  private clearTimers() {
    if (this.handshakeTimer !== null) {
      clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.countdownTimer !== null) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.pendingMove?.timer) {
      clearTimeout(this.pendingMove.timer);
      this.pendingMove.timer = null;
    }
    if (this.snapshotWaitTimer !== null) {
      clearTimeout(this.snapshotWaitTimer);
      this.snapshotWaitTimer = null;
    }
  }

  private clearMatchTimersOnly() {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.countdownTimer !== null) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.pendingMove?.timer) {
      clearTimeout(this.pendingMove.timer);
      this.pendingMove.timer = null;
    }
    if (this.snapshotWaitTimer !== null) {
      clearTimeout(this.snapshotWaitTimer);
      this.snapshotWaitTimer = null;
    }
    this.pendingMove = null;
    this.countdownSec = 0;
  }

  private sendMsg<T extends keyof PayloadMap>(t: T, p: PayloadMap[T]): Promise<void> {
    this.seq++;
    const env: WireEnvelope<T> = {
      v: PROTOCOL_VERSION,
      t,
      n: this.seq,
      sid: this.sessionId || 'pending',
      p,
    };
    const raw = encodeEnvelope(env);
    return this.transport.send(raw).catch(() => {
      // Transport disconnect handler handles failures
    });
  }

  private rememberTrustedRoom(sessionId: string) {
    if (this.role !== 'guest' || !this.roomTag || !this.codeHash) return;
    const rec: TrustedOnlineRoom = {
      roomTag: this.roomTag,
      codeHash: this.codeHash,
      sessionId,
      peerName: this.peerName || 'เพื่อน',
      savedAt: Date.now(),
    };
    this.trustedRooms.set(rec.roomTag, rec);
    OnlineStore.saveTrustedRoom(rec);
  }

  async hostRoom(displayName: string, initialConfig?: Partial<OnlineConfigPayload>): Promise<void> {
    await this.resetToIdle();
    this.role = 'host';
    this.myName = sanitizePeerName(displayName);
    this.roomCode = generateRoomCode(6);
    this.roomTag = computeRoomTag(this.roomCode);
    this.codeHash = deriveCodeHash(this.roomCode);
    this.sessionId = randomSessionId();
    this.config = {
      hostWhite: initialConfig?.hostWhite ?? true,
      fide: initialConfig?.fide ?? false,
      moveSeconds: initialConfig?.moveSeconds ?? 15,
      rev: 0,
    };
    this.phase = 'HOSTING';
    this.error = null;
    this.notice = null;
    this.emitState();
    await this.transport.startHosting({ displayName: this.myName, roomTag: this.roomTag });
  }

  async startDiscovering(displayName: string, opts?: { autoJoinRoomTag?: string | null }): Promise<void> {
    const keepAutoTag = opts?.autoJoinRoomTag ?? null;
    await this.resetToIdle();
    this.role = 'guest';
    this.myName = sanitizePeerName(displayName);
    this.autoJoinRoomTag = keepAutoTag;
    this.phase = 'DISCOVERING';
    this.error = null;
    this.notice = keepAutoTag ? `กำลังค้นหาห้อง #${keepAutoTag} เพื่อเข้าอัตโนมัติ…` : null;
    this.endpoints.clear();
    this.emitState();
    await this.transport.startDiscovery();
  }

  cancelAutoJoin() {
    this.autoJoinRoomTag = null;
    this.notice = null;
    this.emitState();
  }

  async joinRoom(endpointId: string, pinCode: string, now = Date.now()): Promise<boolean> {
    if (now < this.lockoutUntilMs) {
      const sec = Math.ceil((this.lockoutUntilMs - now) / 1000);
      this.error = `กรอกรหัสผิดครบ 5 ครั้ง กรุณารออีก ${sec} วินาที`;
      this.emitState();
      return false;
    }
    const cleanPin = pinCode.replace(/\D/g, '').slice(0, 6);
    if (cleanPin.length !== 6) {
      this.error = 'กรุณากรอกรหัสห้อง 6 หลัก';
      this.emitState();
      return false;
    }
    this.role = 'guest';
    this.roomCode = cleanPin;
    this.roomTag = computeRoomTag(cleanPin);
    this.codeHash = deriveCodeHash(cleanPin);
    this.usedTrustedAutoAuth = false;
    this.autoJoinRoomTag = null;
    this.isResumingReconnect = false;
    this.error = null;
    this.notice = null;
    this.connectingEndpointId = endpointId;
    this.phase = 'CONNECTING';
    this.emitState();
    try {
      await this.transport.stopDiscovery();
      await this.transport.connect(endpointId);
      return true;
    } catch {
      this.connectingEndpointId = null;
      this.phase = 'DISCOVERING';
      this.error = 'ไม่สามารถเชื่อมต่อห้องได้ กรุณาลองใหม่';
      this.emitState();
      await this.transport.startDiscovery().catch(() => undefined);
      return false;
    }
  }

  async joinRoomTrusted(endpointId: string, roomTag: string): Promise<boolean> {
    const trusted = this.getTrustedRoom(roomTag);
    if (!trusted) {
      this.error = 'ไม่พบข้อมูลห้องที่เคยเชื่อมต่อ กรุณากรอกรหัส 6 หลัก';
      this.emitState();
      return false;
    }
    this.role = 'guest';
    this.roomCode = '';
    this.roomTag = trusted.roomTag;
    this.codeHash = trusted.codeHash;
    this.peerName = trusted.peerName;
    this.usedTrustedAutoAuth = true;
    this.autoJoinRoomTag = null;
    this.isResumingReconnect = false;
    this.peerLeft = false;
    this.error = null;
    this.notice = 'กำลังเข้าห้องที่เคยเชื่อมต่อ (ไม่ต้องใส่รหัส)…';
    this.connectingEndpointId = endpointId;
    this.phase = 'CONNECTING';
    this.emitState();
    try {
      await this.transport.stopDiscovery();
      await this.transport.connect(endpointId);
      return true;
    } catch {
      this.connectingEndpointId = null;
      this.usedTrustedAutoAuth = false;
      this.phase = 'DISCOVERING';
      this.error = 'ไม่สามารถเชื่อมต่อห้องได้ กรุณาลองใหม่';
      this.emitState();
      await this.transport.startDiscovery().catch(() => undefined);
      return false;
    }
  }

  async quickRejoinTrusted(roomTag?: string, displayName?: string): Promise<boolean> {
    const target =
      (roomTag ? this.getTrustedRoom(roomTag) : null) ??
      Array.from(this.trustedRooms.values()).sort((a, b) => b.savedAt - a.savedAt)[0] ??
      null;
    if (!target) {
      await this.startDiscovering(displayName ?? this.myName);
      return false;
    }
    await this.startDiscovering(displayName ?? this.myName, { autoJoinRoomTag: target.roomTag });
    return true;
  }

  async resumeFromSaved(
    meta: OnlineSavedMeta,
    displayName: string,
    savedConfig: OnlineConfigPayload
  ): Promise<void> {
    this.clearTimers();
    this.role = meta.role;
    this.myName = sanitizePeerName(displayName);
    this.peerName = meta.peerName;
    this.sessionId = meta.sessionId;
    this.codeHash = meta.codeHash;
    this.roomTag = meta.roomTag;
    this.roomCode = '';
    this.config = { ...savedConfig };
    this.isResumingReconnect = true;
    this.peerLeft = false;
    this.error = null;
    this.notice = 'กำลังรอเชื่อมต่อกลับเข้าเกมเดิม…';
    this.phase = 'PAUSED_DISCONNECTED';
    this.emitState();
    await this.triggerPausedReconnect();
  }

  private async triggerPausedReconnect() {
    if (this.phase !== 'PAUSED_DISCONNECTED') return;
    try {
      if (this.role === 'host') {
        await this.transport.stopDiscovery().catch(() => undefined);
        await this.transport.startHosting({ displayName: this.myName, roomTag: this.roomTag });
      } else if (this.role === 'guest') {
        await this.transport.stopHosting().catch(() => undefined);
        await this.transport.startDiscovery();
      }
    } catch {
      this.error = 'กรุณาตรวจสอบว่าเปิดบลูทูธและสิทธิ์อุปกรณ์ใกล้เคียงแล้ว';
      this.emitState();
    }
  }

  async reconnectNow(): Promise<void> {
    if (this.phase !== 'PAUSED_DISCONNECTED') return;
    this.error = null;
    this.notice = 'กำลังค้นหาและเชื่อมต่อใหม่…';
    this.emitState();
    await this.transport.disconnect().catch(() => undefined);
    // Avoid infinite recursion if disconnect fires synchronously
    this.phase = 'PAUSED_DISCONNECTED';
    await this.triggerPausedReconnect();
  }

  async onAppResume(): Promise<void> {
    if (this.phase === 'PAUSED_DISCONNECTED') {
      await this.reconnectNow();
      return;
    }
    if (this.role === 'host' && this.phase === 'HOSTING' && this.roomCode) {
      try {
        const bt = await this.transport.isBluetoothEnabled();
        this.bluetoothEnabled = bt;
        if (bt) {
          await this.transport.startHosting({ displayName: this.myName, roomTag: this.roomTag });
        }
        this.emitState();
      } catch {
        // ignore resume errors
      }
    }
  }

  async resetToIdle(): Promise<void> {
    this.clearTimers();
    this.suppressNextLocalDisconnect = true;
    await this.transport.disconnect().catch(() => undefined);
    this.suppressNextLocalDisconnect = false;
    this.guard.reset();
    this.seq = 0;
    this.phase = 'IDLE';
    this.role = null;
    this.peerName = '';
    this.roomCode = '';
    this.roomTag = '';
    this.codeHash = '';
    this.sessionId = '';
    this.activeEndpointId = null;
    this.connectingEndpointId = null;
    this.myReady = false;
    this.peerReady = false;
    this.pendingMove = null;
    this.lastLocalOrRemoteMove = null;
    this.peerLeft = false;
    this.incomingRequest = null;
    this.waitingResponseFor = null;
    this.isResumingReconnect = false;
    this.autoJoinRoomTag = null;
    this.usedTrustedAutoAuth = false;
    this.authDone = false;
    this.peerHelloOk = false;
    this.pendingNonceA = '';
    this.receivedNonceA = null;
    this.endpoints.clear();
    this.emitState();
  }

  private async reopenHostRoom(noticeMsg: string | null): Promise<void> {
    if (this.role !== 'host' || !this.roomCode) return;
    this.clearTimers();
    this.suppressNextLocalDisconnect = true;
    await this.transport.disconnect().catch(() => undefined);
    this.suppressNextLocalDisconnect = false;
    this.guard.reset();
    this.activeEndpointId = null;
    this.connectingEndpointId = null;
    this.myReady = false;
    this.peerReady = false;
    this.pendingMove = null;
    this.lastLocalOrRemoteMove = null;
    this.peerLeft = false;
    this.incomingRequest = null;
    this.waitingResponseFor = null;
    this.isResumingReconnect = false;
    this.authDone = false;
    this.peerHelloOk = false;
    this.pendingNonceA = '';
    this.receivedNonceA = null;
    this.phase = 'HOSTING';
    this.error = null;
    this.notice = noticeMsg;
    this.emitState();
    try {
      const bt = await this.transport.isBluetoothEnabled();
      this.bluetoothEnabled = bt;
      if (bt) {
        await this.transport.startHosting({ displayName: this.myName, roomTag: this.roomTag });
      } else {
        this.notice = 'บลูทูธถูกปิด — เปิดบลูทูธเพื่อให้เพื่อนเข้าห้องได้';
        this.emitState();
      }
    } catch {
      this.error = 'กรุณาตรวจสอบว่าเปิดบลูทูธและสิทธิ์อุปกรณ์ใกล้เคียงแล้ว';
      this.emitState();
    }
  }

  async keepHostingInBackground(): Promise<void> {
    if (this.role !== 'host' || !this.roomCode) return;
    if (this.phase === 'HOSTING') {
      this.notice = 'ห้องยังเปิดอยู่ — เพื่อนที่เคยเข้าแล้วกดเข้าได้ทันทีไม่ต้องใส่รหัส';
      this.emitState();
      if (this.bluetoothEnabled) {
        await this.transport.startHosting({ displayName: this.myName, roomTag: this.roomTag }).catch(() => undefined);
      }
      return;
    }
    if (this.phase === 'LOBBY_READY' && this.activeEndpointId && this.authDone) {
      // Keep the live connection while Host visits the menu
      this.notice = 'ห้องยังเชื่อมต่ออยู่';
      this.emitState();
      return;
    }
    if (this.activeEndpointId && this.authDone) {
      await this.sendMsg('BYE', { reason: 'host_waiting' }).catch(() => undefined);
      await new Promise((r) => setTimeout(r, 90));
    }
    await this.reopenHostRoom('ห้องยังเปิดอยู่ — เพื่อนที่เคยเข้าแล้วกดเข้าได้ทันทีไม่ต้องใส่รหัส');
  }

  markMatchEnded(): void {
    if (this.phase === 'IDLE' || this.phase === 'HOSTING' || this.phase === 'DISCOVERING') return;
    if (this.pendingMove?.timer) {
      clearTimeout(this.pendingMove.timer);
      this.pendingMove.timer = null;
    }
    this.pendingMove = null;
    this.cancelSnapshotOverdueTimer();
    if (this.countdownTimer !== null) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
      this.countdownSec = 0;
    }
    if (this.waitingResponseFor !== 'REMATCH') {
      this.waitingResponseFor = null;
    }
    if (this.incomingRequest && this.incomingRequest.kind !== 'REMATCH') {
      this.incomingRequest = null;
    }

    if (this.phase === 'PAUSED_DISCONNECTED' || !this.activeEndpointId || !this.authDone) {
      if (this.role === 'host' && this.roomCode) {
        void this.reopenHostRoom('จบเกมแล้ว — ห้องยังเปิดรอเพื่อนอยู่');
        return;
      }
      this.phase = 'ENDED';
      this.notice = 'จบเกมแล้ว — กดกลับเข้าห้องได้ทันทีไม่ต้องใส่รหัส';
      this.emitState();
      return;
    }

    this.phase = 'ENDED';
    this.notice = null;
    this.emitState();
  }

  async returnToLobby(): Promise<void> {
    if (this.authDone && this.activeEndpointId && (this.phase === 'ENDED' || this.phase === 'ACTIVE' || this.phase === 'LOBBY_READY')) {
      if (this.phase !== 'LOBBY_READY') {
        await this.sendMsg('RETURN_LOBBY', {}).catch(() => undefined);
      }
      this.enterLobbyReadyState('กลับมาที่ห้องรอเล่นแล้ว (เชื่อมต่ออยู่)');
      this.cb.onReturnToLobby?.();
      return;
    }
    if (this.role === 'host' && this.roomCode) {
      await this.reopenHostRoom('ห้องยังเปิดอยู่ — รอเพื่อนกลับเข้ามา');
      this.cb.onReturnToLobby?.();
      return;
    }
    if (this.role === 'guest') {
      if (this.roomTag && this.getTrustedRoom(this.roomTag) && !this.peerLeft) {
        await this.quickRejoinTrusted(this.roomTag);
      } else {
        await this.startDiscovering(this.myName);
      }
      this.cb.onReturnToLobby?.();
    }
  }

  private enterLobbyReadyState(noticeMsg: string | null) {
    this.clearMatchTimersOnly();
    this.phase = 'LOBBY_READY';
    this.myReady = false;
    this.peerReady = false;
    this.waitingResponseFor = null;
    this.incomingRequest = null;
    this.isResumingReconnect = false;
    this.error = null;
    this.notice = noticeMsg;
    this.emitState();
  }

  updatePreGameConfig(patch: Partial<OnlineConfigPayload>) {
    if (this.role !== 'host') return;
    this.config = {
      ...this.config,
      ...patch,
      rev: this.config.rev + 1,
    };
    this.emitState();
    if (this.phase === 'LOBBY_READY') {
      void this.sendMsg('CONFIG', this.config);
      this.cb.onConfigSynced?.({ ...this.config }, this.isLocalWhite());
    }
  }

  toggleReady(ready?: boolean) {
    if (this.phase !== 'LOBBY_READY') return;
    this.myReady = ready ?? !this.myReady;
    this.emitState();
    void this.sendMsg('READY', { ready: this.myReady });
  }

  startMatch() {
    if (this.role !== 'host' || this.phase !== 'LOBBY_READY') return;
    this.enterActiveMatch(false);
    void this.sendMsg('START', { startAt: Date.now() });
    this.cb.onStartMatch?.({ ...this.config }, this.isLocalWhite(), false);
    this.persistCurrent();
  }

  private enterActiveMatch(resumed: boolean) {
    this.phase = 'ACTIVE';
    this.isResumingReconnect = false;
    this.peerLeft = false;
    this.waitingResponseFor = null;
    this.incomingRequest = null;
    this.lastRxAt = Date.now();
    this.startHeartbeat();
    this.emitState();
    if (resumed) {
      this.startResumeCountdown();
    }
  }

  private startResumeCountdown() {
    if (this.countdownTimer !== null) clearInterval(this.countdownTimer);
    this.countdownSec = 3;
    this.emitState();
    this.countdownTimer = setInterval(() => {
      if (this.countdownSec <= 1) {
        if (this.countdownTimer !== null) clearInterval(this.countdownTimer);
        this.countdownTimer = null;
        this.countdownSec = 0;
        this.emitState();
      } else {
        this.countdownSec--;
        this.emitState();
      }
    }, 1000);
  }

  private startHeartbeat() {
    if (this.pingTimer !== null) clearInterval(this.pingTimer);
    this.lastRxAt = Date.now();
    this.pingTimer = setInterval(() => {
      if (this.phase !== 'ACTIVE' && this.phase !== 'ENDED') return;
      const now = Date.now();
      if (now - this.lastRxAt > HEARTBEAT_TIMEOUT_MS) {
        this.transitionToPausedDisconnected('heartbeat_timeout');
        return;
      }
      void this.sendMsg('PING', { t: now });
    }, PING_INTERVAL_MS);
  }

  /** Exposed for deterministic tests */
  tickHeartbeatCheck(now = Date.now()) {
    if (this.phase !== 'ACTIVE' && this.phase !== 'ENDED') return;
    if (now - this.lastRxAt > HEARTBEAT_TIMEOUT_MS) {
      this.transitionToPausedDisconnected('heartbeat_timeout');
    } else {
      void this.sendMsg('PING', { t: now });
    }
  }

  sendCommittedMove(move: MovePayload) {
    if (this.phase !== 'ACTIVE') return;
    this.lastLocalOrRemoteMove = move;
    if (this.pendingMove?.timer) clearTimeout(this.pendingMove.timer);

    const scheduleRetry = () => {
      const timer = setTimeout(() => {
        if (this.phase !== 'ACTIVE' || !this.pendingMove) return;
        if (this.pendingMove.retries >= 2) return;
        this.pendingMove.retries++;
        void this.sendMsg('MOVE', this.pendingMove.move);
        scheduleRetry();
      }, MOVE_ACK_RETRY_MS);
      if (this.pendingMove) this.pendingMove.timer = timer;
    };

    this.pendingMove = { move, retries: 0, timer: null };
    void this.sendMsg('MOVE', move);
    scheduleRetry();
    this.persistCurrent();
  }

  requestSnapshotIfTurnOverdue() {
    if (this.phase !== 'ACTIVE') return;
    if (this.snapshotWaitTimer !== null) return;
    this.snapshotWaitTimer = setTimeout(() => {
      this.snapshotWaitTimer = null;
      if (this.phase === 'ACTIVE') {
        void this.sendMsg('SNAPSHOT_REQ', {});
      }
    }, 3000);
  }

  cancelSnapshotOverdueTimer() {
    if (this.snapshotWaitTimer !== null) {
      clearTimeout(this.snapshotWaitTimer);
      this.snapshotWaitTimer = null;
    }
  }

  requestSwapSides() {
    if (this.phase !== 'ACTIVE') return;
    const resumeInfo = this.cb.onGetResumeState?.();
    if (this.role === 'host' && resumeInfo && resumeInfo.plies === 0) {
      this.config = { ...this.config, hostWhite: !this.config.hostWhite, rev: this.config.rev + 1 };
      void this.sendMsg('CONFIG', this.config);
      this.cb.onConfigSynced?.({ ...this.config }, this.isLocalWhite());
      this.emitState();
      return;
    }
    const id = randomNonce(6);
    this.waitingResponseFor = 'SWAP';
    this.emitState();
    void this.sendMsg('SWAP_REQ', { id });
  }

  requestConfigChange(patch: Partial<OnlineConfigPayload>) {
    if (this.phase !== 'ACTIVE') return;
    const next: OnlineConfigPayload = {
      ...this.config,
      ...patch,
      rev: this.config.rev + 1,
    };
    const resumeInfo = this.cb.onGetResumeState?.();
    if (this.role === 'host' && resumeInfo && resumeInfo.plies === 0) {
      this.config = next;
      void this.sendMsg('CONFIG', next);
      this.cb.onConfigSynced?.({ ...next }, this.isLocalWhite());
      this.emitState();
      return;
    }
    const id = randomNonce(6);
    this.waitingResponseFor = 'CONFIG';
    this.emitState();
    void this.sendMsg('CONFIG_REQ', { id, config: next });
  }

  requestUndo() {
    if (this.phase !== 'ACTIVE') return;
    const id = randomNonce(6);
    this.waitingResponseFor = 'UNDO';
    this.emitState();
    void this.sendMsg('UNDO_REQ', { id });
  }

  offerDraw() {
    if (this.phase !== 'ACTIVE') return;
    const id = randomNonce(6);
    this.waitingResponseFor = 'DRAW';
    this.emitState();
    void this.sendMsg('DRAW_OFFER', { id });
  }

  requestRematch() {
    if (this.phase !== 'ACTIVE' && this.phase !== 'ENDED') return;
    // If peer already requested rematch at the same time, auto-accept so neither stalls
    if (this.incomingRequest?.kind === 'REMATCH') {
      this.waitingResponseFor = null;
      this.pendingRematchReqId = null;
      this.respondIncomingRequest(true);
      return;
    }
    const id = randomNonce(6);
    this.waitingResponseFor = 'REMATCH';
    this.pendingRematchReqId = id;
    this.emitState();
    void this.sendMsg('REMATCH_REQ', { id });
  }

  respondIncomingRequest(ok: boolean) {
    const req = this.incomingRequest;
    if (!req) return;
    this.incomingRequest = null;
    switch (req.kind) {
      case 'SWAP':
        void this.sendMsg('SWAP_RES', { id: req.id, ok });
        if (ok) {
          this.config = { ...this.config, hostWhite: !this.config.hostWhite, rev: this.config.rev + 1 };
          this.cb.onConfigSynced?.({ ...this.config }, this.isLocalWhite());
          this.persistCurrent();
        }
        break;
      case 'UNDO':
        void this.sendMsg('UNDO_RES', { id: req.id, ok });
        if (ok) {
          this.cb.onRemoteUndo?.();
          this.persistCurrent();
        }
        break;
      case 'DRAW':
        void this.sendMsg('DRAW_RES', { id: req.id, ok });
        if (ok) {
          this.cb.onRemoteDrawAccepted?.();
        }
        break;
      case 'CONFIG':
        if (req.config) {
          void this.sendMsg('CONFIG_RES', { id: req.id, config: req.config, ok });
          if (ok) {
            this.config = { ...req.config };
            this.cb.onConfigSynced?.({ ...this.config }, this.isLocalWhite());
            this.persistCurrent();
          }
        }
        break;
      case 'REMATCH':
        void this.sendMsg('REMATCH_RES', { id: req.id, ok });
        if (ok) {
          this.config = { ...this.config, hostWhite: !this.config.hostWhite, rev: this.config.rev + 1 };
          this.enterActiveMatch(false);
          this.cb.onRemoteRematchAccepted?.({ ...this.config }, this.isLocalWhite());
          return;
        }
        break;
    }
    this.emitState();
  }

  sendResign(resigningSideWhite: boolean) {
    if (this.phase === 'ACTIVE') {
      void this.sendMsg('RESIGN', { sideWhite: resigningSideWhite });
    }
  }

  async closeRoom(): Promise<void> {
    if (
      this.activeEndpointId &&
      this.authDone &&
      (this.phase === 'ACTIVE' ||
        this.phase === 'LOBBY_READY' ||
        this.phase === 'ENDED' ||
        this.phase === 'PAUSED_DISCONNECTED')
    ) {
      await this.sendMsg('BYE', { reason: this.role === 'host' ? 'room_closed' : 'guest_left' }).catch(() => undefined);
      await new Promise((r) => setTimeout(r, 90));
    }
    await this.resetToIdle();
  }

  async leaveMatch(): Promise<void> {
    await this.closeRoom();
  }

  private persistCurrent() {
    const meta = this.getSavedMeta();
    if (meta) {
      this.cb.onPersistNeeded?.(meta, { ...this.config });
    }
  }

  private handlePostMatchLinkDrop(reason: string) {
    if (this.role === 'host' && this.roomCode) {
      const msg =
        reason === 'peer_left' || reason === 'guest_left' || reason === 'user_left'
          ? 'เพื่อนออกจากกระดานแล้ว — ห้องยังเปิดรออยู่ (เข้าได้ไม่ต้องใส่รหัส)'
          : 'การเชื่อมต่อหลุดหลังจบเกม — ห้องยังเปิดรอเพื่อนอยู่';
      void this.reopenHostRoom(msg);
      return;
    }
    this.clearTimers();
    this.activeEndpointId = null;
    this.connectingEndpointId = null;
    this.waitingResponseFor = null;
    this.incomingRequest = null;
    this.authDone = false;
    this.peerHelloOk = false;
    if (reason === 'room_closed') {
      this.peerLeft = true;
      this.notice = 'ผู้สร้างห้องปิดห้องแล้ว';
    } else if (reason === 'host_waiting') {
      this.peerLeft = false;
      this.notice = 'ผู้สร้างห้องพักอยู่หน้าเมนู — ห้องยังเปิดอยู่ กดกลับเข้าห้องได้ทันที';
    } else {
      this.peerLeft = false;
      this.notice = 'การเชื่อมต่อหลุด — กดกลับเข้าห้องได้ทันทีโดยไม่ต้องใส่รหัส';
    }
    this.emitState();
  }

  private transitionToPausedDisconnected(reason: string) {
    if (this.suppressNextLocalDisconnect) return;
    if (
      this.phase === 'PAUSED_DISCONNECTED' ||
      this.phase === 'IDLE' ||
      this.phase === 'HOSTING' ||
      this.phase === 'DISCOVERING'
    ) {
      return;
    }
    if (this.phase === 'ENDED') {
      this.handlePostMatchLinkDrop(reason);
      return;
    }
    if (this.phase === 'LOBBY_READY' || this.phase === 'HANDSHAKE' || this.phase === 'CONNECTING') {
      const wasAuthFail = reason === 'auth_failed';
      if (this.role === 'host' && this.roomCode) {
        this.error = wasAuthFail ? this.error : null;
        this.notice =
          reason === 'guest_left' || reason === 'peer_left' || reason === 'user_left'
            ? 'เพื่อนออกจากห้อง — ห้องยังเปิดรออยู่'
            : this.phase === 'LOBBY_READY'
              ? 'การเชื่อมต่อหลุด — ห้องยังเปิดรอเพื่อนอยู่'
              : null;
        this.clearTimers();
        this.activeEndpointId = null;
        this.connectingEndpointId = null;
        this.myReady = false;
        this.peerReady = false;
        this.authDone = false;
        this.peerHelloOk = false;
        this.pendingNonceA = '';
        this.receivedNonceA = null;
        this.guard.resetSeqOnly();
        this.phase = 'HOSTING';
        this.emitState();
        if (this.bluetoothEnabled) {
          void this.transport.startHosting({ displayName: this.myName, roomTag: this.roomTag }).catch(() => undefined);
        }
      } else {
        this.clearTimers();
        this.activeEndpointId = null;
        this.connectingEndpointId = null;
        this.myReady = false;
        this.peerReady = false;
        this.authDone = false;
        this.peerHelloOk = false;
        this.pendingNonceA = '';
        this.receivedNonceA = null;
        this.guard.resetSeqOnly();
        if (reason === 'room_closed') {
          this.peerLeft = true;
          this.notice = 'ผู้สร้างห้องปิดห้องแล้ว';
        } else if (reason === 'host_waiting') {
          this.peerLeft = false;
          this.notice = 'ผู้สร้างห้องพักอยู่หน้าเมนู — ห้องยังเปิดอยู่ แตะเข้าได้ทันที';
        } else if (!wasAuthFail && !this.error) {
          this.error = 'การเชื่อมต่อหลุด';
        }
        this.phase = 'DISCOVERING';
        this.emitState();
        void this.transport.startDiscovery().catch(() => undefined);
      }
      return;
    }
    this.clearTimers();
    this.activeEndpointId = null;
    this.connectingEndpointId = null;
    this.isResumingReconnect = true;
    this.phase = 'PAUSED_DISCONNECTED';
    this.notice = reason === 'peer_left' || reason === 'room_closed' || reason === 'guest_left'
      ? 'เพื่อนออกจากเกม'
      : 'การเชื่อมต่อหลุด — กำลังรอเพื่อนกลับมา…';
    if (reason === 'peer_left' || reason === 'room_closed' || reason === 'guest_left') {
      this.peerLeft = true;
    }
    this.persistCurrent();
    this.emitState();
    if (!this.peerLeft) {
      void this.triggerPausedReconnect();
    }
  }

  private handleTransportEvent(ev: TransportEvent) {
    switch (ev.type) {
      case 'endpointFound':
        this.endpoints.set(ev.endpoint.endpointId, ev.endpoint);
        this.emitState();
        if (
          this.phase === 'PAUSED_DISCONNECTED' &&
          this.role === 'guest' &&
          ev.endpoint.roomTag === this.roomTag &&
          !this.connectingEndpointId
        ) {
          this.connectingEndpointId = ev.endpoint.endpointId;
          void this.transport.stopDiscovery().catch(() => undefined);
          void this.transport.connect(ev.endpoint.endpointId).catch(() => {
            this.connectingEndpointId = null;
          });
        } else if (
          this.phase === 'DISCOVERING' &&
          this.role === 'guest' &&
          this.autoJoinRoomTag &&
          ev.endpoint.roomTag === this.autoJoinRoomTag &&
          !this.connectingEndpointId
        ) {
          void this.joinRoomTrusted(ev.endpoint.endpointId, ev.endpoint.roomTag);
        }
        break;

      case 'endpointLost':
        this.endpoints.delete(ev.endpointId);
        this.emitState();
        break;

      case 'connectionRequest':
        this.handleConnectionRequest(ev.info);
        break;

      case 'connected':
        this.onTransportConnected(ev.endpointId, ev.displayName);
        break;

      case 'disconnected':
        if (ev.endpointId && this.activeEndpointId && ev.endpointId !== this.activeEndpointId) return;
        this.transitionToPausedDisconnected(ev.reason || 'link_lost');
        break;

      case 'message':
        this.handleIncomingRaw(ev.text);
        break;

      case 'bandwidthChanged':
        this.bandwidth = ev.quality;
        this.emitState();
        break;

      case 'adapterState':
        this.bluetoothEnabled = ev.bluetoothEnabled;
        if (this.role === 'host' && this.phase === 'HOSTING' && this.roomCode) {
          if (!ev.bluetoothEnabled) {
            this.notice = 'บลูทูธถูกปิด — เปิดบลูทูธเพื่อให้เพื่อนเข้าห้องได้';
          } else {
            this.notice = null;
            void this.transport.startHosting({ displayName: this.myName, roomTag: this.roomTag }).catch(() => undefined);
          }
        }
        this.emitState();
        break;

      case 'error':
        this.error = ev.error.message || ev.error.statusName;
        this.emitState();
        break;
    }
  }

  private handleConnectionRequest(info: ConnectionRequestInfo) {
    // Enforce strict 1v1: reject second connection when already active or handshaking
    if (
      (this.phase === 'HANDSHAKE' ||
        this.phase === 'LOBBY_READY' ||
        this.phase === 'ACTIVE' ||
        this.phase === 'ENDED') &&
      this.activeEndpointId !== info.endpointId
    ) {
      void this.transport.rejectConnection(info.endpointId);
      return;
    }
    if (this.role === 'host') {
      if (this.phase === 'HOSTING' || this.phase === 'PAUSED_DISCONNECTED') {
        this.connectingEndpointId = info.endpointId;
        void this.transport.acceptConnection(info.endpointId);
      } else {
        void this.transport.rejectConnection(info.endpointId);
      }
    } else if (this.role === 'guest') {
      if (this.connectingEndpointId === info.endpointId) {
        void this.transport.acceptConnection(info.endpointId);
      } else {
        void this.transport.rejectConnection(info.endpointId);
      }
    }
  }

  private onTransportConnected(endpointId: string, displayName: string) {
    this.activeEndpointId = endpointId;
    this.connectingEndpointId = null;
    if (this.role === 'host') {
      void this.transport.stopHosting().catch(() => undefined);
    } else {
      void this.transport.stopDiscovery().catch(() => undefined);
    }
    this.guard.resetSeqOnly();
    this.peerHelloOk = false;
    this.authDone = false;
    this.peerResumeInfo = null;
    this.pendingNonceA = '';
    this.receivedNonceA = null;
    if (!this.isResumingReconnect) {
      this.peerName = sanitizePeerName(displayName);
    } else {
      this.peerName = this.peerName || sanitizePeerName(displayName);
    }
    this.phase = 'HANDSHAKE';
    this.error = null;
    this.emitState();

    if (this.handshakeTimer !== null) clearTimeout(this.handshakeTimer);
    this.handshakeTimer = setTimeout(() => {
      if (this.phase === 'HANDSHAKE') {
        this.error = 'หมดเวลายืนยันตัวตน (10 วินาที)';
        void this.transport.disconnect().catch(() => undefined);
      }
    }, HANDSHAKE_TIMEOUT_MS);

    const resumeState = this.isResumingReconnect ? this.cb.onGetResumeState?.() : undefined;
    void this.sendMsg('HELLO', {
      app: PROTOCOL_APP_ID,
      proto: PROTOCOL_VERSION,
      name: this.myName,
      sessionId: this.sessionId || undefined,
      resume: resumeState ? { plies: resumeState.plies, posKey: resumeState.posKey } : undefined,
    });
  }

  private handleIncomingRaw(raw: string) {
    this.lastRxAt = Date.now();
    const res = this.guard.ingest(raw);
    if (res.status === 'duplicate') return;
    if (res.status === 'malformed' || res.status === 'rate_limited') {
      if (res.disconnect) {
        this.error = 'ได้รับข้อมูลผิดรูปแบบติดต่อกัน ระบบตัดการเชื่อมต่อเพื่อความปลอดภัย';
        void this.transport.disconnect().catch(() => undefined);
      }
      return;
    }

    const env = res.env;
    if (res.gap && this.phase === 'ACTIVE' && env.t !== 'SNAPSHOT') {
      void this.sendMsg('SNAPSHOT_REQ', {});
    }

    switch (env.t) {
      case 'PING':
        void this.sendMsg('PONG', { t: (env.p as PayloadMap['PING']).t });
        return;
      case 'PONG':
        return;
      case 'HELLO':
        void this.handleHello(env.p as PayloadMap['HELLO']);
        return;
      case 'AUTH1':
        void this.handleAuth1(env.p as PayloadMap['AUTH1']);
        return;
      case 'AUTH2':
        void this.handleAuth2(env.p as PayloadMap['AUTH2']);
        return;
      case 'AUTH_OK':
        this.handleAuthOk(env.p as PayloadMap['AUTH_OK']);
        return;
      case 'AUTH_FAIL':
        this.handleAuthFail(env.p as PayloadMap['AUTH_FAIL']);
        return;
    }

    if (!this.authDone) return;

    switch (env.t) {
      case 'CONFIG': {
        const cfg = env.p as PayloadMap['CONFIG'];
        if (cfg.rev >= this.config.rev || this.phase === 'LOBBY_READY') {
          this.config = { ...cfg };
          this.cb.onConfigSynced?.({ ...this.config }, this.isLocalWhite());
          this.emitState();
        }
        break;
      }
      case 'READY':
        this.peerReady = (env.p as PayloadMap['READY']).ready;
        this.emitState();
        break;
      case 'START':
        if (this.phase === 'LOBBY_READY') {
          this.enterActiveMatch(false);
          this.cb.onStartMatch?.({ ...this.config }, this.isLocalWhite(), false);
          this.persistCurrent();
        }
        break;
      case 'RETURN_LOBBY':
        this.enterLobbyReadyState('กลับมาที่ห้องรอเล่นแล้ว (เชื่อมต่ออยู่)');
        this.cb.onReturnToLobby?.();
        break;
      case 'MOVE':
        this.handleIncomingMove(env.p as PayloadMap['MOVE']);
        break;
      case 'MOVE_ACK': {
        const ack = env.p as PayloadMap['MOVE_ACK'];
        if (this.pendingMove && this.pendingMove.move.ply === ack.ply && this.pendingMove.move.key === ack.key) {
          if (this.pendingMove.timer) clearTimeout(this.pendingMove.timer);
          this.pendingMove = null;
        }
        break;
      }
      case 'SNAPSHOT_REQ': {
        const snap = this.cb.onGetSnapshot?.();
        if (snap) void this.sendMsg('SNAPSHOT', { game: snap });
        break;
      }
      case 'SNAPSHOT': {
        const snapMsg = env.p as PayloadMap['SNAPSHOT'];
        this.cancelSnapshotOverdueTimer();
        if (this.cb.onApplySnapshot?.(snapMsg.game)) {
          this.notice = 'ซิงก์เกมใหม่เรียบร้อย';
          if (this.phase === 'PAUSED_DISCONNECTED' || this.phase === 'HANDSHAKE') {
            this.enterActiveMatch(true);
          } else {
            this.emitState();
          }
          this.persistCurrent();
        }
        break;
      }
      case 'SWAP_REQ':
        this.incomingRequest = { id: (env.p as PayloadMap['SWAP_REQ']).id, kind: 'SWAP' };
        this.emitState();
        break;
      case 'SWAP_RES': {
        const r = env.p as PayloadMap['SWAP_RES'];
        this.waitingResponseFor = null;
        if (r.ok) {
          this.config = { ...this.config, hostWhite: !this.config.hostWhite, rev: this.config.rev + 1 };
          this.cb.onConfigSynced?.({ ...this.config }, this.isLocalWhite());
          this.notice = 'สลับฝั่งเรียบร้อย';
          this.persistCurrent();
        } else {
          this.notice = 'เพื่อนปฏิเสธการสลับฝั่ง';
        }
        this.emitState();
        break;
      }
      case 'UNDO_REQ':
        this.incomingRequest = { id: (env.p as PayloadMap['UNDO_REQ']).id, kind: 'UNDO' };
        this.emitState();
        break;
      case 'UNDO_RES': {
        const r = env.p as PayloadMap['UNDO_RES'];
        this.waitingResponseFor = null;
        if (r.ok) {
          this.cb.onRemoteUndo?.();
          this.notice = 'ย้อนตาเรียบร้อย';
          this.persistCurrent();
        } else {
          this.notice = 'เพื่อนปฏิเสธการย้อนตา';
        }
        this.emitState();
        break;
      }
      case 'DRAW_OFFER':
        this.incomingRequest = { id: (env.p as PayloadMap['DRAW_OFFER']).id, kind: 'DRAW' };
        this.emitState();
        break;
      case 'DRAW_RES': {
        const r = env.p as PayloadMap['DRAW_RES'];
        this.waitingResponseFor = null;
        if (r.ok) {
          this.cb.onRemoteDrawAccepted?.();
        } else {
          this.notice = 'เพื่อนปฏิเสธข้อเสนอเสมอ';
        }
        this.emitState();
        break;
      }
      case 'CONFIG_REQ': {
        const req = env.p as PayloadMap['CONFIG_REQ'];
        this.incomingRequest = { id: req.id, kind: 'CONFIG', config: req.config };
        this.emitState();
        break;
      }
      case 'CONFIG_RES': {
        const r = env.p as PayloadMap['CONFIG_RES'];
        this.waitingResponseFor = null;
        if (r.ok) {
          this.config = { ...r.config };
          this.cb.onConfigSynced?.({ ...this.config }, this.isLocalWhite());
          this.notice = 'อัปเดตกติกา/เวลาแล้ว';
          this.persistCurrent();
        } else {
          this.notice = 'เพื่อนปฏิเสธการเปลี่ยนตั้งค่า';
        }
        this.emitState();
        break;
      }
      case 'REMATCH_REQ':
        if (this.waitingResponseFor === 'REMATCH') {
          // Both players requested rematch simultaneously -> start immediately once
          this.waitingResponseFor = null;
          this.pendingRematchReqId = null;
          this.incomingRequest = { id: (env.p as PayloadMap['REMATCH_REQ']).id, kind: 'REMATCH' };
          this.respondIncomingRequest(true);
        } else {
          this.incomingRequest = { id: (env.p as PayloadMap['REMATCH_REQ']).id, kind: 'REMATCH' };
          this.emitState();
        }
        break;
      case 'REMATCH_RES': {
        const r = env.p as PayloadMap['REMATCH_RES'];
        if (this.waitingResponseFor !== 'REMATCH' || r.id !== this.pendingRematchReqId) {
          break;
        }
        this.waitingResponseFor = null;
        this.pendingRematchReqId = null;
        if (r.ok) {
          this.config = { ...this.config, hostWhite: !this.config.hostWhite, rev: this.config.rev + 1 };
          this.enterActiveMatch(false);
          this.cb.onRemoteRematchAccepted?.({ ...this.config }, this.isLocalWhite());
          return;
        }
        this.notice = 'เพื่อนยังไม่พร้อมแข่งใหม่';
        this.emitState();
        break;
      }
      case 'RESIGN': {
        const p = env.p as PayloadMap['RESIGN'];
        const resignWhite = p.sideWhite ?? !this.isLocalWhite();
        this.cb.onRemoteResign?.(resignWhite);
        break;
      }
      case 'BYE': {
        const byeReason = (env.p as PayloadMap['BYE']).reason || 'peer_left';
        if (this.phase === 'ENDED' || this.phase === 'LOBBY_READY') {
          if (this.role === 'host') {
            this.transitionToPausedDisconnected(byeReason);
          } else {
            this.transitionToPausedDisconnected(byeReason);
          }
        } else {
          this.transitionToPausedDisconnected('peer_left');
        }
        break;
      }
    }
  }

  private async handleHello(p: PayloadMap['HELLO']) {
    if (p.app !== PROTOCOL_APP_ID || p.proto !== PROTOCOL_VERSION) {
      this.error = 'เวอร์ชันแอปไม่ตรงกัน กรุณาอัปเดตให้เหมือนกัน';
      this.emitState();
      await this.transport.disconnect().catch(() => undefined);
      return;
    }
    if (this.isResumingReconnect && this.sessionId && p.sessionId && p.sessionId !== this.sessionId) {
      this.error = 'เซสชันเกมไม่ตรงกัน (อาจเป็นเกมอื่น)';
      this.emitState();
      await this.transport.disconnect().catch(() => undefined);
      return;
    }
    this.peerName = sanitizePeerName(p.name);
    this.peerResumeInfo = p.resume ? { ...p.resume } : null;
    this.peerHelloOk = true;
    this.emitState();

    if (this.role === 'host') {
      this.pendingNonceA = randomNonce(12);
      await this.sendMsg('AUTH1', { nonceA: this.pendingNonceA });
    } else if (this.role === 'guest') {
      await this.maybeSendAuth2();
    }
  }

  private async handleAuth1(p: PayloadMap['AUTH1']) {
    if (this.role !== 'guest') return;
    this.receivedNonceA = p.nonceA;
    await this.maybeSendAuth2();
  }

  private async maybeSendAuth2() {
    if (this.role !== 'guest' || !this.peerHelloOk || !this.receivedNonceA) return;
    const nonceA = this.receivedNonceA;
    this.receivedNonceA = null;
    const nonceB = randomNonce(12);
    const mac = await hmacSha256Hex(this.codeHash, `${nonceA}|${nonceB}|${this.myName}`);
    await this.sendMsg('AUTH2', { nonceB, mac });
  }

  private async handleAuth2(p: PayloadMap['AUTH2']) {
    if (this.role !== 'host' || !this.peerHelloOk || !this.pendingNonceA) return;
    const expected = await hmacSha256Hex(this.codeHash, `${this.pendingNonceA}|${p.nonceB}|${this.peerName}`);
    if (!constantTimeEqual(expected, p.mac)) {
      const failedEndpoint = this.activeEndpointId;
      await this.sendMsg('AUTH_FAIL', { reason: 'รหัสไม่ถูกต้อง' });
      this.error = 'มีเครื่องพยายามเข้าห้องด้วยรหัสไม่ถูกต้อง';
      this.emitState();
      setTimeout(() => {
        if (this.activeEndpointId && this.activeEndpointId === failedEndpoint && !this.authDone) {
          void this.transport.disconnect().catch(() => undefined);
        }
      }, 250);
      return;
    }
    this.authDone = true;
    if (this.handshakeTimer !== null) {
      clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
    await this.sendMsg('AUTH_OK', { sessionId: this.sessionId });
    this.completeHandshake();
  }

  private handleAuthOk(p: PayloadMap['AUTH_OK']) {
    if (this.role !== 'guest') return;
    this.sessionId = p.sessionId;
    this.wrongAttempts = 0;
    this.usedTrustedAutoAuth = false;
    this.authDone = true;
    this.rememberTrustedRoom(p.sessionId);
    if (this.handshakeTimer !== null) {
      clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
    this.completeHandshake();
  }

  private handleAuthFail(p: PayloadMap['AUTH_FAIL']) {
    if (this.role !== 'guest') return;
    if (this.usedTrustedAutoAuth) {
      this.usedTrustedAutoAuth = false;
      if (this.roomTag) {
        this.trustedRooms.delete(this.roomTag);
        OnlineStore.removeTrustedRoom(this.roomTag);
      }
      this.error = 'รหัสห้องเปลี่ยนแล้ว กรุณากรอกรหัส 6 หลักใหม่';
      this.emitState();
      void this.transport.disconnect().catch(() => undefined);
      return;
    }
    this.wrongAttempts++;
    if (this.wrongAttempts >= MAX_WRONG_ATTEMPTS) {
      this.lockoutUntilMs = Date.now() + LOCKOUT_DURATION_MS;
      this.error = 'รหัสไม่ถูกต้อง 5 ครั้ง กรุณารอ 30 วินาที';
    } else {
      this.error = `${p.reason || 'รหัสไม่ถูกต้อง'} (เหลือโอกาสอีก ${MAX_WRONG_ATTEMPTS - this.wrongAttempts} ครั้ง)`;
    }
    this.emitState();
    void this.transport.disconnect().catch(() => undefined);
  }

  private completeHandshake() {
    if (this.isResumingReconnect && this.peerResumeInfo) {
      const local = this.cb.onGetResumeState?.();
      if (local) {
        const diff = local.plies - this.peerResumeInfo.plies;
        if (diff === 0 && local.posKey === this.peerResumeInfo.posKey) {
          this.notice = 'เชื่อมต่อกลับสำเร็จ กำลังเริ่มต่อ…';
          this.enterActiveMatch(true);
          return;
        }
        if (diff === 1 && local.lastMove && local.lastMove.ply === local.plies) {
          this.notice = 'กำลังซิงก์ตาเดินล่าสุด…';
          void this.sendMsg('MOVE', local.lastMove);
          this.enterActiveMatch(true);
          return;
        }
        if (diff === -1) {
          // Wait for peer's missing MOVE or fallback to snapshot
          this.notice = 'กำลังรับตาเดินล่าสุดจากเพื่อน…';
          this.phase = 'ACTIVE';
          this.isResumingReconnect = false;
          this.startHeartbeat();
          this.emitState();
          if (this.role === 'host') {
            this.requestSnapshotIfTurnOverdue();
          }
          return;
        }
        // Diff > 1 or posKey diverged -> Host authoritative snapshot
        this.notice = 'ซิงก์เกมใหม่เรียบร้อย';
        if (this.role === 'host') {
          const snap = this.cb.onGetSnapshot?.();
          if (snap) void this.sendMsg('SNAPSHOT', { game: snap });
          this.enterActiveMatch(true);
        } else {
          void this.sendMsg('SNAPSHOT_REQ', {});
          this.emitState();
        }
        return;
      }
    }

    this.phase = 'LOBBY_READY';
    this.myReady = false;
    this.peerReady = false;
    this.peerLeft = false;
    this.notice = null;
    this.emitState();
    if (this.role === 'host') {
      void this.sendMsg('CONFIG', this.config);
    }
  }

  private handleIncomingMove(move: MovePayload) {
    this.cancelSnapshotOverdueTimer();
    if (!this.cb.onIncomingMove) return;
    const res = this.cb.onIncomingMove(move);
    if (res.ok && res.key === move.key) {
      this.lastLocalOrRemoteMove = move;
      void this.sendMsg('MOVE_ACK', { ply: move.ply, key: move.key });
      this.persistCurrent();
      if (this.countdownSec === 0 && this.phase === 'PAUSED_DISCONNECTED') {
        this.enterActiveMatch(true);
      }
    } else {
      // Invalid or desynced -> never trust unverified move, ask for snapshot
      void this.sendMsg('SNAPSHOT_REQ', {});
    }
  }
}
