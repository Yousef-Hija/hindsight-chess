import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ONLINE } from '@/config/online';
import { createApi } from '@/online/api';
import { keepAwake, QUESTIONS, WAITS } from '../scripts/online/awake';
import { addressOf, codeHash, newCode, nameKey, passwordProblem, readCode, tidyName } from '../supabase/functions/account/names';
import { contract } from './online/contract';
import { startHost, type Host } from './online/host';

let host: Host;
beforeAll(async () => {
  host = await startHost();
}, 30_000);
afterAll(() => host.close());

describe('names, passwords and codes', () => {
  it('takes one name for the same however it was typed', () => {
    expect(tidyName('  Sam \t  Lee\n')).toBe('Sam Lee');
    expect(new Set(['Sam Lee', ' sam  lee', 'SAM LEE', 'ＳＡＭ　ＬＥＥ', 'Sam\u200b Lee'].map(nameKey))).toEqual(new Set(['sam lee']));
    expect(nameKey('Zoé')).toBe(nameKey('Zoe\u0301'));
    expect(nameKey('Zoé')).not.toBe(nameKey('Zoe'));
    // An emoji may come with an invisible mark or without.
    expect(nameKey('♟️ Kim')).toBe(nameKey('♟ Kim'));
    expect([nameKey(''), nameKey(' \u200d\u2060 ')]).toEqual(['', '']);
    // Text that would be shown backwards.
    expect(tidyName('Sam\u202egnp.exe')).toBe('Samgnp.exe');
  });

  it('makes an address of a name that no mail can reach', async () => {
    expect(await addressOf('Sam Lee')).toMatch(/^[0-9a-f]{40}@hindsight\.invalid$/);
    expect(await addressOf('sam lee ')).toBe(await addressOf('Sam Lee'));
    expect(await addressOf('Sam Li')).not.toBe(await addressOf('Sam Lee'));
  });

  it('refuses passwords that are guessed first', () => {
    for (const p of ['password', 'Password1', '12345678', '987654321', 'qwertyui', 'lkjhgfdsa', 'aaaaaaaa', 'abababab', 'chess2026!', '1q2w3e4r', 'samlee99', 'iloveyou!!']) expect([p, passwordProblem(p, 'Sam Lee')]).toEqual([p, 'easy']);
    for (const p of ['correct horse', 'Nf3-g5-e6!', 'schach im regen', 'samlee-in-brazil', 'пешка на e4']) expect([p, passwordProblem(p, 'Sam Lee')]).toEqual([p, null]);
    expect(passwordProblem('1234567', 'Sam')).toBe('short');
    expect(passwordProblem('♞♞♞♞♞♞♞', 'Sam')).toBe('short');
    // 40 letters of two bytes each.
    expect(passwordProblem('пешканаежекяорлт'.repeat(3), 'Sam')).toBe('long');
  });

  it('reads a recovery code the way people type it', async () => {
    const code = newCode();
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){4}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(newCode()).not.toBe(code);
    expect(readCode(` ${code.toLowerCase().replaceAll('-', '  ')} `)).toBe(code.replaceAll('-', ''));
    expect(readCode('OIL0-1111-2222-3333-4444')).toBe('01101111222233334444');
    expect(readCode('K7QW-M3XP')).toBeNull();
    expect(readCode('UUUU-UUUU-UUUU-UUUU-UUUU')).toBeNull();
    expect(await codeHash(code)).toBe(await codeHash(code.toLowerCase()));
  });
});

describe('where the app may connect to', () => {
  it('asks for the function next to the database, if it knows where that is', async () => {
    const asked: string[] = [];
    const answer: typeof fetch = async (input) => { asked.push(String(input)); return Response.json({ name: 'Sam' }); };
    for (const region of ['eu-west-1', '']) await createApi({ url: 'https://online.test', key: 'k', region, fetch: answer }).nameOf('id');
    expect(asked).toEqual(['https://online.test/functions/v1/account?forceFunctionRegion=eu-west-1', 'https://online.test/functions/v1/account']);
  });

  it('includes the server, whoever hosts the site', () => {
    const read = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
    const policies = [read('public/_headers'), read('vercel.json')].map((t) => /default-src 'none';[^"\n]*/.exec(t)?.[0]);
    expect(policies[0]).toContain(` ${ONLINE.url};`);
    expect(policies[1]).toBe(policies[0]);
  });
});

describe('the server', () => {
  const checks = contract({ url: 'https://online.test', key: 'sb_publishable_test', fetch: (...args) => host.fetch(...args) });
  for (const step of checks.steps) it(step.name, step.run);
  it('leaves nothing behind', async () => {
    await checks.tidy();
    for (const table of ['hindsight.accounts', 'hindsight.documents', 'auth.users', 'auth.sessions']) expect((await host.db.query(`select 1 from ${table}`)).rows).toEqual([]);
  });
});

describe('the daily questions that keep the server awake', () => {
  const run = async (send: typeof fetch) => {
    const waits: number[] = [];
    const said: string[] = [];
    const fine = await keepAwake({ url: host.url, key: host.key, fetch: send, wait: async (seconds) => waits.push(seconds), say: (line) => said.push(line) });
    return { fine, waits, said };
  };
  /** How often the function asked the database for a name. */
  const counted = async (): Promise<number> => Number((await host.db.query<{ n: string }>(`select coalesce(sum(times), 0) as n from hindsight.tries where what like 'name-%'`)).rows[0].n);

  it('reach the database, and change nothing else there', async () => {
    const before = await counted();
    const { fine, waits, said } = await run((...a) => host.fetch(...a));
    expect([fine, waits.length, said.length]).toEqual([true, QUESTIONS - 1, QUESTIONS]);
    expect(await counted()).toBe(before + QUESTIONS);
    for (const table of ['hindsight.accounts', 'hindsight.documents', 'auth.users', 'auth.sessions']) expect((await host.db.query(`select 1 from ${table}`)).rows).toEqual([]);
  });

  it('are asked again after a short trouble', async () => {
    let n = 0;
    const { fine, waits, said } = await run(async (...a) => {
      n++;
      if (n === 1) throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND') });
      return n === 2 ? new Response('upstream', { status: 503 }) : host.fetch(...a);
    });
    expect(fine).toBe(true);
    expect(waits).toEqual([...WAITS.slice(0, 2), ...Array(QUESTIONS - 1).fill(1)]);
    expect(said.slice(0, 2)).toEqual(['No good answer: getaddrinfo ENOTFOUND', 'No good answer: 503 upstream']);
  });

  it('end in a failure when the database stays silent', async () => {
    // The function is there, but what is behind it isn't.
    const { fine, waits, said } = await run(async () => Response.json({ error: 'broken' }, { status: 500 }));
    expect([fine, waits, said.length]).toEqual([false, WAITS, WAITS.length + 1]);
  });
});

describe('the limits of the server', () => {
  type Data = any;
  const send = async (path: string, body: object, headers: Record<string, string> = {}): Promise<{ status: number; data: Data }> => {
    const r = await host.fetch(host.url + path, { method: 'POST', headers: { apikey: host.key, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    return { status: r.status, data: await r.json() };
  };
  const make = async (name: string, headers?: Record<string, string>) => send('/functions/v1/account', { do: 'create', name, password: `${name} plays chess`, recovery: await codeHash(newCode()) }, headers);
  const signIn = async (name: string): Promise<string> =>
    (await send('/auth/v1/token?grant_type=password', { email: await addressOf(name), password: `${name} plays chess` })).data.access_token;
  const rpc = async (name: string, args: object, pass: string): Promise<Data> => (await send(`/rest/v1/rpc/hindsight_${name}`, args, { authorization: `Bearer ${pass}` })).data;
  const doc = (k: string, i: string, bytes: number) => ({ k, i, d: Buffer.alloc(bytes, 1).toString('base64') });
  const limit = (what: string) => host.db.exec(`update hindsight.limits set ${what}`);

  it('hands out a long list in portions', async () => {
    await make('Ada');
    const pass = await signIn('Ada');
    let since = 0;
    for (let i = 0; i < 1300; i += 500) {
      since = (await rpc('push', { since, changes: Array.from({ length: Math.min(500, 1300 - i) }, (_, n) => doc('game', `g${i + n}`, 100)) }, pass)).rev;
    }
    // Ten large ones, and a review that does not count, because it only gets announced.
    since = (await rpc('push', { since, changes: [...Array.from({ length: 10 }, (_, n) => doc('puzzles', `p${n}`, 200_000)), doc('review', 'r', 250_000)] }, pass)).rev;
    expect(since).toBe(1311);
    const seen: string[] = [];
    const portions: number[] = [];
    for (let at = 0; at < since; ) {
      const r = await rpc('pull', { since: at }, pass);
      expect([r.head, r.rev > at]).toEqual([1311, true]);
      portions.push(r.docs.length);
      seen.push(...r.docs.map((d: Data) => `${d.k} ${d.i}`));
      at = r.rev;
    }
    expect(new Set(seen).size).toBe(1311);
    expect(portions).toEqual([1000, 303, 3, 3, 2]);
    // A document larger than a portion still gets through.
    await limit('document_bytes = 2000000');
    since = (await rpc('push', { since, changes: [doc('puzzles', 'huge', 900_000), doc('game', 'last', 10)] }, pass)).rev;
    await limit('document_bytes = 262144');
    expect((await rpc('pull', { since: 1311 }, pass)).docs.map((d: Data) => d.i)).toEqual(['huge']);
    expect((await rpc('pull', { since: 1312 }, pass)).docs.map((d: Data) => d.i)).toEqual(['last']);
  });

  it('hands out reviews as many as fit', async () => {
    await make('Bo');
    const pass = await signIn('Bo');
    await rpc('push', { since: 0, changes: Array.from({ length: 5 }, (_, n) => doc('review', `r${n}`, 200_000)) }, pass);
    expect((await rpc('fetch', { kind: 'review', ids: ['r4', 'r3', 'gone', 'r2', 'r1', 'r0'] }, pass)).docs.map((d: Data) => d.i)).toEqual(['r4', 'r3', 'r2']);
  });

  it('counts what an account takes, and stops when it is full', async () => {
    await make('Cleo');
    const pass = await signIn('Cleo');
    await limit('account_bytes = 5000');
    const first = await rpc('push', { since: 0, changes: [doc('game', 'a', 2000), doc('game', 'b', 2000), doc('game', 'c', 2000), doc('game', 'd', 100)] }, pass);
    expect(first).toEqual({ rev: 3, bytes: 4100 + 3 * 160, refused: [{ k: 'game', i: 'c', why: 'full' }] });
    // Making something smaller, or deleting it, always works.
    const next = await rpc('push', { since: 3, changes: [doc('game', 'a', 500), { k: 'game', i: 'b', d: null }, doc('game', 'c', 2000)] }, pass);
    expect(next).toEqual({ rev: 6, bytes: 500 + 100 + 2000 + 4 * 160, refused: [] });
    const { rows } = await host.db.query(`select a.bytes = sum(160 + coalesce(octet_length(d.data), 0)) as right from hindsight.accounts a join hindsight.documents d on d.account = a.id where a.key = 'cleo' group by a.bytes`);
    expect(rows).toEqual([{ right: true }]);
    await limit('account_bytes = 31457280');
  });

  it('takes nothing more once the whole database is full, and lets people make room', async () => {
    await make('Dora');
    const pass = await signIn('Dora');
    await rpc('push', { since: 0, changes: [doc('game', 'a', 1000)] }, pass);
    await limit('database_bytes = 1000');
    const r = await rpc('push', { since: 1, changes: [doc('game', 'b', 10), doc('game', 'a', 900)] }, pass);
    expect(r).toMatchObject({ rev: 2, refused: [{ k: 'game', i: 'b', why: 'crowded' }] });
    expect(await make('Eli')).toEqual({ status: 503, data: { error: 'closed' } });
    await limit('database_bytes = 440401920');
  });

  it('lets one device go first when two send at the same time', async () => {
    await make('Finn');
    const [one, two] = [await signIn('Finn'), await signIn('Finn')];
    const answers = await Promise.all([one, two].map((pass, n) => rpc('push', { since: 0, changes: [doc('game', `g${n}`, 10)] }, pass)));
    expect(answers.map((a) => a.rev ?? a.error).sort()).toEqual([1, 'behind']);
  });

  it('refuses documents that are none, and writes nothing of the rest', async () => {
    const pass = await signIn('Finn');
    for (const changes of [{}, 'x', [doc('Game!', 'a', 1)], [{ k: 'game', i: 'ok', d: 'AAAA' }, { k: 'game', d: 'AAAA' }], [{ k: 'game', i: 'x', d: '%%%' }], [doc('game', 'x'.repeat(101), 1)], Array(501).fill(doc('game', 'a', 1))]) {
      expect((await rpc('push', { since: 1, changes }, pass)).code, JSON.stringify(changes).slice(0, 60)).toMatch(/^2/);
    }
    expect((await rpc('pull', { since: 0 }, pass)).head).toBe(1);
  });

  it('asks for the password again before anything that can not be undone', async () => {
    host.clock.ahead = -900;
    const old = await signIn('Finn');
    host.clock.ahead = 0;
    expect(await rpc('pull', { since: 0 }, old)).toMatchObject({ head: 1 });
    expect(await rpc('recovery', { recovery: 'a'.repeat(64) }, old)).toEqual({ error: 'password' });
    expect(await send('/functions/v1/account', { do: 'delete' }, { authorization: `Bearer ${old}` })).toEqual({ status: 403, data: { error: 'password' } });
    // An hour later the pass itself has run out.
    host.clock.ahead = 3600;
    expect((await send('/rest/v1/rpc/hindsight_pull', { since: 0 }, { authorization: `Bearer ${old}` })).status).toBe(401);
    host.clock.ahead = 0;
  });

  it('lets one visitor make twenty accounts an hour, and knows them by a hash only', async () => {
    const from = { 'cf-connecting-ip': '203.0.113.7' };
    const answers: number[] = [];
    for (let i = 0; i < 21; i++) answers.push((await make(`Kim ${i}`, from)).status);
    expect(answers).toEqual([...Array(20).fill(200), 429]);
    expect((await make('Lou', { 'cf-connecting-ip': '203.0.113.8' })).status).toBe(200);
    expect(JSON.stringify((await host.db.query('select * from hindsight.tries')).rows)).not.toContain('203.0.113');
  });

  it('stops new accounts for the day at a limit', async () => {
    await limit('accounts_a_day = 5');
    expect(await make('Mia', { 'cf-connecting-ip': '203.0.113.9' })).toEqual({ status: 503, data: { error: 'closed' } });
    await limit('accounts_a_day = 200');
  });

  it('frees a name that was left behind half way', async () => {
    const stray = async (age: string) => {
      const r = await host.fetch(`${host.url}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: host.secret }, body: JSON.stringify({ email: await addressOf('Nora'), password: 'whatever it was' }) });
      await host.db.query(`update auth.users set created_at = now() - interval '${age}' where id = $1`, [((await r.json()) as Data).id]);
    };
    await stray('10 seconds');
    // It may still be on its way.
    expect(await make('Nora')).toEqual({ status: 409, data: { error: 'taken' } });
    await host.db.exec(`update auth.users set created_at = now() - interval '5 minutes' where not exists (select from hindsight.accounts a where a.id = auth.users.id)`);
    expect(await make('Nora')).toEqual({ status: 200, data: {} });
    expect(await signIn('Nora')).toBeTruthy();
  });

  it('leaves no half of an account when the database does not answer', async () => {
    const real = host.fetch;
    host.fetch = async (input, init) => (String(input).endsWith('/hindsight_open') ? new Response('down', { status: 503 }) : real(input, init));
    const quiet = console.error;
    console.error = () => {};
    // The function calls the host it was given, so the broken one has to stand in for it.
    const { handle } = await import('../supabase/functions/account/logic');
    const request = new Request(`${host.url}/functions/v1/account`, { method: 'POST', headers: { apikey: host.key }, body: JSON.stringify({ do: 'create', name: 'Omar', password: 'Omar plays chess', recovery: 'b'.repeat(64) }) });
    const r = await handle(request, { url: host.url, secret: host.secret, keys: [host.key] }, host.fetch);
    expect([r.status, await r.json()]).toEqual([500, { error: 'broken' }]);
    host.fetch = real;
    console.error = quiet;
    expect((await host.db.query('select 1 from auth.users where email = $1', [await addressOf('Omar')])).rows).toEqual([]);
    expect((await make('Omar')).status).toBe(200);
  });

  it('reads its keys from the names that Supabase gives them', async () => {
    const { readEnv } = await import('../supabase/functions/account/logic');
    const env = (vars: Record<string, string>) => readEnv((name) => vars[name]);
    expect(env({ SUPABASE_URL: 'u', SUPABASE_SECRET_KEYS: '{"other":"a","default":"b"}', SUPABASE_PUBLISHABLE_KEYS: '{"default":"p"}', SUPABASE_ANON_KEY: 'q', SUPABASE_SERVICE_ROLE_KEY: 'r' })).toEqual({ url: 'u', secret: 'b', keys: ['p', 'q'] });
    expect(env({ SUPABASE_URL: 'u', SUPABASE_ANON_KEY: 'q', SUPABASE_SERVICE_ROLE_KEY: 'r' })).toEqual({ url: 'u', secret: 'r', keys: ['q'] });
  });
});
