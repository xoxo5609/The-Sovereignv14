import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bluetooth,
  Check,
  ChevronLeft,
  Copy,
  Delete,
  DoorOpen,
  Loader2,
  LogOut,
  MapPin,
  QrCode,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  Trash2,
  Wifi,
  Zap,
} from 'lucide-react';
import QRCode from 'qrcode';
import { Prefs, SettingsState, argbToCss, clampDisplayName, formatSeconds } from '../engine/prefs';
import { lerpColor, withAlpha } from '../engine/fx';
import { Sfx, SfxId } from '../engine/sfx';
import { OnlineSession, OnlineSessionSnapshot } from '../net/session';
import { DeviceDiagnosticInfo, PermissionCheckResult } from '../net/transport';

interface OnlineLobbyProps {
  accent: number;
  settings: SettingsState;
  session: OnlineSession;
  snap: OnlineSessionSnapshot;
  onBack: () => void;
}

const ONLINE_TIMER_CHOICES = [0, 15, 30, 60, 120, 300, 600] as const;

export function OnlineLobby({ accent, settings, session, snap, onBack }: OnlineLobbyProps) {
  const accentCss = argbToCss(accent);
  const [nameInput, setNameInput] = useState(settings.displayName || 'ผู้เล่น');
  const [devInfo, setDevInfo] = useState<DeviceDiagnosticInfo | null>(null);
  const [perms, setPerms] = useState<PermissionCheckResult | null>(null);
  const [supported, setSupported] = useState<boolean>(true);
  const [checking, setChecking] = useState<boolean>(false);

  // Guest PIN entry state
  const [selectedEndpointId, setSelectedEndpointId] = useState<string | null>(null);
  const [pinDigits, setPinDigits] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Host offline QR data URL
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [showQr, setShowQr] = useState<boolean>(true);
  const [copiedPin, setCopiedPin] = useState<boolean>(false);

  const refreshReadiness = useCallback(async () => {
    setChecking(true);
    try {
      const [sup, dev, perm] = await Promise.all([
        session.transport.isSupported(),
        session.transport.getDeviceInfo(),
        session.transport.getPermissionState(),
      ]);
      setSupported(sup);
      setDevInfo(dev);
      setPerms(perm);
    } catch {
      // ignore readiness errors
    } finally {
      setChecking(false);
    }
  }, [session.transport]);

  useEffect(() => {
    void refreshReadiness();
    const onFocus = () => {
      void refreshReadiness();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refreshReadiness]);

  // Countdown tick for lockout
  useEffect(() => {
    if (snap.lockoutUntilMs <= Date.now()) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [snap.lockoutUntilMs]);

  // Generate offline QR code when roomCode updates
  useEffect(() => {
    if (!snap.roomCode) {
      setQrUrl(null);
      return;
    }
    const payload = `SOV1|${snap.roomTag}|${snap.roomCode}`;
    QRCode.toDataURL(payload, {
      width: 180,
      margin: 2,
      color: { dark: '#060A0C', light: '#F8FAFC' },
    })
      .then((url) => setQrUrl(url))
      .catch(() => setQrUrl(null));
  }, [snap.roomCode, snap.roomTag]);

  const handleNameChange = (val: string) => {
    setNameInput(val);
    Prefs.update({ displayName: val });
  };

  const cleanName = clampDisplayName(nameInput);

  const ensureNativeReady = async (): Promise<boolean> => {
    if (session.transport.kind !== 'native') return true;
    const perm = await session.transport.getPermissionState();
    setPerms(perm);
    if (!perm.playServicesAvailable) return false;
    if (perm.state !== 'granted') {
      const asked = await session.transport.requestPermissions();
      setPerms(asked);
      if (asked.state !== 'granted') return false;
    }
    if (!perm.bluetoothEnabled) {
      const enabled = await session.transport.requestEnableBluetooth();
      await refreshReadiness();
      if (!enabled) return false;
    }
    if ((devInfo?.sdkInt ?? 31) <= 30 && !perm.locationEnabled) {
      return false;
    }
    return true;
  };

  const handleHost = async () => {
    Sfx.play(SfxId.CLICK);
    const ok = await ensureNativeReady();
    if (!ok) return;
    await session.hostRoom(cleanName, {
      hostWhite: true,
      fide: settings.fideRules,
      moveSeconds: settings.timerOn ? settings.moveSeconds : 0,
    });
  };

  const handleDiscover = async () => {
    Sfx.play(SfxId.CLICK);
    const ok = await ensureNativeReady();
    if (!ok) return;
    setSelectedEndpointId(null);
    setPinDigits('');
    await session.startDiscovering(cleanName);
  };

  const handleSubmitPin = async () => {
    if (!selectedEndpointId || pinDigits.length !== 6) return;
    Sfx.play(SfxId.CLICK);
    await session.joinRoom(selectedEndpointId, pinDigits);
  };

  const handleQuickRejoin = async (roomTag?: string) => {
    Sfx.play(SfxId.CLICK);
    const ok = await ensureNativeReady();
    if (!ok) return;
    setSelectedEndpointId(null);
    setPinDigits('');
    await session.quickRejoinTrusted(roomTag, cleanName);
  };

  const lockoutSec = Math.max(0, Math.ceil((snap.lockoutUntilMs - nowMs) / 1000));
  const needsPerms = session.transport.kind === 'native' && perms && perms.state !== 'granted';
  const needsBt = session.transport.kind === 'native' && perms && !perms.bluetoothEnabled;
  const needsLocation =
    session.transport.kind === 'native' && perms && !perms.locationEnabled && (devInfo?.sdkInt ?? 31) <= 30;
  const missingPlayServices = session.transport.kind === 'native' && perms && !perms.playServicesAvailable;

  const sovereignEndpoints = snap.endpoints.filter((e) => e.isSovereign);
  const selectedEp = snap.endpoints.find((e) => e.endpointId === selectedEndpointId) || null;
  const hostRoomPersistent = snap.role === 'host' && (snap.phase === 'HOSTING' || snap.phase === 'LOBBY_READY');

  return (
    <div className="relative z-10 w-full h-full flex flex-col bg-[#05070B]/95">
      {/* Header */}
      <div
        className="w-full max-w-[680px] mx-auto flex items-center px-3 pb-2"
        style={{ paddingTop: 'calc(var(--sat) + 0.625rem)' }}
      >
        <button
          type="button"
          onClick={() => {
            Sfx.play(SfxId.CLICK);
            if (snap.phase === 'IDLE' || hostRoomPersistent) {
              onBack();
            } else if (snap.phase === 'LOBBY_READY') {
              void session.closeRoom();
            } else {
              void session.resetToIdle();
            }
          }}
          style={{
            background: 'linear-gradient(180deg, #20292B 0%, #0A0E0F 100%)',
            borderColor: accentCss,
          }}
          className="h-[40px] px-3 rounded-[12px] border text-[13.5px] font-bold text-white transition-all hover:brightness-110 active:scale-95 cursor-pointer flex items-center gap-1 whitespace-nowrap"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{snap.phase === 'IDLE' || hostRoomPersistent ? 'เมนูหลัก' : 'ยกเลิก'}</span>
        </button>

        <h2
          className="flex-1 text-center text-[19px] sm:text-[21px] font-black tracking-[0.04em] text-white flex items-center justify-center gap-2"
          style={{ textShadow: `0 0 10px ${accentCss}` }}
        >
          <Bluetooth className="w-5 h-5" style={{ color: accentCss }} />
          <span>เล่นผ่านบลูทูธ</span>
        </h2>

        <button
          type="button"
          onClick={() => void refreshReadiness()}
          className="h-[38px] w-[38px] rounded-[11px] border border-white/15 bg-white/[0.04] flex items-center justify-center text-[#C8D4D8] hover:bg-white/[0.1] cursor-pointer"
          title="ตรวจสอบความพร้อมใหม่"
        >
          <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Scroll Body */}
      <div className="flex-1 overflow-y-auto px-4" style={{ paddingBottom: 'calc(var(--sab) + 2rem)' }}>
        <div className="w-full max-w-[680px] mx-auto space-y-3.5 pt-1">
          {/* Web DevTransport mode notice */}
          {session.transport.kind === 'dev' && (
            <div className="rounded-[12px] border border-cyan-400/35 bg-cyan-950/30 px-3.5 py-2.5 text-[12px] text-cyan-100 flex items-start gap-2.5">
              <Wifi className="w-4 h-4 shrink-0 text-cyan-300 mt-0.5" />
              <div>
                <div className="font-bold">โหมดพรีวิวบนเว็บ (BroadcastChannel)</div>
                <div className="text-cyan-200/80 mt-0.5">
                  เปิดเว็บนี้ในแท็บเบราว์เซอร์อีกแท็บหนึ่งเพื่อลองสร้างห้องและเข้าร่วมห้องแบบเรียลไทม์ (บนมือถือ Android APK จะใช้ Google Nearby Bluetooth จริง)
                </div>
              </div>
            </div>
          )}

          {/* Native unsupported / Play Services missing */}
          {(!supported || missingPlayServices) && (
            <div className="rounded-[14px] border border-red-400/50 bg-red-950/40 p-3.5 text-[13px] text-red-100 flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 shrink-0 text-red-400 mt-0.5" />
              <div>
                <div className="font-bold">อุปกรณ์ยังไม่พร้อมเชื่อมต่อ Nearby</div>
                <div className="text-red-200/85 mt-1">
                  ไม่พบ Google Play Services หรืออุปกรณ์ไม่รองรับ Google Nearby Connections API
                </div>
              </div>
            </div>
          )}

          {/* Readiness Alerts & Quick Fix Buttons (Android) */}
          {session.transport.kind === 'native' && (needsPerms || needsBt || needsLocation) && (
            <div className="rounded-[14px] border border-amber-400/45 bg-amber-950/35 p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-[13.5px] font-bold text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>กรุณาเปิดการใช้งานและอนุญาตสิทธิ์ก่อนเล่นผ่านบลูทูธ</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {needsPerms && (
                  <>
                    <button
                      type="button"
                      onClick={() => void session.transport.requestPermissions().then(() => refreshReadiness())}
                      className="px-3 py-2 rounded-[10px] bg-amber-500 text-black text-[12.5px] font-bold cursor-pointer active:scale-95"
                    >
                      อนุญาตสิทธิ์อุปกรณ์ใกล้เคียง
                    </button>
                    <button
                      type="button"
                      onClick={() => void session.transport.openAppSettings()}
                      className="px-3 py-2 rounded-[10px] border border-amber-400/50 text-amber-100 text-[12.5px] font-bold cursor-pointer"
                    >
                      เปิดตั้งค่าแอพ
                    </button>
                  </>
                )}
                {needsBt && (
                  <>
                    <button
                      type="button"
                      onClick={() => void session.transport.requestEnableBluetooth().then(() => refreshReadiness())}
                      className="px-3 py-2 rounded-[10px] bg-sky-500 text-black text-[12.5px] font-bold cursor-pointer active:scale-95"
                    >
                      เปิดบลูทูธ
                    </button>
                    <button
                      type="button"
                      onClick={() => void session.transport.openBluetoothSettings()}
                      className="px-3 py-2 rounded-[10px] border border-sky-400/50 text-sky-100 text-[12.5px] font-bold cursor-pointer"
                    >
                      ไปที่ตั้งค่าบลูทูธ
                    </button>
                  </>
                )}
                {needsLocation && (
                  <button
                    type="button"
                    onClick={() => void session.transport.openLocationSettings()}
                    className="px-3 py-2 rounded-[10px] bg-emerald-500 text-black text-[12.5px] font-bold cursor-pointer flex items-center gap-1"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>เปิดบริการตำแหน่ง (GPS)</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Error Banner */}
          {snap.error && (
            <div className="rounded-[12px] border border-red-400/55 bg-red-950/45 px-3.5 py-2.5 text-[13px] font-semibold text-red-100">
              {snap.error}
            </div>
          )}

          {/* Notice Banner */}
          {snap.notice && (
            <div className="rounded-[12px] border border-cyan-400/40 bg-cyan-950/35 px-3.5 py-2.5 text-[12.5px] font-semibold text-cyan-100">
              {snap.notice}
            </div>
          )}

          {/* PHASE: IDLE -> Name + Trusted Rejoin + Create / Join */}
          {snap.phase === 'IDLE' && (
            <>
              <div
                className="rounded-[16px] border p-4 space-y-2.5"
                style={{
                  background: 'linear-gradient(180deg, #161F22 0%, #090D0E 100%)',
                  borderColor: argbToCss(withAlpha(accent, 115)),
                }}
              >
                <label className="block text-[13.5px] font-bold text-white">
                  ชื่อของคุณ (แสดงให้เพื่อนเห็น)
                </label>
                <input
                  type="text"
                  maxLength={16}
                  value={nameInput}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="ผู้เล่น"
                  className="w-full h-[44px] rounded-[11px] border border-white/20 bg-[#05080A] px-3.5 text-[15px] font-bold text-white focus:outline-none focus:border-white/60"
                />
                <div className="text-[11.5px] text-[#8FA0A6]">
                  สูงสุด 16 ตัวอักษร • เชื่อมต่อแบบ 1 ต่อ 1 ออฟไลน์ ไม่ใช้อินเทอร์เน็ต
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => void handleHost()}
                  style={{
                    background: `linear-gradient(180deg, ${accentCss} 0%, ${argbToCss(lerpColor(accent, 0xff000000, 0.38))} 100%)`,
                    borderColor: argbToCss(lerpColor(accent, 0xffffffff, 0.5)),
                    color: '#070B0C',
                    boxShadow: `0 8px 26px ${argbToCss(withAlpha(accent, 75))}`,
                  }}
                  className="rounded-[16px] border p-4 text-left transition-all hover:brightness-110 active:scale-[0.98] cursor-pointer space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[17px] font-black">สร้างห้อง (Host)</span>
                    <Radio className="w-5 h-5" />
                  </div>
                  <p className="text-[12.5px] font-semibold opacity-80">
                    รับรหัสห้อง 6 หลัก + QR ให้เพื่อนสแกน/กรอกเพื่อเข้าเล่น
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => void handleDiscover()}
                  style={{
                    background: 'linear-gradient(180deg, rgba(28, 37, 40, 0.92) 0%, rgba(10, 14, 15, 0.96) 100%)',
                    borderColor: argbToCss(withAlpha(accent, 170)),
                  }}
                  className="rounded-[16px] border p-4 text-left text-white transition-all hover:brightness-110 active:scale-[0.98] cursor-pointer space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[17px] font-black">เข้าร่วมห้อง (Guest)</span>
                    <Bluetooth className="w-5 h-5" style={{ color: accentCss }} />
                  </div>
                  <p className="text-[12.5px] text-[#B6C3C7]">
                    ค้นหาเครื่องเพื่อนที่เปิดห้องไว้ใกล้ ๆ (ห้องที่เคยเข้าแล้วแตะเข้าได้ทันทีไม่ต้องใส่รหัส)
                  </p>
                </button>
              </div>

              {snap.trustedRooms.length > 0 && (
                <div className="rounded-[16px] border border-emerald-400/40 bg-emerald-950/25 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2 text-[13px] font-bold text-emerald-200">
                    <Zap className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>ห้องที่เคยเชื่อมต่อ (เข้าได้ทันทีไม่ต้องใส่รหัสซ้ำ)</span>
                  </div>
                  <div className="space-y-2">
                    {snap.trustedRooms.slice(0, 3).map((room) => (
                      <div
                        key={room.roomTag}
                        className="rounded-[12px] border border-emerald-400/30 bg-[#060B0A] p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[14px] font-black text-white truncate">{room.peerName}</div>
                          <div className="text-[11.5px] font-mono-num text-emerald-300/80">Room #{room.roomTag}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleQuickRejoin(room.roomTag)}
                            style={{ backgroundColor: accentCss, color: '#070B0C' }}
                            className="h-[34px] px-3 rounded-[9px] text-[12.5px] font-black cursor-pointer active:scale-95"
                          >
                            เข้าห้องทันที
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              Sfx.play(SfxId.CLICK);
                              session.forgetTrustedRoom(room.roomTag);
                            }}
                            title="ลืมห้องนี้"
                            className="h-[34px] w-[34px] rounded-[9px] border border-white/15 bg-white/[0.04] text-[#9FB0B6] hover:text-red-300 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* PHASE: HOSTING */}
          {snap.phase === 'HOSTING' && (
            <div
              className="rounded-[18px] border p-4 sm:p-5 space-y-4"
              style={{
                background: 'linear-gradient(180deg, #161F22 0%, #080B0D 100%)',
                borderColor: argbToCss(withAlpha(accent, 145)),
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[14px] font-bold text-[#DCE6E9]">
                  <Loader2 className="w-4 h-4 animate-spin" style={{ color: accentCss }} />
                  <span>กำลังรอเพื่อนเชื่อมต่อ…</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQr((q) => !q)}
                  className="px-2.5 py-1.5 rounded-[9px] border border-white/15 bg-white/[0.04] text-[12px] font-semibold text-[#D6E0E2] flex items-center gap-1 cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>{showQr ? 'ซ่อน QR' : 'แสดง QR'}</span>
                </button>
              </div>

              {/* 6-digit PIN + QR */}
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 py-2 rounded-[14px] bg-[#05080A] border border-white/10 p-4">
                <div className="text-center space-y-1.5">
                  <div className="text-[11.5px] font-semibold text-[#8FA0A6]">รหัสห้อง 6 หลัก (บอกเพื่อนให้กรอก)</div>
                  <div
                    className="font-mono-num text-[34px] sm:text-[38px] font-black tracking-[0.18em]"
                    style={{ color: accentCss }}
                  >
                    {snap.roomCode.slice(0, 3)} {snap.roomCode.slice(3)}
                  </div>
                  <div className="text-[11.5px] text-[#96A6AC]">
                    ชื่อห้อง: <strong className="text-white">{snap.myName}</strong> • Tag #{snap.roomTag}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(snap.roomCode).catch(() => undefined);
                      setCopiedPin(true);
                      setTimeout(() => setCopiedPin(false), 1800);
                    }}
                    className="mt-1 inline-flex items-center gap-1 px-3 py-1 rounded-[8px] border border-white/15 bg-white/[0.05] text-[12px] text-[#DCE6E9] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedPin ? 'คัดลอกรหัสแล้ว' : 'คัดลอกรหัส'}</span>
                  </button>
                </div>

                {showQr && qrUrl && (
                  <div className="p-2 rounded-[12px] bg-white shadow-md">
                    <img src={qrUrl} alt="QR รหัสห้อง" className="w-[128px] h-[128px] block" />
                  </div>
                )}
              </div>

              {/* Pre-game Config while waiting */}
              <HostConfigEditor
                accent={accent}
                config={snap.config}
                onChange={(patch) => session.updatePreGameConfig(patch)}
              />

              <div className="rounded-[11px] border border-emerald-400/30 bg-emerald-950/25 px-3 py-2 text-[12px] text-emerald-200/95 leading-relaxed">
                ห้องจะยังเปิดอยู่ตราบใดที่คุณยังอยู่ในแอพและเปิดบลูทูธ — เพื่อนที่เคยเข้าแล้วจะกดกลับเข้ามาได้ทันทีโดยไม่ต้องใส่รหัสซ้ำ
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    Sfx.play(SfxId.CLICK);
                    onBack();
                  }}
                  className="w-full h-[44px] rounded-[12px] border border-white/20 bg-white/[0.06] text-[13.5px] font-bold text-white cursor-pointer active:scale-[0.98] flex items-center justify-center gap-1.5"
                >
                  <DoorOpen className="w-4 h-4" style={{ color: accentCss }} />
                  <span>พับไปหน้าเมนู (เปิดห้องค้างไว้)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    Sfx.play(SfxId.CLICK);
                    void session.closeRoom();
                  }}
                  className="w-full h-[44px] rounded-[12px] border border-red-400/50 bg-red-950/35 text-[13.5px] font-bold text-red-200 cursor-pointer active:scale-[0.98] flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-4 h-4" />
                  <span>ปิดห้อง</span>
                </button>
              </div>
            </div>
          )}

          {/* PHASE: DISCOVERING / CONNECTING / HANDSHAKE (Guest) */}
          {(snap.phase === 'DISCOVERING' || snap.phase === 'CONNECTING' || snap.phase === 'HANDSHAKE') && (
            <div
              className="rounded-[18px] border p-4 space-y-3.5"
              style={{
                background: 'linear-gradient(180deg, #161F22 0%, #080B0D 100%)',
                borderColor: argbToCss(withAlpha(accent, 145)),
              }}
            >
              {snap.phase !== 'DISCOVERING' ? (
                <div className="py-8 flex flex-col items-center gap-3 text-center">
                  <Loader2 className="w-8 h-8 animate-spin" style={{ color: accentCss }} />
                  <div className="text-[16px] font-bold text-white">
                    {snap.phase === 'CONNECTING' ? 'กำลังเชื่อมต่อกับเครื่องเพื่อน…' : 'กำลังยืนยันรหัสห้องแบบปลอดภัย…'}
                  </div>
                  <button
                    type="button"
                    onClick={() => void session.startDiscovering(cleanName)}
                    className="mt-2 px-4 h-[38px] rounded-[10px] border border-white/20 text-[13px] font-bold text-[#DCE6E9] cursor-pointer"
                  >
                    ยกเลิกการเชื่อมต่อ
                  </button>
                </div>
              ) : selectedEp ? (
                /* 6-digit PIN Keypad */
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[12px] text-[#8FA0A6]">เชื่อมต่อเข้าห้องของ</div>
                      <div className="text-[17px] font-black text-white">
                        {selectedEp.displayName} <span className="text-[12px] font-mono-num text-[#9EB0B6]">#{selectedEp.roomTag}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEndpointId(null);
                        setPinDigits('');
                      }}
                      className="px-3 h-[34px] rounded-[9px] border border-white/15 text-[12px] font-bold text-[#D6E0E2] cursor-pointer"
                    >
                      เลือกห้องอื่น
                    </button>
                  </div>

                  {/* PIN Boxes */}
                  <div className="grid grid-cols-6 gap-2 max-w-[320px] mx-auto pt-1">
                    {[0, 1, 2, 3, 4, 5].map((idx) => (
                      <div
                        key={idx}
                        className="h-[52px] rounded-[12px] border flex items-center justify-center font-mono-num text-[24px] font-black"
                        style={{
                          borderColor: idx < pinDigits.length ? accentCss : 'rgba(255,255,255,0.18)',
                          background: '#05080A',
                          color: idx < pinDigits.length ? accentCss : '#4B5558',
                        }}
                      >
                        {pinDigits[idx] ?? '•'}
                      </div>
                    ))}
                  </div>

                  {lockoutSec > 0 && (
                    <div className="text-center text-[13px] font-bold text-amber-300">
                      กรอกรหัสผิดครบ 5 ครั้ง กรุณารออีก {lockoutSec} วินาที
                    </div>
                  )}

                  {/* Numeric Keypad */}
                  <div className="grid grid-cols-3 gap-2 max-w-[300px] mx-auto">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'ล้าง', '0', 'ลบ'].map((k) => (
                      <button
                        key={k}
                        type="button"
                        disabled={lockoutSec > 0}
                        onClick={() => {
                          Sfx.play(SfxId.CLICK);
                          if (k === 'ล้าง') setPinDigits('');
                          else if (k === 'ลบ') setPinDigits((p) => p.slice(0, -1));
                          else setPinDigits((p) => (p.length < 6 ? p + k : p));
                        }}
                        className="h-[50px] rounded-[12px] border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] active:scale-95 text-[18px] font-bold text-white flex items-center justify-center cursor-pointer disabled:opacity-40"
                      >
                        {k === 'ลบ' ? <Delete className="w-5 h-5" /> : k}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={pinDigits.length !== 6 || lockoutSec > 0}
                    onClick={() => void handleSubmitPin()}
                    style={{
                      background:
                        pinDigits.length === 6 && lockoutSec === 0
                          ? `linear-gradient(180deg, ${accentCss} 0%, ${argbToCss(lerpColor(accent, 0xff000000, 0.35))} 100%)`
                          : 'rgba(255,255,255,0.08)',
                      color: pinDigits.length === 6 && lockoutSec === 0 ? '#070B0C' : '#7D8A8E',
                    }}
                    className="w-full h-[48px] rounded-[12px] border border-white/15 text-[15px] font-black cursor-pointer disabled:cursor-not-allowed"
                  >
                    เชื่อมต่อเข้าห้อง
                  </button>
                </div>
              ) : (
                /* Discovered rooms list */
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[14px] font-bold text-white">
                      <Loader2 className="w-4 h-4 animate-spin" style={{ color: accentCss }} />
                      <span>กำลังค้นหาห้องรอบข้าง…</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void session.startDiscovering(cleanName)}
                      className="px-2.5 h-[32px] rounded-[8px] border border-white/15 bg-white/[0.04] text-[12px] font-bold text-[#DCE6E9] cursor-pointer"
                    >
                      สแกนใหม่
                    </button>
                  </div>

                  {snap.autoJoinRoomTag && (
                    <div className="rounded-[11px] border border-emerald-400/40 bg-emerald-950/35 px-3 py-2 flex items-center justify-between gap-2 text-[12px] text-emerald-100">
                      <span className="font-semibold">
                        กำลังรอห้อง <strong className="font-mono-num">#{snap.autoJoinRoomTag}</strong> เพื่อเข้าอัตโนมัติ (ไม่ต้องใส่รหัส)…
                      </span>
                      <button
                        type="button"
                        onClick={() => session.cancelAutoJoin()}
                        className="px-2.5 py-1 rounded-[7px] border border-white/20 text-[11px] font-bold text-white cursor-pointer shrink-0"
                      >
                        หยุดรอด่วน
                      </button>
                    </div>
                  )}

                  {sovereignEndpoints.length === 0 ? (
                    <div className="py-8 text-center text-[13px] text-[#8FA0A6] rounded-[12px] border border-dashed border-white/15">
                      ยังไม่พบห้องเกม The Sovereign ในระยะบลูทูธ
                      <div className="text-[11.5px] mt-1 text-[#6C7B81]">
                        ให้เพื่อนกด &quot;สร้างห้อง (Host)&quot; และวางเครื่องใกล้กันภายใน 3–5 เมตร
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {sovereignEndpoints.map((ep) => {
                        const isTrusted = snap.trustedRooms.some((r) => r.roomTag === ep.roomTag);
                        return (
                          <div
                            key={ep.endpointId}
                            onClick={() => {
                              Sfx.play(SfxId.CLICK);
                              if (isTrusted) {
                                void session.joinRoomTrusted(ep.endpointId, ep.roomTag);
                              } else {
                                setSelectedEndpointId(ep.endpointId);
                                setPinDigits('');
                              }
                            }}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                Sfx.play(SfxId.CLICK);
                                if (isTrusted) {
                                  void session.joinRoomTrusted(ep.endpointId, ep.roomTag);
                                } else {
                                  setSelectedEndpointId(ep.endpointId);
                                  setPinDigits('');
                                }
                              }
                            }}
                            className={`w-full rounded-[13px] border bg-[#080C0E] hover:border-white/35 p-3.5 flex items-center justify-between gap-2 text-left transition-all active:scale-[0.98] cursor-pointer ${
                              isTrusted ? 'border-emerald-400/50' : 'border-white/15'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-[15.5px] font-black text-white truncate">{ep.displayName}</div>
                              <div className="text-[12px] font-mono-num text-[#8FA0A6]">Room Tag #{ep.roomTag}</div>
                              {isTrusted && (
                                <div className="text-[11.5px] font-bold text-emerald-300 mt-0.5 flex items-center gap-1">
                                  <Zap className="w-3 h-3 shrink-0" />
                                  <span>เคยเชื่อมต่อแล้ว • แตะเข้าได้เลยไม่ต้องใส่รหัส</span>
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isTrusted && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    Sfx.play(SfxId.CLICK);
                                    setSelectedEndpointId(ep.endpointId);
                                    setPinDigits('');
                                  }}
                                  className="px-2.5 py-1.5 rounded-[9px] border border-white/15 bg-white/[0.04] text-[11.5px] font-bold text-[#C6D2D6] cursor-pointer"
                                >
                                  ใส่รหัส
                                </button>
                              )}
                              <span
                                className="px-3 py-1.5 rounded-[9px] text-[12.5px] font-black"
                                style={{
                                  backgroundColor: isTrusted ? '#10B981' : accentCss,
                                  color: '#070B0C',
                                }}
                              >
                                {isTrusted ? 'เข้าห้องทันที' : 'กรอกรหัส'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* PHASE: LOBBY_READY */}
          {snap.phase === 'LOBBY_READY' && (
            <div
              className="rounded-[18px] border p-4 sm:p-5 space-y-4"
              style={{
                background: 'linear-gradient(180deg, #161F22 0%, #080B0D 100%)',
                borderColor: argbToCss(withAlpha(accent, 155)),
              }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[15px] font-black text-emerald-300">
                  <ShieldCheck className="w-5 h-5" />
                  <span>เชื่อมต่อห้องสำเร็จแล้ว!</span>
                </div>
                <span className="text-[11.5px] font-mono-num text-[#9AA9AF]">
                  สัญญาณ: {snap.bandwidth === 'high' ? 'ดีมาก' : snap.bandwidth === 'medium' ? 'ปานกลาง' : snap.bandwidth === 'low' ? 'อ่อน' : 'ปกติ'}
                </span>
              </div>

              {/* Players status */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[12px] border border-white/15 bg-[#06090B] p-3">
                  <div className="text-[11px] text-[#8FA0A6]">คุณ ({snap.role === 'host' ? 'Host' : 'Guest'})</div>
                  <div className="text-[15px] font-black text-white truncate mt-0.5">{snap.myName}</div>
                  <div className="text-[12px] mt-1 font-bold" style={{ color: accentCss }}>
                    เล่นฝั่ง: {session.isLocalWhite() ? '♙ ฝ่ายขาว (เดินก่อน)' : '♟ ฝ่ายดำ'}
                  </div>
                  <div className={`text-[11.5px] mt-1.5 font-bold ${snap.myReady ? 'text-emerald-400' : 'text-amber-300'}`}>
                    {snap.myReady ? '✓ พร้อมแล้ว' : '• ยังไม่กดพร้อม'}
                  </div>
                </div>

                <div className="rounded-[12px] border border-white/15 bg-[#06090B] p-3">
                  <div className="text-[11px] text-[#8FA0A6]">เพื่อน ({snap.role === 'host' ? 'Guest' : 'Host'})</div>
                  <div className="text-[15px] font-black text-white truncate mt-0.5">{snap.peerName}</div>
                  <div className="text-[12px] mt-1 font-bold text-[#DCE6E9]">
                    เล่นฝั่ง: {!session.isLocalWhite() ? '♙ ฝ่ายขาว (เดินก่อน)' : '♟ ฝ่ายดำ'}
                  </div>
                  <div className={`text-[11.5px] mt-1.5 font-bold ${snap.peerReady ? 'text-emerald-400' : 'text-amber-300'}`}>
                    {snap.peerReady ? '✓ พร้อมแล้ว' : '• รอเพื่อนกดพร้อม'}
                  </div>
                </div>
              </div>

              {/* Host editable vs Guest view */}
              {snap.role === 'host' ? (
                <HostConfigEditor
                  accent={accent}
                  config={snap.config}
                  onChange={(patch) => session.updatePreGameConfig(patch)}
                />
              ) : (
                <div className="rounded-[12px] border border-white/10 bg-[#06090B] p-3 text-[13px] text-[#D8E2E6] space-y-1">
                  <div className="font-bold text-white">กติกาที่ Host ตั้งค่า:</div>
                  <div>• กติกา: <strong className="text-white">{snap.config.fide ? 'หมากรุกสากล (FIDE)' : 'กติกา Sovereign (กินคิงชนะทันที)'}</strong></div>
                  <div>• เวลาต่อตา: <strong className="text-white">{snap.config.moveSeconds > 0 ? formatSeconds(snap.config.moveSeconds) : 'ไม่จำกัดเวลา'}</strong></div>
                </div>
              )}

              {/* Ready & Start actions */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    Sfx.play(SfxId.CLICK);
                    session.toggleReady();
                  }}
                  className={`flex-1 h-[48px] rounded-[12px] border font-black text-[15px] flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] ${
                    snap.myReady
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/20 bg-white/[0.06] text-white'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  <span>{snap.myReady ? 'พร้อมแล้ว (แตะเพื่อยกเลิก)' : 'ฉันพร้อมแล้ว'}</span>
                </button>

                {snap.role === 'host' && (
                  <button
                    type="button"
                    disabled={!snap.peerReady}
                    onClick={() => {
                      Sfx.play(SfxId.CLICK);
                      session.startMatch();
                    }}
                    style={
                      snap.peerReady
                        ? {
                            background: `linear-gradient(180deg, ${accentCss} 0%, ${argbToCss(lerpColor(accent, 0xff000000, 0.36))} 100%)`,
                            color: '#070B0C',
                            borderColor: argbToCss(lerpColor(accent, 0xffffffff, 0.45)),
                          }
                        : undefined
                    }
                    className={`flex-1 h-[48px] rounded-[12px] border font-black text-[15px] cursor-pointer transition-all ${
                      snap.peerReady
                        ? 'hover:brightness-110 active:scale-[0.98]'
                        : 'border-white/10 bg-white/[0.04] text-[#6B7A80] cursor-not-allowed'
                    }`}
                  >
                    {snap.peerReady ? 'เริ่มเกมทันที!' : 'รอเพื่อนกดพร้อม…'}
                  </button>
                )}
              </div>

              <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row gap-2">
                {snap.role === 'host' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        Sfx.play(SfxId.CLICK);
                        onBack();
                      }}
                      className="flex-1 h-[40px] rounded-[11px] border border-white/15 bg-white/[0.05] text-[13px] font-bold text-white cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <DoorOpen className="w-4 h-4" style={{ color: accentCss }} />
                      <span>พับไปหน้าเมนู (ห้องยังเปิดอยู่)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        Sfx.play(SfxId.CLICK);
                        void session.closeRoom();
                      }}
                      className="sm:w-[140px] h-[40px] rounded-[11px] border border-red-400/45 bg-red-950/35 text-[13px] font-bold text-red-200 cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>ปิดห้อง</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      Sfx.play(SfxId.CLICK);
                      void session.closeRoom();
                    }}
                    className="w-full h-[40px] rounded-[11px] border border-red-400/45 bg-red-950/35 text-[13px] font-bold text-red-200 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>ออกจากห้อง (กลับเข้าได้ใหม่โดยไม่ต้องใส่รหัส)</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function HostConfigEditor({
  accent,
  config,
  onChange,
}: {
  accent: number;
  config: OnlineSessionSnapshot['config'];
  onChange: (patch: Partial<OnlineSessionSnapshot['config']>) => void;
}) {
  const accentCss = argbToCss(accent);
  return (
    <div className="rounded-[13px] border border-white/10 bg-[#070A0D] p-3.5 space-y-3">
      <div className="text-[13px] font-bold text-white">ตั้งค่าก่อนเริ่มเกม (Host กำหนด)</div>

      {/* Side selection */}
      <div className="space-y-1.5">
        <div className="text-[11.5px] text-[#8FA0A6]">ฝั่งของคุณ (Host):</div>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { label: '♙ ฝั่งขาว', on: config.hostWhite, click: () => onChange({ hostWhite: true }) },
            { label: '♟ ฝั่งดำ', on: !config.hostWhite, click: () => onChange({ hostWhite: false }) },
            {
              label: 'สุ่มฝั่ง',
              on: false,
              icon: true,
              click: () => onChange({ hostWhite: Math.random() < 0.5 }),
            },
          ].map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => {
                Sfx.play(SfxId.CLICK);
                opt.click();
              }}
              style={
                opt.on
                  ? {
                      borderColor: accentCss,
                      background: argbToCss(withAlpha(accent, 42)),
                      color: '#FFFFFF',
                    }
                  : undefined
              }
              className="h-[38px] rounded-[10px] border border-white/15 bg-white/[0.03] text-[12.5px] font-bold text-[#D6E0E2] flex items-center justify-center gap-1 cursor-pointer"
            >
              {opt.icon && <Shuffle className="w-3.5 h-3.5" />}
              <span>{opt.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Rules */}
      <div className="space-y-1.5">
        <div className="text-[11.5px] text-[#8FA0A6]">กติกาเกม:</div>
        <div className="grid grid-cols-2 gap-1.5">
          {[
            { label: 'กติกา Sovereign', fide: false },
            { label: 'หมากรุกสากล (FIDE)', fide: true },
          ].map((r) => (
            <button
              key={r.label}
              type="button"
              onClick={() => {
                Sfx.play(SfxId.CLICK);
                onChange({ fide: r.fide });
              }}
              style={
                config.fide === r.fide
                  ? {
                      borderColor: accentCss,
                      background: argbToCss(withAlpha(accent, 42)),
                      color: '#FFFFFF',
                    }
                  : undefined
              }
              className="h-[38px] rounded-[10px] border border-white/15 bg-white/[0.03] text-[12.5px] font-bold text-[#D6E0E2] cursor-pointer"
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Move timer */}
      <div className="space-y-1.5">
        <div className="text-[11.5px] text-[#8FA0A6]">เวลาจำกัดต่อตา:</div>
        <div className="flex flex-wrap gap-1.5">
          {ONLINE_TIMER_CHOICES.map((sec) => {
            const on = config.moveSeconds === sec;
            return (
              <button
                key={sec}
                type="button"
                onClick={() => {
                  Sfx.play(SfxId.CLICK);
                  onChange({ moveSeconds: sec });
                }}
                style={
                  on
                    ? {
                        borderColor: accentCss,
                        background: argbToCss(withAlpha(accent, 42)),
                        color: '#FFFFFF',
                      }
                    : undefined
                }
                className="px-2.5 h-[32px] rounded-[8px] border border-white/15 bg-white/[0.03] text-[12px] font-bold text-[#D6E0E2] cursor-pointer"
              >
                {sec === 0 ? 'ไม่จำกัด' : formatSeconds(sec)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
