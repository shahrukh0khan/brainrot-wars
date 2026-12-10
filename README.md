# Brainrot Wars

Control the algorithm. Destroy their aura. A 3D meme card battler in the browser.

**Play:** https://shahrukh0khan.github.io/brainrot-wars/ (Play online matches you with whoever else is there, Invite a friend gives you a link, or play the bot)

## How it works

- Three lanes, 20 Aura each, identical 15-card decks. Both players plan in secret, then the round plays out.
- Put the right soundtrack on the right character to trigger a fusion.
- Supabase runs multiplayer: anonymous Auth, Postgres for matches and the matchmaking queue, an Edge Function that resolves every round, and Realtime to tell each player when something changed. Row level security keeps hands and plans hidden.
- Characters are modelled in code, sound effects are synthesised, and the music was generated for this game.

## Run it

```sh
npm install
npm run dev   # multiplayer works locally without Supabase
npm test
```

To connect your own Supabase project, see [supabase/README.md](supabase/README.md).
