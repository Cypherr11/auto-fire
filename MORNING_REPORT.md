# AUTO FIRE — overnight build report (2 Dec 2026)

Everything below is committed on `main` and pushed. Pushing deploys it to https://autofire-naija.onrender.com.
I tested each item in the local preview, ran headless match tests, and checked the browser console after every step.

## What was built

| # | Feature | Status |
|---|---------|--------|
| 1 | **Accounts**: register/login, profile (level, XP, kills, wins, matches, class), online play requires an account | ✅ done + tested |
| 2 | **Friends + parties** (CoD style): friend requests, accept/decline/remove, presence, party invites, leader starts matchmaking for the whole party | ✅ done + tested (2 test clients) |
| 3 | **Multiplayer modes**: Team Deathmatch (6v6) and Free-for-All (10) | ✅ done + tested (headless + Training) |
| 4 | **Landscape on phones**: fullscreen + orientation lock, "Rotate your phone" overlay | ✅ done (orientation lock only checked in an emulated viewport) |
| 5 | **Settings** (menu, in-game ⚙, pause card) | ✅ done |
| 6 | **Power voice lines + new music** | ✅ done |
| 7 | **Realistic human characters** (Medium graphics and up) | ✅ done |
| 8 | Polish: kill-streak callouts, +XP / level-up on the end screen | ✅ small |

### 1. Accounts
- `accounts.js` (new): `POST /api/register`, `POST /api/login`, `GET /api/me`.
  - Username: 3–14 characters, `A-Z a-z 0-9 _`, unique and case-insensitive. Password: at least 6 characters.
  - Passwords are hashed with scrypt and a random salt. They are never logged.
  - Sessions use an HMAC-signed token (`SESSION_SECRET`) that lasts 30 days, stored in `localStorage`.
  - Rate limit per IP: 10 registers or 30 logins per 10 minutes.
- Storage: Postgres when `DATABASE_URL` is set. Otherwise it uses `data/db.json` for local dev (gitignored). If Postgres can't be reached, the server logs an error and falls back to the JSON file instead of crashing.
- `render.yaml` now declares a free Postgres `autofire-db` (Frankfurt), plus `DATABASE_URL` (from that database) and `SESSION_SECRET` (`generateValue: true`).
- A game WebSocket join must carry the token. The player's name comes from the account (no free-text names online). The class choice is saved.
- At match end the server records matches, kills and wins, and adds XP: 50 per match + 100 per kill + 500 for a win + a placement bonus. Level = 1 + √(XP/250).
- Client: a log-in / create-account screen appears first, styled like the menu. You can still pick "Play Training as guest". The profile card shows level, XP bar and stats, and there is a Log out button.

> ⚠️ **Render free Postgres expires after 30 days.** Before then, either upgrade the database on Render, or create a free Neon/Supabase Postgres and set its connection string as `DATABASE_URL` on the web service (the code already handles external URLs with TLS).
>
> ⚠️ **Check in the Render dashboard that the Blueprint sync created `autofire-db`.** Render allows only one free Postgres per account. If sync failed, `DATABASE_URL` is empty and the server uses a JSON file. Accounts then **get wiped on every redeploy or restart**, because the free plan has no persistent disk. Look for `[accounts] Postgres: N users` in the service logs.

### 2. Friends + parties
- When you're logged in, the menu keeps a WebSocket open (the same `/ws` endpoint, using a `hello` message).
- **👥 Friends & Party** panel:
  - Add a friend by username, and accept, decline or remove requests and friends.
  - The friends list shows presence: 🟢 Online / 🟡 In lobby / 🟠 In a match / Offline.
  - **Invite** an online friend. They see a "JOIN" pop-up at the top of their screen.
- Party (up to 4 people): the 👑 leader picks a mode and presses **PLAY WITH PARTY**. Everyone in the party is sent into that mode with the same hidden party code, so they're on the same team in Duo/Squad/TDM. Other members see "WAITING FOR LEADER…".
- If you reload the page between matches, your party is kept for 60 seconds.
- The old manual party-code box still works as a fallback.

### 3. Team Deathmatch / Free-for-All
- Menu now has two sections: **Battle Royale** (Solo/Duo/Squad) and **Multiplayer** (Team Deathmatch / Free-for-All). For TDM/FFA you also pick a primary weapon (Lagos-47, Okada SMG, Naija Pump or Long Bridge). You always get the pistol as well.
- Arena: a circle of radius 84 m around Freedom Square / Old Town. The zone wall is reused as the visible boundary (it does no damage). Players and bots are clamped inside it.
- Everyone spawns on the ground, with no parachute, loot, vehicles or knock-downs. Powers still work.
- When you die you respawn after 4 s at the spot farthest from enemies. In TDM, the teams start on opposite sides.
- Ammo refills when you get a kill.
- TDM: 6v6, bots fill empty slots, first team to 50 kills or highest score after 8 minutes. FFA: 10 players, first to 25 kills.
- HUD shows the score ("YOU 12 — 9 THEM" or "kills / 25") and a ⏱ timer. Hold **Tab** or tap 📋 for the scoreboard (K/D, sorted). The end screen shows the winner, score, your K/D and the MVP.
- Training (offline) supports every mode.

### 4. Landscape (phones)
- Tapping Play goes fullscreen, then calls `screen.orientation.lock('landscape')`. Android Chrome supports this. iOS Safari ignores it, so iPhone players see the overlay.
- In portrait during a match, a full-screen "📱🔄 Rotate your phone" overlay appears. It's limited to coarse-pointer devices, so touchscreen laptops aren't blocked.
- The ⚙ and 📋 buttons now sit above the touch-controls layer so they can be tapped.

### 5. Settings (`web/settings.js`, new)
Open them from **⚙ Settings** in the menu (replaces the old "Graphics" button), the ⚙ button in the HUD, or the PC pause card. Everything is saved in `localStorage.af_settings`.
- **Graphics**: presets Low/Medium/High/Ultra, or Custom (render resolution 50–100%, shadows off/low/high, view distance, bloom, ambient occlusion, FPS cap 30/60/unlimited, FOV 60–100). Changes apply after **APPLY (reload)**. FOV and FPS cap apply immediately. Your old Graphics choice from v0.6 carries over.
- **Controls**: mouse sensitivity, ADS sensitivity, invert Y, and rebinding for reload, swap, grab, vehicle, power, revive, push-to-talk, quick chat, horn and mute. Click an action, then press a key.
- **Touch**: look sensitivity, button size and opacity, **drag-to-rearrange** layout editor (from the main menu; drag, then SAVE; Reset available), and **AUTO FIRE mode**, which fires automatically while the crosshair is on an enemy (checked about 10 times a second).
- **Audio**: music, effects and voice volume. Voice volume currently controls the power voice lines only — see "Not done".

### 6. Voice lines + music
- When a power is used, the line is spoken with `speechSynthesis` and shown as a big coloured callout. It prefers an en-NG voice, then en-GB, en-ZA, en-US, and pitch/rate are tuned per class. It plays for the caster, for anyone within 35 m of the caster or 20 m of the target, and for anyone hit by Otumokpo.
  - Thunder "Thunder fire you intensively!", Ogun "Ogun kill you!", Juju "Juju don blind your eye!", Otumokpo "Otumokpo don scatter your head!", Mama Put "Mama Put say chop and recover!", Agbero "Owo da! Clear road!"
- New procedural music in `web/audio.js`, with no audio files:
  - Menu: **Afrobeats** (syncopated kick, agogo bell, highlife-style guitar).
  - Lobby: the existing **Amapiano**.
  - In match: a low **tension bed** (drone + heartbeat).
  - Victory and defeat **stings**.

### 7. Realistic humans
- On Medium, High and Ultra graphics, players and bots use a realistic Mixamo-rigged soldier with Idle/Walk/Run animations. Low graphics keeps the light Quaternius toon models, which are the default on phones.
- The existing gun models follow the right-hand bone each frame and point where the character faces.
  - I didn't parent them to the bone directly, because the bone's axes are unknown and it would need several visual iterations.
- The chest leans forward as a simple aim pose, more while shooting.
- Death and knock-down use a procedural fall.
- Uniforms get a subtle tint per character: teammates greenish, TDM enemies reddish. The invisible hitboxes are unchanged.
- **Bug fix found on the way:** toon avatars never switched to the Run/Idle animations after landing, because a hitbox line was misplaced in `Avatar.update`. This is fixed.

## How to try it
- **Desktop**: open the site, then:
  1. Create an account and look at the profile card.
  2. Open **👥 Friends & Party** and add another account. A second browser or incognito window works.
  3. Invite them; as the leader, press PLAY.
  4. Try **TEAM DEATHMATCH** or **FREE-FOR-ALL** (hold Tab for the scoreboard).
  5. Open **⚙ Settings** and change the preset to Ultra, then APPLY.
  6. Use your power (X) to hear the voice line.
- **Phone**: tap Play. It goes fullscreen and landscape (Android). Turn the phone to portrait to see the overlay. In ⚙ Settings → Touch, try AUTO FIRE and "Drag buttons to rearrange".
- **Offline**: "Play Training as guest" still works without an account, in every mode.

## Choices I made (and why)
- **No new npm dependency except `pg`.** Tokens are HMAC-signed with `node:crypto` instead of JWT libraries, to stay light.
- **All users are kept in memory** and written through to Postgres as one JSONB row per user. That's fine for this game's size and keeps the code small. With many thousands of users, move friends into their own table.
- **Parties reuse the existing party-code team logic.** The server sends every member the same generated code, so no matchmaking rewrite was needed.
- **TDM/FFA use a circular arena** so the existing zone wall and minimap ring show the boundary for free (spec suggested a square; a circle was cheaper and looks fine).
- **Graphics need a reload** because the renderer, post-processing and shadow maps are created at start-up. Rebuilding them live would be a bigger change.
- **The realistic model is not pre-cached** by the service worker, so phones on Low never download its 2.1 MB. It is cached the first time it loads.

## Not done / not verified
- **Not verified live:** a full online match end with XP being saved. I tested it in code and headless (the `end` message is intercepted by the server), but didn't play a 5-minute online match to the end. The orientation lock on a real phone and speech voices on real devices are also unchecked.
- Voice-chat (WebRTC) volume isn't connected to the "Voice" slider yet. It currently controls only the power voice lines.
- The touch layout editor is only available from the main menu, not mid-match.
- The 🔊 mute button on phones sits under the touch layer, so it's hard to tap. This was already the case before tonight; ⚙ → Audio can be used instead.
- The aim pose is basic: the chest leans, and the gun is held near the hip/chest. No per-character arm IK, and avatars don't pitch up or down to match their aim.
- There's no password reset or account deletion yet. A forgotten password means a new account.
- Rate limiting is in memory and per instance. That's fine on one free instance.

## Downloaded files
| File | Source URL | Size | License / notes |
|------|-----------|------|-----------------|
| `web/models/human.glb` (was `Soldier.glb`) | https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/models/gltf/Soldier.glb | 2,160,468 bytes | From the official three.js repo (MIT repo). The character and animations come from Adobe **Mixamo**: they may be used inside games, but must not be redistributed as standalone assets. |

New npm package: `pg@8` (MIT), for Postgres.

## Test accounts created
- Local only (`data/db.json`, not committed): `test_ayzvxj`, `test_cyzvxj`, `test_arq1j0`, `test_crq1j0`, `test_ui872`.
- Live: see the live check section below.

## Next steps (suggestions)
1. Confirm `autofire-db` exists on Render, and put a reminder ~25 days out to upgrade it or move to Neon/Supabase.
2. Password reset (email) or at least "change password", plus account deletion.
3. Connect the Voice volume to WebRTC audio; move the mute button above the touch layer.
4. Arm IK / proper aim animations for the realistic model, or swap to an animation set that has shooting clips.
5. More arena maps (Lekki beach, Third Mainland bridge) and a Gun Game mode.
