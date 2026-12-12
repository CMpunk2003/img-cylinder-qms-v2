import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(__dirname, '..', '..')

// Minimal stand-in for the parts of Supabase the schema depends on.
const SUPABASE_STUB = `
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon nologin;
create role authenticated nologin;
grant usage on schema public to anon, authenticated;
grant usage on schema auth to anon, authenticated;
`
const SUPABASE_DEFAULT_GRANTS = `
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
`

export async function freshDb(opts: { seed?: boolean } = { seed: true }) {
  const db = new PGlite()
  await db.exec(SUPABASE_STUB)
  const dir = path.join(root, 'supabase', 'migrations')
  for (const f of fs.readdirSync(dir).sort()) {
    if (f.endsWith('_rls.sql')) await db.exec(SUPABASE_DEFAULT_GRANTS)
    await db.exec(fs.readFileSync(path.join(dir, f), 'utf8'))
  }
  if (opts.seed !== false) await db.exec(fs.readFileSync(path.join(root, 'supabase', 'seed.sql'), 'utf8'))
  return db
}

export type Db = Awaited<ReturnType<typeof freshDb>>

export async function one<T = any>(db: Db, sql: string, params: any[] = []): Promise<T> {
  const r = await db.query<T>(sql, params)
  return r.rows[0]
}
