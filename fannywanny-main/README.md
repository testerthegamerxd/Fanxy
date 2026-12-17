# Fanny

Fanny is a Vite/React browser workspace with Supabase chat, server moderation, and WebRTC voice/video rooms.

## Configure the app

1. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from your Supabase project.
2. Apply the SQL files in `supabase/migrations/` in filename order.
3. In Supabase Auth, disable email confirmation to use username-only accounts. Accounts authenticate through a private internal email alias (`<username>@members.fanny.chat`); the password is handled by Supabase Auth and is not stored in the app database.
4. Start the frontend with `npm install` and `npm run dev`.

The browser app only uses the public Supabase anon key. Never put a service-role key or account password in a `VITE_` variable.

The local `.env` file is Git-ignored and is not included in deployments. For a hosted site, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the hosting provider's environment-variable settings, then rebuild and redeploy. Vite reads these values when it starts/builds, so restart the dev server after changing `.env`.

## First administrator

Create and sign in to the intended account through the app first. Then, as the project owner in the Supabase SQL editor, promote that account:

```sql
UPDATE public.profiles
SET role = 'admin'
WHERE username = 'garikthegamerxd';
```

This is a one-time owner action; the migration does not seed an account or grant admin rights based on a username or password. Administrators can ban or unban accounts from the in-app moderation panel.

## Scramjet iframe

`VITE_SCRAMJET_URL` must point to an HTTPS Scramjet frontend that accepts the target page through a `url` query parameter. Fanny embeds that frontend in an iframe. A Scramjet transport server URL by itself is not a browser frontend; deploy the Scramjet frontend and its transport separately. Ultraviolet is not wired to an endpoint yet.

## Voice and video

Voice/video signaling uses authenticated, server-member-only Supabase Realtime broadcast channels. In Supabase Realtime settings, disable **Allow public access** so channel authorization policies are enforced. Calls use browser WebRTC and a public STUN server. Production deployments should configure a TURN relay for users whose networks cannot establish a direct peer connection. Microphone and camera access require HTTPS (except localhost) and user permission.
