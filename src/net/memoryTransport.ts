import {
  BandwidthQuality,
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

export interface MemoryTransportOptions {
  id: string;
  latencyMs?: number;
  manufacturer?: string;
}

class MemoryBus {
  readonly nodes = new Map<string, MemoryTransport>();
}

export class MemoryTransport implements Transport {
  readonly kind = 'memory' as const;
  readonly id: string;
  private bus: MemoryBus;
  private listeners = new Set<TransportListener>();
  private latencyMs: number;
  private manufacturer: string;
  private bluetoothEnabled = true;
  private locationEnabled = true;
  private playServicesAvailable = true;
  private permissionGranted = true;
  private hosting = false;
  private discovering = false;
  private adRawName = '';
  private peerId: string | null = null;
  private pendingPeerId: string | null = null;
  private hostAccepted = false;
  private guestAccepted = false;
  dropNextSends = 0;
  readonly sentRaw: string[] = [];

  constructor(bus: MemoryBus, opts: MemoryTransportOptions) {
    this.bus = bus;
    this.id = opts.id;
    this.latencyMs = opts.latencyMs ?? 0;
    this.manufacturer = opts.manufacturer ?? 'MemorySim';
    this.bus.nodes.set(this.id, this);
  }

  subscribe(listener: TransportListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(ev: TransportEvent) {
    for (const fn of this.listeners) fn(ev);
  }

  private deliver(fn: () => void) {
    if (this.latencyMs <= 0) {
      queueMicrotask(fn);
    } else {
      setTimeout(fn, this.latencyMs);
    }
  }

  async isSupported(): Promise<boolean> {
    return this.playServicesAvailable;
  }

  async getDeviceInfo(): Promise<DeviceDiagnosticInfo> {
    return {
      platform: 'android',
      manufacturer: this.manufacturer,
      brand: this.manufacturer,
      model: `Sim-${this.id}`,
      sdkInt: 34,
      androidRelease: '14',
      playServicesAvailable: this.playServicesAvailable,
      playServicesVersion: '24.45.0',
      appVersion: '2.5-rules',
      bluetoothOnlySupported: false,
    };
  }

  async getPermissionState(): Promise<PermissionCheckResult> {
    return {
      state: this.permissionGranted ? 'granted' : 'prompt',
      bluetoothEnabled: this.bluetoothEnabled,
      locationEnabled: this.locationEnabled,
      playServicesAvailable: this.playServicesAvailable,
      missingPermissions: this.permissionGranted ? [] : ['BLUETOOTH_SCAN', 'BLUETOOTH_CONNECT'],
      ignoringBatteryOptimizations: true,
    };
  }

  async requestPermissions(): Promise<PermissionCheckResult> {
    this.permissionGranted = true;
    return this.getPermissionState();
  }

  async isBluetoothEnabled(): Promise<boolean> {
    return this.bluetoothEnabled;
  }

  async requestEnableBluetooth(): Promise<boolean> {
    this.bluetoothEnabled = true;
    this.emit({ type: 'adapterState', bluetoothEnabled: true, locationEnabled: this.locationEnabled });
    return true;
  }

  async openBluetoothSettings(): Promise<boolean> {
    return true;
  }

  async isLocationEnabled(): Promise<boolean> {
    return this.locationEnabled;
  }

  async openLocationSettings(): Promise<boolean> {
    return true;
  }

  async openAppSettings(): Promise<boolean> {
    return true;
  }

  async openBatterySettings(): Promise<boolean> {
    return true;
  }

  async setKeepScreenOn(): Promise<boolean> {
    return true;
  }

  async setBluetoothOnly(): Promise<boolean> {
    return true;
  }

  setSimulatedBluetooth(on: boolean) {
    this.bluetoothEnabled = on;
    this.emit({ type: 'adapterState', bluetoothEnabled: on, locationEnabled: this.locationEnabled });
    if (!on) {
      this.hosting = false;
      this.discovering = false;
      this.forceDrop('bluetooth_off');
    }
  }

  setSimulatedPermission(granted: boolean) {
    this.permissionGranted = granted;
  }

  simulateBandwidth(quality: BandwidthQuality) {
    if (this.peerId) {
      this.emit({ type: 'bandwidthChanged', endpointId: this.peerId, quality });
    }
  }

  forceDrop(reason = 'link_lost') {
    const pid = this.peerId ?? this.pendingPeerId;
    if (!pid) return;
    const peer = this.bus.nodes.get(pid);
    this.peerId = null;
    this.pendingPeerId = null;
    this.hostAccepted = false;
    this.guestAccepted = false;
    this.emit({ type: 'disconnected', endpointId: pid, reason });
    if (peer && (peer.peerId === this.id || peer.pendingPeerId === this.id)) {
      peer.peerId = null;
      peer.pendingPeerId = null;
      peer.hostAccepted = false;
      peer.guestAccepted = false;
      peer.emit({ type: 'disconnected', endpointId: this.id, reason });
    }
  }

  injectIncomingRaw(raw: string) {
    this.emit({ type: 'message', endpointId: this.peerId ?? 'sim-peer', text: raw });
  }

  async startHosting(opts: StartHostingOptions): Promise<void> {
    if (!this.bluetoothEnabled) throw new Error('Bluetooth disabled');
    this.hosting = true;
    this.adRawName = formatAdName(opts.displayName, opts.roomTag);
    const parsed = parseAdName(this.adRawName);
    for (const node of this.bus.nodes.values()) {
      if (node.id !== this.id && node.discovering && node.bluetoothEnabled) {
        this.deliver(() =>
          node.emit({
            type: 'endpointFound',
            endpoint: {
              endpointId: this.id,
              rawName: this.adRawName,
              displayName: parsed.displayName,
              roomTag: parsed.roomTag,
              isSovereign: parsed.isSovereign,
            },
          })
        );
      }
    }
  }

  async stopHosting(): Promise<void> {
    if (!this.hosting) return;
    this.hosting = false;
    for (const node of this.bus.nodes.values()) {
      if (node.id !== this.id && node.discovering) {
        this.deliver(() => node.emit({ type: 'endpointLost', endpointId: this.id }));
      }
    }
  }

  async startDiscovery(): Promise<void> {
    if (!this.bluetoothEnabled) throw new Error('Bluetooth disabled');
    this.discovering = true;
    for (const node of this.bus.nodes.values()) {
      if (node.id !== this.id && node.hosting && node.bluetoothEnabled) {
        const parsed = parseAdName(node.adRawName);
        this.deliver(() =>
          this.emit({
            type: 'endpointFound',
            endpoint: {
              endpointId: node.id,
              rawName: node.adRawName,
              displayName: parsed.displayName,
              roomTag: parsed.roomTag,
              isSovereign: parsed.isSovereign,
            },
          })
        );
      }
    }
  }

  async stopDiscovery(): Promise<void> {
    this.discovering = false;
  }

  async connect(endpointId: string): Promise<void> {
    const target = this.bus.nodes.get(endpointId);
    if (!target || !target.hosting || !target.bluetoothEnabled || !this.bluetoothEnabled) {
      throw new Error('Endpoint unavailable');
    }
    if (target.peerId || target.pendingPeerId) {
      throw new Error('Endpoint busy');
    }
    const token = String(1000 + Math.floor(Math.random() * 9000));
    this.pendingPeerId = target.id;
    target.pendingPeerId = this.id;
    this.hostAccepted = false;
    this.guestAccepted = false;
    target.hostAccepted = false;
    target.guestAccepted = false;

    const myName = parseAdName(this.adRawName || 'ผู้เล่น').displayName;
    const targetParsed = parseAdName(target.adRawName);

    this.deliver(() => {
      this.emit({
        type: 'connectionRequest',
        info: {
          endpointId: target.id,
          rawName: target.adRawName,
          displayName: targetParsed.displayName,
          authToken: token,
          isIncoming: false,
        },
      });
      target.emit({
        type: 'connectionRequest',
        info: {
          endpointId: this.id,
          rawName: this.adRawName || myName,
          displayName: myName,
          authToken: token,
          isIncoming: true,
        },
      });
    });
  }

  async acceptConnection(endpointId?: string): Promise<void> {
    const pid = endpointId ?? this.pendingPeerId;
    if (!pid) return;
    const peer = this.bus.nodes.get(pid);
    if (!peer) return;
    if (this.hosting) this.hostAccepted = true;
    else this.guestAccepted = true;
    if (this.hosting) peer.hostAccepted = true;
    else peer.guestAccepted = true;

    if (this.hostAccepted && this.guestAccepted) {
      this.peerId = pid;
      this.pendingPeerId = null;
      peer.peerId = this.id;
      peer.pendingPeerId = null;
      const myParsed = parseAdName(this.adRawName || 'ผู้เล่น');
      const peerParsed = parseAdName(peer.adRawName || 'ผู้เล่น');
      this.deliver(() => {
        this.emit({
          type: 'connected',
          endpointId: peer.id,
          rawName: peer.adRawName,
          displayName: peerParsed.displayName,
        });
        peer.emit({
          type: 'connected',
          endpointId: this.id,
          rawName: this.adRawName,
          displayName: myParsed.displayName,
        });
      });
    }
  }

  async rejectConnection(endpointId?: string): Promise<void> {
    const pid = endpointId ?? this.pendingPeerId;
    if (!pid) return;
    this.forceDrop('rejected');
  }

  async disconnect(): Promise<void> {
    await this.stopHosting();
    await this.stopDiscovery();
    this.forceDrop('local_disconnect');
  }

  async send(text: string): Promise<void> {
    if (utf8ByteLength(text) > MAX_PAYLOAD_BYTES) {
      throw new Error('Payload too large');
    }
    this.sentRaw.push(text);
    if (this.dropNextSends > 0) {
      this.dropNextSends--;
      return;
    }
    if (!this.peerId) throw new Error('Not connected');
    const peer = this.bus.nodes.get(this.peerId);
    if (!peer) throw new Error('Peer missing');
    this.deliver(() => peer.emit({ type: 'message', endpointId: this.id, text }));
  }
}

export function createMemoryTransportPair(
  latencyMs = 0,
  idA = 'host-1',
  idB = 'guest-1'
): [MemoryTransport, MemoryTransport] {
  const bus = new MemoryBus();
  return [
    new MemoryTransport(bus, { id: idA, latencyMs }),
    new MemoryTransport(bus, { id: idB, latencyMs }),
  ];
}
