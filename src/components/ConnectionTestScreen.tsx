import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Bluetooth,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  Copy,
  Loader2,
  MapPin,
  PackageCheck,
  Radio,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Timer,
  XCircle,
} from 'lucide-react';
import { argbToCss } from '../engine/prefs';
import { withAlpha } from '../engine/fx';
import { simpleChecksum } from '../net/crypto';
import {
  BlobTestResult,
  buildDiagBlob,
  buildDiagPing,
  buildDiagPong,
  computePingStats,
  DiagnosticsSnapshot,
  evaluatePhase0Criteria,
  formatDiagnosticsReport,
  HeartbeatWatchdog,
  isAggressiveBatteryBrand,
  parseDiagEnvelope,
} from '../net/diagnostics';
import { PayloadMap } from '../net/protocol';
import {
  ConnectionRequestInfo,
  DeviceDiagnosticInfo,
  DiscoveredEndpoint,
  PermissionCheckResult,
  Transport,
} from '../net/transport';

interface ConnectionTestScreenProps {
  accent: number;
  transport: Transport;
  onBack: () => void;
}

type DiagRole = 'idle' | 'host' | 'guest';

export function ConnectionTestScreen({ accent, transport, onBack }: ConnectionTestScreenProps) {
  const accentCss = argbToCss(accent);
  const [device, setDevice] = useState<DeviceDiagnosticInfo | null>(null);
  const [perms, setPerms] = useState<PermissionCheckResult | null>(null);
  const [keepScreenOn, setKeepScreenOn] = useState(false);
  const [bluetoothOnly, setBluetoothOnly] = useState(false);

  // Pairing & connection state
  const [role, setRole] = useState<DiagRole>('idle');
  const [endpoints, setEndpoints] = useState<DiscoveredEndpoint[]>([]);
  const [pendingAuth, setPendingAuth] = useState<ConnectionRequestInfo | null>(null);
  const [connectedId, setConnectedId] = useState<string | null>(null);
  const [connectedName, setConnectedName] = useState<string>('');
  const [bandwidth, setBandwidth] = useState<string>('unknown');

  // Ping & Latency
  const [autoPing, setAutoPing] = useState(false);
  const [pingSent, setPingSent] = useState(0);
  const [pingSamples, setPingSamples] = useState<number[]>([]);
  const pingPendingMap = useRef<Map<number, number>>(new Map());
  const seqRef = useRef(0);

  // Blobs
  const [blobResults, setBlobResults] = useState<BlobTestResult[]>([]);
  const blobStartMap = useRef<Map<string, number>>(new Map());

  // Disconnect & Reconnect timings
  const [lastMsgAt, setLastMsgAt] = useState<number | null>(null);
  const [sysDiscAt, setSysDiscAt] = useState<number | null>(null);
  const [hbDiscAt, setHbDiscAt] = useState<number | null>(null);
  const [disconnectDetectedMs, setDisconnectDetectedMs] = useState<number | null>(null);
  const [reconnectDurationMs, setReconnectDurationMs] = useState<number | null>(null);
  const [screenLockSurvived, setScreenLockSurvived] = useState<boolean | null>(null);
  const [appSwitchSurvived, setAppSwitchSurvived] = useState<boolean | null>(null);

  const disconnectStartedAt = useRef<number | null>(null);
  const reconnectStartedAt = useRef<number | null>(null);
  const watchdogRef = useRef(new HeartbeatWatchdog(2000, 6000));

  // Logs & copy
  const [logs, setLogs] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const addLog = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString('th-TH', { hour12: false });
    setLogs((prev) => [...prev.slice(-149), `[${ts}] ${msg}`]);
  }, []);

  const refreshSystem = useCallback(async () => {
    try {
      const [d, p] = await Promise.all([transport.getDeviceInfo(), transport.getPermissionState()]);
      setDevice(d);
      setPerms(p);
    } catch (e) {
      addLog(`อ่านข้อมูลระบบล้มเหลว: ${String(e)}`);
    }
  }, [transport, addLog]);

  useEffect(() => {
    void refreshSystem();
    const unsub = transport.subscribe((ev) => {
      const now = Date.now();
      switch (ev.type) {
        case 'endpointFound':
          setEndpoints((prev) => {
            const next = prev.filter((x) => x.endpointId !== ev.endpoint.endpointId);
            return [...next, ev.endpoint];
          });
          addLog(`พบเครื่อง: ${ev.endpoint.displayName} (${ev.endpoint.endpointId})`);
          break;
        case 'endpointLost':
          setEndpoints((prev) => prev.filter((x) => x.endpointId !== ev.endpointId));
          addLog(`สัญญาณหาย: ${ev.endpointId}`);
          break;
        case 'connectionRequest':
          setPendingAuth(ev.info);
          addLog(`คำขอเชื่อมต่อจาก ${ev.info.displayName} • รหัสยืนยัน Nearby: ${ev.info.authToken}`);
          break;
        case 'connected':
          setPendingAuth(null);
          setConnectedId(ev.endpointId);
          setConnectedName(ev.displayName);
          watchdogRef.current.start(now);
          setLastMsgAt(now);
          if (reconnectStartedAt.current !== null) {
            const dur = now - reconnectStartedAt.current;
            setReconnectDurationMs(dur);
            reconnectStartedAt.current = null;
            addLog(`เชื่อมต่อกลับสำเร็จใน ${(dur / 1000).toFixed(2)} วินาที`);
          } else {
            addLog(`เชื่อมต่อสำเร็จ: ${ev.displayName} (${ev.endpointId})`);
          }
          break;
        case 'disconnected':
          setPendingAuth(null);
          setConnectedId(null);
          setAutoPing(false);
          setSysDiscAt(now);
          if (disconnectStartedAt.current !== null) {
            setDisconnectDetectedMs(now - disconnectStartedAt.current);
            disconnectStartedAt.current = null;
          }
          addLog(`ตัดการเชื่อมต่อ: ${ev.reason}`);
          break;
        case 'bandwidthChanged':
          setBandwidth(ev.quality);
          addLog(`คุณภาพช่องสัญญาณ: ${ev.quality}`);
          break;
        case 'message': {
          setLastMsgAt(now);
          watchdogRef.current.markReceived(now);
          const env = parseDiagEnvelope(ev.text);
          if (!env) {
            addLog(`ได้รับข้อความไม่ใช่รูปแบบโปรโตคอล (${ev.text.length}B)`);
            return;
          }
          if (env.t === 'DIAG_PING') {
            const p = env.p as PayloadMap['DIAG_PING'];
            const pong = buildDiagPong(p.seq, env.n, env.sid, p.t);
            void transport.send(pong);
          } else if (env.t === 'DIAG_PONG') {
            const p = env.p as PayloadMap['DIAG_PONG'];
            const sentAt = pingPendingMap.current.get(p.seq);
            if (sentAt !== undefined) {
              pingPendingMap.current.delete(p.seq);
              const rtt = Math.max(1, now - sentAt);
              setPingSamples((prev) => [...prev.slice(-199), rtt]);
            }
          } else if (env.t === 'DIAG_BLOB') {
            const p = env.p as PayloadMap['DIAG_BLOB'];
            const ok = simpleChecksum(p.data) === p.checksum && p.data.length === p.size;
            void transport.send(
              JSON.stringify({
                v: env.v,
                t: 'DIAG_BLOB_ACK',
                n: ++seqRef.current,
                sid: 'diag',
                p: { id: p.id, ok, checksum: simpleChecksum(p.data) },
              })
            );
            addLog(`รับ Blob ${p.size}B id=${p.id} ตรวจสอบ=${ok ? 'PASS' : 'FAIL'}`);
          } else if (env.t === 'DIAG_BLOB_ACK') {
            const p = env.p as PayloadMap['DIAG_BLOB_ACK'];
            const startAt = blobStartMap.current.get(p.id) ?? now;
            blobStartMap.current.delete(p.id);
            const dt = Math.max(1, now - startAt);
            setBlobResults((prev) => {
              const idx = prev.findIndex((b) => b.id === p.id);
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = { ...copy[idx], ok: p.ok, roundTripMs: dt };
                return copy;
              }
              return prev;
            });
          }
          break;
        }
        case 'error':
          addLog(`ERROR [${ev.error.stage}] ${ev.error.statusName}: ${ev.error.message}`);
          break;
      }
    });

    return () => {
      unsub();
      void transport.setKeepScreenOn(false).catch(() => undefined);
      void transport.disconnect().catch(() => undefined);
    };
  }, [transport, refreshSystem, addLog]);

  // 1Hz Ping + Watchdog checker
  const sendOnePing = useCallback(() => {
    if (!connectedId) return;
    const seq = ++seqRef.current;
    const now = Date.now();
    pingPendingMap.current.set(seq, now);
    setPingSent((s) => s + 1);
    const raw = buildDiagPing(seq, 'diag', now);
    void transport.send(raw);
  }, [connectedId, transport]);

  useEffect(() => {
    if (!connectedId) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      const chk = watchdogRef.current.check(now);
      if (chk.newlyTripped) {
        setHbDiscAt(now);
        if (disconnectStartedAt.current !== null && disconnectDetectedMs === null) {
          setDisconnectDetectedMs(now - disconnectStartedAt.current);
        }
        addLog(`Heartbeat Watchdog ตรวจพบสัญญาณเงียบ > 6 วินาที`);
      }
      if (autoPing) {
        sendOnePing();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [connectedId, autoPing, sendOnePing, disconnectDetectedMs, addLog]);

  const sendBlob = useCallback(
    async (size: number) => {
      if (!connectedId) return;
      const id = `B${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const now = Date.now();
      blobStartMap.current.set(id, now);
      setBlobResults((prev) => [...prev.slice(-99), { id, size, ok: false, roundTripMs: 0 }]);
      const raw = buildDiagBlob(id, size, ++seqRef.current, 'diag');
      await transport.send(raw);
    },
    [connectedId, transport]
  );

  const send20Blobs4KB = async () => {
    addLog('เริ่มส่งข้อมูลทดสอบ 3.4KB–4KB ต่อเนื่อง 20 ครั้ง…');
    for (let i = 0; i < 20; i++) {
      await sendBlob(3400);
      await new Promise((r) => setTimeout(r, 90));
    }
  };

  const diagSnap: DiagnosticsSnapshot = useMemo(() => {
    return {
      pingStats: computePingStats(pingSamples, pingSent),
      blobResults,
      lastMessageAt: lastMsgAt,
      systemDisconnectAt: sysDiscAt,
      heartbeatDisconnectAt: hbDiscAt,
      disconnectDetectedMs,
      reconnectDurationMs,
      screenLockSurvived,
      appSwitchSurvived,
    };
  }, [
    pingSamples,
    pingSent,
    blobResults,
    lastMsgAt,
    sysDiscAt,
    hbDiscAt,
    disconnectDetectedMs,
    reconnectDurationMs,
    screenLockSurvived,
    appSwitchSurvived,
  ]);

  const evalRes = evaluatePhase0Criteria(diagSnap);
  const ok4kCount = blobResults.filter((b) => b.size >= 3000 && b.ok).length;
  const aggressiveBattery = device ? isAggressiveBatteryBrand(device.manufacturer, device.brand) : false;

  const copyReport = () => {
    const report = formatDiagnosticsReport({
      device,
      perms,
      snap: diagSnap,
      logs,
    });
    navigator.clipboard?.writeText(report).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    addLog('คัดลอกรายงานทดสอบ Phase 0 ลงคลิปบอร์ดแล้ว');
  };

  return (
    <div className="relative z-10 w-full h-full flex flex-col bg-[#04060A]">
      {/* Header */}
      <div
        className="w-full max-w-[780px] mx-auto flex items-center px-3 pb-2"
        style={{ paddingTop: 'calc(var(--sat) + 0.625rem)' }}
      >
        <button
          type="button"
          onClick={onBack}
          style={{
            background: 'linear-gradient(180deg, #20292B 0%, #0A0E0F 100%)',
            borderColor: accentCss,
          }}
          className="h-[40px] px-3 rounded-[12px] border text-[13.5px] font-bold text-white flex items-center gap-1 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>กลับ</span>
        </button>
        <h2
          className="flex-1 text-center text-[17px] sm:text-[19px] font-black text-white flex items-center justify-center gap-2"
          style={{ textShadow: `0 0 10px ${accentCss}` }}
        >
          <Activity className="w-5 h-5" style={{ color: accentCss }} />
          <span>ศูนย์ทดสอบการเชื่อมต่อ (Phase 0)</span>
        </h2>
        <button
          type="button"
          onClick={() => void refreshSystem()}
          className="h-[38px] w-[38px] rounded-[11px] border border-white/15 bg-white/[0.04] flex items-center justify-center text-[#DCE6E9] cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4" style={{ paddingBottom: 'calc(var(--sab) + 2rem)' }}>
        <div className="w-full max-w-[780px] mx-auto space-y-3 pt-1">
          {/* Card A: Device Info */}
          <div className="rounded-[14px] border border-white/15 bg-[#0A0E12] p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-[14px] font-black text-white">
              <Smartphone className="w-4 h-4" style={{ color: accentCss }} />
              <span>A. ข้อมูลอุปกรณ์และ Play Services</span>
            </div>
            {device ? (
              <div className="grid grid-cols-2 gap-1.5 text-[12px] text-[#CBD6DA]">
                <div>เครื่อง: <strong className="text-white">{device.manufacturer} {device.model}</strong></div>
                <div>Android: <strong className="text-white">{device.androidRelease} (SDK {device.sdkInt})</strong></div>
                <div>Play Services: <strong className={device.playServicesAvailable ? 'text-emerald-300' : 'text-red-300'}>{device.playServicesAvailable ? `พร้อม (${device.playServicesVersion})` : 'ไม่พบ'}</strong></div>
                <div>Bluetooth LowPower: <strong className="text-white">{device.bluetoothOnlySupported ? 'รองรับ' : 'ไม่รองรับ'}</strong></div>
              </div>
            ) : (
              <div className="text-[12px] text-[#8FA0A6]">กำลังโหลด…</div>
            )}

            {aggressiveBattery && (
              <div className="rounded-[10px] border border-amber-400/45 bg-amber-950/35 p-2.5 text-[12px] text-amber-100 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-amber-300">
                  <BatteryCharging className="w-4 h-4 shrink-0" />
                  <span>คำเตือนประหยัดพลังงานเข้มข้น ({device?.manufacturer})</span>
                </div>
                <div>กรุณาตั้งค่าแบตเตอรี่เป็น &quot;ไม่จำกัด (Unrestricted)&quot; เพื่อให้ Nearby ไม่โดนตัดเมื่อพักจอ</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void transport.openBatterySettings()}
                    className="px-2.5 py-1 rounded-[7px] bg-amber-400 text-black text-[11.5px] font-bold cursor-pointer"
                  >
                    เปิดตั้งค่าแบตเตอรี่
                  </button>
                  <button
                    type="button"
                    onClick={() => void transport.openAppSettings()}
                    className="px-2.5 py-1 rounded-[7px] border border-amber-300/50 text-amber-100 text-[11.5px] font-bold cursor-pointer"
                  >
                    เปิดข้อมูลแอพ
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Card B: Permissions & Radio */}
          <div className="rounded-[14px] border border-white/15 bg-[#0A0E12] p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-[14px] font-black text-white">
              <ShieldCheck className="w-4 h-4" style={{ color: accentCss }} />
              <span>B. สิทธิ์และวิทยุไร้สาย</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[12px]">
              <StatusPill label="บลูทูธ" ok={Boolean(perms?.bluetoothEnabled)} />
              <StatusPill label="Location" ok={Boolean(perms?.locationEnabled)} />
              <StatusPill label="สิทธิ์แอพ" ok={perms?.state === 'granted'} />
              <StatusPill label="ไม่จำกัดแบต" ok={perms?.ignoringBatteryOptimizations === true} />
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => void transport.requestEnableBluetooth().then(refreshSystem)} className="px-2.5 py-1.5 rounded-[8px] border border-white/15 bg-white/[0.05] text-[12px] font-bold text-white cursor-pointer">
                เปิดบลูทูธ
              </button>
              <button type="button" onClick={() => void transport.openBluetoothSettings()} className="px-2.5 py-1.5 rounded-[8px] border border-white/15 bg-white/[0.05] text-[12px] font-bold text-white cursor-pointer">
                ตั้งค่าบลูทูธ
              </button>
              <button type="button" onClick={() => void transport.requestPermissions().then(refreshSystem)} className="px-2.5 py-1.5 rounded-[8px] border border-white/15 bg-white/[0.05] text-[12px] font-bold text-white cursor-pointer">
                ขอสิทธิ์ทั้งหมด
              </button>
              <button type="button" onClick={() => void transport.openLocationSettings()} className="px-2.5 py-1.5 rounded-[8px] border border-white/15 bg-white/[0.05] text-[12px] font-bold text-white cursor-pointer flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                <span>เปิด GPS</span>
              </button>
            </div>
          </div>

          {/* Card C: Transport Switches */}
          <div className="rounded-[14px] border border-white/15 bg-[#0A0E12] p-3.5 space-y-2">
            <div className="text-[14px] font-black text-white">C. สวิตช์ทดลองเชื่อมต่อ</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  const next = !keepScreenOn;
                  await transport.setKeepScreenOn(next);
                  setKeepScreenOn(next);
                  addLog(`Keep Screen On = ${next ? 'เปิด' : 'ปิด'}`);
                }}
                style={keepScreenOn ? { borderColor: accentCss, background: argbToCss(withAlpha(accent, 40)) } : undefined}
                className="px-3 h-[36px] rounded-[9px] border border-white/15 text-[12.5px] font-bold text-white cursor-pointer"
              >
                เปิดหน้าจอค้าง: {keepScreenOn ? 'เปิด' : 'ปิด'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const next = !bluetoothOnly;
                  await transport.setBluetoothOnly(next);
                  setBluetoothOnly(next);
                  addLog(`Bluetooth-Only (LowPower) = ${next ? 'เปิด' : 'ปิด'}`);
                }}
                style={bluetoothOnly ? { borderColor: accentCss, background: argbToCss(withAlpha(accent, 40)) } : undefined}
                className="px-3 h-[36px] rounded-[9px] border border-white/15 text-[12.5px] font-bold text-white cursor-pointer"
              >
                บังคับเฉพาะ Bluetooth (LowPower): {bluetoothOnly ? 'เปิด' : 'ปิด'}
              </button>
            </div>
          </div>

          {/* Card D: Pairing (Host / Guest + 4-digit authToken) */}
          <div className="rounded-[14px] border border-white/15 bg-[#0A0E12] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[14px] font-black text-white">
                <Bluetooth className="w-4 h-4" style={{ color: accentCss }} />
                <span>D. จับคู่ทดสอบ ({connectedId ? `เชื่อมแล้ว: ${connectedName}` : role === 'idle' ? 'ยังไม่เริ่ม' : role === 'host' ? 'Host รอเพื่อน' : 'Guest กำลังสแกน'})</span>
              </div>
              {connectedId && (
                <span className="text-[11px] font-mono-num text-emerald-300">BW: {bandwidth}</span>
              )}
            </div>

            {pendingAuth && (
              <div className="rounded-[11px] border border-cyan-400/55 bg-cyan-950/45 p-3 space-y-2">
                <div className="text-[13px] font-bold text-white">
                  คำขอเชื่อมต่อจาก {pendingAuth.displayName} • รหัสจับคู่ Nearby:
                </div>
                <div className="font-mono-num text-[28px] font-black tracking-[0.2em]" style={{ color: accentCss }}>
                  {pendingAuth.authToken || 'DEV'}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void transport.rejectConnection(pendingAuth.endpointId)}
                    className="h-[38px] rounded-[9px] border border-red-400/50 bg-red-950/40 text-[13px] font-bold text-red-200 cursor-pointer"
                  >
                    ปฏิเสธ
                  </button>
                  <button
                    type="button"
                    onClick={() => void transport.acceptConnection(pendingAuth.endpointId)}
                    style={{ backgroundColor: accentCss, color: '#070B0C' }}
                    className="h-[38px] rounded-[9px] text-[13px] font-black cursor-pointer"
                  >
                    รหัสตรงกัน — ยอมรับ
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  setRole('host');
                  await transport.disconnect();
                  await transport.startHosting({ displayName: 'DiagHost', roomTag: 'DIAG' });
                  addLog('เริ่ม Host โหมดทดสอบสัญญาณ (Tag #DIAG)');
                }}
                className="px-3 h-[38px] rounded-[9px] border border-white/15 bg-white/[0.06] text-[12.5px] font-bold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5" style={{ color: accentCss }} />
                <span>เปิดห้องรอ (Host)</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  setRole('guest');
                  setEndpoints([]);
                  await transport.disconnect();
                  await transport.startDiscovery();
                  addLog('เริ่มค้นหาเครื่องเพื่อน (Guest Discovery)');
                }}
                className="px-3 h-[38px] rounded-[9px] border border-white/15 bg-white/[0.06] text-[12.5px] font-bold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Loader2 className={`w-3.5 h-3.5 ${role === 'guest' && !connectedId ? 'animate-spin' : ''}`} />
                <span>ค้นหา (Guest)</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  setRole('idle');
                  setAutoPing(false);
                  await transport.disconnect();
                  addLog('หยุดการเชื่อมต่อทั้งหมด');
                }}
                className="px-3 h-[38px] rounded-[9px] border border-red-400/40 bg-red-950/30 text-[12.5px] font-bold text-red-200 cursor-pointer"
              >
                ตัด/รีเซ็ต
              </button>
            </div>

            {role === 'guest' && !connectedId && endpoints.length > 0 && (
              <div className="space-y-1.5">
                {endpoints.map((ep) => (
                  <button
                    key={ep.endpointId}
                    type="button"
                    onClick={() => {
                      reconnectStartedAt.current = Date.now();
                      void transport.connect(ep.endpointId);
                      addLog(`กำลังขอเชื่อมต่อไปยัง ${ep.displayName}`);
                    }}
                    className="w-full rounded-[10px] border border-white/15 bg-[#06090D] p-2.5 flex items-center justify-between text-left cursor-pointer"
                  >
                    <span className="text-[13px] font-bold text-white">{ep.displayName} #{ep.roomTag}</span>
                    <span className="text-[12px] font-black" style={{ color: accentCss }}>เชื่อมต่อ</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Card E: Ping & Latency */}
          <div className="rounded-[14px] border border-white/15 bg-[#0A0E12] p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-[14px] font-black text-white">
              <Timer className="w-4 h-4" style={{ color: accentCss }} />
              <span>E. ทดสอบ Latency (Ping / Pong)</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              <Metric label="ส่ง" val={String(diagSnap.pingStats.sent)} />
              <Metric label="รับ" val={String(diagSnap.pingStats.received)} />
              <Metric label="ตกหล่น" val={String(diagSnap.pingStats.lost)} />
              <Metric label="ล่าสุด" val={diagSnap.pingStats.lastRttMs !== null ? `${diagSnap.pingStats.lastRttMs}ms` : '-'} />
              <Metric label="มัธยฐาน" val={diagSnap.pingStats.medianRttMs !== null ? `${diagSnap.pingStats.medianRttMs}ms` : '-'} />
              <Metric label="สูงสุด" val={diagSnap.pingStats.maxRttMs !== null ? `${diagSnap.pingStats.maxRttMs}ms` : '-'} />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!connectedId}
                onClick={sendOnePing}
                className="px-3 h-[36px] rounded-[9px] border border-white/15 bg-white/[0.06] text-[12.5px] font-bold text-white cursor-pointer disabled:opacity-40"
              >
                ส่ง Ping 1 ครั้ง
              </button>
              <button
                type="button"
                disabled={!connectedId}
                onClick={() => setAutoPing((v) => !v)}
                style={autoPing ? { borderColor: accentCss, background: argbToCss(withAlpha(accent, 45)) } : undefined}
                className="px-3 h-[36px] rounded-[9px] border border-white/15 bg-white/[0.06] text-[12.5px] font-bold text-white cursor-pointer disabled:opacity-40"
              >
                Ping อัตโนมัติ 1Hz: {autoPing ? 'กำลังทำงาน' : 'ปิด'}
              </button>
            </div>
          </div>

          {/* Card F: Payload & Integrity */}
          <div className="rounded-[14px] border border-white/15 bg-[#0A0E12] p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-[14px] font-black text-white">
              <PackageCheck className="w-4 h-4" style={{ color: accentCss }} />
              <span>F. ทดสอบความสมบูรณ์ข้อมูล (Checksum)</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!connectedId} onClick={() => void sendBlob(100)} className="px-3 h-[36px] rounded-[9px] border border-white/15 bg-white/[0.05] text-[12.5px] font-bold text-white cursor-pointer disabled:opacity-40">
                100 B
              </button>
              <button type="button" disabled={!connectedId} onClick={() => void sendBlob(1000)} className="px-3 h-[36px] rounded-[9px] border border-white/15 bg-white/[0.05] text-[12.5px] font-bold text-white cursor-pointer disabled:opacity-40">
                1 KB
              </button>
              <button type="button" disabled={!connectedId} onClick={() => void sendBlob(3400)} className="px-3 h-[36px] rounded-[9px] border border-white/15 bg-white/[0.05] text-[12.5px] font-bold text-white cursor-pointer disabled:opacity-40">
                ~4 KB
              </button>
              <button type="button" disabled={!connectedId} onClick={() => void send20Blobs4KB()} className="px-3 h-[36px] rounded-[9px] border border-emerald-400/50 bg-emerald-950/35 text-[12.5px] font-bold text-emerald-200 cursor-pointer disabled:opacity-40">
                ส่ง ~4KB x 20 ครั้งรวด
              </button>
            </div>
            <div className="text-[12px] text-[#B8C6CB]">
              4KB ผ่านแล้ว: <strong className="text-white">{ok4kCount} / 20</strong> ครั้ง
            </div>
          </div>

          {/* Card G: Disconnect & Reconnect checks */}
          <div className="rounded-[14px] border border-white/15 bg-[#0A0E12] p-3.5 space-y-2.5">
            <div className="text-[14px] font-black text-white">G. วัดเวลาตรวจพบหลุด &amp; เชื่อมต่อใหม่</div>
            <div className="grid grid-cols-2 gap-2 text-[12px] text-[#CBD6DA]">
              <div>ตรวจพบหลุด: <strong className="text-white">{disconnectDetectedMs !== null ? `${(disconnectDetectedMs / 1000).toFixed(2)}s` : '-'}</strong></div>
              <div>เชื่อมต่อใหม่: <strong className="text-white">{reconnectDurationMs !== null ? `${(reconnectDurationMs / 1000).toFixed(2)}s` : '-'}</strong></div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  disconnectStartedAt.current = Date.now();
                  addLog('เริ่มจับเวลาทดสอบตัดสัญญาณ (ปิด BT/เดินออกนอกระยะ หรือกดตัด)');
                }}
                className="px-3 h-[34px] rounded-[8px] border border-white/15 bg-white/[0.05] text-[12px] font-bold text-white cursor-pointer"
              >
                เริ่มจับเวลาหลุด
              </button>
              <button
                type="button"
                onClick={() => setScreenLockSurvived((v) => !v)}
                className="px-3 h-[34px] rounded-[8px] border border-white/15 bg-white/[0.05] text-[12px] font-bold text-white cursor-pointer"
              >
                ล็อกจอ 30วิ: {screenLockSurvived ? 'ผ่าน' : 'ยัง'}
              </button>
              <button
                type="button"
                onClick={() => setAppSwitchSurvived((v) => !v)}
                className="px-3 h-[34px] rounded-[8px] border border-white/15 bg-white/[0.05] text-[12px] font-bold text-white cursor-pointer"
              >
                สลับแอพ 15วิ: {appSwitchSurvived ? 'ผ่าน' : 'ยัง'}
              </button>
            </div>
          </div>

          {/* Summary Criteria Card */}
          <div className="rounded-[14px] border border-white/15 bg-[#0A0E12] p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-black text-white">สรุปเกณฑ์ Phase 0</span>
              <button
                type="button"
                onClick={copyReport}
                className="px-3 h-[32px] rounded-[8px] border border-white/20 bg-white/[0.06] text-[12px] font-bold text-white flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <ClipboardCheck className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'คัดลอกแล้ว' : 'คัดลอกรายงาน'}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[12px]">
              <StatusPill label="Ping <300ms" ok={evalRes.pingPass} />
              <StatusPill label="4KB x20 ผ่าน" ok={evalRes.blob4kPass} />
              <StatusPill label="จับหลุด ≤8s" ok={evalRes.disconnectDetectPass} />
              <StatusPill label="ต่อใหม่ ≤20s" ok={evalRes.reconnectPass} />
            </div>
          </div>

          {/* Card H: Live Log */}
          <div className="rounded-[14px] border border-white/15 bg-[#06090C] p-3 space-y-1.5">
            <div className="text-[12.5px] font-bold text-[#9AA8AE]">H. บันทึกเหตุการณ์ล่าสุด</div>
            <div className="max-h-[160px] overflow-y-auto font-mono-num text-[11px] text-[#C8D4D8] space-y-0.5">
              {logs.length === 0 ? (
                <div className="text-[#627076]">ยังไม่มีเหตุการณ์</div>
              ) : (
                logs.map((l, i) => <div key={i}>{l}</div>)
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatusPill({ label, ok }: { label: string; ok: boolean }) {
  return (
    <div
      className={`rounded-[9px] border px-2.5 py-1.5 flex items-center gap-1.5 font-bold ${
        ok
          ? 'border-emerald-400/45 bg-emerald-950/35 text-emerald-200'
          : 'border-white/15 bg-white/[0.03] text-[#8E9A9E]'
      }`}
    >
      {ok ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <XCircle className="w-3.5 h-3.5 text-[#647074] shrink-0" />}
      <span className="truncate">{label}</span>
    </div>
  );
}

function Metric({ label, val }: { label: string; val: string }) {
  return (
    <div className="rounded-[9px] border border-white/10 bg-[#05080B] py-1.5 px-1">
      <div className="text-[10.5px] text-[#8FA0A6]">{label}</div>
      <div className="font-mono-num text-[13px] font-black text-white mt-0.5">{val}</div>
    </div>
  );
}
