/**
 * Puts the voiced coaches into the app: "npm run coaches".
 *
 * Reads every folder under coaches/, checks it, and writes public/coaches. Lines without a recording are left out and counted.
 * A coach with "locked": true is encrypted, and its code is kept in coaches/<id>/code.txt, which never goes into the repository.
 * Coaches with the same code share a lock: whoever has typed it once gets all of them, also those that come later.
 * Coaches whose folder isn't on this computer stay in the app as they are.
 *
 *   npm run coaches -- --situations     what a coach can have lines for, with the ones that every coach needs
 *   npm run coaches -- --list <id>      what is still to be recorded, with the name for each file
 *   npm run coaches -- --new-code <id>  another code and another key, for when the old code got around. All who shared the old one get it
 *   npm run coaches -- --remove <pack>  takes a coach out of the app
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileKey, isCode, makeLock, newCode, openLock, randomBytes, seal, tidyCode, unseal, unzip, WrongCode, zip } from '@/core/coach/voiced/lock';
import { ID_DIGITS, type CoachHead, type HeadLine, type LockInfo, type PackEntry, type PackIndex, type Personality, type PersonalityHead, type Tone } from '@/core/coach/voiced/pack';
import { NEEDED, situationInfo, SITUATIONS, type Situation } from '@/core/coach/voiced/situations';
import { clipsOf, hiddenName, INDEX, PUBLIC, read, readCoaches, readIndex, type Bytes, type CoachFolder } from './files';

const [flag, name] = process.argv.slice(2);
if (flag === '--situations') {
  for (const s of Object.keys(SITUATIONS) as Situation[]) console.log(`${NEEDED.includes(s) ? '*' : ' '} ${s.padEnd(24)} ${situationInfo(s).when}`);
  console.log(`${Object.keys(SITUATIONS).length} situations. Every coach needs plain lines for the ${NEEDED.length} with a star.`);
  process.exit(0);
}
const coaches = readCoaches();
const index = readIndex();
const known = (id: string) => coaches.find((c) => c.coach.id === id) ?? (console.error(`There is no coach "${id}" under coaches/.`), process.exit(1));

if (flag === '--list') {
  const lines = clipsOf(known(name));
  const missing = lines.filter((l) => !l.clip);
  for (const l of missing) console.log(`${l.id}.mp3  ${l.other ? 'other, ' : ''}${l.when}, ${l.tone}  ${l.text}`);
  console.log(`${missing.length} of ${lines.length} lines have no recording yet.`);
  process.exit(0);
}
if (flag === '--remove') {
  save({ ...index, coaches: index.coaches.filter((c) => c.id !== name) });
  rmSync(join(PUBLIC, name), { recursive: true, force: true });
  process.exit(0);
}

if (flag === '--new-code') await renew(known(name));
for (const folder of coaches) if (!folder.coach.draft) await pack(folder);
save(index);

function save(i: PackIndex): void {
  mkdirSync(PUBLIC, { recursive: true });
  writeFileSync(INDEX, JSON.stringify(i, null, 1) + '\n');
}

/** The code of a locked coach, or nothing if there is none yet. */
function codeOf({ folder }: CoachFolder): string {
  const file = join(folder, 'code.txt');
  const code = existsSync(file) ? readFileSync(file, 'utf8').trim() : '';
  if (code && !isCode(code)) throw new Error(`${file} doesn't hold a code.`);
  return tidyCode(code);
}
function keepCode({ folder }: CoachFolder, code: string): void {
  writeFileSync(join(folder, 'code.txt'), `${code}\n`);
}

/** The packs that a code opens, with what they are encrypted with and whose they are. The index doesn't say, only the code can tell. */
async function openedBy(code: string): Promise<{ entry: PackEntry; lock: LockInfo; raw: Bytes; coach: string }[]> {
  const out = [];
  // Trying a code is slow on purpose, and coaches with the same code share a lock.
  const tried = new Map<string, Bytes | null>();
  for (const entry of index.coaches) {
    const { lock } = entry;
    if (!lock) continue;
    if (!tried.has(lock.key)) tried.set(lock.key, await openLock(lock, code).catch((e: unknown) => {
      if (e instanceof WrongCode) return null;
      throw e;
    }));
    const raw = tried.get(lock.key);
    if (!raw) continue;
    const head = JSON.parse(new TextDecoder().decode(await unzip(await unseal(await fileKey(raw), read(join(PUBLIC, entry.id, entry.head)))))) as CoachHead;
    out.push({ entry, lock, raw, coach: head.id });
  }
  return out;
}

/** The pack of a locked coach. A new one gets the lock of the others with the same code, or one of its own. */
async function lockOf(from: CoachFolder): Promise<{ entry: PackEntry; raw: Bytes }> {
  let code = codeOf(from);
  const there = code ? await openedBy(code) : [];
  const mine = there.find((p) => p.coach === from.coach.id);
  if (mine) return mine;
  if (!code) keepCode(from, (code = newCode()));
  const raw = there[0]?.raw ?? randomBytes(32);
  const entry: PackEntry = { id: Buffer.from(randomBytes(4)).toString('hex'), head: '', lock: there[0]?.lock ?? (await makeLock(code, raw)) };
  index.coaches.push(entry);
  return { entry, raw };
}

/** Another code for a coach and for all who share the old one. What the old code opened leaves the app. */
async function renew(from: CoachFolder): Promise<void> {
  const old = codeOf(from);
  const group = coaches.filter((c) => c === from || (old && codeOf(c) === old));
  const gone = old ? await openedBy(old) : [];
  const away = gone.filter((p) => !group.some((c) => c.coach.id === p.coach)).map((p) => p.coach);
  if (away.length) {
    console.error(`The old code also opens ${away.join(' and ')}, who would be lost. Get them back first: npm run coaches:open -- <the old code>`);
    process.exit(1);
  }
  index.coaches = index.coaches.filter((c) => !gone.some((p) => p.entry === c));
  for (const { entry } of gone) rmSync(join(PUBLIC, entry.id), { recursive: true, force: true });
  const code = newCode();
  for (const c of group) keepCode(c, code);
}

async function pack(from: CoachFolder): Promise<void> {
  const { folder, coach } = from;
  let entry: PackEntry;
  let raw: Bytes = new Uint8Array();
  if (coach.locked) ({ entry, raw } = await lockOf(from));
  else {
    entry = index.coaches.find((c) => c.id === coach.id) ?? { id: coach.id, head: '' };
    if (!index.coaches.includes(entry)) index.coaches.push(entry);
    Object.assign(entry, { name: coach.name, role: coach.role });
  }
  const key = coach.locked ? await fileKey(raw) : null;
  const dir = join(PUBLIC, entry.id);
  mkdirSync(dir, { recursive: true });
  const there = new Set(readdirSync(dir));
  const used = new Set<string>();
  /** Writes a file under a name that changes with its content, so that it can be kept for good. */
  const put = async (id: string, data: Bytes, ending: string): Promise<string> => {
    const file = `${hiddenName(raw, id, data)}${key ? '.bin' : ending}`;
    used.add(file);
    if (!there.has(file)) writeFileSync(join(dir, file), key ? await seal(key, data) : data);
    return file;
  };

  const [lines, others]: [CoachHead['lines'], CoachHead['lines']] = [{}, {}];
  const ids = new Set<string>();
  let [missing, bytes] = [0, 0];
  for (const l of clipsOf(from)) {
    if (!l.clip) {
      missing++;
      continue;
    }
    const data = read(l.clip);
    const id = l.id.slice(0, ID_DIGITS);
    if (ids.has(id)) throw new Error(`Two lines have the same id. Change a word in: ${l.text}`);
    ids.add(id);
    bytes += data.length;
    const file = await put(l.id, data, '.mp3');
    const line: HeadLine = l.tone === 'savage' ? [id, l.text, file, l.style] : [id, l.text, file];
    const group: Partial<Record<Tone, HeadLine[]>> = ((l.other ? others : lines)[l.when] ??= {});
    (group[l.tone] ??= []).push(line);
  }
  const side = async ({ name, role, personality, voice, picture: p, glow }: Personality, said: CoachHead['lines']): Promise<PersonalityHead> => {
    const picture = p && { ...p, file: await put('picture', read(join(folder, p.file)), extname(p.file)), kind: extname(p.file).slice(1).toLowerCase() };
    return { name, role, personality, voice, picture, glow, lines: said };
  };
  const head: CoachHead = { id: coach.id, ...(await side(coach, lines)), other: coach.other && (await side(coach.other, others)) };
  const text = new TextEncoder().encode(JSON.stringify(head));
  entry.head = await put('head', key ? await zip(text) : text, '.json');
  if (key) entry.source = await put('source', await zip(read(join(folder, 'coach.json'))), '.bin');
  const old = [...there].filter((f) => !used.has(f));
  for (const f of old) rmSync(join(dir, f));
  console.log(`${coach.name}: ${ids.size} lines with ${(bytes / 1e6).toFixed(1)} MB of sound${missing ? `, ${missing} without a recording left out` : ''}. ${used.size - [...used].filter((f) => there.has(f)).length} new files, ${old.length} old ones removed.`);
  const empty = clipsOf(from).filter((l) => l.tone === 'talk').reduce((m, l) => {
    const group = `${l.other ? `${coach.other!.name}: ` : ''}${l.when}`;
    return m.set(group, (m.get(group) ?? 0) + (l.clip ? 1 : 0));
  }, new Map<string, number>());
  const quiet = [...empty].filter(([, n]) => !n).map(([when]) => when);
  if (quiet.length) console.log(`  Nothing recorded yet for ${quiet.join(', ')}.`);
}
