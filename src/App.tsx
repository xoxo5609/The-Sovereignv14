import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  Flag,
  Handshake,
  History,
  Layers,
  Palette,
  RotateCcw,
  RotateCw,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AboutScreen } from './components/AboutScreen';
import { BackdropCanvas } from './components/BackdropCanvas';
import { BotSetupModal } from './components/BotSetupModal';
import { ChessBoardCanvas, ChessBoardHandle } from './components/ChessBoardCanvas';
import { ConfirmDialog } from './components/ConfirmDialog';
import { GameOverModal } from './components/GameOverModal';
import { HistoryModal } from './components/HistoryModal';
import { MainMenu } from './components/MainMenu';
import { MatchReportScreen } from './components/MatchReportScreen';
import { PromotionModal } from './components/PromotionModal';
import { SettingsScreen } from './components/SettingsScreen';
import { SplashScreen } from './components/SplashScreen';
import { CapturedStrip, TacticalSidebar } from './components/TacticalSidebar';
import { AppearanceModal, AppearanceTab } from './components/ThemeSkinSelector';
import { ConnectionTestScreen } from './components/ConnectionTestScreen';
import { OnlineDisconnectOverlay } from './components/OnlineDisconnectOverlay';
import { OnlineGameMenu } from './components/OnlineGameMenu';
import { OnlineLobby } from './components/OnlineLobby';
import { OnlineStatusBar } from './components/OnlineStatusBar';
import { PieceBitmaps } from './engine/art';
import { BotEngine } from './engine/bot';
import { withAlpha } from './engine/fx';
import { GameHistory } from './engine/history';
import { SavedGameStore } from './engine/saveGame';
import { BOARD_THEMES, Prefs, SettingsState, accentOf, argbToCss } from './engine/prefs';
import { Music } from './engine/music';
import { Sfx, SfxId } from './engine/sfx';
import { getDefaultTransport } from './net/nativeTransport';
import { OnlineStore, PendingOnlineSessionRecord } from './net/onlineStore';
import { MovePayload } from './net/protocol';
import { OnlineSession, OnlineSessionSnapshot } from './net/session';
import {
  BOT_LEVEL_THAI,
  BoardMatchState,
  BotLevel,
  BotMove,
  BotPosition,
  GameRecord,
  GameResult,
  SavedGame,
  SavedGamePart,
  ScreenName,
} from './types/game';

const INITIAL_MATCH_STATE: BoardMatchState = {
  turnWhite: true,
  inCheck: false,
  flipped: false,
  perspective: false,
  plies: 0,
  capturedByWhite: [],
  capturedByBlack: [],
  materialDiff: 0,
  history: [],
  canUndo: false,
  gameOver: false,
  halfmove: 0,
};

function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export default function App() {
  const [settings, setSettings] = useState<SettingsState>(() => Prefs.get());
  const [screen, setScreen] = useState<ScreenName>(() => (Prefs.get().intro ? 'SPLASH' : 'MENU'));
  const [boardThemeInGame, setBoardThemeInGame] = useState<number>(() => Prefs.get().boardTheme);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [appearanceTab, setAppearanceTab] = useState<AppearanceTab>('board');

  // Bot setup & active game mode
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupLevel, setSetupLevel] = useState(1);
  const [setupSide, setSetupSide] = useState(0);

  // Menu history modal
  const [historyRecords, setHistoryRecords] = useState<GameRecord[]>(() => GameHistory.load());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [menuReportRecord, setMenuReportRecord] = useState<GameRecord | null>(null);

  const [gameKey, setGameKey] = useState(0);
  const [botMode, setBotMode] = useState(false);
  const [botPlayerWhite, setBotPlayerWhite] = useState(true);
  const [botLevel, setBotLevel] = useState<BotLevel>(BotLevel.MEDIUM);
  const [botThinking, setBotThinking] = useState(false);
  const [activeFide, setActiveFide] = useState<boolean>(() => Prefs.get().fideRules);

  // Unfinished game that can be resumed from the menu / the game being resumed right now
  const [savedGame, setSavedGame] = useState<SavedGame | null>(() => SavedGameStore.load());
  const [pendingOnlineRec, setPendingOnlineRec] = useState<PendingOnlineSessionRecord | null>(() =>
    OnlineStore.loadSessionRecord()
  );
  const [resumeGame, setResumeGame] = useState<SavedGame | null>(null);
  const [drawNotice, setDrawNotice] = useState<string | null>(null);
  // Starting a new game would overwrite the unfinished one -> ask first
  const [pendingStart, setPendingStart] = useState<(() => void) | null>(null);

  // Bluetooth P2P online multiplayer state
  const [onlineSession] = useState<OnlineSession>(() => new OnlineSession(getDefaultTransport()));
  const [onlineSnap, setOnlineSnap] = useState<OnlineSessionSnapshot>(() => onlineSession.getSnapshot());
  const [onlineMode, setOnlineMode] = useState(false);
  const [onlineLocalWhite, setOnlineLocalWhite] = useState(true);
  const [onlineMenuOpen, setOnlineMenuOpen] = useState(false);
  const [settingsReturnScreen, setSettingsReturnScreen] = useState<'MENU' | 'GAME'>('MENU');

  // In-game HUD & modals
  const [statusText, setStatusText] = useState('♙  ฝ่ายขาวถึงตาเดิน');
  const [matchState, setMatchState] = useState<BoardMatchState>(INITIAL_MATCH_STATE);
  const [mobileLogOpen, setMobileLogOpen] = useState(false);
  const [promoWhite, setPromoWhite] = useState<boolean | null>(null);
  const [gameOverResult, setGameOverResult] = useState<GameResult | null>(null);
  const [lastRecord, setLastRecord] = useState<GameRecord | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [confirmMode, setConfirmMode] = useState<'LEAVE' | 'RESIGN' | 'DRAW_LOCAL' | 'DRAW_BOT' | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  const boardRef = useRef<ChessBoardHandle | null>(null);
  const elapsedRef = useRef(0);
  const lastTickRef = useRef(0);
  const botGenRef = useRef(0);
  const botTimerRef = useRef<number | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const tabHiddenRef = useRef(false);
  const lastMovePayloadRef = useRef<MovePayload | null>(null);

  useEffect(() => {
    PieceBitmaps.preload();
    Sfx.preloadInitial();
    const unsub = Prefs.subscribe(() => {
      setSettings(Prefs.get());
    });
    return unsub;
  }, []);

  const refreshHistory = useCallback(() => {
    setHistoryRecords(GameHistory.load());
  }, []);

  const activeBoardTheme = screen === 'GAME' ? boardThemeInGame : settings.boardTheme;
  const accent = accentOf(activeBoardTheme);
  const accentCss = argbToCss(accent);

  const cancelBotWork = useCallback(() => {
    botGenRef.current++;
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setBotThinking(false);
    boardRef.current?.setBotThinking(false);
  }, []);

  // Background music: loops on the menu / settings / about / online lobby screens, silent during a game
  useEffect(() => {
    const musicScreen =
      screen === 'MENU' ||
      screen === 'SETTINGS' ||
      screen === 'ABOUT' ||
      screen === 'ONLINE_LOBBY';
    Music.sync(musicScreen && settings.sound, settings.volume);
  }, [screen, settings.sound, settings.volume]);

  const onlinePaused =
    onlineMode &&
    (onlineSnap.phase === 'PAUSED_DISCONNECTED' ||
      onlineSnap.countdownSec > 0 ||
      screen === 'SETTINGS' ||
      onlineMenuOpen);

  // Sync timer pause state whenever dialogs or visibility change
  useEffect(() => {
    const paused = confirmMode !== null || appearanceOpen || tabHiddenRef.current || onlinePaused;
    boardRef.current?.setTimerPaused(paused);
  }, [confirmMode, appearanceOpen, onlinePaused]);

  useEffect(() => {
    const onVis = () => {
      tabHiddenRef.current = document.hidden;
      if (document.hidden) {
        Sfx.stopAll();
      } else {
        lastTickRef.current = performance.now();
        void onlineSession.onAppResume();
      }
      boardRef.current?.setTimerPaused(
        document.hidden || confirmMode !== null || appearanceOpen || onlinePaused
      );
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [confirmMode, appearanceOpen, onlinePaused, onlineSession]);

  // Total play-time clock while in GAME
  useEffect(() => {
    if (screen !== 'GAME') return;
    lastTickRef.current = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const paused =
        confirmMode !== null ||
        appearanceOpen ||
        tabHiddenRef.current ||
        onlinePaused ||
        boardRef.current?.isGameOver() === true;
      if (!paused) {
        elapsedRef.current += now - lastTickRef.current;
        setElapsedMs(elapsedRef.current);
      }
      lastTickRef.current = now;
    }, 500);
    return () => window.clearInterval(id);
  }, [screen, confirmMode, appearanceOpen, onlinePaused, gameKey]);

  const resetElapsed = useCallback(() => {
    elapsedRef.current = 0;
    lastTickRef.current = performance.now();
    setElapsedMs(0);
  }, []);

  const goMenu = useCallback(() => {
    cancelBotWork();
    setSetupOpen(false);
    setAppearanceOpen(false);
    setOnlineMenuOpen(false);
    setPromoWhite(null);
    setGameOverResult(null);
    setReportOpen(false);
    setConfirmMode(null);
    setMobileLogOpen(false);
    setDrawNotice(null);
    setOnlineMode(false);
    setSettingsReturnScreen('MENU');
    setSavedGame(SavedGameStore.load());
    setPendingOnlineRec(OnlineStore.loadSessionRecord());
    refreshHistory();
    setScreen('MENU');
  }, [cancelBotWork, refreshHistory]);

  const startOnlineGame = useCallback(
    (localWhite: boolean, fide: boolean, resume: SavedGame | null = null) => {
      cancelBotWork();
      setBotMode(false);
      setOnlineMode(true);
      setOnlineLocalWhite(localWhite);
      setBotPlayerWhite(localWhite);
      setBoardThemeInGame(Prefs.get().boardTheme);
      setAppearanceOpen(false);
      setOnlineMenuOpen(false);
      setSetupOpen(false);
      setHistoryOpen(false);
      setMenuReportRecord(null);
      setPromoWhite(null);
      setGameOverResult(null);
      setReportOpen(false);
      setConfirmMode(null);
      setMobileLogOpen(false);
      setDrawNotice(null);
      setMatchState(INITIAL_MATCH_STATE);
      lastMovePayloadRef.current = null;
      resetElapsed();
      setResumeGame(resume);
      setActiveFide(resume ? resume.fide : fide);
      if (resume) {
        elapsedRef.current = resume.elapsedMs;
        setElapsedMs(resume.elapsedMs);
      } else {
        SavedGameStore.clear();
        setSavedGame(null);
      }
      setGameKey((k) => k + 1);
      setScreen('GAME');
    },
    [cancelBotWork, resetElapsed]
  );

  // Attach OnlineSession callbacks
  useEffect(() => {
    onlineSession.setCallbacks({
      onStateChange: (snap) => {
        setOnlineSnap(snap);
      },
      onStartMatch: (cfg, localWhite, resumed) => {
        const existing = resumed ? OnlineStore.loadSavedOnlineGame() : null;
        startOnlineGame(localWhite, cfg.fide, existing);
      },
      onIncomingMove: (move) => {
        const res = boardRef.current?.applyRemoteMove(move);
        if (res?.ok) {
          lastMovePayloadRef.current = move;
          return res;
        }
        return { ok: false, key: '' };
      },
      onApplySnapshot: (game) => {
        if (!boardRef.current) return false;
        boardRef.current.loadSnapshot(game);
        setActiveFide(game.fide);
        return true;
      },
      onGetResumeState: () => ({
        plies: boardRef.current?.getPlies() ?? 0,
        posKey: boardRef.current?.getPositionKey() ?? '',
        lastMove: lastMovePayloadRef.current,
      }),
      onGetSnapshot: () => {
        if (!boardRef.current) return null;
        return {
          v: 1,
          savedAt: Date.now(),
          botLevel: BotLevel.MEDIUM,
          elapsedMs: elapsedRef.current,
          ...boardRef.current.getSnapshot(),
          online: onlineSession.getSavedMeta() ?? undefined,
        };
      },
      onRemoteUndo: () => {
        return boardRef.current?.applyRemoteUndo() ?? false;
      },
      onRemoteDrawAccepted: () => {
        boardRef.current?.agreeDraw();
      },
      onRemoteResign: (resignWhite) => {
        boardRef.current?.resign(resignWhite);
      },
      onRemoteRematchAccepted: (cfg, localWhite) => {
        setOnlineLocalWhite(localWhite);
        setBotPlayerWhite(localWhite);
        setActiveFide(cfg.fide);
        setPromoWhite(null);
        setConfirmMode(null);
        setOnlineMenuOpen(false);
        setGameOverResult(null);
        setReportOpen(false);
        lastMovePayloadRef.current = null;
        boardRef.current?.setSidesSwapped(localWhite);
        boardRef.current?.setFideRules(cfg.fide);
        boardRef.current?.newGame();
        resetElapsed();
      },
      onReturnToLobby: () => {
        cancelBotWork();
        setPromoWhite(null);
        setGameOverResult(null);
        setReportOpen(false);
        setConfirmMode(null);
        setOnlineMenuOpen(false);
        setOnlineMode(false);
        setScreen('ONLINE_LOBBY');
      },
      onConfigSynced: (cfg, localWhite) => {
        setOnlineLocalWhite(localWhite);
        setBotPlayerWhite(localWhite);
        setActiveFide(cfg.fide);
        boardRef.current?.setSidesSwapped(localWhite);
        boardRef.current?.setFideRules(cfg.fide);
      },
      onPersistNeeded: (meta, cfg) => {
        OnlineStore.saveSessionRecord({
          meta,
          savedAt: Date.now(),
          hostWhite: cfg.hostWhite,
          fide: cfg.fide,
          moveSeconds: cfg.moveSeconds,
        });
        setPendingOnlineRec(OnlineStore.loadSessionRecord());
      },
    });
  }, [cancelBotWork, onlineSession, resetElapsed, startOnlineGame]);

  // If Host kept room open in background and a peer reconnects into LOBBY_READY, bring Host right to OnlineLobby
  useEffect(() => {
    if (onlineSnap.phase !== 'LOBBY_READY') return;
    if (screen === 'MENU' || screen === 'ABOUT' || (screen === 'GAME' && gameOverResult !== null)) {
      setGameOverResult(null);
      setReportOpen(false);
      setConfirmMode(null);
      setOnlineMode(false);
      setScreen('ONLINE_LOBBY');
    }
  }, [onlineSnap.phase, screen, gameOverResult]);

  const startGame = useCallback(
    (isBot: boolean, playerWhite: boolean, level: BotLevel, resume: SavedGame | null = null) => {
      cancelBotWork();
      if (onlineSession.getSnapshot().phase !== 'IDLE') {
        void onlineSession.closeRoom();
      }
      setBotMode(isBot);
      setOnlineMode(false);
      setBotPlayerWhite(playerWhite);
      setBotLevel(level);
      setBoardThemeInGame(Prefs.get().boardTheme);
      setAppearanceOpen(false);
      setOnlineMenuOpen(false);
      setSetupOpen(false);
      setHistoryOpen(false);
      setMenuReportRecord(null);
      setPromoWhite(null);
      setGameOverResult(null);
      setReportOpen(false);
      setConfirmMode(null);
      setMobileLogOpen(false);
      setDrawNotice(null);
      setMatchState(INITIAL_MATCH_STATE);
      resetElapsed();
      setResumeGame(resume);
      setActiveFide(resume ? resume.fide : Prefs.get().fideRules);
      if (resume) {
        elapsedRef.current = resume.elapsedMs;
        setElapsedMs(resume.elapsedMs);
      } else {
        SavedGameStore.clear();
        setSavedGame(null);
      }
      setGameKey((k) => k + 1);
      setScreen('GAME');
    },
    [cancelBotWork, resetElapsed]
  );

  const handleStatus = useCallback(
    (msg: string) => {
      const icon = msg.startsWith('ฝ่ายขาว') ? '♙' : '♟';
      if (onlineMode) {
        setStatusText(`${icon}  ${msg}  •  VS ${onlineSnap.peerName || 'เพื่อน'}`);
      } else {
        setStatusText(botMode ? `${icon}  ${msg}  •  บอท ${BOT_LEVEL_THAI[botLevel]}` : `${icon}  ${msg}`);
      }
    },
    [botMode, botLevel, onlineMode, onlineSnap.peerName]
  );

  const handleGameEnd = useCallback(
    (res: GameResult) => {
      cancelBotWork();
      setPromoWhite(null);
      setStatusText('■  จบเกม');
      Sfx.play(res.isDraw ? SfxId.DRAW : SfxId.LOSE);
      const b = boardRef.current;
      if (b) {
        const rec = GameHistory.record(
          b.getMoveLog(),
          res,
          b.getFideRules(),
          !botMode && !onlineMode,
          onlineMode ? onlineLocalWhite : botPlayerWhite,
          elapsedRef.current,
          onlineMode ? { online: true, peerName: onlineSnap.peerName || 'เพื่อน' } : undefined
        );
        setLastRecord(rec);
        refreshHistory();
      }
      if (onlineMode) {
        onlineSession.markMatchEnded();
        OnlineStore.clearAll();
        setSavedGame(null);
        setPendingOnlineRec(null);
      }
      setGameOverResult(res);
    },
    [botMode, botPlayerWhite, cancelBotWork, onlineLocalWhite, onlineMode, onlineSession, onlineSnap.peerName, refreshHistory]
  );

  const handlePersist = useCallback(
    (part: SavedGamePart | null) => {
      if (part === null) {
        SavedGameStore.clear();
        return;
      }
      SavedGameStore.save({
        v: 1,
        savedAt: Date.now(),
        botLevel,
        elapsedMs: elapsedRef.current,
        ...part,
        online: onlineMode ? onlineSession.getSavedMeta() ?? undefined : undefined,
      });
    },
    [botLevel, onlineMode, onlineSession]
  );

  const offerDraw = useCallback(() => {
    const b = boardRef.current;
    if (!b || b.isGameOver()) return;
    Sfx.play(SfxId.CLICK);
    if (botMode) {
      if (botThinking || b.turnIsWhite() !== botPlayerWhite) return;
      setConfirmMode('DRAW_BOT');
    } else {
      setConfirmMode('DRAW_LOCAL');
    }
  }, [botMode, botPlayerWhite, botThinking]);

  /** The bot accepts a draw only when it is not clearly better (material, pawn = 1) and the game is not brand new. */
  const botAnswersDraw = useCallback(() => {
    setConfirmMode(null);
    const botIsWhite = !botPlayerWhite;
    const botAdv = botIsWhite ? matchState.materialDiff : -matchState.materialDiff;
    const limit = botLevel === BotLevel.HARD ? 0 : botLevel === BotLevel.MEDIUM ? 1 : 3;
    if (matchState.plies < 20) {
      setDrawNotice('บอทปฏิเสธ: เกมเพิ่งเริ่ม ยังเร็วเกินไปที่จะเสมอ');
    } else if (botAdv > limit) {
      setDrawNotice('บอทปฏิเสธข้อเสนอเสมอ เพราะเห็นว่าตัวเองได้เปรียบอยู่');
    } else {
      cancelBotWork();
      boardRef.current?.agreeDraw();
    }
  }, [botPlayerWhite, botLevel, matchState.materialDiff, matchState.plies, cancelBotWork]);

  const beginBotTurn = useCallback(() => {
    const b = boardRef.current;
    if (!b || !botMode || b.isGameOver() || b.turnIsWhite() === botPlayerWhite) return;
    const snapshot: BotPosition | null = b.botPositionSnapshot();
    if (!snapshot) return;

    const token = ++botGenRef.current;
    setBotThinking(true);
    b.setBotThinking(true);
    setStatusText('บอทกำลังคิด…');

    const startedAt = performance.now();
    const finishBotMove = (choice: BotMove | null) => {
      const elapsed = performance.now() - startedAt;
      const waitMs = Math.max(0, 620 - elapsed);
      botTimerRef.current = window.setTimeout(() => {
        if (token !== botGenRef.current) return;
        const curr = boardRef.current;
        if (!curr) return;
        setBotThinking(false);
        curr.setBotThinking(false);
        if (!choice || !curr.applyBotMove(choice)) {
          setStatusText('บอทไม่พบตาเดิน');
        }
      }, waitMs);
    };

    try {
      const w = new Worker(new URL('./engine/bot.worker.ts', import.meta.url), { type: 'module' });
      workerRef.current = w;
      w.onmessage = (e: MessageEvent<{ id: number; move: BotMove | null }>) => {
        w.terminate();
        if (workerRef.current === w) workerRef.current = null;
        if (token !== botGenRef.current) return;
        finishBotMove(e.data.move);
      };
      w.onerror = () => {
        w.terminate();
        if (workerRef.current === w) workerRef.current = null;
        if (token !== botGenRef.current) return;
        const fallback = BotEngine.chooseMove(snapshot, botLevel, !botPlayerWhite);
        finishBotMove(fallback);
      };
      w.postMessage({ id: token, position: snapshot, level: botLevel, botWhite: !botPlayerWhite });
    } catch {
      const choice = BotEngine.chooseMove(snapshot, botLevel, !botPlayerWhite);
      finishBotMove(choice);
    }
  }, [botMode, botPlayerWhite, botLevel]);

  const resigningWhite = onlineMode
    ? onlineLocalWhite
    : botMode
      ? botPlayerWhite
      : boardRef.current?.turnIsWhite() ?? true;
  const resigningSideName = resigningWhite ? 'ฝ่ายขาว' : 'ฝ่ายดำ';

  const offlineSavedGame = savedGame && !savedGame.online ? savedGame : null;
  const onlineSavedRec: PendingOnlineSessionRecord | null =
    pendingOnlineRec ??
    (savedGame?.online
      ? {
          meta: savedGame.online,
          savedAt: savedGame.savedAt,
          hostWhite: savedGame.online.role === 'host' ? savedGame.playerWhite : !savedGame.playerWhite,
          fide: savedGame.fide,
          moveSeconds: 0,
        }
      : null);

  const resumePendingOnline = useCallback(() => {
    if (!onlineSavedRec) return;
    const savedBoard = OnlineStore.loadSavedOnlineGame();
    const localWhite =
      onlineSavedRec.meta.role === 'host' ? onlineSavedRec.hostWhite : !onlineSavedRec.hostWhite;
    void onlineSession.resumeFromSaved(onlineSavedRec.meta, settings.displayName, {
      hostWhite: onlineSavedRec.hostWhite,
      fide: onlineSavedRec.fide,
      moveSeconds: onlineSavedRec.moveSeconds,
      rev: 0,
    });
    startOnlineGame(localWhite, onlineSavedRec.fide, savedBoard);
  }, [onlineSavedRec, onlineSession, settings.displayName, startOnlineGame]);

  const backdropRunning =
    screen === 'SPLASH' || screen === 'SETTINGS' || screen === 'ABOUT' || screen === 'ONLINE_LOBBY';

  const topSeatWhite = matchState.flipped;
  const whiteAdv = matchState.materialDiff > 0 ? matchState.materialDiff : 0;
  const blackAdv = matchState.materialDiff < 0 ? -matchState.materialDiff : 0;

  return (
    <div
      className={`relative w-screen h-[100dvh] bg-[#020303] overflow-hidden select-none ${
        settings.hudGlassBlur ? 'hud-blur-enabled' : 'hud-blur-disabled'
      }`}
    >
      {backdropRunning && <BackdropCanvas accent={accent} running={backdropRunning} />}

      {screen === 'SPLASH' && (
        <SplashScreen
          accent={accent}
          onDone={() => {
            setScreen('MENU');
          }}
        />
      )}

      {screen === 'MENU' && (
        <MainMenu
          accent={accent}
          settings={settings}
          historyCount={historyRecords.length}
          onlineResumeLabel={
            onlineSavedRec ? `กลับเข้าเกมออนไลน์ที่ค้างอยู่ (${onlineSavedRec.meta.peerName})` : null
          }
          hostRoomInfo={
            onlineSnap.hasOpenHostRoom
              ? {
                  roomCode: onlineSnap.roomCode,
                  roomTag: onlineSnap.roomTag,
                  connectedPeerName: onlineSnap.phase === 'LOBBY_READY' ? onlineSnap.peerName || 'เพื่อน' : null,
                  bluetoothEnabled: onlineSnap.bluetoothEnabled,
                }
              : null
          }
          resumeLabel={
            offlineSavedGame
              ? `เล่นต่อเกมที่ค้างไว้ (${offlineSavedGame.botMode ? 'กับบอท' : '2 คน'} • ${offlineSavedGame.plies} ตา)`
              : null
          }
          onOnlineResume={resumePendingOnline}
          onOpenHostRoom={() => setScreen('ONLINE_LOBBY')}
          onCloseHostRoom={() => void onlineSession.closeRoom()}
          onResume={() => {
            const g = SavedGameStore.load();
            if (!g || g.online) {
              setSavedGame(null);
              return;
            }
            startGame(g.botMode, g.playerWhite, g.botLevel, g);
          }}
          onLocal={() => {
            const go = () => startGame(false, true, BotLevel.MEDIUM);
            if (offlineSavedGame) setPendingStart(() => go);
            else go();
          }}
          onBot={() => setSetupOpen(true)}
          onBluetooth={() => {
            setScreen('ONLINE_LOBBY');
          }}
          onSettings={() => {
            setSettingsReturnScreen('MENU');
            setScreen('SETTINGS');
          }}
          onAbout={() => setScreen('ABOUT')}
          onOpenHistory={() => {
            refreshHistory();
            setHistoryOpen(true);
          }}
        />
      )}

      {screen === 'MENU' && setupOpen && (
        <BotSetupModal
          accent={accent}
          initialLevel={setupLevel}
          initialSide={setupSide}
          onStart={(lv, sd) => {
            setSetupLevel(lv);
            setSetupSide(sd);
            const lvl = lv === 0 ? BotLevel.EASY : lv === 2 ? BotLevel.HARD : BotLevel.MEDIUM;
            const pWhite = sd === 1 ? false : sd === 2 ? Math.random() < 0.5 : true;
            const go = () => startGame(true, pWhite, lvl);
            if (savedGame) setPendingStart(() => go);
            else go();
          }}
          onCancel={() => setSetupOpen(false)}
        />
      )}

      {screen === 'MENU' && historyOpen && (
        <HistoryModal
          accent={accent}
          records={historyRecords}
          onSelect={(rec) => {
            setMenuReportRecord(rec);
          }}
          onClear={() => setHistoryRecords([])}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      {screen === 'MENU' && menuReportRecord && (
        <MatchReportScreen
          accent={accent}
          rec={menuReportRecord}
          past={GameHistory.previous(menuReportRecord)}
          onBack={() => setMenuReportRecord(null)}
          onSwap={() => {
            const swapped = GameHistory.swapSeats(menuReportRecord);
            setMenuReportRecord(swapped);
            refreshHistory();
          }}
        />
      )}

      {screen === 'MENU' && pendingStart && (
        <ConfirmDialog
          accent={accent}
          title="มีเกมที่ค้างไว้"
          message="ถ้าเริ่มเกมใหม่ เกมที่ค้างไว้จะถูกลบ"
          confirmLabel="เริ่มเกมใหม่"
          cancelLabel="ยกเลิก"
          onConfirm={() => {
            const go = pendingStart;
            setPendingStart(null);
            go();
          }}
          onCancel={() => setPendingStart(null)}
        />
      )}

      {screen === 'SETTINGS' && (
        <SettingsScreen
          settings={settings}
          backLabel={settingsReturnScreen === 'GAME' ? 'กลับเข้าเกม' : 'กลับ'}
          onBack={() => setScreen(settingsReturnScreen)}
          onlinePendingLabel={
            onlineSavedRec ? `เกมออนไลน์ค้างอยู่กับ: ${onlineSavedRec.meta.peerName}` : null
          }
          onOnlineReconnect={onlineSavedRec ? resumePendingOnline : undefined}
          onOnlineClearPending={() => {
            OnlineStore.clearAll();
            setSavedGame(SavedGameStore.load());
            setPendingOnlineRec(null);
          }}
          onOpenBluetoothSettings={() => void onlineSession.transport.openBluetoothSettings()}
          onOpenConnectionTest={() => {
            void onlineSession.resetToIdle().then(() => setScreen('CONNECTION_TEST'));
          }}
        />
      )}

      {screen === 'ABOUT' && <AboutScreen accent={accent} onBack={() => setScreen('MENU')} />}

      {screen === 'ONLINE_LOBBY' && (
        <OnlineLobby
          accent={accent}
          settings={settings}
          session={onlineSession}
          snap={onlineSnap}
          onBack={() => {
            if (onlineSnap.role === 'host' && (onlineSnap.phase === 'HOSTING' || onlineSnap.phase === 'LOBBY_READY')) {
              void onlineSession.keepHostingInBackground();
            } else if (onlineSnap.phase === 'LOBBY_READY') {
              void onlineSession.closeRoom();
            } else {
              void onlineSession.resetToIdle();
            }
            setScreen('MENU');
          }}
        />
      )}

      {screen === 'CONNECTION_TEST' && (
        <ConnectionTestScreen
          accent={accent}
          transport={onlineSession.transport}
          onBack={() => setScreen('SETTINGS')}
        />
      )}

      {screen === 'GAME' && (
        <div
          className="relative z-10 w-full h-full flex bg-[#04060D]"
          style={{
            paddingTop: 'var(--sat)',
            paddingBottom: 'var(--sab)',
            paddingLeft: 'var(--sal)',
            paddingRight: 'var(--sar)',
            boxSizing: 'border-box',
          }}
        >
          {/* Left / Main Board Arena */}
          <div className="flex-1 min-w-0 h-full flex flex-col pt-1.5 pb-2">
            {/* Top HUD Bar */}
            <div className="w-full max-w-[780px] mx-auto flex items-center gap-1.5 sm:gap-2 px-2">
              <button
                type="button"
                onClick={() => {
                  Sfx.play(SfxId.CLICK);
                  setConfirmMode('LEAVE');
                }}
                style={{
                  borderColor: argbToCss(withAlpha(accent, 145)),
                }}
                className="hud-glass h-[42px] px-2.5 sm:px-3 rounded-[11px] border text-[13px] font-bold text-[#F5F2EB] shrink-0 transition-all hover:brightness-110 active:scale-95 cursor-pointer flex items-center gap-1 whitespace-nowrap"
              >
                <ChevronLeft className="w-4 h-4 shrink-0" style={{ color: accentCss }} />
                <span>เมนู</span>
              </button>

              <div
                style={{
                  borderColor: matchState.inCheck ? 'rgba(255, 77, 94, 0.9)' : argbToCss(withAlpha(accent, 165)),
                  boxShadow: matchState.inCheck
                    ? '0 0 18px rgba(255, 65, 85, 0.25), inset 0 1px 0 rgba(255, 180, 190, 0.2)'
                    : `0 0 16px ${argbToCss(withAlpha(accent, 32))}, inset 0 1px 0 rgba(255, 244, 214, 0.14)`,
                }}
                className={`flex-1 min-w-0 h-[42px] px-3 rounded-[12px] border flex items-center justify-between gap-2 ${
                  matchState.inCheck ? 'hud-glass-danger' : 'hud-glass'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-1.5 h-4 rounded-[2px] shrink-0"
                    style={{
                      backgroundColor: matchState.inCheck ? '#FF5263' : accentCss,
                    }}
                  />
                  <span className="text-[12.5px] sm:text-[13.5px] font-bold text-[#F8F6F0] truncate">
                    {statusText}
                  </span>
                </div>
                <span className="lg:hidden font-mono-num text-[11.5px] font-bold text-[#D4CEC0] shrink-0">
                  {formatElapsed(elapsedMs)}
                </span>
              </div>

              {/* Mobile Move Log Toggle */}
              <button
                type="button"
                onClick={() => {
                  Sfx.play(SfxId.CLICK);
                  setMobileLogOpen(true);
                }}
                style={{
                  borderColor: argbToCss(withAlpha(accent, 145)),
                }}
                className="hud-glass lg:hidden h-[42px] px-2.5 rounded-[11px] border text-[12px] font-bold text-[#F5F2EB] shrink-0 transition-all active:scale-95 cursor-pointer flex items-center gap-1 whitespace-nowrap"
                title="บันทึกตาเดิน"
              >
                <History className="w-4 h-4 shrink-0" style={{ color: accentCss }} />
                <span className="font-mono-num">{matchState.plies}</span>
              </button>

              {/* Quick Mute Button */}
              <button
                type="button"
                onClick={() => {
                  const next = !settings.sound;
                  Prefs.update({ sound: next });
                  if (next) Sfx.play(SfxId.CLICK);
                }}
                style={{
                  borderColor: argbToCss(withAlpha(accent, 130)),
                }}
                className="hud-glass lg:hidden w-[42px] h-[42px] rounded-[11px] border shrink-0 flex items-center justify-center text-white active:scale-95 cursor-pointer"
                aria-label={settings.sound ? 'ปิดเสียง' : 'เปิดเสียง'}
              >
                {settings.sound ? (
                  <Volume2 className="w-4 h-4" style={{ color: accentCss }} />
                ) : (
                  <VolumeX className="w-4 h-4 text-[#8A94A6]" />
                )}
              </button>
            </div>

            {/* Online status bar */}
            {onlineMode && (
              <OnlineStatusBar
                accent={accent}
                snap={onlineSnap}
                localWhite={onlineLocalWhite}
                onOpenMenu={() => setOnlineMenuOpen(true)}
              />
            )}

            {/* Mobile-only compact player & captured strip (Top side) */}
            <div className="lg:hidden w-full max-w-[780px] mx-auto px-2 pt-1">
              <div
                className={`rounded-[9px] border px-2.5 py-0.5 flex items-center justify-between gap-2 min-h-[26px] ${
                  settings.hudGlassBlur ? 'bg-[#0B0E17]/80 backdrop-blur-sm' : 'bg-[#0B0E17]/95'
                }`}
                style={{
                  borderColor:
                    !matchState.gameOver && matchState.turnWhite === topSeatWhite
                      ? argbToCss(withAlpha(accent, 135))
                      : 'rgba(255, 255, 255, 0.08)',
                }}
              >
                <span
                  className="text-[11px] font-bold shrink-0"
                  style={{
                    color:
                      !matchState.gameOver && matchState.turnWhite === topSeatWhite
                        ? accentCss
                        : '#8F9AA8',
                  }}
                >
                  {topSeatWhite ? 'ฝ่ายขาว' : 'ฝ่ายดำ'}
                </span>
                <CapturedStrip
                  captured={topSeatWhite ? matchState.capturedByWhite : matchState.capturedByBlack}
                  capturedWhitePieces={!topSeatWhite}
                  advantage={topSeatWhite ? whiteAdv : blackAdv}
                  pieceSkinWhiteIdx={settings.pieceSkinWhite}
                  pieceSkinBlackIdx={settings.pieceSkinBlack}
                  accent={accent}
                />
              </div>
            </div>

            {/* Full-remaining-height Chess Board Canvas */}
            <div className="flex-1 min-h-0 w-full">
              <ChessBoardCanvas
                key={gameKey}
                ref={boardRef}
                botMode={botMode}
                remoteMode={onlineMode}
                playerWhite={onlineMode ? onlineLocalWhite : botPlayerWhite}
                initialClassicTheme={boardThemeInGame === 1}
                initialBoardTheme={boardThemeInGame}
                initialPerspective={settings.perspective}
                initialFideRules={activeFide}
                resumeFrom={resumeGame}
                onPersist={handlePersist}
                moveLimitMs={
                  onlineMode
                    ? onlineSnap.config.moveSeconds > 0
                      ? onlineSnap.config.moveSeconds * 1000
                      : 0
                    : settings.timerOn
                      ? settings.moveSeconds * 1000
                      : 0
                }
                showHints={settings.hints}
                showGuide={settings.guide}
                shakeEnabled={settings.shake}
                particlesEnabled={settings.particles}
                pieceFxEnabled={settings.pieceFx}
                captureTransformEnabled={settings.captureTransform}
                effectStyle={settings.effectStyleWhite}
                effectStyleWhite={settings.effectStyleWhite}
                effectStyleBlack={settings.effectStyleBlack}
                gfxArenaBackdrop={settings.gfxArenaBackdrop}
                gfxPieceSheen={settings.gfxPieceSheen}
                gfxTileRipple={settings.gfxTileRipple}
                gfxEdgeVignette={settings.gfxEdgeVignette}
                gfxQualityEnabled={settings.gfxQualityEnabled}
                gfxQualityLevel={settings.gfxQualityLevel}
                glowEnabled={settings.pieceGlow}
                glowColorBlackIdx={settings.glowColorBlack}
                glowColorWhiteIdx={settings.glowColorWhite}
                onStatus={handleStatus}
                onGameEnd={handleGameEnd}
                onBotTurnReady={beginBotTurn}
                onPromotionNeeded={(white) => setPromoWhite(white)}
                onPromotionClosed={() => setPromoWhite(null)}
                onMatchState={setMatchState}
                onMoveCommitted={(m) => {
                  if (!onlineMode) return;
                  const payload: MovePayload = {
                    ply: m.ply,
                    from: m.from,
                    to: m.to,
                    promo: m.promo,
                    key: m.key,
                    thinkMs: m.thinkMs,
                    auto: m.auto,
                  };
                  lastMovePayloadRef.current = payload;
                  onlineSession.sendCommittedMove(payload);
                }}
                onRemoteTurnOverdue={() => {
                  if (onlineMode) onlineSession.requestSnapshotIfTurnOverdue();
                }}
              />
            </div>

            {/* Mobile-only compact player & captured strip (Bottom side) */}
            <div className="lg:hidden w-full max-w-[780px] mx-auto px-2 pb-1">
              <div
                className={`rounded-[9px] border px-2.5 py-0.5 flex items-center justify-between gap-2 min-h-[26px] ${
                  settings.hudGlassBlur ? 'bg-[#0B0E17]/80 backdrop-blur-sm' : 'bg-[#0B0E17]/95'
                }`}
                style={{
                  borderColor:
                    !matchState.gameOver && matchState.turnWhite === !topSeatWhite
                      ? argbToCss(withAlpha(accent, 135))
                      : 'rgba(255, 255, 255, 0.08)',
                }}
              >
                <span
                  className="text-[11px] font-bold shrink-0"
                  style={{
                    color:
                      !matchState.gameOver && matchState.turnWhite === !topSeatWhite
                        ? accentCss
                        : '#8F9AA8',
                  }}
                >
                  {!topSeatWhite ? 'ฝ่ายขาว' : 'ฝ่ายดำ'}
                </span>
                <CapturedStrip
                  captured={!topSeatWhite ? matchState.capturedByWhite : matchState.capturedByBlack}
                  capturedWhitePieces={topSeatWhite}
                  advantage={!topSeatWhite ? whiteAdv : blackAdv}
                  pieceSkinWhiteIdx={settings.pieceSkinWhite}
                  pieceSkinBlackIdx={settings.pieceSkinBlack}
                  accent={accent}
                />
              </div>
            </div>

            {/* Control Action Dock */}
            <div className="w-full max-w-[780px] mx-auto px-2 pt-1 flex flex-col gap-1.5">
              <div className={`grid gap-1.5 ${botMode ? 'grid-cols-2 sm:grid-cols-6' : 'grid-cols-3 sm:grid-cols-7'}`}>
                <button
                  type="button"
                  onClick={() => {
                    Sfx.play(SfxId.CLICK);
                    setAppearanceTab('board');
                    setAppearanceOpen(true);
                  }}
                  style={{
                    borderColor: argbToCss(withAlpha(accent, 155)),
                  }}
                  title={`กระดาน: ${BOARD_THEMES[boardThemeInGame]?.name}`}
                  className="hud-glass h-[42px] rounded-[11px] border text-[12px] font-bold text-[#F5F2EB] px-2 transition-all hover:brightness-110 active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Palette className="w-3.5 h-3.5 shrink-0" style={{ color: accentCss }} />
                  <span>ธีม & เอฟเฟกต์</span>
                </button>

                {!botMode && (
                  <button
                    type="button"
                    onClick={() => {
                      Sfx.play(SfxId.CLICK);
                      boardRef.current?.rotateBoard();
                    }}
                    style={{
                      borderColor: argbToCss(withAlpha(accent, 155)),
                    }}
                    className="hud-glass h-[42px] rounded-[11px] border text-[12px] font-bold text-[#F5F2EB] px-2 transition-all hover:brightness-110 active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <RotateCw className="w-3.5 h-3.5 shrink-0" style={{ color: accentCss }} />
                    <span>หมุน 180°</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    Sfx.play(SfxId.CLICK);
                    boardRef.current?.setTopView();
                  }}
                  style={{
                    borderColor: argbToCss(withAlpha(accent, 155)),
                  }}
                  className="hud-glass h-[42px] rounded-[11px] border text-[12px] font-bold text-[#F5F2EB] px-2 transition-all hover:brightness-110 active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" style={{ color: accentCss }} />
                  <span>{matchState.perspective ? 'มุมมองบน' : 'มุมมอง 2.5D'}</span>
                </button>

                {/* Undo + New Game + Draw + Resign */}
                <button
                  type="button"
                  disabled={!matchState.canUndo}
                  onClick={() => {
                    if (onlineMode) onlineSession.requestUndo();
                    else boardRef.current?.undoMove();
                  }}
                  style={{
                    borderColor: matchState.canUndo ? argbToCss(withAlpha(accent, 155)) : 'rgba(255,255,255,0.1)',
                  }}
                  className={`hud-glass hidden sm:flex h-[42px] rounded-[11px] border text-[12px] font-bold px-2 transition-all items-center justify-center gap-1.5 whitespace-nowrap ${
                    matchState.canUndo
                      ? 'text-[#F5F2EB] hover:brightness-110 active:scale-95 cursor-pointer'
                      : 'text-[#616D70] opacity-50 cursor-not-allowed'
                  }`}
                >
                  <Undo2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{onlineMode ? 'ขอย้อนตา' : 'ย้อนตา'}</span>
                </button>

                {!onlineMode && (
                  <button
                    type="button"
                    onClick={() => {
                      Sfx.play(SfxId.CLICK);
                      if (botMode) cancelBotWork();
                      setPromoWhite(null);
                      setGameOverResult(null);
                      boardRef.current?.newGame();
                      resetElapsed();
                    }}
                    style={{
                      borderColor: argbToCss(withAlpha(accent, 155)),
                    }}
                    className="hud-glass hidden sm:flex h-[42px] rounded-[11px] border text-[12px] font-bold text-[#F5F2EB] px-2 transition-all hover:brightness-110 active:scale-95 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" style={{ color: accentCss }} />
                    <span>เกมใหม่</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (onlineMode) {
                      Sfx.play(SfxId.CLICK);
                      onlineSession.offerDraw();
                    } else {
                      offerDraw();
                    }
                  }}
                  style={{
                    borderColor: argbToCss(withAlpha(accent, 155)),
                  }}
                  className="hud-glass hidden sm:flex h-[42px] rounded-[11px] border text-[12px] font-bold text-[#F5F2EB] px-2 transition-all hover:brightness-110 active:scale-95 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Handshake className="w-3.5 h-3.5 shrink-0" style={{ color: accentCss }} />
                  <span>เสนอเสมอ</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (boardRef.current?.isGameOver()) return;
                    Sfx.play(SfxId.CLICK);
                    setConfirmMode('RESIGN');
                  }}
                  style={{
                    borderColor: 'rgba(235, 85, 98, 0.72)',
                  }}
                  className="hud-glass-danger hidden sm:flex h-[42px] rounded-[11px] border text-[12px] font-bold text-[#FFD8DC] px-2 transition-all hover:brightness-110 active:scale-95 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Flag className="w-3.5 h-3.5 shrink-0 text-[#FF6B77]" />
                  <span>ยอมแพ้</span>
                </button>
              </div>

              {/* Mobile-only 2nd row for Undo / New Game / Draw / Resign */}
              <div className={`grid gap-1.5 sm:hidden ${onlineMode ? 'grid-cols-3' : 'grid-cols-4'}`}>
                <button
                  type="button"
                  disabled={!matchState.canUndo}
                  onClick={() => {
                    if (onlineMode) onlineSession.requestUndo();
                    else boardRef.current?.undoMove();
                  }}
                  style={{
                    borderColor: matchState.canUndo ? argbToCss(withAlpha(accent, 155)) : 'rgba(255,255,255,0.1)',
                  }}
                  className={`hud-glass h-[42px] rounded-[11px] border text-[12px] font-bold px-1 transition-all flex items-center justify-center gap-1 whitespace-nowrap ${
                    matchState.canUndo
                      ? 'text-[#F5F2EB] active:scale-95 cursor-pointer'
                      : 'text-[#616D70] opacity-50 cursor-not-allowed'
                  }`}
                >
                  <Undo2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{onlineMode ? 'ขอย้อนตา' : 'ย้อนตา'}</span>
                </button>

                {!onlineMode && (
                  <button
                    type="button"
                    onClick={() => {
                      Sfx.play(SfxId.CLICK);
                      if (botMode) cancelBotWork();
                      setPromoWhite(null);
                      setGameOverResult(null);
                      boardRef.current?.newGame();
                      resetElapsed();
                    }}
                    style={{
                      borderColor: argbToCss(withAlpha(accent, 155)),
                    }}
                    className="hud-glass h-[42px] rounded-[11px] border text-[12px] font-bold text-[#F5F2EB] px-1 transition-transform active:scale-95 cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" style={{ color: accentCss }} />
                    <span>เกมใหม่</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (onlineMode) {
                      Sfx.play(SfxId.CLICK);
                      onlineSession.offerDraw();
                    } else {
                      offerDraw();
                    }
                  }}
                  style={{
                    borderColor: argbToCss(withAlpha(accent, 155)),
                  }}
                  className="hud-glass h-[42px] rounded-[11px] border text-[12px] font-bold text-[#F5F2EB] px-1 transition-transform active:scale-95 cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <Handshake className="w-3.5 h-3.5 shrink-0" style={{ color: accentCss }} />
                  <span>เสมอ</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (boardRef.current?.isGameOver()) return;
                    Sfx.play(SfxId.CLICK);
                    setConfirmMode('RESIGN');
                  }}
                  style={{
                    borderColor: 'rgba(235, 85, 98, 0.72)',
                  }}
                  className="hud-glass-danger h-[42px] rounded-[11px] border text-[12px] font-bold text-[#FFD8DC] px-1 transition-transform active:scale-95 cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <Flag className="w-3.5 h-3.5 shrink-0 text-[#FF6B77]" />
                  <span>ยอมแพ้</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Tactical Sidebar (desktop persistent + mobile drawer) */}
          <TacticalSidebar
            accent={accent}
            match={matchState}
            botMode={botMode}
            botPlayerWhite={botPlayerWhite}
            botLevel={botLevel}
            botThinking={botThinking}
            fideRules={activeFide}
            settings={settings}
            elapsedMs={elapsedMs}
            mobileOpen={mobileLogOpen}
            onCloseMobile={() => setMobileLogOpen(false)}
            onOpenEffectStyle={() => {
              setAppearanceTab('effect');
              setAppearanceOpen(true);
            }}
          />
        </div>
      )}

      {/* Promotion Modal */}
      {screen === 'GAME' && promoWhite !== null && gameOverResult === null && (
        <PromotionModal
          accent={accent}
          white={promoWhite}
          onPick={(kind) => {
            boardRef.current?.choosePromotion(kind);
          }}
        />
      )}

      {/* Confirm Leave / Resign Dialog */}
      {screen === 'GAME' && confirmMode === 'LEAVE' && (
        <ConfirmDialog
          accent={accent}
          title="กลับสู่เมนูหลัก?"
          message={
            onlineMode
              ? matchState.gameOver && onlineSnap.role === 'host'
                ? 'กลับไปที่เมนูหลัก โดยระบบจะเปิดห้องบลูทูธค้างไว้ให้เพื่อนกลับเข้ามาได้'
                : 'หากออกตอนนี้ ระบบจะแจ้งเพื่อนว่าคุณออกจากห้อง'
              : matchState.plies > 0 && !matchState.gameOver
                ? 'เกมจะถูกบันทึกไว้ และเล่นต่อได้จากเมนูหลัก'
                : 'กลับไปที่เมนูหลัก'
          }
          confirmLabel="กลับเมนู"
          cancelLabel="เล่นต่อ"
          onConfirm={() => {
            if (onlineMode) {
              if (matchState.gameOver && onlineSnap.role === 'host') {
                void onlineSession.keepHostingInBackground();
              } else {
                void onlineSession.leaveMatch();
              }
            }
            goMenu();
          }}
          onCancel={() => setConfirmMode(null)}
        />
      )}

      {screen === 'GAME' && confirmMode === 'RESIGN' && (
        <ConfirmDialog
          accent={accent}
          title="ยอมแพ้?"
          message={`${resigningSideName} จะแพ้ทันที`}
          confirmLabel="ยอมแพ้"
          cancelLabel="เล่นต่อ"
          onConfirm={() => {
            const side = onlineMode
              ? onlineLocalWhite
              : botMode
                ? botPlayerWhite
                : boardRef.current?.turnIsWhite() ?? true;
            setConfirmMode(null);
            if (botMode) cancelBotWork();
            if (onlineMode) onlineSession.sendResign(side);
            boardRef.current?.resign(side);
          }}
          onCancel={() => setConfirmMode(null)}
        />
      )}

      {screen === 'GAME' && confirmMode === 'DRAW_LOCAL' && (
        <ConfirmDialog
          accent={accent}
          title="เสนอเสมอ"
          message={`${boardRef.current?.turnIsWhite() ?? true ? 'ฝ่ายขาว' : 'ฝ่ายดำ'} เสนอเสมอ — อีกฝ่ายตกลงไหม?`}
          confirmLabel="ตกลงเสมอ"
          cancelLabel="ไม่ตกลง"
          onConfirm={() => {
            setConfirmMode(null);
            boardRef.current?.agreeDraw();
          }}
          onCancel={() => setConfirmMode(null)}
        />
      )}

      {screen === 'GAME' && confirmMode === 'DRAW_BOT' && (
        <ConfirmDialog
          accent={accent}
          title="เสนอเสมอให้บอท?"
          message="บอทจะตอบรับถ้าไม่ได้เปรียบอยู่ และเกมเดินมาสักพักแล้ว"
          confirmLabel="เสนอเสมอ"
          cancelLabel="ยกเลิก"
          onConfirm={botAnswersDraw}
          onCancel={() => setConfirmMode(null)}
        />
      )}

      {screen === 'GAME' && drawNotice && (
        <ConfirmDialog
          accent={accent}
          title="ผลการเสนอเสมอ"
          message={drawNotice}
          confirmLabel="เล่นต่อ"
          cancelLabel=""
          singleButton
          onConfirm={() => setDrawNotice(null)}
          onCancel={() => setDrawNotice(null)}
        />
      )}

      {/* Online Disconnect Overlay & Online Game Menu */}
      {screen === 'GAME' && onlineMode && (
        <>
          <OnlineDisconnectOverlay
            accent={accent}
            snap={onlineSnap}
            onReconnect={() => void onlineSession.reconnectNow()}
            onOpenBluetoothSettings={() => void onlineSession.transport.openBluetoothSettings()}
            onOpenAppSettings={() => void onlineSession.transport.openAppSettings()}
            onOpenGameSettings={() => {
              setSettingsReturnScreen('GAME');
              setScreen('SETTINGS');
            }}
            onSaveAndExit={goMenu}
            onLeaveAndDelete={() => {
              OnlineStore.clearAll();
              void onlineSession.leaveMatch();
              goMenu();
            }}
          />
          <OnlineGameMenu
            accent={accent}
            open={onlineMenuOpen}
            snap={onlineSnap}
            canUndo={matchState.canUndo}
            onClose={() => setOnlineMenuOpen(false)}
            onReconnect={() => void onlineSession.reconnectNow()}
            onOpenBluetoothSettings={() => void onlineSession.transport.openBluetoothSettings()}
            onRequestSwap={() => onlineSession.requestSwapSides()}
            onRequestUndo={() => onlineSession.requestUndo()}
            onOfferDraw={() => onlineSession.offerDraw()}
            onRequestConfig={(patch) => onlineSession.requestConfigChange(patch)}
            onResign={() => setConfirmMode('RESIGN')}
            onOpenGameSettings={() => {
              setSettingsReturnScreen('GAME');
              setScreen('SETTINGS');
            }}
            onLeave={() => setConfirmMode('LEAVE')}
            onRespondIncoming={(ok) => onlineSession.respondIncomingRequest(ok)}
          />
        </>
      )}

      {/* Game Over Modal */}
      {screen === 'GAME' && gameOverResult && (
        <GameOverModal
          accent={accent}
          result={gameOverResult}
          online={
            onlineMode
              ? {
                  snap: onlineSnap,
                  onReturnToLobby: () => {
                    void onlineSession.returnToLobby();
                    setGameOverResult(null);
                    setReportOpen(false);
                    setOnlineMode(false);
                    setScreen('ONLINE_LOBBY');
                  },
                  onQuickRejoin: () => {
                    setGameOverResult(null);
                    setReportOpen(false);
                    setOnlineMode(false);
                    setScreen('ONLINE_LOBBY');
                    if (onlineSnap.peerLeft) {
                      void onlineSession.startDiscovering(settings.displayName);
                    } else {
                      void onlineSession.quickRejoinTrusted(onlineSnap.roomTag, settings.displayName);
                    }
                  },
                  onKeepHostRoomAndMenu:
                    onlineSnap.role === 'host'
                      ? () => {
                          void onlineSession.keepHostingInBackground();
                          goMenu();
                        }
                      : undefined,
                  onCloseRoomAndMenu: () => {
                    void onlineSession.closeRoom();
                    goMenu();
                  },
                }
              : undefined
          }
          onAgain={() => {
            if (onlineMode) {
              onlineSession.requestRematch();
              return;
            }
            if (botMode) cancelBotWork();
            setGameOverResult(null);
            setReportOpen(false);
            boardRef.current?.newGame();
            resetElapsed();
          }}
          onMenu={() => {
            if (onlineMode) void onlineSession.leaveMatch();
            goMenu();
          }}
          onReport={lastRecord ? () => setReportOpen(true) : undefined}
        />
      )}

      {/* In-Game 10 Board Themes & 10 Piece Skins Switcher */}
      {screen === 'GAME' && appearanceOpen && (
        <AppearanceModal
          accent={accent}
          settings={settings}
          activeBoardTheme={boardThemeInGame}
          initialTab={appearanceTab}
          onSelectBoardTheme={(themeId) => {
            setBoardThemeInGame(themeId);
            Prefs.update({ boardTheme: themeId });
            boardRef.current?.setBoardTheme(themeId);
          }}
          onClose={() => setAppearanceOpen(false)}
        />
      )}

      {/* Match Report Screen */}
      {screen === 'GAME' && reportOpen && lastRecord && (
        <MatchReportScreen
          accent={accent}
          rec={lastRecord}
          past={GameHistory.previous(lastRecord)}
          onBack={() => setReportOpen(false)}
          onSwap={() => {
            const swapped = GameHistory.swapSeats(lastRecord);
            setLastRecord(swapped);
          }}
        />
      )}
    </div>
  );
}
