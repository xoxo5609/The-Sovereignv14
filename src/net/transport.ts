export type PermissionOverallState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export type BandwidthQuality = 'unknown' | 'low' | 'medium' | 'high';

export interface DeviceDiagnosticInfo {
  platform: 'android' | 'web';
  manufacturer: string;
  brand: string;
  model: string;
  sdkInt: number;
  androidRelease: string;
  playServicesAvailable: boolean;
  playServicesVersion: string;
  appVersion: string;
  bluetoothOnlySupported: boolean;
}

export interface PermissionCheckResult {
  state: PermissionOverallState;
  bluetoothEnabled: boolean;
  locationEnabled: boolean;
  playServicesAvailable: boolean;
  missingPermissions: string[];
  ignoringBatteryOptimizations?: boolean | null;
}

export interface DiscoveredEndpoint {
  endpointId: string;
  rawName: string;
  displayName: string;
  roomTag: string;
  isSovereign: boolean;
}

export interface ConnectionRequestInfo {
  endpointId: string;
  rawName: string;
  displayName: string;
  authToken: string;
  isIncoming: boolean;
}

export interface TransportErrorPayload {
  stage: string;
  statusCode: number;
  statusName: string;
  message: string;
}

export type TransportEvent =
  | { type: 'endpointFound'; endpoint: DiscoveredEndpoint }
  | { type: 'endpointLost'; endpointId: string }
  | { type: 'connectionRequest'; info: ConnectionRequestInfo }
  | { type: 'connected'; endpointId: string; rawName: string; displayName: string }
  | { type: 'disconnected'; endpointId: string; reason: string }
  | { type: 'message'; endpointId: string; text: string }
  | { type: 'bandwidthChanged'; endpointId: string; quality: BandwidthQuality }
  | { type: 'adapterState'; bluetoothEnabled: boolean; locationEnabled: boolean }
  | { type: 'error'; error: TransportErrorPayload };

export type TransportListener = (ev: TransportEvent) => void;

export interface StartHostingOptions {
  displayName: string;
  roomTag: string;
}

export const SERVICE_ID = 'com.sovereign.chess.link';
export const MAX_AD_NAME_LEN = 16;
export const MAX_PAYLOAD_BYTES = 4096;

export function sanitizePeerName(name: string): string {
  const cleaned = String(name ?? '')
    .replace(/[\r\n\t|<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_AD_NAME_LEN);
  return cleaned.length > 0 ? cleaned : 'ผู้เล่น';
}

/** Advertising format: "SOV1|<displayName <= 16 chars>|<roomTag>" */
export function formatAdName(displayName: string, roomTag: string): string {
  const cleanName = sanitizePeerName(displayName);
  const cleanTag = String(roomTag || '0000')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 8);
  return `SOV1|${cleanName}|${cleanTag}`;
}

export function parseAdName(rawName: string): { displayName: string; roomTag: string; isSovereign: boolean } {
  const raw = String(rawName ?? '');
  const parts = raw.split('|');
  if (parts.length >= 3 && parts[0] === 'SOV1') {
    return {
      displayName: sanitizePeerName(parts[1] ?? ''),
      roomTag: String(parts[2] ?? '')
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase()
        .slice(0, 8),
      isSovereign: true,
    };
  }
  return {
    displayName: sanitizePeerName(raw),
    roomTag: '',
    isSovereign: false,
  };
}

export function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return Buffer.byteLength(text, 'utf8');
}

export interface Transport {
  readonly kind: 'native' | 'dev' | 'memory';
  subscribe(listener: TransportListener): () => void;
  isSupported(): Promise<boolean>;
  getDeviceInfo(): Promise<DeviceDiagnosticInfo>;
  getPermissionState(): Promise<PermissionCheckResult>;
  requestPermissions(): Promise<PermissionCheckResult>;
  isBluetoothEnabled(): Promise<boolean>;
  requestEnableBluetooth(): Promise<boolean>;
  openBluetoothSettings(): Promise<boolean>;
  isLocationEnabled(): Promise<boolean>;
  openLocationSettings(): Promise<boolean>;
  openAppSettings(): Promise<boolean>;
  openBatterySettings(): Promise<boolean>;
  setKeepScreenOn(on: boolean): Promise<boolean>;
  setBluetoothOnly(bluetoothOnly: boolean): Promise<boolean>;
  startHosting(opts: StartHostingOptions): Promise<void>;
  stopHosting(): Promise<void>;
  startDiscovery(): Promise<void>;
  stopDiscovery(): Promise<void>;
  connect(endpointId: string): Promise<void>;
  acceptConnection(endpointId?: string): Promise<void>;
  rejectConnection(endpointId?: string): Promise<void>;
  disconnect(): Promise<void>;
  send(text: string): Promise<void>;
}
