/**
 * Gets a locked coach back out of the app: "npm run coaches:open -- <code>". Writes coaches/<id> with the lines, the clips and the
 * pictures, for a computer that doesn't have them. An existing folder is left alone.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileKey, isCode, openLock, showCode, unseal, unzip, WrongCode } from '@/core/coach/voiced/lock';
import { headLines, type CoachFile, type CoachHead } from '@/core/coach/voiced/pack';
import { COACHES, lineId, PUBLIC, read, readIndex, type Bytes } from './files';

const code = process.argv[2] ?? '';
if (!isCode(code)) {
  console.error('Give the code: npm run coaches:open -- XXXX-XXXX-XXXX');
  process.exit(1);
}
let fits = false;
for (const { id, head: headFile, source, lock } of readIndex().coaches) {
  if (!lock || !source) continue;
  try {
    const key = await fileKey(await openLock(lock, code));
    fits = true;
    const open = (file: string): Promise<Bytes> => unseal(key, read(join(PUBLIC, id, file)));
    const json = async (file: string) => new TextDecoder().decode(await unzip(await open(file)));
    const head = JSON.parse(await json(headFile)) as CoachHead;
    const text = await json(source);
    const { picture, other } = JSON.parse(text) as CoachFile;
    const folder = join(COACHES, head.id);
    if (existsSync(folder)) {
      console.log(`coaches/${head.id} is there already. Rename it first if you want the one from the app.`);
      continue;
    }
    mkdirSync(join(folder, 'clips'), { recursive: true });
    writeFileSync(join(folder, 'coach.json'), text);
    writeFileSync(join(folder, 'code.txt'), `${showCode(code)}\n`);
    for (const [p, packed] of [[picture, head.picture], [other?.picture, head.other?.picture]] as const) if (p && packed) writeFileSync(join(folder, p.file), await open(packed.file));
    const lines = headLines(head);
    for (const l of lines) writeFileSync(join(folder, 'clips', `${lineId(head.id, l.text)}.mp3`), await open(l.file));
    console.log(`coaches/${head.id}: ${lines.length} clips, and all lines`);
  } catch (e) {
    if (!(e instanceof WrongCode)) throw e;
  }
}
if (!fits) console.log('This code opens none of the coaches.');
