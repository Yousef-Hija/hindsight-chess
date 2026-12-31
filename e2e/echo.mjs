// Three invented voiced coaches for the tests, and an ear for what they say. Every clip has a length of its own, so what is heard can be told from what is shown.
import { execFileSync } from 'node:child_process';
import { createHash, randomInt } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const [RATE, SHORTEST, STEP] = [8000, 0.6, 0.00025];

/** A soft tone, `seconds` long. */
function tone(seconds) {
  const n = Math.round(seconds * RATE);
  const wav = Buffer.alloc(44 + n);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + n, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) wav[44 + i] = 128 + Math.round(30 * Math.sin((i * 2 * Math.PI * 220) / RATE));
  return wav;
}

const FACE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#4a7"/><circle cx="50" cy="50" r="30" fill="#fe9"/></svg>';

const DARK = FACE.replace('#4a7', '#222').replace('#fe9', '#c55');

/** All situations, and the ones that every coach needs lines for, straight from the source. */
function situations() {
  const code = readFileSync(join(ROOT, 'src/core/coach/voiced/situations.ts'), 'utf8');
  const [list, needed] = code.split('export const NEEDED');
  return { all: [...list.split('export const SITUATIONS')[1].matchAll(/^ {2}'?([\w.]+)'?: s\(/gm)].map((m) => m[1]), needed: [...needed.matchAll(/'([\w.]+)'/g)].map((m) => m[1]) };
}

/**
 * Packs three coaches as "npm run coaches" does it: Echo, behind a code, who has something to say about everything, Twin, behind the same
 * code, and Wall, who is for everybody. These two know only what a coach has to know. Twin has a second personality, who swears. Returns the
 * folder for `host`, and how to read what was heard.
 */
export function echo() {
  const root = mkdtempSync(join(tmpdir(), 'echo-'));
  const { all, needed } = situations();
  const says = [];
  const coach = (id, lines, more) => {
    const folder = join(root, 'from', id);
    mkdirSync(join(folder, 'clips'), { recursive: true });
    writeFileSync(join(folder, 'face.svg'), FACE);
    if (more.other) writeFileSync(join(folder, 'dark.svg'), DARK);
    writeFileSync(join(folder, 'coach.json'), JSON.stringify({
      id, name: id[0].toUpperCase() + id.slice(1), role: 'Somebody for the tests', personality: 'Patient', voice: 'A tone', picture: { file: 'face.svg', viewBox: '0 0 100 100', place: [0, 0, 100, 100] }, lines, ...more,
    }));
    for (const [all, other] of [[lines, false], [more.other?.lines ?? {}, true]]) for (const [when, group] of Object.entries(all)) for (const [tone_, texts] of Object.entries(group)) for (const text of texts) {
      writeFileSync(join(folder, 'clips', `${createHash('sha256').update(`${id}|${text}`).digest('hex').slice(0, 12)}.mp3`), tone(SHORTEST + says.length * STEP));
      says.push({ coach: id, when, tone: tone_, text, other });
    }
  };
  const some = (n, words) => Array.from({ length: n }, (_, i) => `${words}, number ${i + 1}.`);
  coach('echo', Object.fromEntries(all.map((s) => [s, { talk: some(needed.includes(s) ? 12 : 2, `Echo on ${s}`), friendly: [`A clean joke by Echo on ${s}.`], savage: some(2, `A rude joke by Echo on ${s}`) }])), { locked: true });
  const dark = Object.fromEntries([...needed, 'enter'].map((s) => [s, { talk: some(3, `Dark Twin on ${s}`), rude: [`Dark Twin swears on ${s}.`] }]));
  coach('twin', Object.fromEntries([...needed, 'enter'].map((s) => [s, { talk: some(3, `Twin on ${s}`) }])), {
    locked: true, other: { name: 'Dark Twin', role: 'The other one', personality: 'Impatient', voice: 'A tone', glow: '#c0142c', picture: { file: 'dark.svg', viewBox: '0 0 100 100', place: [0, 0, 100, 100] }, lines: dark },
  });
  coach('wall', Object.fromEntries(needed.map((s) => [s, { talk: some(2, `Wall on ${s}`) }])), {});
  const code = Array.from({ length: 3 }, () => String(randomInt(10_000)).padStart(4, '0')).join('-');
  for (const id of ['echo', 'twin']) writeFileSync(join(root, 'from', id, 'code.txt'), code);
  execFileSync('npx', ['tsx', 'scripts/coaches/pack.ts'], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, COACHES_FROM: join(root, 'from'), COACHES_TO: join(root, 'to') } });
  const { coaches } = JSON.parse(readFileSync(join(root, 'to/index.json'), 'utf8'));
  return {
    folder: join(root, 'to'),
    code,
    pack: coaches.find((c) => c.lock).id,
    /** The line that belongs to a clip of this length. */
    line: (seconds) => says[Math.round((seconds - SHORTEST) / STEP)] ?? null,
    remove: () => rmSync(root, { recursive: true, force: true }),
  };
}

/**
 * Writes down every clip in `window.__clips()`: when it was started, when it sounds from and to on the audio clock, and which words stood on the
 * screen at that moment. And in `window.__keys` when a key went down or a button was pressed.
 */
export const spy = (context) => context.addInitScript(() => {
  const all = [];
  const { start, stop } = AudioBufferSourceNode.prototype;
  const words = () => (document.querySelector('[data-now] p.leading-snug') ?? document.querySelector('.bubble p.leading-snug'))?.textContent ?? null;
  AudioBufferSourceNode.prototype.start = function (at = 0, ...rest) {
    const now = this.context.currentTime;
    const one = { started: performance.now(), from: Math.max(at, now), to: 0, seconds: this.buffer.duration, words: words(), cut: null };
    one.wait = (one.from - now) * 1000;
    one.to = one.from + one.seconds;
    // The knocks of the board are half a second long, or less. In the story, the mark on the step follows a moment later.
    if (one.seconds > 0.55) all.push(one);
    setTimeout(() => (one.later = words()), 80);
    this.__one = one;
    return start.call(this, at, ...rest);
  };
  AudioBufferSourceNode.prototype.stop = function (at = 0) {
    const one = this.__one;
    if (one) { one.to = Math.min(one.to, Math.max(at, this.context.currentTime)); one.cut = performance.now(); }
    return stop.call(this, at);
  };
  window.__keys = [];
  for (const kind of ['keydown', 'pointerdown']) addEventListener(kind, () => window.__keys.push(performance.now()), { capture: true });
  window.__clips = () => all.map((c) => ({ ...c }));
});
