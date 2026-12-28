/**
 * A stand-in for a Supabase project: the real rules from supabase/migrations in a Postgres inside this process, the real
 * server function, and as much of Supabase Auth as the app uses. The browser tests load this file with plain Node, so it has
 * no path aliases and nothing that needs a compiler.
 */
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { handle } from '../../supabase/functions/account/logic.ts';

const MIGRATIONS = new URL('../../supabase/migrations/', import.meta.url);
const read = (url: URL): string => readFileSync(url, 'utf8');

interface Person {
  id: string;
  /** What the account function wrote down about it. */
  about: object;
  email: string;
  password: string;
  made: string;
}

interface Session {
  id: string;
  person: string;
  signedIn: number;
  /** The one that is good for a new pass. */
  token: string;
}

export interface Host {
  url: string;
  key: string;
  secret: string;
  db: PGlite;
  fetch: typeof fetch;
  /** Seconds that the clock of the sign-in service is ahead. */
  clock: { ahead: number };
  /** Every request that came in, as "POST /rest/v1/rpc/hindsight_pull". */
  log: string[];
  /** What to do to a request before it is answered. Throw to have the connection fail. */
  before: ((path: string, request: Request) => Response | void | Promise<Response | void>) | null;
  close: () => Promise<void>;
}

const json = (status: number, body: unknown): Response =>
  new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
const wrong = (status: number, error_code: string): Response => json(status, { code: status, error_code, msg: error_code.replaceAll('_', ' ') });
const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');

export async function startHost(url = 'https://online.test', key = 'sb_publishable_test'): Promise<Host> {
  const db = new PGlite();
  await db.exec(read(new URL('./stage.sql', import.meta.url)));
  await db.exec('set role owner_of_all');
  for (const file of readdirSync(MIGRATIONS).sort()) await db.exec(read(new URL(file, MIGRATIONS)));
  await db.exec('reset role');

  const secret = 'sb_secret_test';
  const people = new Map<string, Person>();
  const sessions = new Map<string, Session>();
  const clock = { ahead: 0 };
  const now = (): number => Math.floor(Date.now() / 1000) + clock.ahead;

  const grant = (session: Session): object => {
    const person = people.get(session.person)!;
    session.token = randomUUID();
    const claims = {
      iss: `${url}/auth/v1`, sub: person.id, aud: 'authenticated', role: 'authenticated', email: person.email, iat: now(), exp: now() + 3600,
      session_id: session.id, aal: 'aal1', amr: [{ method: 'password', timestamp: session.signedIn }],
    };
    return { access_token: `${part({ alg: 'none' })}.${part(claims)}.test`, token_type: 'bearer', expires_in: 3600, expires_at: now() + 3600, refresh_token: session.token, user: { id: person.id, email: person.email, created_at: person.made, user_metadata: person.about } };
  };
  const end = async (id: string): Promise<void> => {
    sessions.delete(id);
    await db.query('delete from auth.sessions where id = $1', [id]);
  };
  const endAll = async (person: string, except?: string): Promise<void> => {
    for (const s of [...sessions.values()]) if (s.person === person && s.id !== except) await end(s.id);
  };
  const claimsOf = (request: Request): { sub: string; session_id: string; exp: number } | null => {
    const pass = /^Bearer .+\.(.+)\.test$/.exec(request.headers.get('authorization') ?? '')?.[1];
    const claims = pass ? JSON.parse(Buffer.from(pass, 'base64url').toString()) : null;
    return claims && claims.exp > now() ? claims : null;
  };
  const weak = (password: string): boolean => [...password].length < 6;

  async function auth(path: string, request: Request, query: URLSearchParams): Promise<Response> {
    const body = request.method === 'GET' || request.method === 'DELETE' ? {} : JSON.parse((await request.text()) || '{}');
    if (path === '/token' && query.get('grant_type') === 'password') {
      const person = [...people.values()].find((p) => p.email === body.email);
      if (!person || person.password !== body.password) return wrong(400, 'invalid_credentials');
      const session: Session = { id: randomUUID(), person: person.id, signedIn: now(), token: '' };
      sessions.set(session.id, session);
      await db.query('insert into auth.sessions (id, user_id) values ($1, $2)', [session.id, person.id]);
      return json(200, grant(session));
    }
    if (path === '/token') {
      const session = [...sessions.values()].find((s) => s.token === body.refresh_token);
      return session ? json(200, grant(session)) : wrong(400, 'refresh_token_not_found');
    }
    if (path.startsWith('/admin/users')) {
      if (request.headers.get('apikey') !== secret) return wrong(401, 'no_authorization');
      const id = path.slice('/admin/users/'.length);
      const person = people.get(id);
      if (id && !person) return wrong(404, 'user_not_found');
      if (request.method === 'DELETE') {
        await endAll(id);
        people.delete(id);
        await db.query('delete from auth.users where id = $1', [id]);
        return json(200, {});
      }
      if (body.password !== undefined && weak(body.password)) return wrong(422, 'weak_password');
      if (body.email && [...people.values()].some((p) => p.email === body.email && p.id !== id)) return wrong(422, 'email_exists');
      if (request.method === 'POST') {
        const made: Person = { id: randomUUID(), about: body.user_metadata ?? {}, email: body.email, password: body.password, made: new Date().toISOString() };
        await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [made.id, made.email, body.user_metadata ?? {}]);
        people.set(made.id, made);
        return json(200, { id: made.id, email: made.email });
      }
      if (body.email) person!.email = body.email;
      if (body.user_metadata) person!.about = body.user_metadata;
      if (body.password) {
        person!.password = body.password;
        await endAll(id);
      }
      await db.query('update auth.users set email = $2, raw_user_meta_data = coalesce($3, raw_user_meta_data) where id = $1', [id, person!.email, body.user_metadata ?? null]);
      return json(200, { id, email: person!.email });
    }
    const claims = claimsOf(request);
    const session = claims && sessions.get(claims.session_id);
    if (!claims) return wrong(403, 'bad_jwt');
    if (!session) return wrong(403, 'session_not_found');
    const person = people.get(claims.sub)!;
    if (path === '/logout') {
      if (query.get('scope') === 'local') await end(session.id);
      else await endAll(person.id, query.get('scope') === 'others' ? session.id : undefined);
      return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*' } });
    }
    if (path === '/user' && request.method === 'PUT') {
      if (weak(body.password)) return wrong(422, 'weak_password');
      if (body.password === person.password) return wrong(422, 'same_password');
      person.password = body.password;
      await endAll(person.id, session.id);
    }
    return path === '/user' ? json(200, { id: person.id, email: person.email }) : wrong(404, 'not_found');
  }

  async function rpc(name: string, request: Request): Promise<Response> {
    if (!/^[a-z_]+$/.test(name)) return json(404, { code: 'PGRST202', message: 'No such function' });
    const args = JSON.parse((await request.text()) || '{}') as Record<string, unknown>;
    const passed = request.headers.has('authorization');
    const claims = claimsOf(request);
    if (passed && !claims) return json(401, { code: 'PGRST303', message: 'JWT expired' });
    const role = claims ? 'authenticated' : request.headers.get('apikey') === secret ? 'service_role' : 'anon';
    try {
      const result = await db.transaction(async (tx: Transaction) => {
        await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims ? JSON.stringify(claims) : '']);
        await tx.exec(`set local role ${role}`);
        const names = Object.keys(args).filter((n) => /^[a-z_]+$/.test(n));
        const r = await tx.query<{ r: unknown }>(`select public.${name}(${names.map((n, i) => `"${n}" => $${i + 1}`).join(', ')}) as r`, names.map((n) => args[n]));
        return r.rows[0].r;
      });
      return json(200, result);
    } catch (e) {
      const { code, message } = e as { code?: string; message: string };
      return json(code === '42501' ? (role === 'anon' ? 401 : 403) : code === '42883' ? 404 : 400, { code, message });
    }
  }

  const host: Host = {
    url, key, secret, db, clock, log: [], before: null,
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const { pathname, searchParams } = new URL(request.url);
      const inner = request.headers.get('apikey') === secret;
      if (!inner) {
        host.log.push(`${request.method} ${pathname}`);
        const instead = await host.before?.(pathname, request);
        if (instead) return instead;
      }
      if (request.method === 'OPTIONS' && !pathname.startsWith('/functions/')) {
        return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*' } });
      }
      if (pathname === '/functions/v1/account') return handle(request, { url, secret, keys: [key] }, host.fetch);
      if (!inner && request.headers.get('apikey') !== key) return json(401, { message: 'No API key found in request' });
      if (pathname.startsWith('/auth/v1/')) return auth(pathname.slice('/auth/v1'.length), request, searchParams);
      if (pathname.startsWith('/rest/v1/rpc/')) return rpc(pathname.slice('/rest/v1/rpc/'.length), request);
      return json(404, { code: 'PGRST205', message: 'No such table' });
    },
    close: () => db.close(),
  };
  return host;
}
