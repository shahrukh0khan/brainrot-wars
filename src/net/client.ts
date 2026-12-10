import type { SupabaseClient } from '@supabase/supabase-js';
import type { MatchView, RoomClient } from './types.ts';

const url: string | undefined = import.meta.env.VITE_SUPABASE_URL;
const key: string | undefined = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** 'local-dev' talks to the in-memory database of the Vite dev server. */
export const roomsMode: 'supabase' | 'local-dev' | 'off' =
  url && key ? 'supabase' : import.meta.env.DEV || import.meta.env.VITE_LOCAL_ROOMS === '1' ? 'local-dev' : 'off';

const POLL_MS = 2500;
const GRACE_MS = 2500;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const OFFLINE = 'Can’t reach the server. Check your connection and try again.';

interface Peek { version: number; deadline: number | null }
/** What differs between Supabase and the local dev server. */
interface Transport {
  match(body: Record<string, unknown>): Promise<MatchView>;
  /** Cheap read of the public match row. */
  peek(matchId: string): Promise<Peek | null>;
  /** Pushes new row versions; returns a stop function. */
  listen?(matchId: string, onVersion: (version: number) => void): () => void;
  saveReplay(code: string): Promise<string | null>;
  loadReplay(id: string): Promise<string | null>;
  discover(fusion: string): Promise<void>;
}

let client: RoomClient | null | undefined;

/** Null when this build has no multiplayer backend. */
export function createRooms(): RoomClient | null {
  return client ??= roomsMode === 'off' ? null : rooms(roomsMode === 'supabase' ? supabaseTransport() : localTransport());
}

function rooms(t: Transport): RoomClient {
  let skew = 0; // server clock minus ours
  const call = async (body: Record<string, unknown>) => {
    const v = await t.match(body);
    skew = v.now - Date.now();
    return v;
  };
  return {
    create: name => call({ action: 'create', name }),
    join: (matchId, name) => call({ action: 'join', matchId, name }),
    quick: (name, matchId) => call({ action: 'quick', name, matchId }),
    unqueue: matchId => call({ action: 'unqueue', matchId }),
    state: (matchId, since) => call({ action: 'state', matchId, since }),
    submit: (matchId, round, plan) => call({ action: 'submit', matchId, round, plan }),
    rematch: matchId => call({ action: 'rematch', matchId }),

    subscribe(matchId, onChange) {
      let stopped = false, seen = -1, timer: ReturnType<typeof setTimeout>;
      const changed = (version: number) => {
        if (stopped || version <= seen) return;
        seen = version;
        onChange();
      };
      const poll = async () => {
        const row = await t.peek(matchId).catch(() => null); // offline: the next poll tries again
        if (stopped) return;
        if (row) {
          // Past the deadline somebody has to ask for the state, which makes the server resolve the round.
          if (row.version === seen && row.deadline !== null && Date.now() + skew > row.deadline + GRACE_MS) onChange();
          else changed(row.version);
        }
        timer = setTimeout(poll, POLL_MS);
      };
      const stopListening = t.listen?.(matchId, changed);
      void poll();
      return () => { stopped = true; clearTimeout(timer); stopListening?.(); };
    },

    // Extras: a failure here must never interrupt the game.
    saveReplay: code => t.saveReplay(code).catch(() => null),
    loadReplay: async id => (UUID.test(id) ? t.loadReplay(id) : null),
    discover: fusion => t.discover(fusion).catch(() => {}),
  };
}

// ---------- Supabase ----------

function supabaseTransport(): Transport {
  let session: Promise<SupabaseClient> | undefined;
  const connect = async () => {
    const { createClient } = await import('@supabase/supabase-js');
    const sb = createClient(url!, key!);
    const { data } = await sb.auth.getSession();
    if (!data.session) {
      const { error } = await sb.auth.signInAnonymously();
      if (error) throw error;
    }
    return sb;
  };
  /** Loads supabase-js and signs in on first use; a failed attempt is retried by the next call. */
  const ready = () => session ??= connect().catch(e => {
    console.warn('[rooms]', e);
    session = undefined;
    throw new Error('Couldn’t sign in to multiplayer. Check your connection and try again.');
  });

  return {
    async match(body) {
      const sb = await ready();
      const { data, error } = await sb.functions.invoke('match', { body });
      if (!error) return data as MatchView;
      // HTTP errors carry the response; its body has the message written for the player.
      const reply = error.context instanceof Response ? await error.context.json().catch(() => null) : null;
      throw new Error(typeof reply?.error === 'string' ? reply.error : OFFLINE);
    },
    async peek(matchId) {
      const sb = await ready();
      const { data, error } = await sb.from('matches').select('version, deadline').eq('id', matchId).maybeSingle();
      if (error) throw error;
      return data && { version: data.version, deadline: data.deadline && Date.parse(data.deadline) };
    },
    listen(matchId, onVersion) {
      let stop = () => {}, stopped = false;
      void ready().then(sb => {
        if (stopped) return;
        // The random suffix keeps two subscriptions to one match apart.
        const channel = sb.channel(`match:${matchId}:${Math.random()}`)
          .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'matches', filter: `id=eq.${matchId}` },
            change => onVersion((change.new as { version: number }).version))
          .subscribe();
        stop = () => void sb.removeChannel(channel);
      }).catch(() => {}); // polling still covers us
      return () => { stopped = true; stop(); };
    },
    async saveReplay(code) {
      const sb = await ready();
      const { data, error } = await sb.from('replays').insert({ code }).select('id').single();
      if (error) throw error;
      return data.id;
    },
    async loadReplay(id) {
      const sb = await ready();
      const { data, error } = await sb.rpc('get_replay', { p_id: id });
      if (error) throw new Error('Couldn’t load that replay. Try again.');
      return data;
    },
    async discover(fusion) {
      const sb = await ready();
      await sb.from('fusion_discoveries').upsert({ fusion }, { onConflict: 'user_id,fusion', ignoreDuplicates: true });
    },
  };
}

// ---------- local dev server ----------

function localTransport(): Transport {
  // sessionStorage is per tab, so two tabs are two players.
  let token = sessionStorage.getItem('bw-room-token');
  if (!token) {
    token = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem('bw-room-token', token);
  }
  const headers = { 'Content-Type': 'application/json', 'X-Room-Token': token };
  const post = async <T,>(body: Record<string, unknown>): Promise<T> => {
    const res = await fetch('/__rooms', { method: 'POST', headers, body: JSON.stringify(body) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) throw new Error(data?.error ?? OFFLINE);
    return data as T;
  };
  return {
    match: body => post<MatchView>(body),
    peek: matchId => post<Peek | null>({ action: 'peek', matchId }),
    saveReplay: async code => (await post<{ id: string }>({ action: 'saveReplay', code })).id,
    loadReplay: async id => (await post<{ code: string | null }>({ action: 'loadReplay', id })).code,
    discover: async fusion => { await post({ action: 'discover', fusion }); },
  };
}
