import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDeadPosition, positionKey } from '../src/engine/rules';
import { Piece, PieceKind } from '../src/types/game';

type Board = (Piece | null)[][];
const empty = (): Board => Array.from({ length: 8 }, () => Array<Piece | null>(8).fill(null));
function put(b: Board, sq: string, ch: string) {
  b[8 - Number(sq[1])][sq.charCodeAt(0) - 97] = { white: ch === ch.toUpperCase(), kind: ch.toUpperCase() as PieceKind };
}
function board(pieces: Record<string, string>): Board {
  const b = empty();
  for (const [sq, ch] of Object.entries(pieces)) put(b, sq, ch);
  return b;
}
const NO_RIGHTS = [false, false, false, false];

test('same position gives the same key, side to move changes it', () => {
  const b = board({ e1: 'K', e8: 'k', a1: 'R' });
  const a = positionKey(b, true, true, NO_RIGHTS, -1, -1);
  assert.equal(a, positionKey(board({ e1: 'K', e8: 'k', a1: 'R' }), true, true, NO_RIGHTS, -1, -1));
  assert.notEqual(a, positionKey(b, false, true, NO_RIGHTS, -1, -1));
});

test('castling rights change the key in FIDE mode but are ignored in Sovereign mode', () => {
  const b = board({ e1: 'K', e8: 'k', h1: 'R' });
  assert.notEqual(
    positionKey(b, true, true, [true, false, false, false], -1, -1),
    positionKey(b, true, true, NO_RIGHTS, -1, -1)
  );
  assert.equal(
    positionKey(b, true, false, [true, true, true, true], -1, -1),
    positionKey(b, true, false, NO_RIGHTS, -1, -1)
  );
});

test('en passant only matters when a pawn can really capture', () => {
  // white pawn on e5 next to black pawn d5 that just moved d7-d5 -> target d6
  const withPawn = board({ e1: 'K', e8: 'k', e5: 'P', d5: 'p' });
  const noEp = positionKey(withPawn, true, true, NO_RIGHTS, -1, -1);
  assert.notEqual(positionKey(withPawn, true, true, NO_RIGHTS, 2, 3), noEp);
  // no white pawn next to d5 -> en passant square is irrelevant
  const lonely = board({ e1: 'K', e8: 'k', d5: 'p' });
  assert.equal(
    positionKey(lonely, true, true, NO_RIGHTS, 2, 3),
    positionKey(lonely, true, true, NO_RIGHTS, -1, -1)
  );
});

test('dead positions', () => {
  assert.equal(isDeadPosition(board({ e1: 'K', e8: 'k' })), true);
  assert.equal(isDeadPosition(board({ e1: 'K', e8: 'k', c3: 'N' })), true);
  assert.equal(isDeadPosition(board({ e1: 'K', e8: 'k', c3: 'B' })), true);
  assert.equal(isDeadPosition(board({ e1: 'K', e8: 'k', c1: 'B', f8: 'b' })), true); // same-colour bishops
  assert.equal(isDeadPosition(board({ e1: 'K', e8: 'k', c1: 'B', c8: 'b' })), false); // opposite colours: not dead (kept as in the original rules)
  assert.equal(isDeadPosition(board({ e1: 'K', e8: 'k', a2: 'P' })), false);
  assert.equal(isDeadPosition(board({ e1: 'K', e8: 'k', a1: 'R' })), false);
});
