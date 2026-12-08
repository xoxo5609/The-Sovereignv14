import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { PieceArt, PieceBitmaps, SciFiDecor } from '../engine/art';
import {
  GfxQuality,
  TileRippleManager,
  drawArenaBackdrop,
  drawCriticalEdgeVignette,
  drawForegroundCelestialDust,
  drawPieceMetallicSheen,
  drawPieceSheenUnderlay,
} from '../engine/boardGraphics';
import { EffectManager, EffectStyleId } from '../engine/effectStyles';
import { Ease, PIF, ParticleSystem, Pt, Ring, lerp, lerpColor, lerpPt, withAlpha } from '../engine/fx';
import { Prefs, argbToCss, boardThemeOf, glowColor, pieceAccent } from '../engine/prefs';
import { FIFTY_MOVE_PLIES, isDeadPosition, positionKey } from '../engine/rules';
import { Sfx, SfxId } from '../engine/sfx';
import {
  BoardMatchState,
  BotMove,
  BotPosition,
  EndKind,
  GameResult,
  MoveNotationEntry,
  MoveRec,
  Piece,
  PieceKind,
  SavedGame,
  SavedGamePart,
} from '../types/game';

const PIECE_VALUES: Record<PieceKind, number> = {
  P: 1,
  N: 3,
  B: 3,
  R: 5,
  Q: 9,
  K: 0,
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

function sqName(r: number, c: number): string {
  return `${FILES[c]}${8 - r}`;
}

const PERS_TILT = 0.7;
const PA = 0.8;
const PB = 0.2;
const SPIN_MS = 750;
const INTRO_MS = 2300;

const KNIGHT_STEPS = [
  [1, 2],
  [2, 1],
  [-1, 2],
  [-2, 1],
  [1, -2],
  [2, -1],
  [-1, -2],
  [-2, -1],
] as const;

interface MoveAnim {
  piece: Piece;
  fr: number;
  fc: number;
  tr: number;
  tc: number;
  captured: Piece | null;
  promo: boolean;
  start: number;
  dur: number;
  impacted: boolean;
  transformCapture: boolean;
  transformSfxPlayed: boolean;
  epVictim: { piece: Piece; r: number; c: number } | null;
  variant: number;
  effectStyleId: EffectStyleId;
}

type DyingFxMode = 'normal' | 'slice' | 'crush' | 'vaporize' | 'shatter' | 'cleave';

interface Dying {
  piece: Piece;
  r: number;
  c: number;
  start: number;
  dur: number;
  fxMode?: DyingFxMode;
  variant?: number;
}

interface SkinFx {
  // 0 pawn slipstream, 1 rook fortress trail, 2 knight L-vector, 3 bishop prism beam,
  // 4 bishop celestial starburst, 5 promo pillar, 6 king/mate sovereign finale,
  // 7 capture/EP plasma slash, 8 rook seismic cross-shockwave, 9 knight crater starburst,
  // 10 king royal command pulse, 11 castling warp-rail arc, 12 queen imperial star seal,
  // 14 pawn triple dash-slash, 15 knight meteor lance impact, 16 bishop orbital prism pillar,
  // 17 rook tectonic hammer rupture, 18 queen imperial supernova, 19 king judgment cleave
  kind: number;
  start: number;
  dur: number;
  fade: number;
  fr: number;
  fc: number;
  tr: number;
  tc: number;
  color?: number;
  variant?: number;
}

interface Pop {
  r: number;
  c: number;
  start: number;
}

interface RenderItem {
  piece: Piece;
  x: number;
  y: number;
  size: number;
  lift: number;
  alpha: number;
  glow: number;
  accent: number;
  rotAngle?: number;
  formPhase?: number;
  strikePhase?: number;
  variant?: number;
  dyingMode?: DyingFxMode;
  dyingProgress?: number;
}

interface UndoSnapshot {
  board: (Piece | null)[][];
  turnWhite: boolean;
  castleRights: [boolean, boolean, boolean, boolean];
  epTarget: [number, number] | null;
  lastFrom: [number, number] | null;
  lastTo: [number, number] | null;
  plies: number;
  halfmove: number;
  posLen: number;
  moveLog: MoveRec[];
  notationLog: MoveNotationEntry[];
  capturedByWhite: PieceKind[];
  capturedByBlack: PieceKind[];
}

export interface ChessBoardHandle {
  newGame: () => void;
  rotateBoard: () => void;
  setTopView: () => void;
  setClassicTheme: (classic: boolean) => void;
  setBoardTheme: (themeId: number) => void;
  resign: (resigningSideWhite?: boolean | null) => void;
  agreeDraw: () => void;
  choosePromotion: (kind: PieceKind) => void;
  undoMove: () => boolean;
  setBotThinking: (thinking: boolean) => void;
  botPositionSnapshot: () => BotPosition | null;
  applyBotMove: (botMove: BotMove) => boolean;
  setTimerPaused: (paused: boolean) => void;
  getMoveLog: () => MoveRec[];
  isGameOver: () => boolean;
  turnIsWhite: () => boolean;
  getFideRules: () => boolean;
  applyRemoteMove: (move: {
    from: [number, number];
    to: [number, number];
    promo?: PieceKind;
    thinkMs?: number;
    auto?: boolean;
  }) => { ok: boolean; key: string };
  applyRemoteUndo: () => boolean;
  getSnapshot: () => SavedGamePart;
  loadSnapshot: (game: SavedGame) => void;
  setSidesSwapped: (localIsWhite: boolean) => void;
  setFideRules: (fide: boolean) => void;
  getPositionKey: () => string;
  getPlies: () => number;
}

export interface ChessBoardProps {
  botMode: boolean;
  remoteMode?: boolean;
  playerWhite: boolean;
  initialClassicTheme: boolean;
  initialBoardTheme?: number;
  initialPerspective: boolean;
  initialFideRules: boolean;
  moveLimitMs: number;
  showHints: boolean;
  showGuide: boolean;
  shakeEnabled: boolean;
  particlesEnabled: boolean;
  pieceFxEnabled?: boolean;
  captureTransformEnabled?: boolean;
  effectStyle?: number;
  effectStyleWhite?: number;
  effectStyleBlack?: number;
  gfxArenaBackdrop?: boolean;
  gfxPieceSheen?: boolean;
  gfxTileRipple?: boolean;
  gfxEdgeVignette?: boolean;
  gfxQualityEnabled?: boolean;
  gfxQualityLevel?: number;
  glowEnabled: boolean;
  glowColorBlackIdx: number;
  glowColorWhiteIdx: number;
  onStatus: (msg: string) => void;
  onGameEnd: (res: GameResult) => void;
  onBotTurnReady: () => void;
  onPromotionNeeded: (white: boolean) => void;
  onPromotionClosed: () => void;
  onMatchState?: (state: BoardMatchState) => void;
  /** Unfinished game to continue instead of starting a fresh one. */
  resumeFrom?: SavedGame | null;
  /** Called after every completed move with the data needed to resume; null = nothing to resume. */
  onPersist?: (game: SavedGamePart | null) => void;
  onMoveCommitted?: (move: {
    from: [number, number];
    to: [number, number];
    promo?: PieceKind;
    ply: number;
    key: string;
    thinkMs: number;
    auto: boolean;
  }) => void;
  onRemoteTurnOverdue?: () => void;
}

// Persistent across games just like companion object { private var bottomBlack = true }
let sharedBottomBlack = true;

export const ChessBoardCanvas = forwardRef<ChessBoardHandle, ChessBoardProps>(function ChessBoardCanvas(
  props,
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const propsRef = useRef(props);
  propsRef.current = props;

  // Game & visual state stored in a mutable ref for 60fps loop without React re-render overhead
  const stRef = useRef({
    board: Array.from({ length: 8 }, () => Array<Piece | null>(8).fill(null)),
    selected: null as [number, number] | null,
    flipped: false,
    classicTheme: props.initialClassicTheme,
    turnWhite: true,
    botThinking: false,
    botReadySent: false,

    fideRules: props.initialFideRules,
    halfmove: 0,
    posHistory: [] as string[],
    castleRights: [true, true, true, true] as [boolean, boolean, boolean, boolean],
    epTarget: null as [number, number] | null,

    moveLog: [] as MoveRec[],
    notationLog: [] as MoveNotationEntry[],
    capturedByWhite: [] as PieceKind[],
    capturedByBlack: [] as PieceKind[],
    undoStack: [] as UndoSnapshot[],
    pendingSanBase: '' as string,
    pendingSanCapture: false,
    pendingSanThinkMs: 0,
    thinkAcc: 0,
    lastThinkNow: 0,
    autoPlaying: false,
    remoteApplying: false,
    remoteThinkMs: 0,
    remoteAuto: false,
    remoteOverdueSent: false,
    pendingLocalPromoBase: null as {
      fr: number;
      fc: number;
      r: number;
      c: number;
      thinkMs: number;
      auto: boolean;
    } | null,
    pendingLocalCommit: null as {
      fr: number;
      fc: number;
      r: number;
      c: number;
      promo?: PieceKind;
      thinkMs: number;
      auto: boolean;
    } | null,

    chaseOrder: [] as [number, number][],
    chaseSideKey: null as boolean | null,
    chaseCount: -1,
    chaseIdx: 0,
    chaseDir: 1,
    chaseStepStart: 0,
    chaseStepMs: 150,

    gameOver: false,
    plies: 0,
    pendingResult: null as GameResult | null,
    pendingAt: 0,

    moveLimitMs: props.moveLimitMs,
    timerPaused: false,
    remainingMs: props.moveLimitMs,
    lastTimerNow: 0,
    lastTickSec: -1,
    autoNoticeStart: -1,

    promoPending: null as [number, number] | null,
    promoNotified: false,

    // visual state
    art: new PieceArt(),
    decor: new SciFiDecor(),
    particles: new ParticleSystem(),
    effectMgr: new EffectManager(),
    tileRipple: new TileRippleManager(),
    prevEffectStyleKey: `${props.effectStyleWhite ?? props.effectStyle ?? 0}-${props.effectStyleBlack ?? props.effectStyle ?? 0}`,
    skinFxList: [] as SkinFx[],
    shockAt: -1,
    dustAt: -1,
    dustSpawned: false,
    crownWhite: true,
    crownBlack: true,

    rings: [] as Ring[],
    dying: [] as Dying[],
    introLanded: Array<boolean>(64).fill(false),
    move: null as MoveAnim | null,
    rookMove: null as MoveAnim | null,
    pop: null as Pop | null,
    lastFrom: null as [number, number] | null,
    lastTo: null as [number, number] | null,
    introStart: 0,

    hoverSq: null as [number, number] | null,
    drag: null as {
      r: number;
      c: number;
      x: number;
      y: number;
      startX: number;
      startY: number;
      active: boolean;
      pointerId: number;
    } | null,

    themeFromId: props.initialBoardTheme ?? (props.initialClassicTheme ? 1 : 0),
    themeTargetId: props.initialBoardTheme ?? (props.initialClassicTheme ? 1 : 0),
    themeBlend: 1,
    themeStart: -1,

    tiltMix: props.initialPerspective ? 1 : 0,
    tiltFrom: props.initialPerspective ? 1 : 0,
    tiltTarget: props.initialPerspective ? 1 : 0,
    tiltStart: -1,

    spinStart: -1,
    spinAngle: 0,
    spinC: 1,
    spinS: 0,

    shakeAmp: 0,
    shakeStart: 0,
    flashStart: -1,
    flashColor: 0,

    selSeen: null as [number, number] | null,
    selStart: 0,
    lastFrame: 0,
    unitPx: 40,
    cssW: 360,
    cssH: 500,
  });

  const skinFxOn = () => propsRef.current.pieceFxEnabled ?? true;
  const particlesOn = () => propsRef.current.particlesEnabled;
  const effectStyleFor = (white: boolean): EffectStyleId => {
    const raw = white
      ? (propsRef.current.effectStyleWhite ?? propsRef.current.effectStyle ?? 0)
      : (propsRef.current.effectStyleBlack ?? propsRef.current.effectStyle ?? 0);
    return Math.max(0, Math.min(4, Math.round(raw))) as EffectStyleId;
  };
  const gfxQuality = (): GfxQuality =>
    (propsRef.current.gfxQualityEnabled ?? true)
      ? (Math.max(0, Math.min(2, Math.round(propsRef.current.gfxQualityLevel ?? 2))) as GfxQuality)
      : 0;
  const dprCapForQuality = (): number => {
    const q = gfxQuality();
    return q === 2 ? 2 : q === 1 ? 1.5 : 1;
  };

  const cloneBoard = (b: (Piece | null)[][]): (Piece | null)[][] =>
    b.map((row) => row.map((p) => (p ? { white: p.white, kind: p.kind } : null)));

  const computeMaterialDiff = (b: (Piece | null)[][]): number => {
    let whiteVal = 0;
    let blackVal = 0;
    for (let r = 0; r <= 7; r++) {
      for (let c = 0; c <= 7; c++) {
        const p = b[r][c];
        if (!p) continue;
        const v = PIECE_VALUES[p.kind];
        if (p.white) whiteVal += v;
        else blackVal += v;
      }
    }
    return whiteVal - blackVal;
  };

  const sortCaptured = (list: PieceKind[]): PieceKind[] => {
    const order: Record<PieceKind, number> = { Q: 0, R: 1, B: 2, N: 3, P: 4, K: 5 };
    return [...list].sort((a, b) => order[a] - order[b]);
  };

  const emitMatchState = () => {
    const cb = propsRef.current.onMatchState;
    if (!cb) return;
    const s = stRef.current;
    const checked = s.fideRules && !s.gameOver && inCheck(s.turnWhite);
    const minUndo = propsRef.current.botMode ? (propsRef.current.playerWhite ? 2 : 2) : 1;
    const canUndoNow =
      !s.gameOver &&
      !s.botThinking &&
      s.promoPending === null &&
      s.undoStack.length >= (propsRef.current.botMode && s.turnWhite !== propsRef.current.playerWhite ? 999 : minUndo);

    cb({
      turnWhite: s.turnWhite,
      inCheck: checked,
      flipped: s.flipped,
      perspective: s.tiltTarget >= 0.5,
      plies: s.plies,
      capturedByWhite: sortCaptured(s.capturedByWhite),
      capturedByBlack: sortCaptured(s.capturedByBlack),
      materialDiff: computeMaterialDiff(s.board),
      history: [...s.notationLog],
      canUndo: canUndoNow,
      gameOver: s.gameOver,
      halfmove: s.halfmove,
    });
  };

  // Helper geometry & rule methods
  const neon = () => {
    const s = stRef.current;
    const a = boardThemeOf(s.themeFromId).accent;
    const b = boardThemeOf(s.themeTargetId).accent;
    return lerpColor(a, b, s.themeBlend);
  };
  const limeTile = () => {
    const s = stRef.current;
    const a = boardThemeOf(s.themeFromId).lightTile;
    const b = boardThemeOf(s.themeTargetId).lightTile;
    return lerpColor(a, b, s.themeBlend);
  };
  const darkTile = () => {
    const s = stRef.current;
    const a = boardThemeOf(s.themeFromId).darkTile;
    const b = boardThemeOf(s.themeTargetId).darkTile;
    return lerpColor(a, b, s.themeBlend);
  };
  const captureColor = () => 0xffff4d4d;

  const basePoint = (row: number, col: number): Pt => {
    const s = stRef.current;
    const w = s.cssW;
    const h = s.cssH;
    const unit = Math.min(w / 8, (h * 0.96) / 10.15);
    const tx = w / 2 + (col - 4) * unit;
    const ty = h / 2 + (row - 4) * unit;
    if (s.tiltMix <= 0.001) return { x: tx, y: ty };
    const u2 = unit;
    const d = row / 8;
    const sc = PA + PB * d;
    const px = w / 2 + (col - 4) * u2 * sc;
    const g = (PA * d + (PB * d * d) / 2) / (PA + PB / 2);
    const totalH = PERS_TILT * 8 * u2 * (PA + PB / 2);
    const top = h / 2 - totalH / 2 + h * 0.03;
    const py = top + totalH * g;
    return { x: lerp(tx, px, s.tiltMix), y: lerp(ty, py, s.tiltMix) };
  };

  const vp = (row: number, col: number): Pt => {
    const s = stRef.current;
    if (s.spinAngle === 0) return basePoint(row, col);
    const dx = col - 4;
    const dy = row - 4;
    const rx = dx * s.spinC - dy * s.spinS;
    const ry = dx * s.spinS + dy * s.spinC;
    return basePoint(ry + 4, rx + 4);
  };

  const tileCenter = (rF: number, cF: number): Pt => {
    const s = stRef.current;
    const vr = s.flipped ? 7 - rF : rF;
    const vc = s.flipped ? 7 - cF : cF;
    return vp(vr + 0.5, vc + 0.5);
  };

  const tileGeoSize = (rF: number, cF: number): number => {
    const s = stRef.current;
    const vr = s.flipped ? 7 - rF : rF;
    const vc = s.flipped ? 7 - cF : cF;
    const l = vp(vr + 0.5, vc);
    const r = vp(vr + 0.5, vc + 1);
    const t = vp(vr, vc + 0.5);
    const b = vp(vr + 1, vc + 0.5);
    return Math.max(Math.hypot(r.x - l.x, r.y - l.y), Math.hypot(b.x - t.x, b.y - t.y));
  };

  const pieceTilt = () => lerp(1, PERS_TILT, stRef.current.tiltMix);

  const pathClear = (fr: number, fc: number, tr: number, tc: number): boolean => {
    const b = stRef.current.board;
    const sr = Math.sign(tr - fr);
    const sc = Math.sign(tc - fc);
    let r = fr + sr;
    let c = fc + sc;
    while (r !== tr || c !== tc) {
      if (b[r][c] !== null) return false;
      r += sr;
      c += sc;
    }
    return true;
  };

  const pseudoLegal = (p: Piece, fr: number, fc: number, tr: number, tc: number): boolean => {
    const b = stRef.current.board;
    const dr = tr - fr;
    const dc = tc - fc;
    if (dr === 0 && dc === 0) return false;
    const target = b[tr][tc];
    if (target !== null && target.white === p.white) return false;
    const adr = Math.abs(dr);
    const adc = Math.abs(dc);
    switch (p.kind) {
      case 'P': {
        const dir = p.white ? -1 : 1;
        if (dc === 0 && target === null && dr === dir) return true;
        if (dc === 0 && target === null && dr === 2 * dir && fr === (p.white ? 6 : 1)) {
          return b[fr + dir][fc] === null;
        }
        return adc === 1 && dr === dir && target !== null;
      }
      case 'N':
        return (adr === 2 && adc === 1) || (adr === 1 && adc === 2);
      case 'K':
        return Math.max(adr, adc) === 1;
      case 'B':
        return adr === adc && pathClear(fr, fc, tr, tc);
      case 'R':
        return (dr === 0 || dc === 0) && pathClear(fr, fc, tr, tc);
      case 'Q':
        return (adr === adc || dr === 0 || dc === 0) && pathClear(fr, fc, tr, tc);
      default:
        return false;
    }
  };

  const isAttacked = (r: number, c: number, byWhite: boolean): boolean => {
    const b = stRef.current.board;
    const pr = byWhite ? r + 1 : r - 1;
    if (pr >= 0 && pr <= 7) {
      for (const dc of [-1, 1]) {
        const pc = c + dc;
        if (pc >= 0 && pc <= 7) {
          const q = b[pr][pc];
          if (q !== null && q.white === byWhite && q.kind === 'P') return true;
        }
      }
    }
    for (const d of KNIGHT_STEPS) {
      const rr = r + d[0];
      const cc = c + d[1];
      if (rr >= 0 && rr <= 7 && cc >= 0 && cc <= 7) {
        const q = b[rr][cc];
        if (q !== null && q.white === byWhite && q.kind === 'N') return true;
      }
    }
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        let rr = r + dr;
        let cc = c + dc;
        let first = true;
        while (rr >= 0 && rr <= 7 && cc >= 0 && cc <= 7) {
          const q = b[rr][cc];
          if (q !== null) {
            if (q.white === byWhite) {
              const diag = dr !== 0 && dc !== 0;
              if (
                q.kind === 'Q' ||
                (diag && q.kind === 'B') ||
                (!diag && q.kind === 'R') ||
                (first && q.kind === 'K')
              ) {
                return true;
              }
            }
            break;
          }
          first = false;
          rr += dr;
          cc += dc;
        }
      }
    }
    return false;
  };

  const inCheck = (white: boolean): boolean => {
    const b = stRef.current.board;
    for (let r = 0; r <= 7; r++) {
      for (let c = 0; c <= 7; c++) {
        const p = b[r][c];
        if (p !== null && p.kind === 'K' && p.white === white) {
          return isAttacked(r, c, !white);
        }
      }
    }
    return false;
  };

  const fidePseudo = (p: Piece, fr: number, fc: number, tr: number, tc: number): boolean => {
    if (pseudoLegal(p, fr, fc, tr, tc)) return true;
    const s = stRef.current;
    const b = s.board;
    const dr = tr - fr;
    const dc = tc - fc;
    if (p.kind === 'P') {
      const ep = s.epTarget;
      if (!ep) return false;
      const dir = p.white ? -1 : 1;
      if (tr !== ep[0] || tc !== ep[1] || dr !== dir || Math.abs(dc) !== 1) return false;
      const victim = b[fr][tc];
      return b[tr][tc] === null && victim !== null && victim.kind === 'P' && victim.white !== p.white;
    }
    if (p.kind === 'K' && dr === 0 && Math.abs(dc) === 2) {
      const home = p.white ? 7 : 0;
      if (fr !== home || fc !== 4) return false;
      const base = p.white ? 0 : 2;
      const kingSide = dc > 0;
      if (!s.castleRights[kingSide ? base : base + 1]) return false;
      const rook = b[home][kingSide ? 7 : 0];
      if (rook === null || rook.kind !== 'R' || rook.white !== p.white) return false;
      const between = kingSide ? [5, 6] : [1, 2, 3];
      for (const c of between) if (b[home][c] !== null) return false;
      const passing = kingSide ? [4, 5, 6] : [4, 3, 2];
      for (const c of passing) if (isAttacked(home, c, !p.white)) return false;
      return true;
    }
    return false;
  };

  const legal = (p: Piece, fr: number, fc: number, tr: number, tc: number): boolean => {
    const s = stRef.current;
    if (!s.fideRules) return pseudoLegal(p, fr, fc, tr, tc);
    if (!fidePseudo(p, fr, fc, tr, tc)) return false;
    const b = s.board;
    const captured = b[tr][tc];
    const enPassant = p.kind === 'P' && fc !== tc && captured === null;
    const victim = enPassant ? b[fr][tc] : null;
    if (enPassant) b[fr][tc] = null;
    b[tr][tc] = p;
    b[fr][fc] = null;
    const leavesCheck = inCheck(p.white);
    b[fr][fc] = p;
    b[tr][tc] = captured;
    if (enPassant) b[fr][tc] = victim;
    return !leavesCheck;
  };

  const applyFideSideEffects = (
    piece: Piece,
    fr: number,
    fc: number,
    tr: number,
    tc: number,
    target: Piece | null
  ): { epVictim: Piece | null; castleRook: { rook: Piece; fr: number; fc: number; tr: number; tc: number } | null } => {
    const s = stRef.current;
    const b = s.board;
    let epVictim: Piece | null = null;
    let castleRook: { rook: Piece; fr: number; fc: number; tr: number; tc: number } | null = null;
    if (piece.kind === 'P' && fc !== tc && target === null) {
      epVictim = b[fr][tc];
      b[fr][tc] = null;
    }
    if (piece.kind === 'K') {
      const base = piece.white ? 0 : 2;
      s.castleRights[base] = false;
      s.castleRights[base + 1] = false;
      if (Math.abs(tc - fc) === 2) {
        if (tc === 6) {
          const rook = b[tr][7];
          b[tr][5] = rook;
          b[tr][7] = null;
          if (rook) castleRook = { rook, fr: tr, fc: 7, tr, tc: 5 };
        } else {
          const rook = b[tr][0];
          b[tr][3] = rook;
          b[tr][0] = null;
          if (rook) castleRook = { rook, fr: tr, fc: 0, tr, tc: 3 };
        }
      }
    }
    for (const [r, c] of [
      [fr, fc],
      [tr, tc],
    ]) {
      if (r === 7 && c === 7) s.castleRights[0] = false;
      else if (r === 7 && c === 0) s.castleRights[1] = false;
      else if (r === 0 && c === 7) s.castleRights[2] = false;
      else if (r === 0 && c === 0) s.castleRights[3] = false;
    }
    s.epTarget = piece.kind === 'P' && Math.abs(tr - fr) === 2 ? [(fr + tr) / 2, fc] : null;
    return { epVictim, castleRook };
  };

  const hasAnyMove = (white: boolean): boolean => {
    const b = stRef.current.board;
    for (let r = 0; r <= 7; r++) {
      for (let c = 0; c <= 7; c++) {
        const p = b[r][c];
        if (!p || p.white !== white) continue;
        for (let tr = 0; tr <= 7; tr++) {
          for (let tc = 0; tc <= 7; tc++) {
            if (legal(p, r, c, tr, tc)) return true;
          }
        }
      }
    }
    return false;
  };

  const insufficientMaterial = (): boolean => {
    const b = stRef.current.board;
    let whites = 0;
    let blacks = 0;
    for (let r = 0; r <= 7; r++) {
      for (let c = 0; c <= 7; c++) {
        const p = b[r][c];
        if (!p) continue;
        if (p.white) whites++;
        else blacks++;
      }
    }
    return whites === 1 && blacks === 1;
  };

  const deadPosition = (): boolean => isDeadPosition(stRef.current.board);

  const turnMsg = (): string => {
    const s = stRef.current;
    return (
      (s.turnWhite ? 'ฝ่ายขาวถึงตาเดิน' : 'ฝ่ายดำถึงตาเดิน') +
      (s.fideRules && inCheck(s.turnWhite) ? '  •  รุก!' : '') +
      '  •  ล่าง: ' +
      (s.flipped ? 'ดำ' : 'ขาว')
    );
  };

  const closePromotion = () => {
    const s = stRef.current;
    if (s.promoPending === null && !s.promoNotified) return;
    s.promoPending = null;
    s.promoNotified = false;
    propsRef.current.onPromotionClosed();
  };

  const finishGame = (result: GameResult, extraMs: number) => {
    const s = stRef.current;
    if (s.gameOver) return;
    s.gameOver = true;
    propsRef.current.onPersist?.(null);
    closePromotion();
    s.selected = null;
    s.drag = null;
    const now = performance.now();
    const m = s.move;
    const afterMove = m ? m.start + m.dur + extraMs : now;
    s.pendingResult = result;
    s.pendingAt = Math.max(now + 250, afterMove);
    emitMatchState();
  };

  const promoEffect = (r: number, c: number, now: number, pieceCol?: number) => {
    const s = stRef.current;
    Sfx.play(SfxId.PROMOTE);
    s.pop = { r, c, start: now };
    const ctr = tileCenter(r, c);
    const tl = pieceTilt();
    const u = s.unitPx;
    const fxCol = pieceCol ?? neon();
    s.rings.push({ x: ctr.x, y: ctr.y, rx: u * 0.52, ry: u * 0.52 * tl, start: now, dur: 700, color: fxCol, grow: 2.8 });
    s.rings.push({ x: ctr.x, y: ctr.y, rx: u * 0.3, ry: u * 0.3 * tl, start: now + 90, dur: 700, color: 0xffffffff, grow: 3.4 });
    if (particlesOn()) {
      s.particles.burstKind(ctr.x, ctr.y, 18, u * 1.2, u * 3.4, 0.85, u * 0.06, [fxCol, 0xffffffff, neon()], 'diamond', -u * 0.4);
      s.particles.burstKind(ctr.x, ctr.y, 14, u * 1.0, u * 3.0, 0.65, u * 0.05, [fxCol, 0xffffffff], 'spark', 0);
    }
    s.flashColor = fxCol;
    s.flashStart = now;
  };

  const queenRings = (r: number, c: number, now: number, fxCol?: number) => {
    const s = stRef.current;
    const p = tileCenter(r, c);
    const tl = pieceTilt();
    const u = s.unitPx;
    const col = fxCol ?? neon();
    for (let i = 0; i < 3; i++) {
      s.rings.push({
        x: p.x,
        y: p.y,
        rx: u * 0.34,
        ry: u * 0.34 * tl,
        start: now + 95 * i,
        dur: 920,
        color: i === 1 ? 0xffffffff : col,
        grow: 2.3 + 0.75 * i,
      });
    }
  };

  const skinMoveStart = (
    piece: Piece,
    fr: number,
    fc: number,
    tr: number,
    tc: number,
    dur: number,
    impactFrac = 0.88
  ) => {
    const s = stRef.current;
    const now = performance.now();
    const pCol = pieceAccent(piece.white);
    switch (piece.kind) {
      case 'P':
        s.skinFxList.push({ kind: 0, start: now, dur, fade: 720, fr, fc, tr, tc, color: pCol });
        if (Math.abs(tr - fr) === 2 && particlesOn()) {
          const orig = tileCenter(fr, fc);
          const dir = Math.sign(tr - fr);
          const nxt = tileCenter(fr + dir, fc);
          const vx = nxt.x - orig.x;
          const vy = nxt.y - orig.y;
          for (let i = 0; i < 8; i++) {
            s.particles.emitKind(
              orig.x + (Math.random() - 0.5) * s.unitPx * 0.4,
              orig.y,
              -vx * (0.4 + Math.random() * 0.7),
              -vy * (0.4 + Math.random() * 0.7),
              0.38,
              s.unitPx * 0.05,
              i % 2 === 0 ? pCol : 0xffffffff,
              'spark'
            );
          }
        }
        break;
      case 'R':
        s.skinFxList.push({ kind: 1, start: now, dur, fade: 920, fr, fc, tr, tc, color: pCol });
        s.skinFxList.push({ kind: 8, start: now + dur * impactFrac, dur: 580, fade: 0, fr, fc, tr, tc, color: pCol });
        break;
      case 'N':
        s.skinFxList.push({ kind: 2, start: now, dur, fade: 820, fr, fc, tr, tc, color: pCol });
        s.skinFxList.push({ kind: 9, start: now + dur * impactFrac, dur: 540, fade: 0, fr, fc, tr, tc, color: pCol });
        break;
      case 'B':
        s.skinFxList.push({ kind: 3, start: now, dur, fade: 640, fr, fc, tr, tc, color: pCol });
        s.skinFxList.push({ kind: 4, start: now + dur * impactFrac, dur: 540, fade: 0, fr, fc, tr, tc, color: pCol });
        break;
      case 'Q':
        queenRings(fr, fc, now, pCol);
        s.skinFxList.push({ kind: 12, start: now + dur * impactFrac, dur: 760, fade: 0, fr, fc, tr, tc, color: pCol });
        break;
      case 'K':
        s.skinFxList.push({ kind: 10, start: now, dur: dur + 680, fade: 0, fr, fc, tr, tc, color: pCol });
        if (Math.abs(tc - fc) === 2) {
          const rookFromC = tc > fc ? 7 : 0;
          const rookToC = tc > fc ? 5 : 3;
          s.skinFxList.push({
            kind: 11,
            start: now,
            dur,
            fade: 780,
            fr,
            fc: rookFromC,
            tr,
            tc: rookToC,
            color: pCol,
          });
        }
        break;
    }
  };

  const impactFracFor = (kind: PieceKind, transformCapture: boolean): number => {
    if (!transformCapture) return 0.9;
    switch (kind) {
      case 'P':
        return 0.66;
      case 'B':
        return 0.66;
      case 'Q':
        return 0.72;
      default:
        return 0.74;
    }
  };

  const startMoveAnim = (
    piece: Piece,
    fr: number,
    fc: number,
    tr: number,
    tc: number,
    captured: Piece | null,
    promo: boolean,
    epVictim: { piece: Piece; r: number; c: number } | null = null
  ) => {
    const s = stRef.current;
    const dist = Math.max(Math.abs(tr - fr), Math.abs(tc - fc));
    const isCap = captured !== null || epVictim !== null;
    const useTransform = isCap && (propsRef.current.captureTransformEnabled ?? true);
    const durMap: Record<PieceKind, number> = {
      P: 980,
      B: 1120,
      R: 1160,
      N: 1180,
      K: 1200,
      Q: 1240,
    };
    const dur = useTransform
      ? durMap[piece.kind]
      : piece.kind === 'N'
        ? 580
        : piece.kind === 'R'
          ? Math.min(640, 270 + 68 * dist)
          : piece.kind === 'B'
            ? Math.min(600, 240 + 65 * dist)
            : Math.min(620, 250 + 70 * dist);
    const now = performance.now();
    const variant = Math.floor(Math.random() * 3);
    const fxStyle = effectStyleFor(piece.white);
    Sfx.playEffect('move', fxStyle);
    s.move = {
      piece,
      fr,
      fc,
      tr,
      tc,
      captured,
      promo,
      start: now,
      dur,
      impacted: false,
      transformCapture: useTransform,
      transformSfxPlayed: false,
      epVictim,
      variant,
      effectStyleId: fxStyle,
    };
    if (fxStyle === 0) {
      if (skinFxOn()) skinMoveStart(piece, fr, fc, tr, tc, dur, impactFracFor(piece.kind, useTransform));
    } else if (skinFxOn()) {
      s.effectMgr.onMoveStart(
        fxStyle,
        tileCenter(fr, fc),
        tileCenter(tr, tc),
        now,
        dur,
        s.unitPx,
        pieceTilt(),
        isCap
      );
    }
    s.lastFrom = [fr, fc];
    s.lastTo = [tr, tc];
    s.pop = null;
  };

  const buildSanBase = (
    piece: Piece,
    fr: number,
    fc: number,
    tr: number,
    tc: number,
    captured: boolean,
    promoKind: PieceKind | null
  ): string => {
    if (piece.kind === 'K' && Math.abs(tc - fc) === 2) {
      return tc > fc ? 'O-O' : 'O-O-O';
    }
    const dest = sqName(tr, tc);
    const x = captured ? '×' : '';
    let base: string;
    if (piece.kind === 'P') {
      base = captured ? `${FILES[fc]}${x}${dest}` : dest;
    } else {
      base = `${piece.kind}${x}${dest}`;
    }
    if (promoKind) {
      base += `=${promoKind}`;
    }
    return base;
  };

  const currentKey = (): string => {
    const s = stRef.current;
    return positionKey(
      s.board,
      s.turnWhite,
      s.fideRules,
      s.castleRights,
      s.epTarget ? s.epTarget[0] : -1,
      s.epTarget ? s.epTarget[1] : -1
    );
  };

  const buildSavedPart = (): SavedGamePart => {
    const s = stRef.current;
    const sq = (v: [number, number] | null): [number, number] | null => (v ? [v[0], v[1]] : null);
    return {
      botMode: propsRef.current.botMode,
      playerWhite: propsRef.current.playerWhite,
      fide: s.fideRules,
      flipped: s.flipped,
      board: cloneBoard(s.board),
      turnWhite: s.turnWhite,
      castleRights: [...s.castleRights] as [boolean, boolean, boolean, boolean],
      epTarget: sq(s.epTarget),
      lastFrom: sq(s.lastFrom),
      lastTo: sq(s.lastTo),
      plies: s.plies,
      halfmove: s.halfmove,
      posHistory: [...s.posHistory],
      moveLog: [...s.moveLog],
      notationLog: [...s.notationLog],
      capturedByWhite: [...s.capturedByWhite],
      capturedByBlack: [...s.capturedByBlack],
      // Only the last few undo steps are kept on disk (enough for "undo my move + bot reply").
      undo: s.undoStack.slice(-4).map((u) => ({
        board: cloneBoard(u.board),
        turnWhite: u.turnWhite,
        castleRights: [...u.castleRights] as [boolean, boolean, boolean, boolean],
        epTarget: sq(u.epTarget),
        lastFrom: sq(u.lastFrom),
        lastTo: sq(u.lastTo),
        plies: u.plies,
        halfmove: u.halfmove,
        posLen: u.posLen,
        moveLog: [...u.moveLog],
        notationLog: [...u.notationLog],
        capturedByWhite: [...u.capturedByWhite],
        capturedByBlack: [...u.capturedByBlack],
      })),
    };
  };

  const persistGame = () => {
    const cb = propsRef.current.onPersist;
    if (!cb) return;
    const s = stRef.current;
    if (s.gameOver || (!propsRef.current.remoteMode && s.plies < 1)) return;
    cb(buildSavedPart());
  };

  const endTurn = (captured: Piece | null, moverWhite: boolean) => {
    const s = stRef.current;
    s.turnWhite = !s.turnWhite;
    s.botReadySent = false;
    s.remainingMs = s.moveLimitMs;
    s.lastTickSec = -1;

    let ended = false;
    let isMate = false;
    let isCheckNow = false;

    if (!s.fideRules && captured !== null && captured.kind === 'K') {
      ended = true;
      finishGame(new GameResult(EndKind.KING_CAPTURED, captured.white), skinFxOn() ? 2300 : 1000);
    } else {
      propsRef.current.onStatus(turnMsg());
      if (s.fideRules) {
        isCheckNow = inCheck(s.turnWhite);
        if (deadPosition()) {
          ended = true;
          finishGame(new GameResult(EndKind.DEAD_POSITION, null), 500);
        } else if (!hasAnyMove(s.turnWhite)) {
          ended = true;
          if (isCheckNow) {
            isMate = true;
            for (let kr = 0; kr <= 7; kr++) {
              for (let kc = 0; kc <= 7; kc++) {
                const kp = s.board[kr][kc];
                if (kp && kp.kind === 'K' && kp.white === s.turnWhite) {
                  const nowM = performance.now();
                  const ctr = tileCenter(kr, kc);
                  const u = s.unitPx;
                  if (propsRef.current.gfxTileRipple ?? true) {
                    s.tileRipple.onVictoryFinisher(kr, kc, nowM + 160, captureColor());
                  }
                  if (skinFxOn()) {
                    s.skinFxList.push({
                      kind: 6,
                      start: nowM + 180,
                      dur: 1150,
                      fade: 0,
                      fr: kr,
                      fc: kc,
                      tr: kr,
                      tc: kc,
                      color: captureColor(),
                    });
                    if (particlesOn()) {
                      s.particles.burstKind(
                        ctr.x,
                        ctr.y,
                        28,
                        u * 1.4,
                        u * 4.8,
                        0.95,
                        u * 0.08,
                        [captureColor(), 0xffffffff, pieceAccent(!s.turnWhite)],
                        'diamond',
                        0
                      );
                    }
                    s.shakeStart = nowM + 180;
                    s.shakeAmp = u * 0.28;
                    s.flashColor = captureColor();
                    s.flashStart = nowM + 180;
                  }
                  break;
                }
              }
            }
            finishGame(new GameResult(EndKind.CHECKMATE, s.turnWhite), skinFxOn() ? 1200 : 700);
          } else {
            finishGame(new GameResult(EndKind.NO_MOVES, s.turnWhite), 500);
          }
        }
      } else if (insufficientMaterial()) {
        ended = true;
        finishGame(new GameResult(EndKind.INSUFFICIENT, null), 500);
      } else if (!hasAnyMove(s.turnWhite)) {
        ended = true;
        finishGame(new GameResult(EndKind.NO_MOVES, s.turnWhite), 500);
      }
    }

    // Position history -> threefold repetition and the 50-move rule (checkmate / stalemate take priority above)
    const posKey = currentKey();
    s.posHistory.push(posKey);
    s.remoteOverdueSent = false;
    if (!ended) {
      let reps = 0;
      for (const k of s.posHistory) if (k === posKey) reps++;
      if (reps >= 3) {
        ended = true;
        finishGame(new GameResult(EndKind.REPETITION, null), 400);
      } else if (s.halfmove >= FIFTY_MOVE_PLIES) {
        ended = true;
        finishGame(new GameResult(EndKind.FIFTY_MOVE, null), 400);
      }
    }

    if (s.pendingSanBase) {
      const suffix = isMate ? '#' : isCheckNow ? '+' : '';
      s.notationLog.push({
        ply: s.plies,
        white: moverWhite,
        san: `${s.pendingSanBase}${suffix}`,
        capture: s.pendingSanCapture,
        check: isCheckNow,
        thinkMs: s.pendingSanThinkMs,
      });
      s.pendingSanBase = '';
    }

    if (s.pendingLocalCommit) {
      const commit = s.pendingLocalCommit;
      s.pendingLocalCommit = null;
      propsRef.current.onMoveCommitted?.({
        from: [commit.fr, commit.fc],
        to: [commit.r, commit.c],
        promo: commit.promo,
        ply: s.plies,
        key: posKey,
        thinkMs: commit.thinkMs,
        auto: commit.auto,
      });
    }

    if (!ended) {
      persistGame();
      emitMatchState();
    }
  };

  const performMove = (fr: number, fc: number, r: number, c: number, promoteTo: PieceKind | null) => {
    const s = stRef.current;
    const p = s.board[fr][fc];
    if (!p) return;

    s.undoStack.push({
      board: cloneBoard(s.board),
      turnWhite: s.turnWhite,
      castleRights: [...s.castleRights] as [boolean, boolean, boolean, boolean],
      epTarget: s.epTarget ? [s.epTarget[0], s.epTarget[1]] : null,
      lastFrom: s.lastFrom ? [s.lastFrom[0], s.lastFrom[1]] : null,
      lastTo: s.lastTo ? [s.lastTo[0], s.lastTo[1]] : null,
      plies: s.plies,
      halfmove: s.halfmove,
      posLen: s.posHistory.length,
      moveLog: [...s.moveLog],
      notationLog: [...s.notationLog],
      capturedByWhite: [...s.capturedByWhite],
      capturedByBlack: [...s.capturedByBlack],
    });
    if (s.undoStack.length > 60) s.undoStack.shift();

    const target = s.board[r][c];
    const reachesEnd = p.kind === 'P' && (r === 0 || r === 7);
    const askPlayer = reachesEnd && promoteTo === null && target?.kind !== 'K';
    const direct = reachesEnd && !askPlayer;
    const choice: PieceKind = promoteTo === 'R' || promoteTo === 'B' || promoteTo === 'N' ? promoteTo : 'Q';

    const byBot = propsRef.current.botMode && p.white !== propsRef.current.playerWhite;
    const thinkMs = s.remoteApplying ? s.remoteThinkMs : byBot || s.autoPlaying ? 0 : s.thinkAcc;
    const moveAuto = s.remoteApplying ? s.remoteAuto : s.autoPlaying;

    s.board[fr][fc] = null;
    s.board[r][c] = direct ? { white: p.white, kind: choice } : p;
    let actualCaptured = target;
    let epVictimInfo: { piece: Piece; r: number; c: number } | null = null;
    let castleRook: { rook: Piece; fr: number; fc: number; tr: number; tc: number } | null = null;
    const transformOn = propsRef.current.captureTransformEnabled ?? true;
    if (s.fideRules) {
      const fx = applyFideSideEffects(p, fr, fc, r, c, target);
      if (fx.epVictim) {
        actualCaptured = fx.epVictim;
        if (transformOn) {
          epVictimInfo = { piece: fx.epVictim, r: fr, c };
        } else {
          const epStart = performance.now() + 180;
          s.dying.push({
            piece: fx.epVictim,
            r: fr,
            c,
            start: epStart,
            dur: 320,
          });
          if (skinFxOn()) {
            s.skinFxList.push({
              kind: 7,
              start: epStart,
              dur: 560,
              fade: 0,
              fr,
              fc: c,
              tr: fr,
              tc: c,
              color: pieceAccent(fx.epVictim.white),
            });
          }
        }
      }
      castleRook = fx.castleRook;
    }

    const isCapture = actualCaptured !== null;
    s.moveLog.push({
      white: p.white,
      thinkMs,
      auto: moveAuto,
      bot: byBot,
      capture: isCapture,
    });
    s.thinkAcc = 0;

    if (actualCaptured) {
      if (p.white) s.capturedByWhite.push(actualCaptured.kind);
      else s.capturedByBlack.push(actualCaptured.kind);
    }

    s.pendingSanBase = buildSanBase(p, fr, fc, r, c, isCapture, direct ? choice : null);
    s.pendingSanCapture = isCapture;
    s.pendingSanThinkMs = thinkMs;

    startMoveAnim(p, fr, fc, r, c, target, direct, epVictimInfo);
    if (castleRook && s.move) {
      s.rookMove = {
        piece: castleRook.rook,
        fr: castleRook.fr,
        fc: castleRook.fc,
        tr: castleRook.tr,
        tc: castleRook.tc,
        captured: null,
        promo: false,
        start: s.move.start,
        dur: s.move.dur,
        impacted: true,
        transformCapture: false,
        transformSfxPlayed: true,
        epVictim: null,
        variant: 0,
        effectStyleId: s.move.effectStyleId,
      };
    } else {
      s.rookMove = null;
    }

    s.selected = null;
    s.drag = null;
    s.plies++;
    s.halfmove = p.kind === 'P' || actualCaptured !== null ? 0 : s.halfmove + 1;
    if (askPlayer) {
      if (propsRef.current.remoteMode && !s.remoteApplying) {
        s.pendingLocalPromoBase = { fr, fc, r, c, thinkMs, auto: moveAuto };
      }
      s.promoPending = [r, c];
      s.promoNotified = false;
      emitMatchState();
      return;
    }
    if (propsRef.current.remoteMode && !s.remoteApplying) {
      s.pendingLocalCommit = {
        fr,
        fc,
        r,
        c,
        promo: direct ? choice : undefined,
        thinkMs,
        auto: moveAuto,
      };
    }
    endTurn(actualCaptured, p.white);
  };

  const choosePromotion = (kind: PieceKind) => {
    const s = stRef.current;
    const pos = s.promoPending;
    if (!pos) return;
    const old = s.board[pos[0]][pos[1]];
    const k: PieceKind = kind === 'R' || kind === 'B' || kind === 'N' ? kind : 'Q';
    closePromotion();
    if (propsRef.current.remoteMode && !s.remoteApplying && s.pendingLocalPromoBase) {
      s.pendingLocalCommit = { ...s.pendingLocalPromoBase, promo: k };
      s.pendingLocalPromoBase = null;
    }
    if (old) {
      s.board[pos[0]][pos[1]] = { white: old.white, kind: k };
      s.pendingSanBase = `${s.pendingSanBase}=${k}`;
      const nowP = performance.now();
      const promoCol = pieceAccent(old.white);
      promoEffect(pos[0], pos[1], nowP, promoCol);
      if (skinFxOn()) {
        s.skinFxList.push({
          kind: 5,
          start: nowP,
          dur: 1350,
          fade: 0,
          fr: pos[0],
          fc: pos[1],
          tr: pos[0],
          tc: pos[1],
          color: promoCol,
        });
      }
      endTurn(null, old.white);
      return;
    }
    endTurn(null, s.turnWhite);
  };

  const undoMove = (): boolean => {
    const s = stRef.current;
    if (s.gameOver || s.botThinking || s.move !== null || s.promoPending !== null || s.spinStart >= 0) {
      return false;
    }
    const steps = propsRef.current.botMode ? 2 : 1;
    if (propsRef.current.botMode && s.turnWhite !== propsRef.current.playerWhite) return false;
    if (s.undoStack.length < steps) return false;

    let snap: UndoSnapshot | undefined;
    for (let i = 0; i < steps; i++) {
      snap = s.undoStack.pop();
    }
    if (!snap) return false;

    s.board = cloneBoard(snap.board);
    s.turnWhite = snap.turnWhite;
    s.castleRights = [...snap.castleRights] as [boolean, boolean, boolean, boolean];
    s.epTarget = snap.epTarget ? [snap.epTarget[0], snap.epTarget[1]] : null;
    s.lastFrom = snap.lastFrom ? [snap.lastFrom[0], snap.lastFrom[1]] : null;
    s.lastTo = snap.lastTo ? [snap.lastTo[0], snap.lastTo[1]] : null;
    s.plies = snap.plies;
    s.halfmove = snap.halfmove;
    s.posHistory.length = snap.posLen;
    s.moveLog = [...snap.moveLog];
    s.notationLog = [...snap.notationLog];
    s.capturedByWhite = [...snap.capturedByWhite];
    s.capturedByBlack = [...snap.capturedByBlack];
    s.selected = null;
    s.drag = null;
    s.move = null;
    s.rookMove = null;
    s.pop = null;
    s.dying = [];
    s.thinkAcc = 0;
    s.remainingMs = s.moveLimitMs;
    s.lastTickSec = -1;
    s.botReadySent = false;
    Sfx.play(SfxId.WHOOSH);
    propsRef.current.onStatus(turnMsg());
    persistGame();
    emitMatchState();
    return true;
  };

  const newGame = () => {
    const s = stRef.current;
    closePromotion();
    for (let r = 0; r <= 7; r++) for (let c = 0; c <= 7; c++) s.board[r][c] = null;
    const back: PieceKind[] = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
    for (let c = 0; c <= 7; c++) {
      s.board[0][c] = { white: false, kind: back[c] };
      s.board[1][c] = { white: false, kind: 'P' };
      s.board[6][c] = { white: true, kind: 'P' };
      s.board[7][c] = { white: true, kind: back[c] };
    }
    s.selected = null;
    s.drag = null;
    s.hoverSq = null;
    s.turnWhite = true;
    s.gameOver = false;
    s.pendingResult = null;
    s.plies = 0;
    s.moveLog = [];
    s.notationLog = [];
    s.capturedByWhite = [];
    s.capturedByBlack = [];
    s.undoStack = [];
    s.pendingSanBase = '';
    s.thinkAcc = 0;
    s.lastThinkNow = 0;
    s.castleRights = [true, true, true, true];
    s.epTarget = null;
    s.halfmove = 0;
    s.posHistory = [currentKey()];
    propsRef.current.onPersist?.(null);
    s.remainingMs = s.moveLimitMs;
    s.lastTimerNow = 0;
    s.lastTickSec = -1;
    s.autoNoticeStart = -1;

    if (propsRef.current.botMode || propsRef.current.remoteMode) {
      s.flipped = !propsRef.current.playerWhite;
    } else {
      sharedBottomBlack = !sharedBottomBlack;
      s.flipped = sharedBottomBlack;
    }
    s.botThinking = false;
    s.botReadySent = false;
    s.spinStart = -1;
    s.spinAngle = 0;
    s.spinC = 1;
    s.spinS = 0;
    Sfx.play(SfxId.START);

    s.move = null;
    s.rookMove = null;
    s.pop = null;
    s.lastFrom = null;
    s.lastTo = null;
    s.dying = [];
    s.rings = [];
    s.particles.clear();
    s.effectMgr.clear();
    s.tileRipple.clear();
    s.skinFxList = [];
    s.shockAt = -1;
    s.dustAt = -1;
    s.dustSpawned = false;
    s.chaseSideKey = null;
    s.introLanded.fill(false);
    s.introStart = performance.now();
    propsRef.current.onStatus(turnMsg());
    emitMatchState();
  };

  const restoreGame = (g: SavedGame) => {
    const s = stRef.current;
    const sq = (v: [number, number] | null): [number, number] | null => (v ? [v[0], v[1]] : null);
    s.fideRules = g.fide;
    s.board = cloneBoard(g.board);
    s.turnWhite = g.turnWhite;
    s.castleRights = [...g.castleRights] as [boolean, boolean, boolean, boolean];
    s.epTarget = sq(g.epTarget);
    s.lastFrom = sq(g.lastFrom);
    s.lastTo = sq(g.lastTo);
    s.plies = g.plies;
    s.halfmove = g.halfmove;
    s.posHistory = [...g.posHistory];
    s.moveLog = [...g.moveLog];
    s.notationLog = [...g.notationLog];
    s.capturedByWhite = [...g.capturedByWhite];
    s.capturedByBlack = [...g.capturedByBlack];
    s.undoStack = g.undo.map((u) => ({
      board: cloneBoard(u.board),
      turnWhite: u.turnWhite,
      castleRights: [...u.castleRights] as [boolean, boolean, boolean, boolean],
      epTarget: sq(u.epTarget),
      lastFrom: sq(u.lastFrom),
      lastTo: sq(u.lastTo),
      plies: u.plies,
      halfmove: u.halfmove,
      posLen: u.posLen,
      moveLog: [...u.moveLog],
      notationLog: [...u.notationLog],
      capturedByWhite: [...u.capturedByWhite],
      capturedByBlack: [...u.capturedByBlack],
    }));
    s.flipped = g.flipped;
    s.remainingMs = s.moveLimitMs;
    s.botReadySent = false;
    propsRef.current.onStatus(turnMsg());
    persistGame();
    emitMatchState();
  };

  useImperativeHandle(ref, () => ({
    newGame,
    rotateBoard() {
      const s = stRef.current;
      if (s.spinStart >= 0) return;
      Sfx.play(SfxId.WHOOSH);
      s.spinStart = performance.now();
    },
    setTopView() {
      const s = stRef.current;
      Sfx.play(SfxId.WHOOSH);
      s.tiltFrom = s.tiltMix;
      s.tiltTarget = s.tiltTarget < 0.5 ? 1 : 0;
      s.tiltStart = performance.now();
      emitMatchState();
    },
    setBoardTheme(themeId: number) {
      const s = stRef.current;
      const nextId = boardThemeOf(themeId).id;
      if (nextId === s.themeTargetId && s.themeStart < 0) return;
      s.themeFromId = s.themeTargetId;
      s.themeTargetId = nextId;
      s.classicTheme = nextId === 1;
      s.themeBlend = 0;
      s.themeStart = performance.now();
    },
    setClassicTheme(classic: boolean) {
      const s = stRef.current;
      const nextId = classic ? 1 : 0;
      s.themeFromId = s.themeTargetId;
      s.themeTargetId = nextId;
      s.classicTheme = classic;
      s.themeBlend = 0;
      s.themeStart = performance.now();
    },
    resign(resigningSideWhite: boolean | null = null) {
      const s = stRef.current;
      if (s.gameOver) return;
      finishGame(new GameResult(EndKind.RESIGN, resigningSideWhite ?? s.turnWhite), 300);
    },
    agreeDraw() {
      const s = stRef.current;
      if (s.gameOver || s.promoPending !== null) return;
      finishGame(new GameResult(EndKind.AGREED, null), 200);
    },
    choosePromotion,
    undoMove,
    setBotThinking(thinking: boolean) {
      stRef.current.botThinking = thinking;
    },
    botPositionSnapshot(): BotPosition | null {
      const s = stRef.current;
      if (!propsRef.current.botMode || s.gameOver || s.move !== null || s.promoPending !== null) return null;
      const copy: (Piece | null)[][] = s.board.map((row) =>
        row.map((p) => (p ? { white: p.white, kind: p.kind } : null))
      );
      return {
        squares: copy,
        whiteToMove: s.turnWhite,
        fide: s.fideRules,
        castle: [...s.castleRights] as [boolean, boolean, boolean, boolean],
        epRow: s.epTarget ? s.epTarget[0] : -1,
        epCol: s.epTarget ? s.epTarget[1] : -1,
        halfmove: s.halfmove,
        repKeys: [...s.posHistory],
      };
    },
    applyBotMove(botMove: BotMove): boolean {
      const s = stRef.current;
      if (
        !propsRef.current.botMode ||
        s.gameOver ||
        s.turnWhite === propsRef.current.playerWhite ||
        s.move !== null ||
        s.promoPending !== null
      ) {
        return false;
      }
      const p = s.board[botMove.fromRow][botMove.fromCol];
      if (!p || p.white !== s.turnWhite || !legal(p, botMove.fromRow, botMove.fromCol, botMove.toRow, botMove.toCol)) {
        return false;
      }
      performMove(botMove.fromRow, botMove.fromCol, botMove.toRow, botMove.toCol, botMove.promotion);
      return true;
    },
    setTimerPaused(paused: boolean) {
      stRef.current.timerPaused = paused;
    },
    getMoveLog: () => stRef.current.moveLog,
    isGameOver: () => stRef.current.gameOver,
    turnIsWhite: () => stRef.current.turnWhite,
    getFideRules: () => stRef.current.fideRules,
    applyRemoteMove(move) {
      const s = stRef.current;
      if (
        !propsRef.current.remoteMode ||
        s.gameOver ||
        s.turnWhite === propsRef.current.playerWhite ||
        s.promoPending !== null
      ) {
        return { ok: false, key: currentKey() };
      }
      const [fr, fc] = move.from;
      const [tr, tc] = move.to;
      const p = s.board[fr]?.[fc];
      if (!p || p.white !== s.turnWhite || !legal(p, fr, fc, tr, tc)) {
        return { ok: false, key: currentKey() };
      }
      s.remoteApplying = true;
      s.remoteThinkMs = Math.max(0, move.thinkMs ?? 0);
      s.remoteAuto = Boolean(move.auto);
      try {
        performMove(fr, fc, tr, tc, move.promo ?? null);
      } finally {
        s.remoteApplying = false;
      }
      return { ok: true, key: currentKey() };
    },
    applyRemoteUndo(): boolean {
      const s = stRef.current;
      if (s.gameOver || s.move !== null || s.promoPending !== null || s.spinStart >= 0) {
        return false;
      }
      const snap = s.undoStack.pop();
      if (!snap) return false;
      s.board = cloneBoard(snap.board);
      s.turnWhite = snap.turnWhite;
      s.castleRights = [...snap.castleRights] as [boolean, boolean, boolean, boolean];
      s.epTarget = snap.epTarget ? [snap.epTarget[0], snap.epTarget[1]] : null;
      s.lastFrom = snap.lastFrom ? [snap.lastFrom[0], snap.lastFrom[1]] : null;
      s.lastTo = snap.lastTo ? [snap.lastTo[0], snap.lastTo[1]] : null;
      s.plies = snap.plies;
      s.halfmove = snap.halfmove;
      s.posHistory.length = snap.posLen;
      s.moveLog = [...snap.moveLog];
      s.notationLog = [...snap.notationLog];
      s.capturedByWhite = [...snap.capturedByWhite];
      s.capturedByBlack = [...snap.capturedByBlack];
      s.selected = null;
      s.drag = null;
      s.move = null;
      s.rookMove = null;
      s.pop = null;
      s.dying = [];
      s.thinkAcc = 0;
      s.remainingMs = s.moveLimitMs;
      s.lastTickSec = -1;
      Sfx.play(SfxId.WHOOSH);
      propsRef.current.onStatus(turnMsg());
      persistGame();
      emitMatchState();
      return true;
    },
    getSnapshot(): SavedGamePart {
      return buildSavedPart();
    },
    loadSnapshot(game: SavedGame) {
      const s = stRef.current;
      s.selected = null;
      s.drag = null;
      s.move = null;
      s.rookMove = null;
      s.pop = null;
      s.dying = [];
      s.gameOver = false;
      s.pendingResult = null;
      closePromotion();
      restoreGame(game);
      if (propsRef.current.remoteMode) {
        s.flipped = !propsRef.current.playerWhite;
        emitMatchState();
      }
    },
    setSidesSwapped(localIsWhite: boolean) {
      const s = stRef.current;
      s.flipped = !localIsWhite;
      if (!s.gameOver) propsRef.current.onStatus(turnMsg());
      emitMatchState();
    },
    setFideRules(fide: boolean) {
      const s = stRef.current;
      if (s.plies !== 0 || s.gameOver) return;
      s.fideRules = fide;
      s.posHistory = [currentKey()];
      if (!s.gameOver) propsRef.current.onStatus(turnMsg());
      emitMatchState();
    },
    getPositionKey: () => currentKey(),
    getPlies: () => stRef.current.plies,
  }));

  useEffect(() => {
    const s = stRef.current;
    if (s.moveLimitMs !== props.moveLimitMs) {
      s.moveLimitMs = props.moveLimitMs;
      s.remainingMs = props.moveLimitMs;
      s.lastTickSec = -1;
    }
  }, [props.moveLimitMs]);

  useEffect(() => {
    PieceBitmaps.preload();
    const unsubPrefs = Prefs.subscribe(() => {
      PieceBitmaps.preloadSkin(Prefs.pieceSkin(true));
      PieceBitmaps.preloadSkin(Prefs.pieceSkin(false));
    });
    newGame();
    const resume = propsRef.current.resumeFrom;
    if (resume) restoreGame(resume);
    return () => {
      unsubPrefs();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const cssW = parent.clientWidth;
      const cssH = parent.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, dprCapForQuality());
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      stRef.current.cssW = cssW;
      stRef.current.cssH = cssH;
      stRef.current.decor.build(cssW, cssH);
    };

    resize();
    window.addEventListener('resize', resize);
    const ro = typeof ResizeObserver !== 'undefined' && canvas.parentElement
      ? new ResizeObserver(() => resize())
      : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

    const ctrOf = (a: Pt, b: Pt, c: Pt, d: Pt): Pt => ({
      x: (a.x + b.x + c.x + d.x) / 4,
      y: (a.y + b.y + c.y + d.y) / 4,
    });

    const movePose = (
      m: MoveAnim,
      t: number
    ): {
      r: number;
      c: number;
      lift: number;
      scale: number;
      rotAngle: number;
      formPhase: number;
      strikePhase: number;
    } => {
      const k = m.piece.kind;
      const dirSign = m.tc >= m.fc ? 1 : -1;

      if (!m.transformCapture) {
        if (k === 'N') {
          // Knight: high curved L-leap with mid-air aerial bank
          const e = Ease.inOutCubic(t);
          const arc = Math.sin(PIF * t);
          const curve = arc * 0.28;
          return {
            r: m.fr + (m.tr - m.fr) * e - curve * 0.35,
            c: m.fc + (m.tc - m.fc) * e + dirSign * curve * 0.35,
            lift: arc * 1.24,
            scale: 1 + 0.18 * arc,
            rotAngle: Math.sin(PIF * t * 2) * 0.22 * dirSign,
            formPhase: 0,
            strikePhase: 0,
          };
        }
        if (k === 'R') {
          // Rook: weighty lifted fortress arc -> crisp impact
          const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          const arc = Math.sin(PIF * t);
          return {
            r: m.fr + (m.tr - m.fr) * e,
            c: m.fc + (m.tc - m.fc) * e,
            lift: arc * 0.36,
            scale: 1 + 0.11 * arc,
            rotAngle: t < 0.88 ? dirSign * 0.07 * arc : 0,
            formPhase: 0,
            strikePhase: 0,
          };
        }
        if (k === 'B') {
          // Bishop: soaring diagonal arc with graceful glide
          const e = Ease.inOutCubic(t);
          const arc = Math.sin(PIF * t);
          return {
            r: m.fr + (m.tr - m.fr) * e,
            c: m.fc + (m.tc - m.fc) * e,
            lift: arc * 0.52,
            scale: 1 + 0.13 * arc,
            rotAngle: Math.sin(t * PIF * 2) * 0.08 * dirSign,
            formPhase: 0,
            strikePhase: 0,
          };
        }
        if (k === 'Q') {
          // Queen: imperial elevated arc
          const e = Ease.inOutCubic(t);
          const arc = Math.sin(PIF * t);
          return {
            r: m.fr + (m.tr - m.fr) * e,
            c: m.fc + (m.tc - m.fc) * e,
            lift: arc * (0.56 + 0.06 * Math.sin(t * PIF * 3)),
            scale: 1 + 0.15 * arc,
            rotAngle: Math.sin(t * PIF * 2) * 0.07 * dirSign,
            formPhase: 0,
            strikePhase: 0,
          };
        }
        if (k === 'K') {
          // King: stately sovereign arc
          const e = Ease.inOutCubic(t);
          const arc = Math.sin(PIF * t);
          return {
            r: m.fr + (m.tr - m.fr) * e,
            c: m.fc + (m.tc - m.fc) * e,
            lift: arc * 0.42,
            scale: 1 + 0.12 * arc,
            rotAngle: dirSign * 0.04 * arc,
            formPhase: 0,
            strikePhase: 0,
          };
        }
        // Pawn: brisk parabolic hop
        const e = Ease.outCubic(t);
        const arc = Math.sin(PIF * t);
        return {
          r: m.fr + (m.tr - m.fr) * e,
          c: m.fc + (m.tc - m.fc) * e,
          lift: arc * 0.38,
          scale: 1 + 0.1 * arc,
          rotAngle: dirSign * 0.1 * arc,
          formPhase: 0,
          strikePhase: 0,
        };
      }

      // Unique per-piece Transformation Execution Choreographies!
      let pathFrac = 1;
      let lift = 0;
      let scale = 1;
      let rotAngle = 0;
      let formPhase = 0;
      let strikePhase = 0;

      if (k === 'P') {
        // PAWN: Cyber-Blade Blink-Dash (charge -> overshoot dash right through target -> snap back!)
        const hold = 0.62;
        if (t < 0.28) {
          const u0 = Ease.outCubic(t / 0.28);
          pathFrac = u0 * hold;
          lift = 0.18 * Math.sin(u0 * PIF * 0.7);
          scale = 1 + 0.08 * u0;
          rotAngle = dirSign * 0.16 * u0;
          formPhase = Ease.clamp01((t - 0.14) / 0.14) * 0.4;
        } else if (t < 0.58) {
          const u1 = (t - 0.28) / 0.3;
          pathFrac = hold;
          lift = 0.18 + 0.24 * Ease.outCubic(u1);
          scale = 1.08 + 0.24 * Ease.outCubic(u1);
          rotAngle = dirSign * (0.22 + 0.06 * Math.sin(u1 * 28));
          formPhase = 0.4 + 0.6 * Ease.outBack(Math.min(1, u1 * 1.2));
          strikePhase = Ease.clamp01((u1 - 0.65) / 0.35) * 0.3;
        } else if (t < 0.72) {
          const u2 = Ease.outCubic((t - 0.58) / 0.14);
          pathFrac = lerp(hold, 1.18, u2);
          lift = lerp(0.42, 0.08, u2);
          scale = 1.32;
          rotAngle = dirSign * 0.34;
          formPhase = 1;
          strikePhase = 0.3 + 0.7 * u2;
        } else {
          const u3 = Ease.outCubic((t - 0.72) / 0.28);
          pathFrac = lerp(1.18, 1.0, u3);
          lift = lerp(0.08, 0, u3);
          scale = lerp(1.32, 1, u3);
          rotAngle = lerp(dirSign * 0.34, 0, u3);
          formPhase = 1 - u3;
          strikePhase = 1 - u3;
        }
      } else if (k === 'N') {
        // KNIGHT: Sky-Lancer Pegasus Meteor Dive (vault high -> soar overhead -> vertical plummet!)
        if (t < 0.34) {
          const u0 = Ease.outCubic(t / 0.34);
          pathFrac = u0 * 0.55;
          lift = 1.48 * u0;
          scale = 1 + 0.28 * u0;
          rotAngle = -dirSign * 0.18 * u0;
          formPhase = Ease.clamp01((t - 0.16) / 0.18) * 0.55;
        } else if (t < 0.64) {
          const u1 = (t - 0.34) / 0.3;
          const e1 = Ease.inOutCubic(u1);
          pathFrac = lerp(0.55, 0.94, e1);
          lift = 1.48 + 0.1 * Math.sin(u1 * PIF);
          scale = 1.28 + 0.12 * e1;
          rotAngle = dirSign * lerp(-0.18, 0.26, e1);
          formPhase = 0.55 + 0.45 * Ease.outBack(Math.min(1, u1 * 1.3));
          strikePhase = Ease.clamp01((u1 - 0.6) / 0.4) * 0.3;
        } else if (t < 0.76) {
          const u2 = Ease.inOutCubic((t - 0.64) / 0.12);
          pathFrac = lerp(0.94, 1.0, u2);
          lift = lerp(1.48, 0, u2);
          scale = lerp(1.4, 1.32, u2);
          rotAngle = dirSign * lerp(0.26, 0.05, u2);
          formPhase = 1;
          strikePhase = 0.3 + 0.7 * u2;
        } else {
          const u3 = Ease.outCubic((t - 0.76) / 0.24);
          pathFrac = 1;
          lift = 0;
          scale = lerp(1.32, 1, u3);
          rotAngle = dirSign * lerp(0.05, 0, u3);
          formPhase = 1 - u3;
          strikePhase = 1 - u3;
        }
      } else if (k === 'B') {
        // BISHOP: Orbital Seraph Laser Judgment (standoff hover -> remote orbital beam -> warp glide!)
        const standoff = 0.48;
        if (t < 0.28) {
          const u0 = Ease.outCubic(t / 0.28);
          pathFrac = u0 * standoff;
          lift = 0.58 * u0;
          scale = 1 + 0.22 * u0;
          rotAngle = Math.sin(u0 * PIF) * 0.12;
          formPhase = Ease.clamp01((t - 0.12) / 0.16) * 0.6;
        } else if (t < 0.68) {
          const u1 = (t - 0.28) / 0.4;
          pathFrac = standoff;
          lift = 0.58 + 0.08 * Math.sin(u1 * PIF * 3);
          scale = 1.22 + 0.14 * Math.sin(u1 * PIF);
          rotAngle = Math.sin(u1 * 18) * 0.05;
          formPhase = 0.6 + 0.4 * Ease.outCubic(Math.min(1, u1 * 1.8));
          strikePhase = Ease.clamp01((u1 - 0.45) / 0.5);
        } else if (t < 0.88) {
          const u2 = Ease.inOutCubic((t - 0.68) / 0.2);
          pathFrac = lerp(standoff, 1.0, u2);
          lift = lerp(0.58, 0.02, u2);
          scale = lerp(1.26, 1.05, u2);
          rotAngle = 0;
          formPhase = 1 - u2 * 0.6;
          strikePhase = 1 - u2;
        } else {
          const u3 = Ease.outCubic((t - 0.88) / 0.12);
          pathFrac = 1;
          lift = lerp(0.02, 0, u3);
          scale = lerp(1.05, 1, u3);
          formPhase = 0.4 * (1 - u3);
          strikePhase = 0;
        }
      } else if (k === 'R') {
        // ROOK: Siege Bastion Titan Hammer Slam (heavy march -> high leap -> earth-shattering slam)
        const hold = 0.66;
        if (t < 0.34) {
          const u0 = Ease.outCubic(t / 0.34);
          pathFrac = u0 * hold;
          lift = 0.14 * u0;
          scale = 1 + 0.18 * u0;
          rotAngle = -dirSign * 0.08 * u0;
          formPhase = Ease.clamp01((t - 0.18) / 0.16) * 0.5;
        } else if (t < 0.64) {
          const u1 = (t - 0.34) / 0.3;
          const e1 = Ease.outCubic(u1);
          pathFrac = hold;
          lift = 0.14 + 0.74 * e1;
          scale = 1.18 + 0.26 * e1;
          rotAngle = -dirSign * 0.14;
          formPhase = 0.5 + 0.5 * Ease.outBack(Math.min(1, u1 * 1.25));
          strikePhase = Ease.clamp01((u1 - 0.6) / 0.4) * 0.25;
        } else if (t < 0.76) {
          const u2 = Ease.inOutCubic((t - 0.64) / 0.12);
          pathFrac = lerp(hold, 1.0, u2);
          lift = lerp(0.88, 0, u2);
          scale = lerp(1.44, 1.34, u2);
          rotAngle = dirSign * lerp(-0.14, 0.12, u2);
          formPhase = 1;
          strikePhase = 0.25 + 0.75 * u2;
        } else {
          const u3 = Ease.outCubic((t - 0.76) / 0.24);
          pathFrac = 1;
          lift = 0;
          scale = lerp(1.34, 1, u3);
          rotAngle = dirSign * lerp(0.12, 0, u3);
          formPhase = 1 - u3;
          strikePhase = 1 - u3;
        }
      } else if (k === 'Q') {
        // QUEEN: Valkyrie Empress Spiral Sweep & Imperial Supernova
        const hold = 0.7;
        if (t < 0.32) {
          const u0 = Ease.outCubic(t / 0.32);
          pathFrac = u0 * hold;
          lift = 0.42 * u0;
          scale = 1 + 0.18 * u0;
          rotAngle = Math.sin(u0 * PIF) * 0.14 * dirSign;
          formPhase = Ease.clamp01((t - 0.14) / 0.18) * 0.45;
        } else if (t < 0.65) {
          const u1 = (t - 0.32) / 0.33;
          const e1 = Ease.outCubic(u1);
          pathFrac = hold;
          lift = 0.42 + 0.38 * e1 + 0.04 * Math.sin(u1 * 18);
          scale = 1.18 + 0.24 * e1;
          rotAngle = Math.sin(u1 * PIF * 2) * 0.08;
          formPhase = 0.45 + 0.55 * Ease.outBack(Math.min(1, u1 * 1.2));
          strikePhase = Ease.clamp01((u1 - 0.65) / 0.35) * 0.3;
        } else if (t < 0.76) {
          const u2 = Ease.inOutCubic((t - 0.65) / 0.11);
          pathFrac = lerp(hold, 1.0, u2);
          lift = lerp(0.8, 0.05, u2);
          scale = lerp(1.42, 1.34, u2);
          rotAngle = 0;
          formPhase = 1;
          strikePhase = 0.3 + 0.7 * u2;
        } else {
          const u3 = Ease.outCubic((t - 0.76) / 0.24);
          pathFrac = 1;
          lift = lerp(0.05, 0, u3);
          scale = lerp(1.34, 1, u3);
          formPhase = 1 - u3;
          strikePhase = 1 - u3;
        }
      } else {
        // KING: Awakened Sovereign Judgment Cleave
        const hold = 0.72;
        if (t < 0.34) {
          const u0 = Ease.outCubic(t / 0.34);
          pathFrac = u0 * hold;
          lift = 0.3 * u0;
          scale = 1 + 0.14 * u0;
          formPhase = Ease.clamp01((t - 0.18) / 0.16) * 0.45;
        } else if (t < 0.66) {
          const u1 = (t - 0.34) / 0.32;
          const e1 = Ease.outCubic(u1);
          pathFrac = hold;
          lift = 0.3 + 0.45 * e1;
          scale = 1.14 + 0.26 * e1;
          formPhase = 0.45 + 0.55 * Ease.outBack(Math.min(1, u1 * 1.2));
          strikePhase = Ease.clamp01((u1 - 0.7) / 0.3) * 0.25;
        } else if (t < 0.78) {
          const u2 = Ease.inOutCubic((t - 0.66) / 0.12);
          pathFrac = lerp(hold, 1.0, u2);
          lift = lerp(0.75, 0.02, u2);
          scale = lerp(1.4, 1.32, u2);
          formPhase = 1;
          strikePhase = 0.25 + 0.75 * u2;
        } else {
          const u3 = Ease.outCubic((t - 0.78) / 0.22);
          pathFrac = 1;
          lift = lerp(0.02, 0, u3);
          scale = lerp(1.32, 1, u3);
          formPhase = 1 - u3;
          strikePhase = 1 - u3;
        }
      }

      return {
        r: m.fr + (m.tr - m.fr) * pathFrac,
        c: m.fc + (m.tc - m.fc) * pathFrac,
        lift,
        scale,
        rotAngle,
        formPhase,
        strikePhase,
      };
    };

    const moveRC = (m: MoveAnim, t: number): [number, number] => {
      const pose = movePose(m, t);
      return [pose.r, pose.c];
    };

    const emitTrail = (m: MoveAnim, t: number) => {
      if (!particlesOn()) return;
      const s = stRef.current;
      const [mr, mc] = moveRC(m, t);
      const p = tileCenter(mr, mc);
      const col = skinFxOn() ? pieceAccent(m.piece.white) : neon();
      const u = s.unitPx;
      for (let k = 0; k < 2; k++) {
        s.particles.emitKind(
          p.x,
          p.y,
          (s.particles.rand() - 0.5) * u * 1.4,
          (s.particles.rand() - 0.5) * u * 1.4,
          0.26 + 0.2 * s.particles.rand(),
          u * (0.03 + 0.035 * s.particles.rand()),
          col,
          'orb'
        );
      }
    };

    const skinMoveStep = (m: MoveAnim, t: number) => {
      if (!particlesOn()) return;
      const s = stRef.current;
      const [mr, mc] = moveRC(m, t);
      const p = tileCenter(mr, mc);
      const u = s.unitPx;
      const pCol = pieceAccent(m.piece.white);

      if (m.piece.kind === 'N') {
        const lift = Math.sin(PIF * t) * 0.95 * u * 0.9;
        for (let k = 0; k < 2; k++) {
          const ang = s.particles.rand() * 2 * PIF;
          const sp = u * (1.5 + 2.6 * s.particles.rand());
          s.particles.emitKind(
            p.x,
            p.y - lift,
            Math.cos(ang) * sp,
            Math.sin(ang) * sp,
            0.24 + 0.24 * s.particles.rand(),
            u * (0.05 + 0.04 * s.particles.rand()),
            s.particles.rand() < 0.35 ? 0xffffffff : pCol,
            k === 0 ? 'spark' : 'shard',
            u * 2.1
          );
        }
      } else if (m.piece.kind === 'Q') {
        const lift = Math.sin(PIF * t) * 0.32 * u * 0.85;
        const ang = t * PIF * 4 + s.particles.rand() * 0.6;
        const orbitR = u * 0.26;
        s.particles.emitKind(
          p.x + Math.cos(ang) * orbitR,
          p.y - lift + Math.sin(ang) * orbitR * 0.5,
          (s.particles.rand() - 0.5) * u * 0.9,
          -u * (0.4 + s.particles.rand() * 0.7),
          0.34 + 0.24 * s.particles.rand(),
          u * (0.045 + 0.03 * s.particles.rand()),
          s.particles.rand() < 0.35 ? 0xffffffff : pCol,
          'diamond'
        );
      } else if (m.piece.kind === 'R') {
        if (s.particles.rand() < 0.75) {
          s.particles.emitKind(
            p.x + (s.particles.rand() - 0.5) * u * 0.34,
            p.y + (s.particles.rand() - 0.5) * u * 0.16,
            (s.particles.rand() - 0.5) * u * 1.4,
            (s.particles.rand() - 0.5) * u * 1.4,
            0.25 + 0.2 * s.particles.rand(),
            u * 0.045,
            s.particles.rand() < 0.3 ? 0xffffffff : pCol,
            s.particles.rand() < 0.5 ? 'square' : 'spark'
          );
        }
      } else if (m.piece.kind === 'B') {
        if (s.particles.rand() < 0.72) {
          s.particles.emitKind(
            p.x + (s.particles.rand() - 0.5) * u * 0.24,
            p.y + (s.particles.rand() - 0.5) * u * 0.24,
            (s.particles.rand() - 0.5) * u * 1.1,
            -u * (0.3 + s.particles.rand() * 0.8),
            0.3 + 0.2 * s.particles.rand(),
            u * 0.042,
            s.particles.rand() < 0.4 ? 0xffffffff : pCol,
            'diamond'
          );
        }
      } else if (m.piece.kind === 'K') {
        if (s.particles.rand() < 0.65) {
          s.particles.emitKind(
            p.x + (s.particles.rand() - 0.5) * u * 0.42,
            p.y - u * 0.15,
            (s.particles.rand() - 0.5) * u * 0.6,
            -u * (0.7 + s.particles.rand() * 0.8),
            0.4 + 0.2 * s.particles.rand(),
            u * 0.045,
            s.particles.rand() < 0.4 ? 0xffffffff : pCol,
            'diamond'
          );
        }
      } else if (m.piece.kind === 'P') {
        if (s.particles.rand() < 0.6) {
          s.particles.emitKind(
            p.x + (s.particles.rand() - 0.5) * u * 0.22,
            p.y,
            (s.particles.rand() - 0.5) * u * 0.9,
            (s.particles.rand() - 0.5) * u * 0.9,
            0.22 + 0.18 * s.particles.rand(),
            u * 0.036,
            pCol,
            'spark'
          );
        }
      }
    };

    const onImpact = (m: MoveAnim, now: number) => {
      const s = stRef.current;
      const ctr = tileCenter(m.tr, m.tc);
      const tl = pieceTilt();
      const cap = m.captured;
      const epCap = m.epVictim;
      const victim = cap ?? epCap?.piece ?? null;
      const victimCtr = epCap ? tileCenter(epCap.r, epCap.c) : ctr;
      const victimR = epCap ? epCap.r : m.tr;
      const victimC = epCap ? epCap.c : m.tc;
      const u = s.unitPx;
      const pCol = skinFxOn() ? pieceAccent(m.piece.white) : neon();
      const fxStyle = m.effectStyleId;

      // Subtle landing shockwave ring on every move
      s.rings.push({
        x: ctr.x,
        y: ctr.y,
        rx: u * 0.42,
        ry: u * 0.42 * tl,
        start: now,
        dur: 460,
        color: pCol,
        grow: 1.7,
      });

      if (fxStyle === 0) {
        s.rings.push({
          x: ctr.x,
          y: ctr.y,
          rx: u * 0.28,
          ry: u * 0.28 * tl,
          start: now + 50,
          dur: 640,
          color: withAlpha(pCol, 200),
          grow: 2.35,
        });

        if (particlesOn()) {
          if (skinFxOn()) {
            if (m.piece.kind === 'R') {
              s.particles.burstKind(ctr.x, ctr.y, 12, u * 1.1, u * 2.9, 0.48, u * 0.055, [pCol, 0xffffffff], 'square', 0);
            } else if (m.piece.kind === 'N') {
              s.particles.burstKind(ctr.x, ctr.y, 14, u * 1.2, u * 3.4, 0.52, u * 0.06, [pCol, 0xffffffff], 'spark', u * 1.1);
            } else if (m.piece.kind === 'B') {
              s.particles.burstKind(ctr.x, ctr.y, 10, u * 0.9, u * 2.6, 0.52, u * 0.055, [pCol, 0xffffffff], 'diamond', 0);
            } else if (m.piece.kind === 'Q') {
              s.particles.burstKind(ctr.x, ctr.y, 14, u * 1.1, u * 3.1, 0.62, u * 0.06, [pCol, 0xffffffff, neon()], 'diamond', -u * 0.3);
            } else if (m.piece.kind === 'K') {
              s.particles.burstKind(ctr.x, ctr.y, 10, u * 0.7, u * 2.2, 0.58, u * 0.052, [pCol, 0xffffffff], 'diamond', -u * 0.5);
            } else {
              s.particles.burstKind(ctr.x, ctr.y, 8, u * 0.8, u * 2.2, 0.42, u * 0.045, [pCol, 0xffffffff], 'spark', 0);
            }
          } else {
            s.particles.burst(ctr.x, ctr.y, 8, u * 0.8, u * 2.2, 0.45, u * 0.05, [neon(), 0xffffffff], 0, false);
          }
        }
      } else {
        s.effectMgr.onImpact(
          fxStyle,
          victim ? victimCtr.x : ctr.x,
          victim ? victimCtr.y : ctr.y,
          now,
          u,
          tl,
          Boolean(victim),
          particlesOn()
        );
      }

      if (propsRef.current.gfxTileRipple ?? true) {
        const landR = victim ? victimR : m.tr;
        const landC = victim ? victimC : m.tc;
        s.tileRipple.onLand(landR, landC, now, victim ? captureColor() : pCol, Boolean(victim));
      }

      s.shakeStart = now;
      s.shakeAmp = u * (m.piece.kind === 'R' || m.piece.kind === 'N' ? 0.085 : 0.05);
      Sfx.playEffect(victim ? 'capture' : 'land', fxStyle);

      if (victim) {
        const capCol = pieceAccent(victim.white);
        const isExec = m.transformCapture;
        const dyingModeMap: Record<PieceKind, DyingFxMode> = {
          P: 'slice',
          N: 'crush',
          B: 'vaporize',
          R: 'shatter',
          Q: 'vaporize',
          K: 'cleave',
        };
        const finisherKindMap: Record<PieceKind, number> = {
          P: 14,
          N: 15,
          B: 16,
          R: 17,
          Q: 18,
          K: 19,
        };
        const stdDyingMap: Record<PieceKind, DyingFxMode> = {
          P: 'slice',
          N: 'crush',
          B: 'slice',
          R: 'shatter',
          Q: 'slice',
          K: 'cleave',
        };
        s.dying.push({
          piece: victim,
          r: victimR,
          c: victimC,
          start: now,
          dur: isExec ? 540 : victim.kind === 'K' ? 450 : 340,
          fxMode: isExec ? dyingModeMap[m.piece.kind] : stdDyingMap[m.piece.kind],
          variant: m.variant,
        });

        // Dramatic light slash across the captured piece (all capture styles)
        s.skinFxList.push({
          kind: 7,
          start: now,
          dur: isExec ? 640 : 540,
          fade: 0,
          fr: victimR,
          fc: victimC,
          tr: victimR,
          tc: victimC,
          color: lerpColor(captureColor(), pCol, 0.35),
          variant: m.variant,
        });

        if (fxStyle === 0 && isExec) {
          s.skinFxList.push({
            kind: finisherKindMap[m.piece.kind],
            start: now,
            dur: 840,
            fade: 0,
            fr: m.fr,
            fc: m.fc,
            tr: victimR,
            tc: victimC,
            color: pCol,
            variant: m.variant,
          });
        }

        // Dramatic particle explosion (shards, sparks, and luminous glints)
        if (particlesOn()) {
          const cols = victim.white
            ? [0xfff5efe2, capCol, captureColor(), 0xffffffff]
            : [0xff525e75, capCol, captureColor(), neon()];
          s.particles.burstKind(
            victimCtr.x,
            victimCtr.y,
            isExec ? 38 : 28,
            u * 1.15,
            u * (isExec ? 5.2 : 4.4),
            isExec ? 0.92 : 0.8,
            u * 0.09,
            cols,
            'shard',
            u * 1.45
          );
          s.particles.burstKind(
            victimCtr.x,
            victimCtr.y,
            isExec ? 22 : 16,
            u * 1.55,
            u * (isExec ? 5.5 : 4.6),
            0.62,
            u * 0.058,
            [captureColor(), pCol, 0xffffffff],
            'spark',
            0
          );
          s.particles.burstKind(
            victimCtr.x,
            victimCtr.y,
            isExec ? 14 : 10,
            u * 1.0,
            u * 3.4,
            0.68,
            u * 0.055,
            [pCol, 0xffffffff, captureColor()],
            'diamond',
            -u * 0.45
          );
        }

        // Capture shockwave rings
        s.rings.push({
          x: victimCtr.x,
          y: victimCtr.y,
          rx: u * 0.4,
          ry: u * 0.4 * tl,
          start: now,
          dur: isExec ? 640 : 520,
          color: captureColor(),
          grow: isExec ? 3.5 : 2.85,
        });

        // Calibrated subtle screen shake
        s.shakeAmp = u * (isExec ? 0.24 : 0.16);
        const fxFlashMap: Record<number, number> = {
          1: 0xff22e8ff,
          2: 0xfffbbf24,
          3: 0xffff5a1f,
          4: 0xffec4899,
        };
        s.flashColor = fxStyle > 0 ? fxFlashMap[fxStyle] ?? captureColor() : isExec ? lerpColor(captureColor(), pCol, 0.35) : captureColor();
        s.flashStart = now;

        if (victim.kind === 'K') {
          s.shakeAmp = u * 0.32;
          if (propsRef.current.gfxTileRipple ?? true) {
            s.tileRipple.onVictoryFinisher(victimR, victimC, now + 220, pCol);
          }
          if (fxStyle === 0) {
            s.rings.push({
              x: victimCtr.x,
              y: victimCtr.y,
              rx: u * 0.6,
              ry: u * 0.6 * tl,
              start: now + 120,
              dur: 900,
              color: captureColor(),
              grow: 3.4,
            });
            s.rings.push({
              x: victimCtr.x,
              y: victimCtr.y,
              rx: u * 0.9,
              ry: u * 0.9 * tl,
              start: now + 260,
              dur: 1000,
              color: 0xffffffff,
              grow: 2.4,
            });
            if (skinFxOn()) {
              s.skinFxList.push({
                kind: 6,
                start: now + 350,
                dur: 1200,
                fade: 0,
                fr: victimR,
                fc: victimC,
                tr: victimR,
                tc: victimC,
                color: pCol,
              });
              s.shockAt = now + 350;
              s.dustAt = now + 1100;
              s.dustSpawned = false;
            }
          } else if (skinFxOn()) {
            s.shockAt = now + 350;
            s.dustAt = now + 1100;
            s.dustSpawned = false;
          }
        }
      }
      if (fxStyle === 0 && skinFxOn() && m.piece.kind === 'Q') queenRings(m.tr, m.tc, now, pCol);
    };

    const autoMove = (now: number) => {
      const s = stRef.current;
      s.selected = null;
      s.autoNoticeStart = now;
      if (s.promoPending !== null) {
        choosePromotion('Q');
        return;
      }
      const moves: [number, number, number, number][] = [];
      for (let r = 0; r <= 7; r++) {
        for (let c = 0; c <= 7; c++) {
          const p = s.board[r][c];
          if (!p || p.white !== s.turnWhite) continue;
          for (let tr = 0; tr <= 7; tr++) {
            for (let tc = 0; tc <= 7; tc++) {
              if (legal(p, r, c, tr, tc)) moves.push([r, c, tr, tc]);
            }
          }
        }
      }
      if (moves.length === 0) {
        s.remainingMs = s.moveLimitMs;
        s.lastTickSec = -1;
        return;
      }
      const m = moves[Math.floor(Math.random() * moves.length)];
      s.autoPlaying = true;
      try {
        performMove(m[0], m[1], m[2], m[3], 'Q');
      } finally {
        s.autoPlaying = false;
      }
    };

    const updateChase = (now: number) => {
      const s = stRef.current;
      if (
        !propsRef.current.glowEnabled ||
        s.gameOver ||
        s.promoPending !== null ||
        s.move !== null ||
        s.spinStart >= 0
      ) {
        s.chaseSideKey = null;
        return;
      }
      const order: [number, number][] = [];
      for (let r = 0; r <= 7; r++) {
        for (let c = 0; c <= 7; c++) {
          const p = s.board[r][c];
          if (p && p.white === s.turnWhite) order.push([r, c]);
        }
      }
      order.sort((a, b) => {
        const ac = s.flipped ? 7 - a[1] : a[1];
        const bc = s.flipped ? 7 - b[1] : b[1];
        if (ac !== bc) return ac - bc;
        const ar = s.flipped ? 7 - a[0] : a[0];
        const br = s.flipped ? 7 - b[0] : b[0];
        return ar - br;
      });

      if (s.chaseSideKey !== s.turnWhite || order.length !== s.chaseCount) {
        s.chaseOrder = order;
        s.chaseSideKey = s.turnWhite;
        s.chaseCount = order.length;
        s.chaseIdx = 0;
        s.chaseDir = 1;
        s.chaseStepStart = now;
        s.chaseStepMs = order.length > 1 ? Math.max(120, Math.floor(1200 / (2 * (order.length - 1)))) : 400;
      } else {
        s.chaseOrder = order;
        if (order.length > 1 && now - s.chaseStepStart >= s.chaseStepMs) {
          s.chaseStepStart += s.chaseStepMs;
          s.chaseIdx += s.chaseDir;
          if (s.chaseIdx >= order.length - 1) {
            s.chaseIdx = order.length - 1;
            s.chaseDir = -1;
          } else if (s.chaseIdx <= 0) {
            s.chaseIdx = 0;
            s.chaseDir = 1;
          }
        }
      }
    };

    const chaseWeightFor = (r: number, c: number, now: number): number => {
      const s = stRef.current;
      if (!propsRef.current.glowEnabled || s.chaseSideKey === null) return 0;
      const idx = s.chaseOrder.findIndex(([rr, cc]) => rr === r && cc === c);
      if (idx < 0) return 0;
      if (idx === s.chaseIdx) return Math.max(0, Math.min(1, 0.85 + 0.15 * Math.sin(now / 90)));
      const prevIdx = s.chaseIdx - s.chaseDir;
      if (idx === prevIdx) {
        const f = Ease.clamp01((now - s.chaseStepStart) / s.chaseStepMs);
        return (1 - f) * 0.55;
      }
      return 0;
    };

    const step = (now: number, dt: number) => {
      const s = stRef.current;
      if (s.themeStart >= 0) {
        const p = (now - s.themeStart) / 500;
        if (p >= 1) {
          s.themeBlend = 1;
          s.themeFromId = s.themeTargetId;
          s.themeStart = -1;
        } else {
          s.themeBlend = Ease.inOutCubic(p);
        }
      }
      if (s.tiltStart >= 0) {
        const p = (now - s.tiltStart) / 700;
        if (p >= 1) {
          s.tiltMix = s.tiltTarget;
          s.tiltStart = -1;
        } else {
          s.tiltMix = lerp(s.tiltFrom, s.tiltTarget, Ease.inOutCubic(p));
        }
      }
      if (s.spinStart >= 0) {
        const p = (now - s.spinStart) / SPIN_MS;
        if (p >= 1) {
          s.flipped = !s.flipped;
          s.spinStart = -1;
          s.spinAngle = 0;
          if (!s.gameOver) propsRef.current.onStatus(turnMsg());
          emitMatchState();
        } else {
          s.spinAngle = PIF * Ease.inOutCubic(p);
        }
      }
      s.spinC = Math.cos(s.spinAngle);
      s.spinS = Math.sin(s.spinAngle);

      const a = basePoint(4, 0);
      const b = basePoint(4, 1);
      s.unitPx = Math.max(8, Math.hypot(b.x - a.x, b.y - a.y));

      const fxStyleKey = `${effectStyleFor(true)}-${effectStyleFor(false)}`;
      if (s.prevEffectStyleKey !== fxStyleKey) {
        s.prevEffectStyleKey = fxStyleKey;
      }

      const selPiece = s.selected ? s.board[s.selected[0]][s.selected[1]] : null;
      const selFxStyle: EffectStyleId = selPiece ? effectStyleFor(selPiece.white) : 0;

      if (
        (s.selected === null && s.selSeen !== null) ||
        (s.selected !== null && (s.selSeen === null || s.selected[0] !== s.selSeen[0] || s.selected[1] !== s.selSeen[1]))
      ) {
        s.selSeen = s.selected ? [s.selected[0], s.selected[1]] : null;
        s.selStart = now;
        if (s.selected && selFxStyle > 0 && skinFxOn()) {
          const selPt = tileCenter(s.selected[0], s.selected[1]);
          s.effectMgr.onPieceSelected(selFxStyle, selPt.x, selPt.y, s.unitPx, pieceTilt(), particlesOn());
        }
      }

      const m = s.move;
      if (m !== null) {
        const mFxStyle = m.effectStyleId;
        const t = (now - m.start) / m.dur;
        if (m.transformCapture && !m.transformSfxPlayed && t >= 0.24) {
          m.transformSfxPlayed = true;
          Sfx.play(SfxId.TRANSFORM);
          if (mFxStyle === 0) {
            const pose = movePose(m, t);
            const ctr = tileCenter(pose.r, pose.c);
            const u = s.unitPx;
            const pCol = pieceAccent(m.piece.white);
            s.rings.push({
              x: ctr.x,
              y: ctr.y,
              rx: u * 0.36,
              ry: u * 0.36 * pieceTilt(),
              start: now,
              dur: 480,
              color: pCol,
              grow: 2.5,
            });
            if (particlesOn()) {
              const pShape = m.piece.kind === 'R' ? 'square' : m.piece.kind === 'P' ? 'spark' : 'diamond';
              s.particles.burstKind(ctr.x, ctr.y - u * 0.3, 20, u * 0.8, u * 3.0, 0.55, u * 0.055, [pCol, 0xffffffff], pShape, -u * 0.6);
            }
          }
        }
        const impactAt = impactFracFor(m.piece.kind, m.transformCapture);
        if (!m.impacted && t >= impactAt) {
          m.impacted = true;
          onImpact(m, now);
        }
        if (t >= 0.04 && t <= 0.96) {
          if (mFxStyle === 0) {
            if (!skinFxOn() || m.piece.kind === 'N') emitTrail(m, t);
            if (skinFxOn()) skinMoveStep(m, t);
            if (m.transformCapture && particlesOn() && t >= 0.32 && t <= 0.75) {
              const pose = movePose(m, t);
              const ctr = tileCenter(pose.r, pose.c);
              const u = s.unitPx;
              const pCol = pieceAccent(m.piece.white);
              const ang = s.particles.rand() * Math.PI * 2;
              const rad = u * (0.45 + s.particles.rand() * 0.35);
              s.particles.emitKind(
                ctr.x + Math.cos(ang) * rad,
                ctr.y - pose.lift * u * 0.7 + Math.sin(ang) * rad * 0.5,
                -Math.cos(ang) * u * 1.4,
                -Math.sin(ang) * u * 1.4 - u * 0.5,
                0.26,
                u * 0.048,
                s.particles.rand() < 0.45 ? 0xffffffff : pCol,
                'spark'
              );
            }
          } else if (skinFxOn()) {
            const pose = movePose(m, t);
            const curPt = tileCenter(pose.r, pose.c);
            s.effectMgr.onMoveStep(mFxStyle, { x: curPt.x, y: curPt.y - pose.lift * s.unitPx * 0.42 }, particlesOn());
          }
        }
        if (t >= 1) {
          s.move = null;
          s.rookMove = null;
          if (m.promo) {
            const pCol = pieceAccent(m.piece.white);
            promoEffect(m.tr, m.tc, now, pCol);
            if (skinFxOn() && s.promoPending === null) {
              s.skinFxList.push({
                kind: 5,
                start: now,
                dur: 1350,
                fade: 0,
                fr: m.tr,
                fc: m.tc,
                tr: m.tr,
                tc: m.tc,
                color: pCol,
              });
            }
          }
        }
      }
      if (s.pop && now - s.pop.start > 700) s.pop = null;

      const pend = s.promoPending;
      if (pend && s.move === null && !s.promoNotified && !s.gameOver) {
        s.promoNotified = true;
        const pc = s.board[pend[0]][pend[1]];
        if (pc) propsRef.current.onPromotionNeeded(pc.white);
      }

      // Per-move timer
      const timerDt = s.lastTimerNow === 0 ? 0 : Math.min(250, Math.max(0, now - s.lastTimerNow));
      s.lastTimerNow = now;
      if (
        s.moveLimitMs > 0 &&
        !s.gameOver &&
        !s.timerPaused &&
        !(propsRef.current.botMode && s.turnWhite !== propsRef.current.playerWhite) &&
        now - s.introStart >= INTRO_MS &&
        s.move === null &&
        s.spinStart < 0
      ) {
        const waitingRemoteTurn =
          Boolean(propsRef.current.remoteMode) && s.turnWhite !== propsRef.current.playerWhite;
        s.remainingMs -= timerDt;
        if (s.remainingMs > 0) {
          const sec = Math.ceil(s.remainingMs / 1000);
          if (!waitingRemoteTurn && s.remainingMs <= 5000 && sec !== s.lastTickSec) {
            s.lastTickSec = sec;
            Sfx.play(SfxId.TICK);
          }
        } else {
          s.remainingMs = 0;
          if (waitingRemoteTurn) {
            if (!s.remoteOverdueSent) {
              s.remoteOverdueSent = true;
              propsRef.current.onRemoteTurnOverdue?.();
            }
          } else {
            autoMove(now);
          }
        }
      }

      // Think time accumulator
      const thinkDt = s.lastThinkNow === 0 ? 0 : Math.min(250, Math.max(0, now - s.lastThinkNow));
      s.lastThinkNow = now;
      if (
        !s.gameOver &&
        !s.timerPaused &&
        s.move === null &&
        s.spinStart < 0 &&
        s.promoPending === null &&
        now - s.introStart >= INTRO_MS &&
        !(propsRef.current.botMode && s.turnWhite !== propsRef.current.playerWhite) &&
        !(propsRef.current.remoteMode && s.turnWhite !== propsRef.current.playerWhite)
      ) {
        s.thinkAcc += thinkDt;
      }

      // Bot turn trigger
      if (
        propsRef.current.botMode &&
        !s.gameOver &&
        !s.botThinking &&
        !s.botReadySent &&
        s.turnWhite !== propsRef.current.playerWhite &&
        s.promoPending === null &&
        s.move === null &&
        s.spinStart < 0 &&
        now - s.introStart >= INTRO_MS
      ) {
        s.botReadySent = true;
        propsRef.current.onBotTurnReady();
      }

      s.dying = s.dying.filter((d) => now - d.start <= d.dur + 20);
      s.rings = s.rings.filter((r) => now - r.start <= r.dur);

      // Ambient board frame energy sparks
      if (
        particlesOn() &&
        skinFxOn() &&
        !s.gameOver &&
        now - s.introStart >= INTRO_MS &&
        s.particles.rand() < 0.14
      ) {
        const edgeSide = s.particles.rand() < 0.5 ? -0.45 : 8.45;
        const along = s.particles.rand() * 8;
        const pt = s.particles.rand() < 0.5 ? vp(edgeSide, along) : vp(along, edgeSide);
        const u = s.unitPx;
        s.particles.emitKind(
          pt.x,
          pt.y,
          (s.particles.rand() - 0.5) * u * 0.3,
          -u * (0.4 + s.particles.rand() * 0.6),
          0.9 + s.particles.rand() * 0.7,
          u * (0.025 + s.particles.rand() * 0.02),
          s.particles.rand() < 0.3 ? 0xffffffff : neon(),
          s.particles.rand() < 0.3 ? 'diamond' : 'orb'
        );
      }

      s.particles.update(dt);
      s.effectMgr.update(
        dt,
        now,
        selFxStyle,
        s.selected ? tileCenter(s.selected[0], s.selected[1]) : null,
        s.unitPx,
        pieceTilt(),
        particlesOn()
      );

      // Skin steps
      for (let i = s.skinFxList.length - 1; i >= 0; i--) {
        const f = s.skinFxList[i];
        const hasFade = f.kind <= 3 || f.kind === 11;
        const end = hasFade ? f.start + f.dur + f.fade : f.start + f.dur;
        if (now > end) {
          s.skinFxList.splice(i, 1);
        } else if (f.kind === 5 && particlesOn() && now - f.start >= 0 && now - f.start <= 720) {
          const c = tileCenter(f.tr, f.tc);
          const u = s.unitPx;
          const fxCol = f.color ?? neon();
          for (let k = 0; k < 2; k++) {
            const col = s.particles.rand() < 0.45 ? fxCol : 0xffffffff;
            s.particles.emitKind(
              c.x + (s.particles.rand() - 0.5) * u * 0.75,
              c.y,
              (s.particles.rand() - 0.5) * u * 0.65,
              -u * (2.2 + 3.2 * s.particles.rand()),
              0.7 + 0.5 * s.particles.rand(),
              u * (0.036 + 0.03 * s.particles.rand()),
              col,
              k === 0 ? 'square' : 'diamond'
            );
          }
        }
      }

      if (s.shockAt >= 0 && now >= s.shockAt) {
        s.shockAt = -1;
        s.shakeStart = now;
        s.shakeAmp = s.unitPx * 0.3;
        s.flashColor = 0xffffffff;
        s.flashStart = now;
      }
      if (s.dustAt >= 0 && !s.dustSpawned && now >= s.dustAt) {
        s.dustSpawned = true;
        if (particlesOn()) {
          const u = s.unitPx;
          const cols = [neon(), 0xffffffff, 0xffb8c2c5, neon()];
          for (let r = 0; r <= 7; r++) {
            for (let c = 0; c <= 7; c++) {
              if (!s.board[r][c]) continue;
              const p = tileCenter(r, c);
              s.particles.burstKind(p.x, p.y - u * 0.15, 8, u * 0.2, u * 1.1, 1.0, u * 0.045, cols, 'diamond', -u * 0.9);
            }
          }
        }
      }

      updateChase(now);

      if (s.pendingResult && now >= s.pendingAt) {
        const pr = s.pendingResult;
        s.pendingResult = null;
        propsRef.current.onGameEnd(pr);
      }
    };

    const waveBoost = (k: number, now: number): number => {
      const s = stRef.current;
      let b = 0;
      const ip = (now - s.introStart) / 1000;
      if (ip < 1.9) b = Math.max(b, 1 - Math.abs(k - (ip * 11 - 1)) / 2.2);
      const sp = ((now % 8000) / 8000) * 22 - 4;
      b = Math.max(b, (1 - Math.abs(k - sp) / 2.0) * 0.55);
      return Ease.clamp01(b);
    };

    const drawBracket = (
      a: Pt,
      b: Pt,
      c: Pt,
      d: Pt,
      ctr: Pt,
      inset: number,
      len: number,
      color: number,
      width: number
    ) => {
      const cs = [lerpPt(a, ctr, inset), lerpPt(b, ctr, inset), lerpPt(c, ctr, inset), lerpPt(d, ctr, inset)];
      ctx.lineCap = 'round';
      for (let pass = 0; pass <= 1; pass++) {
        ctx.lineWidth = pass === 0 ? width * 2.6 : width;
        ctx.strokeStyle = argbToCss(color, pass === 0 ? 70 : 255);
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const p = cs[i];
          const nx = cs[(i + 1) % 4];
          const pv = cs[(i + 3) % 4];
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(lerp(p.x, nx.x, len), lerp(p.y, nx.y, len));
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(lerp(p.x, pv.x, len), lerp(p.y, pv.y, len));
        }
        ctx.stroke();
      }
    };

    const drawTiles = (now: number, time: number, accent: number) => {
      const s = stRef.current;
      const activeTheme = boardThemeOf(s.themeTargetId);
      const pat = activeTheme.pattern;
      const limeC = limeTile();
      const darkC = darkTile();
      const sel = s.selected;
      const hov = s.hoverSq;
      const kingChecked = s.fideRules && !s.gameOver && inCheck(s.turnWhite);
      const coordSize = Math.max(9, s.unitPx * 0.22);

      for (let vr = 0; vr <= 7; vr++) {
        for (let vc = 0; vc <= 7; vc++) {
          const r = s.flipped ? 7 - vr : vr;
          const c = s.flipped ? 7 - vc : vc;
          const a = vp(vr, vc);
          const b = vp(vr, vc + 1);
          const cc = vp(vr + 1, vc + 1);
          const d = vp(vr + 1, vc);

          const traceTile = () => {
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.lineTo(cc.x, cc.y);
            ctx.lineTo(d.x, d.y);
            ctx.closePath();
          };

          const light = (r + c) % 2 === 0;
          traceTile();
          ctx.fillStyle = argbToCss(light ? limeC : darkC);
          ctx.fill();

          // Luxury tile gradient / top specular bevel sheen
          const ml = lerpPt(a, d, 0.5);
          const mr = lerpPt(b, cc, 0.5);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.lineTo(mr.x, mr.y);
          ctx.lineTo(ml.x, ml.y);
          ctx.closePath();
          ctx.fillStyle = `rgba(255,255,255,${((light ? 30 : 14) / 255).toFixed(3)})`;
          ctx.fill();

          // Theme-specific surface texture pattern
          ctx.lineWidth = Math.max(1, s.unitPx * 0.017);
          if (pat === 'wood') {
            for (let i = 0; i < 4; i++) {
              const t0 = 0.14 + 0.22 * i;
              const pl = lerpPt(a, d, t0);
              const pr = lerpPt(b, cc, t0 + (i % 2 === 0 ? 0.06 : -0.05));
              const mid = lerpPt(pl, pr, 0.5);
              ctx.strokeStyle = light ? 'rgba(110,60,22,0.14)' : 'rgba(255,205,130,0.09)';
              ctx.beginPath();
              ctx.moveTo(pl.x, pl.y);
              ctx.quadraticCurveTo(mid.x, mid.y + s.unitPx * 0.05 * (i % 2 === 0 ? 1 : -1), pr.x, pr.y);
              ctx.stroke();
            }
          } else if (pat === 'marble') {
            // Multi-layered Calacatta & Nero Marquina marble veining with subtle 24k gold quartz veins
            const seedA = ((r * 3 + c * 5) % 5) * 0.14 + 0.08;
            const seedB = ((r * 5 + c * 3) % 5) * 0.14 + 0.18;
            const p0 = lerpPt(a, b, seedA);
            const p1 = lerpPt(d, cc, seedB);
            const pm = lerpPt(p0, p1, 0.48);
            const curveSign = (r + c) % 2 === 0 ? 1 : -1;

            ctx.lineCap = 'round';
            ctx.lineWidth = Math.max(1, s.unitPx * 0.022);
            ctx.strokeStyle = light ? 'rgba(92, 84, 72, 0.16)' : 'rgba(218, 226, 240, 0.11)';
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.quadraticCurveTo(
              pm.x + s.unitPx * 0.15 * curveSign,
              pm.y - s.unitPx * 0.09 * curveSign,
              p1.x,
              p1.y
            );
            ctx.stroke();

            // Delicate branching secondary vein + gold mineral fleck
            const q0 = lerpPt(a, d, 0.28 + ((r + c * 2) % 3) * 0.18);
            const q1 = lerpPt(b, cc, 0.68 - ((r * 2 + c) % 3) * 0.15);
            const qm = lerpPt(q0, q1, 0.55);
            ctx.lineWidth = Math.max(0.8, s.unitPx * 0.012);
            ctx.strokeStyle = light ? 'rgba(184, 146, 72, 0.20)' : 'rgba(230, 186, 83, 0.17)';
            ctx.beginPath();
            ctx.moveTo(q0.x, q0.y);
            ctx.quadraticCurveTo(qm.x - s.unitPx * 0.08 * curveSign, qm.y + s.unitPx * 0.06, q1.x, q1.y);
            ctx.stroke();
          } else if (pat === 'magma') {
            const cr0 = lerpPt(a, cc, 0.22);
            const cr1 = lerpPt(b, d, 0.45);
            const cr2 = lerpPt(a, cc, 0.8);
            ctx.strokeStyle = light ? 'rgba(255,140,60,0.34)' : 'rgba(255,94,43,0.42)';
            ctx.lineWidth = Math.max(1, s.unitPx * 0.022);
            ctx.beginPath();
            ctx.moveTo(cr0.x, cr0.y);
            ctx.lineTo(cr1.x, cr1.y);
            ctx.lineTo(cr2.x, cr2.y);
            ctx.stroke();
          } else if (pat === 'jade' || pat === 'pharaoh') {
            const ia = lerpPt(a, cc, 0.14);
            const ib = lerpPt(b, d, 0.14);
            const ic = lerpPt(cc, a, 0.14);
            const id = lerpPt(d, b, 0.14);
            ctx.strokeStyle = pat === 'pharaoh'
              ? light ? 'rgba(90,62,10,0.24)' : 'rgba(250,204,21,0.28)'
              : light ? 'rgba(13,59,46,0.22)' : 'rgba(16,232,158,0.22)';
            ctx.beginPath();
            ctx.moveTo(ia.x, ia.y);
            ctx.lineTo(ib.x, ib.y);
            ctx.lineTo(ic.x, ic.y);
            ctx.lineTo(id.x, id.y);
            ctx.closePath();
            ctx.stroke();
          } else if (pat === 'sakura') {
            if ((r + c) % 2 === 1 || (r * 3 + c) % 5 === 0) {
              const ctr = ctrOf(a, b, cc, d);
              ctx.fillStyle = light ? 'rgba(244,114,182,0.16)' : 'rgba(244,114,182,0.12)';
              for (let p = 0; p < 5; p++) {
                const ang = (p * Math.PI * 2) / 5 + (r + c) * 0.4;
                ctx.beginPath();
                ctx.ellipse(
                  ctr.x + Math.cos(ang) * s.unitPx * 0.11,
                  ctr.y + Math.sin(ang) * s.unitPx * 0.08,
                  s.unitPx * 0.07,
                  s.unitPx * 0.04,
                  ang,
                  0,
                  Math.PI * 2
                );
                ctx.fill();
              }
            }
          } else if (pat === 'frost') {
            const ctr = ctrOf(a, b, cc, d);
            ctx.strokeStyle = light ? 'rgba(255,255,255,0.45)' : 'rgba(34,211,238,0.22)';
            ctx.beginPath();
            ctx.moveTo(lerpPt(a, ctr, 0.3).x, lerpPt(a, ctr, 0.3).y);
            ctx.lineTo(lerpPt(cc, ctr, 0.3).x, lerpPt(cc, ctr, 0.3).y);
            ctx.moveTo(lerpPt(b, ctr, 0.3).x, lerpPt(b, ctr, 0.3).y);
            ctx.lineTo(lerpPt(d, ctr, 0.3).x, lerpPt(d, ctr, 0.3).y);
            ctx.stroke();
          } else if (pat === 'synth') {
            ctx.strokeStyle = light ? 'rgba(255,255,255,0.16)' : 'rgba(232,121,249,0.22)';
            for (let g = 1; g <= 2; g++) {
              const f = g / 3;
              const h0 = lerpPt(a, d, f);
              const h1 = lerpPt(b, cc, f);
              const v0 = lerpPt(a, b, f);
              const v1 = lerpPt(d, cc, f);
              ctx.beginPath();
              ctx.moveTo(h0.x, h0.y);
              ctx.lineTo(h1.x, h1.y);
              ctx.moveTo(v0.x, v0.y);
              ctx.lineTo(v1.x, v1.y);
              ctx.stroke();
            }
          } else {
            for (let i = 0; i <= 3; i++) {
              const t0 = 0.12 + 0.22 * i;
              const pl = lerpPt(a, d, t0);
              const pr = lerpPt(b, cc, Math.min(0.96, t0 + 0.12));
              ctx.strokeStyle = light
                ? i % 2 === 0
                  ? 'rgba(255,255,255,0.133)'
                  : 'rgba(0,0,0,0.08)'
                : 'rgba(255,255,255,0.063)';
              ctx.beginPath();
              ctx.moveTo(pl.x, pl.y);
              ctx.lineTo(pr.x, pr.y);
              ctx.stroke();
            }
          }

          // Luxury chamfered tile bevel seam
          traceTile();
          ctx.lineWidth = Math.max(1, s.unitPx * 0.02);
          ctx.strokeStyle = light ? 'rgba(0,0,0,0.24)' : argbToCss(accent, 44);
          ctx.stroke();

          // Upper specular bevel catchlight
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.lineWidth = Math.max(0.8, s.unitPx * 0.012);
          ctx.strokeStyle = light ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.08)';
          ctx.stroke();

          // Glowing animated last move highlight
          const lf = s.lastFrom;
          const lt = s.lastTo;
          if ((lf && lf[0] === r && lf[1] === c) || (lt && lt[0] === r && lt[1] === c)) {
            const lmPulse = 0.5 + 0.5 * Math.sin(time * 3.4);
            traceTile();
            ctx.fillStyle = argbToCss(accent, (light ? 42 : 58) + 22 * lmPulse);
            ctx.fill();
            ctx.lineWidth = Math.max(1.2, s.unitPx * 0.032);
            ctx.strokeStyle = argbToCss(lerpColor(accent, 0xffffffff, 0.35), 145 + 65 * lmPulse);
            ctx.stroke();
          }

          // Light wave
          const boost = waveBoost(vr + vc, now);
          if (boost > 0.02) {
            traceTile();
            ctx.fillStyle = light
              ? `rgba(255,255,255,${((boost * 85) / 255).toFixed(3)})`
              : argbToCss(accent, boost * 110);
            ctx.fill();
          }

          // Check highlight on checked king square
          const tilePiece = s.board[r][c];
          if (kingChecked && tilePiece && tilePiece.kind === 'K' && tilePiece.white === s.turnWhite) {
            const ctr = ctrOf(a, b, cc, d);
            const checkPulse = 0.55 + 0.45 * Math.sin(time * 7.5);
            traceTile();
            ctx.fillStyle = `rgba(235, 30, 58, ${(0.3 + 0.25 * checkPulse).toFixed(3)})`;
            ctx.fill();
            ctx.lineWidth = Math.max(1.5, s.unitPx * 0.045);
            ctx.strokeStyle = `rgba(255, 86, 104, ${(0.72 + 0.28 * checkPulse).toFixed(3)})`;
            ctx.stroke();
            drawBracket(a, b, cc, d, ctr, 0.07, 0.36, 0xffff455a, s.unitPx * 0.068);
          }

          // Hover glow highlight
          if (hov && hov[0] === r && hov[1] === c && !(sel && sel[0] === r && sel[1] === c)) {
            traceTile();
            ctx.fillStyle = argbToCss(accent, 36);
            ctx.fill();
            ctx.lineWidth = Math.max(1, s.unitPx * 0.025);
            ctx.strokeStyle = argbToCss(accent, 130);
            ctx.stroke();
          }

          // Luminous animated selected tile
          if (sel && sel[0] === r && sel[1] === c) {
            const selPulse = 0.5 + 0.5 * Math.sin(time * 5.2);
            traceTile();
            ctx.fillStyle = argbToCss(accent, 68 + 34 * selPulse);
            ctx.fill();
            ctx.lineWidth = Math.max(1.5, s.unitPx * 0.044);
            ctx.strokeStyle = argbToCss(lerpColor(accent, 0xffffffff, 0.45), 185 + 65 * selPulse);
            ctx.stroke();
            drawBracket(a, b, cc, d, ctrOf(a, b, cc, d), 0.09, 0.34, 0xffffffff, s.unitPx * 0.055);
          }

          // Algebraic coordinates on outer edges (hidden during 180° spin)
          if (s.spinStart < 0) {
            ctx.font = `700 ${coordSize}px "JetBrains Mono", monospace`;
            const labelColor = light
              ? activeTheme.lightCoordDarkInk
                ? 'rgba(18, 16, 14, 0.72)'
                : 'rgba(255, 240, 225, 0.85)'
              : argbToCss(lerpColor(accent, 0xffffffff, 0.45), 195);
            if (vc === 0) {
              const pRank = lerpPt(a, cc, 0.14);
              ctx.textAlign = 'left';
              ctx.textBaseline = 'top';
              ctx.fillStyle = labelColor;
              ctx.fillText(String(8 - r), pRank.x, pRank.y);
            }
            if (vr === 7) {
              const pFile = lerpPt(cc, a, 0.12);
              ctx.textAlign = 'right';
              ctx.textBaseline = 'bottom';
              ctx.fillStyle = labelColor;
              ctx.fillText(FILES[c], pFile.x, pFile.y);
            }
          }
        }
      }

      // Subtle polished marble surface reflection & animated overhead gallery spotlight sweep across the 8x8 grid
      const qTL = vp(0, 0);
      const qTR = vp(0, 8);
      const qBR = vp(8, 8);
      const qBL = vp(8, 0);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(qTL.x, qTL.y);
      ctx.lineTo(qTR.x, qTR.y);
      ctx.lineTo(qBR.x, qBR.y);
      ctx.lineTo(qBL.x, qBL.y);
      ctx.closePath();
      ctx.clip();

      const gloss = ctx.createLinearGradient(qTL.x, qTL.y, qBR.x, qBR.y);
      const sheenShift = 0.03 * Math.sin(time * 0.45);
      gloss.addColorStop(0, 'rgba(255, 248, 232, 0.13)');
      gloss.addColorStop(0.28 + sheenShift, 'rgba(255, 255, 255, 0.045)');
      gloss.addColorStop(0.46 + sheenShift, 'rgba(255, 255, 255, 0)');
      gloss.addColorStop(0.68, 'rgba(255, 255, 255, 0.03)');
      gloss.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
      ctx.fillStyle = gloss;
      ctx.fillRect(Math.min(qTL.x, qBL.x) - 4, qTL.y - 4, Math.max(qTR.x, qBR.x) - Math.min(qTL.x, qBL.x) + 8, qBR.y - qTL.y + 8);

      // Subtle inner gold perimeter hairline reflection
      ctx.strokeStyle = argbToCss(lerpColor(0xffe6ba53, accent, 0.4), 95);
      ctx.lineWidth = Math.max(1, s.unitPx * 0.025);
      ctx.stroke();
      ctx.restore();
    };

    const drawHints = (time: number, accent: number) => {
      const s = stRef.current;
      const sel = s.selected;
      if (!sel) return;
      const piece = s.board[sel[0]][sel[1]];
      if (!piece) return;
      const capCol = captureColor();
      const pulse = 0.5 + 0.5 * Math.sin(time * 4.8);
      const brightAcc = lerpColor(accent, 0xffffffff, 0.55);

      for (let r = 0; r <= 7; r++) {
        for (let c = 0; c <= 7; c++) {
          if (r === sel[0] && c === sel[1]) continue;
          const target = s.board[r][c];
          if (target && target.white === piece.white) continue;
          if (!legal(piece, sel[0], sel[1], r, c)) continue;

          const vr = s.flipped ? 7 - r : r;
          const vc = s.flipped ? 7 - c : c;
          const a = vp(vr, vc);
          const b = vp(vr, vc + 1);
          const cc = vp(vr + 1, vc + 1);
          const d = vp(vr + 1, vc);
          const ctr = ctrOf(a, b, cc, d);
          const hw = Math.hypot(b.x - a.x, b.y - a.y) / 2;
          const hh = Math.hypot(d.x - a.x, d.y - a.y) / 2;

          if (!target) {
            // Luminous animated crystal beacon + subtle rotating halo ring
            const rx = hw * 0.23 * (1 + 0.16 * pulse);
            const ry = hh * 0.23 * (1 + 0.16 * pulse);

            const glowG = ctx.createRadialGradient(ctr.x, ctr.y, 0, ctr.x, ctr.y, Math.max(rx, ry) * 2.4);
            glowG.addColorStop(0, argbToCss(accent, 115 + 45 * pulse));
            glowG.addColorStop(0.55, argbToCss(accent, 45));
            glowG.addColorStop(1, argbToCss(accent, 0));
            ctx.fillStyle = glowG;
            ctx.beginPath();
            ctx.ellipse(ctr.x, ctr.y, rx * 2.4, ry * 2.4, 0, 0, Math.PI * 2);
            ctx.fill();

            // Thin pulsing outer ring
            const rot = time * 1.6 + (r + c) * 0.35;
            ctx.strokeStyle = argbToCss(brightAcc, 155 + 65 * pulse);
            ctx.lineWidth = Math.max(1, s.unitPx * 0.022);
            ctx.beginPath();
            ctx.ellipse(ctr.x, ctr.y, rx * 1.45, ry * 1.45, 0, rot, rot + Math.PI * 1.35);
            ctx.stroke();

            // Faceted jewel diamond center
            ctx.fillStyle = argbToCss(accent, 240);
            ctx.beginPath();
            ctx.moveTo(ctr.x, ctr.y - ry * 1.05);
            ctx.lineTo(ctr.x + rx * 1.05, ctr.y);
            ctx.lineTo(ctr.x, ctr.y + ry * 1.05);
            ctx.lineTo(ctr.x - rx * 1.05, ctr.y);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
            ctx.beginPath();
            ctx.ellipse(ctr.x, ctr.y, rx * 0.36, ry * 0.36, 0, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Glowing animated crimson capture square highlight
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.lineTo(cc.x, cc.y);
            ctx.lineTo(d.x, d.y);
            ctx.closePath();
            ctx.fillStyle = argbToCss(capCol, 48 + 42 * pulse);
            ctx.fill();
            ctx.lineWidth = Math.max(1.4, s.unitPx * 0.036);
            ctx.strokeStyle = argbToCss(capCol, 175 + 65 * pulse);
            ctx.stroke();
            drawBracket(a, b, cc, d, ctr, 0.05 + 0.04 * pulse, 0.32, 0xffffffff, s.unitPx * 0.045);
          }

          // Hovered legal destination lock-on reticle
          if (s.hoverSq && s.hoverSq[0] === r && s.hoverSq[1] === c) {
            const lockCol = target ? capCol : accent;
            const rot = time * 2.4;
            const radX = hw * 0.74;
            const radY = hh * 0.74;
            ctx.save();
            ctx.strokeStyle = argbToCss(lockCol, 235);
            ctx.lineWidth = s.unitPx * 0.042;
            ctx.beginPath();
            ctx.ellipse(ctr.x, ctr.y, radX, radY, 0, rot, rot + Math.PI * 0.68);
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(ctr.x, ctr.y, radX, radY, 0, rot + Math.PI, rot + Math.PI * 1.68);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    };

    const cellCtr = (r: number, c: number): Pt => {
      const s = stRef.current;
      const vr = s.flipped ? 7 - r : r;
      const vc = s.flipped ? 7 - c : c;
      return ctrOf(vp(vr, vc), vp(vr, vc + 1), vp(vr + 1, vc + 1), vp(vr + 1, vc));
    };

    const drawGuide = (time: number, accent: number) => {
      const s = stRef.current;
      const sel = s.selected;
      if (!sel) return;
      const piece = s.board[sel[0]][sel[1]];
      if (!piece) return;
      const capCol = captureColor();
      const ends = new Map<number, [number, number, number]>();

      for (let r = 0; r <= 7; r++) {
        for (let c = 0; c <= 7; c++) {
          if (r === sel[0] && c === sel[1]) continue;
          const target = s.board[r][c];
          if (target && target.white === piece.white) continue;
          if (!legal(piece, sel[0], sel[1], r, c)) continue;
          const dr = r - sel[0];
          const dc = c - sel[1];
          const key = piece.kind === 'N' ? r * 8 + c : (Math.sign(dr) + 1) * 3 + (Math.sign(dc) + 1);
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          const cur = ends.get(key);
          if (!cur || dist > cur[2]) ends.set(key, [r, c, dist]);
        }
      }
      if (ends.size === 0) return;

      const from = cellCtr(sel[0], sel[1]);
      const pulse = 0.5 + 0.5 * Math.sin(time * 4);
      const u = s.unitPx;

      for (const e of ends.values()) {
        const to = cellCtr(e[0], e[1]);
        const color = s.board[e[0]][e[1]] ? capCol : accent;
        let prev = from;
        const trace = () => {
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          if (piece.kind === 'N') {
            const dr = e[0] - sel[0];
            const dc = e[1] - sel[1];
            const corner = cellCtr(
              Math.abs(dr) === 2 ? e[0] : sel[0],
              Math.abs(dc) === 2 ? e[1] : sel[1]
            );
            ctx.lineTo(corner.x, corner.y);
            prev = corner;
          }
          ctx.lineTo(to.x, to.y);
        };

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        trace();
        ctx.lineWidth = u * 0.2;
        ctx.strokeStyle = argbToCss(color, 28 + 22 * pulse);
        ctx.setLineDash([]);
        ctx.stroke();

        trace();
        ctx.lineWidth = u * 0.07;
        ctx.setLineDash([u * 0.3, u * 0.18]);
        ctx.lineDashOffset = -time * u * 0.9;
        ctx.strokeStyle = argbToCss(color, 230);
        ctx.stroke();
        ctx.setLineDash([]);

        let ux = to.x - prev.x;
        let uy = to.y - prev.y;
        const len = Math.hypot(ux, uy);
        if (len > 1) {
          ux /= len;
          uy /= len;
          const sz = u * (0.26 + 0.04 * pulse);
          const bx = to.x - ux * sz;
          const by = to.y - uy * sz;
          const px = -uy * sz * 0.62;
          const py = ux * sz * 0.62;
          ctx.fillStyle = argbToCss(color, 245);
          ctx.beginPath();
          ctx.moveTo(to.x, to.y);
          ctx.lineTo(bx + px, by + py);
          ctx.lineTo(bx - px, by - py);
          ctx.closePath();
          ctx.fill();
        }
      }
    };

    const drawRings = (now: number) => {
      const s = stRef.current;
      for (const g of s.rings) {
        const p = (now - g.start) / g.dur;
        if (p < 0 || p >= 1) continue;
        const e = Ease.outCubic(p);
        const k = 0.35 + g.grow * e;
        ctx.lineWidth = s.unitPx * 0.09 * (1 - p) + 1;
        ctx.strokeStyle = argbToCss(g.color, (1 - p) * 70);
        ctx.beginPath();
        ctx.ellipse(g.x, g.y, g.rx * k, g.ry * k, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.lineWidth = s.unitPx * 0.035 * (1 - p) + 1;
        ctx.strokeStyle = argbToCss(g.color, (1 - p) * 235);
        ctx.beginPath();
        ctx.ellipse(g.x, g.y, g.rx * k, g.ry * k, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    const drawCheckThreats = (time: number) => {
      const s = stRef.current;
      if (!s.fideRules || s.gameOver || s.move !== null) return;
      let kr = -1;
      let kc = -1;
      for (let r = 0; r <= 7; r++) {
        for (let c = 0; c <= 7; c++) {
          const p = s.board[r][c];
          if (p && p.kind === 'K' && p.white === s.turnWhite) {
            kr = r;
            kc = c;
            break;
          }
        }
        if (kr >= 0) break;
      }
      if (kr < 0 || !isAttacked(kr, kc, !s.turnWhite)) return;

      const kingCtr = tileCenter(kr, kc);
      const u = s.unitPx;
      const tl = pieceTilt();
      const threatCol = 0xffff3b4e;
      const pulse = 0.55 + 0.45 * Math.sin(time * 7);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Vertical glowing crimson celestial warning light beam descending onto checked King
      const beamH = u * 4.4;
      const beamW = u * (0.76 + 0.14 * pulse);
      const colGrad = ctx.createLinearGradient(0, kingCtr.y + u * 0.16, 0, kingCtr.y - beamH);
      colGrad.addColorStop(0, `rgba(255, 55, 76, ${(0.42 * pulse).toFixed(3)})`);
      colGrad.addColorStop(0.35, `rgba(244, 63, 94, ${(0.24 * pulse).toFixed(3)})`);
      colGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = colGrad;
      ctx.beginPath();
      ctx.moveTo(kingCtr.x - beamW * 0.56, kingCtr.y + u * 0.14);
      ctx.lineTo(kingCtr.x + beamW * 0.56, kingCtr.y + u * 0.14);
      ctx.lineTo(kingCtr.x + beamW * 0.34, kingCtr.y - beamH);
      ctx.lineTo(kingCtr.x - beamW * 0.34, kingCtr.y - beamH);
      ctx.closePath();
      ctx.fill();

      // Inner bright core warning beam
      const coreW = u * 0.18;
      const coreGrad = ctx.createLinearGradient(0, kingCtr.y + u * 0.12, 0, kingCtr.y - beamH * 0.78);
      coreGrad.addColorStop(0, `rgba(255, 220, 225, ${(0.48 * pulse).toFixed(3)})`);
      coreGrad.addColorStop(0.5, `rgba(255, 90, 110, ${(0.22 * pulse).toFixed(3)})`);
      coreGrad.addColorStop(1, 'rgba(255, 90, 110, 0)');
      ctx.fillStyle = coreGrad;
      ctx.fillRect(kingCtr.x - coreW, kingCtr.y - beamH * 0.78, coreW * 2, beamH * 0.78 + u * 0.12);

      // Rotating danger reticle around checked king
      const rot = time * 1.9;
      ctx.strokeStyle = argbToCss(threatCol, 225 * pulse);
      ctx.lineWidth = u * 0.055;
      for (let i = 0; i < 3; i++) {
        const a0 = rot + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.ellipse(kingCtr.x, kingCtr.y, u * 0.48, u * 0.48 * tl, 0, a0, a0 + 0.95);
        ctx.stroke();
      }

      // Draw pulsing threat beams from attacking piece(s) to checked king
      for (let r = 0; r <= 7; r++) {
        for (let c = 0; c <= 7; c++) {
          const p = s.board[r][c];
          if (!p || p.white === s.turnWhite || p.kind === 'K') continue;
          if (!pseudoLegal(p, r, c, kr, kc)) continue;
          const from = tileCenter(r, c);
          ctx.lineCap = 'round';
          ctx.strokeStyle = argbToCss(threatCol, 75 * pulse);
          ctx.lineWidth = u * 0.16;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(kingCtr.x, kingCtr.y);
          ctx.stroke();

          ctx.strokeStyle = argbToCss(0xffffffff, 215 * pulse);
          ctx.lineWidth = u * 0.04;
          ctx.setLineDash([u * 0.22, u * 0.14]);
          ctx.lineDashOffset = -time * u * 1.8;
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(kingCtr.x, kingCtr.y);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
      ctx.restore();
    };

    const drawSkinFx = (now: number) => {
      const s = stRef.current;
      if (s.skinFxList.length === 0) return;
      const u = s.unitPx;
      const tl = pieceTilt();

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (const f of s.skinFxList) {
        const age = now - f.start;
        if (age < 0) continue;
        const col = f.color ?? neon();
        const coreCol = lerpColor(col, 0xffffffff, 0.72);

        if (f.kind <= 3 || f.kind === 11) {
          const t = Ease.clamp01(age / f.dur);
          const e = Ease.inOutCubic(t);
          const post = age > f.dur ? (age - f.dur) / f.fade : 0;
          if (post >= 1) continue;
          const k = 1 - post;
          const dist = Math.max(1, Math.max(Math.abs(f.tr - f.fr), Math.abs(f.tc - f.fc)));
          const hr = f.fr + (f.tr - f.fr) * e;
          const hc = f.fc + (f.tc - f.fc) * e;

          if (f.kind === 0) {
            // Pawn: triple slipstream ribbons + white hot center line
            const dr = (f.tr - f.fr) / dist;
            const dc = (f.tc - f.fc) / dist;
            const back = Math.min(e * dist, 1.05);
            ctx.lineCap = 'round';
            for (let i = -1; i <= 1; i++) {
              const o = i * 0.22;
              const head = tileCenter(hr - dc * o, hc + dr * o);
              const tail = tileCenter(hr - dr * back - dc * o, hc - dc * back + dr * o);
              ctx.lineWidth = u * (i === 0 ? 0.095 : 0.06);
              ctx.strokeStyle = argbToCss(col, k * 75);
              ctx.beginPath();
              ctx.moveTo(tail.x, tail.y);
              ctx.lineTo(head.x, head.y);
              ctx.stroke();

              ctx.lineWidth = u * 0.025 + 1;
              ctx.strokeStyle = argbToCss(i === 0 ? 0xffffffff : col, k * 235);
              ctx.beginPath();
              ctx.moveTo(tail.x, tail.y);
              ctx.lineTo(head.x, head.y);
              ctx.stroke();
            }
          } else if (f.kind === 1) {
            // Rook: glowing fortress circuit tiles + cross-braced inner grid
            const sr = Math.sign(f.tr - f.fr);
            const sc = Math.sign(f.tc - f.fc);
            for (let i = 0; i <= dist; i++) {
              if (e * dist < i - 0.35) break;
              const lr = f.fr + sr * i;
              const lc = f.fc + sc * i;
              const vr = s.flipped ? 7 - lr : lr;
              const vc = s.flipped ? 7 - lc : lc;
              const a = vp(vr, vc);
              const b = vp(vr, vc + 1);
              const cc = vp(vr + 1, vc + 1);
              const d = vp(vr + 1, vc);
              const ctr = ctrOf(a, b, cc, d);
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.lineTo(cc.x, cc.y);
              ctx.lineTo(d.x, d.y);
              ctx.closePath();
              ctx.fillStyle = argbToCss(col, k * 85);
              ctx.fill();
              ctx.lineJoin = 'round';
              ctx.lineWidth = u * 0.055;
              ctx.strokeStyle = argbToCss(col, k * 225);
              ctx.stroke();
              drawBracket(a, b, cc, d, ctr, 0.16, 0.28, coreCol, u * 0.025 * k);
            }
          } else if (f.kind === 2) {
            // Knight: L-shaped plasma vector + curved aerial trajectory arc
            const vert = Math.abs(f.tr - f.fr) === 2;
            const a = tileCenter(f.fr, f.fc);
            const b = tileCenter(vert ? f.tr : f.fr, vert ? f.fc : f.tc);
            const c = tileCenter(f.tr, f.tc);
            const mid = lerpPt(a, c, 0.5);
            const ctrl = { x: lerp(mid.x, b.x, 0.35), y: Math.min(a.y, c.y) - u * 1.15 };

            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.lineTo(c.x, c.y);
            ctx.lineWidth = u * 0.09;
            ctx.strokeStyle = argbToCss(col, k * 55);
            ctx.stroke();

            ctx.setLineDash([14, 9]);
            ctx.lineWidth = u * 0.03 + 1;
            ctx.strokeStyle = argbToCss(col, k * 170);
            ctx.stroke();
            ctx.setLineDash([]);

            // Aerial leap arc
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.quadraticCurveTo(ctrl.x, ctrl.y, c.x, c.y);
            ctx.lineWidth = u * 0.14;
            ctx.strokeStyle = argbToCss(col, k * 45);
            ctx.stroke();
            ctx.lineWidth = u * 0.032;
            ctx.strokeStyle = argbToCss(0xffffffff, k * 200);
            ctx.stroke();
          } else if (f.kind === 3) {
            // Bishop: multi-layered diagonal prism laser beam
            const a = tileCenter(f.fr, f.fc);
            const b = tileCenter(hr, hc);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.lineWidth = u * 0.34;
            ctx.strokeStyle = argbToCss(col, k * 48);
            ctx.stroke();
            ctx.lineWidth = u * 0.14;
            ctx.strokeStyle = argbToCss(col, k * 125);
            ctx.stroke();
            ctx.lineWidth = u * 0.04 + 1;
            ctx.strokeStyle = argbToCss(0xffffffff, k * 245);
            ctx.stroke();
          } else if (f.kind === 11) {
            // Castling: twin synchronized warp-rail electric arc across back rank
            const a = tileCenter(f.fr, f.fc);
            const b = tileCenter(f.tr, f.tc);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.lineWidth = u * 0.24;
            ctx.strokeStyle = argbToCss(col, k * 70);
            ctx.stroke();
            ctx.lineWidth = u * 0.055;
            ctx.strokeStyle = argbToCss(0xffffffff, k * 235);
            ctx.stroke();

            // Zig-zag electric bolt along castling rail
            ctx.beginPath();
            const segs = 6;
            for (let i = 0; i <= segs; i++) {
              const frac = i / segs;
              const p = lerpPt(a, b, frac);
              const jitter = i === 0 || i === segs ? 0 : Math.sin(now * 0.05 + i * 2.1) * u * 0.14;
              if (i === 0) ctx.moveTo(p.x, p.y);
              else ctx.lineTo(p.x, p.y + jitter);
            }
            ctx.lineWidth = u * 0.03;
            ctx.strokeStyle = argbToCss(coreCol, k * 240);
            ctx.stroke();
          }
        } else {
          const p = age / f.dur;
          if (p >= 1) continue;
          const c = tileCenter(f.tr, f.tc);

          if (f.kind === 4) {
            // Bishop: rotating 8-point celestial prism starburst
            const sz = u * (0.25 + 0.65 * Ease.outCubic(p));
            const a = (1 - p) * 255;
            const rot = p * 0.9;
            ctx.save();
            ctx.translate(c.x, c.y);
            ctx.rotate(rot);
            ctx.lineCap = 'round';
            for (let pass = 0; pass < 2; pass++) {
              ctx.lineWidth = pass === 0 ? u * 0.11 : u * 0.032 + 1;
              ctx.strokeStyle = pass === 0 ? argbToCss(col, a * 0.45) : argbToCss(0xffffffff, a);
              ctx.beginPath();
              for (let i = 0; i < 4; i++) {
                const ang = (i * Math.PI) / 4;
                const len = i % 2 === 0 ? sz : sz * 0.72;
                ctx.moveTo(Math.cos(ang) * -len, Math.sin(ang) * -len);
                ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
              }
              ctx.stroke();
            }
            ctx.restore();
          } else if (f.kind === 5) {
            // Promotion: Ascension Pillar + triple skyward rings
            const rise = Ease.outCubic(Math.min(1, p / 0.22));
            const k = 1 - Ease.clamp01((p - 0.5) / 0.5);
            const bh = u * 4.2 * rise;
            const bw = u * 0.56 * (1 - 0.35 * p);
            const g1 = ctx.createLinearGradient(0, c.y, 0, c.y - bh);
            g1.addColorStop(0, argbToCss(col, k * 210));
            g1.addColorStop(1, argbToCss(col, 0));
            ctx.fillStyle = g1;
            ctx.fillRect(c.x - bw, c.y - bh, bw * 2, bh);

            const g2 = ctx.createLinearGradient(0, c.y, 0, c.y - bh);
            g2.addColorStop(0, argbToCss(0xffffffff, k * 240));
            g2.addColorStop(1, argbToCss(0xffffffff, 0));
            ctx.fillStyle = g2;
            ctx.fillRect(c.x - bw * 0.36, c.y - bh, bw * 0.72, bh);

            for (let i = 0; i < 3; i++) {
              const rr = u * (0.45 + 0.42 * i) * (0.5 + 0.75 * Ease.outCubic(p));
              ctx.lineWidth = u * 0.04 + 1;
              ctx.strokeStyle = argbToCss(i === 0 ? 0xffffffff : col, k * 230);
              ctx.beginPath();
              ctx.ellipse(c.x, c.y, rr, rr * tl, 0, 0, Math.PI * 2);
              ctx.stroke();
            }
          } else if (f.kind === 6) {
            // King Capture / Checkmate: Sovereign Shockwave + radial lightning fractures
            const e = Ease.outCubic(p);
            const k = 1 - p;
            for (let i = 0; i < 3; i++) {
              const rr = u * (0.4 + (11.5 - 2.6 * i) * e);
              if (i === 0) {
                ctx.fillStyle = argbToCss(col, k * 36);
                ctx.beginPath();
                ctx.ellipse(c.x, c.y, rr, rr * tl, 0, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.lineWidth = u * (0.24 - 0.07 * i) * k + 2;
              ctx.strokeStyle = argbToCss(i === 0 ? 0xffffffff : col, k * 240);
              ctx.beginPath();
              ctx.ellipse(c.x, c.y, rr, rr * tl, 0, 0, Math.PI * 2);
              ctx.stroke();
            }
            // Radial lightning fracture rays
            ctx.lineCap = 'round';
            for (let rIdx = 0; rIdx < 8; rIdx++) {
              const ang = (rIdx * Math.PI) / 4 + 0.2;
              const inner = u * (0.3 + 2.5 * e);
              const outer = u * (1.2 + 7.5 * e);
              ctx.strokeStyle = argbToCss(rIdx % 2 === 0 ? 0xffffffff : col, k * 210);
              ctx.lineWidth = u * 0.05 * k + 1;
              ctx.beginPath();
              ctx.moveTo(c.x + Math.cos(ang) * inner, c.y + Math.sin(ang) * inner * tl);
              ctx.lineTo(c.x + Math.cos(ang) * outer, c.y + Math.sin(ang) * outer * tl);
              ctx.stroke();
            }
          } else if (f.kind === 7) {
            // Capture / En Passant: Sweeping Crescent Light-Slash + White-Hot X-Cleave
            const e = Ease.outCubic(p);
            const k = 1 - p;
            const sz = u * (0.34 + 0.68 * e);
            const dir = (f.variant ?? 0) === 1 ? -1 : 1;
            ctx.save();
            ctx.translate(c.x, c.y);
            ctx.lineCap = 'round';

            // Luminous curved crescent light slash arc
            ctx.save();
            ctx.rotate(dir * -0.45);
            const arcR = u * (0.58 + 0.48 * e);
            ctx.lineWidth = u * 0.22 * k + 1.5;
            ctx.strokeStyle = argbToCss(col, k * 195);
            ctx.beginPath();
            ctx.ellipse(0, -u * 0.1, arcR * 1.15, arcR * 0.56, 0, -Math.PI * 0.85, -Math.PI * 0.12);
            ctx.stroke();
            ctx.lineWidth = u * 0.065 * k + 1;
            ctx.strokeStyle = argbToCss(0xffffffff, k * 250);
            ctx.stroke();
            ctx.restore();

            // Crisp twin X-cleave light streaks
            for (let pass = 0; pass < 2; pass++) {
              ctx.lineWidth = pass === 0 ? u * 0.16 * (1 - p * 0.45) : u * 0.045;
              ctx.strokeStyle = pass === 0 ? argbToCss(captureColor(), k * 225) : argbToCss(0xffffffff, k * 250);
              ctx.beginPath();
              ctx.moveTo(-sz, -sz * 0.82);
              ctx.lineTo(sz, sz * 0.82);
              ctx.moveTo(sz, -sz * 0.82);
              ctx.lineTo(-sz, sz * 0.82);
              ctx.stroke();
            }
            ctx.restore();
          } else if (f.kind === 8) {
            // Rook: Seismic Cross-Shockwave shooting across rank & file
            const e = Ease.outCubic(p);
            const k = 1 - p;
            const reach = u * (0.5 + 1.85 * e);
            ctx.lineCap = 'round';
            ctx.lineWidth = u * 0.16 * k + 1;
            ctx.strokeStyle = argbToCss(col, k * 200);
            ctx.beginPath();
            ctx.moveTo(c.x - reach, c.y);
            ctx.lineTo(c.x + reach, c.y);
            ctx.moveTo(c.x, c.y - reach * tl);
            ctx.lineTo(c.x, c.y + reach * tl);
            ctx.stroke();

            ctx.lineWidth = u * 0.045 * k + 1;
            ctx.strokeStyle = argbToCss(0xffffffff, k * 240);
            ctx.stroke();
          } else if (f.kind === 9) {
            // Knight: Meteor Crater Spiked Starburst Ring
            const e = Ease.outCubic(p);
            const k = 1 - p;
            const spikes = 10;
            ctx.beginPath();
            for (let i = 0; i <= spikes * 2; i++) {
              const ang = (i * Math.PI) / spikes;
              const rad = (i % 2 === 0 ? u * (0.45 + 0.9 * e) : u * (0.28 + 0.52 * e));
              const px = c.x + Math.cos(ang) * rad;
              const py = c.y + Math.sin(ang) * rad * tl;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.lineWidth = u * 0.08 * k + 1;
            ctx.strokeStyle = argbToCss(col, k * 225);
            ctx.stroke();
            ctx.lineWidth = u * 0.028 * k + 1;
            ctx.strokeStyle = argbToCss(0xffffffff, k * 240);
            ctx.stroke();
          } else if (f.kind === 10) {
            // King: Royal Command Octagonal Expanding Seal
            const e = Ease.outCubic(p);
            const k = 1 - p;
            const orig = tileCenter(f.fr, f.fc);
            const cur = lerpPt(orig, c, Ease.clamp01(p * 2.1));
            const r = u * (0.4 + 1.05 * e);
            ctx.save();
            ctx.translate(cur.x, cur.y);
            ctx.beginPath();
            for (let i = 0; i < 8; i++) {
              const ang = p * 0.9 + (i * Math.PI) / 4;
              const px = Math.cos(ang) * r;
              const py = Math.sin(ang) * r * tl;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.lineWidth = u * 0.09 * k + 1;
            ctx.strokeStyle = argbToCss(col, k * 200);
            ctx.stroke();
            ctx.lineWidth = u * 0.03 * k + 1;
            ctx.strokeStyle = argbToCss(coreCol, k * 245);
            ctx.stroke();
            ctx.restore();
          } else if (f.kind === 12) {
            // Queen: Imperial 6-Point Royal Star Seal on landing
            const e = Ease.outCubic(p);
            const k = 1 - p;
            const r = u * (0.42 + 1.15 * e);
            const rot = p * 1.3;
            ctx.save();
            ctx.translate(c.x, c.y);
            for (let tri = 0; tri < 2; tri++) {
              ctx.beginPath();
              for (let i = 0; i < 3; i++) {
                const ang = rot + (tri * Math.PI) / 3 + (i * Math.PI * 2) / 3;
                const px = Math.cos(ang) * r;
                const py = Math.sin(ang) * r * tl;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.closePath();
              ctx.lineWidth = u * 0.08 * k + 1;
              ctx.strokeStyle = argbToCss(col, k * 205);
              ctx.stroke();
              ctx.lineWidth = u * 0.025 * k + 1;
              ctx.strokeStyle = argbToCss(0xffffffff, k * 240);
              ctx.stroke();
            }
            ctx.restore();
          } else if (f.kind === 14) {
            // Pawn Finisher: Triple Rapid X-Slash Flurry + Dash Speed Streaks
            const e = Ease.outCubic(p);
            const k = 1 - p;
            const angles = f.variant === 1 ? [-0.9, 0.25, 0.85] : [-0.72, 0.72, 0.08];
            ctx.save();
            ctx.translate(c.x, c.y);
            ctx.lineCap = 'round';
            for (let i = 0; i < 3; i++) {
              const localP = Ease.clamp01((p - i * 0.12) / 0.72);
              if (localP <= 0) continue;
              const lk = 1 - localP;
              const sl = u * (0.55 + 1.15 * Ease.outCubic(localP));
              ctx.save();
              ctx.rotate(angles[i]);
              ctx.lineWidth = u * 0.14 * lk + 1;
              ctx.strokeStyle = argbToCss(i === 1 ? captureColor() : col, lk * 235);
              ctx.beginPath();
              ctx.moveTo(-sl, 0);
              ctx.lineTo(sl, 0);
              ctx.stroke();
              ctx.lineWidth = u * 0.038 * lk + 1;
              ctx.strokeStyle = argbToCss(0xffffffff, lk * 250);
              ctx.stroke();
              ctx.restore();
            }
            const r = u * (0.35 + 1.2 * e);
            ctx.lineWidth = u * 0.08 * k + 1;
            ctx.strokeStyle = argbToCss(col, k * 190);
            ctx.beginPath();
            ctx.ellipse(0, 0, r, r * tl, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          } else if (f.kind === 15) {
            // Knight Finisher: Meteor Sky-Lance Pillar + 12-Spike Impact Crater
            const e = Ease.outCubic(p);
            const k = 1 - p;
            ctx.save();
            ctx.translate(c.x, c.y);
            // Sky-lance vertical impact beam
            const beamW = u * 0.42 * (1 - 0.65 * p);
            const beamH = u * 4.4 * (1 - 0.25 * p);
            const bg = ctx.createLinearGradient(0, 0, 0, -beamH);
            bg.addColorStop(0, argbToCss(0xffffffff, k * 240));
            bg.addColorStop(0.5, argbToCss(col, k * 170));
            bg.addColorStop(1, argbToCss(col, 0));
            ctx.fillStyle = bg;
            ctx.fillRect(-beamW / 2, -beamH, beamW, beamH);
            // Spiked meteor crater starburst
            const spikes = 12;
            ctx.beginPath();
            for (let i = 0; i <= spikes * 2; i++) {
              const ang = (i * Math.PI) / spikes;
              const rad = i % 2 === 0 ? u * (0.5 + 1.45 * e) : u * (0.28 + 0.72 * e);
              const px = Math.cos(ang) * rad;
              const py = Math.sin(ang) * rad * tl;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.lineWidth = u * 0.1 * k + 1.5;
            ctx.strokeStyle = argbToCss(captureColor(), k * 225);
            ctx.stroke();
            ctx.lineWidth = u * 0.032 * k + 1;
            ctx.strokeStyle = argbToCss(0xffffffff, k * 245);
            ctx.stroke();
            ctx.restore();
          } else if (f.kind === 16) {
            // Bishop Finisher: Celestial Orbital Prism Laser + Sky Judgment Column
            const e = Ease.outCubic(p);
            const k = 1 - p;
            const orig = tileCenter(f.fr, f.fc);
            const mid = lerpPt(orig, c, 0.48);
            ctx.lineCap = 'round';
            // Horizontal orbital beam from standoff position to victim
            ctx.lineWidth = u * 0.32 * k + 1;
            ctx.strokeStyle = argbToCss(col, k * 185);
            ctx.beginPath();
            ctx.moveTo(mid.x, mid.y - u * 0.45);
            ctx.lineTo(c.x, c.y);
            ctx.stroke();
            ctx.lineWidth = u * 0.09 * k + 1;
            ctx.strokeStyle = argbToCss(0xffffffff, k * 245);
            ctx.stroke();
            // Towering sky beam column
            const bw = u * 0.65 * (1 - 0.5 * p);
            const bh = u * 5.0;
            const g = ctx.createLinearGradient(0, c.y, 0, c.y - bh);
            g.addColorStop(0, argbToCss(0xffffffff, k * 235));
            g.addColorStop(0.4, argbToCss(col, k * 180));
            g.addColorStop(1, argbToCss(col, 0));
            ctx.fillStyle = g;
            ctx.fillRect(c.x - bw / 2, c.y - bh, bw, bh);
            // Rotating sacred diamond seal
            ctx.save();
            ctx.translate(c.x, c.y);
            ctx.rotate(p * 1.4);
            const r = u * (0.4 + 1.2 * e);
            ctx.lineWidth = u * 0.07 * k + 1;
            ctx.strokeStyle = argbToCss(0xffffffff, k * 230);
            ctx.beginPath();
            for (let i = 0; i < 4; i++) {
              const a = (i * Math.PI) / 2;
              const px = Math.cos(a) * r;
              const py = Math.sin(a) * r * tl;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();
            ctx.restore();
          } else if (f.kind === 17) {
            // Rook Finisher: Seismic Tectonic Cross-Rupture + Concentric Square Frames
            const e = Ease.outCubic(p);
            const k = 1 - p;
            const reach = u * (0.7 + 2.4 * e);
            ctx.save();
            ctx.translate(c.x, c.y);
            ctx.lineCap = 'round';
            ctx.lineWidth = u * 0.24 * k + 1.5;
            ctx.strokeStyle = argbToCss(captureColor(), k * 215);
            ctx.beginPath();
            ctx.moveTo(-reach, 0);
            ctx.lineTo(reach, 0);
            ctx.moveTo(0, -reach * tl);
            ctx.lineTo(0, reach * tl);
            ctx.stroke();
            ctx.lineWidth = u * 0.07 * k + 1;
            ctx.strokeStyle = argbToCss(0xffffffff, k * 250);
            ctx.stroke();
            for (let sq = 0; sq < 2; sq++) {
              const sr = u * (0.38 + (1.25 - 0.38 * sq) * e);
              ctx.lineWidth = u * (0.09 - 0.03 * sq) * k + 1;
              ctx.strokeStyle = argbToCss(sq === 0 ? col : 0xffffffff, k * 225);
              ctx.strokeRect(-sr, -sr * tl, sr * 2, sr * 2 * tl);
            }
            ctx.restore();
          } else if (f.kind === 18) {
            // Queen Finisher: Imperial 12-Ray Supernova + Dual Counter-Rotating Star Seal
            const e = Ease.outCubic(p);
            const k = 1 - p;
            const r = u * (0.48 + 1.65 * e);
            ctx.save();
            ctx.translate(c.x, c.y);
            for (let tri = 0; tri < 2; tri++) {
              ctx.beginPath();
              for (let i = 0; i < 3; i++) {
                const ang = (tri === 0 ? 1 : -1) * p * 1.9 + (tri * Math.PI) / 3 + (i * Math.PI * 2) / 3;
                const px = Math.cos(ang) * r;
                const py = Math.sin(ang) * r * tl;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.closePath();
              ctx.lineWidth = u * 0.1 * k + 1.5;
              ctx.strokeStyle = argbToCss(tri === 0 ? col : captureColor(), k * 225);
              ctx.stroke();
              ctx.lineWidth = u * 0.032 * k + 1;
              ctx.strokeStyle = argbToCss(0xffffffff, k * 245);
              ctx.stroke();
            }
            // 12 radial starlight rays
            ctx.lineCap = 'round';
            for (let i = 0; i < 12; i++) {
              const a = (i * Math.PI) / 6 + p * 0.5;
              const inner = u * (0.2 + 0.5 * e);
              const outer = u * (0.7 + 1.45 * e);
              ctx.lineWidth = u * (i % 2 === 0 ? 0.05 : 0.028) * k + 1;
              ctx.strokeStyle = argbToCss(i % 2 === 0 ? 0xffffffff : col, k * 215);
              ctx.beginPath();
              ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner * tl);
              ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer * tl);
              ctx.stroke();
            }
            ctx.restore();
          } else if (f.kind === 19) {
            // King Finisher: Sovereign Vertical Judgment Greatsword Cleave + Octagonal Shockwave
            const e = Ease.outCubic(p);
            const k = 1 - p;
            ctx.save();
            ctx.translate(c.x, c.y);
            // Towering vertical greatsword beam cleave
            const bladeH = u * (2.6 + 1.6 * e);
            ctx.lineCap = 'round';
            ctx.lineWidth = u * 0.24 * k + 2;
            ctx.strokeStyle = argbToCss(col, k * 225);
            ctx.beginPath();
            ctx.moveTo(0, -bladeH);
            ctx.lineTo(0, u * 0.65);
            ctx.stroke();
            ctx.lineWidth = u * 0.085 * k + 1.5;
            ctx.strokeStyle = argbToCss(0xffffffff, k * 255);
            ctx.stroke();
            // Royal octagonal command ring
            const r = u * (0.48 + 1.55 * e);
            ctx.beginPath();
            for (let i = 0; i < 8; i++) {
              const a = (i * Math.PI) / 4 + p * 0.7;
              const px = Math.cos(a) * r;
              const py = Math.sin(a) * r * tl;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.lineWidth = u * 0.1 * k + 1;
            ctx.strokeStyle = argbToCss(captureColor(), k * 225);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      ctx.restore();
    };

    const drawTransformTargetLock = (now: number, time: number) => {
      const s = stRef.current;
      const mv = s.move;
      if (!mv || !mv.transformCapture || mv.impacted) return;
      const t = (now - mv.start) / mv.dur;
      const impactAt = impactFracFor(mv.piece.kind, true);
      if (t < 0.08 || t >= impactAt) return;

      const vrR = mv.epVictim ? mv.epVictim.r : mv.tr;
      const vrC = mv.epVictim ? mv.epVictim.c : mv.tc;
      const ctr = tileCenter(vrR, vrC);
      const u = s.unitPx;
      const tl = pieceTilt();
      const lockCol = 0xffff4255;
      const pCol = pieceAccent(mv.piece.white);
      const lockTighten = Ease.outCubic(Ease.clamp01((t - 0.08) / 0.36));
      const radius = u * lerp(0.88, 0.46, lockTighten);
      const rot = time * 4.8;
      const mk = mv.piece.kind;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      if (mk === 'R') {
        // Rook: heavy rotating square siege lock brackets
        ctx.strokeStyle = argbToCss(lockCol, 225);
        ctx.lineWidth = u * 0.055;
        ctx.strokeRect(ctr.x - radius, ctr.y - radius * tl, radius * 2, radius * 2 * tl);
        ctx.strokeStyle = argbToCss(0xffffffff, 180 * lockTighten);
        ctx.lineWidth = u * 0.025;
        ctx.strokeRect(ctr.x - radius * 0.65, ctr.y - radius * 0.65 * tl, radius * 1.3, radius * 1.3 * tl);
      } else if (mk === 'Q') {
        // Queen: 6 converging starlight blades spiraling around victim
        for (let i = 0; i < 6; i++) {
          const a = rot + (i * Math.PI) / 3;
          const bx = ctr.x + Math.cos(a) * radius * 1.25;
          const by = ctr.y + Math.sin(a) * radius * tl * 1.25;
          ctx.fillStyle = argbToCss(i % 2 === 0 ? 0xffffffff : pCol, 230 * lockTighten);
          ctx.beginPath();
          ctx.arc(bx, by, u * 0.055, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = argbToCss(lockCol, 210);
        ctx.lineWidth = u * 0.045;
        ctx.beginPath();
        ctx.ellipse(ctr.x, ctr.y, radius, radius * tl, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (mk === 'B') {
        // Bishop: sacred prism diamond + sky warning column
        ctx.strokeStyle = argbToCss(pCol, 220 * lockTighten);
        ctx.lineWidth = u * 0.05;
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = rot * 0.7 + (i * Math.PI) / 2;
          const px = ctr.x + Math.cos(a) * radius * 1.15;
          const py = ctr.y + Math.sin(a) * radius * tl * 1.15;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      } else {
        // P / N / K: rotating target lock arcs + inner crosshair
        ctx.strokeStyle = argbToCss(lockCol, 225);
        ctx.lineWidth = u * 0.05;
        for (let i = 0; i < 4; i++) {
          const a0 = rot + (i * Math.PI) / 2;
          ctx.beginPath();
          ctx.ellipse(ctr.x, ctr.y, radius, radius * tl, 0, a0, a0 + 0.85);
          ctx.stroke();
        }
        const cr = radius * 0.88;
        ctx.strokeStyle = argbToCss(0xffffffff, 190 * lockTighten);
        ctx.lineWidth = u * 0.025;
        ctx.beginPath();
        ctx.moveTo(ctr.x - cr, ctr.y);
        ctx.lineTo(ctr.x - cr * 0.45, ctr.y);
        ctx.moveTo(ctr.x + cr * 0.45, ctr.y);
        ctx.lineTo(ctr.x + cr, ctr.y);
        ctx.moveTo(ctr.x, ctr.y - cr * tl);
        ctx.lineTo(ctr.x, ctr.y - cr * tl * 0.45);
        ctx.moveTo(ctr.x, ctr.y + cr * tl * 0.45);
        ctx.lineTo(ctr.x, ctr.y + cr * tl);
        ctx.stroke();
      }

      // Piece-specific charge beam from attacker to victim
      if (t >= 0.28) {
        const pose = movePose(mv, t);
        const atkCtr = tileCenter(pose.r, pose.c);
        const atkY = atkCtr.y - pose.lift * u * 0.72;
        const charge = Ease.clamp01((t - 0.28) / (impactAt - 0.28));
        if (mk === 'B') {
          // Intense tri-layered charging orbital prism beam
          ctx.strokeStyle = argbToCss(pCol, 195 * charge);
          ctx.lineWidth = u * (0.06 + 0.14 * charge);
          ctx.beginPath();
          ctx.moveTo(atkCtr.x, atkY - u * 0.3);
          ctx.lineTo(ctr.x, ctr.y);
          ctx.stroke();
          ctx.strokeStyle = argbToCss(0xffffffff, 240 * charge);
          ctx.lineWidth = u * (0.02 + 0.045 * charge);
          ctx.stroke();
        } else {
          ctx.strokeStyle = argbToCss(pCol, 145 * charge);
          ctx.lineWidth = u * (0.035 + 0.055 * charge);
          ctx.beginPath();
          ctx.moveTo(atkCtr.x, atkY);
          ctx.lineTo(ctr.x, ctr.y);
          ctx.stroke();
        }
      }

      ctx.restore();
    };

    const drawCrown = (item: RenderItem, tilt: number, time: number, alpha: number) => {
      const hf = Math.max(0, Math.min(1, (1 - tilt) / 0.3));
      const sz = item.size;
      const cx = item.x;
      const cy = item.y - sz * (0.62 + 0.55 * hf + item.lift) - sz * 0.04 * Math.sin(time * 2.6);
      const w = sz * 0.17;
      const h = sz * 0.19;
      const a = Math.max(0, Math.min(255, Math.round(alpha * 255)));

      ctx.beginPath();
      ctx.moveTo(cx - w, cy);
      ctx.lineTo(cx - w, cy - h);
      ctx.lineTo(cx - w * 0.5, cy - h * 0.45);
      ctx.lineTo(cx, cy - h);
      ctx.lineTo(cx + w * 0.5, cy - h * 0.45);
      ctx.lineTo(cx + w, cy - h);
      ctx.lineTo(cx + w, cy);
      ctx.closePath();

      ctx.fillStyle = argbToCss(neon(), a / 5);
      ctx.fill();

      ctx.lineJoin = 'round';
      ctx.lineWidth = sz * 0.075;
      ctx.strokeStyle = argbToCss(neon(), a / 4);
      ctx.stroke();

      ctx.lineWidth = sz * 0.028 + 1;
      ctx.strokeStyle = argbToCss(lerpColor(neon(), 0xffffffff, 0.35), a);
      ctx.stroke();
    };

    const drawPieces = (now: number, time: number) => {
      const s = stRef.current;
      const items: RenderItem[] = [];
      const mv = s.move;
      const rmv = s.rookMove;
      const sel = s.selected;
      const drag = s.drag;
      const introOn = now - s.introStart < INTRO_MS;
      const pp = s.pop;

      const addItem = (
        p: Piece,
        rF: number,
        cF: number,
        lift: number,
        scale: number,
        alpha: number,
        glow: number,
        dx = 0,
        accentOverride?: number,
        rotAngle = 0,
        formPhase = 0,
        strikePhase = 0,
        variant = 0,
        dyingMode: DyingFxMode = 'normal',
        dyingProgress = 0
      ) => {
        const ctr = tileCenter(rF, cF);
        const size = tileGeoSize(rF, cF) * 0.94 * scale;
        const acc = accentOverride ?? pieceAccent(p.white);
        items.push({
          piece: p,
          x: ctr.x + dx,
          y: ctr.y,
          size,
          lift,
          alpha,
          glow,
          accent: acc,
          rotAngle,
          formPhase,
          strikePhase,
          variant,
          dyingMode,
          dyingProgress,
        });
      };

      for (let r = 0; r <= 7; r++) {
        for (let c = 0; c <= 7; c++) {
          const pc = s.board[r][c];
          if (!pc) {
            if (mv && mv.epVictim && !mv.impacted && mv.epVictim.r === r && mv.epVictim.c === c) {
              addItem(mv.epVictim.piece, r, c, 0, 1, 1, 0);
            }
            continue;
          }
          if (mv && mv.tr === r && mv.tc === c) {
            if (mv.captured && !mv.impacted) addItem(mv.captured, r, c, 0, 1, 1, 0);
            continue;
          }
          if (rmv && rmv.tr === r && rmv.tc === c) {
            continue;
          }
          if (drag && drag.active && drag.r === r && drag.c === c) {
            continue;
          }
          let lift = 0;
          let scale = 1;
          let alpha = 1;
          let glow = 0;
          let rotAngle = 0;
          if (introOn) {
            const delay = c * 40 + (pc.white ? 7 - r : r) * 70;
            const p = (now - s.introStart - delay) / 700;
            if (p < 0) continue;
            if (p < 1) {
              lift = (1 - Ease.outBounce(p)) * 2.4;
              alpha = Ease.clamp01(p * 3);
              glow = 1 - p;
              const idx = r * 8 + c;
              if (p >= 0.36 && !s.introLanded[idx]) {
                s.introLanded[idx] = true;
                const ctr = tileCenter(r, c);
                s.rings.push({
                  x: ctr.x,
                  y: ctr.y,
                  rx: s.unitPx * 0.35,
                  ry: s.unitPx * 0.35 * pieceTilt(),
                  start: now,
                  dur: 420,
                  color: neon(),
                  grow: 1.4,
                });
                s.particles.burst(
                  ctr.x,
                  ctr.y,
                  4,
                  s.unitPx * 0.5,
                  s.unitPx * 1.4,
                  0.4,
                  s.unitPx * 0.04,
                  [neon(), 0xffffffff],
                  0,
                  false
                );
              }
            }
          }
          if (sel && sel[0] === r && sel[1] === c) {
            const p = Ease.outBack((now - s.selStart) / 180);
            if (pc.kind === 'N') {
              lift = 0.24 * p + 0.055 * Math.sin(time * 7);
              rotAngle = 0.06 * Math.cos(time * 7);
            } else if (pc.kind === 'B') {
              lift = 0.22 * p + 0.045 * Math.sin(time * 3.8);
              rotAngle = 0.04 * Math.sin(time * 3.8);
            } else if (pc.kind === 'R') {
              lift = 0.1 * p;
              scale = 1 + 0.03 * Math.sin(time * 8);
            } else if (pc.kind === 'Q') {
              lift = 0.26 * p + 0.05 * Math.sin(time * 4.2);
            } else if (pc.kind === 'K') {
              lift = 0.2 * p + 0.03 * Math.sin(time * 2.8);
            } else {
              lift = 0.14 * p + 0.03 * Math.abs(Math.sin(time * 6));
            }
            glow = 1;
          }
          if (pp && pp.r === r && pp.c === c) {
            const p = (now - pp.start) / 600;
            scale = 0.4 + 0.6 * Ease.outBack(p);
            lift = 0.5 * (1 - Ease.clamp01(p));
            glow = 1 - Ease.clamp01(p);
          }
          let accentOverride: number | undefined;
          if (pc.white === s.turnWhite) {
            const w = chaseWeightFor(r, c, now);
            if (w > 0.01) {
              const cc = glowColor(
                pc.white ? propsRef.current.glowColorWhiteIdx : propsRef.current.glowColorBlackIdx
              );
              accentOverride = lerpColor(pieceAccent(pc.white), cc, Math.min(1, Math.max(0, w)));
              glow = Math.max(glow, w * 0.95);
            }
          }
          addItem(pc, r, c, lift, scale, alpha, glow, 0, accentOverride, rotAngle);
        }
      }

      for (const dy of s.dying) {
        const p = (now - dy.start) / dy.dur;
        if (p < 0 || p >= 1) continue;
        const jitter = Math.sin((now - dy.start) * 0.09) * s.unitPx * 0.06 * (1 - p);
        const mode = dy.fxMode ?? 'normal';
        if (mode !== 'normal') {
          addItem(
            dy.piece,
            dy.r,
            dy.c,
            mode === 'vaporize' ? 0.45 * p : mode === 'crush' ? -0.05 * p : 0.12 * p,
            mode === 'crush' ? 1.15 : 1 + 0.2 * p,
            1 - p,
            1,
            jitter,
            0xffff4255,
            0,
            0,
            0,
            dy.variant ?? 0,
            mode,
            p
          );
        } else {
          addItem(dy.piece, dy.r, dy.c, 0.25 * p, 1 + 0.35 * p, 1 - p, 1, jitter);
        }
      }

      if (pp) {
        const p = Ease.clamp01((now - pp.start) / 600);
        const ctr = tileCenter(pp.r, pp.c);
        const bw = s.unitPx * 0.55 * (1 - 0.6 * p);
        const bh = s.unitPx * 2.6;
        const bg = ctx.createLinearGradient(0, ctr.y, 0, ctr.y - bh);
        bg.addColorStop(0, argbToCss(0xffffffff, (1 - p) * 170));
        bg.addColorStop(1, argbToCss(neon(), 0));
        ctx.fillStyle = bg;
        ctx.fillRect(ctr.x - bw / 2, ctr.y - bh, bw, bh);
      }

      if (rmv) {
        const rt = Math.max(0, Math.min(1, (now - rmv.start) / rmv.dur));
        const [rr, rc] = moveRC(rmv, rt);
        const rarc = Math.sin(PIF * rt);
        addItem(rmv.piece, rr, rc, rarc * 0.22, 1 + 0.06 * rarc, 1, 0.85);
      }

      if (mv) {
        const t = Math.max(0, Math.min(1, (now - mv.start) / mv.dur));
        const ghosts = skinFxOn() && (mv.piece.kind === 'Q' || mv.piece.kind === 'P') ? 4 : 2;
        if (!mv.transformCapture || t < 0.32 || (t >= 0.58 && t < 0.84)) {
          for (let g = ghosts; g >= 1; g--) {
            const tg = t - (ghosts === 4 ? 0.036 : 0.05) * g;
            if (tg > 0.03 && t < 0.97) {
              const gPose = movePose(mv, tg);
              addItem(
                mv.piece,
                gPose.r,
                gPose.c,
                gPose.lift,
                gPose.scale,
                (ghosts - g + 1) * (ghosts === 4 ? 0.1 : 0.14),
                1,
                0,
                undefined,
                gPose.rotAngle
              );
            }
          }
        }
        const pose = movePose(mv, t);
        const pAcc = pieceAccent(mv.piece.white);
        const atkAccent =
          pose.formPhase > 0.01 ? lerpColor(pAcc, 0xffffffff, pose.formPhase * 0.42) : undefined;
        addItem(
          mv.piece,
          pose.r,
          pose.c,
          pose.lift,
          pose.scale,
          1,
          1,
          0,
          atkAccent,
          pose.rotAngle,
          pose.formPhase,
          pose.strikePhase,
          mv.variant
        );
      }

      items.sort((a, b) => a.y - b.y);
      const tilt = pieceTilt();
      const dustFade = s.dustAt >= 0 && now >= s.dustAt ? Math.max(0, Math.min(1, 1 - (now - s.dustAt) / 900)) : 1;
      const fxOn = skinFxOn();
      const sheenOn = propsRef.current.gfxPieceSheen ?? true;
      const quality = gfxQuality();
      const checkedKingNow = s.fideRules && !s.gameOver && inCheck(s.turnWhite);
      const activePat = boardThemeOf(s.themeTargetId).pattern;
      const glossySurface = activePat === 'marble' || activePat === 'frost' || activePat === 'jade' || activePat === 'pharaoh' || activePat === 'ivory';

      // Planar surface reflections on polished marble/stone squares (clipped cleanly inside the 8x8 grid)
      if (glossySurface && tilt < 0.94 && quality >= 1 && dustFade > 0.05) {
        const qTL = vp(0, 0);
        const qTR = vp(0, 8);
        const qBR = vp(8, 8);
        const qBL = vp(8, 0);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(qTL.x, qTL.y);
        ctx.lineTo(qTR.x, qTR.y);
        ctx.lineTo(qBR.x, qBR.y);
        ctx.lineTo(qBL.x, qBL.y);
        ctx.closePath();
        ctx.clip();

        for (const item of items) {
          if ((item.dyingProgress ?? 0) > 0 || item.alpha < 0.25) continue;
          s.art.drawSurfaceReflection(
            ctx,
            item.piece.kind,
            item.piece.white,
            item.x,
            item.y,
            item.size,
            tilt,
            item.lift,
            item.alpha * dustFade,
            item.rotAngle ?? 0,
            undefined,
            quality
          );
        }
        ctx.restore();
      }

      for (const item of items) {
        if (dustFade <= 0) break;
        const itemAlpha = item.alpha * dustFade;
        const dp = item.dyingProgress ?? 0;
        const dMode = item.dyingMode ?? 'normal';

        if (dp > 0 && dMode !== 'normal') {
          const sp = Ease.outCubic(dp);
          const cutX = item.x;
          const cutY = item.y - item.size * (0.28 + item.lift);
          const span = item.size * 1.4;

          if (dMode === 'slice' || dMode === 'cleave') {
            const sep = item.size * 0.4 * sp;
            for (const half of [-1, 1]) {
              ctx.save();
              if (dMode === 'cleave') {
                ctx.translate(half * sep, -sp * item.size * 0.08);
                ctx.beginPath();
                if (half < 0) ctx.rect(cutX - span, cutY - span * 2, span, span * 4);
                else ctx.rect(cutX, cutY - span * 2, span, span * 4);
              } else {
                ctx.translate(half * sep * 0.85, half * sep * 0.42 - sp * item.size * 0.14);
                ctx.beginPath();
                if (half < 0) {
                  ctx.moveTo(cutX - span, cutY - span * 0.72);
                  ctx.lineTo(cutX + span, cutY + span * 0.72);
                  ctx.lineTo(cutX + span, cutY - span * 2);
                  ctx.lineTo(cutX - span, cutY - span * 2);
                } else {
                  ctx.moveTo(cutX - span, cutY - span * 0.72);
                  ctx.lineTo(cutX + span, cutY + span * 0.72);
                  ctx.lineTo(cutX + span, cutY + span * 2);
                  ctx.lineTo(cutX - span, cutY + span * 2);
                }
              }
              ctx.closePath();
              ctx.clip();
              s.art.draw(ctx, item.piece.kind, item.piece.white, item.x, item.y, item.size, tilt, item.lift, itemAlpha, item.glow, time, item.accent, false);
              ctx.restore();
            }
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.lineCap = 'round';
            ctx.lineWidth = item.size * 0.09 * (1 - dp);
            ctx.strokeStyle = argbToCss(0xffff4d5e, 235 * (1 - dp));
            ctx.beginPath();
            if (dMode === 'cleave') {
              ctx.moveTo(cutX, cutY - item.size * 0.65);
              ctx.lineTo(cutX, cutY + item.size * 0.45);
            } else {
              ctx.moveTo(cutX - item.size * 0.48, cutY - item.size * 0.34);
              ctx.lineTo(cutX + item.size * 0.48, cutY + item.size * 0.34);
            }
            ctx.stroke();
            ctx.restore();
          } else if (dMode === 'shatter') {
            // 4-quadrant geometric shatter blast outward
            const sep = item.size * 0.45 * sp;
            for (const qx of [-1, 1]) {
              for (const qy of [-1, 1]) {
                ctx.save();
                ctx.translate(qx * sep, qy * sep * 0.75);
                ctx.beginPath();
                ctx.rect(
                  qx < 0 ? cutX - span : cutX,
                  qy < 0 ? cutY - span : cutY,
                  span,
                  span
                );
                ctx.clip();
                s.art.draw(ctx, item.piece.kind, item.piece.white, item.x, item.y, item.size, tilt, item.lift, itemAlpha, item.glow, time, item.accent, false);
                ctx.restore();
              }
            }
          } else if (dMode === 'crush') {
            // Flattened vertical meteor crush into the board
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.scale(1 + 0.55 * sp, Math.max(0.12, 1 - 0.85 * sp));
            ctx.translate(-item.x, -item.y);
            s.art.draw(ctx, item.piece.kind, item.piece.white, item.x, item.y, item.size, tilt, item.lift, itemAlpha, item.glow, time, item.accent, false);
            ctx.restore();
          } else {
            // Vaporize: ascending light stretch dissolve
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.scale(Math.max(0.25, 1 - 0.55 * sp), 1 + 0.9 * sp);
            ctx.translate(-item.x, -item.y);
            s.art.draw(ctx, item.piece.kind, item.piece.white, item.x, item.y, item.size, tilt, item.lift, itemAlpha, item.glow, time, 0xffffffff, false);
            ctx.restore();
          }
          continue;
        }

        if (sheenOn) {
          const isCheckedK = checkedKingNow && item.piece.kind === 'K' && item.piece.white === s.turnWhite;
          drawPieceSheenUnderlay(
            ctx,
            item.x,
            item.y,
            item.size,
            tilt,
            item.lift,
            item.piece.kind,
            item.accent,
            time,
            isCheckedK,
            item.piece.white === s.turnWhite,
            quality
          );
        }

        if (item.formPhase && item.formPhase > 0.01) {
          s.art.drawTransformedAvatar(
            ctx,
            item.piece.kind,
            item.piece.white,
            item.x,
            item.y,
            item.size,
            tilt,
            item.lift,
            item.formPhase,
            item.strikePhase ?? 0,
            time,
            item.accent,
            item.rotAngle ?? 0,
            item.variant ?? 0
          );
        }

        s.art.draw(
          ctx,
          item.piece.kind,
          item.piece.white,
          item.x,
          item.y,
          item.size,
          tilt,
          item.lift,
          itemAlpha,
          item.glow,
          time,
          item.accent,
          fxOn,
          item.rotAngle ?? 0
        );
        if (sheenOn && itemAlpha > 0.6) {
          const seed = (item.piece.white ? 0.4 : 1.9) + (item.piece.kind.charCodeAt(0) % 7) * 0.55;
          drawPieceMetallicSheen(ctx, item.x, item.y, item.size, item.lift, item.accent, time, seed, quality);
        }
        if (
          fxOn &&
          item.piece.kind === 'K' &&
          (item.piece.white ? s.crownWhite : s.crownBlack)
        ) {
          drawCrown(item, tilt, time, itemAlpha);
        }
      }

      // Floating dragged piece drawn above everything
      if (drag && drag.active && dustFade > 0) {
        const dp = s.board[drag.r][drag.c];
        if (dp) {
          const sz = tileGeoSize(drag.r, drag.c) * 1.06;
          const acc = pieceAccent(dp.white);
          s.art.draw(ctx, dp.kind, dp.white, drag.x, drag.y, sz, tilt, 0.28, dustFade, 1, time, acc, fxOn);
          if (fxOn && dp.kind === 'K' && (dp.white ? s.crownWhite : s.crownBlack)) {
            drawCrown({ piece: dp, x: drag.x, y: drag.y, size: sz, lift: 0.28, alpha: dustFade, glow: 1, accent: acc }, tilt, time, dustFade);
          }
        }
      }
    };

    const drawClock = (cx: number, cy: number, pw: number, ph: number, white: boolean, now: number, accent: number) => {
      const s = stRef.current;
      const active = !s.gameOver && s.turnWhite === white;
      const ms = active ? s.remainingMs : s.moveLimitMs;
      const secs = Math.ceil(ms / 1000);
      const danger = active && s.remainingMs <= 5000;
      const blink = !danger || Math.floor(now / 250) % 2 === 0;
      const ink = danger ? 0xffff4d4d : active ? 0xffffffff : 0xff8e999b;

      const x = cx - pw / 2;
      const y = cy - ph / 2;
      const rad = ph * 0.34;

      const cg = ctx.createLinearGradient(0, y, 0, y + ph);
      cg.addColorStop(0, active ? 'rgba(26, 30, 44, 0.94)' : 'rgba(13, 16, 24, 0.88)');
      cg.addColorStop(1, active ? 'rgba(11, 13, 20, 0.96)' : 'rgba(7, 9, 14, 0.92)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.roundRect(x, y, pw, ph, rad);
      ctx.fill();

      ctx.lineWidth = Math.max(1, ph * (active ? 0.065 : 0.038));
      ctx.strokeStyle = argbToCss(danger ? 0xffff4d4d : accent, active ? 235 : 75);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${ph * 0.4}px "Noto Sans Thai", system-ui, sans-serif`;
      ctx.fillStyle = active ? '#E4DFD3' : '#647080';
      ctx.fillText(white ? 'ฝ่ายขาว' : 'ฝ่ายดำ', cx - pw * 0.25, cy - ph * 0.03);

      if (blink) {
        ctx.font = `700 ${ph * 0.62}px "JetBrains Mono", monospace`;
        ctx.fillStyle = argbToCss(ink);
        const label = secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : `${secs}`;
        ctx.fillText(label, cx + pw * 0.24, cy - ph * 0.02);
      }

      if (active && s.moveLimitMs > 0) {
        const f = Ease.clamp01(s.remainingMs / s.moveLimitMs);
        const bh = ph * 0.09;
        const bl = x + ph * 0.32;
        const br = x + pw - ph * 0.32;
        const by = y + ph - ph * 0.14;
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(bl, by - bh / 2, br - bl, bh);
        ctx.fillStyle = argbToCss(danger ? 0xffff4d4d : accent);
        ctx.fillRect(bl, by - bh / 2, (br - bl) * f, bh);
      }
    };

    const drawClocks = (now: number, accent: number) => {
      const s = stRef.current;
      if (s.moveLimitMs <= 0) return;
      const u = s.unitPx;
      const h = s.cssH;
      const pillW = u * 3.6;
      const pillH = u * 0.64;
      const gap = u * 0.2;
      const top = vp(-1.0, 4);
      const bot = vp(9.0, 4);
      const topY = Math.max(pillH / 2 + 2, top.y - gap - pillH / 2);
      const botY = Math.min(h * 0.955 - pillH / 2, bot.y + gap + pillH / 2);
      const cx = s.cssW / 2;
      drawClock(cx, topY, pillW, pillH, s.flipped, now, accent);
      drawClock(cx, botY, pillW, pillH, !s.flipped, now, accent);

      if (s.autoNoticeStart >= 0) {
        const p = (now - s.autoNoticeStart) / 1700;
        if (p >= 1) {
          s.autoNoticeStart = -1;
        } else {
          const a = Math.min(1, (1 - p) * 3) * 255;
          const ctr = vp(4, 4);
          const msg = 'หมดเวลา! เดินให้อัตโนมัติ';
          ctx.font = `700 ${u * 0.48}px "Noto Sans Thai", system-ui, sans-serif`;
          const tw = ctx.measureText(msg).width;
          const bx = ctr.x - tw / 2 - u * 0.4;
          const by = ctr.y - u * 0.5;
          const bw = tw + u * 0.8;
          const bh = u * 0.9;
          ctx.fillStyle = argbToCss(0xff050808, a * 0.85);
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, u * 0.25);
          ctx.fill();
          ctx.lineWidth = Math.max(1, u * 0.03);
          ctx.strokeStyle = argbToCss(captureColor(), a);
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = argbToCss(0xffffffff, a);
          ctx.fillText(msg, ctr.x, ctr.y);
        }
      }
    };

    const bloomCanvas = document.createElement('canvas');
    const bloomCtx = bloomCanvas.getContext('2d');
    let rafId = 0;
    let paused = typeof document !== 'undefined' && document.hidden;

    const render = (now: number) => {
      if (paused) {
        rafId = 0;
        return;
      }
      const s = stRef.current;
      const w = s.cssW;
      const h = s.cssH;
      if (w > 0 && h > 0) {
        const dt = s.lastFrame === 0 ? 0.016 : Math.min(0.05, Math.max(0, (now - s.lastFrame) / 1000));
        s.lastFrame = now;
        step(now, dt);

        const quality = gfxQuality();
        const dpr = Math.min(window.devicePixelRatio || 1, dprCapForQuality());
        const targetPW = Math.round(w * dpr);
        const targetPH = Math.round(h * dpr);
        if (canvas.width !== targetPW || canvas.height !== targetPH) {
          canvas.width = targetPW;
          canvas.height = targetPH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const time = now / 1000;
        const accent = neon();
        const u = s.unitPx;

        let sx = 0;
        let sy = 0;
        const sp = (now - s.shakeStart) / 280;
        if (propsRef.current.shakeEnabled && sp >= 0 && sp <= 1 && s.shakeAmp > 0) {
          const k = (1 - sp) * s.shakeAmp;
          sx = k * Math.sin(now * 0.09);
          sy = k * Math.cos(now * 0.113);
        }

        ctx.save();
        ctx.translate(sx, sy);

        const activeBoardTheme = boardThemeOf(s.themeTargetId);
        const arenaAnimated = propsRef.current.gfxArenaBackdrop ?? false;
        s.decor.drawBackground(ctx, w, h, accent, time, arenaAnimated);
        if (arenaAnimated) {
          drawArenaBackdrop(ctx, w, h, accent, time, quality);
        }
        s.decor.drawFrame(
          ctx,
          vp,
          u,
          accent,
          time,
          s.tiltMix,
          s.turnWhite !== s.flipped,
          s.turnWhite === s.flipped,
          activeBoardTheme
        );

        drawTiles(now, time, accent);
        if (propsRef.current.gfxTileRipple ?? true) {
          s.tileRipple.drawUnderPieces(ctx, vp, s.flipped, u, now, quality);
        }
        const selPiece = s.selected ? s.board[s.selected[0]][s.selected[1]] : null;
        const selFxStyle: EffectStyleId = selPiece ? effectStyleFor(selPiece.white) : 0;
        const selPt = s.selected ? tileCenter(s.selected[0], s.selected[1]) : null;
        s.effectMgr.drawUnderPieces(ctx, selFxStyle, time, now, selPt, now - s.selStart, u, pieceTilt(), skinFxOn());
        if (propsRef.current.showHints) drawHints(time, accent);
        if (propsRef.current.showGuide) drawGuide(time, accent);
        drawCheckThreats(time);
        drawRings(now);
        drawSkinFx(now);
        if (s.move?.effectStyleId === 0) drawTransformTargetLock(now, time);
        drawPieces(now, time);
        if (propsRef.current.gfxTileRipple ?? true) {
          s.tileRipple.drawOverPieces(ctx, vp, s.flipped, u, pieceTilt(), now, quality);
        }
        s.effectMgr.drawOverPieces(
          ctx,
          selFxStyle,
          time,
          now,
          selPt,
          now - s.selStart,
          u,
          pieceTilt(),
          particlesOn(),
          skinFxOn()
        );
        if (propsRef.current.particlesEnabled) s.particles.draw(ctx);
        if (propsRef.current.gfxArenaBackdrop ?? false) {
          drawForegroundCelestialDust(ctx, w, h, accent, time, quality);
        }

        ctx.restore();

        // Low-res bilinear offscreen bloom composite pass on High quality (no slow ctx.filter)
        if (quality === 2 && particlesOn() && bloomCtx) {
          const bw = Math.max(1, Math.round(w * 0.25));
          const bh = Math.max(1, Math.round(h * 0.25));
          if (bloomCanvas.width !== bw || bloomCanvas.height !== bh) {
            bloomCanvas.width = bw;
            bloomCanvas.height = bh;
          }
          bloomCtx.clearRect(0, 0, bw, bh);
          bloomCtx.imageSmoothingEnabled = true;
          bloomCtx.drawImage(canvas, 0, 0, bw, bh);

          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.11;
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(bloomCanvas, 0, 0, w, h);
          ctx.restore();
        }

        if (s.flashStart >= 0) {
          const p = (now - s.flashStart) / 190;
          if (p >= 0 && p <= 1) {
            ctx.fillStyle = argbToCss(s.flashColor, (1 - p) * 55);
            ctx.fillRect(0, 0, w, h);
          } else if (p > 1) {
            s.flashStart = -1;
          }
        }

        if (propsRef.current.gfxEdgeVignette ?? true) {
          const activeCheck = s.fideRules && !s.gameOver && inCheck(s.turnWhite);
          const playerTimed =
            s.moveLimitMs > 0 &&
            !s.gameOver &&
            !(propsRef.current.botMode && s.turnWhite !== propsRef.current.playerWhite);
          drawCriticalEdgeVignette(
            ctx,
            w,
            h,
            time,
            activeCheck,
            playerTimed ? s.remainingMs : 0,
            playerTimed ? s.moveLimitMs : 0
          );
        }

        drawClocks(now, accent);

        ctx.save();
        ctx.fillStyle = argbToCss(accent, 175);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.font = `700 ${Math.max(10, Math.min(w, h) * 0.022)}px "Orbitron", sans-serif`;
        if ('letterSpacing' in ctx) {
          (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '2.5px';
        }
        ctx.fillText(`${activeBoardTheme.enName}  •  BOARD`, w / 2, h * 0.985);
        ctx.restore();
      }
      rafId = requestAnimationFrame(render);
    };

    const onVisibility = () => {
      if (document.hidden) {
        paused = true;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (paused) {
        paused = false;
        stRef.current.lastFrame = performance.now();
        if (!rafId) rafId = requestAnimationFrame(render);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    if (!paused) {
      rafId = requestAnimationFrame(render);
    }
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', resize);
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const findSquare = (x: number, y: number): [number, number] | null => {
    const s = stRef.current;
    for (let vr = 0; vr <= 7; vr++) {
      for (let vc = 0; vc <= 7; vc++) {
        const pts = [vp(vr, vc), vp(vr, vc + 1), vp(vr + 1, vc + 1), vp(vr + 1, vc)];
        let minX = Infinity,
          maxX = -Infinity,
          minY = Infinity,
          maxY = -Infinity;
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        if (x < minX || x > maxX || y < minY || y > maxY) continue;

        let inside = true;
        let sign = 0;
        for (let i = 0; i < 4; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % 4];
          const cross = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
          if (Math.abs(cross) > 0.5) {
            const sg = cross > 0 ? 1 : -1;
            if (sign !== 0 && sign !== sg) inside = false;
            sign = sg;
          }
        }
        if (inside) {
          const r = s.flipped ? 7 - vr : vr;
          const c = s.flipped ? 7 - vc : vc;
          return [r, c];
        }
      }
    }
    return null;
  };

  const canInteract = () => {
    const s = stRef.current;
    if (s.gameOver) return false;
    if (s.spinStart >= 0) return false;
    if (s.promoPending !== null) return false;
    if (s.botThinking || (propsRef.current.botMode && s.turnWhite !== propsRef.current.playerWhite)) return false;
    if (propsRef.current.remoteMode && s.turnWhite !== propsRef.current.playerWhite) return false;
    return true;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    Sfx.unlock();
    const s = stRef.current;
    if (!canInteract()) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const sq = findSquare(x, y);
    if (!sq) return;
    const [r, c] = sq;
    const pc = s.board[r][c];
    if (pc && pc.white === s.turnWhite) {
      s.drag = {
        r,
        c,
        x,
        y,
        startX: x,
        startY: y,
        active: false,
        pointerId: e.pointerId,
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture issues
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = stRef.current;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const sq = findSquare(x, y);
    s.hoverSq = sq;

    if (s.drag && s.drag.pointerId === e.pointerId) {
      s.drag.x = x;
      s.drag.y = y;
      if (!s.drag.active && Math.hypot(x - s.drag.startX, y - s.drag.startY) > 8) {
        s.drag.active = true;
        if (!s.selected || s.selected[0] !== s.drag.r || s.selected[1] !== s.drag.c) {
          s.selected = [s.drag.r, s.drag.c];
          const dragPc = s.board[s.drag.r][s.drag.c];
          Sfx.playEffect('select', effectStyleFor(dragPc ? dragPc.white : s.turnWhite));
        }
      }
    }

    // Dynamic cursor affordance
    let clickable = false;
    if (canInteract() && sq) {
      const [r, c] = sq;
      const target = s.board[r][c];
      if (target && target.white === s.turnWhite) {
        clickable = true;
      } else if (s.selected) {
        const selPiece = s.board[s.selected[0]][s.selected[1]];
        if (selPiece && legal(selPiece, s.selected[0], s.selected[1], r, c)) {
          clickable = true;
        }
      }
    }
    e.currentTarget.style.cursor = s.drag?.active ? 'grabbing' : clickable ? 'pointer' : 'default';
  };

  const handlePointerLeave = () => {
    stRef.current.hoverSq = null;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    Sfx.unlock();
    const s = stRef.current;
    const drag = s.drag;
    s.drag = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (!canInteract()) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const sq = findSquare(x, y);

    if (drag && drag.active) {
      if (sq) {
        const [r, c] = sq;
        const piece = s.board[drag.r][drag.c];
        if ((r !== drag.r || c !== drag.c) && piece && legal(piece, drag.r, drag.c, r, c)) {
          performMove(drag.r, drag.c, r, c, null);
          return;
        }
      }
      return;
    }

    if (!sq) return;

    const [r, c] = sq;
    const target = s.board[r][c];
    const from = s.selected;

    if (!from) {
      if (target && target.white === s.turnWhite) {
        s.selected = [r, c];
        Sfx.playEffect('select', effectStyleFor(target.white));
      }
    } else if (from[0] === r && from[1] === c) {
      s.selected = null;
    } else {
      const piece = s.board[from[0]][from[1]];
      if (target && target.white === s.turnWhite) {
        s.selected = [r, c];
        Sfx.playEffect('select', effectStyleFor(target.white));
      } else if (piece && legal(piece, from[0], from[1], r, c)) {
        performMove(from[0], from[1], r, c, null);
      } else {
        s.selected = null;
      }
    }
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        stRef.current.drag = null;
      }}
      className="w-full h-full block touch-none"
    />
  );
});
