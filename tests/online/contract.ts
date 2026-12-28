/**
 * What the app relies on, as a list of checks for any server: the stand-in of the tests, or a real project
 * ("npm run online:check"). They make two accounts with random names and delete them again.
 */
import { addressOf, codeHash, newCode } from '../../supabase/functions/account/names.ts';

export interface Server {
  url: string;
  key: string;
  fetch: typeof fetch;
}

export interface Step {
  name: string;
  run: () => Promise<void>;
}

type Data = any;
interface Reply {
  status: number;
  data: Data;
}

const pack = (text: string): string => Buffer.from(text).toString('base64');
const unpack = (data: string): string => Buffer.from(data, 'base64').toString();

/** As text, whatever order the parts of an object come in. */
const plain = (value: unknown): string =>
  JSON.stringify(value, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

function is(got: unknown, wanted: unknown, what: string): void {
  const [a, b] = [plain(got), plain(wanted)];
  if (a !== b) throw new Error(`${what}: got ${a}, wanted ${b}`);
}

export function contract(server: Server): { steps: Step[]; tidy: () => Promise<void> } {
  const send = async (method: string, path: string, body?: object, pass?: string, headers: Record<string, string> = {}): Promise<Reply> => {
    const r = await server.fetch(server.url + path, {
      method, headers: { apikey: server.key, 'content-type': 'application/json', ...(pass && { authorization: `Bearer ${pass}` }), ...headers }, body: body && JSON.stringify(body),
    });
    const text = await r.text();
    let data: Data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { status: r.status, data };
  };
  const account = (what: object, pass?: string): Promise<Reply> => send('POST', '/functions/v1/account', what, pass);
  const rpc = (name: string, args: object, pass?: string): Promise<Reply> => send('POST', `/rest/v1/rpc/hindsight_${name}`, args, pass);
  const signIn = async (name: string, password: string): Promise<Reply> => send('POST', '/auth/v1/token?grant_type=password', { email: await addressOf(name), password });
  const passOf = async (name: string, password: string): Promise<{ pass: string; refresh: string }> => {
    const r = await signIn(name, password);
    is(r.status, 200, `Signing in as ${name}`);
    return { pass: r.data.access_token, refresh: r.data.refresh_token };
  };

  const tag = Math.random().toString(36).slice(2, 8);
  const ada = { name: `Ada ${tag}`, password: `first-${tag}-word`, code: newCode() };
  const bo = { name: `Bo ${tag}`, password: `other-${tag}-word`, code: newCode() };
  const alive = new Map<string, { name: string; password: string }>();
  let id = '';
  let phone = { pass: '', refresh: '' };
  let laptop = { pass: '', refresh: '' };
  let boPass = '';

  const steps: Step[] = [
    {
      name: 'refuses what can not become an account',
      run: async () => {
        const recovery = await codeHash(ada.code);
        for (const [what, why] of [
          [{ name: ada.name, password: 'short', recovery }, 'short'],
          [{ name: ada.name, password: 'password1', recovery }, 'easy'],
          [{ name: ada.name, password: 'x1'.repeat(40), recovery }, 'long'],
          [{ name: '   ', password: ada.password, recovery }, 'name'],
          [{ name: 'n'.repeat(25), password: ada.password, recovery }, 'name'],
          [{ name: ada.name, password: ada.password, recovery: 'none' }, 'request'],
        ] as const) is(await account({ do: 'create', ...what }), { status: 400, data: { error: why } }, `Creating with ${why}`);
        is((await account({ do: 'something' })).status, 400, 'An unknown request');
        is((await send('POST', '/functions/v1/account', { do: 'create' }, undefined, { apikey: 'nothing' })).status, 401, 'Without the key of the project');
      },
    },
    {
      name: 'makes an account, and every name only once',
      run: async () => {
        is(await account({ do: 'create', name: ada.name, password: ada.password, recovery: await codeHash(ada.code) }), { status: 200, data: {} }, 'Creating the first');
        alive.set('ada', ada);
        const again = `  ${ada.name.toUpperCase()} `;
        is(await account({ do: 'create', name: again, password: bo.password, recovery: await codeHash(bo.code) }), { status: 409, data: { error: 'taken' } }, 'The same name in capitals');
        is(await account({ do: 'create', name: bo.name, password: bo.password, recovery: await codeHash(bo.code) }), { status: 200, data: {} }, 'Creating the second');
        alive.set('bo', bo);
      },
    },
    {
      name: 'signs in with the right password only',
      run: async () => {
        const no = await signIn(ada.name, 'not-the-password');
        is([no.status, no.data.error_code], [400, 'invalid_credentials'], 'A wrong password');
        is((await signIn(`Nobody ${tag}`, ada.password)).data.error_code, 'invalid_credentials', 'A name that nobody has');
        phone = await passOf(ada.name.toLowerCase(), ada.password);
        const other = await signIn(ada.name, ada.password);
        laptop = { pass: other.data.access_token, refresh: other.data.refresh_token };
        id = other.data.user.id;
        is(other.data.user.user_metadata.name, ada.name, 'The name that comes with the pass');
        boPass = (await passOf(bo.name, bo.password)).pass;
      },
    },
    {
      name: 'gives a pass on in exchange for its token',
      run: async () => {
        const r = await send('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: laptop.refresh });
        is(r.status, 200, 'Refreshing');
        laptop = { pass: r.data.access_token, refresh: r.data.refresh_token };
      },
    },
    {
      name: 'keeps documents in order and hands them to the other device',
      run: async () => {
        const empty = await rpc('pull', { since: 0 }, phone.pass);
        is([empty.status, empty.data.docs, empty.data.rev, empty.data.head, empty.data.name], [200, [], 0, 0, ada.name], 'A new account');
        const first = await rpc('push', { since: 0, changes: [{ k: 'me', i: 'me', d: pack('one') }, { k: 'game', i: 'g1', d: pack('two ♞') }, { k: 'review', i: 'g1', d: pack('three') }] }, phone.pass);
        is([first.status, first.data.rev, first.data.refused], [200, 3, []], 'Sending three documents');
        const got = (await rpc('pull', { since: 0 }, laptop.pass)).data;
        is(got.docs.map((d: Data) => [d.k, d.i, d.r, 'd' in d ? unpack(d.d) : d.n]), [['me', 'me', 1, 'one'], ['game', 'g1', 2, 'two ♞'], ['review', 'g1', 3, 5]], 'What the other device gets');
        is([got.rev, got.head, got.bytes, first.data.bytes], [3, 3, got.bytes, got.bytes], 'How far it is');
        const review = await rpc('fetch', { kind: 'review', ids: ['nothing', 'g1'] }, laptop.pass);
        is(review.data.docs.map((d: Data) => [d.i, unpack(d.d)]), [['g1', 'three']], 'The review itself');
      },
    },
    {
      name: 'takes nothing from a device that is behind',
      run: async () => {
        const late = await rpc('push', { since: 2, changes: [{ k: 'game', i: 'g1', d: pack('too late') }] }, laptop.pass);
        is(late.data, { error: 'behind', head: 3 }, 'Sending without having looked');
        is((await rpc('pull', { since: 3 }, phone.pass)).data.docs, [], 'What it left behind');
      },
    },
    {
      name: 'passes deletions on',
      run: async () => {
        const gone = await rpc('push', { since: 3, changes: [{ k: 'game', i: 'g1', d: null }, { k: 'review', i: 'g1', d: null }, { k: 'game', i: 'never', d: null }] }, laptop.pass);
        is([gone.data.rev, gone.data.refused], [5, []], 'Deleting two, and one that was never there');
        is((await rpc('pull', { since: 3 }, phone.pass)).data.docs, [{ d: null, i: 'g1', k: 'game', r: 4 }, { d: null, i: 'g1', k: 'review', r: 5 }], 'What the other device hears');
        is((await rpc('pull', { since: 0 }, phone.pass)).data.docs.map((d: Data) => d.k), ['me'], 'What a new device hears');
      },
    },
    {
      name: 'refuses a document that is too large, and takes the others',
      run: async () => {
        const large = Buffer.alloc(256 * 1024 + 1, 7).toString('base64');
        const r = await rpc('push', { since: 5, changes: [{ k: 'review', i: 'large', d: large }, { k: 'game', i: 'g2', d: pack('fits') }] }, phone.pass);
        is([r.data.rev, r.data.refused], [6, [{ i: 'large', k: 'review', why: 'large' }]], 'One of two');
      },
    },
    {
      name: 'keeps people apart',
      run: async () => {
        is((await rpc('pull', { since: 0 }, boPass)).data.docs, [], 'Somebody else looks');
        await rpc('push', { since: 0, changes: [{ k: 'review', i: 'mine', d: pack('of Bo') }] }, boPass);
        is((await rpc('fetch', { kind: 'review', ids: ['mine'] }, phone.pass)).data.docs, [], 'Asking for a document of somebody else');
        is((await rpc('fetch', { kind: 'game', ids: ['g2'] }, boPass)).data.docs, [], 'And the other way round');
      },
    },
    {
      name: 'is closed to everybody else',
      run: async () => {
        const nobody = '00000000-0000-4000-8000-000000000000';
        const mine = { pull: { since: 0 }, fetch: { kind: 'game', ids: ['g2'] }, push: { since: 0, changes: [] }, recovery: { recovery: '0'.repeat(64) } };
        const server = {
          open: { id: nobody, name: 'X', key: 'x', recovery: '0'.repeat(64) }, look_up: { key: ada.name.toLowerCase(), address: 'x' }, rename: { id: nobody, name: 'X', key: 'x' },
          name_of: { id }, recover: { id: nobody, recovery: '0'.repeat(64) }, allow: { what: 'x', who: 'x', seconds: 60, most: 1 },
        };
        for (const [name, args] of Object.entries({ ...mine, ...server })) {
          const r = await rpc(name, args);
          if (r.status !== 401 || r.data.code !== '42501') throw new Error(`${name} without a pass: ${r.status} ${JSON.stringify(r.data)}`);
        }
        for (const [name, args] of Object.entries(server)) {
          const r = await rpc(name, args, phone.pass);
          if (r.status !== 403 || r.data.code !== '42501') throw new Error(`${name} for somebody signed in: ${r.status} ${JSON.stringify(r.data)}`);
        }
        for (const table of ['accounts', 'documents', 'limits', 'tries']) {
          for (const headers of [{}, { 'accept-profile': 'hindsight' }]) {
            const r = await send('GET', `/rest/v1/${table}?select=*`, undefined, phone.pass, headers as Record<string, string>);
            if (r.status !== 404 && r.status !== 406) throw new Error(`The table ${table}: ${r.status} ${JSON.stringify(r.data)}`);
          }
        }
      },
    },
    {
      name: 'gives an account another name',
      run: async () => {
        is(await account({ do: 'rename', name: bo.name.toUpperCase() }, phone.pass), { status: 409, data: { error: 'taken' } }, 'A name that is taken');
        const name = `Ada B ${tag}`;
        is(await account({ do: 'rename', name }, phone.pass), { status: 200, data: { name } }, 'A free name');
        const old = ada.name;
        ada.name = name;
        is((await rpc('pull', { since: 6 }, laptop.pass)).data.name, name, 'The name on the other device');
        is((await signIn(old, ada.password)).data.error_code, 'invalid_credentials', 'The old name');
        is(await account({ do: 'name', id }), { status: 200, data: { name } }, 'What a device hears that only knows the old one');
        phone = await passOf(name, ada.password);
        is((await account({ do: 'rename', name: 'X' })).status, 401, 'Without a pass');
      },
    },
    {
      name: 'changes the password, and signs the other devices out',
      run: async () => {
        const next = `second-${tag}-word`;
        const same = await send('PUT', '/auth/v1/user', { password: ada.password }, phone.pass);
        is([same.status, same.data.error_code], [422, 'same_password'], 'The same password again');
        is((await send('PUT', '/auth/v1/user', { password: next }, phone.pass)).status, 200, 'A new password');
        const old = ada.password;
        ada.password = next;
        is((await signIn(ada.name, old)).data.error_code, 'invalid_credentials', 'The old password');
        is((await rpc('pull', { since: 6 }, laptop.pass)).data, { error: 'ended' }, 'The pass of the other device');
        is((await send('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: laptop.refresh })).status, 400, 'Its token');
        is((await rpc('pull', { since: 6 }, phone.pass)).data.docs, [], 'This device');
        laptop = await passOf(ada.name, next);
      },
    },
    {
      name: 'lets somebody back in who has the recovery code',
      run: async () => {
        const next = `third-${tag}-word`;
        const code = newCode();
        const recovery = await codeHash(code);
        const wrong = { status: 403, data: { error: 'code' } };
        is(await account({ do: 'recover', name: ada.name, code: newCode(), password: next, recovery }), wrong, 'A wrong code');
        is(await account({ do: 'recover', name: `Nobody ${tag}`, code: ada.code, password: next, recovery }), wrong, 'A wrong name');
        is(await account({ do: 'recover', name: bo.name, code: ada.code, password: next, recovery }), wrong, 'The code of somebody else');
        is(await account({ do: 'recover', name: ada.name, code: ` ${ada.code.toLowerCase().replaceAll('-', ' ')}`, password: next, recovery }), { status: 200, data: {} }, 'The right code');
        const used = ada.code;
        Object.assign(ada, { code, password: next });
        is((await rpc('pull', { since: 6 }, phone.pass)).data, { error: 'ended' }, 'A device that was signed in');
        is(await account({ do: 'recover', name: ada.name, code: used, password: `fourth-${tag}-word`, recovery }), wrong, 'The same code once more');
        phone = await passOf(ada.name, next);
        is((await rpc('pull', { since: 0 }, phone.pass)).data.docs.map((d: Data) => d.i), ['me', 'g2'], 'Nothing is lost');
      },
    },
    {
      name: 'gives out another recovery code',
      run: async () => {
        const code = newCode();
        is(await rpc('recovery', { recovery: await codeHash(code) }, phone.pass), { status: 200, data: {} }, 'Right after signing in');
        ada.code = code;
      },
    },
    {
      name: 'signs one device out, or all of them',
      run: async () => {
        laptop = await passOf(ada.name, ada.password);
        is((await send('POST', '/auth/v1/logout?scope=local', undefined, laptop.pass)).status, 204, 'Signing out');
        is((await rpc('pull', { since: 0 }, laptop.pass)).data, { error: 'ended' }, 'Its pass');
        is((await rpc('pull', { since: 6 }, phone.pass)).data.docs, [], 'The other device');
      },
    },
    {
      name: 'deletes an account with everything in it',
      run: async () => {
        is(await account({ do: 'delete' }), { status: 401, data: { error: 'ended' } }, 'Without a pass');
        is(await account({ do: 'delete' }, phone.pass), { status: 200, data: {} }, 'With one');
        alive.delete('ada');
        is((await rpc('pull', { since: 0 }, phone.pass)).data, { error: 'gone' }, 'The pass');
        is((await signIn(ada.name, ada.password)).data.error_code, 'invalid_credentials', 'Signing in');
        is(await account({ do: 'name', id }), { status: 410, data: { error: 'gone' } }, 'Asking what it is called');
        is(await account({ do: 'create', name: ada.name, password: ada.password, recovery: await codeHash(ada.code) }), { status: 200, data: {} }, 'The name is free again');
        alive.set('ada', ada);
        is((await rpc('pull', { since: 0 }, (await passOf(ada.name, ada.password)).pass)).data.docs, [], 'And empty');
        is((await rpc('pull', { since: 0 }, boPass)).data.docs.length, 1, 'Nobody else is touched');
      },
    },
    {
      name: 'can be used from a web page',
      run: async () => {
        const r = await server.fetch(`${server.url}/functions/v1/account`, {
          method: 'OPTIONS', headers: { origin: 'https://example.com', 'access-control-request-method': 'POST', 'access-control-request-headers': 'apikey,authorization,content-type' },
        });
        is([r.status, r.headers.get('access-control-allow-origin'), ['apikey', 'authorization', 'content-type'].every((h) => r.headers.get('access-control-allow-headers')?.includes(h))], [204, '*', true], 'The question a browser asks first');
      },
    },
  ];

  /** Deletes what is left, also after a check that failed. */
  const tidy = async (): Promise<void> => {
    for (const who of alive.values()) {
      const r = await signIn(who.name, who.password);
      if (r.status === 200) await account({ do: 'delete' }, r.data.access_token);
    }
  };
  return { steps, tidy };
}
