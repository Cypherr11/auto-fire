# AUTO FIRE — Game Plan

A mobile multiplayer first-person shooter set in Nigeria, with a **Battle Royale** mode as its main feature.

The genre is military FPS like Call of Duty or PUBG Mobile, but the world, characters, weapons, maps, music and story are all ours. We don't copy names, logos, characters, maps or UI from any existing game.

---

## 1. Core concept

| | |
|---|---|
| **Genre** | Mobile FPS / third-person toggle, Battle Royale + quick-match modes |
| **Platform** | Android first (most of the Nigerian market), then iOS |
| **Setting** | A fictional near-future Nigeria. Real-feeling places, fictional factions |
| **Hook** | The first AAA-feel shooter that *looks, sounds and talks* Nigerian: Pidgin callouts, Afrobeats/Amapiano soundtrack, danfo buses, okada chases, market chaos |
| **Players per BR match** | Start at 50 (cheaper servers, runs better on low-end phones), grow to 100 |

### Game modes
1. **Battle Royale ("Last Man Standing")**: parachute or jump from a cargo plane onto the map. Loot weapons, the safe zone shrinks, last squad alive wins. Solo / Duo / Squad (4).
2. **Team Deathmatch 5v5**: short 5–8 minute matches on small maps.
3. **Training Ground**: offline practice against bots. Important for players with poor data connections.

---

## 2. Nigerian identity (what makes it unique)

### Map ideas (Battle Royale island/region, ~4×4 km to start)
- **Eko Central**: a dense Lagos-style city: high-rises, flyovers, traffic jams of abandoned danfos and keke napeps
- **The Long Bridge**: a huge lagoon bridge (inspired by Third Mainland Bridge) that creates choke points
- **Oja Market**: a maze of stalls, tight close-quarters fights
- **Delta Creeks**: mangroves, boats, stilt houses, river routes
- **Plateau Rocks**: highland boulders and hills (Jos-inspired) for sniping
- **Savannah North**: open grassland, a mud-brick old town, long-range fights

### Culture
- Pidgin and local-language callouts ("Enemy dey here!", "Abeg cover me!", "Na me get am!"), with voice packs in Yoruba, Igbo and Hausa
- Original music from Nigerian producers and artists (license properly or commission tracks)
- Character skins: agbada, ankara, aso-oke, police/army-style uniforms (fictional insignia only)
- Emotes: popular Nigerian dances
- Vehicles: okada (motorbike), keke (tricycle), danfo bus, speedboat, pickup truck

### Sensitivity rules
- **No real terrorist groups, real conflicts, real politicians or real military units.** Use fictional factions such as a "Private Military Contractor vs. Resistance" setup.
- Don't put real tribes or religions on opposite sides of a conflict.
- Get review from Nigerian cultural consultants before launch.

---

## 3. Technology choices (recommended)

| Part | Recommendation | Why |
|---|---|---|
| **Game engine** | **Unity 6** (C#) | Best for mobile, especially low-end Android. Big talent pool in Nigeria and Africa. Unreal looks better but builds are heavy and run hot on budget phones |
| **Multiplayer networking** | **Photon Fusion 2** (has a ready-made Battle Royale sample with 200 players) *or* Unity Netcode for GameObjects + dedicated servers | Server-authoritative, so cheating is harder. Handles lag compensation for shooting |
| **Game servers** | Unity Multiplay / Edgegap / AWS GameLift | Host servers close to players: **AWS Lagos Local Zone**, Johannesburg / Cape Town, and Europe (Frankfurt/London) as fallback |
| **Backend (accounts, friends, inventory, store)** | PlayFab, Unity Gaming Services, or Nakama (open source) | Login, matchmaking, leaderboards, cloud saves |
| **Voice chat** | Vivox or Photon Voice | Squad voice |
| **Anti-cheat** | Server-authoritative hit checks + a mobile anti-cheat SDK | Mobile shooters attract cheaters fast |
| **Analytics / crashes** | Firebase Analytics + Crashlytics | Free, standard |

### Mobile and Nigeria-specific engineering targets
- **Must run at 30 fps on a ~₦100k Android phone** (2–3 GB RAM). Low / Medium / High graphics presets.
- **Small download**: base APK under ~150 MB, with maps and skins as optional downloads. Data is expensive.
- **Low data use per match**: aim for 30 MB or less per BR match.
- **Handle weak networks**: reconnect after drop-outs, tolerate 150–250 ms ping.
- **Battery and heat**: cap frame rate and offer a "battery saver" mode.

---

## 4. Money (monetization)
- **Free to play.** No pay-to-win: purchases are cosmetic only.
- Battle Pass each season (~8 weeks), skins, emotes, weapon wraps
- **Prices in Naira with small bundles** (₦500, ₦1,000, ₦2,500)
- Payments: Google Play Billing / Apple IAP inside the apps (required by the stores for digital items). A web store using **Paystack / Flutterwave** and airtime/carrier billing can be added for players without cards. Check store policy before launch.
- Rewarded ads (optional) for free currency
- Esports: campus tournaments and creator partnerships with Nigerian streamers and skit-makers

---

## 5. Roadmap

| Phase | Length | Goal |
|---|---|---|
| **0. Pre-production** | 1–2 months | Game design doc, art style, choose engine and networking, hire core team |
| **1. Prototype** | 2–3 months | One small map, 2–3 guns, movement + shooting, 10 players online. *Is it fun?* |
| **2. Vertical slice** | 3–4 months | One polished BR zone, looting, shrinking safe zone, squads, mobile controls tuned, runs on low-end phones |
| **3. Alpha** | 4–6 months | Full BR map, 50 players, accounts, matchmaking, store, anti-cheat. Closed test with ~500 Nigerian players |
| **4. Soft launch** | 2–3 months | Release in Nigeria (and maybe Ghana/Kenya). Fix servers, balance, monetization |
| **5. Global launch** | — | Marketing push, seasons, esports |

**Realistic total: about 12–18 months to soft launch** with a focused team.

---

## 6. Team (minimum to start)
- 1 Game designer / producer (you)
- 2–3 Unity programmers (at least one experienced in multiplayer networking)
- 1 Backend / DevOps engineer
- 2 3D artists (environment + characters/weapons), 1 animator
- 1 UI/UX designer
- 1 Sound designer + music partners
- QA testers (community volunteers in early phases)

Lower-cost route: buy Unity Asset Store packs (modular city, weapons, animations) for the prototype, then replace them with original Nigerian-themed art.

---

## 7. Rough budget ranges
- **Indie / lean** (small team, asset store art): roughly $50k–$150k to soft launch
- **Mid-size** (10–20 people, original art): roughly $500k–$2M
- Server costs grow with players. Budget roughly $0.01–$0.05 per player-hour for game servers.

---

## 8. Immediate next steps
1. Install **Unity Hub + Unity 6 LTS** with Android Build Support.
2. Lock the name, logo and art style (realistic vs. stylized). **Stylized runs much better on budget phones.**
3. Build the **Phase 1 prototype**: first-person controller, mobile touch controls (joystick + fire/aim/jump buttons), one weapon, a small Lagos-street test map, then add Photon Fusion for online play.
4. Register the name / trademark "Auto Fire" (check it's available first).
