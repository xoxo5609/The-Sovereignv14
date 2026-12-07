import { Piece } from '../types/game';

type Squares = (Piece | null)[][];

/**
 * Position key used for threefold-repetition detection.
 * Shared by the board (ChessBoardCanvas) and the bot (bot.ts) so both sides agree.
 * In the Sovereign (non-FIDE) variant castling / en passant do not exist, so they are ignored.
 */
export function positionKey(
  squares: Squares,
  whiteToMove: boolean,
  fide: boolean,
  castle: readonly boolean[],
  epRow: number,
  epCol: number
): string {
  let s = '';
  for (let r = 0; r <= 7; r++) {
    const row = squares[r];
    for (let c = 0; c <= 7; c++) {
      const p = row[c];
      s += p === null ? '.' : p.white ? p.kind : p.kind.toLowerCase();
    }
  }
  s += whiteToMove ? 'w' : 'b';
  if (!fide) return s;
  s += castle[0] ? 'K' : '-';
  s += castle[1] ? 'Q' : '-';
  s += castle[2] ? 'k' : '-';
  s += castle[3] ? 'q' : '-';
  // En passant only matters for repetition if a pawn of the side to move can really capture.
  if (epRow >= 0 && epCol >= 0) {
    const capRow = whiteToMove ? epRow + 1 : epRow - 1;
    let possible = false;
    if (capRow >= 0 && capRow <= 7) {
      for (const dc of [-1, 1]) {
        const cc = epCol + dc;
        if (cc < 0 || cc > 7) continue;
        const p = squares[capRow][cc];
        if (p !== null && p.kind === 'P' && p.white === whiteToMove) possible = true;
      }
    }
    if (possible) s += `e${epCol}`;
  }
  return s;
}

/** Dead position: no sequence of legal moves can ever lead to checkmate (FIDE 5.2.2, simplified). */
export function isDeadPosition(squares: Squares): boolean {
  let knights = 0;
  let bishops = 0;
  let other = 0;
  const parity = new Set<number>();
  for (let r = 0; r <= 7; r++) {
    for (let c = 0; c <= 7; c++) {
      const p = squares[r][c];
      if (p === null) continue;
      if (p.kind === 'K') {
        // ok
      } else if (p.kind === 'N') {
        knights++;
      } else if (p.kind === 'B') {
        bishops++;
        parity.add((r + c) % 2);
      } else {
        other++;
      }
    }
  }
  if (other > 0) return false;
  if (knights === 0 && bishops <= 1) return true;
  if (knights === 1 && bishops === 0) return true;
  return knights === 0 && parity.size === 1;
}

/** 50-move rule threshold in plies (50 moves by each side). */
export const FIFTY_MOVE_PLIES = 100;
