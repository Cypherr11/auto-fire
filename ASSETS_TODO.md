# Realistic assets: download list for AUTO FIRE

Put everything in **`C:\Users\richs\Documents\auto fire\assets_in\`**, using these subfolders:
`characters\`, `anims\`, `guns\`, `arms\`. Then tell Claude "assets are in". Claude converts and optimizes them with your Blender 4.1 (to small `.glb` files that load fast on phones) and wires them into the game.

> Keep each model's **license / author text** (Sketchfab shows it on the download page). Copy it into a `CREDITS.txt` in the same folder. CC-BY models must be credited, so the game gets a Credits screen.
> We give guns **our own names** (for example "Eko-47" instead of a CoD name like "AK117"). The look can be realistic, but copying Call of Duty's branding isn't allowed.

---

## 1. Soldiers + animations: Mixamo (free; needs an Adobe login)
Website: https://www.mixamo.com

### Characters (2–4 realistic military / tactical ones)
- On **Characters**, search `soldier`, `swat`, `army`, `military`. Pick realistic ones; some dark-skinned options are good for the Naija look.
- Download each: **Format FBX Binary (.fbx)** · **Pose: T-pose** → `assets_in\characters\`

### Animations (pick the FIRST character, then each animation)
For every animation below, use **Format FBX Binary, Skin: Without Skin, 30 fps**. Tick **"In Place"** whenever that box is shown. Save to `assets_in\anims\`.

| Search for | Used for |
|---|---|
| Rifle Idle | standing |
| Rifle Aiming Idle | aiming (ADS) |
| Rifle Walk | walking |
| Rifle Run | running |
| Sprint (rifle / "Rifle Sprint") | sprinting |
| Walking Backwards (rifle) | moving back |
| Strafe Left / Strafe Right (rifle) | side steps |
| Firing Rifle | shooting |
| Reloading | reload |
| Crouch Idle (rifle) + Crouch Walk (rifle) | crouch |
| Running Slide | slide |
| Prone Idle + Prone Forward | lying down / crawling |
| Rifle Jump | jump |
| Toss Grenade / Throw Grenade | grenades |
| Hit Reaction | getting shot |
| Death From The Front / Rifle Death | death |
| Pistol Idle + Pistol Run | pistols |

---

## 2. Real guns + first-person hands: Sketchfab (free account)
Website: https://sketchfab.com

- Search, then filter: **Downloadable**, license **CC-BY or CC0**. Prefer **"low poly" / "game ready"** with under about 15,000 triangles each, so phones stay smooth.
- Download as **glTF / .glb**. Save to `assets_in\guns\` (hands to `assets_in\arms\`).

| Search for | In-game name (our own) |
|---|---|
| `AK-47 low poly` | Lagos-47 |
| `AK-12` or modern AK | Eko-12 (the "AK117-style" rifle) |
| `M4A1 low poly` | Eko M4 |
| `MP5` or `UZI low poly` | Okada SMG / Area Boy Uzi |
| `pump shotgun low poly` | Naija Pump |
| `double barrel shotgun` | Double Wahala |
| `sniper rifle low poly` (bolt-action) | Long Bridge |
| `DMR` / `SVD` | Third Mainland DMR |
| `Glock low poly` | Eko 9 |
| `Desert Eagle low poly` | Oga Deagle |
| `RPG-7 low poly` | Oyinbo RPG |
| `combat knife` / `machete` | Kitchen Knife / Cutlass |
| `fps arms` / `first person hands` (rigged is best) | the hands you see when shooting |

---

## 3. Buildings + ground textures
Claude handles this without you: free CC0 photo-textures from Poly Haven (brick, plaster, concrete, roof, asphalt, grass), so buildings look real.
