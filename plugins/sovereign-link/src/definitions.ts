import type { PluginListenerHandle } from '@capacitor/core';

export interface SovereignLinkPlugin {
  isSupported(): Promise<{ supported: boolean; reason?: string }>;
  getDeviceInfo(): Promise<{
    manufacturer: string;
    brand: string;
    model: string;
    sdkInt: number;
    androidRelease: string;
    playServicesAvailable: boolean;
    playServicesVersion: string;
    appVersion: string;
    bluetoothOnlySupported: boolean;
  }>;
  checkPermissions(): Promise<{
    state: 'granted' | 'denied' | 'prompt' | 'unsupported';
    bluetoothEnabled: boolean;
    locationEnabled: boolean;
    playServicesAvailable: boolean;
    missingPermissions: string[];
    ignoringBatteryOptimizations?: boolean | null;
  }>;
  requestPermissions(): Promise<{
    state: 'granted' | 'denied' | 'prompt' | 'unsupported';
    bluetoothEnabled: boolean;
    locationEnabled: boolean;
    playServicesAvailable: boolean;
    missingPermissions: string[];
    ignoringBatteryOptimizations?: boolean | null;
  }>;
  isBluetoothEnabled(): Promise<{ enabled: boolean }>;
  requestEnableBluetooth(): Promise<{ enabled: boolean }>;
  openBluetoothSettings(): Promise<{ opened: boolean }>;
  isLocationEnabled(): Promise<{ enabled: boolean }>;
  openLocationSettings(): Promise<{ opened: boolean }>;
  openAppSettings(): Promise<{ opened: boolean }>;
  openBatterySettings(): Promise<{ opened: boolean }>;
  setKeepScreenOn(options: { on: boolean }): Promise<{ on: boolean }>;
  setBluetoothOnly(options: { bluetoothOnly: boolean }): Promise<{ bluetoothOnly: boolean }>;
  startHosting(options: { displayName: string; tag: string }): Promise<void>;
  stopHosting(): Promise<void>;
  startDiscovery(): Promise<void>;
  stopDiscovery(): Promise<void>;
  connect(options: { endpointId: string }): Promise<void>;
  acceptConnection(options?: { endpointId?: string }): Promise<void>;
  rejectConnection(options?: { endpointId?: string }): Promise<void>;
  send(options: { text: string }): Promise<void>;
  disconnect(): Promise<void>;

  addListener(
    eventName: 'endpointFound',
    listenerFunc: (data: { endpointId: string; rawName: string; displayName: string; roomTag: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'endpointLost',
    listenerFunc: (data: { endpointId: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'connectionRequest',
    listenerFunc: (data: {
      endpointId: string;
      rawName: string;
      displayName: string;
      authToken: string;
      isIncoming: boolean;
    }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'connected',
    listenerFunc: (data: { endpointId: string; rawName: string; displayName: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'disconnected',
    listenerFunc: (data: { endpointId: string; reason: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'message',
    listenerFunc: (data: { endpointId: string; text: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'bandwidthChanged',
    listenerFunc: (data: { endpointId: string; quality: 'unknown' | 'low' | 'medium' | 'high' }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'adapterState',
    listenerFunc: (data: { bluetoothEnabled: boolean; locationEnabled: boolean }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'error',
    listenerFunc: (data: { stage: string; statusCode: number; statusName: string; message: string }) => void
  ): Promise<PluginListenerHandle>;
}
