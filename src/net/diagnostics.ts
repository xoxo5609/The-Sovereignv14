import { simpleChecksum } from './crypto';
import {
  decodeEnvelope,
  encodeEnvelope,
  PROTOCOL_VERSION,
  WireEnvelope,
} from './protocol';
import { DeviceDiagnosticInfo, PermissionCheckResult } from './transport';

export interface PingStats {
  sent: number;
  received: number;
  lost: number;
  lastRttMs: number | null;
  avgRttMs: number | null;
  medianRttMs: number | null;
  maxRttMs: number | null;
  samples: number[];
}

export interface BlobTestResult {
  id: string;
  size: number;
  ok: boolean;
  roundTripMs: number;
}

export interface DiagnosticsSnapshot {
  pingStats: PingStats;
  blobResults: BlobTestResult[];
  lastMessageAt: number | null;
  systemDisconnectAt: number | null;
  heartbeatDisconnectAt: number | null;
  disconnectDetectedMs: number | null;
  reconnectDurationMs: number | null;
  screenLockSurvived: boolean | null;
  appSwitchSurvived: boolean | null;
}

export interface DiagnosticsEvaluation {
  pingPass: boolean;
  blob4kPass: boolean;
  disconnectDetectPass: boolean;
  reconnectPass: boolean;
}

export function computePingStats(samples: number[], sent: number): PingStats {
  const received = samples.length;
  const lost = Math.max(0, sent - received);
  if (received === 0) {
    return {
      sent,
      received: 0,
      lost,
      lastRttMs: null,
      avgRttMs: null,
      medianRttMs: null,
      maxRttMs: null,
      samples: [],
    };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  const sum = samples.reduce((acc, v) => acc + v, 0);
  return {
    sent,
    received,
    lost,
    lastRttMs: samples[samples.length - 1],
    avgRttMs: Math.round(sum / received),
    medianRttMs: median,
    maxRttMs: sorted[sorted.length - 1],
    samples: [...samples],
  };
}

export function buildDiagPing(seq: number, sid: string, tNow: number): string {
  const env: WireEnvelope<'DIAG_PING'> = {
    v: PROTOCOL_VERSION,
    t: 'DIAG_PING',
    n: seq + 1,
    sid,
    p: { seq, t: tNow },
  };
  return encodeEnvelope(env);
}

export function buildDiagPong(seq: number, n: number, sid: string, tEcho: number): string {
  const env: WireEnvelope<'DIAG_PONG'> = {
    v: PROTOCOL_VERSION,
    t: 'DIAG_PONG',
    n,
    sid,
    p: { seq, t: tEcho },
  };
  return encodeEnvelope(env);
}

export function buildDiagBlob(id: string, targetSize: number, n: number, sid: string): string {
  // Keep overhead room for envelope JSON
  const payloadBytes = Math.max(0, Math.min(3500, targetSize));
  const data = 'SOV_TEST_'.repeat(Math.ceil(payloadBytes / 9)).slice(0, payloadBytes);
  const checksum = simpleChecksum(data);
  const env: WireEnvelope<'DIAG_BLOB'> = {
    v: PROTOCOL_VERSION,
    t: 'DIAG_BLOB',
    n,
    sid,
    p: { id, size: data.length, checksum, data },
  };
  return encodeEnvelope(env);
}

export function parseDiagEnvelope(raw: string): WireEnvelope | null {
  return decodeEnvelope(raw);
}

export class HeartbeatWatchdog {
  private lastRxAt = 0;
  private trippedAt: number | null = null;
  readonly intervalMs: number;
  readonly timeoutMs: number;

  constructor(intervalMs = 2000, timeoutMs = 6000) {
    this.intervalMs = intervalMs;
    this.timeoutMs = timeoutMs;
  }

  start(now: number) {
    this.lastRxAt = now;
    this.trippedAt = null;
  }

  markReceived(now: number) {
    this.lastRxAt = now;
  }

  check(now: number): { timedOut: boolean; elapsedSinceRx: number; newlyTripped: boolean } {
    if (this.lastRxAt === 0) return { timedOut: false, elapsedSinceRx: 0, newlyTripped: false };
    const elapsed = Math.max(0, now - this.lastRxAt);
    if (elapsed > this.timeoutMs) {
      const newly = this.trippedAt === null;
      if (newly) this.trippedAt = now;
      return { timedOut: true, elapsedSinceRx: elapsed, newlyTripped: newly };
    }
    return { timedOut: false, elapsedSinceRx: elapsed, newlyTripped: false };
  }
}

export function evaluatePhase0Criteria(snap: DiagnosticsSnapshot): DiagnosticsEvaluation {
  const lossRatio =
    snap.pingStats.sent > 0 ? snap.pingStats.lost / snap.pingStats.sent : 1;
  const pingPass =
    snap.pingStats.received >= 5 &&
    snap.pingStats.medianRttMs !== null &&
    snap.pingStats.medianRttMs < 300 &&
    lossRatio <= 0.02;

  const ok4k = snap.blobResults.filter((b) => b.size >= 3000 && b.ok).length;
  const blob4kPass = ok4k >= 20;

  const disconnectDetectPass =
    snap.disconnectDetectedMs !== null && snap.disconnectDetectedMs <= 8000;

  const reconnectPass =
    snap.reconnectDurationMs !== null && snap.reconnectDurationMs <= 20000;

  return { pingPass, blob4kPass, disconnectDetectPass, reconnectPass };
}

export function isAggressiveBatteryBrand(manufacturer: string, brand: string): boolean {
  const hay = `${manufacturer} ${brand}`.toLowerCase();
  return /xiaomi|redmi|poco|oppo|realme|oneplus|vivo|iqoo|huawei|honor|tecno|infinix/.test(hay);
}

export function formatDiagnosticsReport(opts: {
  device: DeviceDiagnosticInfo | null;
  perms: PermissionCheckResult | null;
  snap: DiagnosticsSnapshot;
  logs: string[];
}): string {
  const { device, perms, snap, logs } = opts;
  const ev = evaluatePhase0Criteria(snap);
  const lines: string[] = [
    '=== THE SOVEREIGN — รายงานผลทดสอบการเชื่อมต่อ (Phase 0) ===',
    `เวลา: ${new Date().toISOString()}`,
    `อุปกรณ์: ${device ? `${device.manufacturer} ${device.model} (Android ${device.androidRelease}, SDK ${device.sdkInt})` : 'ไม่ทราบ'}`,
    `Play Services: ${device ? (device.playServicesAvailable ? `พร้อม (${device.playServicesVersion})` : 'ไม่พร้อม') : 'ไม่ทราบ'}`,
    `ความพร้อม: BT=${perms?.bluetoothEnabled ? 'เปิด' : 'ปิด'}, Location=${perms?.locationEnabled ? 'เปิด' : 'ปิด'}, Permission=${perms?.state ?? 'unknown'}, BatteryOpt=${perms?.ignoringBatteryOptimizations === true ? 'ไม่จำกัด' : perms?.ignoringBatteryOptimizations === false ? 'จำกัดอยู่' : 'ไม่ทราบ'}`,
    `Ping: ส่ง=${snap.pingStats.sent}, รับ=${snap.pingStats.received}, ตกหล่น=${snap.pingStats.lost}, ล่าสุด=${snap.pingStats.lastRttMs ?? '-'}ms, มัธยฐาน=${snap.pingStats.medianRttMs ?? '-'}ms, เฉลี่ย=${snap.pingStats.avgRttMs ?? '-'}ms, สูงสุด=${snap.pingStats.maxRttMs ?? '-'}ms`,
    `ส่งข้อมูล 4KB ผ่าน: ${snap.blobResults.filter((b) => b.size >= 3000 && b.ok).length} ครั้ง`,
    `ตรวจพบหลุด: ${snap.disconnectDetectedMs !== null ? `${(snap.disconnectDetectedMs / 1000).toFixed(1)}s` : '-'} | เชื่อมต่อใหม่: ${snap.reconnectDurationMs !== null ? `${(snap.reconnectDurationMs / 1000).toFixed(1)}s` : '-'}`,
    `เกณฑ์ย่อย: Ping=${ev.pingPass ? 'PASS' : 'WAIT'}, 4KBx20=${ev.blob4kPass ? 'PASS' : 'WAIT'}, Disconnect<=8s=${ev.disconnectDetectPass ? 'PASS' : 'WAIT'}, Reconnect<=20s=${ev.reconnectPass ? 'PASS' : 'WAIT'}`,
    '--- บันทึกเหตุการณ์ (ล่าสุด) ---',
    ...logs.slice(-80),
  ];
  return lines.join('\n');
}
