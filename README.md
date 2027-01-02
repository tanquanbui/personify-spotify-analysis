# Personify

Your Spotify listening, laid out as a magazine about you, built with React, Vite, framer-motion, and the Spotify Web API.

## What it does

Pick a time range (4 weeks, 6 months, or 1 year) and the issue updates instantly. **Play as story** shows the same findings as full-screen slides.

- **The cover**: your top artist, with the whole issue colored from their photo
- **Your sidekick**: a creature shaped by your vibe. Poke it, or drag the scales to see who else you could be
- **Your vibe**: a listener type, such as "a midnight explorer", from how new, old, late, and varied your music is
- **The chart**: up to 50 songs, with places moved against your year
- **Your rotation**: how many artists fill your top 50, average song length, explicit share
- **The album you lived in**: the album with the most of your top tracks
- **Your era**: your top tracks by release decade
- **New and constant artists**: who just arrived, and who never leaves
- **Your hour**: when you listened, from your last 50 plays
- **Next month**: ask the sidekick for the artists and song likely to top your next chart, from how your rankings are moving
- **The mystery box**: a 3D box to squash, spin, and pop open. Each holds three suggestions to keep or skip: songs by artists new to you, more from your favorites, and recent releases, each with a reason
- **Genres**, only if Spotify returns them (they are no longer in its API docs)

Spotify removed popularity and follower counts from its API in February 2026, so the old "mainstream score" is gone.

## How predictions and suggestions work

Both are plain arithmetic in your browser (`src/lib/taste.js`, `src/lib/suggest.js`). Nothing is sent to a server of ours. Spotify's [developer policy](https://developer.spotify.com/policy) forbids using its data for machine learning. It also restricts analyzing its data and building user profiles, so read it before opening the app to other people.

- **Forecast**: blends each artist's rank over 4 weeks, 6 months, and 1 year, plus the recent change. It is a guess and has not been measured against later charts.
- **Suggestions**: Spotify closed its recommendation, related-artist, and mood data to apps. We search instead for guests on songs you play, other songs by artists on the rise, and their new releases. Results are kept for a day to save quota.

Spotify also [bans games and trivia quizzes](https://developer.spotify.com/policy), and doesn't allow its artwork to be animated, cropped, or covered. Keep playful features to our own drawings: that is why the sleeves flying out of the box are blank, and why it has no rarities, scores, or odds.

## How login works

Login runs on the server (`netlify/lib/auth.mjs`) using Spotify's Authorization Code flow.

- The refresh token is stored in an encrypted, HttpOnly cookie. Page scripts only see one-hour access tokens, held in memory.
- You stay logged in until you log out. Outages, rate limits, and configuration mistakes never end the session.
- Spotify expires every refresh token 180 days after login, and apps cannot extend that. When it happens, the app sends you through Spotify again automatically, which normally needs no clicks if you are still logged in there.
- Removing the app in your Spotify account settings also ends the session.

## Local development

1. In the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), add the redirect URI `http://127.0.0.1:3000/callback`. Spotify does not accept `localhost`.
2. Copy `.env.example` to `.env.local` and fill in `CLIENT_ID` and `CLIENT_SECRET`.
3. Run:
   ```bash
   npm install
   npm start
   ```
4. Open <http://127.0.0.1:3000>. The dev server also serves the login routes, so nothing else needs to run.

Checks: `npm test` (app), `npm run test:server` (login), and `npm run lint`.

## Deployment (Netlify)

1. Connect the repo to Netlify.
2. Set `CLIENT_ID` and `CLIENT_SECRET` in **Site → Environment variables**.
3. Register `https://your-site.netlify.app/callback` as a redirect URI in the Spotify dashboard.

New Spotify apps are on the Personal tier: the owner needs Spotify Premium, and only the owner and up to five users added under **User Management** can log in.

## Spotify scopes

- `user-top-read`: top artists and tracks
- `user-read-recently-played`: the last 50 plays
- `user-read-private`: display name and picture
