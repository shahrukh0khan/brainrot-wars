import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { corsHeaders } from 'npm:@supabase/supabase-js@2.120.0/cors';
import { RoomError, handle, type Store } from '../_shared/handler.ts';

// Both variables are provided by the platform. The key bypasses RLS and never leaves this function.
const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
const secret = (keys && JSON.parse(keys).default) || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, secret, { auth: { persistSession: false, autoRefreshToken: false } });

const store: Store = {
  async rpc(fn, args) {
    const { data, error } = await admin.rpc(fn, args);
    if (error) throw error;
    return data;
  },
};

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return reply(405, { error: 'Invalid request.' });
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer /i, '') ?? '';
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return reply(401, { error: 'Your session has expired. Reload the page.' });

    if (Number(req.headers.get('Content-Length') ?? 0) > 8192) return reply(413, { error: 'Invalid request.' });
    const body = await req.json().catch(() => null);
    return reply(200, await handle(store, data.user.id, body));
  } catch (e) {
    if (e instanceof RoomError) return reply(400, { error: e.message });
    console.error(e);
    return reply(500, { error: 'The server had a problem. Try again.' });
  }
});
