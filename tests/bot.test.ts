import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BotEngine } from '../src/engine/bot';
import { positionKey } from '../src/engine/rules';
import { BotLevel, BotMove, BotPosition, Piece, PieceKind } from '../src/types/game';

type Board = (Piece | null)[][];
function pos(pieces: Record<string, string>, whiteToMove: boolean): BotPosition {
  const b: Board = Array.from({ length: 8 }, () => Array<Piece | null>(8).fill(null));
  for (const [sq, ch] of Object.entries(pieces)) {
    b[8 - Number(sq[1])][sq.charCodeAt(0) - 97] = { white: ch === ch.toUpperCase(), kind: ch.toUpperCase() as PieceKind };
  }
  return { squares: b, whiteToMove, fide: true, castle: [false, false, false, false], epRow: -1, epCol: -1, halfmove: 0, repKeys: [] };
}
const name = (m: BotMove) =>
  `${String.fromCharCode(97 + m.fromCol)}${8 - m.fromRow}${String.fromCharCode(97 + m.toCol)}${8 - m.toRow}`;

test('HARD finds back-rank mate in one', () => {
  const p = pos({ g1: 'K', a1: 'R', f2: 'P', g2: 'P', h2: 'P', g8: 'k', f7: 'p', g7: 'p', h7: 'p' }, true);
  assert.equal(name(BotEngine.chooseMove(p, BotLevel.HARD, true, 400)!), 'a1a8');
});

test('MEDIUM and HARD take a free queen', () => {
  const p = pos({ g1: 'K', a1: 'R', g8: 'k', a8: 'q', h7: 'p' }, true);
  assert.equal(name(BotEngine.chooseMove(p, BotLevel.MEDIUM, true)!), 'a1a8');
  assert.equal(name(BotEngine.chooseMove(p, BotLevel.HARD, true, 400)!), 'a1a8');
});

test('quiescence: queen does not grab a pawn that is defended by a pawn', () => {
  const p = pos({ g1: 'K', d1: 'Q', d5: 'p', e6: 'p', g8: 'k', a7: 'p' }, true);
  assert.notEqual(name(BotEngine.chooseMove(p, BotLevel.HARD, true, 400)!), 'd1d5');
});

test('returns null when it is not the bot turn or there are no moves', () => {
  assert.equal(BotEngine.chooseMove(pos({ e1: 'K', e8: 'k' }, false), BotLevel.HARD, true, 100), null);
  // stalemate: black Ka8, white Qb6 + Kc7? (black to move, no legal moves)
  const stale = pos({ a8: 'k', c7: 'K', b6: 'Q' }, false);
  assert.equal(BotEngine.chooseMove(stale, BotLevel.HARD, false, 100), null);
});

test('HARD converts K+R vs K to checkmate (no wandering into repetition / 50-move draw)', () => {
  let cur = pos({ e1: 'K', a1: 'R', e8: 'k' }, true);
  const keys = [positionKey(cur.squares, true, true, cur.castle, -1, -1)];
  let mated = false;
  for (let ply = 0; ply < 90; ply++) {
    cur.repKeys = [...keys];
    const m = BotEngine.chooseMove(cur, cur.whiteToMove ? BotLevel.HARD : BotLevel.EASY, cur.whiteToMove, 250);
    if (!m) {
      mated = !cur.whiteToMove; // black has no moves and the rook-side won (rook never lost below)
      break;
    }
    const b = cur.squares.map((r) => r.slice());
    const target = b[m.toRow][m.toCol];
    assert.ok(!(target && target.kind === 'R'), 'rook must not be lost');
    const pc = b[m.fromRow][m.fromCol]!;
    b[m.toRow][m.toCol] = pc;
    b[m.fromRow][m.fromCol] = null;
    const hm = pc.kind === 'P' || target ? 0 : (cur.halfmove ?? 0) + 1;
    cur = { squares: b, whiteToMove: !cur.whiteToMove, fide: true, castle: [false, false, false, false], epRow: -1, epCol: -1, halfmove: hm };
    const k = positionKey(cur.squares, cur.whiteToMove, true, cur.castle, -1, -1);
    keys.push(k);
    assert.ok(keys.filter((x) => x === k).length < 3, 'threefold repetition reached');
    assert.ok(hm < 100, '50-move rule reached');
  }
  assert.ok(mated, 'bot should have delivered mate');
});
