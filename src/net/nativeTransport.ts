import { Capacitor } from '@capacitor/core';
import { SovereignLink } from '../../plugins/sovereign-link/src';
import { DevTransport } from './devTransport';
import {
  DeviceDiagnosticInfo,
  parseAdName,
  PermissionCheckResult,
  StartHostingOptions,
  Transport,
  TransportEvent,
  TransportListener,
} from './transport';

export class NativeTransport implements Transport {
  readonly kind = 'native' as const;
  private listeners = new Set<TransportListener>();
  private hooked = false;

  private ensureListeners() {
    if (this.hooked) return;
    this.hooked = true;
    void SovereignLink.addListener('endpointFound', (d) => {
      const parsed = parseAdName(d.rawName);
      this.emit({
        type: 'endpointFound',
        endpoint: {
          endpointId: d.endpointId,
          rawName: d.rawName,
          displayName: parsed.displayName || d.displayName,
          roomTag: parsed.roomTag || d.roomTag,
          isSovereign: parsed.isSovereign,
        },
      });
    });
    void SovereignLink.addListener('endpointLost', (d) => {
      this.emit({ type: 'endpointLost', endpointId: d.endpointId });
    });
    void SovereignLink.addListener('connectionRequest', (d) => {
      const parsed = parseAdName(d.rawName);
      this.emit({
        type: 'connectionRequest',
        info: {
          endpointId: d.endpointId,
          rawName: d.rawName,
          displayName: parsed.displayName || d.displayName,
          authToken: d.authToken,
          isIncoming: d.isIncoming,
        },
      });
    });
    void SovereignLink.addListener('connected', (d) => {
      this.emit({
        type: 'connected',
        endpointId: d.endpointId,
        rawName: d.rawName,
        displayName: d.displayName,
      });
    });
    void SovereignLink.addListener('disconnected', (d) => {
      this.emit({
        type: 'disconnected',
        endpointId: d.endpointId,
        reason: d.reason,
      });
    });
    void SovereignLink.addListener('message', (d) => {
      this.emit({
        type: 'message',
        endpointId: d.endpointId,
        text: d.text,
      });
    });
    void SovereignLink.addListener('bandwidthChanged', (d) => {
      this.emit({
        type: 'bandwidthChanged',
        endpointId: d.endpointId,
        quality: d.quality,
      });
    });
    void SovereignLink.addListener('adapterState', (d) => {
      this.emit({
        type: 'adapterState',
        bluetoothEnabled: d.bluetoothEnabled,
        locationEnabled: d.locationEnabled,
      });
    });
    void SovereignLink.addListener('error', (d) => {
      this.emit({ type: 'error', error: d });
    });
  }

  private emit(ev: TransportEvent) {
    for (const fn of this.listeners) fn(ev);
  }

  subscribe(listener: TransportListener): () => void {
    this.ensureListeners();
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async isSupported(): Promise<boolean> {
    const res = await SovereignLink.isSupported();
    return res.supported;
  }

  async getDeviceInfo(): Promise<DeviceDiagnosticInfo> {
    const info = await SovereignLink.getDeviceInfo();
    return {
      platform: 'android',
      ...info,
    };
  }

  async getPermissionState(): Promise<PermissionCheckResult> {
    return SovereignLink.checkPermissions();
  }

  async requestPermissions(): Promise<PermissionCheckResult> {
    return SovereignLink.requestPermissions();
  }

  async isBluetoothEnabled(): Promise<boolean> {
    const r = await SovereignLink.isBluetoothEnabled();
    return r.enabled;
  }

  async requestEnableBluetooth(): Promise<boolean> {
    const r = await SovereignLink.requestEnableBluetooth();
    return r.enabled;
  }

  async openBluetoothSettings(): Promise<boolean> {
    const r = await SovereignLink.openBluetoothSettings();
    return r.opened;
  }

  async isLocationEnabled(): Promise<boolean> {
    const r = await SovereignLink.isLocationEnabled();
    return r.enabled;
  }

  async openLocationSettings(): Promise<boolean> {
    const r = await SovereignLink.openLocationSettings();
    return r.opened;
  }

  async openAppSettings(): Promise<boolean> {
    const r = await SovereignLink.openAppSettings();
    return r.opened;
  }

  async openBatterySettings(): Promise<boolean> {
    const r = await SovereignLink.openBatterySettings();
    return r.opened;
  }

  async setKeepScreenOn(on: boolean): Promise<boolean> {
    const r = await SovereignLink.setKeepScreenOn({ on });
    return r.on;
  }

  async setBluetoothOnly(bluetoothOnly: boolean): Promise<boolean> {
    const r = await SovereignLink.setBluetoothOnly({ bluetoothOnly });
    return r.bluetoothOnly;
  }

  async startHosting(opts: StartHostingOptions): Promise<void> {
    await SovereignLink.startHosting({ displayName: opts.displayName, tag: opts.roomTag });
  }

  async stopHosting(): Promise<void> {
    await SovereignLink.stopHosting();
  }

  async startDiscovery(): Promise<void> {
    await SovereignLink.startDiscovery();
  }

  async stopDiscovery(): Promise<void> {
    await SovereignLink.stopDiscovery();
  }

  async connect(endpointId: string): Promise<void> {
    await SovereignLink.connect({ endpointId });
  }

  async acceptConnection(endpointId?: string): Promise<void> {
    await SovereignLink.acceptConnection(endpointId ? { endpointId } : undefined);
  }

  async rejectConnection(endpointId?: string): Promise<void> {
    await SovereignLink.rejectConnection(endpointId ? { endpointId } : undefined);
  }

  async disconnect(): Promise<void> {
    await SovereignLink.disconnect();
  }

  async send(text: string): Promise<void> {
    await SovereignLink.send({ text });
  }
}

let sharedTransport: Transport | null = null;

export function getDefaultTransport(): Transport {
  if (!sharedTransport) {
    if (typeof window !== 'undefined' && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      sharedTransport = new NativeTransport();
    } else {
      sharedTransport = new DevTransport();
    }
  }
  return sharedTransport;
}
