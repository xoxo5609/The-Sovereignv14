import { BotLevel, BotMove, BotPosition, Piece, PieceKind } from '../types/game';
import { FIFTY_MOVE_PLIES, isDeadPosition, positionKey } from './rules';

const INF = 1_000_000;
const WIN = 100_000;

const PIECE_VALUES: Record<PieceKind, number> = {
  P: 100,
  N: 320,
  B: 335,
  R: 500,
  Q: 900,
  K: 0,
};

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

class SearchStopped extends Error {}

function stopped(deadlineMs: number) {
  if (performance.now() >= deadlineMs) {
    throw new SearchStopped();
  }
}

function pathClear(board: (Piece | null)[][], fr: number, fc: number, tr: number, tc: number): boolean {
  const sr = Math.sign(tr - fr);
  const sc = Math.sign(tc - fc);
  let r = fr + sr;
  let c = fc + sc;
  while (r !== tr || c !== tc) {
    if (board[r][c] !== null) return false;
    r += sr;
    c += sc;
  }
  return true;
}

function pseudoLegal(
  board: (Piece | null)[][],
  piece: Piece,
  fr: number,
  fc: number,
  tr: number,
  tc: number
): boolean {
  const dr = tr - fr;
  const dc = tc - fc;
  if (dr === 0 && dc === 0) return false;
  const target = board[tr][tc];
  if (target !== null && target.white === piece.white) return false;
  const adr = Math.abs(dr);
  const adc = Math.abs(dc);
  switch (piece.kind) {
    case 'P': {
      const dir = piece.white ? -1 : 1;
      if (dc === 0 && target === null && dr === dir) return true;
      if (dc === 0 && target === null && dr === 2 * dir && fr === (piece.white ? 6 : 1)) {
        return board[fr + dir][fc] === null;
      }
      return adc === 1 && dr === dir && target !== null;
    }
    case 'N':
      return (adr === 2 && adc === 1) || (adr === 1 && adc === 2);
    case 'K':
      return Math.max(adr, adc) === 1;
    case 'B':
      return adr === adc && pathClear(board, fr, fc, tr, tc);
    case 'R':
      return (dr === 0 || dc === 0) && pathClear(board, fr, fc, tr, tc);
    case 'Q':
      return (adr === adc || dr === 0 || dc === 0) && pathClear(board, fr, fc, tr, tc);
    default:
      return false;
  }
}

function attacked(board: (Piece | null)[][], r: number, c: number, byWhite: boolean): boolean {
  const pr = byWhite ? r + 1 : r - 1;
  if (pr >= 0 && pr <= 7) {
    for (const dc of [-1, 1]) {
      const pc = c + dc;
      if (pc >= 0 && pc <= 7) {
        const q = board[pr][pc];
        if (q !== null && q.white === byWhite && q.kind === 'P') return true;
      }
    }
  }
  for (const d of KNIGHT_STEPS) {
    const rr = r + d[0];
    const cc = c + d[1];
    if (rr >= 0 && rr <= 7 && cc >= 0 && cc <= 7) {
      const q = board[rr][cc];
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
        const q = board[rr][cc];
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
}

function fideSpecial(
  pos: BotPosition,
  piece: Piece,
  fr: number,
  fc: number,
  tr: number,
  tc: number
): boolean {
  const board = pos.squares;
  const dr = tr - fr;
  const dc = tc - fc;
  if (piece.kind === 'P') {
    const dir = piece.white ? -1 : 1;
    if (pos.epRow < 0 || tr !== pos.epRow || tc !== pos.epCol || dr !== dir || Math.abs(dc) !== 1) {
      return false;
    }
    const victim = board[fr][tc];
    return board[tr][tc] === null && victim !== null && victim.kind === 'P' && victim.white !== piece.white;
  }
  if (piece.kind === 'K' && dr === 0 && Math.abs(dc) === 2) {
    const home = piece.white ? 7 : 0;
    if (fr !== home || fc !== 4) return false;
    const base = piece.white ? 0 : 2;
    const kingSide = dc > 0;
    if (!pos.castle[kingSide ? base : base + 1]) return false;
    const rook = board[home][kingSide ? 7 : 0];
    if (rook === null || rook.kind !== 'R' || rook.white !== piece.white) return false;
    const between = kingSide ? [5, 6] : [1, 2, 3];
    for (const c of between) if (board[home][c] !== null) return false;
    const passing = kingSide ? [4, 5, 6] : [4, 3, 2];
    for (const c of passing) if (attacked(board, home, c, !piece.white)) return false;
    return true;
  }
  return false;
}

function findKing(pos: BotPosition, white: boolean): [number, number] | null {
  for (let r = 0; r <= 7; r++) {
    for (let c = 0; c <= 7; c++) {
      const p = pos.squares[r][c];
      if (p !== null && p.white === white && p.kind === 'K') return [r, c];
    }
  }
  return null;
}

function hasKing(pos: BotPosition, white: boolean): boolean {
  return findKing(pos, white) !== null;
}

function onlyKings(pos: BotPosition): boolean {
  let count = 0;
  for (let r = 0; r <= 7; r++) {
    for (let c = 0; c <= 7; c++) {
      const p = pos.squares[r][c];
      if (p === null) continue;
      count++;
      if (p.kind !== 'K') return false;
    }
  }
  return count === 2;
}

function deadPosition(pos: BotPosition): boolean {
  return isDeadPosition(pos.squares);
}

function isSquareAttacked(pos: BotPosition, r: number, c: number, byWhite: boolean): boolean {
  for (let fr = 0; fr <= 7; fr++) {
    for (let fc = 0; fc <= 7; fc++) {
      const piece = pos.squares[fr][fc];
      if (piece !== null && piece.white === byWhite && pseudoLegal(pos.squares, piece, fr, fc, r, c)) {
        return true;
      }
    }
  }
  return false;
}

function apply(pos: BotPosition, move: BotMove): BotPosition {
  const next: (Piece | null)[][] = pos.squares.map((row) => row.slice());
  const piece = next[move.fromRow][move.fromCol];
  const target = next[move.toRow][move.toCol];
  const isPawn = piece !== null && piece.kind === 'P';
  const epCapture = isPawn && move.toCol !== move.fromCol && target === null;
  const halfmove = isPawn || target !== null || epCapture ? 0 : (pos.halfmove ?? 0) + 1;
  next[move.fromRow][move.fromCol] = null;
  next[move.toRow][move.toCol] =
    piece !== null && piece.kind === 'P' && (move.toRow === 0 || move.toRow === 7)
      ? { white: piece.white, kind: 'Q' }
      : piece;

  if (!pos.fide) {
    return {
      squares: next,
      whiteToMove: !pos.whiteToMove,
      fide: false,
      castle: [false, false, false, false],
      epRow: -1,
      epCol: -1,
      halfmove,
    };
  }

  const rights: [boolean, boolean, boolean, boolean] = [...pos.castle];
  let epR = -1;
  let epC = -1;
  if (piece !== null) {
    if (piece.kind === 'P') {
      if (move.toCol !== move.fromCol && target === null) {
        next[move.fromRow][move.toCol] = null;
      }
      if (Math.abs(move.toRow - move.fromRow) === 2) {
        epR = (move.fromRow + move.toRow) / 2;
        epC = move.fromCol;
      }
    }
    if (piece.kind === 'K') {
      const base = piece.white ? 0 : 2;
      rights[base] = false;
      rights[base + 1] = false;
      if (Math.abs(move.toCol - move.fromCol) === 2) {
        const row = move.toRow;
        if (move.toCol === 6) {
          next[row][5] = next[row][7];
          next[row][7] = null;
        } else {
          next[row][3] = next[row][0];
          next[row][0] = null;
        }
      }
    }
  }
  for (const [r, c] of [
    [move.fromRow, move.fromCol],
    [move.toRow, move.toCol],
  ]) {
    if (r === 7 && c === 7) rights[0] = false;
    else if (r === 7 && c === 0) rights[1] = false;
    else if (r === 0 && c === 7) rights[2] = false;
    else if (r === 0 && c === 0) rights[3] = false;
  }

  return {
    squares: next,
    whiteToMove: !pos.whiteToMove,
    fide: true,
    castle: rights,
    epRow: epR,
    epCol: epC,
    halfmove,
  };
}

function moves(pos: BotPosition): BotMove[] {
  const out: BotMove[] = [];
  for (let r = 0; r <= 7; r++) {
    for (let c = 0; c <= 7; c++) {
      const piece = pos.squares[r][c];
      if (piece === null || piece.white !== pos.whiteToMove) continue;
      for (let tr = 0; tr <= 7; tr++) {
        for (let tc = 0; tc <= 7; tc++) {
          if (pseudoLegal(pos.squares, piece, r, c, tr, tc)) {
            out.push({ fromRow: r, fromCol: c, toRow: tr, toCol: tc, promotion: 'Q' });
          }
        }
      }
    }
  }
  return out;
}

function fideMoves(pos: BotPosition): BotMove[] {
  const out: BotMove[] = [];
  const white = pos.whiteToMove;
  for (let r = 0; r <= 7; r++) {
    for (let c = 0; c <= 7; c++) {
      const piece = pos.squares[r][c];
      if (piece === null || piece.white !== white) continue;
      for (let tr = 0; tr <= 7; tr++) {
        for (let tc = 0; tc <= 7; tc++) {
          if (!(pseudoLegal(pos.squares, piece, r, c, tr, tc) || fideSpecial(pos, piece, r, c, tr, tc))) {
            continue;
          }
          const move: BotMove = { fromRow: r, fromCol: c, toRow: tr, toCol: tc, promotion: 'Q' };
          const next = apply(pos, move);
          const king = findKing(next, white);
          if (king === null) continue;
          if (!attacked(next.squares, king[0], king[1], !white)) {
            out.push(move);
          }
        }
      }
    }
  }
  return out;
}

function genMoves(pos: BotPosition): BotMove[] {
  return pos.fide ? fideMoves(pos) : moves(pos);
}

function evaluate(pos: BotPosition, botWhite: boolean): number {
  let score = 0;
  let botMaterial = 0;
  let enemyMaterial = 0;
  let nonPawnMaterial = 0;
  let botKing: [number, number] | null = null;
  let enemyKing: [number, number] | null = null;
  for (let r = 0; r <= 7; r++) {
    for (let c = 0; c <= 7; c++) {
      const p = pos.squares[r][c];
      if (p === null) continue;
      const mine = p.white === botWhite;
      const sign = mine ? 1 : -1;
      const material = PIECE_VALUES[p.kind] ?? 0;
      if (p.kind === 'K') {
        if (mine) botKing = [r, c];
        else enemyKing = [r, c];
        continue; // king placement is scored below (depends on the game phase)
      }
      if (mine) botMaterial += material;
      else enemyMaterial += material;
      if (p.kind !== 'P') nonPawnMaterial += material;
      const center = 3.5 - Math.abs(r - 3.5) + (3.5 - Math.abs(c - 3.5));
      let positional = 0;
      switch (p.kind) {
        case 'P': {
          const advance = p.white ? 6 - r : r - 1;
          positional = advance * 7 + Math.trunc(center * 2);
          break;
        }
        case 'N':
          positional = Math.trunc(center * 9);
          break;
        case 'B':
          positional = Math.trunc(center * 6);
          break;
        case 'Q':
          positional = Math.trunc(center * 3);
          break;
        case 'R':
          positional = Math.trunc(center * 2);
          break;
      }
      score += sign * (material + positional);
    }
  }

  const centerOf = (k: [number, number]) => 3.5 - Math.abs(k[0] - 3.5) + (3.5 - Math.abs(k[1] - 3.5));
  // FIDE endgames: kings should come to the centre, and the stronger side must drive the weaker king to the edge.
  const endgame = pos.fide && nonPawnMaterial <= 1500;
  if (botKing !== null) {
    const cb = centerOf(botKing);
    score += endgame ? Math.trunc(cb * 8) : -Math.trunc(cb * 3);
  }
  if (enemyKing !== null) {
    const ce = centerOf(enemyKing);
    score -= endgame ? Math.trunc(ce * 8) : -Math.trunc(ce * 3);
  }
  if (endgame && botKing !== null && enemyKing !== null) {
    const lead = botMaterial - enemyMaterial;
    const dist = Math.abs(botKing[0] - enemyKing[0]) + Math.abs(botKing[1] - enemyKing[1]);
    if (lead >= 300) {
      score += Math.trunc((6 - centerOf(enemyKing)) * 14) + (14 - dist) * 7;
    } else if (lead <= -300) {
      score -= Math.trunc((6 - centerOf(botKing)) * 14) + (14 - dist) * 7;
    }
  }

  if (!pos.fide) {
    if (botKing !== null && isSquareAttacked(pos, botKing[0], botKing[1], !botWhite)) score -= 1400;
    if (enemyKing !== null && isSquareAttacked(pos, enemyKing[0], enemyKing[1], botWhite)) score += 1400;
  }
  return score;
}

function movePriority(pos: BotPosition, move: BotMove): number {
  const target = pos.squares[move.toRow][move.toCol];
  const mover = pos.squares[move.fromRow][move.fromCol];
  if (target?.kind === 'K') return 100_000;
  const capture =
    target === null ? 0 : (PIECE_VALUES[target.kind] ?? 0) * 10 - (mover ? PIECE_VALUES[mover.kind] ?? 0 : 0);
  const promotion = mover?.kind === 'P' && (move.toRow === 0 || move.toRow === 7) ? 800 : 0;
  const center = 3 - Math.abs(move.toRow * 2 - 7) + (3 - Math.abs(move.toCol * 2 - 7));
  return capture + promotion + center;
}

function ordered(pos: BotPosition, candidates: BotMove[]): BotMove[] {
  return [...candidates].sort((a, b) => movePriority(pos, b) - movePriority(pos, a));
}

interface SearchCtx {
  /** How many times each position has occurred in the game + current search path. */
  counts: Map<string, number>;
  deadline: number;
  botWhite: boolean;
}

function keyOf(pos: BotPosition): string {
  return positionKey(pos.squares, pos.whiteToMove, pos.fide, pos.castle, pos.epRow, pos.epCol);
}

/** Returns a score if the position is already decided, otherwise null. */
function terminalScore(pos: BotPosition, botWhite: boolean, ply: number): number | null {
  if (pos.fide) {
    if (deadPosition(pos)) return 0;
  } else {
    const ownKing = hasKing(pos, botWhite);
    const enemyKing = hasKing(pos, !botWhite);
    if (!ownKing) return -WIN + ply;
    if (!enemyKing) return WIN - ply;
    if (onlyKings(pos)) return 0;
  }
  if ((pos.halfmove ?? 0) >= FIFTY_MOVE_PLIES) return 0;
  return null;
}

function noMovesScore(pos: BotPosition, botWhite: boolean, ply: number): number {
  if (!pos.fide) return 0;
  const k = findKing(pos, pos.whiteToMove);
  const checked = k !== null && attacked(pos.squares, k[0], k[1], !pos.whiteToMove);
  if (!checked) return 0;
  return pos.whiteToMove === botWhite ? -WIN + ply : WIN - ply;
}

function isCapture(pos: BotPosition, move: BotMove): boolean {
  if (pos.squares[move.toRow][move.toCol] !== null) return true;
  const mover = pos.squares[move.fromRow][move.fromCol];
  return mover !== null && mover.kind === 'P' && move.toCol !== move.fromCol;
}

const MAX_Q_DEPTH = 4;

/** Quiescence search: keep resolving captures so the bot does not stop in the middle of an exchange. */
function quiesce(
  pos: BotPosition,
  alphaIn: number,
  betaIn: number,
  ctx: SearchCtx,
  ply: number,
  qDepth: number
): number {
  stopped(ctx.deadline);
  const term = terminalScore(pos, ctx.botWhite, ply);
  if (term !== null) return term;

  const standPat = evaluate(pos, ctx.botWhite);
  if (qDepth <= 0) return standPat;

  const maximizing = pos.whiteToMove === ctx.botWhite;
  let alpha = alphaIn;
  let beta = betaIn;
  let best = standPat;
  if (maximizing) {
    if (best >= beta) return best;
    if (best > alpha) alpha = best;
  } else {
    if (best <= alpha) return best;
    if (best < beta) beta = best;
  }

  const all = genMoves(pos);
  if (all.length === 0) return noMovesScore(pos, ctx.botWhite, ply);
  const caps = ordered(
    pos,
    all.filter((m) => isCapture(pos, m))
  );
  for (const move of caps) {
    const value = quiesce(apply(pos, move), alpha, beta, ctx, ply + 1, qDepth - 1);
    if (maximizing) {
      if (value > best) best = value;
      if (best > alpha) alpha = best;
    } else {
      if (value < best) best = value;
      if (best < beta) beta = best;
    }
    if (beta <= alpha) break;
  }
  return best;
}

function search(
  pos: BotPosition,
  depth: number,
  alphaIn: number,
  betaIn: number,
  ctx: SearchCtx,
  ply: number
): number {
  stopped(ctx.deadline);
  const term = terminalScore(pos, ctx.botWhite, ply);
  if (term !== null) return term;

  // Repetition: a position that already occurred (in the game or on this search path) counts as a draw.
  const key = keyOf(pos);
  const seen = ctx.counts.get(key) ?? 0;
  if (seen >= 1) return 0;

  if (depth <= 0) return quiesce(pos, alphaIn, betaIn, ctx, ply, MAX_Q_DEPTH);

  const candidates = ordered(pos, genMoves(pos));
  if (candidates.length === 0) return noMovesScore(pos, ctx.botWhite, ply);

  ctx.counts.set(key, seen + 1);
  try {
    const maximizing = pos.whiteToMove === ctx.botWhite;
    let alpha = alphaIn;
    let beta = betaIn;
    if (maximizing) {
      let best = -INF;
      for (const move of candidates) {
        const value = search(apply(pos, move), depth - 1, alpha, beta, ctx, ply + 1);
        if (value > best) best = value;
        if (best > alpha) alpha = best;
        if (beta <= alpha) break;
      }
      return best;
    }
    let best = INF;
    for (const move of candidates) {
      const value = search(apply(pos, move), depth - 1, alpha, beta, ctx, ply + 1);
      if (value < best) best = value;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  } finally {
    if (seen === 0) ctx.counts.delete(key);
    else ctx.counts.set(key, seen);
  }
}

function sameMove(a: BotMove, b: BotMove): boolean {
  return a.fromRow === b.fromRow && a.fromCol === b.fromCol && a.toRow === b.toRow && a.toCol === b.toCol;
}

/** Searches every root move to a fixed depth. Throws SearchStopped if time runs out mid-way. */
function rootSearch(pos: BotPosition, depth: number, ctx: SearchCtx, rootMoves: BotMove[]): { move: BotMove; score: number } {
  let alpha = -INF;
  const beta = INF;
  let bestScore = -INF;
  let bestMove = rootMoves[0];
  for (const move of rootMoves) {
    stopped(ctx.deadline);
    const score = search(apply(pos, move), depth - 1, alpha, beta, ctx, 1);
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
    if (bestScore > alpha) alpha = bestScore;
  }
  return { move: bestMove, score: bestScore };
}

const LEVEL_BUDGET_MS: Record<BotLevel, number> = {
  [BotLevel.EASY]: 0,
  [BotLevel.MEDIUM]: 450,
  [BotLevel.HARD]: 1600,
};
const LEVEL_MAX_DEPTH: Record<BotLevel, number> = {
  [BotLevel.EASY]: 0,
  [BotLevel.MEDIUM]: 3,
  [BotLevel.HARD]: 8,
};

export const BotEngine = {
  /**
   * Picks a move. MEDIUM/HARD use iterative deepening: if time runs out in the middle of a depth,
   * the best move of the last COMPLETED depth is used (never a half-searched result).
   * `maxSearchMs` optionally overrides the per-level time budget.
   */
  chooseMove(start: BotPosition, level: BotLevel, botWhite: boolean, maxSearchMs?: number): BotMove | null {
    if (start.whiteToMove !== botWhite) return null;
    const rootMoves = genMoves(start);
    if (rootMoves.length === 0) return null;

    if (level === BotLevel.EASY) {
      const captures = rootMoves.filter((m) => start.squares[m.toRow][m.toCol] !== null);
      const candidates = captures.length > 0 ? captures : rootMoves;
      return candidates[Math.floor(Math.random() * candidates.length)];
    }

    const budget = Math.max(50, maxSearchMs ?? LEVEL_BUDGET_MS[level]);
    const counts = new Map<string, number>();
    for (const k of start.repKeys ?? []) counts.set(k, (counts.get(k) ?? 0) + 1);
    // The root position itself must not count as a "repetition" of itself.
    counts.delete(keyOf(start));
    const rootSeen = (start.repKeys ?? []).filter((k) => k === keyOf(start)).length;
    if (rootSeen > 1) counts.set(keyOf(start), rootSeen - 1);

    let ordering = ordered(start, rootMoves);
    let best = ordering[0];
    const t0 = performance.now();
    const maxDepth = LEVEL_MAX_DEPTH[level];

    for (let depth = 1; depth <= maxDepth; depth++) {
      // Depth 1 always finishes (it is nearly instant); deeper iterations stop at the deadline.
      const ctx: SearchCtx = {
        counts: new Map(counts),
        deadline: depth === 1 ? Number.POSITIVE_INFINITY : t0 + budget,
        botWhite,
      };
      try {
        const res = rootSearch(start, depth, ctx, ordering);
        best = res.move;
        // Search the previous best move first next iteration.
        ordering = [best, ...ordering.filter((m) => !sameMove(m, best))];
        if (Math.abs(res.score) >= WIN - 100) break; // forced win/loss found
      } catch (e) {
        if (e instanceof SearchStopped) break;
        throw e;
      }
      // Not enough time left for another, deeper iteration.
      if (performance.now() - t0 > budget * 0.55) break;
    }
    return best;
  },
};
