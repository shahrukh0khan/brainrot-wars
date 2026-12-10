# Multiplayer setup

Without this, the game is solo only. `npm run dev` needs none of it: it runs the same SQL and handler in memory, and two tabs are two players.

1. Create a project at https://supabase.com/dashboard.
2. Authentication > Sign In / Providers: turn on **Allow anonymous sign-ins**.
3. From the repo root (the ref is in the project's URL):

   ```sh
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   npx supabase functions deploy match
   ```

4. Copy `.env.example` to `.env.local` and set, also wherever you build the site:

   - `VITE_SUPABASE_URL`: the project URL
   - `VITE_SUPABASE_ANON_KEY`: the publishable (or legacy anon) key, never a secret key

To test against Supabase, use two browsers or a private window: tabs of one browser share a session, so they are the same player.

After changing `src/engine` or `src/net/types.ts`, run `node scripts/sync-engine.mjs` and deploy the function again.
