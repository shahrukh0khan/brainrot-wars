import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { PGlite, Transaction } from '@electric-sql/pglite';
import type { Plugin } from 'vite';
import { RoomError, handle, type Store } from '../supabase/functions/_shared/handler.ts';

/** The parts of a Supabase database the migration relies on, including its permissive default grants. */
const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export interface LocalRooms {
  pg: PGlite;
  store: Store;
  addUser(id: string): Promise<void>;
  /** Runs queries with exactly the rights a signed-in browser has on Supabase. */
  asUser<T>(id: string, run: (tx: Transaction) => Promise<T>): Promise<T>;
}

/** The real migration on an in-memory Postgres. */
export async function createLocalRooms(publication = true): Promise<LocalRooms> {
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = new PGlite();
  await pg.exec(SUPABASE_STUB);
  if (publication) await pg.exec('create publication supabase_realtime');
  const dir = fileURLToPath(new URL('../supabase/migrations/', import.meta.url));
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await pg.exec(readFileSync(dir + f, 'utf8'));

  return {
    pg,
    store: {
      rpc: (fn, args) => pg.transaction(async tx => {
        await tx.exec('set local role service_role');
        const names = Object.keys(args);
        const sql = `select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as v`;
        return (await tx.query<{ v: unknown }>(sql, Object.values(args))).rows[0].v;
      }),
    },
    addUser: async id => { await pg.query('insert into auth.users values ($1) on conflict do nothing', [id]); },
    asUser: (id, run) => pg.transaction(async tx => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: id, role: 'authenticated' })]);
      await tx.exec('set local role authenticated');
      return run(tx);
    }),
  };
}

/** A browser tab is a player: its random token maps to a stable user id. */
const userOf = (token: string) =>
  createHash('sha256').update(token).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5');

async function run(rooms: LocalRooms, user: string, body: any): Promise<unknown> {
  const sql = (text: string, params: unknown[]) =>
    rooms.asUser(user, async tx => (await tx.query<Record<string, unknown>>(text, params)).rows[0] ?? null);
  switch (body?.action) {
    // What the Supabase client does directly on tables, under the same row level security.
    case 'peek': return sql('select version, floor(extract(epoch from deadline) * 1000)::float8 as deadline from public.matches where id = $1', [body.matchId]);
    case 'saveReplay': return sql('insert into public.replays (code) values ($1) returning id', [body.code]);
    case 'loadReplay': return sql('select public.get_replay($1) as code', [body.id]);
    case 'discover': return sql('insert into public.fusion_discoveries (fusion) values ($1) on conflict do nothing', [body.fusion]);
    default: return handle(rooms.store, user, body);
  }
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    if ((size += c.length) > 300_000) throw new RoomError('That request is too large.');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new RoomError('Invalid request.'); }
}

/** Local stand-in for Supabase: POST /__rooms. State lives in memory until the server stops. */
export function devRooms(): Plugin {
  let rooms: Promise<LocalRooms> | undefined;
  const middleware = async (req: IncomingMessage, res: ServerResponse) => {
    const reply = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body ?? null));
    };
    try {
      const token = req.headers['x-room-token'];
      if (req.method !== 'POST' || typeof token !== 'string' || token.length < 16) return reply(400, { error: 'Invalid request.' });
      const body = await readBody(req);
      const db = await (rooms ??= createLocalRooms());
      const user = userOf(token);
      await db.addUser(user);
      reply(200, await run(db, user, body));
    } catch (e) {
      if (e instanceof RoomError) return reply(400, { error: e.message });
      console.error('[rooms]', e);
      reply(500, { error: 'The server had a problem. Try again.' });
    }
  };
  return {
    name: 'brainrot-dev-rooms',
    apply: 'serve',
    configureServer(server) { server.middlewares.use('/__rooms', middleware); },
    configurePreviewServer(server) { if (process.env.BW_LOCAL_ROOMS === '1') server.middlewares.use('/__rooms', middleware); },
  };
}
