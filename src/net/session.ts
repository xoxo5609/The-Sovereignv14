import {
  computeRoomTag,
  constantTimeEqual,
  deriveCodeHash,
  generateRoomCode,
  hmacSha256Hex,
  randomNonce,
  randomSessionId,
} from './crypto';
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
  TransportErrorPayload,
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
    this.unsubTransport = this.transport.subscribe((ev) => this.handleTransportEvent(ev));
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
    };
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

  async startDiscovering(displayName: string): Promise<void> {
    await this.resetToIdle();
    this.role = 'guest';
    this.myName = sanitizePeerName(displayName);
    this.phase = 'DISCOVERING';
    this.error = null;
    this.notice = null;
    this.endpoints.clear();
    this.emitState();
    await this.transport.startDiscovery();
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
    this.error = null;
    this.connectingEndpointId = endpointId;
    this.phase = 'CONNECTING';
    this.emitState();
    try {
      await this.transport.stopDiscovery();
      await this.transport.connect(endpointId);
      return true;
    } catch (e) {
      this.connectingEndpointId = null;
      this.phase = 'DISCOVERING';
      this.error = 'ไม่สามารถเชื่อมต่อห้องได้ กรุณาลองใหม่';
      this.emitState();
      await this.transport.startDiscovery().catch(() => undefined);
      return false;
    }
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
    }
  }

  async resetToIdle(): Promise<void> {
    this.clearTimers();
    await this.transport.disconnect().catch(() => undefined);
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
    this.endpoints.clear();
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
      if (this.phase !== 'ACTIVE') return;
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
    if (this.phase !== 'ACTIVE') return;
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
    const id = randomNonce(6);
    this.waitingResponseFor = 'REMATCH';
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
          this.phase = 'ACTIVE';
          this.cb.onRemoteRematchAccepted?.({ ...this.config }, this.isLocalWhite());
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

  async leaveMatch(): Promise<void> {
    if (this.phase === 'ACTIVE' || this.phase === 'LOBBY_READY' || this.phase === 'PAUSED_DISCONNECTED') {
      await this.sendMsg('BYE', { reason: 'user_left' }).catch(() => undefined);
    }
    await this.resetToIdle();
  }

  private persistCurrent() {
    const meta = this.getSavedMeta();
    if (meta) {
      this.cb.onPersistNeeded?.(meta, { ...this.config });
    }
  }

  private transitionToPausedDisconnected(reason: string) {
    if (this.phase === 'PAUSED_DISCONNECTED' || this.phase === 'ENDED' || this.phase === 'IDLE') return;
    if (this.phase === 'LOBBY_READY' || this.phase === 'HANDSHAKE') {
      this.error = reason === 'auth_failed' ? this.error : 'การเชื่อมต่อหลุด';
      if (this.role === 'host') {
        this.activeEndpointId = null;
        this.phase = 'HOSTING';
        this.emitState();
        void this.transport.startHosting({ displayName: this.myName, roomTag: this.roomTag }).catch(() => undefined);
      } else {
        this.activeEndpointId = null;
        this.connectingEndpointId = null;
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
    this.notice = reason === 'peer_left' ? 'เพื่อนออกจากเกม' : 'การเชื่อมต่อหลุด — กำลังรอเพื่อนกลับมา…';
    if (reason === 'peer_left') this.peerLeft = true;
    this.persistCurrent();
    this.emitState();
    if (reason !== 'peer_left') {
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

      case 'error':
        this.error = ev.error.message || ev.error.statusName;
        this.emitState();
        break;
    }
  }

  private handleConnectionRequest(info: ConnectionRequestInfo) {
    // Enforce strict 1v1: reject second connection when already active or handshaking
    if (
      (this.phase === 'HANDSHAKE' || this.phase === 'LOBBY_READY' || this.phase === 'ACTIVE') &&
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
    this.peerName = this.peerName || sanitizePeerName(displayName);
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
        this.incomingRequest = { id: (env.p as PayloadMap['REMATCH_REQ']).id, kind: 'REMATCH' };
        this.emitState();
        break;
      case 'REMATCH_RES': {
        const r = env.p as PayloadMap['REMATCH_RES'];
        this.waitingResponseFor = null;
        if (r.ok) {
          this.config = { ...this.config, hostWhite: !this.config.hostWhite, rev: this.config.rev + 1 };
          this.phase = 'ACTIVE';
          this.cb.onRemoteRematchAccepted?.({ ...this.config }, this.isLocalWhite());
        } else {
          this.notice = 'เพื่อนยังไม่พร้อมแข่งใหม่';
        }
        this.emitState();
        break;
      }
      case 'RESIGN': {
        const p = env.p as PayloadMap['RESIGN'];
        const resignWhite = p.sideWhite ?? !this.isLocalWhite();
        this.cb.onRemoteResign?.(resignWhite);
        break;
      }
      case 'BYE':
        this.transitionToPausedDisconnected('peer_left');
        break;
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
    this.authDone = true;
    if (this.handshakeTimer !== null) {
      clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
    this.completeHandshake();
  }

  private handleAuthFail(p: PayloadMap['AUTH_FAIL']) {
    if (this.role !== 'guest') return;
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
