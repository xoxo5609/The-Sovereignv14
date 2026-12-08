import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeEnvelope,
  encodeEnvelope,
  PeerGuard,
  PROTOCOL_APP_ID,
  PROTOCOL_VERSION,
} from '../../src/net/protocol';
import { formatAdName, MAX_PAYLOAD_BYTES, parseAdName } from '../../src/net/transport';
import { computeRoomTag, deriveCodeHash, generateRoomCode } from '../../src/net/crypto';

test('advertising name formats and parses cleanly without exposing room code', () => {
  const code = generateRoomCode(6);
  assert.match(code, /^\d{6}$/);
  const tag = computeRoomTag(code);
  const ad = formatAdName('ผู้เล่น|ไทย<script>', tag);
  assert.ok(!ad.includes(code));
  const parsed = parseAdName(ad);
  assert.equal(parsed.isSovereign, true);
  assert.equal(parsed.roomTag, tag);
  assert.ok(!parsed.displayName.includes('<'));
  assert.ok(!parsed.displayName.includes('|'));
  assert.notEqual(deriveCodeHash(code), code);
});

test('protocol rejects malformed, oversized, and out-of-range envelopes', () => {
  const validRaw = encodeEnvelope({
    v: PROTOCOL_VERSION,
    t: 'MOVE',
    n: 1,
    sid: 'S123',
    p: { from: [6, 4], to: [4, 4], ply: 1, key: 'k1', thinkMs: 500, auto: false },
  });
  assert.equal(decodeEnvelope(validRaw)?.t, 'MOVE');

  assert.equal(decodeEnvelope('{bad json'), null);
  assert.equal(
    decodeEnvelope(JSON.stringify({ v: 99, t: 'PING', n: 1, sid: 'S1', p: { t: 1 } })),
    null
  );
  assert.equal(
    decodeEnvelope(
      JSON.stringify({
        v: 1,
        t: 'MOVE',
        n: 1,
        sid: 'S1',
        p: { from: [9, 0], to: [4, 4], ply: 1, key: 'k', thinkMs: 0, auto: false },
      })
    ),
    null
  );

  // Oversized payload > 4KB fails encode & decode
  assert.throws(() =>
    encodeEnvelope({
      v: 1,
      t: 'DIAG_BLOB',
      n: 1,
      sid: 'S1',
      p: { id: 'x', size: MAX_PAYLOAD_BYTES + 100, checksum: 'abcd', data: 'a'.repeat(MAX_PAYLOAD_BYTES + 100) },
    })
  );
  assert.equal(decodeEnvelope('{"v":1,"t":"PING","n":1,"sid":"S1","p":{"t":1},"pad":"' + 'x'.repeat(5000) + '"}'), null);
});

test('PeerGuard deduplicates sequence numbers, spots gaps, and disconnects after >5 bad frames', () => {
  const guard = new PeerGuard(5, 20);
  const m1 = encodeEnvelope({ v: 1, t: 'HELLO', n: 1, sid: 'S1', p: { app: PROTOCOL_APP_ID, proto: 1, name: 'A' } });
  const m3 = encodeEnvelope({ v: 1, t: 'PING', n: 3, sid: 'S1', p: { t: 100 } });

  const r1 = guard.ingest(m1, 1000);
  assert.equal(r1.status, 'ok');
  if (r1.status === 'ok') assert.equal(r1.gap, false);

  const dup = guard.ingest(m1, 1010);
  assert.equal(dup.status, 'duplicate');

  const r3 = guard.ingest(m3, 1020);
  assert.equal(r3.status, 'ok');
  if (r3.status === 'ok') assert.equal(r3.gap, true);

  for (let i = 1; i <= 5; i++) {
    const bad = guard.ingest('not-json', 2000 + i);
    assert.equal(bad.status, 'malformed');
    if (bad.status === 'malformed') assert.equal(bad.disconnect, false);
  }
  const sixth = guard.ingest('not-json', 2010);
  assert.equal(sixth.status, 'malformed');
  if (sixth.status === 'malformed') assert.equal(sixth.disconnect, true);
});
