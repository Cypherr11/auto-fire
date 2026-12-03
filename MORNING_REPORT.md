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

---

# Update — v0.8 (evening of 2 Dec, owner's feedback)

| Request | What I built |
|---|---|
| Hills and valleys everywhere, not flat | New `terrainH(x,z)` in `shared/world.js`: rolling hills everywhere, four big hills (Radio Hill ~25 m), and a creek valley. Landmarks sit on flat pads that blend into the slopes, and the coast slopes into the sea. Bots, vehicles, loot and players all use it. Hills also block bullets and bot line of sight. |
| Buildings not clustered; landmarks like CoD Isolated | New island layout with 15 named places spread out, linked by 8 roads, with forests on the hills between them. The places: Freedom Square (statue + shops), Eko Central (towers), Fort Lion Barracks (walls, watchtowers, hangar, helipad), Oja Market (stall rows), Radio Hill (lattice tower), National Stadium, Lekki Estate, Bar Beach, Makoko Creek (pond + boat), Ojota Motor Park, Ofada Farm (fields, barns, silo), Mobil Junction, Ikoyi Villa, Old Town, Agege Village. There are also lone farmhouses out in the hills. |
| Enter all buildings | Every house, shop, barracks, villa, shack and barn is hollow, with a doorway (and an inner room on bigger ones). Two- and three-storey buildings have stairs and upper floors. The downtown towers, stadium stands and silo stay solid. |
| Hard to find guns | Loot is about 2.4× what it was, and about 55% of it is placed **inside buildings** (152 loot spots). Every weapon has a coloured light beam. |
| Bots too aggressive | Only ~3 in 10 bots are aggressive (5 in 10 in TDM/FFA). The rest notice you at 32 m instead of 75 m, react 2× slower, aim 40% worse and fire 1.6× slower. Crouching and prone players are harder for bots to hit. |
| Crouch / slide / lie down | **C** crouches; **C while sprinting** slides; **Z** goes prone. On phones there are **⤓** and **PRONE** buttons. Other players see your stance, and the hitboxes follow it. |
| Shotguns, assault rifles, launchers, melee… | 17 weapons. The ✅ items are new tonight. **Pistols:** Eko 9, Oga Deagle ✅. **SMGs:** Okada SMG, Area Boy Uzi ✅. **Shotguns:** Naija Pump, Double Wahala ✅. **Assault rifles:** Lagos-47, Eko M4 ✅, Agbada LMG ✅. **Snipers:** Long Bridge, Third Mainland DMR ✅. **Launcher:** Oyinbo RPG ✅ (explosion, damage checked on the server). **Melee** ✅: Broken Bottle, Kitchen Knife, Juju Dagger, 2by2 Wood, Cutlass. |
| Gun collection | **🔫 ARMORY** screen: every weapon grouped by class, with damage, fire-rate and range bars. |
| Cash + Aboki | 60 cash bundles (₦50–200) lie around the island. An **Aboki kiosk** (🛒 umbrella stall) stands near all 15 places. Press **B** or tap 🛒 to buy Agbo, an Ankara vest, ammo, or weapons from ₦150 (Cutlass) to ₦1200 (RPG). Battle Royale only. |
| Black players, CoD-operator look | Toon characters (Low graphics) already have dark-skin tones. On Medium and above, the realistic soldier is a fully armoured operator: its helmet visor covers the face, so skin tone doesn't show (see the suggestions below). |
| Thunder text / Ogun line | Thunder's power is now **"Thunder Fire You"**. The callout reads "THUNDER FIRE YOU..." and the voice says "Thunder fire you!". Ogun's power is **"My Body Na Iron"**, with the voice line "My body na iron!". |
| Page too congested, want a nice design | New menu: a side rail with the logo, profile and navigation (PLAY / LOADOUT / ARMORY / FRIENDS / SETTINGS) over the live city flyover. A frosted panel shows the mode tiles and a big PLAY button. The power choice and primary weapon moved to LOADOUT, and volume sliders and long control text moved to Settings. Tested on desktop and in phone landscape. |

Tested: headless Solo / Squad / TDM matches run to completion on the new island. A physics test walks through a villa doorway, climbs the stairs to 3.2 m and walks the upper floor. A hill blocks line of sight. A cash pickup, a buy (RPG), an RPG splash kill and a knife hit all work. The 15 account/friends/party API checks pass. No console errors.

**Not verified:** how the new terrain feels on a real low-end phone. The terrain mesh is 140×140 cells on Low and 200×200 on Medium and up. A shot raycast against it costs a little more CPU.

## ⚠️ Live deploy is stuck on v0.6
None of tonight's pushes went live. https://autofire-naija.onrender.com still serves v0.6 (`/api/register` returns "Not found"), and GitHub has all the commits. The most likely cause is that the Blueprint change (`render.yaml` now adds a Postgres database) is waiting for approval, or failed, in Render. Please open the Render dashboard → **Blueprints** → approve/sync, or check **autofire-naija → Events** for a failed build. If the free Postgres can't be created (one per account), remove the `databases:` block and the `DATABASE_URL` env var from `render.yaml`. The game then falls back to a JSON file, and accounts reset on each deploy. I couldn't sign in to Render myself.

---

# Update — v0.9 upgrades

- **Deploy fixed:** Render had never auto-deployed (only the first v0.6 deploy ran). I started a manual deploy and v0.8 went live. The service is not linked to `render.yaml`, so **`SESSION_SECRET` and the Postgres database are not set on the live service.** Accounts work, but they are wiped whenever the free instance restarts, and players get logged out. See the next steps below.
- **Grenades + Molotovs:** press **3** to throw a frag (100 damage, 6.5 m, 1.6 s fuse) and **4** for a Molotov (ogogoro bottle, burns 5 s). On phones, tap 💣. Carry up to 3 of each. They're found as loot, sold at the Aboki, and you get 1 of each in TDM/FFA/Gun Game. The server checks every throw.
- **Gun Game mode:** 10 players. Every kill moves you to the next of 12 guns (Uzi → … → Deagle → Eko 9 → knife), and the first to finish wins.
- **Outfits unlocked by level:** Standard, Ankara Green (Lv2), Lagos Night/black (Lv3), Agbada Gold (Lv5), Eko Camo (Lv7), Owambe Purple (Lv10), Oga at the Top (Lv15). Pick one in LOADOUT. The server checks the level, and other players see it on the realistic soldier.
- **Furniture inside buildings:** tables/counters and beds/couches give cover indoors.
- **Minimap:** 🛒 Aboki markers.
- **Time of day:** day / dusk / harmattan haze / night, chosen at random per visit, or set in Settings → Graphics.
- **Bug fix:** cash on the floor is now picked up automatically.

## Live setup (done with the owner, 2 Dec evening)
- Free Render Postgres **autofire-db** (Frankfurt, PostgreSQL 18) created. **It expires on January 1, 2027**: upgrade it, or move to Neon/Supabase and change `DATABASE_URL` before then.
- Service env vars: `SESSION_SECRET` (generated by Render), `DATABASE_URL` (internal URL, pasted by the owner).
- Verified: the logs show `[accounts] Postgres`. A test account (`test_p5351`) still logged in after a service restart.
- Auto-Deploy is set to "On Commit", but earlier pushes never triggered a build (see below).

---

# Update — v1.0 (all remaining upgrades)

- **Team pings 📍:** press **P**, middle-click, or tap 📍. Pinging an enemy shows 🎯 in red; any other spot shows 📍 in blue. Teammates see a 3D marker, a minimap ring and a toast.
- **3-slot bag:** carry a pistol plus 2 more weapons. **Q**, the mouse wheel or ⇄ cycle through them, and **3** selects slot 3. A new gun fills an empty slot first, otherwise it replaces the one you're holding. Grenade keys moved to **4** (frag) and **5** (Molotov).
- **Password safety:** a recovery code is shown once at sign-up. **Forgot password?** on the login screen resets it with username + recovery code. **🔐 Account** lets you change your password or make a new recovery code. Only a hash of the code is stored. There's still no email reset.
- **Okada 🏍️ (2 seats, fastest) and Keke Napep 🛺 (3 seats)** are drivable: 8 Okadas and 5 Kekes around the island.
- **Search & Destroy (5v5):** attackers hold **E** (or tap 💣) for 3.5 s at site A or B to plant. Defenders hold for 5 s to defuse. The bomb timer is 40 s, a round lasts 2 min, there's no respawn, and the first team to 4 rounds wins. Bots attack, plant, and defuse.
  - Known issue: in a headless test the attacking bots won every round by bomb, so defending is too hard. This needs balance tuning.
- **Kirikiri Showdown (Battle Royale comeback):** the first time you die in the first 10 minutes (while more than 5 players are alive), you go 1v1 against a bot in a walled yard at the south-west corner, both with Oga Deagles. Win and you parachute back in; lose and you're out. It has a 50 s time limit.
- **Battle Pass (Season 1):** 30 tiers, one every 400 XP. Rewards are titles, 12 weapon skins (colours on your gun) and calling cards (profile backgrounds). Equip them from the 🎖 BATTLE PASS tab. They're cosmetic and visible only to you for now.
- **Aim pose:** standing or walking characters raise the gun with both arms. Bones are aimed in world space, so it works on both skeletons. Running keeps the run animation.
- **Second operator without a helmet:** `web/models/human2.glb`, half of the realistic characters on Medium+ graphics. It uses the soldier's animations with the hip track removed, because her hip bone is oriented differently. Her pose is a bit stiff.
- **Downloaded:** `Michelle.glb` from https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/models/gltf/Michelle.glb (3,276,888 bytes). It's from the official three.js repo; the character is from Mixamo, which allows use in games but not redistribution as a standalone asset. New downloads total 5.4 MB.

## v1.0.1 — healing
- **Armour** is the pink Ankara vest on the floor (+50, auto-picked up while armour < 100). It's also sold at the Aboki.
- **Medkits (Agbo) are now carried** (up to 5, ➕ count on the HUD). Press **H** or tap **➕** to drink one: +40 HP after 1.5 s. While you're driving, H is still the horn.
- **Health regenerates** at 12 HP/s once you've gone 5 s without taking damage. This applies to the health bar only, not armour.

## v1.1 — phone controls overhaul (from the owner's phone screenshot)
- **Screen-aware layout:** buttons are placed in JS from the phone's real width and height, in a CoD-style ring around a big FIRE button. Nothing sits under the minimap or the team list. Tested at 873×360: 0 overlaps, nothing off-screen.
- **Two fire buttons:** right big button = **ADS fire** (aims down sights while held and fires), left = **hip-fire**. **AIM** is a toggle and lights up gold when on.
- **CoD-style buttons:** each has an icon and a label, with colour accents (fire red, ADS orange, heal green, ping blue). POWER pulses gold when ready and shows the cooldown; RELOAD lights up when the magazine is low; HEAL and NADE show counts. You can also **tap the ammo counter** to reload.
- **Crouch button shows a figure:** crouching soldier, sliding figure while sprinting, prone figure when lying down (tap = crouch/slide, hold = prone). Realistic characters bend their knees for crouch and slide instead of squashing.
- **Accuracy:** hip spread is about 25% tighter on phones, ADS spread is about half of what it was, and recoil on phones is 40% lower. Light **aim assist** (on by default, Settings → Touch) gently follows a visible enemy while you aim or shoot. The crosshair widens while firing and moving.
- **Movement:** acceleration and easing instead of instant start/stop. The joystick has a dead zone and a smooth response curve, and its ring glows gold when you're auto-sprinting.
- **Calmer bots:** only 15% are aggressive in Battle Royale (30% in multiplayer modes). They miss more (accuracy ×0.5 for calm bots, ×0.85 for aggressive ones), deal about 25% less damage, and react slower.
- **Extras:** floating damage numbers (yellow for headshots) and phone vibration on hits and when you're hurt (Settings → Touch).

## v1.2 — upgrades
- **Fire buttons swapped (owner's request):** the big right button is now ADS fire; the left one is hip-fire.
- **Gyro aiming:** Settings → Touch → Gyro: OFF / WHEN AIMING / ALWAYS, with sensitivity and invert. iPhone asks permission on your first tap of Play. The axis signs are my best guess for landscape phones; if it feels backwards, tick "Invert gyro".
- **Kill cam:** when you're killed, you see 3 seconds from the killer's side, labelled with their name and weapon.
- **Killstreaks:**
  - 3 kills = **UAV**: enemies show as red dots on your team's minimap for 12 s.
  - 5 kills = **Airstrike**: 4 explosions on the nearest enemy group, with a red warning ring.
  - The streak resets when you die.
- **Quick-loot death box:** a fallen player drops one green crate holding their guns, Agbo, grenades, cash and attachments. Walk over it to take everything.
- **Attachments** (loot and Aboki shop; they apply to all your guns for the match):
  - 🔭 Red-dot scope: extra ADS zoom and 35% tighter aim.
  - 📦 Extended mag: +50% magazine.
  - ✊ Grip: 35% less recoil and spread.
- **Ranked:** skill rating (SR) from online matches, based on placement and kills (arena wins +25, losses −12). Tiers: Bronze, Silver 1100, Gold 1300, Platinum 1500, Diamond 1800, Legend 2100. Your tier shows on the profile card, and the new **🏆 RANKED** tab has a top-25 leaderboard (`GET /api/leaderboard`).
- **Graphics auto-tune:** on the first visit the game measures FPS in the menu and picks Low/Medium if the device is slow.
- **Bug fix:** grenades and Molotovs lying on the ground were invisible (missing loot colour).
- **Third-person view (TPP):** toggle with the **TPP/FPP** button (top-left), the **Y** key, or Settings → Graphics. The camera sits over your shoulder and shows your own character, and it won't pass through walls. Aiming (ADS) switches to first person, like CoD Mobile.

## v1.3 (3 Dec) — realism pass, part 1
- **Backwards characters fixed:** the low-poly models and the second (female) operator were authored facing +Z, so third-person and other players looked backwards. They now face forward.
- **Full human characters on every graphics preset**, phones included.
- **Iron-sight ADS:** rear notch + front post (red dot with a scope). The gun slides to screen centre when aiming and the crosshair hides.
- **Photo-real textures** (CC0 from Poly Haven, resized to 512 px with Blender, 490 KB total): plaster, red-brick and concrete walls; the ground blends grass, sand and asphalt in a shader.
  Files: `web/textures/*.jpg` (grey_plaster_02, red_brick, brushed_concrete, clay_roof_tiles, corrugated_iron, asphalt_02, forrest_ground_01, coast_sand_01), all CC0, polyhaven.com.
- **Real grenade physics** (shared server/client `throwPath`):
  - Hold to aim, with a dashed arc and landing ring; release to throw.
  - Grenades arc, bounce off ground and walls, and roll.
  - Frags can be cooked (3.2 s fuse; held too long and they explode in your hand). Molotovs smash on impact.
- **Feel:**
  - Touch-look acceleration plus aim slowdown on enemies.
  - Phones sprint only when the stick is pushed forward; less air control.
  - Smoothed camera on steps and slopes.
  - Slightly larger hitboxes; loot pickup radius 2.3 m.
- **Next:** realistic soldiers, guns and FP arms from the owner's downloads (see ASSETS_TODO.md).

## v1.4 (3 Dec) — real soldiers, real guns, first-person hands
- **Soldiers:** 4 Mixamo operators (Swat, Swat Guy, Steve, Gas Mask) replace the older models. They were downloaded with the owner's Mixamo login and converted with `tools/convert_characters.py`: about 9–12K polygons, 512 px textures, roughly 1 MB each.
- **Animations:** one shared 29-clip library (`anims.glb`, 1.5 MB), with a state machine choosing the clip:
  - idle, aim, fire, reload
  - walk, run and sprint in four directions
  - crouch, crouch-walk, slide, prone, crawl
  - jump, two deaths, hit reaction
  - pistol idle, walk and run
- **Real guns:** 14 Sketchfab CC-BY models (credits in `web/models/CREDITS.txt`), converted with `tools/convert_guns.py`: muzzle -X, up +Y, 512 px textures. They appear in first person, in other players' hands and as loot.
- **First-person hands:** your soldier's real arms are attached to the camera and reach the gun with two-bone IK (right hand on the grip, left hand closed on the handguard), in hip-fire and ADS.
- **Downloads:** raw files live in `assets_in/` (gitignored). The leftover `assets_in/anims/pistol/` holds an accidental copy of the owner's porcelain-tiles zip; the original is safe in Downloads. Delete the folder.

## v1.4.1 — sights, Dragunov, CoD-style strafing, cleaner phone HUD
- **Iron sights:** every real gun is tilted so its sight line is level, and the game finds the true top of the front post from the 3D model, so the sights sit exactly where your bullets go (rifle, M4, LMG, SMG, Uzi, shotguns, pistols, RPG checked). A tiny red dot marks the aim point once you're fully aimed in. Hands now show while aiming in third-person mode too.
- **Dragunov:** loose scope parts removed from the model; it uses the sniper scope when aiming.
- **Running sideways:** 8-way blended movement (forward/back/left/right × walk/run), all clips kept in step, so strafing and diagonals look like CoD instead of snapping between clips.
- **Phone HUD:** swap button gone (tap the weapon card to swap), heal/grenade/⚡ only appear when usable, ping/chat moved to the top bar.

## v1.4.2 — real broken bottle + 2by2 wood
- **Broken bottle:** green-glass beer bottle modelled in Blender (tools/make_melee.py): jagged dagger shards, torn red/cream label, gold foil on the neck, held by the neck.
- **2by2 wood:** hardwood plank with real grain + a knot, end grain, black tape grip, rusty nails through the hitting end, splintered tip.
- **Melee hold (all melee, knife too):** right hand on the grip with the weapon raised up and in like CoD; the left hand stays out of the way instead of covering the weapon.
