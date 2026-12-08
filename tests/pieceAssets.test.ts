import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { SfxId } from '../src/engine/sfx';

const ROOT = process.cwd();
const AUDIO_DIR = path.join(ROOT, 'public', 'assets', 'audio');
const PIECES_DIR = path.join(ROOT, 'public', 'assets', 'pieces');
const SETS_DIR = path.join(PIECES_DIR, 'sets');

const EXPECTED_PIECE_FILES = [
  'white_K.webp',
  'white_Q.webp',
  'white_R.webp',
  'white_B.webp',
  'white_N.webp',
  'white_P.webp',
  'black_K.webp',
  'black_Q.webp',
  'black_R.webp',
  'black_B.webp',
  'black_N.webp',
  'black_P.webp',
];

function folderByteSize(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += folderByteSize(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

function webpHasAlpha(buf: Buffer): boolean {
  if (buf.length < 24) return false;
  if (buf.toString('ascii', 0, 4) !== 'RIFF') return false;
  if (buf.toString('ascii', 8, 12) !== 'WEBP') return false;
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    // VP8X feature flags at offset 20: bit 4 (0x10) indicates alpha channel
    return (buf[20] & 0x10) !== 0;
  }
  if (chunk === 'VP8L') {
    // Lossless WebP signature byte at 20 is 0x2f; bit 4 of byte 24 indicates alpha
    return buf.length > 24 && buf[20] === 0x2f && (buf[24] & 0x10) !== 0;
  }
  return buf.includes(Buffer.from('ALPH'));
}

test('audio manifest covers all 29 SfxIds with valid ogg/mp3 assets and CC0/CC-BY licenses', () => {
  const manifestPath = path.join(AUDIO_DIR, 'manifest.json');
  assert.equal(fs.existsSync(manifestPath), true, 'audio manifest.json must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    version: number;
    sounds: Record<string, { files: { ogg: string; mp3: string }[]; roundRobin?: boolean; pitchJitter?: number }>;
  };

  const allIds = Object.values(SfxId);
  assert.equal(allIds.length, 29, 'expected 29 SfxId entries');

  let audioCount = 0;
  for (const id of allIds) {
    const entry = manifest.sounds[id];
    assert.ok(entry && Array.isArray(entry.files) && entry.files.length >= 1, `missing manifest entry for ${id}`);
    for (const variant of entry.files) {
      const oggPath = path.join(ROOT, 'public', variant.ogg.replace(/^\/+/, ''));
      const mp3Path = path.join(ROOT, 'public', variant.mp3.replace(/^\/+/, ''));
      assert.equal(fs.existsSync(oggPath), true, `missing ogg file ${variant.ogg}`);
      assert.equal(fs.existsSync(mp3Path), true, `missing mp3 file ${variant.mp3}`);
      assert.ok(fs.statSync(oggPath).size > 256, `ogg file too small: ${variant.ogg}`);
      assert.ok(fs.statSync(mp3Path).size > 256, `mp3 file too small: ${variant.mp3}`);
      audioCount += 2;
    }
  }

  assert.equal(manifest.sounds.LAND.roundRobin, true);
  assert.ok(manifest.sounds.LAND.files.length >= 3);
  assert.equal(manifest.sounds.CAPTURE.roundRobin, true);
  assert.ok(manifest.sounds.CAPTURE.files.length >= 3);

  const totalAudioBytes = folderByteSize(AUDIO_DIR);
  assert.ok(totalAudioBytes <= 6 * 1024 * 1024, `audio total ${totalAudioBytes} exceeds 6 MB`);
  assert.ok(totalAudioBytes / audioCount <= 120 * 1024, 'average audio file exceeds 120 KB');

  const credits = fs.readFileSync(path.join(AUDIO_DIR, 'CREDITS.txt'), 'utf8');
  const licenses = fs.readFileSync(path.join(AUDIO_DIR, 'LICENSES.md'), 'utf8');
  assert.ok(credits.length > 100);
  assert.ok(licenses.length > 100);
  assert.equal(/\bCC-BY-NC\b/i.test(licenses), false, 'non-commercial NC licenses are forbidden');
});

test('all 9 piece sets contain 108 unique WebP alpha files <= 80 KB and total <= 10 MB', () => {
  assert.equal(fs.existsSync(SETS_DIR), true, 'pieces/sets directory must exist');
  const expectedSets = [
    'staunton',
    'shogun',
    'pharaoh',
    'crystal',
    'nordic',
    'mecha',
    'holo',
    'gothic',
    'dragon',
  ];
  const setDirs = fs
    .readdirSync(SETS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);

  assert.equal(setDirs.length, 9, 'expected exactly 9 WebP piece set directories');
  for (const req of expectedSets) {
    assert.ok(setDirs.includes(req), `${req} set must be present`);
  }

  const globalHashes = new Set<string>();
  for (const key of setDirs) {
    const dir = path.join(SETS_DIR, key);
    const manifestPath = path.join(dir, 'manifest.json');
    assert.equal(fs.existsSync(manifestPath), true, `missing manifest.json in set ${key}`);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      key: string;
      size: number;
      anchor: { x: number; y: number };
      scale: number;
      files: string[];
    };
    assert.equal(manifest.key, key);
    assert.equal(manifest.size, 512);
    assert.equal(manifest.files.length, 12);

    const setHashes = new Set<string>();
    for (const fname of EXPECTED_PIECE_FILES) {
      const fpath = path.join(dir, fname);
      assert.equal(fs.existsSync(fpath), true, `missing ${key}/${fname}`);
      const buf = fs.readFileSync(fpath);
      assert.ok(buf.length > 512, `${key}/${fname} appears empty`);
      assert.ok(buf.length <= 80 * 1024, `${key}/${fname} size ${buf.length} exceeds 80 KB`);
      assert.equal(webpHasAlpha(buf), true, `${key}/${fname} does not have valid WebP alpha channel`);
      const digest = crypto.createHash('sha256').update(buf).digest('hex');
      setHashes.add(digest);
      globalHashes.add(digest);
    }
    assert.equal(setHashes.size, 12, `set ${key} has duplicate piece images`);
  }
  assert.equal(globalHashes.size, 108, 'expected 108 globally unique piece WebP files across all 9 sets');
  assert.equal(
    fs.existsSync(path.join(ROOT, 'src', 'engine', 'pieceSkins.ts')),
    false,
    'procedural pieceSkins.ts should be removed once all 9 WebP sets are generated'
  );

  const totalPieceBytes = folderByteSize(PIECES_DIR);
  assert.ok(totalPieceBytes <= 10 * 1024 * 1024, `pieces folder ${totalPieceBytes} exceeds 10 MB`);
});
