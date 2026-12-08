import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryTransportPair } from '../../src/net/memoryTransport';
import { encodeEnvelope } from '../../src/net/protocol';
import { OnlineSession, ResumeBoardInfo } from '../../src/net/session';
import { BotLevel, SavedGame } from '../../src/types/game';

const flush = (ms = 25) => new Promise((r) => setTimeout(r, ms));

const back = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'] as const;
function makeSnapshot(plies = 2): SavedGame {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null)) as SavedGame['board'];
  for (let c = 0; c < 8; c++) {
    board[0][c] = { white: false, kind: back[c] };
    board[1][c] = { white: false, kind: 'P' };
    board[6][c] = { white: true, kind: 'P' };
    board[7][c] = { white: true, kind: back[c] };
  }
  return {
    v: 1,
    savedAt: Date.now(),
    botMode: false,
    playerWhite: true,
    botLevel: BotLevel.MEDIUM,
    fide: false,
    flipped: false,
    elapsedMs: 5000,
    board,
    turnWhite: plies % 2 === 0,
    castleRights: [true, true, true, true],
    epTarget: null,
    lastFrom: [6, 4],
    lastTo: [4, 4],
    plies,
    halfmove: 0,
    posHistory: ['k0', 'k1'],
    moveLog: [],
    notationLog: [],
    capturedByWhite: [],
    capturedByBlack: [],
    undo: [],
  };
}

test('full handshake, move sync, swap, undo, and draw work between host and guest', async () => {
  const [tHost, tGuest] = createMemoryTransportPair(0);
  const events: string[] = [];
  let guestMovesApplied = 0;
  let forceGuestMismatch = false;

  const host = new OnlineSession(tHost, {
    onStartMatch: () => events.push('host_start'),
    onIncomingMove: (m) => ({ ok: true, key: m.key }),
    onConfigSynced: (cfg) => events.push(`host_cfg:${cfg.hostWhite}`),
    onRemoteUndo: () => {
      events.push('host_undo');
      return true;
    },
    onRemoteDrawAccepted: () => events.push('host_draw'),
  });
  const guest = new OnlineSession(tGuest, {
    onStartMatch: () => events.push('guest_start'),
    onIncomingMove: (m) => {
      if (forceGuestMismatch) return { ok: false, key: 'mismatch' };
      guestMovesApplied++;
      return { ok: true, key: m.key };
    },
    onConfigSynced: (cfg) => events.push(`guest_cfg:${cfg.hostWhite}`),
    onRemoteUndo: () => {
      events.push('guest_undo');
      return true;
    },
    onRemoteDrawAccepted: () => events.push('guest_draw'),
  });

  try {
    await host.hostRoom('โฮสต์');
    await guest.startDiscovering('เพื่อน');
    await flush();

    const list = guest.getSnapshot().endpoints;
    assert.equal(list.length, 1);
    assert.equal(list[0].displayName, 'โฮสต์');

    const ok = await guest.joinRoom(list[0].endpointId, host.getSnapshot().roomCode);
    assert.equal(ok, true);
    await flush(35);

    assert.equal(host.getSnapshot().phase, 'LOBBY_READY');
    assert.equal(guest.getSnapshot().phase, 'LOBBY_READY');

    guest.toggleReady(true);
    host.startMatch();
    await flush(25);

    assert.equal(host.getSnapshot().phase, 'ACTIVE');
    assert.equal(guest.getSnapshot().phase, 'ACTIVE');
    assert.ok(events.includes('host_start'));
    assert.ok(events.includes('guest_start'));

    // Host commits move 1 (white e2-e4)
    host.sendCommittedMove({
      from: [6, 4],
      to: [4, 4],
      ply: 1,
      key: 'pos_ply_1',
      thinkMs: 420,
      auto: false,
    });
    await flush(25);
    assert.equal(guestMovesApplied, 1);

    // Guest rejects wrong move key -> triggers SNAPSHOT_REQ instead of ACK
    forceGuestMismatch = true;
    host.sendCommittedMove({
      from: [6, 3],
      to: [4, 3],
      ply: 2,
      key: 'pos_ply_2',
      thinkMs: 300,
      auto: false,
    });
    await flush(25);
    assert.ok(tGuest.sentRaw.some((r) => r.includes('"SNAPSHOT_REQ"')));

    // Swap sides & Undo & Draw
    host.requestSwapSides();
    await flush(20);
    assert.equal(guest.getSnapshot().incomingRequest?.kind, 'SWAP');
    guest.respondIncomingRequest(true);
    await flush(20);
    assert.equal(host.getSnapshot().config.hostWhite, false);
    assert.equal(guest.getSnapshot().config.hostWhite, false);

    guest.requestUndo();
    await flush(20);
    host.respondIncomingRequest(true);
    await flush(20);
    assert.ok(events.includes('host_undo'));
    assert.ok(events.includes('guest_undo'));

    host.offerDraw();
    await flush(20);
    guest.respondIncomingRequest(true);
    await flush(20);
    assert.ok(events.includes('host_draw'));
    assert.ok(events.includes('guest_draw'));
  } finally {
    host.destroy();
    guest.destroy();
  }
});

test('wrong PIN triggers lockout after 5 attempts and version mismatch rejects connection', async () => {
  const [tHost, tGuest] = createMemoryTransportPair(0);
  const host = new OnlineSession(tHost);
  const guest = new OnlineSession(tGuest);

  try {
    await host.hostRoom('A');
    await guest.startDiscovering('B');
    await flush();

    const correct = host.getSnapshot().roomCode;
    const wrong = correct === '000000' ? '111111' : '000000';

    for (let i = 0; i < 5; i++) {
      const ep = guest.getSnapshot().endpoints[0]?.endpointId ?? tHost.id;
      await guest.joinRoom(ep, wrong, 100000 + i * 10);
      await flush(30);
    }

    const snap = guest.getSnapshot();
    assert.equal(snap.wrongAttempts, 5);
    assert.ok(snap.lockoutUntilMs > Date.now());
    const blocked = await guest.joinRoom(tHost.id, correct, Date.now());
    assert.equal(blocked, false);
    assert.match(guest.getSnapshot().error ?? '', /30 วินาที/);

    // Version mismatch check
    tHost.injectIncomingRaw(
      encodeEnvelope({
        v: 1,
        t: 'HELLO',
        n: 99,
        sid: 'S99',
        p: { app: 'the-sovereign', proto: 99, name: 'OldApp' },
      })
    );
    await flush(20);
    assert.match(host.getSnapshot().error ?? '', /เวอร์ชันแอปไม่ตรงกัน/);
  } finally {
    host.destroy();
    guest.destroy();
  }
});

test('disconnect pauses game and reconnect reconciles 0-ply and >1-ply differences', async () => {
  const [tHost, tGuest] = createMemoryTransportPair(0);
  let hostResume: ResumeBoardInfo = { plies: 4, posKey: 'k4' };
  let guestResume: ResumeBoardInfo = { plies: 4, posKey: 'k4' };
  let snapshotApplied = false;

  const host = new OnlineSession(tHost, {
    onGetResumeState: () => hostResume,
    onGetSnapshot: () => makeSnapshot(hostResume.plies),
  });
  const guest = new OnlineSession(tGuest, {
    onGetResumeState: () => guestResume,
    onIncomingMove: (m) => {
      guestResume = { plies: m.ply, posKey: m.key };
      return { ok: true, key: m.key };
    },
    onApplySnapshot: (g) => {
      snapshotApplied = true;
      guestResume = { plies: g.plies, posKey: 'k_snap' };
      return true;
    },
  });

  try {
    await host.hostRoom('Host');
    await guest.startDiscovering('Guest');
    await flush();
    await guest.joinRoom(tHost.id, host.getSnapshot().roomCode);
    await flush(30);
    host.startMatch();
    await flush(20);

    // Disable host bluetooth briefly to observe PAUSED_DISCONNECTED cleanly before reconnect
    tHost.setSimulatedBluetooth(false);
    await flush(25);
    assert.equal(host.getSnapshot().phase, 'PAUSED_DISCONNECTED');
    assert.equal(guest.getSnapshot().phase, 'PAUSED_DISCONNECTED');

    // Case A: Re-enable Bluetooth + reconnect with matching state -> resumes with 3s countdown
    tHost.setSimulatedBluetooth(true);
    await host.reconnectNow();
    await guest.reconnectNow();
    await flush(50);
    assert.equal(host.getSnapshot().phase, 'ACTIVE');
    assert.equal(guest.getSnapshot().phase, 'ACTIVE');
    assert.equal(host.getSnapshot().countdownSec, 3);

    // Case B: >1-ply difference -> authoritative host snapshot
    tHost.setSimulatedBluetooth(false);
    await flush(20);
    hostResume = { plies: 6, posKey: 'k6' };
    guestResume = { plies: 3, posKey: 'k3' };
    tHost.setSimulatedBluetooth(true);
    await host.reconnectNow();
    await guest.reconnectNow();
    await flush(60);
    assert.equal(snapshotApplied, true);
    assert.equal(guest.getSnapshot().notice, 'ซิงก์เกมใหม่เรียบร้อย');
  } finally {
    host.destroy();
    guest.destroy();
  }
});

test('game end keeps room open: returnToLobby, simultaneous rematch, and passwordless trusted rejoin work', async () => {
  const [tHost, tGuest] = createMemoryTransportPair(0);
  let rematchCount = 0;
  let lobbyReturns = 0;

  const host = new OnlineSession(tHost, {
    onRemoteRematchAccepted: () => rematchCount++,
    onReturnToLobby: () => lobbyReturns++,
  });
  const guest = new OnlineSession(tGuest, {
    onRemoteRematchAccepted: () => rematchCount++,
    onReturnToLobby: () => lobbyReturns++,
  });

  try {
    await host.hostRoom('HostA');
    const originalCode = host.getSnapshot().roomCode;
    const originalTag = host.getSnapshot().roomTag;

    await guest.startDiscovering('GuestB');
    await flush();
    const ok = await guest.joinRoom(tHost.id, originalCode);
    assert.equal(ok, true);
    await flush(35);

    // Guest remembers this room as trusted right after AUTH_OK
    assert.equal(guest.isRoomTrusted(originalTag), true);

    guest.toggleReady(true);
    host.startMatch();
    await flush(25);

    // End match -> both stay connected in ENDED
    host.markMatchEnded();
    guest.markMatchEnded();
    assert.equal(host.getSnapshot().phase, 'ENDED');
    assert.equal(guest.getSnapshot().phase, 'ENDED');

    // Simultaneous rematch -> auto-accepts and enters ACTIVE without disconnect
    host.requestRematch();
    guest.requestRematch();
    await flush(30);
    assert.equal(host.getSnapshot().phase, 'ACTIVE');
    assert.equal(guest.getSnapshot().phase, 'ACTIVE');
    assert.equal(rematchCount, 2);

    // End second match and return to lobby without dropping connection
    host.markMatchEnded();
    guest.markMatchEnded();
    await host.returnToLobby();
    await flush(30);
    assert.equal(host.getSnapshot().phase, 'LOBBY_READY');
    assert.equal(guest.getSnapshot().phase, 'LOBBY_READY');
    assert.equal(lobbyReturns, 2);

    // Guest leaves to menu -> Host room stays open with same roomCode & roomTag
    await guest.closeRoom();
    await flush(130);
    assert.equal(host.getSnapshot().phase, 'HOSTING');
    assert.equal(host.getSnapshot().roomCode, originalCode);
    assert.equal(host.getSnapshot().roomTag, originalTag);
    assert.equal(host.getSnapshot().hasOpenHostRoom, true);

    // Host toggles Bluetooth off & back on -> room stays intact and resumes advertising
    tHost.setSimulatedBluetooth(false);
    await flush(20);
    assert.equal(host.getSnapshot().hasOpenHostRoom, true);
    tHost.setSimulatedBluetooth(true);
    await flush(20);

    // Guest returns and rejoins WITHOUT entering PIN via quickRejoinTrusted
    const rejoined = await guest.quickRejoinTrusted(originalTag, 'GuestB');
    assert.equal(rejoined, true);
    await flush(60);
    assert.equal(host.getSnapshot().phase, 'LOBBY_READY');
    assert.equal(guest.getSnapshot().phase, 'LOBBY_READY');
    assert.equal(host.getSnapshot().roomCode, originalCode);
  } finally {
    host.destroy();
    guest.destroy();
  }
});

