import { EndKind, GameRecord, GameResult, MoveRec } from '../types/game';

const STORAGE_KEY = 'sovereign_history_v1';
const P1_NEXT_KEY = 'sovereign_p1_white_next_v1';
const MAX_GAMES = 40;
const MIN_MOVES_TO_SAVE = 4;

export function resultOfRecord(rec: GameRecord): GameResult {
  const s = rec.side === 1 ? true : rec.side === 0 ? false : null;
  return new GameResult(rec.kind, s);
}

const END_KINDS = new Set<string>(Object.values(EndKind));

/** Drops records from corrupted storage so the report screens can never crash on bad data. */
function isValidRecord(r: unknown): r is GameRecord {
  if (typeof r !== 'object' || r === null) return false;
  const o = r as GameRecord;
  return (
    typeof o.endedAt === 'number' &&
    typeof o.durationMs === 'number' &&
    typeof o.local === 'boolean' &&
    typeof o.fide === 'boolean' &&
    typeof o.kind === 'string' &&
    END_KINDS.has(o.kind) &&
    typeof o.side === 'number' &&
    typeof o.p1White === 'boolean' &&
    Array.isArray(o.moves) &&
    (o.online === undefined || typeof o.online === 'boolean') &&
    (o.peerName === undefined || typeof o.peerName === 'string')
  );
}

export const GameHistory = {
  getP1WhiteNext(): boolean {
    try {
      const raw = localStorage.getItem(P1_NEXT_KEY);
      return raw === null ? true : raw === 'true';
    } catch {
      return true;
    }
  },
  setP1WhiteNext(v: boolean) {
    try {
      localStorage.setItem(P1_NEXT_KEY, v ? 'true' : 'false');
    } catch {
      // ignore
    }
  },
  load(): GameRecord[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const arr: unknown = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter(isValidRecord) : [];
    } catch {
      return [];
    }
  },
  save(list: GameRecord[]) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(-MAX_GAMES)));
    } catch {
      // ignore
    }
  },
  record(
    moves: MoveRec[],
    res: GameResult,
    fide: boolean,
    local: boolean,
    humanWhite: boolean,
    durationMs: number,
    onlineOpts?: { online?: boolean; peerName?: string }
  ): GameRecord {
    const p1White = local ? this.getP1WhiteNext() : humanWhite;
    const rec: GameRecord = {
      endedAt: Date.now(),
      durationMs,
      local,
      fide,
      kind: res.kind,
      side: res.side === true ? 1 : res.side === false ? 0 : -1,
      p1White,
      moves: [...moves],
      ...(onlineOpts?.online ? { online: true, peerName: onlineOpts.peerName } : {}),
    };
    if (moves.length >= MIN_MOVES_TO_SAVE) {
      const list = this.load();
      list.push(rec);
      this.save(list);
      if (local) this.setP1WhiteNext(!p1White);
    }
    return rec;
  },
  previous(rec: GameRecord): GameRecord[] {
    return this.load().filter(
      (g) => g.endedAt !== rec.endedAt && g.local === rec.local && Boolean(g.online) === Boolean(rec.online)
    );
  },
  swapSeats(rec: GameRecord): GameRecord {
    const swapped: GameRecord = { ...rec, p1White: !rec.p1White };
    const list = this.load();
    const idx = list.findIndex((g) => g.endedAt === rec.endedAt);
    if (idx >= 0) {
      list[idx] = swapped;
      this.save(list);
      if (rec.local) this.setP1WhiteNext(rec.p1White);
    }
    return swapped;
  },
};

export class SideStats {
  static readonly MIN_TIMED = 3;
  static readonly FAST_MS = 3000;

  readonly count: number;
  readonly auto: number;
  readonly captures: number;
  readonly timedCount: number;
  readonly enough: boolean;
  readonly avgMs: number;
  readonly maxMs: number;
  readonly maxNo: number;
  readonly minMs: number;
  readonly minNo: number;
  readonly fastShare: number;
  readonly variation: number;

  constructor(moves: MoveRec[]) {
    this.count = moves.length;
    this.auto = moves.filter((m) => m.auto).length;
    this.captures = moves.filter((m) => m.capture).length;

    const timed = moves
      .map((m, idx) => ({ m, idx }))
      .filter(({ m }) => !m.auto && !m.bot);

    this.timedCount = timed.length;
    this.enough = this.timedCount >= SideStats.MIN_TIMED;
    this.avgMs =
      timed.length === 0 ? 0 : Math.floor(timed.reduce((acc, x) => acc + x.m.thinkMs, 0) / timed.length);

    let longest = timed[0];
    let shortest = timed[0];
    for (const item of timed) {
      if (item.m.thinkMs > longest.m.thinkMs) longest = item;
      if (item.m.thinkMs < shortest.m.thinkMs) shortest = item;
    }

    this.maxMs = longest ? longest.m.thinkMs : 0;
    this.maxNo = longest ? longest.idx + 1 : 1;
    this.minMs = shortest ? shortest.m.thinkMs : 0;
    this.minNo = shortest ? shortest.idx + 1 : 1;
    this.fastShare =
      timed.length === 0
        ? 0
        : timed.filter((x) => x.m.thinkMs < SideStats.FAST_MS).length / timed.length;

    if (timed.length < 2 || this.avgMs <= 0) {
      this.variation = 0;
    } else {
      const mean = this.avgMs;
      const v = timed.reduce((acc, x) => acc + (x.m.thinkMs - mean) ** 2, 0) / timed.length;
      this.variation = Math.sqrt(v) / mean;
    }
  }
}

export interface HistorySummary {
  games: number;
  avgMs: number;
  fastShare: number;
  timedMoves: number;
  enough: boolean;
}

export function summarizeHistory(
  past: GameRecord[],
  pick: (g: GameRecord) => (m: MoveRec) => boolean
): HistorySummary {
  let games = 0;
  let sum = 0;
  let n = 0;
  let fast = 0;
  for (const g of past) {
    const mine = g.moves.filter(pick(g)).filter((m) => !m.auto && !m.bot);
    if (mine.length < SideStats.MIN_TIMED) continue;
    games++;
    for (const m of mine) {
      sum += m.thinkMs;
      n++;
      if (m.thinkMs < SideStats.FAST_MS) fast++;
    }
  }
  return {
    games,
    avgMs: n === 0 ? 0 : Math.floor(sum / n),
    fastShare: n === 0 ? 0 : fast / n,
    timedMoves: n,
    enough: games >= 2 && n >= 10,
  };
}

export function fmtMs(ms: number): string {
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} วินาที`;
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return h > 0 ? `${h} ชม. ${m} นาที` : `${m} นาที ${sec} วินาที`;
}

export function reasonOf(res: GameResult): [string, string] {
  const who = res.side === false ? 'ฝ่ายดำ' : 'ฝ่ายขาว';
  switch (res.kind) {
    case EndKind.KING_CAPTURED:
      return [
        `คิงของ${who} ถูกกิน`,
        'กติกาเฉพาะของเกมนี้: เมื่อคิงถูกกิน ฝ่ายนั้นแพ้ทันที เพราะเกมนี้ไม่มีระบบรุก (ต่างจากหมากรุกสากล FIDE ที่จบเกมด้วยการรุกจน ข้อ 5.1.1)',
      ];
    case EndKind.RESIGN:
      return [
        `${who} ยอมแพ้`,
        'อ้างอิงกติกาหมากรุกสากล FIDE ข้อ 5.1.2: ผู้เล่นที่ประกาศยอมแพ้เป็นฝ่ายแพ้ และเกมจบทันที',
      ];
    case EndKind.NO_MOVES:
      return [
        `${who} ไม่มีทางเดินที่ทำได้`,
        'อ้างอิงหลักการข้อ 5.2.1 (Stalemate) ของ FIDE: ฝ่ายที่ถึงตาเดินไม่มีทางเดินที่ถูกกติกา เกมจึงเสมอ',
      ];
    case EndKind.INSUFFICIENT:
      return [
        'เหลือหมากฝั่งละ 1 ตัวเท่ากัน',
        'เหลือเพียงคิงฝ่ายละ 1 ตัว ไม่มีฝ่ายใดกินคิงได้ เกมจึงเสมอทันที (หลักการเดียวกับ Dead position ข้อ 5.2.2 ของ FIDE)',
      ];
    case EndKind.CHECKMATE:
      return [
        `คิงของ${who} ถูกรุกจน`,
        'อ้างอิงกติกาหมากรุกสากล FIDE ข้อ 5.1.1: คิงถูกรุกและไม่มีทางแก้ได้ ฝ่ายที่รุกจนเป็นฝ่ายชนะ',
      ];
    case EndKind.DEAD_POSITION:
      return [
        'หมากเหลือไม่พอที่จะรุกจน',
        'อ้างอิงกติกา FIDE ข้อ 5.2.2 (Dead position): ไม่มีทางที่ฝ่ายใดจะรุกจนได้อีก เกมจึงเสมอ',
      ];
    case EndKind.AGREED:
      return [
        'ทั้งสองฝ่ายตกลงเสมอ',
        'อ้างอิงกติกาหมากรุกสากล FIDE ข้อ 5.2.3: ผู้เล่นทั้งสองฝ่ายตกลงเสมอระหว่างเกม เกมจบทันที',
      ];
    case EndKind.REPETITION:
      return [
        'ตำแหน่งเดิมเกิดขึ้นครบ 3 ครั้ง',
        'อ้างอิงกติกา FIDE ข้อ 9.2 (Threefold repetition): ตำแหน่งเดียวกัน (หมาก ฝ่ายที่ถึงตา สิทธิ์เข้าป้อม และ En passant เหมือนเดิม) เกิดซ้ำครบ 3 ครั้ง เกมจึงเสมอ',
      ];
    case EndKind.FIFTY_MOVE:
      return [
        '50 ตาติดต่อกันโดยไม่มีการกินหรือขยับเบี้ย',
        'อ้างอิงกติกา FIDE ข้อ 9.3 (50-move rule): ผ่านไป 50 ตาของแต่ละฝ่ายโดยไม่มีการกินหมากหรือเดินเบี้ย เกมจึงเสมอ',
      ];
    default:
      return ['เกมจบ', 'ไม่มีข้อมูลเหตุผลของผลลัพธ์นี้'];
  }
}
