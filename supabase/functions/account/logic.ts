/**
 * What the browser can not be trusted with: making an account, giving it a new password in exchange for the recovery code,
 * renaming it and deleting it. Everything else goes from the app straight to Supabase Auth and to the functions of the database.
 */
import { addressOf, codeHash, MAX_NAME, nameKey, passwordProblem, readCode, tidyName } from './names.ts';

export interface Env {
  url: string;
  /** Opens everything. Never leaves the server. */
  secret: string;
  /** The keys the app may come with. They are public. */
  keys: string[];
}

export function readEnv(get: (name: string) => string | undefined): Env {
  const named = (name: string): Record<string, string> => JSON.parse(get(name) || '{}');
  const secrets = named('SUPABASE_SECRET_KEYS');
  return {
    url: get('SUPABASE_URL') ?? '',
    secret: secrets.default ?? Object.values(secrets)[0] ?? get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    keys: [...Object.values(named('SUPABASE_PUBLISHABLE_KEYS')), get('SUPABASE_ANON_KEY') ?? ''].filter(Boolean),
  };
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type',
  'access-control-allow-methods': 'POST',
  'access-control-max-age': '86400',
};
const HOUR = 3600;
/** So long after the password was typed a session may still delete the account. */
const FRESH_SECONDS = 600;

/** An answer that the app has words for. */
class Refusal extends Error {
  why: string;
  status: number;
  constructor(why: string, status: number) {
    super(why);
    this.why = why;
    this.status = status;
  }
}
const refuse = (why: string, status: number): never => {
  throw new Refusal(why, status);
};

const answer = (status: number, body: object): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } });

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The name of a new or renamed account, as it is shown. */
function nameFrom(value: unknown): string {
  const name = tidyName(text(value));
  return nameKey(name) && name.length <= MAX_NAME ? name : refuse('name', 400);
}

function passwordFrom(value: unknown, name: string): string {
  const problem = passwordProblem(text(value), name);
  return problem ? refuse(problem, 400) : text(value);
}

const hashFrom = (value: unknown): string => (/^[0-9a-f]{64}$/.test(text(value)) ? text(value) : refuse('request', 400));

/** Compares without giving away by the time it takes how much was right. */
function same(a: string, b: string): boolean {
  let differs = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) differs |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
  return differs === 0;
}

/** Whoever is asking, as a hash that nobody can turn back into an address. */
async function visitor(request: Request, secret: string): Promise<string> {
  const address = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mark = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(address));
  return [...new Uint8Array(mark)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

interface Reply {
  ok: boolean;
  status: number;
  // The shape depends on the request, and on whether it went well.
  data: any;
}

async function act(request: Request, env: Env, call: typeof fetch): Promise<object> {
  if (request.method !== 'POST') return refuse('request', 405);
  if (!env.keys.includes(request.headers.get('apikey') ?? '')) return refuse('key', 401);
  const sent = await request.text();
  if (sent.length > 4096) return refuse('request', 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(sent) as Record<string, unknown>;
  } catch {
    return refuse('request', 400);
  }

  const ask = async (method: string, path: string, what?: object, pass?: string): Promise<Reply> => {
    const headers: Record<string, string> = { apikey: env.secret, 'content-type': 'application/json' };
    // The older kind of key is a pass itself.
    if (pass ?? env.secret.startsWith('eyJ')) headers.authorization = `Bearer ${pass ?? env.secret}`;
    const reply = await call(env.url + path, { method, headers, body: what && JSON.stringify(what) });
    const got = await reply.text();
    let data: unknown = null;
    try {
      data = got ? JSON.parse(got) : null;
    } catch {
      data = got;
    }
    return { ok: reply.ok, status: reply.status, data };
  };
  const failed = (what: string, r: Reply): never => {
    throw new Error(`${what}: ${r.status} ${JSON.stringify(r.data)?.slice(0, 300)}`);
  };
  const db = async (name: string, args: object): Promise<Reply['data']> => {
    const r = await ask('POST', `/rest/v1/rpc/hindsight_${name}`, args);
    return r.ok ? r.data : failed(name, r);
  };
  const people = (method: string, id: string, what?: object): Promise<Reply> => ask(method, `/auth/v1/admin/users${id && `/${id}`}`, what);
  /** What Supabase Auth said, in our words. */
  const refused = (what: string, r: Reply): never => {
    const code = r.data?.error_code;
    if (code === 'email_exists') return refuse('taken', 409);
    if (code === 'weak_password') return refuse('easy', 400);
    return failed(what, r);
  };
  const allow = async (what: string, most: number, seconds = HOUR): Promise<void> => {
    if (!(await db('allow', { what: `${what}-${seconds}`, who: await visitor(request, env.secret), seconds, most }))) refuse('often', 429);
  };
  /** The person whose pass came with the request, if Supabase Auth still knows the session. */
  const caller = async (): Promise<{ id: string; pass: string }> => {
    const pass = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
    if (!pass) return refuse('ended', 401);
    const r = await ask('GET', '/auth/v1/user', undefined, pass);
    if (r.status >= 500) return failed('user', r);
    return r.ok ? { id: r.data.id as string, pass } : refuse('ended', 401);
  };

  switch (body.do) {
    case 'create': {
      const name = nameFrom(body.name);
      const password = passwordFrom(body.password, name);
      const recovery = hashFrom(body.recovery);
      await allow('create', 20);
      await allow('create', 40, 24 * HOUR);
      const key = nameKey(name);
      const address = await addressOf(name);
      const found = await db('look_up', { key, address });
      if (found.id) return refuse('taken', 409);
      if (!found.room) return refuse('closed', 503);
      if (found.stray) await people('DELETE', found.stray);
      const made = await people('POST', '', { email: address, password, email_confirm: true, user_metadata: { name } });
      if (!made.ok) return refused('create', made);
      const id = made.data.id as string;
      try {
        const opened = await db('open', { id, name, key, recovery });
        if (opened.error) refuse(opened.error, 409);
      } catch (e) {
        await people('DELETE', id);
        throw e;
      }
      return {};
    }
    // A device that was signed out while the account got another name finds out what to sign in as.
    case 'name': {
      const id = text(body.id);
      if (!/^[0-9a-f-]{36}$/.test(id)) return refuse('request', 400);
      await allow('name', 60);
      const name = await db('name_of', { id });
      return name === null ? refuse('gone', 410) : { name };
    }
    case 'recover': {
      const name = text(body.name);
      const code = readCode(text(body.code));
      const password = passwordFrom(body.password, name);
      const recovery = hashFrom(body.recovery);
      await allow('recover', 20);
      const found = await db('look_up', { key: nameKey(name), address: await addressOf(name) });
      // The same answer for a wrong name and for a wrong code.
      if (!code || !found.recovery || !same(await codeHash(code), found.recovery)) return refuse('code', 403);
      // This signs every device out.
      const changed = await people('PUT', found.id, { password });
      if (!changed.ok) return refused('recover', changed);
      await db('recover', { id: found.id, recovery });
      return {};
    }
    case 'rename': {
      const name = nameFrom(body.name);
      const { id } = await caller();
      const was = await db('rename', { id, name, key: nameKey(name) });
      if (was.error) return refuse(was.error, was.error === 'gone' ? 410 : 409);
      const changed = await people('PUT', id, { email: await addressOf(name), email_confirm: true, user_metadata: { name } });
      if (!changed.ok) {
        await db('rename', { id, name: was.name, key: was.key });
        return refused('rename', changed);
      }
      return { name };
    }
    case 'delete': {
      const { id, pass } = await caller();
      const claims = JSON.parse(atob(pass.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { amr?: { method: string; timestamp: number }[] };
      const typed = Math.max(0, ...(claims.amr ?? []).filter((m) => m.method === 'password').map((m) => m.timestamp));
      if (typed < Date.now() / 1000 - FRESH_SECONDS) return refuse('password', 403);
      const gone = await people('DELETE', id);
      return gone.ok || gone.status === 404 ? {} : failed('delete', gone);
    }
    default:
      return refuse('request', 400);
  }
}

export async function handle(request: Request, env: Env, call: typeof fetch = fetch): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  try {
    return answer(200, await act(request, env, call));
  } catch (e) {
    if (e instanceof Refusal) return answer(e.status, { error: e.why });
    console.error(e instanceof Error ? e.message : String(e));
    return answer(500, { error: 'broken' });
  }
}
