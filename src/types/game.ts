export type PieceKind = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';

export interface Piece {
  white: boolean;
  kind: PieceKind;
}

export enum EndKind {
  KING_CAPTURED = 'KING_CAPTURED',
  RESIGN = 'RESIGN',
  NO_MOVES = 'NO_MOVES',
  INSUFFICIENT = 'INSUFFICIENT',
  AGREED = 'AGREED',
  CHECKMATE = 'CHECKMATE',
  DEAD_POSITION = 'DEAD_POSITION',
  REPETITION = 'REPETITION',
  FIFTY_MOVE = 'FIFTY_MOVE',
}

export class GameResult {
  constructor(
    public readonly kind: EndKind,
    public readonly side: boolean | null
  ) {}

  get isDraw(): boolean {
    return (
      this.kind === EndKind.NO_MOVES ||
      this.kind === EndKind.INSUFFICIENT ||
      this.kind === EndKind.AGREED ||
      this.kind === EndKind.DEAD_POSITION ||
      this.kind === EndKind.REPETITION ||
      this.kind === EndKind.FIFTY_MOVE
    );
  }

  get loserWhite(): boolean | null {
    return this.isDraw ? null : this.side;
  }
}

export enum BotLevel {
  EASY = 'EASY',
  MEDIUM = 'MEDIUM',
  HARD = 'HARD',
}

export const BOT_LEVEL_THAI: Record<BotLevel, string> = {
  [BotLevel.EASY]: 'ง่าย',
  [BotLevel.MEDIUM]: 'กลาง',
  [BotLevel.HARD]: 'ยาก',
};

export interface BotMove {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  promotion: PieceKind;
}

export interface BotPosition {
  squares: (Piece | null)[][];
  whiteToMove: boolean;
  fide: boolean;
  castle: [boolean, boolean, boolean, boolean];
  epRow: number;
  epCol: number;
  /** Plies since the last capture or pawn move (50-move rule). */
  halfmove?: number;
  /** Position keys of the game so far (including the current position) for repetition awareness. */
  repKeys?: string[];
}

export interface MoveRec {
  white: boolean;
  thinkMs: number;
  auto: boolean;
  bot: boolean;
  capture: boolean;
}

export interface GameRecord {
  endedAt: number;
  durationMs: number;
  local: boolean;
  fide: boolean;
  kind: EndKind;
  side: number; // 1 = white, 0 = black, -1 = null
  p1White: boolean;
  moves: MoveRec[];
  online?: boolean;
  peerName?: string;
}

export type ScreenName =
  | 'SPLASH'
  | 'MENU'
  | 'GAME'
  | 'SETTINGS'
  | 'ABOUT'
  | 'ONLINE_LOBBY'
  | 'CONNECTION_TEST';

export interface OnlineSavedMeta {
  role: 'host' | 'guest';
  sessionId: string;
  peerName: string;
  codeHash: string;
  roomTag: string;
}

export interface MoveNotationEntry {
  ply: number;
  white: boolean;
  san: string;
  capture: boolean;
  check: boolean;
  thinkMs: number;
}

export interface BoardMatchState {
  turnWhite: boolean;
  inCheck: boolean;
  flipped: boolean;
  perspective: boolean;
  plies: number;
  capturedByWhite: PieceKind[];
  capturedByBlack: PieceKind[];
  materialDiff: number;
  history: MoveNotationEntry[];
  canUndo: boolean;
  gameOver: boolean;
  halfmove: number;
}

/** Everything needed to resume an unfinished game after the app is closed. */
export interface SavedGame {
  v: 1;
  savedAt: number;
  botMode: boolean;
  playerWhite: boolean;
  botLevel: BotLevel;
  fide: boolean;
  flipped: boolean;
  elapsedMs: number;
  board: (Piece | null)[][];
  turnWhite: boolean;
  castleRights: [boolean, boolean, boolean, boolean];
  epTarget: [number, number] | null;
  lastFrom: [number, number] | null;
  lastTo: [number, number] | null;
  plies: number;
  halfmove: number;
  posHistory: string[];
  moveLog: MoveRec[];
  notationLog: MoveNotationEntry[];
  capturedByWhite: PieceKind[];
  capturedByBlack: PieceKind[];
  undo: SavedUndo[];
  online?: OnlineSavedMeta;
}

export interface SavedUndo {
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

/** What the board hands to the app on every completed move (the app adds level / elapsed time). */
export type SavedGamePart = Omit<SavedGame, 'v' | 'savedAt' | 'botLevel' | 'elapsedMs'>;
