import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDiagBlob,
  buildDiagPing,
  buildDiagPong,
  computePingStats,
  evaluatePhase0Criteria,
  formatDiagnosticsReport,
  HeartbeatWatchdog,
  isAggressiveBatteryBrand,
  parseDiagEnvelope,
} from '../../src/net/diagnostics';
import { simpleChecksum } from '../../src/net/crypto';
import { PayloadMap } from '../../src/net/protocol';

test('ping stats and diagnostics packets compute RTT, median, and checksums accurately', () => {
  const stats = computePingStats([40, 120, 80, 60, 200], 5);
  assert.equal(stats.received, 5);
  assert.equal(stats.lost, 0);
  assert.equal(stats.medianRttMs, 80);
  assert.equal(stats.avgRttMs, 100);
  assert.equal(stats.maxRttMs, 200);

  const rawPing = buildDiagPing(7, 'S_DIAG', 123456);
  const decPing = parseDiagEnvelope(rawPing);
  assert.equal(decPing?.t, 'DIAG_PING');

  const rawPong = buildDiagPong(7, 1, 'S_DIAG', 123456);
  const decPong = parseDiagEnvelope(rawPong);
  assert.equal(decPong?.t, 'DIAG_PONG');

  const rawBlob = buildDiagBlob('b1', 3500, 2, 'S_DIAG');
  const decBlob = parseDiagEnvelope(rawBlob);
  assert.equal(decBlob?.t, 'DIAG_BLOB');
  if (decBlob?.t === 'DIAG_BLOB') {
    const p = decBlob.p as PayloadMap['DIAG_BLOB'];
    assert.equal(p.size, 3500);
    assert.equal(simpleChecksum(p.data), p.checksum);
  }
});

test('heartbeat watchdog detects disconnect after 6 seconds and Phase 0 criteria evaluates cleanly', () => {
  const wd = new HeartbeatWatchdog(2000, 6000);
  wd.start(1000);
  assert.equal(wd.check(5000).timedOut, false);
  const tripped = wd.check(7500);
  assert.equal(tripped.timedOut, true);
  assert.equal(tripped.newlyTripped, true);
  assert.equal(wd.check(9000).newlyTripped, false);

  const blobs = Array.from({ length: 20 }, (_, i) => ({
    id: `b${i}`,
    size: 3500,
    ok: true,
    roundTripMs: 90,
  }));
  const ev = evaluatePhase0Criteria({
    pingStats: computePingStats([50, 70, 90, 110, 130], 5),
    blobResults: blobs,
    lastMessageAt: 1000,
    systemDisconnectAt: 7000,
    heartbeatDisconnectAt: 7000,
    disconnectDetectedMs: 6000,
    reconnectDurationMs: 4200,
    screenLockSurvived: true,
    appSwitchSurvived: true,
  });
  assert.deepEqual(ev, {
    pingPass: true,
    blob4kPass: true,
    disconnectDetectPass: true,
    reconnectPass: true,
  });

  assert.equal(isAggressiveBatteryBrand('Xiaomi', 'Redmi'), true);
  assert.equal(isAggressiveBatteryBrand('Google', 'Pixel'), false);

  const report = formatDiagnosticsReport({
    device: null,
    perms: null,
    snap: {
      pingStats: computePingStats([50], 1),
      blobResults: [],
      lastMessageAt: null,
      systemDisconnectAt: null,
      heartbeatDisconnectAt: null,
      disconnectDetectedMs: null,
      reconnectDurationMs: null,
      screenLockSurvived: null,
      appSwitchSurvived: null,
    },
    logs: ['[12:00:00] test line'],
  });
  assert.match(report, /Phase 0/);
  assert.match(report, /test line/);
});
