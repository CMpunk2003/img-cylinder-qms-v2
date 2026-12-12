import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let client: SupabaseClient | null = null

export class ConfigError extends Error {}

/** Browser Supabase client. Row level security in the database decides what each signed-in person can see and do. */
export function supabase(): SupabaseClient {
  if (client) return client
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) throw new ConfigError('Supabase is not configured. Copy .env.example to .env.local and fill in your project URL and anon key.')
  client = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } })
  return client
}
