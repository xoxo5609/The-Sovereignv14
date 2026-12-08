export const NEON_GREEN = 0xffa8f01c;
export const NEON_CLASSIC = 0xff3aa0ff;

export type BoardPatternKind =
  | 'brushed'
  | 'ivory'
  | 'wood'
  | 'marble'
  | 'magma'
  | 'jade'
  | 'sakura'
  | 'frost'
  | 'synth'
  | 'pharaoh';

export interface BoardThemeDef {
  id: number;
  key: string;
  name: string;
  enName: string;
  desc: string;
  accent: number;
  lightTile: number;
  darkTile: number;
  frameTop: string;
  frameMid: string;
  frameBot: string;
  pattern: BoardPatternKind;
  lightCoordDarkInk: boolean;
}

export const BOARD_THEMES: readonly BoardThemeDef[] = [
  {
    id: 0,
    key: 'cyber_neon',
    name: 'ไซเบอร์นีออน',
    enName: 'CYBER NEON',
    desc: 'เขียวนีออนดุดันสไตล์ดั้งเดิม',
    accent: 0xffa8f01c,
    lightTile: 0xff7dba1a,
    darkTile: 0xff0b0d0d,
    frameTop: '#2A3134',
    frameMid: '#0B0E0F',
    frameBot: '#050607',
    pattern: 'brushed',
    lightCoordDarkInk: true,
  },
  {
    id: 1,
    key: 'classic_ivory',
    name: 'คลาสสิกโมโน',
    enName: 'CLASSIC IVORY',
    desc: 'ขาวงาช้างตัดดำเข้ม พร้อมขอบฟ้า',
    accent: 0xff3aa0ff,
    lightTile: 0xffe9e6dc,
    darkTile: 0xff1b1c20,
    frameTop: '#29303B',
    frameMid: '#0D1014',
    frameBot: '#050709',
    pattern: 'ivory',
    lightCoordDarkInk: true,
  },
  {
    id: 2,
    key: 'royal_walnut',
    name: 'ไม้วอลนัทหลวง',
    enName: 'ROYAL WALNUT',
    desc: 'ลายไม้โอ๊ค-วอลนัทอบอุ่น ขอบทอง',
    accent: 0xfff5b942,
    lightTile: 0xffe6c79c,
    darkTile: 0xff5e3820,
    frameTop: '#422717',
    frameMid: '#24140B',
    frameBot: '#140B06',
    pattern: 'wood',
    lightCoordDarkInk: true,
  },
  {
    id: 3,
    key: 'olympus_marble',
    name: 'หินอ่อนรอยัลโกลด์',
    enName: 'SOVEREIGN MARBLE',
    desc: 'หินอ่อนงาช้างตัดออบซิเดียน ขอบทองคำ 24K',
    accent: 0xffe6ba53,
    lightTile: 0xfff2ede2,
    darkTile: 0xff171b26,
    frameTop: '#282E3D',
    frameMid: '#0F131C',
    frameBot: '#06080E',
    pattern: 'marble',
    lightCoordDarkInk: true,
  },
  {
    id: 4,
    key: 'obsidian_magma',
    name: 'ลาวาออบซิเดียน',
    enName: 'OBSIDIAN MAGMA',
    desc: 'หินภูเขาไฟแตกร้าวเรืองแสงเพลิง',
    accent: 0xffff5e2b,
    lightTile: 0xff5a2b20,
    darkTile: 0xff140a09,
    frameTop: '#331712',
    frameMid: '#170A08',
    frameBot: '#0A0403',
    pattern: 'magma',
    lightCoordDarkInk: false,
  },
  {
    id: 5,
    key: 'jade_dynasty',
    name: 'หยกมรกต',
    enName: 'JADE DYNASTY',
    desc: 'หยกเขียวจักรพรรดิ พร้อมลายมุมจีน',
    accent: 0xff10e89e,
    lightTile: 0xff9be7c4,
    darkTile: 0xff0d3b2e,
    frameTop: '#164536',
    frameMid: '#0A241C',
    frameBot: '#05120E',
    pattern: 'jade',
    lightCoordDarkInk: true,
  },
  {
    id: 6,
    key: 'sakura_night',
    name: 'ซากุระราตรี',
    enName: 'SAKURA NIGHT',
    desc: 'ชมพูซากุระตัดม่วงครามยามค่ำ',
    accent: 0xfff472b6,
    lightTile: 0xfffadce9,
    darkTile: 0xff3b1d36,
    frameTop: '#3A1C35',
    frameMid: '#1E0E1C',
    frameBot: '#10070F',
    pattern: 'sakura',
    lightCoordDarkInk: true,
  },
  {
    id: 7,
    key: 'arctic_glacier',
    name: 'อาร์กติกคริสตัล',
    enName: 'ARCTIC GLACIER',
    desc: 'น้ำแข็งขั้วโลกสะท้อนแสงไซแอน',
    accent: 0xff22d3ee,
    lightTile: 0xffc7f2f8,
    darkTile: 0xff164a5e,
    frameTop: '#1B495C',
    frameMid: '#0C2530',
    frameBot: '#06141B',
    pattern: 'frost',
    lightCoordDarkInk: true,
  },
  {
    id: 8,
    key: 'cyber_synthwave',
    name: 'ไซเบอร์พังก์โวลต์',
    enName: 'SYNTHWAVE VOLT',
    desc: 'ตารางเลเซอร์นีออนม่วง-ชมพู',
    accent: 0xffe879f9,
    lightTile: 0xff8145e5,
    darkTile: 0xff170b2b,
    frameTop: '#2E1652',
    frameMid: '#160929',
    frameBot: '#0A0414',
    pattern: 'synth',
    lightCoordDarkInk: false,
  },
  {
    id: 9,
    key: 'pharaoh_gold',
    name: 'ทองคำฟาโรห์',
    enName: 'PHARAOH GOLD',
    desc: 'ทรายทองคำตัดนิลดำอียิปต์โบราณ',
    accent: 0xfffacc15,
    lightTile: 0xfff5d77f,
    darkTile: 0xff1f1910,
    frameTop: '#3A2E1A',
    frameMid: '#1C160C',
    frameBot: '#0D0A05',
    pattern: 'pharaoh',
    lightCoordDarkInk: true,
  },
] as const;

export const BOARD_THEME_COUNT = BOARD_THEMES.length;

export function boardThemeOf(id: number): BoardThemeDef {
  const clamped = Math.max(0, Math.min(BOARD_THEMES.length - 1, Math.round(id) || 0));
  return BOARD_THEMES[clamped];
}

export function accentOfBoard(id: number): number {
  return boardThemeOf(id).accent;
}

export function accentOf(classicOrThemeId: boolean | number): number {
  if (typeof classicOrThemeId === 'number') {
    return accentOfBoard(classicOrThemeId);
  }
  return classicOrThemeId ? NEON_CLASSIC : NEON_GREEN;
}

export interface PieceSkinDef {
  id: number;
  key: string;
  name: string;
  tag: string;
  desc: string;
  whitePrimary: string;
  whiteSecondary: string;
  whiteStroke: string;
  whiteAccent: number;
  blackPrimary: string;
  blackSecondary: string;
  blackStroke: string;
  blackAccent: number;
}

export const PIECE_SKINS: readonly PieceSkinDef[] = [
  {
    id: 0,
    key: 'sovereign',
    name: 'โซเวอเรน 3D',
    tag: 'โลหะ 3 มิติ',
    desc: 'หมากโลหะ 3 มิติต้นฉบับ ทองคำปะทะนิลดำ',
    whitePrimary: '#FFE28A',
    whiteSecondary: '#B37A1E',
    whiteStroke: '#FFF5CC',
    whiteAccent: 0xffffc94d,
    blackPrimary: '#4A545C',
    blackSecondary: '#0E1214',
    blackStroke: '#9BA8B0',
    blackAccent: 0xffb4bec8,
  },
  {
    id: 1,
    key: 'staunton',
    name: 'สแตนตันหลวง',
    tag: 'สากลคลาสสิก',
    desc: 'ทรงกลึงมาตรฐานแข่งขัน งาช้างกับไม้มะเกลือ',
    whitePrimary: '#FAF3E3',
    whiteSecondary: '#C8B899',
    whiteStroke: '#4D3D2A',
    whiteAccent: 0xfff5d078,
    blackPrimary: '#3A322E',
    blackSecondary: '#14100E',
    blackStroke: '#D4B07A',
    blackAccent: 0xffe2a856,
  },
  {
    id: 2,
    key: 'shogun',
    name: 'ซามูไรโชกุน',
    tag: 'เกราะซามูไร',
    desc: 'หมวกคาบูโตะและเกราะซามูไรญี่ปุ่นโบราณ',
    whitePrimary: '#F8FAFC',
    whiteSecondary: '#CBD5E1',
    whiteStroke: '#DC2626',
    whiteAccent: 0xffff4757,
    blackPrimary: '#1E242E',
    blackSecondary: '#0A0D12',
    blackStroke: '#F59E0B',
    blackAccent: 0xfff59e0b,
  },
  {
    id: 3,
    key: 'pharaoh',
    name: 'อียิปต์ฟาโรห์',
    tag: 'เทวตำนาน',
    desc: 'มงกุฎเนเมส อนูบิส และเสาโอบิลิสก์แห่งไอยคุปต์',
    whitePrimary: '#FCE9B0',
    whiteSecondary: '#C99838',
    whiteStroke: '#1D4ED8',
    whiteAccent: 0xfffacc15,
    blackPrimary: '#1F2937',
    blackSecondary: '#090D14',
    blackStroke: '#2DD4BF',
    blackAccent: 0xff2dd4bf,
  },
  {
    id: 4,
    key: 'crystal',
    name: 'คริสตัลปริซึม',
    tag: 'อัญมณีเหลี่ยม',
    desc: 'ผลึกคริสตัลเหลี่ยมเพชรสะท้อนแสงโปร่งใส',
    whitePrimary: '#E0F7FF',
    whiteSecondary: '#67D8FF',
    whiteStroke: '#FFFFFF',
    whiteAccent: 0xff38bdf8,
    blackPrimary: '#5B21B6',
    blackSecondary: '#1E0B4B',
    blackStroke: '#E879F9',
    blackAccent: 0xffc084fc,
  },
  {
    id: 5,
    key: 'nordic',
    name: 'มินิมอลนอร์ดิก',
    tag: 'เรขาคณิต',
    desc: 'รูปทรงเรขาคณิตสไตล์สแกนดิเนเวียเรียบหรู',
    whitePrimary: '#F4F4F0',
    whiteSecondary: '#D6D3C9',
    whiteStroke: '#B4843E',
    whiteAccent: 0xffe5b869,
    blackPrimary: '#292D32',
    blackSecondary: '#141619',
    blackStroke: '#D97757',
    blackAccent: 0xffea7c57,
  },
  {
    id: 6,
    key: 'mecha',
    name: 'ไซเบอร์เมกะ',
    tag: 'หุ่นรบอนาคต',
    desc: 'เกราะหุ่นยนต์หกเหลี่ยมพร้อมช่องมองเรืองแสง',
    whitePrimary: '#E6EFF5',
    whiteSecondary: '#8EA2B2',
    whiteStroke: '#06B6D4',
    whiteAccent: 0xff22d3ee,
    blackPrimary: '#1F2429',
    blackSecondary: '#0B0D10',
    blackStroke: '#F43F5E',
    blackAccent: 0xfff43f5e,
  },
  {
    id: 7,
    key: 'holo',
    name: 'โฮโลแกรมสเปกตรัม',
    tag: 'เส้นแสงโปร่ง',
    desc: 'โครงเส้นเลเซอร์โฮโลแกรมโปร่งแสง 2 ชั้น',
    whitePrimary: '#E0FFFF',
    whiteSecondary: '#22D3EE',
    whiteStroke: '#FFFFFF',
    whiteAccent: 0xff00f0ff,
    blackPrimary: '#F5D0FE',
    blackSecondary: '#A855F7',
    blackStroke: '#F0ABFC',
    blackAccent: 0xffe879f9,
  },
  {
    id: 8,
    key: 'gothic',
    name: 'กอธิคอัศวิน',
    tag: 'ยอดแหลมยุคกลาง',
    desc: 'หอคอยปลายแหลมแบบมหาวิหารและเกราะเหล็ก',
    whitePrimary: '#DCE5EE',
    whiteSecondary: '#7F93A6',
    whiteStroke: '#60A5FA',
    whiteAccent: 0xff60a5fa,
    blackPrimary: '#241B1E',
    blackSecondary: '#0D090A',
    blackStroke: '#EF4444',
    blackAccent: 0xffef4444,
  },
  {
    id: 9,
    key: 'dragon',
    name: 'มังกรจักรพรรดิ',
    tag: 'มังกรสวรรค์',
    desc: 'เขามังกร เจดีย์สวรรค์ และมุกเพลิงจักรพรรดิ',
    whitePrimary: '#D1FAE5',
    whiteSecondary: '#34D399',
    whiteStroke: '#FBBF24',
    whiteAccent: 0xff34d399,
    blackPrimary: '#291515',
    blackSecondary: '#0E0606',
    blackStroke: '#FB923C',
    blackAccent: 0xfffb923c,
  },
] as const;

export const PIECE_SKIN_COUNT = PIECE_SKINS.length;

export function pieceSkinOf(id: number): PieceSkinDef {
  const clamped = Math.max(0, Math.min(PIECE_SKINS.length - 1, Math.round(id) || 0));
  return PIECE_SKINS[clamped];
}

export function argbToCss(color: number, alphaOverride?: number): string {
  const a = alphaOverride !== undefined ? Math.max(0, Math.min(255, Math.round(alphaOverride))) : (color >>> 24) & 0xff;
  const r = (color >>> 16) & 0xff;
  const g = (color >>> 8) & 0xff;
  const b = color & 0xff;
  return `rgba(${r},${g},${b},${(a / 255).toFixed(4)})`;
}

export function argbToHex(color: number): string {
  const r = ((color >>> 16) & 0xff).toString(16).padStart(2, '0');
  const g = ((color >>> 8) & 0xff).toString(16).padStart(2, '0');
  const b = (color & 0xff).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
}

// Legacy 4-color constants kept for backwards compatibility if referenced
export const PIECE_COLOR_COUNT = 4;
export const PIECE_COLOR_KEYS = ['navy', 'ruby', 'black', 'gold'] as const;
export const PIECE_COLOR_NAMES = ['น้ำเงิน', 'แดง', 'ดำอ่อน', 'ทอง'] as const;
export const PIECE_COLOR_ACCENT = [0xff2f8cff, 0xffff3b3b, 0xffb4bec8, 0xffffc94d] as const;

export const GLOW_COLOR_NAMES = ['น้ำเงิน', 'แดง', 'เขียว', 'ม่วง', 'ทอง', 'ชมพู'] as const;
export const GLOW_COLORS = [
  0xff2f8cff,
  0xffff3b3b,
  0xff34d399,
  0xffb166ff,
  0xffffc94d,
  0xffff6fb0,
] as const;

export function glowColor(idx: number): number {
  const clamped = Math.max(0, Math.min(GLOW_COLORS.length - 1, idx));
  return GLOW_COLORS[clamped];
}

export const TIME_MIN_SEC = 10;
export const TIME_MAX_SEC = 1800;
export const TIME_STEPS = [10, 15, 20, 30, 45, 60, 90, 120, 180, 300, 600, 900, 1200, 1800] as const;

export function formatSeconds(s: number): string {
  if (s < 60) return `${s} วินาที`;
  if (s % 60 === 0) return `${s / 60} นาที`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} นาที`;
}

export const APP_VERSION = '2.5-rules';
export const EFFECT_STYLE_COUNT = 5;

const LEGACY_STORAGE_KEY = 'sovereign_settings_v1';
const STORAGE_KEY = 'sovereign_settings_v2';

export interface SettingsState {
  boardTheme: number;
  classicTheme: boolean;
  perspective: boolean;
  hints: boolean;
  guide: boolean;
  shake: boolean;
  particles: boolean;
  pieceFx: boolean;
  captureTransform: boolean;
  intro: boolean;
  sound: boolean;
  volume: number;
  timerOn: boolean;
  moveSeconds: number;
  pieceSkinWhite: number;
  pieceSkinBlack: number;
  pieceColorWhite: number;
  pieceColorBlack: number;
  pieceGlow: boolean;
  glowColorBlack: number;
  glowColorWhite: number;
  fideRules: boolean;
  effectStyle: number;
  effectStyleWhite: number;
  effectStyleBlack: number;
  gfxArenaBackdrop: boolean;
  gfxPieceSheen: boolean;
  gfxTileRipple: boolean;
  gfxEdgeVignette: boolean;
  gfxQualityEnabled: boolean;
  gfxQualityLevel: number;
  hudGlassBlur: boolean;
  displayName: string;
}

const DEFAULT_SETTINGS: SettingsState = {
  boardTheme: 3,
  classicTheme: false,
  perspective: true,
  hints: true,
  guide: false,
  shake: true,
  particles: true,
  pieceFx: true,
  captureTransform: false,
  intro: true,
  sound: true,
  volume: 80,
  timerOn: false,
  moveSeconds: 15,
  pieceSkinWhite: 0,
  pieceSkinBlack: 0,
  pieceColorWhite: 3, // gold
  pieceColorBlack: 2, // black
  pieceGlow: true,
  glowColorBlack: 0, // blue
  glowColorWhite: 4, // gold
  fideRules: false,
  effectStyle: 0,
  effectStyleWhite: 0,
  effectStyleBlack: 0,
  gfxArenaBackdrop: false,
  gfxPieceSheen: true,
  gfxTileRipple: true,
  gfxEdgeVignette: true,
  gfxQualityEnabled: true,
  gfxQualityLevel: 2,
  hudGlassBlur: false,
  displayName: 'ผู้เล่น',
};

export function clampDisplayName(val: unknown): string {
  if (typeof val !== 'string') return 'ผู้เล่น';
  const cleaned = val
    .replace(/[\r\n\t|<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  return cleaned.length > 0 ? cleaned : 'ผู้เล่น';
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function loadState(): SettingsState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!legacyRaw) return { ...DEFAULT_SETTINGS };
      const legacy = JSON.parse(legacyRaw) as Partial<SettingsState>;
      return {
        ...DEFAULT_SETTINGS,
        fideRules: Boolean(legacy.fideRules),
        sound: legacy.sound ?? DEFAULT_SETTINGS.sound,
        volume: clampInt(legacy.volume, 0, 100, DEFAULT_SETTINGS.volume),
        timerOn: Boolean(legacy.timerOn),
        moveSeconds: clampInt(legacy.moveSeconds, TIME_MIN_SEC, TIME_MAX_SEC, DEFAULT_SETTINGS.moveSeconds),
        intro: legacy.intro ?? DEFAULT_SETTINGS.intro,
        hints: legacy.hints ?? DEFAULT_SETTINGS.hints,
        guide: Boolean(legacy.guide),
        shake: legacy.shake ?? DEFAULT_SETTINGS.shake,
        particles: legacy.particles ?? DEFAULT_SETTINGS.particles,
      };
    }
    const parsed = JSON.parse(raw) as Partial<SettingsState>;
    const merged: SettingsState = { ...DEFAULT_SETTINGS, ...parsed };
    // One-time migration from pre-static-bg / pre-hudGlassBlur saves so existing devices get
    // static in-game backdrop & normal (non-blurred) HUD buttons by default without losing other prefs.
    if (parsed.hudGlassBlur === undefined) {
      merged.hudGlassBlur = false;
      merged.gfxArenaBackdrop = false;
    }
    merged.boardTheme =
      parsed.boardTheme !== undefined
        ? clampInt(parsed.boardTheme, 0, BOARD_THEME_COUNT - 1, DEFAULT_SETTINGS.boardTheme)
        : parsed.classicTheme
          ? 1
          : DEFAULT_SETTINGS.boardTheme;
    merged.classicTheme = merged.boardTheme === 1;
    merged.pieceSkinWhite = clampInt(parsed.pieceSkinWhite, 0, PIECE_SKIN_COUNT - 1, 0);
    merged.pieceSkinBlack = clampInt(parsed.pieceSkinBlack, 0, PIECE_SKIN_COUNT - 1, 0);
    merged.volume = clampInt(parsed.volume, 0, 100, 80);
    merged.moveSeconds = clampInt(parsed.moveSeconds, TIME_MIN_SEC, TIME_MAX_SEC, 15);
    merged.pieceColorWhite = clampInt(parsed.pieceColorWhite, 0, PIECE_COLOR_COUNT - 1, 3);
    merged.pieceColorBlack = clampInt(parsed.pieceColorBlack, 0, PIECE_COLOR_COUNT - 1, 2);
    if (merged.pieceColorWhite === merged.pieceColorBlack) {
      merged.pieceColorBlack = (merged.pieceColorWhite + 1) % PIECE_COLOR_COUNT;
    }
    merged.glowColorBlack = clampInt(parsed.glowColorBlack, 0, GLOW_COLORS.length - 1, 0);
    merged.glowColorWhite = clampInt(parsed.glowColorWhite, 0, GLOW_COLORS.length - 1, 4);
    const legacyEffect = clampInt(parsed.effectStyle, 0, EFFECT_STYLE_COUNT - 1, 0);
    merged.effectStyleWhite =
      parsed.effectStyleWhite !== undefined
        ? clampInt(parsed.effectStyleWhite, 0, EFFECT_STYLE_COUNT - 1, legacyEffect)
        : legacyEffect;
    merged.effectStyleBlack =
      parsed.effectStyleBlack !== undefined
        ? clampInt(parsed.effectStyleBlack, 0, EFFECT_STYLE_COUNT - 1, legacyEffect)
        : legacyEffect;
    merged.effectStyle = merged.effectStyleWhite;
    merged.gfxQualityLevel = clampInt(parsed.gfxQualityLevel, 0, 2, 2);
    merged.displayName = clampDisplayName(parsed.displayName);
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

let state: SettingsState = loadState();
const listeners = new Set<() => void>();

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
  listeners.forEach((fn) => fn());
}

export const Prefs = {
  get(): SettingsState {
    return state;
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  update(patch: Partial<SettingsState>) {
    const next = { ...state, ...patch };
    if (patch.boardTheme !== undefined) {
      next.boardTheme = clampInt(patch.boardTheme, 0, BOARD_THEME_COUNT - 1, 0);
      next.classicTheme = next.boardTheme === 1;
    } else if (patch.classicTheme !== undefined) {
      next.boardTheme = patch.classicTheme ? 1 : 0;
    }
    if (patch.pieceSkinWhite !== undefined) {
      next.pieceSkinWhite = clampInt(patch.pieceSkinWhite, 0, PIECE_SKIN_COUNT - 1, 0);
    }
    if (patch.pieceSkinBlack !== undefined) {
      next.pieceSkinBlack = clampInt(patch.pieceSkinBlack, 0, PIECE_SKIN_COUNT - 1, 0);
    }
    if (patch.effectStyle !== undefined) {
      const fx = clampInt(patch.effectStyle, 0, EFFECT_STYLE_COUNT - 1, 0);
      next.effectStyle = fx;
      if (patch.effectStyleWhite === undefined) next.effectStyleWhite = fx;
      if (patch.effectStyleBlack === undefined) next.effectStyleBlack = fx;
    }
    if (patch.effectStyleWhite !== undefined) {
      next.effectStyleWhite = clampInt(patch.effectStyleWhite, 0, EFFECT_STYLE_COUNT - 1, 0);
      next.effectStyle = next.effectStyleWhite;
    }
    if (patch.effectStyleBlack !== undefined) {
      next.effectStyleBlack = clampInt(patch.effectStyleBlack, 0, EFFECT_STYLE_COUNT - 1, 0);
    }
    if (patch.gfxQualityLevel !== undefined) {
      next.gfxQualityLevel = clampInt(patch.gfxQualityLevel, 0, 2, 2);
    }
    if (patch.displayName !== undefined) {
      next.displayName = clampDisplayName(patch.displayName);
    }
    state = next;
    saveState();
  },
  setBothEffectStyles(styleId: number) {
    const id = clampInt(styleId, 0, EFFECT_STYLE_COUNT - 1, 0);
    state = {
      ...state,
      effectStyle: id,
      effectStyleWhite: id,
      effectStyleBlack: id,
    };
    saveState();
  },
  swapEffectStyles() {
    state = {
      ...state,
      effectStyle: state.effectStyleBlack,
      effectStyleWhite: state.effectStyleBlack,
      effectStyleBlack: state.effectStyleWhite,
    };
    saveState();
  },
  setBothPieceSkins(skinId: number) {
    const id = clampInt(skinId, 0, PIECE_SKIN_COUNT - 1, 0);
    state = {
      ...state,
      pieceSkinWhite: id,
      pieceSkinBlack: id,
    };
    saveState();
  },
  swapPieceSkins() {
    state = {
      ...state,
      pieceSkinWhite: state.pieceSkinBlack,
      pieceSkinBlack: state.pieceSkinWhite,
    };
    saveState();
  },
  swapPieceColors() {
    state = {
      ...state,
      pieceColorWhite: state.pieceColorBlack,
      pieceColorBlack: state.pieceColorWhite,
      pieceSkinWhite: state.pieceSkinBlack,
      pieceSkinBlack: state.pieceSkinWhite,
    };
    saveState();
  },
  reset() {
    state = { ...DEFAULT_SETTINGS };
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    listeners.forEach((fn) => fn());
  },
  pieceSkin(white: boolean): number {
    return white ? state.pieceSkinWhite : state.pieceSkinBlack;
  },
  pieceColor(white: boolean): number {
    return white ? state.pieceColorWhite : state.pieceColorBlack;
  },
  effectStyleOf(white: boolean): number {
    return white ? state.effectStyleWhite : state.effectStyleBlack;
  },
};

export function pieceAccent(white: boolean): number {
  const skin = pieceSkinOf(Prefs.pieceSkin(white));
  return white ? skin.whiteAccent : skin.blackAccent;
}
