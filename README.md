# Mystery Manor Supabase v2

This version fixes the online multiplayer issue where joined players stayed on "Waiting for host" by adding polling sync in addition to Supabase Realtime.

It also replaces plain clock cards with Mystery Cards:
- Secret Passage
- Extra Roll
- Private Peek
- Refuse to Reveal
- Quick Step
- Stay Safe
- Storm Delay
- Secret Shuffle
- Clock hazards
- Final Clock Card elimination

## Update steps

1. Replace your existing project files with these files.
2. In Supabase, run `supabase-setup.sql` in SQL Editor.
3. Commit to GitHub.
4. Vercel should redeploy automatically.

## Important

Players use your Vercel link, not the Supabase link.
Host creates a game code. Other players enter that code.
