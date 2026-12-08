import { APP_VERSION } from '../engine/prefs';
import {
  DeviceDiagnosticInfo,
  formatAdName,
  MAX_PAYLOAD_BYTES,
  parseAdName,
  PermissionCheckResult,
  StartHostingOptions,
  Transport,
  TransportEvent,
  TransportListener,
  utf8ByteLength,
} from './transport';

const CHANNEL_NAME = 'sovereign-dev-link-v1';

type DevWire =
  | { kind: 'BEACON'; from: string; rawName: string }
  | { kind: 'BYE_BEACON'; from: string }
  | { kind: 'DISCOVER_PING'; from: string }
  | { kind: 'CONNECT_REQ'; from: string; to: string; rawName: string; token: string }
  | { kind: 'CONNECT_ACCEPT'; from: string; to: string; rawName: string }
  | { kind: 'CONNECT_REJECT'; from: string; to: string }
  | { kind: 'DATA'; from: string; to: string; text: string }
  | { kind: 'DISCONNECT'; from: string; to: string; reason: string };

/**
 * BroadcastChannel-backed Transport so two browser tabs on the same origin
 * can test room discovery, authentication, gameplay, disconnects, and diagnostics.
 */
export class DevTransport implements Transport {
  readonly kind = 'dev' as const;
  private tabId = `tab_${Math.random().toString(36).slice(2, 10)}`;
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<TransportListener>();
  private hosting = false;
  private discovering = false;
  private adRawName = '';
  private peerId: string | null = null;
  private pendingPeerId: string | null = null;
  private beaconTimer: number | null = null;
  private gcTimer: number | null = null;
  private seenEndpoints = new Map<string, { rawName: string; lastSeen: number }>();

  constructor() {
    if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (ev: MessageEvent<DevWire>) => this.handleWire(ev.data);
      this.channel = ch;
      window.addEventListener('beforeunload', () => {
        if (this.peerId) {
          this.post({ kind: 'DISCONNECT', from: this.tabId, to: this.peerId, reason: 'tab_closed' });
        }
        if (this.hosting) {
          this.post({ kind: 'BYE_BEACON', from: this.tabId });
        }
      });
    }
  }

  subscribe(listener: TransportListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(ev: TransportEvent) {
    for (const fn of this.listeners) fn(ev);
  }

  private post(msg: DevWire) {
    this.channel?.postMessage(msg);
  }

  private handleWire(msg: DevWire) {
    if (!msg || typeof msg !== 'object' || msg.from === this.tabId) return;
    switch (msg.kind) {
      case 'DISCOVER_PING':
        if (this.hosting) {
          this.post({ kind: 'BEACON', from: this.tabId, rawName: this.adRawName });
        }
        break;
      case 'BEACON': {
        if (!this.discovering) return;
        const parsed = parseAdName(msg.rawName);
        const existed = this.seenEndpoints.has(msg.from);
        this.seenEndpoints.set(msg.from, { rawName: msg.rawName, lastSeen: Date.now() });
        if (!existed) {
          this.emit({
            type: 'endpointFound',
            endpoint: {
              endpointId: msg.from,
              rawName: msg.rawName,
              displayName: parsed.displayName,
              roomTag: parsed.roomTag,
              isSovereign: parsed.isSovereign,
            },
          });
        }
        break;
      }
      case 'BYE_BEACON':
        if (this.seenEndpoints.delete(msg.from)) {
          this.emit({ type: 'endpointLost', endpointId: msg.from });
        }
        break;
      case 'CONNECT_REQ':
        if (msg.to !== this.tabId) return;
        if (!this.hosting || this.peerId) {
          this.post({ kind: 'CONNECT_REJECT', from: this.tabId, to: msg.from });
          return;
        }
        this.pendingPeerId = msg.from;
        this.emit({
          type: 'connectionRequest',
          info: {
            endpointId: msg.from,
            rawName: msg.rawName,
            displayName: parseAdName(msg.rawName).displayName,
            authToken: msg.token,
            isIncoming: true,
          },
        });
        break;
      case 'CONNECT_ACCEPT':
        if (msg.to !== this.tabId || this.pendingPeerId !== msg.from) return;
        this.peerId = msg.from;
        this.pendingPeerId = null;
        this.emit({
          type: 'connected',
          endpointId: msg.from,
          rawName: msg.rawName,
          displayName: parseAdName(msg.rawName).displayName,
        });
        break;
      case 'CONNECT_REJECT':
        if (msg.to !== this.tabId) return;
        if (this.pendingPeerId === msg.from) {
          this.pendingPeerId = null;
          this.emit({ type: 'disconnected', endpointId: msg.from, reason: 'rejected' });
        }
        break;
      case 'DATA':
        if (msg.to !== this.tabId || this.peerId !== msg.from) return;
        this.emit({ type: 'message', endpointId: msg.from, text: msg.text });
        break;
      case 'DISCONNECT':
        if (msg.to !== this.tabId) return;
        if (this.peerId === msg.from || this.pendingPeerId === msg.from) {
          this.peerId = null;
          this.pendingPeerId = null;
          this.emit({ type: 'disconnected', endpointId: msg.from, reason: msg.reason || 'peer_disconnected' });
        }
        break;
    }
  }

  async isSupported(): Promise<boolean> {
    return typeof BroadcastChannel !== 'undefined';
  }

  async getDeviceInfo(): Promise<DeviceDiagnosticInfo> {
    return {
      platform: 'web',
      manufacturer: 'BrowserTab',
      brand: 'WebPreview',
      model: typeof navigator !== 'undefined' ? navigator.platform || 'Desktop' : 'Web',
      sdkInt: 0,
      androidRelease: 'Web BroadcastChannel',
      playServicesAvailable: true,
      playServicesVersion: 'dev-sim',
      appVersion: APP_VERSION,
      bluetoothOnlySupported: false,
    };
  }

  async getPermissionState(): Promise<PermissionCheckResult> {
    return {
      state: 'granted',
      bluetoothEnabled: true,
      locationEnabled: true,
      playServicesAvailable: true,
      missingPermissions: [],
      ignoringBatteryOptimizations: true,
    };
  }

  async requestPermissions(): Promise<PermissionCheckResult> {
    return this.getPermissionState();
  }

  async isBluetoothEnabled(): Promise<boolean> {
    return true;
  }

  async requestEnableBluetooth(): Promise<boolean> {
    return true;
  }

  async openBluetoothSettings(): Promise<boolean> {
    return false;
  }

  async isLocationEnabled(): Promise<boolean> {
    return true;
  }

  async openLocationSettings(): Promise<boolean> {
    return false;
  }

  async openAppSettings(): Promise<boolean> {
    return false;
  }

  async openBatterySettings(): Promise<boolean> {
    return false;
  }

  async setKeepScreenOn(): Promise<boolean> {
    return true;
  }

  async setBluetoothOnly(): Promise<boolean> {
    return false;
  }

  async startHosting(opts: StartHostingOptions): Promise<void> {
    this.hosting = true;
    this.adRawName = formatAdName(opts.displayName, opts.roomTag);
    this.post({ kind: 'BEACON', from: this.tabId, rawName: this.adRawName });
    if (this.beaconTimer !== null) window.clearInterval(this.beaconTimer);
    this.beaconTimer = window.setInterval(() => {
      if (this.hosting) this.post({ kind: 'BEACON', from: this.tabId, rawName: this.adRawName });
    }, 900);
  }

  async stopHosting(): Promise<void> {
    this.hosting = false;
    if (this.beaconTimer !== null) {
      window.clearInterval(this.beaconTimer);
      this.beaconTimer = null;
    }
    this.post({ kind: 'BYE_BEACON', from: this.tabId });
  }

  async startDiscovery(): Promise<void> {
    this.discovering = true;
    this.seenEndpoints.clear();
    this.post({ kind: 'DISCOVER_PING', from: this.tabId });
    if (this.gcTimer !== null) window.clearInterval(this.gcTimer);
    this.gcTimer = window.setInterval(() => {
      const now = Date.now();
      for (const [id, info] of this.seenEndpoints.entries()) {
        if (now - info.lastSeen > 3200) {
          this.seenEndpoints.delete(id);
          this.emit({ type: 'endpointLost', endpointId: id });
        }
      }
    }, 1000);
  }

  async stopDiscovery(): Promise<void> {
    this.discovering = false;
    if (this.gcTimer !== null) {
      window.clearInterval(this.gcTimer);
      this.gcTimer = null;
    }
    this.seenEndpoints.clear();
  }

  async connect(endpointId: string): Promise<void> {
    const info = this.seenEndpoints.get(endpointId);
    const token = String(1000 + Math.floor(Math.random() * 9000));
    this.pendingPeerId = endpointId;
    const rawName = this.adRawName || formatAdName('ผู้เล่น', 'GUEST');
    this.post({ kind: 'CONNECT_REQ', from: this.tabId, to: endpointId, rawName, token });
    this.emit({
      type: 'connectionRequest',
      info: {
        endpointId,
        rawName: info?.rawName ?? rawName,
        displayName: parseAdName(info?.rawName ?? rawName).displayName,
        authToken: token,
        isIncoming: false,
      },
    });
  }

  async acceptConnection(endpointId?: string): Promise<void> {
    const target = endpointId ?? this.pendingPeerId;
    if (!target) return;
    if (this.hosting) {
      this.peerId = target;
      this.pendingPeerId = null;
      this.post({ kind: 'CONNECT_ACCEPT', from: this.tabId, to: target, rawName: this.adRawName });
      this.emit({
        type: 'connected',
        endpointId: target,
        rawName: target,
        displayName: 'เพื่อน',
      });
    }
  }

  async rejectConnection(endpointId?: string): Promise<void> {
    const target = endpointId ?? this.pendingPeerId;
    if (!target) return;
    this.pendingPeerId = null;
    this.post({ kind: 'CONNECT_REJECT', from: this.tabId, to: target });
  }

  async disconnect(): Promise<void> {
    await this.stopHosting();
    await this.stopDiscovery();
    const target = this.peerId ?? this.pendingPeerId;
    this.peerId = null;
    this.pendingPeerId = null;
    if (target) {
      this.post({ kind: 'DISCONNECT', from: this.tabId, to: target, reason: 'local_disconnect' });
      this.emit({ type: 'disconnected', endpointId: target, reason: 'local_disconnect' });
    }
  }

  async send(text: string): Promise<void> {
    if (utf8ByteLength(text) > MAX_PAYLOAD_BYTES) throw new Error('Payload too large');
    if (!this.peerId) throw new Error('Not connected');
    this.post({ kind: 'DATA', from: this.tabId, to: this.peerId, text });
  }
}
