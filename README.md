# AUTO FIRE — web prototype v0.6

## 🔥 Play now: https://autofire-naija.onrender.com
Hosted free on Render (Frankfurt). Uploading new code to GitHub (`git push`) updates the live game automatically in a few minutes.

**Moving to a server closer to Nigeria later:** see [DEPLOY.md](DEPLOY.md). Free hosting in Johannesburg, the closest free server to Nigeria.

Online battle royale shooter on **Eko Island**, playable in any browser (phone or computer).

## Run it
```
npm install
node server.js
```
Then open http://localhost:8080.
- **Play Online**: joins the lobby. The match drops after 20 seconds, or straight away when someone taps *Start now*. Empty seats are filled with bots, so every match has 25 players.
- **Training**: offline, you vs 24 bots. It runs entirely in the browser, so no data is used.
- To play with friends on the same Wi-Fi, they open `http://<your-computer-IP>:8080` on their phones.

## The map — Eko Island districts
| District | What's there |
|---|---|
| **Eko Central** | Glass towers of the business district |
| **Fort Lion Barracks** | Walled army camp, watchtowers, ammo crates, the red-and-white **Radio Tower** |
| **Oja Market** | Rows of stalls with colourful canopies, a big covered market hall |
| **Freedom Square** | Obelisk monument, flag ring, stage, open plaza fights |
| **Eko Stadium** | Green-and-white stands you can climb, floodlights, the pitch |
| **Palm Gardens Estate** | Walled duplex compounds with gates, pitched roofs, cars |
| **Bar Beach** | Sand, umbrellas, beach bar, canoes, lifeguard tower |
| **Lagoon Creek** | Stilt houses over water, boardwalks, canoes |
| **Danfo Motor Park / Naija Fuel** | Rows of danfos and kekes, fuel station |
| **Old Town** | Lagos-style houses with shops, generators and rooftop water tanks |

Also: billboards (fictional brands), street lamps, power lines, the Long Bridge and a mainland skyline across the lagoon.

## Graphics
- **Graphics: LOW / HIGH / ULTRA** button on the menu. HIGH adds glow (bloom) and soft shadows. ULTRA adds ambient occlusion (soft contact shadows) and sharper shadows, for strong PCs.
- Rippling, reflective lagoon water, drifting clouds, muzzle flashes that light up the scene, gun smoke.
- Golden-hour sky with real atmospheric scattering, plus reflections from the sky
- Soft sun shadows (HIGH setting)
- Facades with balconies, louvres, AC units and lit windows, plus road markings, kerbs and laterite ground
- Animated characters in ankara outfits and fila caps
- **Graphics: HIGH / LOW** toggle on the menu. LOW is the default on phones (no shadows, lower resolution).

## Power classes (pick one on the menu, use it with X / ⚡)
| Class | Power | Cooldown |
|---|---|---|
| ⚒️ Ogun | **Iron Body**: 70% less bullet damage for 6s, plus +25 armour at the start | 35s |
| ⚡ Thunder | **Thunder Strike**: lightning lands where you aim (warning ring first) and blasts everyone near it | 30s |
| 👻 Juju | **Vanish**: invisible to enemies and faster for 6s | 35s |
| 🌀 Otumokpo | **Charm**: enemies near the charm get dizzy and confused for 5s (they can't shoot properly) | 30s |
| 🍛 Mama Put | **Jollof Pack**: you and nearby teammates get +45 HP and +25 armour | 40s |
| 🏃🏾 Agbero | **Owo Da!**: double speed for 5s and +20 HP | 25s |

Bots pick classes too and use their powers on you.

## Install like an app
On a phone, open the game link and tap **📲 Install app** (or the browser's "Add to Home screen"). It opens full-screen like a normal game. After the first visit, the 3D models are saved on the phone, so each match only uses a little data.

## Controls
**PC:** WASD move · **Left-click shoot** · **Right-click aim** · Shift sprint · Space jump · R reload · 1/2/Q switch gun · E grab weapon · F enter/exit vehicle · H horn · **G hold = revive** · **V hold = talk** · T quick chat · M mute.
Your first click captures the mouse so you can look around (Esc releases it). If your browser blocks that, hold a mouse button and drag to aim. Shooting still works.
**Phone:** left thumb moves, drag the right side to look, 🔥 shoots, plus AIM / JUMP / R / ⇄, 🚐 vehicle, 🙏 revive (hold), 🎙 talk (hold), 💬 quick chat.

## Revive (Duo / Squad)
When your health hits zero you get **knocked down** instead of dying. You crawl slowly and bleed out in 30 seconds. A teammate holds **G / 🙏** next to you for 5 seconds to revive you (back on your feet with 30 HP). Enemies can shoot knocked players to finish them. Bot teammates run over to revive you. If the whole squad is down, the squad is out.

## Voice chat + quick chat
- **Voice:** squad-mates talk directly browser-to-browser (WebRTC). It's push-to-talk: hold **V** / **🎙**, or click 🎙 for open mic. The browser asks for microphone permission once. A 🔊 shows next to whoever is talking. The server only passes the connection setup between teammates; it never hears the audio. Some strict networks (certain offices/hotels) need a TURN relay server, which is planned for when the game goes online.
- **Quick chat (T / 💬):** Enemy dey here! 🎯 · Follow me! · I need Agbo! · Abeg revive me! · Vehicle dey here! · Oya, make we move! Bot teammates answer you.

## Teams — play with friends
- Pick **SOLO**, **DUO** or **SQUAD** (4) on the menu.
- **With friends:** one person taps *Create code* and sends it (e.g. on WhatsApp). Everyone picks the same mode and types the same code, and you land on the same team.
- **Without friends:** leave the code empty and you get random teammates. Empty seats are filled with bot teammates who follow you and fight with you.
- No friendly fire. Teammates have blue name tags, blue dots on the minimap and a health panel. When you fall, you spectate your teammates until the squad is out. The last squad standing wins.

## Vehicles
| Vehicle | Where | Seats | Controls |
|---|---|---|---|
| 🚐 Danfo | Motor Park + streets (8) | 6 | W/S drive, A/D steer, H horn, run people over |
| 🚤 Speedboat | Lagoon shore + Lagoon Creek (6) | 4 | W/S, A/D, stays on water |
| 🚁 Chopper | Helipads: Stadium, Bar Beach, Freedom Square (3) | 4 | Space/C up-down, W/S fly, A/D turn |

Press **F** (phone: 🚐 button) to get in or out. Passengers can shoot from vehicles. Jumping out of a chopper opens your parachute.

## Lagos street life
- **Agberos** at the motor park and bus stops calling *Oshodi! Oshodi!*, **market women** in gele selling pepper and pure water, **okada riders** at junctions. They talk in speech bubbles and duck when shooting starts. They're bystanders, so bullets don't hit them.
- Banners across the roads (Owambe Saturday, Eko Oni Baje, Faji Friday…), bunting over Oja Market, yellow bus stops, parked okadas, danfo slogans (*No Food For Lazy Man*, *Oluwa Is Involved*…).

## Sound & music
- Original Afrobeats / Amapiano-style menu music generated live in the browser (log drum, shakers, claps, plucks). It's not anyone's copyrighted song, and there are no audio files to download.
- Gunshots per weapon, footsteps, reloads, pickups, zone siren, parachute wind, danfo engine and horn, boat motor, chopper rotor, crowd noise near markets and car horns in the city.
- Music and sound volume sliders on the menu, plus 🔊 mute in game (key M).

## 3D models
- Characters (Soldier, Enemy, Hazmat) and guns (Ak47, Smg, Shotgun, Sniper, Pistol) come from **Quaternius, "Toon Shooter Game Kit"**. The licence is CC0 (public domain): free for commercial use, no credit required, but credit is kind. Downloaded from Poly Pizza into `web/models/` (about 4.6 MB).
- Characters are fully animated (idle, run with gun, shoot, jump/parachute, death). Each one is recoloured with a Nigerian skin tone and a bright outfit colour, and holds the gun they are actually using.
- Your first-person gun and the weapons lying on the ground use the real gun models.
- If the models fail to load (bad network), the game falls back to the simple block characters automatically.

## How it's built
- `shared/world.js`: the map, physics and weapon/zone rules. The server and the browser both use it.
- `shared/sim.js`: the match itself (bots, zone, loot, health, kills). The server runs it for online play, and the browser runs the same code for Training.
- `server.js`: website + WebSocket game server. Matchmaking happens in the lobby, then the match runs at 15 updates/sec.
- `web/`: the browser game (Three.js rendering, controls, HUD).

The server owns all health, damage, loot and kills. It checks every shot for fire rate, weapon owned, range and line of sight. Each player's game only reports its own position and shots.

## Next milestones
1. Put it online (a cheap VPS close to Nigeria, plus a domain) so anyone can play from a link
2. Voice chat for squads, revive downed teammates
3. Accounts, leaderboard, cosmetics
4. Custom Nigerian 3D characters from a 3D artist (agbada, ankara, gele), vehicles (danfo, okada), sound effects, Afrobeats lobby music
5. Stronger anti-cheat (server-side movement checks)
